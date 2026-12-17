const { PermissionFlagsBits } = require('discord.js');

// Boas-vindas automáticas: cargo de entrada + mensagem no canal de boas-vindas.
// Funciona sem nenhuma env: cargo "Membro" e canal com nome de boas-vindas.
// Env opcionais: WELCOME_ROLE_NAME (nome do cargo) e WELCOME_CHANNEL_ID (ID do canal).
// Requer intent GuildMembers (Server Members Intent no Developer Portal) e,
// para o cargo, permissão ManageRoles com o cargo do bot acima do cargo de entrada.

const DEFAULT_ROLE_NAME = 'Membro';
const DEDUPE_WINDOW_MS = 10 * 60 * 1000;
const recentWelcomes = new Map();

function normalize(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .trim();
}

function toArray(collection) {
  if (!collection) return [];
  if (Array.isArray(collection)) return collection;
  if (typeof collection.values === 'function') return [...collection.values()];
  return [];
}

function isTextChannel(channel) {
  if (!channel) return false;
  if (typeof channel.isTextBased === 'function') return channel.isTextBased() && typeof channel.send === 'function';
  // Objetos simples (testes): type 0 = texto, 5 = anúncios; sem type, assume texto se tiver send.
  if (channel.type === undefined) return typeof channel.send === 'function';
  return (channel.type === 0 || channel.type === 5) && typeof channel.send === 'function';
}

function isWelcomeChannelName(name) {
  const normalized = normalize(name).replace(/[^a-z]/g, '');
  return normalized.includes('boasvindas') || normalized.includes('welcome');
}

// Prioridade: env WELCOME_CHANNEL_ID > canal configurado via /boasvindas >
// canal de texto com nome de boas-vindas/welcome > canal do sistema.
function pickWelcomeChannel(channels, { envChannelId, configuredChannelId, systemChannel } = {}) {
  const list = toArray(channels).filter(isTextChannel);
  const byId = id => (id ? list.find(channel => channel.id === id) : undefined);
  return (
    byId(envChannelId) ??
    byId(configuredChannelId) ??
    list.find(channel => isWelcomeChannelName(channel.name)) ??
    (isTextChannel(systemChannel) ? systemChannel : null)
  );
}

function findRoleByName(roles, roleName) {
  const target = normalize(roleName);
  return toArray(roles).find(role => role && !role.managed && normalize(role.name) === target) ?? null;
}

function buildWelcomeMessage({ mention, guildName, memberCount }) {
  const lines = [
    `🌑 Bem-vindo(a) à **${guildName}**, ${mention}!`,
    'Tu acabou de entrar na Scarlet Studio World, a comunidade da Scarlet Studio pra quem vive games, tecnologia e criação. 🐈‍⬛',
    'Se apresenta aí pra galera: tu cria o quê — **jogo, código, arte ou voz**? Conta um pouco de ti e do que tu tá fazendo (ou querendo fazer).',
    'Usa `/ajuda` pra conhecer o Aru e bora trocar ideia. Bom te ter aqui! ❤️',
  ];
  if (memberCount) lines.push(`_Você é o membro nº ${memberCount} do servidor._`);
  return lines.join('\n');
}

// Evita boas-vindas duplicadas se a pessoa sair e voltar em poucos minutos.
function shouldWelcome(key, now = Date.now(), seen = recentWelcomes) {
  if (seen.has(key) && now - seen.get(key) < DEDUPE_WINDOW_MS) return false;
  seen.set(key, now);
  return true;
}

async function assignWelcomeRole(member, roleName, logger) {
  const guild = member.guild;
  const me = guild.members?.me;
  if (!me?.permissions?.has(PermissionFlagsBits.ManageRoles)) {
    logger.warn(`[boas-vindas] Sem permissão ManageRoles em "${guild.name}": cargo "${roleName}" não atribuído a ${member.user.tag}.`);
    return false;
  }

  let role = findRoleByName(guild.roles.cache, roleName);
  if (!role) {
    try {
      const botHighest = me.roles?.highest?.position ?? 1;
      role = await guild.roles.create({
        name: roleName,
        mentionable: false,
        position: Math.max(1, botHighest - 1),
        reason: 'Cargo de entrada criado pelo Aru (boas-vindas automáticas)',
      });
      logger.log(`[boas-vindas] Cargo "${roleName}" criado em "${guild.name}".`);
    } catch (error) {
      logger.warn(`[boas-vindas] Não consegui criar o cargo "${roleName}" em "${guild.name}": ${error.message}`);
      return false;
    }
  }

  const botHighestPosition = me.roles?.highest?.position ?? 0;
  if (typeof role.position === 'number' && role.position >= botHighestPosition) {
    logger.warn(`[boas-vindas] Cargo "${roleName}" está acima (ou no mesmo nível) do cargo do Aru em "${guild.name}": suba o cargo do bot acima de "${roleName}" para atribuir automaticamente.`);
    return false;
  }

  if (member.roles?.cache?.has?.(role.id)) return true;
  try {
    await member.roles.add(role, 'Cargo de entrada (boas-vindas automáticas do Aru)');
    return true;
  } catch (error) {
    logger.warn(`[boas-vindas] Não consegui dar o cargo "${roleName}" a ${member.user.tag} em "${guild.name}": ${error.message}`);
    return false;
  }
}

async function handleMemberAdd(member, { configuredChannelId, env = process.env, logger = console, now = Date.now() } = {}) {
  const result = { roleAssigned: false, welcomed: false, channelId: null };
  if (!member?.guild || member.user?.bot) return result;
  if (!shouldWelcome(`${member.guild.id}:${member.id}`, now)) return result;

  const roleName = (env.WELCOME_ROLE_NAME || '').trim() || DEFAULT_ROLE_NAME;
  result.roleAssigned = await assignWelcomeRole(member, roleName, logger);

  const channel = pickWelcomeChannel(member.guild.channels.cache, {
    envChannelId: (env.WELCOME_CHANNEL_ID || '').trim() || undefined,
    configuredChannelId,
    systemChannel: member.guild.systemChannel,
  });
  if (!channel) {
    logger.warn(`[boas-vindas] Nenhum canal de boas-vindas encontrado em "${member.guild.name}" (crie um #boas-vindas, use /boasvindas ou defina WELCOME_CHANNEL_ID). ${member.user.tag} entrou sem mensagem.`);
    return result;
  }

  try {
    await channel.send({
      content: buildWelcomeMessage({
        mention: `<@${member.id}>`,
        guildName: member.guild.name,
        memberCount: member.guild.memberCount,
      }),
      allowedMentions: { users: [member.id] },
    });
    result.welcomed = true;
    result.channelId = channel.id;
  } catch (error) {
    logger.warn(`[boas-vindas] Não consegui enviar boas-vindas em #${channel.name} ("${member.guild.name}"): ${error.message}`);
  }
  return result;
}

module.exports = {
  DEFAULT_ROLE_NAME,
  buildWelcomeMessage,
  findRoleByName,
  handleMemberAdd,
  isWelcomeChannelName,
  normalize,
  pickWelcomeChannel,
  shouldWelcome,
};
