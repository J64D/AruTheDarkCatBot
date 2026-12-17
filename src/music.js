const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { EmbedBuilder } = require('discord.js');
const {
  AudioPlayerStatus,
  createAudioPlayer,
  createAudioResource,
  entersState,
  joinVoiceChannel,
  NoSubscriberBehavior,
  StreamType,
  VoiceConnectionStatus,
} = require('@discordjs/voice');

const queues = new Map();

// Cadeia CURTA de clientes do YouTube: em 17/12/2026 a cadeia longa (7
// clientes) falhou inteira no Render ("Failed to extract any player
// response", bytes=0) e deixou o bot ~2m40 calado. Agora são 2 tentativas
// rápidas (timeout curto) e, se o YouTube bloquear o IP do servidor, cai
// pra mesma música no SoundCloud via yt-dlp (scsearch), sem cookies/proxy.
const YOUTUBE_PLAYER_CLIENTS = ['tv_embedded', 'android_vr'];
const YOUTUBE_ATTEMPT_TIMEOUT_MS = 8_000;
const SOUNDCLOUD_RESOLVE_TIMEOUT_MS = 12_000;
const SOUNDCLOUD_MAX_CANDIDATES = 3;

function playerClientArgs(client) {
  return client ? ['--extractor-args', `youtube:player_client=${client}`] : [];
}

function clientLabel(client) {
  return client ?? 'default';
}

// Falhas que outro cliente pode contornar (anti-bot/extração). Vídeo
// privado/removido/idade não adianta trocar de cliente.
function isFallbackWorthyError(error) {
  const message = `${error?.message ?? error ?? ''} ${error?.stderr ?? ''}`.toLocaleLowerCase('en-US');
  if (/private|unavailable|removed|deleted|not available|blocked in your country|copyright|video unavailable|confirm your age|age-restricted/.test(message)) {
    return false;
  }
  return true;
}

