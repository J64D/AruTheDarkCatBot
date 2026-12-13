[Português](README.md) | [English](README.en.md)

<div align="center">

# 🐈‍⬛ Aru — The Dark Cat

**Official Scarlet Studio bot for Discord**

Moderation, economy, RPG, companions, minigames, music and community tools, all in a single bot, with 40 slash commands.

[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D20.18-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![discord.js](https://img.shields.io/badge/discord.js-v14-5865F2?logo=discord&logoColor=white)](https://discord.js.org)
[![Status](https://img.shields.io/badge/status-online-success)](https://aru-discord-bot.onrender.com)
[![License](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[**➕ Add Aru to your server**](https://discord.com/oauth2/authorize?client_id=481494740370718731&permissions=1099783334998&integration_type=0&scope=bot+applications.commands)

![Aru management dashboard](assets/aru-painel.png)

</div>

## ✨ Features

- **RPG and economy**: `/aventura`, `/saldo`, `/loja`, `/sonho`, `/sombras` and a per-server configurable currency.
- **Companions and social**: `/companheiro`, `/carinho`, `/brincar`, `/abraco` and a reputation system.
- **Minigames and progression**: `/trivia`, `/sombra-ou-luz`, `/esconde-esconde`, `/conquistas` and experience.
- **Community**: configurable welcome messages, private tickets, Aru's personality and Studio mode.
- **Moderation**: clear chat, kick, ban, timeout, roles and configurable filters against spam, links and words.
- **Music and utilities**: per-server queue, info, profile, announcements and basic commands.

> Member progress and server settings are stored in `data/community.json`. Back up this file if you want to preserve the data.

## 🧰 Technologies

| Layer | Technology |
| --- | --- |
| Runtime | Node.js 20.18+ |
| Discord library | discord.js v14 |
| Voice and music | @discordjs/voice + play-dl |
| Configuration | dotenv |
| Hosting | Render (Web Service) |

## 🚀 How to run

### Requirements

- Node.js 20.18 or higher
- An application and a bot created in the [Discord Developer Portal](https://discord.com/developers/applications)
- Permissions to manage messages/channels/roles, kick, ban, moderate members and connect/speak in voice channels

### Setup

1. In the Discord Developer Portal, create an application, add a bot and copy the token.
2. On the **Bot** page, enable **Server Members Intent** and **Message Content Intent**. They are required for welcome messages and automatic filters.
3. In **OAuth2 → URL Generator** (or **Installation**), select the `bot` and `applications.commands` scopes and invite the bot to the server with the required permissions.
4. Copy `.env.example` to `.env` and fill in `DISCORD_TOKEN` and `CLIENT_ID`. Optionally, fill in `GUILD_ID` to register commands on a test server.
5. Install the dependencies, publish the commands and start the bot:

   ```bash
   npm install
   npm run deploy
   npm start
   ```

Keep the `npm start` process running so the bot stays online. Without `GUILD_ID`, commands are global and may take a while to appear.

### Deploy on Render

The repository already includes an HTTP keep-alive server for hosting on Web Services:

- **Build Command:** `npm install`
- **Start Command:** `node src/deploy-commands.js && node src/index.js`
- **Environment variables:** `DISCORD_TOKEN` and `CLIENT_ID`

## 📂 Project structure

```
AruTheDarkCatBot/
├── assets/                 # Project images
├── src/
│   ├── index.js            # Bot entry point and HTTP keep-alive
│   ├── commands.js         # Command registration and routing
│   ├── community.js        # Economy, RPG, companions and community
│   ├── music.js            # Music queue and playback
│   └── deploy-commands.js  # Slash command publishing
├── .env.example            # Environment variable template
└── package.json
```

## 🎮 Commands

| Area | Commands |
| --- | --- |
| Adventure and economy | `/aventura`, `/saldo`, `/loja`, `/sonho`, `/sombras` |
| Companions and social | `/companheiro`, `/carinho`, `/brincar`, `/abraco`, `/personalidade` |
| Games and progression | `/trivia`, `/sombra-ou-luz`, `/esconde-esconde`, `/conquistas` |
| Administration | `/boasvindas`, `/moeda`, `/estudio`, `/seguranca`, `/ticket`, `/ticket-fechar`, `/anunciar` |
| Moderation | `/limpar`, `/expulsar`, `/banir`, `/timeout`, `/untimeout`, `/cargo`, `/cargos` |
| Music | `/play`, `/fila`, `/pular`, `/pausar`, `/retomar`, `/parar` |
| Utilities | `/ajuda`, `/ping`, `/servidor`, `/usuario`, `/avatar`, `/planos` |

Use `/seguranca` to configure link blocking, word filter, anti-spam and mass-join alerts. Spam protection applies a 1-minute timeout after six messages in seven seconds. Discord does not allow deleting messages in bulk that are older than 14 days.

The `/planos` command presents expansion ideas; Premium billing and White-label licenses are not integrated yet. The `/play` command accepts a YouTube video search or link; external sources may change availability. The bot needs to be above the roles it administers in the server hierarchy.

## 🤝 Contributing

Contributions are welcome! Open an issue to discuss changes or send a pull request. This project follows the [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) standard in commit messages (`feat:`, `fix:`, `docs:`, `chore:`...).

## 📄 License

Distributed under the MIT license. See the [LICENSE](LICENSE) file for more details.

---

<div align="center">

Made with 🖤 by **[Scarlet Studio](https://scarletstudio.com.br)** · Developed by [Jarod Silva](https://github.com/J64D)

</div>
