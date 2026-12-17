const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');
const { _internals } = require('../src/music');
const { commands } = require('../src/commands');

const { classifyQuery, formatDuration, friendlyMusicError, openAudioStreamWithFallback, playNext, playerClientArgs, resolveTrack, resolveYtDlpPath, withTimeout, YOUTUBE_PLAYER_CLIENTS } = _internals;

test('classifyQuery distingue link de vídeo, playlist, outro site e busca', () => {
  assert.equal(classifyQuery('https://www.youtube.com/watch?v=abc').kind, 'youtube-video');
  assert.equal(classifyQuery('https://youtu.be/abc123').kind, 'youtube-video');
  assert.equal(classifyQuery('https://www.youtube.com/shorts/abc123').kind, 'youtube-video');
  assert.equal(classifyQuery('https://music.youtube.com/watch?v=abc&list=xyz').kind, 'youtube-video');
  assert.equal(classifyQuery('https://www.youtube.com/playlist?list=xyz').kind, 'youtube-playlist');
  assert.equal(classifyQuery('https://open.spotify.com/track/abc').kind, 'other-url');
  assert.deepEqual(classifyQuery('  lofi hip hop  '), { kind: 'search', query: 'lofi hip hop' });
  assert.equal(classifyQuery('   ').kind, 'empty');
});

test('resolveTrack busca por nome via ytsearch1 e usa o primeiro resultado', async () => {
  const runner = async target => {
    assert.equal(target, 'ytsearch1:lofi');
    return { entries: [{ title: 'Lofi Mix', url: 'https://youtube.com/watch?v=1', duration: 180 }] };
  };
  assert.deepEqual(await resolveTrack('lofi', runner), {
    title: 'Lofi Mix', url: 'https://youtube.com/watch?v=1', duration: 180,
  });
});

test('resolveTrack aceita link de vídeo e retorna null sem resultado', async () => {
  const runner = async target => (target.startsWith('ytsearch1:')
    ? { entries: [] }
    : { title: 'Vídeo', webpage_url: target, duration: 60 });
  const track = await resolveTrack('https://www.youtube.com/watch?v=abc', runner);
  assert.equal(track.title, 'Vídeo');
  assert.equal(await resolveTrack('nada a ver xyz', runner), null);
});

test('resolveTrack rejeita playlist e link de outro site sem chamar o yt-dlp', async () => {
  const runner = async () => { throw new Error('não deveria chamar'); };
  await assert.rejects(resolveTrack('https://www.youtube.com/playlist?list=xyz', runner), /Playlist ainda não/);
  await assert.rejects(resolveTrack('https://open.spotify.com/track/abc', runner), /Só consigo tocar do YouTube/);
});

test('friendlyMusicError traduz idade, indisponível e bloqueio 429', () => {
  assert.match(friendlyMusicError(new Error('Sign in to confirm your age')), /restrição de idade/);
  assert.match(friendlyMusicError(new Error('Video unavailable')), /indisponível/);
  assert.match(friendlyMusicError(new Error('ERROR: Got 429 from the request')), /bloqueou temporariamente/);
  assert.match(friendlyMusicError(Object.assign(new Error('yt-dlp falhou'), { stderr: 'HTTP Error 429: Too Many Requests' })), /bloqueou temporariamente/);
  assert.match(friendlyMusicError(new Error('qualquer coisa')), /Não consegui/);
});

test('formatDuration formata e trata live', () => {
  assert.equal(formatDuration(185), '3:05');
  assert.equal(formatDuration(0), 'ao vivo');
  assert.equal(formatDuration(undefined), 'ao vivo');
});

test('comandos de música registrados para o deploy', () => {
  const names = commands.map(command => command.name);
  for (const name of ['play', 'fila', 'pular', 'pausar', 'retomar', 'parar']) {
    assert.ok(names.includes(name), `faltando /${name}`);
  }
  const play = commands.find(command => command.name === 'play');
  assert.equal(play.options[0].name, 'busca');
  assert.equal(play.options[0].required, true);
});

// --- Timeout do /play: defer imediato ---
const { execute } = require('../src/music');

function mockInteraction(overrides = {}) {
  const calls = [];
  const interaction = {
    commandName: 'play',
    guildId: 'guild-1',
    channelId: 'canal-1',
    channel: { id: 'canal-1' },
    user: { id: 'user-1' },
    client: { user: { id: 'bot-1' } },
    member: null,
    guild: { id: 'guild-1', members: { me: null, fetch: async () => null } },
    options: { getString: () => 'lofi' },
    deferReply: async () => { calls.push('deferReply'); },
    editReply: async content => { calls.push(['editReply', content]); },
    reply: async () => { calls.push('reply'); },
    followUp: async () => { calls.push('followUp'); },
    ...overrides,
  };
  return { interaction, calls };
}