// Classifica a entrada do /play: link de vídeo do YouTube, playlist,
// link de outro site ou busca por nome.
function classifyQuery(query) {
  const text = String(query ?? '').trim();
  if (!text) return { kind: 'empty' };
  if (/^https?:\/\//i.test(text)) {
    let url;
    try {
      url = new URL(text);
    } catch {
      return { kind: 'other-url', url: text };
    }
    const host = url.hostname.replace(/^(www\.|m\.|music\.)/, '');
    const isYoutube = host === 'youtube.com' || host === 'youtu.be' || host === 'youtube-nocookie.com';
    if (!isYoutube) return { kind: 'other-url', url: text };
    const videoId = host === 'youtu.be'
      ? url.pathname.split('/').filter(Boolean)[0]
      : url.searchParams.get('v')
        || url.pathname.match(/^\/(?:shorts|live|embed)\/([^/?#]+)/)?.[1];
    if (videoId) return { kind: 'youtube-video', url: text };
    if (url.pathname === '/playlist' || url.searchParams.has('list')) {
      return { kind: 'youtube-playlist', url: text };
    }
    return { kind: 'other-url', url: text };
  }
  return { kind: 'search', query: text };
}

// Traduz falhas comuns do YouTube/yt-dlp para uma mensagem clara em pt-BR.
function friendlyMusicError(error) {
  const message = `${error?.message ?? error ?? ''} ${error?.stderr ?? ''}`.toLocaleLowerCase('en-US');
  if (/age|sign in to confirm your age|18\+|confirm your age/.test(message)) {
    return 'Esse vídeo tem restrição de idade e o YouTube não libera o áudio para o bot. Tente outra versão da música.';
  }
  if (/private|unavailable|removed|deleted|not available|blocked in your country|copyright|video unavailable/.test(message)) {
    return 'Esse vídeo está indisponível (privado, removido ou bloqueado na região). Tente outro link ou busque pelo nome.';
  }
  if (/sign in|not a bot|captcha|403|429|too many requests|http error 429|failed to extract|player response|po token|proof of origin/.test(message)) {
    return 'O YouTube bloqueou temporariamente o acesso do bot (proteção anti-bot/limite de requisições do servidor). Tente de novo em alguns minutos ou use outro link.';
  }
  if (/live|premiere/.test(message)) {
    return 'Esse conteúdo é uma live/estreia e não consigo tocar. Tente um vídeo comum.';
  }
  return 'Não consegui buscar/tocar essa música. Confira o nome ou o link do YouTube e tente novamente.';
}

// Promise.race com rejeição tardia tratada: se o timeout vencer, a promise
// original ainda pode rejeitar depois — sem um catch nela, isso vira
// unhandledRejection e derruba o processo no Node moderno.
function withTimeout(promise, ms, label) {
  const guarded = Promise.resolve(promise);
  guarded.catch(() => {});
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} demorou demais`)), ms);
    timer.unref?.();
  });
  return Promise.race([guarded, timeout]).finally(() => clearTimeout(timer));
}

// Caminho do yt-dlp: YT_DLP_PATH > bin/yt-dlp do projeto (binário standalone
// baixado no postinstall, sem depender de Python) > "yt-dlp" no PATH (dev).
function resolveYtDlpPath(env = process.env, exists = fs.existsSync) {
  if (env.YT_DLP_PATH) return env.YT_DLP_PATH;
  const local = path.join(__dirname, '..', 'bin', process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');
  return exists(local) ? local : 'yt-dlp';
}

function spawnYtDlp(args, spawnFn = spawn) {
  const subprocess = spawnFn(resolveYtDlpPath(), args, { stdio: ['ignore', 'pipe', 'pipe'] });
  // Erro de spawn (binário ausente) e EPIPE no stdout nunca podem virar
  // exceção não tratada: quem chama decide pelo exit/error.
  subprocess.stdout?.on('error', () => {});
  subprocess.stderr?.on('data', () => {});
  return subprocess;
}

// Busca metadados com yt-dlp. --flat-playlist evita extrair formatos:
// rápido e leve. Rejeita com o stderr anexado pra mensagem amigável.
function runYtDlpJson(target, spawnFn = spawn, client = null, timeoutMs = YOUTUBE_ATTEMPT_TIMEOUT_MS) {
  const args = [
    '--dump-single-json',
    '--flat-playlist',
    '--no-playlist',
    '--no-warnings',
    '--skip-download',
    '--socket-timeout', '5',
    '--retries', '0',
    '--extractor-retries', '0',
    ...playerClientArgs(client),
    '--', target,
  ];
  return new Promise((resolve, reject) => {
    let subprocess;
    try {
      subprocess = spawnYtDlp(args, spawnFn);
    } catch (error) {
      return reject(error);
    }
    let stdout = '';
    let stderrTail = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { subprocess.kill('SIGKILL'); } catch { /* já encerrou */ }
      reject(new Error('A consulta demorou demais'));
    }, timeoutMs);
    timer.unref?.();
    subprocess.stdout?.on('data', chunk => { stdout += chunk; });
    subprocess.stderr?.on('data', chunk => { stderrTail = `${stderrTail}${chunk}`.slice(-2000); });
    subprocess.on('error', error => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    });
    subprocess.on('close', code => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code !== 0) {
        const error = new Error(stderrTail.trim() || `yt-dlp encerrou com código ${code}`);
        error.stderr = stderrTail;
        return reject(error);
      }
      try {
        resolve(JSON.parse(stdout));
      } catch {
        reject(new Error('Resposta inesperada do yt-dlp ao consultar a fonte.'));
      }
    });
  });
}

// Candidatos no SoundCloud pra mesma música. Teste real 17/12/2026:
// "Evanescence Bring Me To Life" — o 1º resultado oficial é DRM (não toca)
// e há prévias de 30s; os seguintes (uploads de terceiros, 3:30+) entregam
// áudio. Por isso busca 5, descarta <60s (prévia) e quem chama tenta até
// SOUNDCLOUD_MAX_CANDIDATES pulando DRM/falha. Pode ser cover/remix.
async function resolveSoundCloudCandidates(query, runner, referenceDuration) {
  const run = runner ?? ((target, client, timeoutMs) => runYtDlpJson(target, spawn, client, timeoutMs));
  const info = await run(`scsearch5:${query}`, null, SOUNDCLOUD_RESOLVE_TIMEOUT_MS);
  const entries = Array.isArray(info?.entries) ? info.entries : (info ? [info] : []);
  const candidates = entries
    .filter(entry => entry && (entry.webpage_url || entry.url) && Number(entry.duration) >= 60)
    .map(entry => ({
      title: entry.uploader && !String(entry.title ?? '').toLowerCase().includes(String(entry.uploader).toLowerCase())
        ? `${entry.uploader} - ${entry.title || 'Sem título'}`
        : (entry.title || 'Sem título'),
      url: entry.webpage_url || entry.url,
      duration: entry.duration,
      source: 'soundcloud',
      query,
    }));
  if (Number.isFinite(referenceDuration) && referenceDuration > 0) {
    candidates.sort((a, b) => Math.abs(a.duration - referenceDuration) - Math.abs(b.duration - referenceDuration));
  }
  return candidates;
}

// Título de um link do YouTube via oEmbed (não extrai player, costuma
// passar mesmo com anti-bot na extração) pra buscar no SoundCloud.
async function fetchYoutubeOEmbedTitle(url, fetchFn = globalThis.fetch) {
  if (!fetchFn) return null;
  try {
    const response = await withTimeout(
      fetchFn(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`),
      5_000,
      'A consulta ao título do vídeo',
    );
    if (!response?.ok) return null;
    const data = await response.json();
    return data?.title || null;
  } catch {
    return null;
  }
}

