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
    const stream = await play.stream(track.url);
    const resource = createAudioResource(stream.stream, { inputType: stream.type, metadata: track });
    queue.player.play(resource);
    queue.textChannel.send(`🎶 Tocando agora: **${track.title}**`).catch(() => {});
  } catch (error) {
    console.error('Falha ao reproduzir faixa:', error);
    queue.textChannel.send(`Não consegui reproduzir **${track.title}**. Pulando para a próxima.`).catch(() => {});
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

async function execute(interaction) {
  const guildId = interaction.guildId;
  let queue = queues.get(guildId);
  if (interaction.commandName === 'play') {
    const voiceChannel = interaction.member.voice?.channel;
    if (!voiceChannel) return interaction.reply({ content: 'Entre em um canal de voz antes de pedir uma música.', ephemeral: true });
    const botMember = interaction.guild.members.me;
    const permissions = voiceChannel.permissionsFor(botMember);
    if (!permissions?.has(['Connect', 'Speak'])) return interaction.reply({ content: 'Preciso das permissões **Conectar** e **Falar** nesse canal.', ephemeral: true });
    await interaction.deferReply();
    const query = interaction.options.getString('busca', true);
    let track;
    try {
      const valid = play.yt_validate(query);
      if (valid === 'video') {
        const info = await play.video_basic_info(query);
        track = { title: info.video_details.title, url: info.video_details.url, duration: info.video_details.durationInSec };
      } else {
        const results = await play.search(query, { limit: 1 });
        if (!results.length) return interaction.editReply('Não encontrei essa música. Tente outro nome ou um link do YouTube.');
        track = { title: results[0].title, url: results[0].url, duration: results[0].durationInSec };
      }
    } catch (error) {
      console.error('Falha ao buscar musica:', error);
      return interaction.editReply('Não consegui buscar essa música. Confira o link ou tente novamente.');
    }
    queue = queues.get(guildId) ?? createQueue(interaction.guild, voiceChannel, interaction.channel);
    if (queue.connection.joinConfig.channelId !== voiceChannel.id) {
      return interaction.editReply('A música já está tocando em outro canal de voz deste servidor.');
    }
    queue.textChannel = interaction.channel;
    queue.tracks.push(track);
    if (queue.player.state.status === AudioPlayerStatus.Idle) {
      await interaction.editReply(`Adicionada: **${track.title}** (${formatDuration(track.duration)}).`);
      void playNext(guildId);
    } else {
      await interaction.editReply(`Adicionada à fila: **${track.title}** (${formatDuration(track.duration)}). Posição: ${queue.tracks.length}.`);
    }
    return;
  }

  if (!queue) return interaction.reply({ content: 'Não há música tocando neste servidor.', ephemeral: true });
  if (interaction.commandName === 'fila') {
    const current = queue.player.state.resource?.metadata;
    const upcoming = queue.tracks.slice(0, 10).map((track, index) => `**${index + 1}.** ${track.title} (${formatDuration(track.duration)})`);
    const embed = new EmbedBuilder().setColor(0x8b5cf6).setTitle('Fila de musicas')
      .setDescription(`${current ? `**Tocando:** ${current.title}\n\n` : ''}${upcoming.join('\n') || 'Sem músicas aguardando.'}`);
    return interaction.reply({ embeds: [embed], ephemeral: true });
  }
  if (interaction.commandName === 'pular') {
    if (!queue.player.state.resource) return interaction.reply({ content: 'Não há música tocando agora.', ephemeral: true });
    queue.player.stop();
    return interaction.reply('⏭️ Musica pulada.');
  }
  if (interaction.commandName === 'pausar') {
    if (!queue.player.pause()) return interaction.reply({ content: 'Não há música tocando para pausar.', ephemeral: true });
    return interaction.reply('⏸️ Música pausada.');
  }
  if (interaction.commandName === 'retomar') {
    if (!queue.player.unpause()) return interaction.reply({ content: 'A música não está pausada.', ephemeral: true });
    return interaction.reply('▶️ Música retomada.');
  }
  if (interaction.commandName === 'parar') {
    queue.tracks.length = 0;
    queue.player.stop(true);
    queue.connection.destroy();
    queues.delete(guildId);
    return interaction.reply('⏹️ Música parada e fila limpa.');
  }
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds)) return 'ao vivo';
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

module.exports = { execute };