test('/play defere como primeira ação mesmo sem canal de voz e com member null', async () => {
  const { interaction, calls } = mockInteraction();
  await execute(interaction, { resolveTrack: async () => { throw new Error('não deveria buscar'); } });
  assert.equal(calls[0], 'deferReply');
  assert.deepEqual(calls[1], ['editReply', 'Entre em um canal de voz antes de pedir uma música.']);
  assert.ok(!calls.includes('reply'));
});

test('/play busca o membro quando member vem parcial sem voice', async () => {
  const voiceChannel = { id: 'voz-1', permissionsFor: () => ({ has: () => true }) };
  const { interaction, calls } = mockInteraction({
    member: { voice: undefined },
    guild: {
      id: 'guild-1',
      members: {
        me: { id: 'bot-1' },
        fetch: async id => (id === 'user-1' ? { voice: { channel: voiceChannel } } : null),
      },
    },
  });
  await execute(interaction, {
    resolveTrack: async () => null,
    queues: new Map(),
  });
  assert.equal(calls[0], 'deferReply');
  assert.match(calls[1][1], /Não encontrei essa música/);
});

test('/play responde editReply quando a busca falha', async () => {
  const voiceChannel = { id: 'voz-1', permissionsFor: () => ({ has: () => true }) };
  const { interaction, calls } = mockInteraction({
    member: { voice: { channel: voiceChannel } },
    guild: { id: 'guild-1', members: { me: { id: 'bot-1' }, fetch: async () => null } },
  });
  await execute(interaction, {
    resolveTrack: async () => { throw new Error('Status code: 403'); },
    queues: new Map(),
  });
  assert.equal(calls[0], 'deferReply');
  assert.match(calls[1][1], /bloqueou temporariamente/);
});

test('/play não quebra se o defer falhar (interação expirada)', async () => {
  const { interaction, calls } = mockInteraction({
    deferReply: async () => { calls.push('deferReply'); throw new Error('Unknown interaction'); },
  });
  await execute(interaction, { resolveTrack: async () => null });
  assert.deepEqual(calls, ['deferReply']);
});

// --- Crash/sem som: 429 e rejeição tardia não derrubam o processo ---

test('/play com 429 na busca responde mensagem amigável sem quebrar', async () => {
  const voiceChannel = { id: 'voz-1', permissionsFor: () => ({ has: () => true }) };
  const { interaction, calls } = mockInteraction({
    member: { voice: { channel: voiceChannel } },
    guild: { id: 'guild-1', members: { me: { id: 'bot-1' }, fetch: async () => null } },
  });
  await execute(interaction, {
    resolveTrack: async () => { throw new Error('Error: Got 429 from the request'); },
    queues: new Map(),
  });
  assert.equal(calls[0], 'deferReply');
  assert.match(calls[1][1], /bloqueou temporariamente/);
});

test('withTimeout não gera unhandledRejection quando a promise rejeita depois do timeout', async () => {
  let unhandled = null;
  const onUnhandled = reason => { unhandled = reason; };
  process.on('unhandledRejection', onUnhandled);
  try {
    const late = new Promise((_, reject) => setTimeout(() => reject(new Error('Got 429 from the request')), 30));
    await assert.rejects(withTimeout(late, 5, 'A consulta'), /demorou demais/);
    await new Promise(resolve => setTimeout(resolve, 80));
    assert.equal(unhandled, null);
  } finally {
    process.removeListener('unhandledRejection', onUnhandled);
  }
});

function mockQueue(tracks) {
  const sent = [];
  const queue = {
    tracks: [...tracks],
    starting: false,
    currentProcess: null,
    textChannel: { send: async content => { sent.push(content); } },
    connection: { joinConfig: { channelId: 'voz-1' }, destroyed: false, destroy() { this.destroyed = true; } },
    player: {
      state: { status: 'idle', resource: null },
      played: null,
      play(resource) { this.played = resource; },
      stop() {},
    },
  };
  return { queue, sent };
}

test('playNext com 429 no stream avisa no canal e sai da voz com fila vazia', async () => {
  const track = { title: 'Música X', url: 'https://youtube.com/watch?v=1', duration: 100 };
  const { queue, sent } = mockQueue([track]);
  const queues = new Map([['guild-1', queue]]);
  await playNext('guild-1', {
    queues,
    createStream: () => { throw new Error('ERROR: Got 429 from the request'); },
  });
  assert.equal(queue.connection.destroyed, true);
  assert.equal(queues.has('guild-1'), false);
  assert.match(sent[0], /Não consegui reproduzir/);
  assert.match(sent[0], /bloqueou temporariamente/);
  assert.match(sent[0], /Saindo do canal de voz/);
});