// Resolve nome ou link do YouTube para { title, url, duration, source }.
// Cadeia curta e rápida; se o YouTube bloquear já na resolução, cai pro
// SoundCloud pelo nome buscado ou pelo título do link (oEmbed).
async function resolveTrack(query, runner, deps = {}) {
  const run = runner ?? ((target, client, timeoutMs) => runYtDlpJson(target, spawn, client, timeoutMs));
  const classified = classifyQuery(query);
  if (classified.kind === 'empty') throw new Error('Informe o nome da música ou um link do YouTube.');
  if (classified.kind === 'youtube-playlist') {
    throw new Error('Playlist ainda não é suportada: mande o link de um vídeo específico ou o nome da música.');
  }
  if (classified.kind === 'other-url') {
    throw new Error('Só consigo tocar do YouTube: mande um link do YouTube ou o nome da música.');
  }
  const target = classified.kind === 'search' ? `ytsearch1:${classified.query}` : classified.url;
  const clients = classified.kind === 'search' ? [YOUTUBE_PLAYER_CLIENTS[0]] : YOUTUBE_PLAYER_CLIENTS;
  let info;
  let lastError;
  for (const client of clients) {
    try {
      info = await run(target, client, YOUTUBE_ATTEMPT_TIMEOUT_MS);
      lastError = null;
      break;
    } catch (error) {
      lastError = error;
      console.error(`[música] resolução YouTube falhou com cliente ${clientLabel(client)}: ${String(error?.message ?? error).slice(0, 300)}`);
      if (!isFallbackWorthyError(error)) throw error;
    }
  }
  const entry = !lastError && info ? (Array.isArray(info.entries) ? info.entries[0] : info) : null;
  if (entry && (entry.webpage_url || entry.url || classified.url)) {
    return {
      title: entry.title || 'Sem título',
      url: entry.webpage_url || entry.url || classified.url,
      duration: entry.duration,
      source: 'youtube',
      query: classified.kind === 'search' ? classified.query : (entry.title || classified.query),
    };
  }
  // YouTube bloqueou na resolução (ou não achou): tenta SoundCloud.
  const title = classified.kind === 'search'
    ? classified.query
    : await (deps.fetchOEmbedTitle ?? fetchYoutubeOEmbedTitle)(classified.url, deps.fetchFn);
  if (title) {
    try {
      const candidates = await (deps.resolveSoundCloudCandidates
        ?? ((q, d) => resolveSoundCloudCandidates(q, run, d)))(title, undefined);
      if (candidates.length) {
        console.log(`[música] resolução caiu pro SoundCloud: ${candidates[0].title}`);
        return { ...candidates[0], alternates: candidates.slice(1), fallback: true };
      }
    } catch (error) {
      console.error(`[música] busca no SoundCloud falhou: ${String(error?.message ?? error).slice(0, 300)}`);
    }
  }
  if (lastError) throw lastError;
  return null;
}

