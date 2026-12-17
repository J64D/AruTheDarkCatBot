require('dotenv').config();
const http = require('http');
http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('Aru online'); }).listen(process.env.PORT || 3000, () => console.log('Keep-alive HTTP ativo.'));

const { Client, Events, GatewayIntentBits } = require('discord.js');
const { commands, execute } = require('./commands');
const music = require('./music');
const community = require('./community');

if (!process.env.DISCORD_TOKEN) {
  console.error('Defina DISCORD_TOKEN no arquivo .env.');
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

client.once(Events.ClientReady, readyClient => {
  console.log(`Conectado como ${readyClient.user.tag}`);
  console.log(`${commands.length} comandos slash disponiveis.`);
});

client.on(Events.InteractionCreate, async interaction => {
  if (!interaction.isChatInputCommand()) return;
  const latencyMs = Date.now() - interaction.createdTimestamp;
  console.log(`[interação] /${interaction.commandName} guild=${interaction.guildId} canal=${interaction.channelId} latência=${latencyMs}ms em ${new Date().toISOString()}`);
  try {
    await execute(interaction, music);
  } catch (error) {
    console.error(`Erro no comando /${interaction.commandName}:`, error);
    const message = 'Ocorreu um erro ao executar este comando. Confira as permissoes do bot e tente novamente.';
    if (interaction.deferred || interaction.replied) {
      await interaction.followUp({ content: message, ephemeral: true }).catch(() => {});
    } else {
      await interaction.reply({ content: message, ephemeral: true }).catch(() => {});
    }
  }
});

client.on(Events.MessageCreate, message => {
  community.onMessage(message).catch(error => console.error('Erro na moderação automática:', error));
});

client.on(Events.GuildMemberAdd, member => {
  community.onMemberAdd(member).catch(error => console.error('Erro nas boas-vindas:', error));
});

client.login(process.env.DISCORD_TOKEN);