test('playNext pula pra próxima faixa quando uma falha e a fila tem outra', async () => {
  const bad = { title: 'Ruim', url: 'https://youtube.com/watch?v=bad', duration: 10 };
  const good = { title: 'Boa', url: 'https://youtube.com/watch?v=good', duration: 20 };
  const { queue, sent } = mockQueue([bad, good]);
  const queues = new Map([['guild-1', queue]]);
  await playNext('guild-1', {
    queues,
    createStream: track => {
      if (track === bad) throw new Error('HTTP Error 429: Too Many Requests');
      return { stream: Readable.from([Buffer.from('audio')]), process: null, getStderr: () => '' };
    },
    createResource: (stream, track) => ({ stream, metadata: track }),
  });
  assert.equal(queue.player.played.metadata, good);
  assert.equal(queue.connection.destroyed, false);
  assert.match(sent[0], /Pulando para a próxima/);
  assert.match(sent[1], /Tocando agora: \*\*Boa\*\*/);
});

test('playNext toca a faixa quando o stream entrega áudio', async () => {
  const track = { title: 'Música Y', url: 'https://youtube.com/watch?v=2', duration: 100 };
  const { queue, sent } = mockQueue([track]);
  const queues = new Map([['guild-1', queue]]);
  await playNext('guild-1', {
    queues,
    createStream: () => ({ stream: Readable.from([Buffer.from('audio')]), process: null, getStderr: () => '' }),
    createResource: (stream, t) => ({ stream, metadata: t }),
  });
  assert.equal(queue.player.played.metadata, track);
  assert.match(sent[0], /Tocando agora: \*\*Música Y\*\*/);
});

// --- Build no Render: yt-dlp standalone, sem Python ---
test('resolveYtDlpPath prefere YT_DLP_PATH, depois bin/ local, depois PATH', () => {
  assert.equal(resolveYtDlpPath({ YT_DLP_PATH: '/opt/yt-dlp' }, () => true), '/opt/yt-dlp');
  assert.match(resolveYtDlpPath({}, () => true), /bin[/\\]yt-dlp(\.exe)?$/);
  assert.equal(resolveYtDlpPath({}, () => false), 'yt-dlp');
});

test('script de download escolhe o asset standalone certo por plataforma', () => {
  const { assetForPlatform, expectedHash } = require('../scripts/baixar-yt-dlp');
  assert.equal(assetForPlatform('linux', 'x64'), 'yt-dlp_linux');
  assert.equal(assetForPlatform('linux', 'arm64'), 'yt-dlp_linux_aarch64');
  assert.equal(assetForPlatform('win32', 'x64'), 'yt-dlp.exe');
  assert.equal(assetForPlatform('freebsd', 'x64'), null);
  const sums = `${'a'.repeat(64)}  yt-dlp_linux\n${'b'.repeat(64)}  yt-dlp.exe\n`;
  assert.equal(expectedHash(sums, 'yt-dlp_linux'), 'a'.repeat(64));
  assert.equal(expectedHash(sums, 'yt-dlp_macos'), null);
});

// --- Voz sem som/desconectando: criptografia, Ready e timeout ---
test('biblioteca de criptografia de voz presente (libsodium-wrappers)', () => {
  const { generateDependencyReport } = require('@discordjs/voice');
  assert.match(generateDependencyReport(), /libsodium-wrappers: \d/);
});

test('playNext com timeout de conexão de voz avisa no canal e limpa a fila', async () => {
  const track = { title: 'Música Z', url: 'https://youtube.com/watch?v=3', duration: 100 };
  const { queue, sent } = mockQueue([track, { title: 'Outra', url: 'x', duration: 1 }]);
  queue.guildId = 'guild-1';
  queue.connection.state = { status: 'connecting' };
  const queues = new Map([['guild-1', queue]]);
  await playNext('guild-1', {
    queues,
    entersState: async () => { throw new Error('timeout'); },
    createStream: () => { throw new Error('não deveria buscar áudio sem conexão pronta'); },
  });
  assert.equal(queue.connection.destroyed, true);
  assert.equal(queues.has('guild-1'), false);
  assert.equal(queue.tracks.length, 0);
  assert.match(sent[0], /Não consegui conectar no canal de voz a tempo/);
});

test('waitForVoiceReady resolve de imediato se já estiver Ready', async () => {
  const { waitForVoiceReady } = _internals;
  const queue = { guildId: 'g', connection: { state: { status: 'ready' } } };
  assert.equal(await waitForVoiceReady(queue, async () => { throw new Error('não deveria esperar'); }), true);
});