// Stream de áudio via yt-dlp em pipe (stdout). O @discordjs/voice transcodifica
// com ffmpeg (ffmpeg-static). Erros do processo são capturados e nunca viram
// exceção não tratada: o stderr é guardado pra mensagem amigável.
function createAudioStream(track, spawnFn = spawn, client = null) {
  const subprocess = spawnYtDlp([
    '-f', 'bestaudio/best',
    '-o', '-',
    '--no-playlist',
    '--no-warnings',
    '--socket-timeout', '8',
    '--retries', '0',
    '--fragment-retries', '1',
    ...(track.source === 'soundcloud' ? [] : playerClientArgs(client)),
    '--', track.url,
  ], spawnFn);
  // Falha de spawn é tratada por waitForFirstBytes via 'exit'/'error';
  // este listener só evita exceção não tratada se ninguém estiver ouvindo.
  subprocess.on('error', () => {});
  let stderrTail = '';
  subprocess.stderr?.on('data', chunk => {
    stderrTail = `${stderrTail}${chunk}`.slice(-2000);
  });
  subprocess.on('close', code => {
    if (code !== 0 && code !== null) {
      console.error(`[voz] yt-dlp encerrou com código ${code}: ${stderrTail.trim().slice(-500) || '(sem stderr)'}`);
    }
  });
  return {
    stream: subprocess.stdout,
    process: subprocess,
    getStderr: () => stderrTail,
  };
}

// Espera os primeiros bytes do áudio. Se o yt-dlp falhar antes (ex.: 429),
// rejeita com o stderr pra mensagem amigável — sem anunciar "tocando".
function waitForFirstBytes(audio, ms = 30_000) {
  const { stream, process: subprocess, getStderr } = audio;
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      try { subprocess?.kill('SIGKILL'); } catch { /* já encerrou */ }
      reject(new Error('O carregamento do áudio demorou demais'));
    }, ms);
    timer.unref?.();
    const onReadable = () => {
      if (settled) return;
      // 'readable' também dispara no EOF: só conta se houver byte de verdade.
      let chunk = null;
      try { chunk = stream.read(1); } catch { chunk = null; }
      if (chunk && chunk.length) {
        try { stream.unshift(chunk); } catch { /* segue sem o byte */ }
        settled = true;
        cleanup();
        resolve();
        return;
      }
      if (stream.readableEnded) {
        onExit(null);
        return;
      }
      stream.once('readable', onReadable);
    };
    const onError = error => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };
    const onExit = code => {
      if (settled) return;
      settled = true;
      cleanup();
      const detail = getStderr?.().trim();
      reject(new Error(detail || `yt-dlp encerrou com código ${code} sem enviar áudio`));
    };
    const cleanup = () => {
      clearTimeout(timer);
      stream.removeListener('readable', onReadable);
      stream.removeListener('error', onError);
      stream.removeListener('end', onEnd);
      subprocess?.removeListener?.('exit', onExit);
      subprocess?.removeListener?.('error', onError);
    };
    // EOF sem nenhum byte: falha da tentativa, cai pro próximo cliente.
    const onEnd = () => onExit(null);
    stream.once('readable', onReadable);
    stream.once('end', onEnd);
    stream.once('error', onError);
    subprocess?.once?.('exit', onExit);
    // Spawn que falha (binário ausente) emite 'error' e pode não emitir 'exit'.
    subprocess?.once?.('error', onError);
  });
}

