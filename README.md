# Aru • Bot para Discord

Bot em Node.js com comandos slash para moderação, cargos, informações da comunidade, limpeza de chat, música e utilidades.

## Requisitos

- Node.js 20.18 ou superior
- Uma aplicação e um bot criados no [Discord Developer Portal](https://discord.com/developers/applications)
- Permissões do bot para ver canais, enviar mensagens, incorporar links, gerenciar mensagens/cargos, expulsar, banir, moderar membros e conectar/falar em canais de voz

## Configuração

1. No Discord Developer Portal, crie uma aplicação, adicione um bot e copie o token.
2. Em **OAuth2 → URL Generator**, selecione os escopos `bot` e `applications.commands` e convide o bot ao servidor com as permissões necessárias.
3. Copie `.env.example` para `.env` e preencha `DISCORD_TOKEN` e `CLIENT_ID`. Para publicar comandos primeiro em um servidor de teste, preencha também `GUILD_ID`.
4. Instale as dependências e registre os comandos:

   ```bash
   npm install
   npm run deploy
   ```

5. Inicie o bot:

   ```bash
   npm start
   ```

Com `GUILD_ID`, os comandos ficam disponíveis no servidor de teste. Sem ele, são publicados globalmente e podem levar algum tempo para aparecer.

## Comandos

| Área | Comandos |
| --- | --- |
| Moderação | `/limpar`, `/expulsar`, `/banir`, `/timeout`, `/untimeout` |
| Cargos | `/cargo adicionar`, `/cargo remover`, `/cargos` |
| Comunidade | `/anunciar`, `/servidor`, `/usuario`, `/avatar` |
| Música | `/play`, `/fila`, `/pular`, `/pausar`, `/retomar`, `/parar` |
| Utilidades | `/ajuda`, `/ping` |

O bot precisa estar acima dos cargos que vai administrar na hierarquia de cargos do servidor. O Discord não permite apagar mensagens em lote com mais de 14 dias. O comando `/play` aceita uma busca ou um link de vídeo do YouTube; a disponibilidade de fontes externas pode variar.
