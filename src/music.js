const { EmbedBuilder } = require('discord.js');
const play = require('play-dl');
const {
  AudioPlayerStatus,
  createAudioPlayer,
  createAudioResource,
  entersState,
  joinVoiceChannel,
  NoSubscriberBehavior,
  VoiceConnectionStatus,
} = require('@discordjs/voice');

const queues = new Map();

// Classifica a entrada do /play: link de vídeo do YouTube, playlist,
// link de outro site ou busca por nome.
function classifyQuery(query, ytValidate = play.yt_validate) {
  const text = String(query ?? '').trim();
  if (!text) return { kind: 'empty' };
  const valid = ytValidate(text);
  if (valid === 'video') return { kind: 'youtube-video', url: text };
  if (valid === 'playlist') return { kind: 'youtube-playlist', url: text };
  if (/^https?:\/\//i.test(text)) return { kind: 'other-url', url: text };
  return { kind: 'search', query: text };
}

// Traduz falhas comuns do YouTube/play-dl para uma mensagem clara em pt-BR.
function friendlyMusicError(error) {
  const message = String(error?.message ?? error ?? '').toLocaleLowerCase('en-US');
  if (/age|sign in to confirm your age|18\+/.test(message)) {
    return 'Esse vídeo tem restrição de idade e o YouTube não libera o áudio para o bot. Tente outra versão da música.';
  }
  if (/private|unavailable|removed|deleted|not available|blocked in your country|copyright/.test(message)) {
    return 'Esse vídeo está indisponível (privado, removido ou bloqueado na região). Tente outro link ou busque pelo nome.';
  }
  if (/sign in|not a bot|captcha|403|429|too many requests/.test(message)) {
    return 'O YouTube bloqueou temporariamente o acesso do bot a esse vídeo. Tente de novo em alguns minutos ou use outro link.';
  }
  if (/live|premiere/.test(message)) {
    return 'Esse conteúdo é uma live/estreia e não consigo tocar. Tente um vídeo comum.';
  }
  return 'Não consegui buscar/tocar essa música. Confira o nome ou o link do YouTube e tente novamente.';
}

function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`${label} demorou demais`)), ms).unref?.()),
  ]);
}

// Resolve nome ou link do YouTube para { title, url, duration }.
async function resolveTrack(query, playLib = play) {
  const classified = classifyQuery(query, playLib.yt_validate);
  if (classified.kind === 'empty') throw new Error('Informe o nome da música ou um link do YouTube.');
  if (classified.kind === 'youtube-playlist') {
    throw new Error('Playlist ainda não é suportada: mande o link de um vídeo específico ou o nome da música.');
  }
  if (classified.kind === 'other-url') {
    throw new Error('Só consigo tocar do YouTube: mande um link do YouTube ou o nome da música.');
  }
  if (classified.kind === 'youtube-video') {
    const info = await withTimeout(playLib.video_basic_info(classified.url), 20_000, 'A consulta ao YouTube');
    const details = info.video_details;
    return { title: details.title, url: details.url, duration: details.durationInSec };
  }
  const results = await withTimeout(playLib.search(classified.query, { limit: 1 }), 20_000, 'A busca no YouTube');
  if (!results.length) return null;
  return { title: results[0].title, url: results[0].url, duration: results[0].durationInSec };
}

async function playNext(guildId) {
  const queue = queues.get(guildId);
  if (!queue) return;
  const track = queue.tracks.shift();
  if (!track) {
    queue.textChannel.send('Fila finalizada. Saindo do canal de voz.').catch(() => {});
    queue.connection.destroy();
    queues.delete(guildId);
    return;
  }
  try {
    const stream = await withTimeout(play.stream(track.url), 30_000, 'O carregamento do áudio');
    const resource = createAudioResource(stream.stream, { inputType: stream.type, metadata: track });
    queue.player.play(resource);
    queue.textChannel.send(`🎶 Tocando agora: **${track.title}**`).catch(() => {});
  } catch (error) {
    console.error('Falha ao reproduzir faixa:', error);
    queue.textChannel.send(`Não consegui reproduzir **${track.title}**. ${friendlyMusicError(error)} Pulando para a próxima.`).catch(() => {});
    void playNext(guildId);
  }
}

function createQueue(guild, voiceChannel, textChannel) {
  const player = createAudioPlayer({ behaviors: { noSubscriber: NoSubscriberBehavior.Pause } });
  const connection = joinVoiceChannel({
    channelId: voiceChannel.id,
    guildId: guild.id,
    adapterCreator: guild.voiceAdapterCreator,
    selfDeaf: true,
  });
  const queue = { player, connection, tracks: [], textChannel };
  connection.subscribe(player);
  connection.on(VoiceConnectionStatus.Disconnected, async () => {
    try {
      await Promise.race([
        entersState(connection, VoiceConnectionStatus.Signalling, 5_000),
        entersState(connection, VoiceConnectionStatus.Connecting, 5_000),
      ]);
    } catch {
      connection.destroy();
      queues.delete(guild.id);
    }
  });
  player.on(AudioPlayerStatus.Idle, () => void playNext(guild.id));
  player.on('error', error => {
    console.error('Erro no player de musica:', error);
    void playNext(guild.id);
  });
  queues.set(guild.id, queue);
  return queue;
}