// Tenta abrir o stream: cadeia curta do YouTube (timeout curto por
// cliente) e, se bloquear, candidatos do SoundCloud pra mesma música
// (pulando DRM/prévia/falha). Só retorna com bytes reais de áudio.
async function openAudioStreamWithFallback(track, deps = {}) {
  const createStream = deps.createStream ?? ((t, client) => createAudioStream(t, spawn, client));
  const waitBytes = deps.waitForFirstBytes ?? waitForFirstBytes;
  const timeoutMs = deps.firstBytesTimeoutMs ?? YOUTUBE_ATTEMPT_TIMEOUT_MS;

  const tryCandidate = async (candidate, client, label) => {
    console.log(`[música] tentando extrair áudio (${label}): ${candidate.title}`);
    let audio;
    try {
      audio = createStream(candidate, client);
      deps.onProcess?.(audio?.process ?? null);
      await waitBytes(audio, timeoutMs);
      console.log(`[música] extração funcionou (${label}): ${candidate.title}`);
      return { ...audio, client, source: candidate.source ?? 'youtube', track: candidate };
    } catch (error) {
      const detail = String(error?.stderr || error?.message || error).trim().slice(-300);
      console.error(`[música] ${label} falhou antes de entregar áudio: ${detail}`);
      try { audio?.process?.kill('SIGKILL'); } catch { /* já encerrou */ }
      try { audio?.stream?.destroy?.(); } catch { /* já destruído */ }
      throw error;
    }
  };

  let lastError;
  if (track.source !== 'soundcloud') {
    for (const client of (deps.clients ?? YOUTUBE_PLAYER_CLIENTS)) {
      try {
        return await tryCandidate(track, client, `YouTube/${clientLabel(client)}`);
      } catch (error) {
        lastError = error;
        if (!isFallbackWorthyError(error)) throw error;
      }
    }
    console.error(`[música] YouTube bloqueou "${track.title}"; tentando SoundCloud`);
  }

  // Fonte alternativa: candidatos já resolvidos ou busca agora pelo título.
  let candidates = track.source === 'soundcloud'
    ? [track, ...(track.alternates ?? [])]
    : [];
  if (!candidates.length && deps.resolveSoundCloudCandidates) {
    try {
      candidates = await deps.resolveSoundCloudCandidates(track.query || track.title, track.duration);
    } catch (error) {
      console.error(`[música] busca no SoundCloud falhou: ${String(error?.message ?? error).slice(0, 300)}`);
      lastError = lastError ?? error;
    }
  }
  for (const candidate of candidates.slice(0, SOUNDCLOUD_MAX_CANDIDATES)) {
    try {
      const audio = await tryCandidate(candidate, null, 'SoundCloud');
      return { ...audio, fallback: track.source !== 'soundcloud' || candidate !== track };
    } catch (error) {
      lastError = error; // DRM/prévia/falha: próximo candidato
    }
  }
  const error = lastError ?? new Error('Nenhuma fonte entregou áudio.');
  console.error(`[música] nenhuma fonte entregou áudio pra "${track.title}"`);
  throw error;
}

function killCurrentProcess(queue) {
  try { queue.currentProcess?.kill('SIGKILL'); } catch { /* já encerrou */ }
  queue.currentProcess = null;
}

function logVoice(queue, message) {
  console.log(`[voz] guild=${queue.guildId ?? '?'} ${message}`);
}

function leaveVoice(guildId, queue, queueMap = queues, reason = 'fila encerrada') {
  logVoice(queue, `saindo do canal de voz: ${reason}`);
  killCurrentProcess(queue);
  try { queue.connection.destroy(); } catch { /* conexão já destruída */ }
  queueMap.delete(guildId);
}

