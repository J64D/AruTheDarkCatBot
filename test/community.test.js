const { test } = require('node:test');
const assert = require('node:assert/strict');
const { _internals } = require('../src/community');
const { commands } = require('../src/commands');

const { addAchievement, cooldown, personalityLine, rewardLine, shopItems, trivia } = _internals;

test('addAchievement adiciona uma vez só, sem duplicar', () => {
  const member = { achievements: [] };
  addAchievement(member, 'Fortuna Rubra');
  addAchievement(member, 'Fortuna Rubra');
  assert.deepEqual(member.achievements, ['Fortuna Rubra']);
});

test('cooldown libera na primeira vez e bloqueia na segunda', () => {
  const member = { cooldowns: {} };
  assert.equal(cooldown(member, 'aventura', 60_000), 0);
  const remaining = cooldown(member, 'aventura', 60_000);
  assert.ok(remaining >= 1, 'deve retornar minutos restantes');
});

test('cooldown expirado libera de novo', () => {
  const member = { cooldowns: { sonho: Date.now() - 1000 } };
  assert.equal(cooldown(member, 'sonho', 60_000), 0);
});

test('personalityLine retorna frase da personalidade e fallback', () => {
  assert.match(personalityLine({ personality: 'fofo' }), /orgulhoso/);
  assert.match(personalityLine({ personality: 'inexistente' }), /jornada/);
  assert.match(personalityLine({}), /jornada/);
});

test('rewardLine formata valor com a moeda do servidor', () => {
  assert.match(rewardLine(50, 'servidor-teste'), /^\*\*\+50 .+\*\*$/);
});

test('loja tem itens com preço positivo', () => {
  for (const item of Object.values(shopItems)) {
    assert.ok(item.price > 0);
    assert.ok(item.name.length > 0);
  }
});

test('trivia: resposta correta está entre as opções', () => {
  for (const q of trivia) {
    assert.ok(q.answers.includes(q.correct), q.question);
  }
});

test('comandos slash: nomes únicos e descrições presentes', () => {
  const json = commands;
  const names = json.map((c) => c.name);
  assert.equal(new Set(names).size, names.length, 'nomes duplicados');
  assert.ok(json.length >= 30, 'esperado pelo menos 30 comandos');
  for (const cmd of json) assert.ok(cmd.description.length > 0, cmd.name);
});