// --- Bloqueio anti-bot na extração: cadeia de clientes do player ---
test('cadeia de clientes começa nos alternativos e termina no default', () => {
  assert.deepEqual(YOUTUBE_PLAYER_CLIENTS, ['tv_embedded', 'android_vr', 'ios', 'tv', 'web_safari', 'mweb', null]);
  assert.deepEqual(playerClientArgs('ios'), ['--extractor-args', 'youtube:player_client=ios']);
  assert.deepEqual(playerClientArgs(null), []);
});

test('friendlyMusicError traduz Failed to extract any player response como anti-bot', () => {
  assert.match(
    friendlyMusicError(new Error('ERROR: [youtube] abc: Failed to extract any player response')),
    /bloqueou temporariamente/,
  );
});

test('fallback: primeiro cliente falha sem bytes, segundo entrega áudio', async () => {
  const track = { title: 'Música F', url: 'https://youtube.com/watch?v=f', duration: 10 };
  const tried = [];
  const audio = await openAudioStreamWithFallback(track, {
    clients: ['android_vr', 'ios'],
    createStream: (t, client) => {
      tried.push(client);
      if (client === 'android_vr') {
        return { stream: Readable.from([]), process: null, getStderr: () => 'Failed to extract any player response' };
      }
      return { stream: Readable.from([Buffer.from('audio')]), process: null, getStderr: () => '' };
    },
  });
  assert.deepEqual(tried, ['android_vr', 'ios']);
  assert.equal(audio.client, 'ios');
});

test('fallback: todos os clientes falham e o erro sobe pra mensagem amigável', async () => {
  const track = { title: 'Música G', url: 'https://youtube.com/watch?v=g', duration: 10 };
  const tried = [];
  await assert.rejects(
    openAudioStreamWithFallback(track, {
      clients: ['android_vr', 'ios', null],
      createStream: (t, client) => {
        tried.push(client);
        throw new Error('ERROR: Sign in to confirm you’re not a bot');
      },
    }),
    /not a bot/,
  );
  assert.deepEqual(tried, ['android_vr', 'ios', null]);
});

test('fallback não insiste em outro cliente pra vídeo indisponível', async () => {
  const track = { title: 'Música H', url: 'https://youtube.com/watch?v=h', duration: 10 };
  let calls = 0;
  await assert.rejects(
    openAudioStreamWithFallback(track, {
      clients: ['android_vr', 'ios'],
      createStream: () => { calls += 1; throw new Error('Video unavailable'); },
    }),
    /unavailable/,
  );
  assert.equal(calls, 1);
});

test('playNext anuncia Tocando agora só após fallback entregar bytes', async () => {
  const track = { title: 'Música I', url: 'https://youtube.com/watch?v=i', duration: 10 };
  const { queue, sent } = mockQueue([track]);
  queue.guildId = 'guild-1';
  const queues = new Map([['guild-1', queue]]);
  await playNext('guild-1', {
    queues,
    clients: ['android_vr', 'tv'],
    createStream: (t, client) => (client === 'android_vr'
      ? { stream: Readable.from([]), process: null, getStderr: () => 'HTTP Error 403: Forbidden' }
      : { stream: Readable.from([Buffer.from('audio')]), process: null, getStderr: () => '' }),
    createResource: (stream, t) => ({ stream, metadata: t }),
  });
  assert.equal(queue.player.played.metadata, track);
  assert.deepEqual(sent, ['🎶 Tocando agora: **Música I**']);
});

test('playNext com todos os clientes bloqueados avisa anti-bot e sai da voz', async () => {
  const track = { title: 'Música J', url: 'https://youtube.com/watch?v=j', duration: 10 };
  const { queue, sent } = mockQueue([track]);
  queue.guildId = 'guild-1';
  const queues = new Map([['guild-1', queue]]);
  await playNext('guild-1', {
    queues,
    clients: ['android_vr', 'ios'],
    createStream: () => { throw new Error('Failed to extract any player response'); },
  });
  assert.equal(queue.connection.destroyed, true);
  assert.equal(queues.has('guild-1'), false);
  assert.match(sent[0], /Não consegui reproduzir/);
  assert.match(sent[0], /bloqueou temporariamente/);
  assert.match(sent[0], /Saindo do canal de voz/);
});

test('resolveTrack tenta o próximo cliente quando a resolução toma anti-bot', async () => {
  const tried = [];
  const runner = async (target, client) => {
    tried.push(client);
    if (client === 'tv_embedded') throw new Error('Failed to extract any player response');
    return { title: 'Vídeo', webpage_url: target, duration: 60 };
  };
  const track = await resolveTrack('https://www.youtube.com/watch?v=abc', runner);
  assert.equal(track.title, 'Vídeo');
  assert.deepEqual(tried, ['tv_embedded', 'android_vr']);
});