// Aguarda a conexão ficar Ready antes de tocar. Sem biblioteca de
// criptografia de voz (libsodium-wrappers) a conexão nunca fica Ready,
// o bot aparece "áudio desativado" e cai — por isso timeout aqui avisa
// no canal e limpa, em vez de ficar mutado parado.
async function waitForVoiceReady(queue, entersStateFn = entersState, ms = 20_000) {
  const status = queue.connection?.state?.status;
  if (!status || status === VoiceConnectionStatus.Ready) return true;
  logVoice(queue, `aguardando conexão de voz ficar pronta (estado atual: ${status})`);
  await entersStateFn(queue.connection, VoiceConnectionStatus.Ready, ms);
  logVoice(queue, 'conexão de voz pronta');
  return true;
}

async function playNext(guildId, deps = {}) {
  const queueMap = deps.queues ?? queues;
  const queue = queueMap.get(guildId);
  if (!queue || queue.starting) return;
  queue.starting = true;
  try {
    const track = queue.tracks.shift();
    if (!track) {
      queue.textChannel.send('Fila finalizada. Saindo do canal de voz.').catch(() => {});
      leaveVoice(guildId, queue, queueMap, 'fila finalizada');
      return;
    }
    try {
      await waitForVoiceReady(queue, deps.entersState ?? entersState, deps.voiceReadyTimeoutMs ?? 20_000);
    } catch (error) {
      console.error('[voz] Conexão de voz não ficou pronta a tempo:', error);
      queue.tracks.length = 0;
      queue.textChannel.send('Não consegui conectar no canal de voz a tempo. Confira as permissões **Conectar** e **Falar** do Aru nesse canal e tente de novo.').catch(() => {});
      leaveVoice(guildId, queue, queueMap, 'timeout aguardando conexão de voz pronta');
      return;
    }
    try {
      logVoice(queue, `iniciando faixa: ${track.title}`);
      const audio = await openAudioStreamWithFallback(track, {
        ...deps,
        resolveSoundCloudCandidates: deps.resolveSoundCloudCandidates
          ?? ((q, d) => resolveSoundCloudCandidates(q, deps.runner, d)),
        onProcess: subprocess => { queue.currentProcess = subprocess; },
      });
      queue.currentProcess = audio.process ?? null;
      if (queueMap.get(guildId) !== queue) {
        // /parar durante as tentativas: não toca numa fila já encerrada.
        killCurrentProcess(queue);
        return;
      }
      const playing = audio.track ?? track;
      logVoice(queue, `primeiros bytes de áudio recebidos (fonte ${audio.source ?? 'youtube'}): ${playing.title}`);
      const resource = deps.createResource
        ? deps.createResource(audio.stream, playing)
        : createAudioResource(audio.stream, { inputType: StreamType.Arbitrary, metadata: playing });
      queue.player.play(resource);
      queue.textChannel.send(audio.source === 'soundcloud'
        ? `🎶 YouTube bloqueou aqui, tocando versão do SoundCloud: **${playing.title}** (pode ser cover/remix).`
        : `🎶 Tocando agora: **${playing.title}**`).catch(() => {});
    } catch (error) {
      console.error('Falha ao reproduzir faixa:', error);
      killCurrentProcess(queue);
      if (queue.tracks.length) {
        queue.textChannel.send(`Não consegui reproduzir **${track.title}**. ${friendlyMusicError(error)} Pulando para a próxima.`).catch(() => {});
        queue.starting = false;
        await playNext(guildId, deps);
      } else {
        queue.textChannel.send(`Não consegui reproduzir **${track.title}**. ${friendlyMusicError(error)} Saindo do canal de voz.`).catch(() => {});
        leaveVoice(guildId, queue, queueMap);
      }
    }
  } catch (error) {
    // Blindagem final: erro de música nunca derruba o processo.
    console.error('Erro inesperado ao avançar a fila de música:', error);
    try { leaveVoice(guildId, queue, queueMap); } catch { /* nada a fazer */ }
  } finally {
    queue.starting = false;
  }
}

