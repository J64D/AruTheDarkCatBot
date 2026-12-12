# Aru — The Dark Cat

Bot multifuncional para Discord com moderação, economia, aventuras, companheiros, minijogos, música e ferramentas para a comunidade.

![Apresentação do Aru e seus módulos](assets/aru-overview.png)

## Recursos

- **RPG e economia:** `/aventura`, `/saldo`, `/loja`, `/sonho`, `/sombras` e moeda configurável.
- **Companheiros e social:** `/companheiro`, `/carinho`, `/brincar`, `/abraco` e reputação.
- **Minijogos e progresso:** `/trivia`, `/sombra-ou-luz`, `/esconde-esconde`, `/conquistas` e experiência.
- **Comunidade:** boas-vindas configuráveis, tickets privados, personalidade do Aru e modo Estúdio.
- **Moderação:** limpar chat, expulsar, banir, timeout, cargos e filtros configuráveis contra spam, links e palavras.
- **Música e utilidades:** fila por servidor, informações, perfil, anúncios e comandos básicos.

O progresso dos membros e as configurações dos servidores ficam em `data/community.json`. Faça backup desse arquivo se quiser preservar os dados.

## Requisitos

- Node.js 20.18 ou superior
- Aplicação e bot criados no [Discord Developer Portal](https://discord.com/developers/applications)
- Permissões para gerenciar mensagens/canais/cargos, expulsar, banir, moderar membros e conectar/falar em canais de voz

## Configuração

1. No Discord Developer Portal, crie uma aplicação, adicione um bot e copie o token.
2. Na página **Bot**, ative **Server Members Intent** e **Message Content Intent**. Eles são necessários para boas-vindas e filtros automáticos.
3. Em **OAuth2 → URL Generator** (ou **Installation**), selecione os escopos `bot` e `applications.commands` e convide o bot ao servidor com as permissões necessárias.
4. Copie `.env.example` para `.env` e preencha `DISCORD_TOKEN` e `CLIENT_ID`. Opcionalmente, preencha `GUILD_ID` para registrar comandos em um servidor de teste.
5. Instale dependências, publique os comandos e inicie o bot:

   ```bash
   npm install
   npm run deploy
   npm start
   ```

Mantenha o processo `npm start` em execução para o bot ficar online. Sem `GUILD_ID`, os comandos são globais e podem levar um tempo para aparecer.

## Comandos

| Área | Comandos |
| --- | --- |
| Aventura e economia | `/aventura`, `/saldo`, `/loja`, `/sonho`, `/sombras` |
| Companheiros e social | `/companheiro`, `/carinho`, `/brincar`, `/abraco`, `/personalidade` |
| Jogos e progresso | `/trivia`, `/sombra-ou-luz`, `/esconde-esconde`, `/conquistas` |
| Administração | `/boasvindas`, `/moeda`, `/estudio`, `/seguranca`, `/ticket`, `/ticket-fechar`, `/anunciar` |
| Moderação | `/limpar`, `/expulsar`, `/banir`, `/timeout`, `/untimeout`, `/cargo`, `/cargos` |
| Música | `/play`, `/fila`, `/pular`, `/pausar`, `/retomar`, `/parar` |
| Utilidades | `/ajuda`, `/ping`, `/servidor`, `/usuario`, `/avatar`, `/planos` |

Use `/seguranca` para configurar bloqueio de links, filtro de palavras, antispam e alertas de entradas em massa. A proteção contra spam aplica timeout de 1 minuto após seis mensagens em sete segundos. O Discord não permite apagar mensagens em lote com mais de 14 dias.

O comando `/planos` apresenta ideias de expansão; cobrança Premium e licenças White-label ainda não estão integradas. O comando `/play` aceita uma busca ou link de vídeo do YouTube; fontes externas podem mudar de disponibilidade. O bot precisa ficar acima dos cargos que administra na hierarquia do servidor.
