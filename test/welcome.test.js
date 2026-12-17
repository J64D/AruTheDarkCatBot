const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  buildWelcomeMessage,
  findRoleByName,
  handleMemberAdd,
  isWelcomeChannelName,
  pickWelcomeChannel,
  shouldWelcome,
} = require('../src/welcome');

const channel = (id, name, extra = {}) => ({ id, name, type: 0, send: async () => {}, ...extra });

test('isWelcomeChannelName reconhece boas-vindas e welcome', () => {
  assert.equal(isWelcomeChannelName('boas-vindas'), true);
  assert.equal(isWelcomeChannelName('🎉・boas-vindas'), true);
  assert.equal(isWelcomeChannelName('welcome'), true);
  assert.equal(isWelcomeChannelName('geral'), false);
});

test('pickWelcomeChannel: env > /boasvindas > nome > sistema', () => {
  const channels = [channel('1', 'geral'), channel('2', 'boas-vindas'), channel('3', 'anuncios')];
  const system = channel('9', 'sistema');
  assert.equal(pickWelcomeChannel(channels, { systemChannel: system }).id, '2');
  assert.equal(pickWelcomeChannel(channels, { configuredChannelId: '3', systemChannel: system }).id, '3');
  assert.equal(pickWelcomeChannel(channels, { envChannelId: '1', configuredChannelId: '3' }).id, '1');
  assert.equal(pickWelcomeChannel([channel('1', 'geral')], { systemChannel: system }).id, '9');
  assert.equal(pickWelcomeChannel([channel('1', 'geral')], {}), null);
  // Canal de voz (type 2) com nome de boas-vindas não serve.
  assert.equal(pickWelcomeChannel([channel('4', 'boas-vindas', { type: 2 })], {}), null);
});

test('findRoleByName ignora caixa/acento e cargos gerenciados', () => {
  const roles = [
    { id: '1', name: 'Admin' },
    { id: '2', name: 'MEMBRO' },
    { id: '3', name: 'Membro', managed: true },
  ];
  assert.equal(findRoleByName(roles, 'Membro').id, '2');
  assert.equal(findRoleByName(roles, 'Inexistente'), null);
});

test('buildWelcomeMessage menciona, convida a se apresentar e pergunta o que cria', () => {
  const message = buildWelcomeMessage({ mention: '<@42>', guildName: 'Scarlet Studio World', memberCount: 7 });
  assert.match(message, /<@42>/);
  assert.match(message, /Scarlet Studio World/);
  assert.match(message, /jogo, código, arte ou voz/);
  assert.match(message, /membro nº 7/);
});

test('shouldWelcome bloqueia rejoin rápido e libera depois da janela', () => {
  const seen = new Map();
  assert.equal(shouldWelcome('g:u', 1_000, seen), true);
  assert.equal(shouldWelcome('g:u', 2_000, seen), false);
  assert.equal(shouldWelcome('g:u', 1_000 + 11 * 60 * 1000, seen), true);
});

function fakeMember({ roles = [], channels = [], manageRoles = true, botHighest = 10 } = {}) {
  const sent = [];
  const added = [];
  const created = [];
  const member = {
    id: '42',
    user: { tag: 'novo#0001', bot: false },
    roles: {
      cache: { has: () => false },
      add: async role => { added.push(role); },
    },
    guild: {
      id: 'g1',
      name: 'Scarlet Studio World',
      memberCount: 7,
      systemChannel: null,
      members: { me: { permissions: { has: () => manageRoles }, roles: { highest: { position: botHighest } } } },
      roles: {
        cache: new Map(roles.map(role => [role.id, role])),
        create: async options => {
          const role = { id: 'novo-cargo', position: options.position, ...options };
          created.push(role);
          return role;
        },
      },
      channels: {
        cache: new Map(channels.map(ch => [ch.id, {
          ...ch,
          isTextBased: () => ch.type === 0,
          send: async payload => { sent.push(payload); },
        }])),
      },
    },
  };
  return { member, sent, added, created };
}

const silent = { log: () => {}, warn: () => {} };

test('handleMemberAdd cria o cargo Membro abaixo do bot, atribui e dá boas-vindas', async () => {
  const { member, sent, added, created } = fakeMember({ channels: [{ id: 'c1', name: 'boas-vindas', type: 0 }] });
  const result = await handleMemberAdd(member, { env: {}, logger: silent, now: 0 });
  assert.equal(created.length, 1);
  assert.equal(created[0].name, 'Membro');
  assert.ok(created[0].position < 10);
  assert.equal(added.length, 1);
  assert.equal(result.roleAssigned, true);
  assert.equal(result.welcomed, true);
  assert.equal(result.channelId, 'c1');
  assert.match(sent[0].content, /<@42>/);
});

test('handleMemberAdd usa cargo existente e respeita WELCOME_ROLE_NAME', async () => {
  const { member, added, created } = fakeMember({
    roles: [{ id: 'r1', name: 'Visitante', position: 1 }],
    channels: [{ id: 'c1', name: 'welcome', type: 0 }],
  });
  const result = await handleMemberAdd(member, { env: { WELCOME_ROLE_NAME: 'Visitante' }, logger: silent, now: 20*60*1000 });
  assert.equal(created.length, 0);
  assert.equal(added[0].id, 'r1');
  assert.equal(result.welcomed, true);
});

test('handleMemberAdd sem ManageRoles não quebra e ainda dá boas-vindas', async () => {
  const warnings = [];
  const { member, added } = fakeMember({
    channels: [{ id: 'c1', name: 'boas-vindas', type: 0 }],
    manageRoles: false,
  });
  const result = await handleMemberAdd(member, { env: {}, logger: { log: () => {}, warn: msg => warnings.push(msg) }, now: 40*60*1000 });
  assert.equal(added.length, 0);
  assert.equal(result.roleAssigned, false);
  assert.equal(result.welcomed, true);
  assert.match(warnings.join(' '), /ManageRoles/);
});

test('handleMemberAdd com cargo acima do bot loga e não atribui', async () => {
  const warnings = [];
  const { member, added } = fakeMember({
    roles: [{ id: 'r1', name: 'Membro', position: 10 }],
    channels: [{ id: 'c1', name: 'boas-vindas', type: 0 }],
    botHighest: 10,
  });
  const result = await handleMemberAdd(member, { env: {}, logger: { log: () => {}, warn: msg => warnings.push(msg) }, now: 60*60*1000 });
  assert.equal(added.length, 0);
  assert.equal(result.roleAssigned, false);
  assert.match(warnings.join(' '), /acima/);
});

test('handleMemberAdd sem canal loga sem quebrar; bot é ignorado', async () => {
  const warnings = [];
  const { member } = fakeMember({ channels: [{ id: 'c1', name: 'geral', type: 0 }] });
  const result = await handleMemberAdd(member, { env: {}, logger: { log: () => {}, warn: msg => warnings.push(msg) }, now: 80*60*1000 });
  assert.equal(result.welcomed, false);
  assert.equal(result.roleAssigned, true);
  assert.match(warnings.join(' '), /Nenhum canal de boas-vindas/);

  const bot = fakeMember({ channels: [{ id: 'c1', name: 'boas-vindas', type: 0 }] });
  bot.member.user.bot = true;
  bot.member.id = '99';
  const botResult = await handleMemberAdd(bot.member, { env: {}, logger: silent, now: 100*60*1000 });
  assert.deepEqual(botResult, { roleAssigned: false, welcomed: false, channelId: null });
});
