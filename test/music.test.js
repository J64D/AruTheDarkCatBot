const { test } = require('node:test');
const assert = require('node:assert/strict');
const { _internals } = require('../src/music');
const { commands } = require('../src/commands');

const { classifyQuery, formatDuration, friendlyMusicError, resolveTrack } = _internals;

const fakeValidate = text => {
  if (text.includes('youtube.com/watch')) return 'video';
  if (text.includes('list=')) return 'playlist';
  return false;
};

test('classifyQuery distingue link de vídeo, playlist, outro site e busca', () => {
  assert.equal(classifyQuery('https://www.youtube.com/watch?v=abc', fakeValidate).kind, 'youtube-video');
  assert.equal(classifyQuery('https://www.youtube.com/playlist?list=xyz', fakeValidate).kind, 'youtube-playlist');
  assert.equal(classifyQuery('https://open.spotify.com/track/abc', fakeValidate).kind, 'other-url');
  assert.deepEqual(classifyQuery('  lofi hip hop  ', fakeValidate), { kind: 'search', query: 'lofi hip hop' });
  assert.equal(classifyQuery('   ', fakeValidate).kind, 'empty');
});

test('resolveTrack busca por nome e usa o primeiro resultado', async () => {
  const fakePlay = {
    yt_validate: fakeValidate,
    search: async (query, options) => {
      assert.equal(query, 'lofi');
      assert.equal(options.limit, 1);
      return [{ title: 'Lofi Mix', url: 'https://youtube.com/watch?v=1', durationInSec: 180 }];
    },
    video_basic_info: async () => { throw new Error('não deveria chamar'); },
  };
  assert.deepEqual(await resolveTrack('lofi', fakePlay), {
    title: 'Lofi Mix', url: 'https://youtube.com/watch?v=1', duration: 180,
  });
});

test('resolveTrack aceita link de vídeo e retorna null sem resultado', async () => {
  const fakePlay = {
    yt_validate: fakeValidate,
    search: async () => [],
    video_basic_info: async url => ({ video_details: { title: 'Vídeo', url, durationInSec: 60 } }),
  };
  const track = await resolveTrack('https://www.youtube.com/watch?v=abc', fakePlay);
  assert.equal(track.title, 'Vídeo');
  assert.equal(await resolveTrack('nada a ver xyz', fakePlay), null);
});

test('resolveTrack rejeita playlist e link de outro site com mensagem clara', async () => {
  const fakePlay = { yt_validate: fakeValidate, search: async () => [], video_basic_info: async () => ({}) };
  await assert.rejects(resolveTrack('https://www.youtube.com/playlist?list=xyz', fakePlay), /Playlist ainda não/);
  await assert.rejects(resolveTrack('https://open.spotify.com/track/abc', fakePlay), /Só consigo tocar do YouTube/);
});

test('friendlyMusicError traduz idade, indisponível e bloqueio', () => {
  assert.match(friendlyMusicError(new Error('Sign in to confirm your age')), /restrição de idade/);
  assert.match(friendlyMusicError(new Error('Video unavailable')), /indisponível/);
  assert.match(friendlyMusicError(new Error('Status code: 403')), /bloqueou temporariamente/);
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
