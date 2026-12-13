const {
  ChannelType,
  EmbedBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
} = require('discord.js');
const community = require('./community');

const commands = [
  new SlashCommandBuilder()
    .setName('ajuda').setDescription('Mostra os comandos do bot.'),
  new SlashCommandBuilder()
    .setName('ping').setDescription('Mostra a latencia do bot.'),
  new SlashCommandBuilder()
    .setName('servidor').setDescription('Mostra informações deste servidor.'),
  new SlashCommandBuilder()
    .setName('usuario').setDescription('Mostra informações de um usuário.')
    .addUserOption(o => o.setName('membro').setDescription('Usuário para consultar.')),
  new SlashCommandBuilder()
    .setName('avatar').setDescription('Mostra o avatar de um usuário.')
    .addUserOption(o => o.setName('membro').setDescription('Usuário para consultar.')),
  new SlashCommandBuilder()
    .setName('limpar').setDescription('Apaga mensagens recentes deste canal.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addIntegerOption(o => o.setName('quantidade').setDescription('Quantidade de mensagens (1 a 100).').setMinValue(1).setMaxValue(100).setRequired(true)),
  new SlashCommandBuilder()
    .setName('expulsar').setDescription('Expulsa um membro do servidor.')
    .setDefaultMemberPermissions(PermissionFlagsBits.KickMembers)
    .addUserOption(o => o.setName('membro').setDescription('Membro que sera expulso.').setRequired(true))
    .addStringOption(o => o.setName('motivo').setDescription('Motivo da expulsão.')),
  new SlashCommandBuilder()
    .setName('banir').setDescription('Bane um membro do servidor.')
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .addUserOption(o => o.setName('membro').setDescription('Membro que será banido.').setRequired(true))
    .addIntegerOption(o => o.setName('apagar_mensagens').setDescription('Dias de mensagens para apagar (0 a 7).').setMinValue(0).setMaxValue(7))
    .addStringOption(o => o.setName('motivo').setDescription('Motivo do banimento.')),
  new SlashCommandBuilder()
    .setName('timeout').setDescription('Coloca um membro em timeout.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption(o => o.setName('membro').setDescription('Membro que receberá timeout.').setRequired(true))
    .addIntegerOption(o => o.setName('minutos').setDescription('Duração entre 1 e 40320 minutos.').setMinValue(1).setMaxValue(40320).setRequired(true))
    .addStringOption(o => o.setName('motivo').setDescription('Motivo do timeout.')),
  new SlashCommandBuilder()
    .setName('untimeout').setDescription('Remove o timeout de um membro.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption(o => o.setName('membro').setDescription('Membro que será liberado.').setRequired(true)),
  new SlashCommandBuilder()
    .setName('cargo').setDescription('Adiciona ou remove um cargo de um membro.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .addSubcommand(s => s.setName('adicionar').setDescription('Adiciona um cargo.')
      .addUserOption(o => o.setName('membro').setDescription('Membro.').setRequired(true))
      .addRoleOption(o => o.setName('cargo').setDescription('Cargo para adicionar.').setRequired(true)))
    .addSubcommand(s => s.setName('remover').setDescription('Remove um cargo.')
      .addUserOption(o => o.setName('membro').setDescription('Membro.').setRequired(true))
      .addRoleOption(o => o.setName('cargo').setDescription('Cargo para remover.').setRequired(true))),
  new SlashCommandBuilder()
    .setName('cargos').setDescription('Lista os cargos do servidor.'),
  new SlashCommandBuilder()
    .setName('anunciar').setDescription('Publica um anuncio no canal atual.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addStringOption(o => o.setName('mensagem').setDescription('Texto do anuncio.').setMaxLength(2000).setRequired(true)),
  new SlashCommandBuilder()
    .setName('sorteio').setDescription('Sorteia um membro ou item da lista informada.')
    .addStringOption(o => o.setName('itens').setDescription('Itens separados por vírgulas, ex.: Ana, Bruno, Carla.').setRequired(true)),
  new SlashCommandBuilder()
    .setName('play').setDescription('Toca ou adiciona uma música à fila.')
    .addStringOption(o => o.setName('busca').setDescription('Nome da musica ou URL.').setRequired(true)),
  new SlashCommandBuilder()
    .setName('fila').setDescription('Mostra a fila de músicas.'),
  new SlashCommandBuilder()
    .setName('pular').setDescription('Pula a musica atual.'),
  new SlashCommandBuilder()
    .setName('pausar').setDescription('Pausa a música atual.'),
  new SlashCommandBuilder()
    .setName('retomar').setDescription('Retoma a música pausada.'),
  new SlashCommandBuilder()
    .setName('parar').setDescription('Para a música e limpa a fila.'),
].map(command => command.toJSON()).concat(community.commands);

function formatDuration(seconds) {
  if (!Number.isFinite(seconds)) return 'ao vivo';
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

function helpEmbed() {
  return new EmbedBuilder()
    .setColor(0x8b5cf6)
    .setTitle('Aru • Central de comandos')
    .setDescription('Ferramentas para cuidar da comunidade e curtir música.')
    .addFields(
      { name: 'Aventura e RPG', value: '`/aventura`, `/saldo`, `/loja`, `/companheiro`, `/sonho`, `/conquistas`' },
      { name: 'Interação e jogos', value: '`/carinho`, `/brincar`, `/abraco`, `/trivia`, `/sombra-ou-luz`, `/esconde-esconde`' },
      { name: 'Personalização', value: '`/personalidade`, `/estudio`, `/moeda`, `/planos`' },
      { name: 'Comunidade', value: '`/anunciar`, `/boasvindas`, `/ticket`, `/ticket-fechar`, `/servidor`, `/sorteio`' },
      { name: 'Moderação', value: '`/limpar`, `/expulsar`, `/banir`, `/timeout`, `/untimeout`' },
      { name: 'Cargos e membros', value: '`/cargo adicionar`, `/cargo remover`, `/cargos`, `/usuario`, `/avatar`, `/seguranca`' },
      { name: 'Música', value: '`/play`, `/fila`, `/pular`, `/pausar`, `/retomar`, `/parar`' },
      { name: 'Utilidades', value: '`/ping`, `/servidor`, `/ajuda`' },
    )
    .setFooter({ text: 'Comandos de moderacao exigem permissoes do Discord.' });
}

async function execute(interaction, music) {
  const { commandName, guild, options } = interaction;
  const respond = (content, ephemeral = true) => interaction.reply({ content, ephemeral });

  if (community.commands.some(command => command.name === commandName)) {
    return community.execute(interaction);
  }

  if (commandName === 'ajuda') return interaction.reply({ embeds: [helpEmbed()], ephemeral: true });
  if (commandName === 'ping') return respond(`Pong! Latencia: **${interaction.client.ws.ping} ms**.`);
  if (commandName === 'servidor') {
    const owner = await guild.fetchOwner();
    const embed = new EmbedBuilder().setColor(0x8b5cf6).setTitle(guild.name)
      .setThumbnail(guild.iconURL({ size: 256 }))
      .addFields(
        { name: 'Dono', value: `${owner.user}`, inline: true },
        { name: 'Membros', value: `${guild.memberCount}`, inline: true },
        { name: 'Criado em', value: `<t:${Math.floor(guild.createdTimestamp / 1000)}:D>`, inline: true },
        { name: 'Canais', value: `${guild.channels.cache.size}`, inline: true },
      );
    return interaction.reply({ embeds: [embed] });
  }
  if (commandName === 'usuario') {
    const user = options.getUser('membro') ?? interaction.user;
    const member = await guild.members.fetch(user.id).catch(() => null);
    const embed = new EmbedBuilder().setColor(0x8b5cf6).setTitle(`Usuario: ${user.username}`)
      .setThumbnail(user.displayAvatarURL({ size: 256 }))
      .addFields(
        { name: 'Conta criada', value: `<t:${Math.floor(user.createdTimestamp / 1000)}:D>`, inline: true },
        { name: 'Entrou no servidor', value: member?.joinedTimestamp ? `<t:${Math.floor(member.joinedTimestamp / 1000)}:D>` : 'Nao e membro', inline: true },
        { name: 'ID', value: user.id },
      );
    return interaction.reply({ embeds: [embed], ephemeral: true });
  }
  if (commandName === 'avatar') {
    const user = options.getUser('membro') ?? interaction.user;
    const embed = new EmbedBuilder().setColor(0x8b5cf6).setTitle(`Avatar de ${user.username}`)
      .setImage(user.displayAvatarURL({ size: 1024 }));
    return interaction.reply({ embeds: [embed] });
  }
  if (commandName === 'limpar') {
    if (!interaction.channel?.isTextBased() || interaction.channel.type === ChannelType.DM) return respond('Use este comando em um canal de texto do servidor.');
    const count = options.getInteger('quantidade', true);
    const deleted = await interaction.channel.bulkDelete(count, true);
    return respond(`${deleted.size} mensagem(ns) apagada(s). Mensagens com mais de 14 dias não podem ser removidas em lote.`);
  }
  if (commandName === 'expulsar') {
    const user = options.getUser('membro', true);
    const reason = options.getString('motivo') || `Ação por ${interaction.user.tag}`;
    await guild.members.kick(user.id, reason);
    return respond(`**${user.tag}** foi expulso. Motivo: ${reason}`);
  }
  if (commandName === 'banir') {
    const user = options.getUser('membro', true);
    const reason = options.getString('motivo') || `Ação por ${interaction.user.tag}`;
    await guild.members.ban(user.id, { deleteMessageSeconds: (options.getInteger('apagar_mensagens') ?? 0) * 86400, reason });
    return respond(`**${user.tag}** foi banido. Motivo: ${reason}`);
  }
  if (commandName === 'timeout') {
    const user = options.getUser('membro', true);
    const member = await guild.members.fetch(user.id);
    const minutes = options.getInteger('minutos', true);
    await member.timeout(minutes * 60_000, options.getString('motivo') || `Ação por ${interaction.user.tag}`);
    return respond(`**${user.tag}** recebeu timeout por ${minutes} minuto(s).`);
  }
  if (commandName === 'untimeout') {
    const user = options.getUser('membro', true);
    const member = await guild.members.fetch(user.id);
    await member.timeout(null, `Timeout removido por ${interaction.user.tag}`);
    return respond(`Timeout removido de **${user.tag}**.`);
  }
  if (commandName === 'cargo') {
    const member = await guild.members.fetch(options.getUser('membro', true).id);
    const role = options.getRole('cargo', true);
    const action = options.getSubcommand();
    if (action === 'adicionar') await member.roles.add(role, `Ação por ${interaction.user.tag}`);
    else await member.roles.remove(role, `Ação por ${interaction.user.tag}`);
    return respond(`Cargo **${role.name}** ${action === 'adicionar' ? 'adicionado a' : 'removido de'} **${member.user.tag}**.`);
  }
  if (commandName === 'cargos') {
    const roles = guild.roles.cache.filter(role => role.id !== guild.id).sort((a, b) => b.position - a.position).first(30);
    return respond(roles.length ? `**Cargos do servidor**\n${roles.map(role => `• ${role}`).join('\n')}${guild.roles.cache.size > 31 ? '\n…' : ''}` : 'Este servidor ainda não tem cargos personalizados.');
  }
  if (commandName === 'anunciar') {
    await interaction.channel.send({ embeds: [new EmbedBuilder().setColor(0x8b5cf6).setDescription(options.getString('mensagem', true)).setFooter({ text: `Anuncio por ${interaction.user.tag}` }).setTimestamp()] });
    return respond('Anúncio publicado.');
  }
  if (commandName === 'sorteio') {
    const itens = (options.getString('itens', true) ?? '')
      .split(',')
      .map(item => item.trim())
      .filter(Boolean);
    if (itens.length < 2) return respond('Preciso de pelo menos dois itens para sortear. Separe os itens por vírgulas, ex.: `Ana, Bruno, Carla`.');
    const vencedor = itens[Math.floor(Math.random() * itens.length)];
    return interaction.reply({ content: `🎲 O Aru embaralhou tudo nas sombras e o escolhido foi: **${vencedor}**!` });
  }

  if (['play', 'fila', 'pular', 'pausar', 'retomar', 'parar'].includes(commandName)) {
    return music.execute(interaction);
  }
}

module.exports = { commands, execute };
