require('dotenv').config();

const { Client, Events, GatewayIntentBits } = require('discord.js');
const { commands, execute } = require('./commands');
const music = require('./music');

if (!process.env.DISCORD_TOKEN) {
  console.error('Defina DISCORD_TOKEN no arquivo .env.');
  process.exit(1);
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
});

client.once(Events.ClientReady, readyClient => {
  console.log(`Conectado como ${readyClient.user.tag}`);
  console.log(`${commands.length} comandos slash disponiveis.`);
});

client.on(Events.InteractionCreate, async interaction => {
  if (!interaction.isChatInputCommand()) return;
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

client.login(process.env.DISCORD_TOKEN);
