<div align="center">

# 🐈‍⬛ Aru — The Dark Cat

**Bot oficial da Scarlet Studio para Discord**

Moderação, economia, RPG, companheiros, minijogos, música e ferramentas de comunidade — em um único bot, com 40 comandos slash.

[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D20.18-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![discord.js](https://img.shields.io/badge/discord.js-v14-5865F2?logo=discord&logoColor=white)](https://discord.js.org)
[![Status](https://img.shields.io/badge/status-online-success)](https://aru-discord-bot.onrender.com)
[![Licença](https://img.shields.io/badge/licen%C3%A7a-MIT-blue)](LICENSE)

[**➕ Adicionar o Aru ao seu servidor**](https://discord.com/oauth2/authorize?client_id=481494740370718731&permissions=1636654245910&integration_type=0&scope=bot+applications.commands)

![Painel de gerenciamento do Aru](assets/aru-painel.png)

</div>

## ✨ Recursos

- **RPG e economia** — `/aventura`, `/saldo`, `/loja`, `/sonho`, `/sombras` e moeda configurável por servidor.
- **Companheiros e social** — `/companheiro`, `/carinho`, `/brincar`, `/abraco` e sistema de reputação.
- **Minijogos e progresso** — `/trivia`, `/sombra-ou-luz`, `/esconde-esconde`, `/conquistas` e experiência.
- **Comunidade** — boas-vindas automáticas com cargo de entrada, tickets privados, personalidade do Aru e modo Estúdio.
- **Moderação** — limpar chat, expulsar, banir, timeout, cargos e filtros configuráveis contra spam, links e palavras.
- **Música e utilidades** — `/play` com nome da música ou link do YouTube, fila por servidor (`/fila`, `/pular`, `/pausar`, `/retomar`, `/parar`), informações, perfil, anúncios e comandos básicos.

> O progresso dos membros e as configurações dos servidores ficam em `data/community.json`. Faça backup desse arquivo se quiser preservar os dados.

## 🧰 Tecnologias

| Camada | Tecnologia |
| --- | --- |
| Runtime | Node.js 20.18+ |
| Biblioteca Discord | discord.js v14 |
| Voz e música | @discordjs/voice + yt-dlp standalone (baixado no postinstall, sem Python) |
| Configuração | dotenv |
| Hospedagem | Render (Web Service) |

## 🚀 Como rodar

### Requisitos

- Node.js 20.18 ou superior
- Aplicação e bot criados no [Discord Developer Portal](https://discord.com/developers/applications)
- Permissões para gerenciar mensagens/canais/cargos, expulsar, banir, moderar membros e conectar/falar em canais de voz

### Configuração

1. No Discord Developer Portal, crie uma aplicação, adicione um bot e copie o token.
2. Na página **Bot**, ative **Server Members Intent** e **Message Content Intent**. Eles são necessários para boas-vindas e filtros automáticos.
3. Em **OAuth2 → URL Generator** (ou **Installation**), selecione os escopos `bot` e `applications.commands` e convide o bot ao servidor com as permissões necessárias.
4. Copie `.env.example` para `.env` e preencha `DISCORD_TOKEN` e `CLIENT_ID`. Opcionalmente, preencha `GUILD_ID` para registrar comandos em um servidor de teste.
5. Instale as dependências, publique os comandos e inicie o bot:

   ```bash
   npm install
   npm run deploy
   npm start
   ```

Mantenha o processo `npm start` em execução para o bot ficar online. Sem `GUILD_ID`, os comandos são globais e podem levar um tempo para aparecer.

### Deploy no Render

O repositório já inclui um servidor HTTP keep-alive para hospedagem em Web Services:

- **Build Command:** `npm install`
- **Start Command:** `node src/deploy-commands.js && node src/index.js`
- **Variáveis de ambiente:** `DISCORD_TOKEN` e `CLIENT_ID`

## 📂 Estrutura do projeto

```
AruTheDarkCatBot/
├── assets/                 # Imagens do projeto
├── src/
│   ├── index.js            # Entrada do bot e keep-alive HTTP
│   ├── commands.js         # Registro e roteamento dos comandos
│   ├── community.js        # Economia, RPG, companheiros e comunidade
│   ├── welcome.js          # Boas-vindas automáticas e cargo de entrada
│   ├── music.js            # Fila e reprodução de música
│   └── deploy-commands.js  # Publicação dos comandos slash
├── .env.example            # Modelo de variáveis de ambiente
└── package.json
```

## 🎮 Comandos

| Área | Comandos |
| --- | --- |
| Aventura e economia | `/aventura`, `/saldo`, `/loja`, `/sonho`, `/sombras` |
| Companheiros e social | `/companheiro`, `/carinho`, `/brincar`, `/abraco`, `/personalidade` |
| Jogos e progresso | `/trivia`, `/sombra-ou-luz`, `/esconde-esconde`, `/conquistas` |
| Administração | `/boasvindas`, `/moeda`, `/estudio`, `/seguranca`, `/ticket`, `/ticket-fechar`, `/anunciar` |
| Moderação | `/limpar`, `/expulsar`, `/banir`, `/timeout`, `/untimeout`, `/cargo`, `/cargos` |
| Música | `/play`, `/fila`, `/pular`, `/pausar`, `/retomar`, `/parar` |
| Utilidades | `/ajuda`, `/ping`, `/servidor`, `/usuario`, `/avatar`, `/planos` |

### 👋 Boas-vindas automáticas e cargo de entrada

Quando um membro entra no servidor, o Aru automaticamente:

1. **Entrega o cargo de entrada** — por padrão o cargo **Membro** (criado pelo bot se não existir). Para usar outro nome, defina `WELCOME_ROLE_NAME`.
2. **Envia a mensagem de boas-vindas** mencionando o membro e convidando a se apresentar. O canal é escolhido nesta ordem: `WELCOME_CHANNEL_ID` → canal configurado com `/boasvindas` → canal de texto com nome contendo `boas-vindas`/`welcome` → canal do sistema do servidor.

Requisitos para funcionar:

- **Server Members Intent** ativado no Discord Developer Portal (página **Bot** da aplicação) — sem ele o Discord não avisa o bot quando alguém entra.
- Permissão **Gerenciar Cargos (Manage Roles)** para o bot.
- O **cargo do Aru acima do cargo Membro** na hierarquia do servidor (Configurações do servidor → Cargos); o Discord não deixa um bot entregar cargo igual ou acima do dele.
- Um canal de texto de boas-vindas (ex.: `#boas-vindas`) onde o bot possa enviar mensagens — ou configure um com `/boasvindas`.

Se algo disso faltar, o Aru registra o motivo no log e continua funcionando normalmente. Entradas repetidas da mesma pessoa em poucos minutos não geram boas-vindas duplicadas.

Use `/seguranca` para configurar bloqueio de links, filtro de palavras, antispam e alertas de entradas em massa. A proteção contra spam aplica timeout de 1 minuto após seis mensagens em sete segundos. O Discord não permite apagar mensagens em lote com mais de 14 dias.

O comando `/planos` apresenta ideias de expansão; cobrança Premium e licenças White-label ainda não estão integradas. O comando `/play` aceita uma busca ou link de vídeo do YouTube (busca e áudio via yt-dlp); o YouTube pode limitar requisições de IPs de datacenter (HTTP 429) — nesse caso o bot avisa no canal e sai da voz, sem cair. O bot precisa ficar acima dos cargos que administra na hierarquia do servidor.

## 🤝 Contribuindo

Contribuições são bem-vindas! Abra uma issue para discutir mudanças ou envie um pull request. Este projeto segue o padrão [Conventional Commits](https://www.conventionalcommits.org/pt-br/) nas mensagens de commit (`feat:`, `fix:`, `docs:`, `chore:`...).

## 📄 Licença

Distribuído sob a licença MIT. Veja o arquivo [LICENSE](LICENSE) para mais detalhes.

---

<div align="center">

Feito com 🖤 pela **[Scarlet Studio](https://scarletstudio.com.br)** · Desenvolvido por [Jarod Silva](https://github.com/J64D)

</div>