function createQueue(guild, voiceChannel, textChannel) {
  // Play (não Pause): se o subscriber registrar um instante depois do
  // play(), Pause deixava a faixa pausada pra sempre, sem som.
  const player = createAudioPlayer({ behaviors: { noSubscriber: NoSubscriberBehavior.Play } });
  const connection = joinVoiceChannel({
    channelId: voiceChannel.id,
    guildId: guild.id,
    adapterCreator: guild.voiceAdapterCreator,
    // selfDeaf: true fazia o bot aparecer com "áudio desativado".
    selfDeaf: false,
    selfMute: false,
  });
  const queue = { guildId: guild.id, player, connection, tracks: [], textChannel, currentProcess: null, starting: false };
  connection.subscribe(player);
  logVoice(queue, `entrando no canal de voz ${voiceChannel.id}`);
  connection.on('stateChange', (oldState, newState) => {
    const reason = newState.status === VoiceConnectionStatus.Disconnected
      ? ` (motivo: ${newState.reason ?? 'desconhecido'})`
      : '';
    logVoice(queue, `conexão ${oldState.status} -> ${newState.status}${reason}`);
  });
  player.on('stateChange', (oldState, newState) => {
    if (oldState.status !== newState.status) {
      logVoice(queue, `player ${oldState.status} -> ${newState.status}`);
    }
  });
  connection.on(VoiceConnectionStatus.Disconnected, async () => {
    try {
      await Promise.race([
        entersState(connection, VoiceConnectionStatus.Signalling, 5_000),
        entersState(connection, VoiceConnectionStatus.Connecting, 5_000),
      ]);
      logVoice(queue, 'desconexão temporária, reconectando (troca de canal?)');
    } catch {
      leaveVoice(guild.id, queue, queues, 'desconectado sem reconectar em 5s');
    }
  });
  connection.on('error', error => console.error('[voz] Erro na conexão de voz:', error));
  player.on(AudioPlayerStatus.Idle, () => {
    killCurrentProcess(queue);
    void playNext(guild.id).catch(error => console.error('Erro ao avançar a fila:', error));
  });
  player.on('error', error => {
    // O player emite Idle logo após o erro; quem avança a fila é o Idle,
    // pra não pular duas faixas.
    console.error('[voz] Erro no player de musica:', error);
    killCurrentProcess(queue);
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
    // Timeout de segurança além dos internos da busca; a resolução pode
    // tentar mais de um cliente do player se tomar bloqueio anti-bot.
    track = await withTimeout(resolve(query), 35_000, 'A busca da música');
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
  if (queue.player.state.status === AudioPlayerStatus.Idle && !queue.starting) {
    await interaction.editReply(`Adicionada: **${track.title}** (${formatDuration(track.duration)}).`);
    void Promise.resolve(startNext(guildId)).catch(error => console.error('Erro ao iniciar reprodução:', error));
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
    const queueMap = deps.queues ?? queues;
    const queue = queueMap.get(guildId);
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
      killCurrentProcess(queue);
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
      killCurrentProcess(queue);
      queue.player.stop(true);
      leaveVoice(guildId, queue, queueMap);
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

module.exports = {
  execute,
  _internals: {
    classifyQuery,
    executePlay,
    formatDuration,
    friendlyMusicError,
    isFallbackWorthyError,
    fetchYoutubeOEmbedTitle,
    openAudioStreamWithFallback,
    playerClientArgs,
    resolveSoundCloudCandidates,
    SOUNDCLOUD_MAX_CANDIDATES,
    YOUTUBE_ATTEMPT_TIMEOUT_MS,
    playNext,
    YOUTUBE_PLAYER_CLIENTS,
    resolveTrack,
    resolveYtDlpPath,
    waitForFirstBytes,
    waitForVoiceReady,
    withTimeout,
  },
};
