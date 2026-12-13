const fs = require('node:fs');
const path = require('node:path');
const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
} = require('discord.js');

const dataDirectory = path.join(__dirname, '..', 'data');
const dataFile = path.join(dataDirectory, 'community.json');
fs.mkdirSync(dataDirectory, { recursive: true });

let state = { guilds: {} };
try {
  state = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
} catch (error) {
  if (error.code !== 'ENOENT') console.error('Não foi possível ler os dados da comunidade:', error);
}

function save() {
  const temporaryFile = `${dataFile}.tmp`;
  fs.writeFileSync(temporaryFile, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(temporaryFile, dataFile);
}

function guildData(guildId) {
  state.guilds[guildId] ??= { currency: 'Fragmentos de Sombra', members: {}, security: { antiSpam: true, blockLinks: false, blockedWords: [] } };
  const guild = state.guilds[guildId];
  guild.members ??= {};
  guild.security ??= { antiSpam: true, blockLinks: false, blockedWords: [] };
  guild.security.blockedWords ??= [];
  return guild;
}

function memberData(guildId, userId) {
  const server = guildData(guildId);
  server.members[userId] ??= {
    coins: 100, xp: 0, reputation: 0, inventory: {}, achievements: [], cooldowns: {},
    stats: { adventures: 0, dreams: 0 }, pet: null, personality: 'aventureiro',
  };
  const member = server.members[userId];
  member.inventory ??= {};
  member.achievements ??= [];
  member.cooldowns ??= {};
  member.stats ??= { adventures: 0, dreams: 0 };
  return member;
}

function addAchievement(member, achievement) {
  if (!member.achievements.includes(achievement)) member.achievements.push(achievement);
}

function currencyName(guildId) {
  return guildData(guildId).currency;
}

function rewardLine(amount, guildId) {
  return `**+${amount} ${currencyName(guildId)}**`;
}

function personalityLine(member) {
  const lines = {
    aventureiro: 'A próxima jornada já está chamando!',
    mistico: 'As sombras guardam caminhos que só você consegue ver.',
    fofo: 'Aru está orgulhoso de você! 🐾',
    zoeiro: 'Foi fácil demais... ou o tesouro ficou com pena de você?',
  };
  return lines[member.personality] ?? lines.aventureiro;
}

function cooldown(member, key, durationMs) {
  const until = member.cooldowns[key] ?? 0;
  if (until > Date.now()) return Math.ceil((until - Date.now()) / 60_000);
  member.cooldowns[key] = Date.now() + durationMs;
  return 0;
}

const shopItems = {
  biscoito: { name: 'Biscoito de Nuvem', price: 35, description: 'Um mimo para seu companheiro.' },
  pocao: { name: 'Poção de Energia', price: 60, description: 'Uma poção brilhante para aventureiros.' },
  amuleto: { name: 'Amuleto Rubro', price: 120, description: 'Um item raro para colecionar.' },
};

const trivia = [
  { question: 'Qual é o maior planeta do Sistema Solar?', answers: ['Marte', 'Júpiter', 'Vênus'], correct: 'Júpiter' },
  { question: 'Quantos lados tem um hexágono?', answers: ['Cinco', 'Seis', 'Oito'], correct: 'Seis' },
  { question: 'Qual destes animais é um mamífero?', answers: ['Morcego', 'Pinguim', 'Tartaruga'], correct: 'Morcego' },
  { question: 'Qual é o resultado de 9 × 7?', answers: ['56', '63', '72'], correct: '63' },
];

const adventures = [
  { title: 'A Mina das Estrelas', text: 'Você seguiu um brilho até uma mina esquecida e encontrou cristais entre as pedras.' },
  { title: 'O Bosque Silencioso', text: 'Entre árvores antigas, uma coruja entregou uma bolsa de moedas em troca de ajuda.' },
  { title: 'O Portal Rubro', text: 'Você atravessou uma sombra misteriosa e voltou com tesouros de outra dimensão.' },
  { title: 'A Ponte Nebulosa', text: 'Uma viajante precisava de escolta. A travessia foi segura e a recompensa generosa.' },
  { title: 'O Santuário Felino', text: 'Um guardião reconheceu sua coragem e confiou a você um pequeno artefato.' },
];

const dreams = [
  'As estrelas sussurram: uma oportunidade aparece quando você ajuda alguém.',
  'Uma sombra gentil guarda uma surpresa para quem seguir com coragem.',
  'Seu próximo caminho fica mais claro quando você descansa e recomeça.',
  'Um encontro inesperado pode render uma nova amizade na comunidade.',
  'O brilho que procura já está nas pequenas vitórias de hoje.',
];

const commands = [
  new SlashCommandBuilder().setName('aventura').setDescription('Parta em uma missão e ganhe experiência e moedas.'),
  new SlashCommandBuilder().setName('saldo').setDescription('Veja seu saldo e progresso.')
    .addUserOption(o => o.setName('membro').setDescription('Membro para consultar.')),
  new SlashCommandBuilder().setName('loja').setDescription('Consulte a loja ou compre um item.')
    .addSubcommand(s => s.setName('listar').setDescription('Veja os itens disponíveis.'))
    .addSubcommand(s => s.setName('comprar').setDescription('Compre um item da loja.')
      .addStringOption(o => o.setName('item').setDescription('Item que deseja comprar.').setRequired(true)
        .addChoices(...Object.entries(shopItems).map(([value, item]) => ({ name: `${item.name} — ${item.price}`, value }))))),
  new SlashCommandBuilder().setName('companheiro').setDescription('Adote e cuide do seu companheiro.')
    .addSubcommand(s => s.setName('adotar').setDescription('Adote um companheiro.')
      .addStringOption(o => o.setName('nome').setDescription('Nome do companheiro.').setMaxLength(24).setRequired(true)))
    .addSubcommand(s => s.setName('status').setDescription('Veja seu companheiro.'))
    .addSubcommand(s => s.setName('alimentar').setDescription('Dê um biscoito ao seu companheiro.'))
    .addSubcommand(s => s.setName('brincar').setDescription('Brinque com seu companheiro.')),
  new SlashCommandBuilder().setName('carinho').setDescription('Envie um carinho para alguém.')
    .addUserOption(o => o.setName('membro').setDescription('Quem receberá o carinho.').setRequired(true)),
  new SlashCommandBuilder().setName('brincar').setDescription('Convide alguém para uma brincadeira.')
    .addUserOption(o => o.setName('membro').setDescription('Quem vai brincar com você.').setRequired(true)),
  new SlashCommandBuilder().setName('abraco').setDescription('Envie um abraço para alguém.')
    .addUserOption(o => o.setName('membro').setDescription('Quem receberá o abraço.').setRequired(true)),
  new SlashCommandBuilder().setName('sonho').setDescription('Consulte seu oráculo diário e receba uma recompensa.'),
  new SlashCommandBuilder().setName('sombras').setDescription('Consulte a mensagem diária do oráculo das sombras.'),
  new SlashCommandBuilder().setName('trivia').setDescription('Responda a uma pergunta e ganhe moedas.'),
  new SlashCommandBuilder().setName('sombra-ou-luz').setDescription('Escolha um lado e teste sua sorte.')
    .addStringOption(o => o.setName('escolha').setDescription('Seu palpite.').setRequired(true)
      .addChoices({ name: 'Sombra', value: 'sombra' }, { name: 'Luz', value: 'luz' })),
  new SlashCommandBuilder().setName('esconde-esconde').setDescription('Adivinhe em qual sombra o tesouro está.')
    .addIntegerOption(o => o.setName('sombra').setDescription('Escolha uma sombra de 1 a 5.').setMinValue(1).setMaxValue(5).setRequired(true)),
  new SlashCommandBuilder().setName('conquistas').setDescription('Veja suas conquistas desbloqueadas.'),
  new SlashCommandBuilder().setName('personalidade').setDescription('Escolha o jeito do Aru falar com você.')
    .addStringOption(o => o.setName('modo').setDescription('Seu estilo de interação.').setRequired(true)
      .addChoices({ name: 'Aventureiro', value: 'aventureiro' }, { name: 'Místico', value: 'mistico' }, { name: 'Fofo', value: 'fofo' }, { name: 'Zoeiro', value: 'zoeiro' })),
  new SlashCommandBuilder().setName('estudio').setDescription('Ative ou desative o modo Estúdio da comunidade.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addBooleanOption(o => o.setName('ativo').setDescription('Ativar modo Estúdio?').setRequired(true)),
  new SlashCommandBuilder().setName('moeda').setDescription('Personalize o nome da moeda do servidor.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption(o => o.setName('nome').setDescription('Novo nome para a moeda.').setMaxLength(24).setRequired(true)),
  new SlashCommandBuilder().setName('boasvindas').setDescription('Configure o canal de boas-vindas.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption(o => o.setName('canal').setDescription('Canal para as boas-vindas.').addChannelTypes(ChannelType.GuildText).setRequired(true)),
  new SlashCommandBuilder().setName('seguranca').setDescription('Configure a proteção automática do servidor.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand(s => s.setName('links').setDescription('Ative ou desative o bloqueio de links.')
      .addBooleanOption(o => o.setName('bloquear').setDescription('Bloquear links enviados por membros?').setRequired(true)))
    .addSubcommand(s => s.setName('spam').setDescription('Ative ou desative a proteção contra spam.')
      .addBooleanOption(o => o.setName('proteger').setDescription('Ativar proteção contra spam?').setRequired(true)))
    .addSubcommand(s => s.setName('palavra').setDescription('Adicione ou remova uma palavra bloqueada.')
      .addStringOption(o => o.setName('acao').setDescription('O que deseja fazer?').setRequired(true)
        .addChoices({ name: 'Adicionar', value: 'adicionar' }, { name: 'Remover', value: 'remover' }))
      .addStringOption(o => o.setName('texto').setDescription('Palavra ou expressão (até 40 caracteres).').setMaxLength(40).setRequired(true)))
    .addSubcommand(s => s.setName('alerta').setDescription('Configure alertas de entrada em massa.')
      .addBooleanOption(o => o.setName('ativo').setDescription('Alertar quando muitas contas entrarem juntas?').setRequired(true))),
  new SlashCommandBuilder().setName('ticket').setDescription('Abra um canal privado para falar com a equipe.'),
  new SlashCommandBuilder().setName('ticket-fechar').setDescription('Feche o ticket privado atual.'),
  new SlashCommandBuilder().setName('planos').setDescription('Conheça as opções de personalização do Aru.'),
].map(command => command.toJSON());

async function execute(interaction) {
  const { commandName, guildId, guild, user, options } = interaction;
  if (!guildId || !guild) return interaction.reply({ content: 'Este comando só pode ser usado dentro de um servidor.', ephemeral: true });
  const data = memberData(guildId, user.id);
  const server = guildData(guildId);
  const reply = content => interaction.reply({ content, ephemeral: true });

  if (commandName === 'aventura') {
    const remaining = cooldown(data, 'adventure', 60 * 60 * 1000);
    if (remaining) return reply(`Sua próxima aventura estará pronta em cerca de **${remaining} min**.`);
    const story = adventures[Math.floor(Math.random() * adventures.length)];
    const reward = 35 + Math.floor(Math.random() * 46);
    data.coins += reward;
    data.xp += 25;
    data.stats.adventures += 1;
    if (data.stats.adventures >= 5) addAchievement(data, 'Explorador das Sombras');
    const embed = new EmbedBuilder().setColor(0xc8102e).setTitle(`🐾 ${story.title}`)
      .setDescription(`${story.text}\n\n_${personalityLine(data)}_\n${rewardLine(reward, guildId)} • **+25 XP**`)
      .setFooter({ text: `Aventura ${data.stats.adventures} • Aru` });
    save();
    return interaction.reply({ embeds: [embed] });
  }

  if (commandName === 'saldo') {
    const target = options.getUser('membro') ?? user;
    const profile = memberData(guildId, target.id);
    const embed = new EmbedBuilder().setColor(0xc8102e).setTitle(`Perfil de ${target.username}`)
      .setThumbnail(target.displayAvatarURL())
      .addFields(
        { name: 'Carteira', value: `🪙 ${profile.coins} ${currencyName(guildId)}`, inline: true },
        { name: 'Experiência', value: `✨ ${profile.xp} XP`, inline: true },
        { name: 'Reputação', value: `💖 ${profile.reputation}`, inline: true },
        { name: 'Companheiro', value: profile.pet ? `🐈 ${profile.pet.name} • vínculo ${profile.pet.bond}/10` : 'Ainda não adotou um', inline: true },
      );
    return interaction.reply({ embeds: [embed], ephemeral: true });
  }

  if (commandName === 'loja') {
    if (options.getSubcommand() === 'listar') {
      const embed = new EmbedBuilder().setColor(0xc8102e).setTitle('🛍️ Loja das Sombras')
        .setDescription(Object.values(shopItems).map(item => `**${item.name}** — ${item.price} ${currencyName(guildId)}\n${item.description}`).join('\n\n'));
      return interaction.reply({ embeds: [embed], ephemeral: true });
    }
    const key = options.getString('item', true);
    const item = shopItems[key];
    if (data.coins < item.price) return reply(`Saldo insuficiente. Você tem ${data.coins} ${currencyName(guildId)}.`);
    data.coins -= item.price;
    data.inventory[key] = (data.inventory[key] ?? 0) + 1;
    if (data.coins >= 1000) addAchievement(data, 'Fortuna Rubra');
    save();
    return reply(`Você comprou **${item.name}**. Restam ${data.coins} ${currencyName(guildId)}.`);
  }

  if (commandName === 'companheiro') {
    const action = options.getSubcommand();
    if (action === 'adotar') {
      if (data.pet) return reply(`Você já tem **${data.pet.name}**. Cuide bem do seu companheiro!`);
      data.pet = { name: options.getString('nome', true).trim(), bond: 1, fedAt: 0 };
      addAchievement(data, 'Amigo dos Bichinhos');
      save();
      return reply(`🐾 **${data.pet.name}** agora faz parte da sua aventura! Use \`/companheiro status\` para ver como está.`);
    }
    if (!data.pet) return reply('Você ainda não tem companheiro. Adote um com `/companheiro adotar`.');
    if (action === 'status') return reply(`🐈 **${data.pet.name}** está com você! Vínculo: **${data.pet.bond}/10**. Biscoitos: **${data.inventory.biscoito ?? 0}**.`);
    if (action === 'alimentar') {
      if (!data.inventory.biscoito) return reply('Você não tem biscoitos. Compre um em `/loja listar`.');
      data.inventory.biscoito -= 1;
      data.pet.bond = Math.min(10, data.pet.bond + 1);
      save();
      return reply(`🍪 **${data.pet.name}** adorou o biscoito! Vínculo: **${data.pet.bond}/10**.`);
    }
    const remaining = cooldown(data, 'petPlay', 30 * 60 * 1000);
    if (remaining) return reply(`Seu companheiro precisa descansar. Tente novamente em **${remaining} min**.`);
    data.pet.bond = Math.min(10, data.pet.bond + 1);
    data.xp += 5;
    save();
    return reply(`🎾 **${data.pet.name}** se divertiu com você! Vínculo: **${data.pet.bond}/10** • **+5 XP**.`);
  }

  if (['carinho', 'brincar', 'abraco'].includes(commandName)) {
    const target = options.getUser('membro', true);
    if (target.bot || target.id === user.id) return reply('Escolha outra pessoa da comunidade para essa interação.');
    const remaining = cooldown(data, 'social', 30_000);
    if (remaining) return reply('Espere um pouquinho antes de interagir novamente.');
    memberData(guildId, target.id).reputation += 1;
    data.xp += 3;
    const lines = {
      carinho: [
        `💖 ${user} enviou um carinho para ${target}. Que gesto fofo!`,
        `🐾 ${user} fez carinho em ${target}. Até o Aru ronronou de leve... quase.`,
        `🌑 ${user} presenteou ${target} com um carinho silencioso. Nas sombras, isso vale ouro.`,
        `💖 ${user} acariciou ${target} bem atrás da orelha. Que momento mais adorável.`,
        `🐈‍⬛ ${user} se roçou em ${target} com carinho. O Aru aprova esse afeto felino.`,
        `✨ ${target} ganhou um carinho de ${user}. Guardado com carinho no coração e na lista de reputação.`,
        `🖤 ${user} enviou um carinho sombrio e fofo para ${target}. Não se engane: eu estava observando.`,
      ],
      brincar: [
        `🎲 ${user} chamou ${target} para brincar. A aventura fica melhor em dupla!`,
        `🧶 ${user} chamou ${target} para brincar. O novelo de lã já está rolando pelas sombras.`,
        `🐾 ${user} convidou ${target} para uma brincadeira. Prepare as patinhas e a coragem!`,
        `🌑 ${target}, ${user} quer brincar com você. Esconda-se... ou venha logo, o Aru adora um esconde-esconde.`,
        `🎾 ${user} jogou a bolinha para ${target}. Vem brincar antes que o Aru pegue para ele!`,
        `😼 ${user} desafiou ${target} para brincar. Que vença o mais ágil... ou o mais fofo.`,
        `🖤 ${user} arrastou ${target} para a brincadeira. Nas sombras, toda brincadeira vira aventura!`,
      ],
      abraco: [`🫂 ${user} deu um abraço caloroso em ${target}.`],
    };
    const line = lines[commandName][Math.floor(Math.random() * lines[commandName].length)];
    save();
    return interaction.reply({ content: `${line}\n**+1 reputação • +3 XP**`, allowedMentions: { users: [target.id] } });
  }

  if (commandName === 'sonho' || commandName === 'sombras') {
    const remaining = cooldown(data, 'dream', 24 * 60 * 60 * 1000);
    if (remaining) return reply(`O oráculo volta a falar com você em **${Math.ceil(remaining / 60)} h**.`);
    const reward = 20 + Math.floor(Math.random() * 21);
    data.coins += reward;
    data.xp += 10;
    data.stats.dreams += 1;
    if (data.stats.dreams >= 7) addAchievement(data, 'Sonhador da Noite');
    save();
    return interaction.reply({ embeds: [new EmbedBuilder().setColor(0xc8102e).setTitle('🔮 Oráculo das Sombras')
      .setDescription(`_${dreams[Math.floor(Math.random() * dreams.length)]}_\n\n_${personalityLine(data)}_\n${rewardLine(reward, guildId)} • **+10 XP**`)] });
  }

  if (commandName === 'trivia') {
    const question = trivia[Math.floor(Math.random() * trivia.length)];
    const row = new ActionRowBuilder().addComponents(question.answers.map((answer, index) =>
      new ButtonBuilder().setCustomId(`trivia:${index}`).setLabel(answer).setStyle(ButtonStyle.Secondary)));
    const response = await interaction.reply({
      embeds: [new EmbedBuilder().setColor(0xc8102e).setTitle('🧠 Trivia das Sombras').setDescription(question.question)],
      components: [row], ephemeral: true, fetchReply: true,
    });
    const collector = response.createMessageComponentCollector({
      filter: button => button.user.id === user.id && button.customId.startsWith('trivia:'),
      time: 45_000, max: 1,
    });
    collector.on('collect', async button => {
      const answer = Number(button.customId.split(':')[1]);
      const won = question.answers[answer] === question.correct;
      if (won) { data.coins += 20; data.xp += 10; }
      save();
      await button.update({ content: won ? `Resposta certa! ${rewardLine(20, guildId)} • +10 XP` : `Não foi dessa vez! A resposta era **${question.correct}**.`, embeds: [], components: [] });
    });
    collector.on('end', collected => {
      if (!collected.size) interaction.editReply({ content: 'O tempo da pergunta acabou. Tente novamente com `/trivia`.', embeds: [], components: [] }).catch(() => {});
    });
    return;
  }

  if (commandName === 'sombra-ou-luz') {
    const choice = options.getString('escolha', true);
    const result = Math.random() < 0.5 ? 'sombra' : 'luz';
    const won = choice === result;
    if (won) { data.coins += 15; data.xp += 5; }
    save();
    return reply(`A moeda caiu em **${result}**. ${won ? `Você acertou! ${rewardLine(15, guildId)} • +5 XP` : 'Tente novamente na próxima rodada!'}`);
  }

  if (commandName === 'esconde-esconde') {
    const choice = options.getInteger('sombra', true);
    const treasure = 1 + Math.floor(Math.random() * 5);
    const won = choice === treasure;
    if (won) { data.coins += 30; data.xp += 10; }
    save();
    return reply(`O tesouro estava na sombra **${treasure}**. ${won ? `Você encontrou! ${rewardLine(30, guildId)} • +10 XP` : 'O tesouro escapou. Tente outra vez!'}`);
  }

  if (commandName === 'conquistas') {
    const all = ['Explorador das Sombras', 'Fortuna Rubra', 'Amigo dos Bichinhos', 'Sonhador da Noite'];
    const list = all.map(name => `${data.achievements.includes(name) ? '🏅' : '🔒'} ${name}`).join('\n');
    return reply(`**Conquistas de ${user.username}**\n${list}`);
  }

  if (commandName === 'personalidade') {
    data.personality = options.getString('modo', true);
    save();
    const labels = { aventureiro: 'Aventureiro', mistico: 'Místico', fofo: 'Fofo', zoeiro: 'Zoeiro' };
    return reply(`Personalidade definida como **${labels[data.personality]}**. O Aru vai usar esse estilo nas próximas interações!`);
  }

  if (commandName === 'estudio') {
    server.studioMode = options.getBoolean('ativo', true);
    save();
    return reply(`Modo Estúdio ${server.studioMode ? 'ativado: comunidade pronta para devlogs e eventos.' : 'desativado.'}`);
  }

  if (commandName === 'moeda') {
    server.currency = options.getString('nome', true).trim();
    save();
    return reply(`A moeda do servidor agora se chama **${server.currency}**.`);
  }

  if (commandName === 'boasvindas') {
    server.welcomeChannelId = options.getChannel('canal', true).id;
    save();
    return reply(`Boas-vindas serão enviadas em <#${server.welcomeChannelId}>.`);
  }

  if (commandName === 'seguranca') {
    const action = options.getSubcommand();
    if (action === 'links') {
      server.security.blockLinks = options.getBoolean('bloquear', true);
      save();
      return reply(`Bloqueio de links ${server.security.blockLinks ? 'ativado' : 'desativado'}.`);
    }
    if (action === 'spam') {
      server.security.antiSpam = options.getBoolean('proteger', true);
      save();
      return reply(`Proteção contra spam ${server.security.antiSpam ? 'ativada' : 'desativada'}.`);
    }
    if (action === 'alerta') {
      server.security.raidAlerts = options.getBoolean('ativo', true);
      save();
      return reply(`Alertas de entrada em massa ${server.security.raidAlerts ? 'ativados' : 'desativados'}.`);
    }
    const verb = options.getString('acao', true);
    const word = options.getString('texto', true).trim().toLocaleLowerCase('pt-BR');
    const words = server.security.blockedWords;
    if (verb === 'adicionar' && !words.includes(word)) words.push(word);
    if (verb === 'remover') server.security.blockedWords = words.filter(entry => entry !== word);
    save();
    return reply(verb === 'adicionar' ? `Expressão adicionada à lista de moderação.` : 'Expressão removida da lista de moderação.');
  }

  if (commandName === 'ticket') {
    await interaction.deferReply({ ephemeral: true });
    const existing = guild.channels.cache.find(channel => channel.name === `ticket-${user.id}`);
    if (existing) return interaction.editReply(`Você já tem um ticket aberto: ${existing}.`);
    const channel = await guild.channels.create({
      name: `ticket-${user.id}`,
      type: ChannelType.GuildText,
      topic: `Atendimento de ${user.tag} (${user.id})`,
      permissionOverwrites: [
        { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
        { id: user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] },
        { id: interaction.client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageChannels] },
        ...guild.roles.cache
          .filter(role => role.id !== guild.roles.everyone.id && (role.permissions.has(PermissionFlagsBits.Administrator) || role.permissions.has(PermissionFlagsBits.ManageMessages)))
          .map(role => ({ id: role.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] })),
      ],
    });
    await channel.send({ content: `${user} abriu um pedido de suporte. A equipe poderá atender por aqui.`, allowedMentions: { users: [user.id] } });
    return interaction.editReply(`Seu canal privado de suporte foi criado: ${channel}.`);
  }

  if (commandName === 'ticket-fechar') {
    const channel = interaction.channel;
    const ownerId = channel?.topic?.match(/\((\d+)\)$/)?.[1];
    const canClose = ownerId === user.id || interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels);
    if (!channel?.name?.startsWith('ticket-') || !ownerId) return reply('Use este comando dentro de um canal de ticket.');
    if (!canClose) return reply('Somente quem abriu o ticket ou a equipe de moderação pode fechá-lo.');
    await interaction.reply({ content: 'Ticket fechado. Este canal será removido em alguns segundos.', ephemeral: true });
    setTimeout(() => channel.delete(`Ticket fechado por ${user.tag}`).catch(() => {}), 5_000);
    return;
  }

  if (commandName === 'planos') {
    const embed = new EmbedBuilder().setColor(0xc8102e).setTitle('🐈 Personalize o Aru')
      .setDescription('Os recursos principais são gratuitos e já estão disponíveis neste bot.')
      .addFields(
        { name: 'Gratuito', value: 'Aventuras, economia, companheiros, minijogos, moderação e música.' },
        { name: 'Premium', value: 'Multiplicadores, cartões visuais e personalização avançada são ideias de expansão; pagamentos ainda não estão integrados.' },
        { name: 'White-label', value: 'A identidade visual pode ser adaptada ao servidor; licença e cobrança precisam ser configuradas separadamente.' },
      );
    return interaction.reply({ embeds: [embed], ephemeral: true });
  }
}

const messageWindows = new Map();
const joinWindows = new Map();
async function onMessage(message) {
  if (!message.guild || message.author.bot || !message.member) return;
  if (message.member.permissions.has(PermissionFlagsBits.ManageMessages)) return;
  const security = guildData(message.guild.id).security;
  const content = message.content.toLocaleLowerCase('pt-BR');
  const blocked = security.blockedWords.find(word => word && content.includes(word));
  const hasLink = /https?:\/\/|discord\.gg\//i.test(message.content);
  if ((blocked || (security.blockLinks && hasLink))) {
    await message.delete().catch(() => {});
    await message.channel.send({ content: `${message.author}, sua mensagem foi removida pelas regras automáticas do servidor.`, allowedMentions: { users: [message.author.id] } })
      .then(notice => setTimeout(() => notice.delete().catch(() => {}), 6_000)).catch(() => {});
    return;
  }
  if (!security.antiSpam) return;
  const key = `${message.guild.id}:${message.author.id}`;
  const now = Date.now();
  const recent = (messageWindows.get(key) ?? []).filter(timestamp => now - timestamp < 7_000);
  recent.push(now);
  messageWindows.set(key, recent);
  if (recent.length >= 6) {
    messageWindows.set(key, []);
    await message.delete().catch(() => {});
    await message.member.timeout(60_000, 'Proteção automática contra spam').catch(() => {});
    await message.channel.send({ content: `${message.author}, reduzi o ritmo das mensagens por 1 minuto para conter spam.`, allowedMentions: { users: [message.author.id] } })
      .then(notice => setTimeout(() => notice.delete().catch(() => {}), 8_000)).catch(() => {});
  }
}

async function onMemberAdd(member) {
  const server = guildData(member.guild.id);
  const welcomeChannel = server.welcomeChannelId ? member.guild.channels.cache.get(server.welcomeChannelId) : null;
  if (welcomeChannel?.isTextBased()) {
    const embed = new EmbedBuilder().setColor(0xc8102e).setTitle('🌑 Uma nova sombra chegou!')
      .setDescription(`Boas-vindas, ${member}! Explore o servidor, conheça a comunidade e use \`/ajuda\` para descobrir o Aru.`)
      .setThumbnail(member.user.displayAvatarURL({ size: 256 }))
      .setFooter({ text: `${member.guild.name} • membro ${member.guild.memberCount}` });
    await welcomeChannel.send({ embeds: [embed] }).catch(() => {});
  }
  if (server.security.raidAlerts) {
    const now = Date.now();
    const recent = (joinWindows.get(member.guild.id) ?? []).filter(timestamp => now - timestamp < 15_000);
    recent.push(now);
    joinWindows.set(member.guild.id, recent);
    if (recent.length === 6) {
      const alertChannel = welcomeChannel ?? member.guild.systemChannel;
      await alertChannel?.send('⚠️ **Alerta de segurança:** 6 membros entraram em menos de 15 segundos. A equipe deve verificar a atividade do servidor.').catch(() => {});
    }
  }
}

module.exports = { commands, execute, onMessage, onMemberAdd };
