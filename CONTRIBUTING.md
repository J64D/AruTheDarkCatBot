# Contribuindo com o Aru 🐈‍⬛

Obrigado por querer ajudar o Aru, o bot oficial da Scarlet Studio. Contribuições de todos os tamanhos são bem-vindas — de correção de texto a comando novo.

## Antes de começar

- Procure nas [issues](https://github.com/J64D/AruTheDarkCatBot/issues) se já existe algo parecido. As marcadas com `good first issue` são o melhor ponto de entrada.
- Comente na issue que você quer pegar, pra ninguém duplicar o trabalho.
- Mudança grande ou comando novo? Abra uma issue antes pra gente alinhar a ideia.

## Rodando localmente

Requisitos: Node.js 20.18+ e um bot de teste criado no [Discord Developer Portal](https://discord.com/developers/applications) (ative **Server Members Intent** e **Message Content Intent** na aba Bot).

```bash
git clone https://github.com/J64D/AruTheDarkCatBot.git
cd AruTheDarkCatBot
npm install
cp .env.example .env   # preencha DISCORD_TOKEN e CLIENT_ID do SEU bot de teste
npm run deploy         # publica os comandos slash
npm start
```

⚠️ **Nunca** commite seu `.env` nem compartilhe o token do bot. Use sempre um bot de teste seu, nunca o oficial.

## Padrão de commits

Usamos [Conventional Commits](https://www.conventionalcommits.org/pt-br/):

- `feat:` comando ou recurso novo
- `fix:` correção de bug
- `docs:` README e documentação
- `chore:` manutenção, dependências, configuração
- `refactor:` mudança interna sem alterar comportamento

Exemplo: `feat: adicionar comando /dado com lados configuráveis`

## Pull requests

1. Crie uma branch a partir da `master`: `git checkout -b feat/minha-melhoria`
2. Faça commits pequenos e descritivos.
3. Teste no seu servidor: o bot conecta, os comandos respondem e nada quebra no console.
4. Abra o PR descrevendo **o que mudou** e **como você testou**. Print ou GIF do comando funcionando ajuda muito.
5. Um PR por assunto — PR gigante demora pra revisar.

## Estilo de código

- CommonJS (`require`/`module.exports`), como o resto do projeto.
- Mensagens do bot em português, no tom do Aru: direto, com personalidade de gato sombrio, sem exagerar.
- Sem dependência nova sem discutir antes na issue.

## Dúvidas

Abra uma issue com a dúvida ou chame no servidor da Scarlet Studio. Boa contribuição! 🌙