// Defer imediato: a interação do Discord expira em ~3s sem resposta inicial.
// Qualquer checagem (voz, permissões, busca) acontece depois do defer, e
// toda resposta sai por editReply. Se o próprio defer falhar, a interação
// já expirou e não há o que responder — só logamos.
async function deferImmediately(interaction) {
  try {
    await interaction.deferReply({ ephemeral: interaction.commandName === 'fila' });
    console.log(`[música] /${interaction.commandName} deferido guild=${interaction.guildId} em ${new Date().toISOString()}`);
    return true;
  } catch (error) {
    console.error(`[música] Falha ao deferir /${interaction.commandName} (interação expirada?):`, error);
    return false;
  }
}

async function executePlay(interaction, deps = {}) {
  const resolve = deps.resolveTrack ?? resolveTrack;
  const makeQueue = deps.createQueue ?? createQueue;
  const queueMap = deps.queues ?? queues;
  const startNext = deps.playNext ?? playNext;
  const guildId = interaction.guildId;

  // interaction.member pode vir parcial (sem voice) ou null: busca o membro.
  let member = interaction.member;
  if (!member?.voice?.channel && interaction.guild?.members?.fetch && interaction.user?.id) {
    member = await interaction.guild.members.fetch(interaction.user.id).catch(() => member);
  }
  const voiceChannel = member?.voice?.channel;
  if (!voiceChannel) return interaction.editReply('Entre em um canal de voz antes de pedir uma música.');

  let botMember = interaction.guild?.members?.me;
  if (!botMember && interaction.guild?.members?.fetch && interaction.client?.user?.id) {
    botMember = await interaction.guild.members.fetch(interaction.client.user.id).catch(() => null);
  }
  const permissions = botMember ? voiceChannel.permissionsFor(botMember) : null;
  if (!permissions?.has(['Connect', 'Speak'])) {
    return interaction.editReply('Preciso das permissões **Conectar** e **Falar** nesse canal.');
  }

  const query = interaction.options.getString('busca', true);
  let track;
  try {
    // Timeout de segurança além dos internos da busca (20s).
    track = await withTimeout(resolve(query), 25_000, 'A busca da música');
    if (!track) return interaction.editReply('Não encontrei essa música. Tente outro nome ou um link do YouTube.');
  } catch (error) {
    console.error('Falha ao buscar musica:', error);
    const known = /^(Informe|Playlist ainda|Só consigo)/.test(error.message);
    return interaction.editReply(known ? error.message : friendlyMusicError(error));
  }

  const queue = queueMap.get(guildId) ?? makeQueue(interaction.guild, voiceChannel, interaction.channel);
  if (queue.connection.joinConfig.channelId !== voiceChannel.id) {
    return interaction.editReply('A música já está tocando em outro canal de voz deste servidor.');
  }
  queue.textChannel = interaction.channel;
  queue.tracks.push(track);
  if (queue.player.state.status === AudioPlayerStatus.Idle) {
    await interaction.editReply(`Adicionada: **${track.title}** (${formatDuration(track.duration)}).`);
    void startNext(guildId);
  } else {
    await interaction.editReply(`Adicionada à fila: **${track.title}** (${formatDuration(track.duration)}). Posição: ${queue.tracks.length}.`);
  }
}

async function execute(interaction, deps = {}) {
  // Primeira ação: deferir, antes de qualquer checagem.
  if (!(await deferImmediately(interaction))) return;
  try {
    if (interaction.commandName === 'play') return await executePlay(interaction, deps);

    const guildId = interaction.guildId;
    const queue = (deps.queues ?? queues).get(guildId);
    if (!queue) return await interaction.editReply('Não há música tocando neste servidor.');
    if (interaction.commandName === 'fila') {
      const current = queue.player.state.resource?.metadata;
      const upcoming = queue.tracks.slice(0, 10).map((track, index) => `**${index + 1}.** ${track.title} (${formatDuration(track.duration)})`);
      const embed = new EmbedBuilder().setColor(0x8b5cf6).setTitle('Fila de musicas')
        .setDescription(`${current ? `**Tocando:** ${current.title}\n\n` : ''}${upcoming.join('\n') || 'Sem músicas aguardando.'}`);
      return await interaction.editReply({ embeds: [embed] });
    }
    if (interaction.commandName === 'pular') {
      if (!queue.player.state.resource) return await interaction.editReply('Não há música tocando agora.');
      queue.player.stop();
      return await interaction.editReply('⏭️ Musica pulada.');
    }
    if (interaction.commandName === 'pausar') {
      if (!queue.player.pause()) return await interaction.editReply('Não há música tocando para pausar.');
      return await interaction.editReply('⏸️ Música pausada.');
    }
    if (interaction.commandName === 'retomar') {
      if (!queue.player.unpause()) return await interaction.editReply('A música não está pausada.');
      return await interaction.editReply('▶️ Música retomada.');
    }
    if (interaction.commandName === 'parar') {
      queue.tracks.length = 0;
      queue.player.stop(true);
      queue.connection.destroy();
      (deps.queues ?? queues).delete(guildId);
      return await interaction.editReply('⏹️ Música parada e fila limpa.');
    }
    return await interaction.editReply('Comando de música não reconhecido.');
  } catch (error) {
    console.error(`Erro no comando de música /${interaction.commandName}:`, error);
    await interaction.editReply('Ocorreu um erro ao executar este comando. Tente novamente em alguns segundos.')
      .catch(() => interaction.followUp({ content: 'Ocorreu um erro ao executar este comando. Tente novamente em alguns segundos.', ephemeral: true }).catch(() => {}));
  }
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return 'ao vivo';
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

module.exports = { execute, _internals: { classifyQuery, executePlay, formatDuration, friendlyMusicError, resolveTrack } };
