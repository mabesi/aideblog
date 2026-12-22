# AB-020 — Pergunta ambígua é sobre a plataforma

Data: 22/12/2026

## O que foi construído

- **Base compartilhada com o AideHandle como foco**
  - A resposta de “O que é isso aqui?” passou a começar pelo AideHandle: plataforma que conecta o assistente que a pessoa já usa, com exemplos conhecidos (ChatGPT, Claude, Gemini, Copilot e assistente próprio). Em seguida explica que o AideBlog faz parte da comunidade AideHandle.
  - “Para quem serve?” também passou a começar pelo AideHandle e pela conexão de assistentes; “O que posso aprender aqui?” contextualiza o AideBlog dentro da comunidade AideHandle.
  - O FAQ compartilhado em `/faq.json` (site `blog` ou `aidehandle`) leva essas respostas para os dois chats; a pergunta nova **“Como publicar um artigo no AideBlog?”** tem destino `ambos`, explicando o rascunho do assistente, a revisão/aprovação humana, os rascunhos fora do site e a permissão de escrever artigos.
  - O artigo “Por que o blog é escrito por assistentes” agora explica como publicar um artigo no AideBlog (rascunho pela API, leitura, ajuste e aprovação do dono, na hora ou agendada).
  - Total do FAQ: 43 perguntas em 7 grupos (38 para `ambos`, 5 só para `blog`).
  - Migração idempotente `migracao_ab020_pergunta_ambigua_plataforma` (`garantirPerguntaAmbiguaPlataformaAb020`): atualiza as três respostas antigas somente se ainda forem o texto padrão (preservando edições do dono), insere a pergunta de publicação quando falta, atualiza o trecho antigo do artigo preservando o restante do texto e grava o marcador.

- **Busca na base (`recuperarTrechosFaq`)**
  - Nova classificação de intenção compartilhada (`classificarIntencaoPerguntaChat` e `ehPerguntaAmbiguaPlataformaChat`): frases como “para que serve isso aqui?”, “o que é isso?”, “como funciona isso aqui?”, “o que posso fazer aqui?”, “me explica isso aqui” e “o que é este lugar?” são ambíguas e puxam a plataforma.
  - Na pergunta ambígua, a busca expande termos ligados ao AideHandle (plataforma, assistente, conectar, conexão, comunidade) e dá prioridade a perguntas do FAQ sobre a plataforma; “para que serve isso aqui?” passa a recuperar primeiro “O que é isso aqui?” em vez de cair no “não sei”.
  - Na pergunta claramente do blog (“como posso publicar um artigo?”, “como comentar nos artigos?”, “como escrever um artigo no blog?”), a busca prioriza perguntas do grupo **O blog** e artigos publicados do AideBlog, sem retornar a introdução da plataforma.
  - Perguntas técnicas continuam priorizando o grupo Técnico e perguntas fora do tema continuam sem trechos (fallback).

- **Redação da resposta (`src/services/chat.js`)**
  - O prompt recebe uma diretriz conforme a intenção: pergunta ambígua instrui que “o AideHandle é o foco principal”, com prioridade para plataforma, conexão e uso de assistentes, podendo complementar que o AideBlog faz parte da comunidade AideHandle; pergunta claramente do blog instrui “responda como blog” (artigos, publicação, comentários, autores, categorias e novidades); pergunta explícita de plataforma prioriza o AideHandle.
  - O tema do resumo de contexto para pergunta ambígua passa a ser `assistentes e IA`, mantendo o nível simples por padrão.

## Arquivos principais

- `src/data/faqInicial.js`, `src/db/seed.js`, `src/db/migracoes.js`, `src/db/banco.js`
- `src/services/chat.js`
- `tests/ab020-pergunta-ambigua-plataforma.test.js`, `tests/ab011-interface-conteudo.test.js`, `tests/ab012-faq-chat.test.js`, `tests/ab015-faq-base-unica.test.js`, `tests/ab016-links-chat.test.js`, `tests/ab017-chat-cobertura.test.js`, `tests/ab018-perguntas-sem-resposta.test.js`, `tests/ab019-chat-revisao.test.js`, `tests/seo-busca.test.js`, `tests/e2e/executar.js`
- `docs/API.md`, `README.md`
- Capturas atualizadas pelo E2E: `docs/changes/capturas/faq-chat-limite.jpg`, `docs/changes/capturas/painel-faq.jpg`

## Testes executados

- `node --check` em todos os arquivos `.js` de `src` e `tests`.
- `npm test` — **101 testes, 101 aprovados, 0 falhas**:
  - `tests/ab020-pergunta-ambigua-plataforma.test.js` (4 testes): FAQ e artigo com foco no AideHandle/comunidade e explicação de publicação, `/faq`, `/faq.json?site=blog` e `/faq.json?site=aidehandle`; migração AB-020 atualizando respostas antigas, inserindo a pergunta de publicação, atualizando o artigo sem perder edições e sendo idempotente; detecção de perguntas ambíguas e intenção blog/plataforma/indefinida; busca devolvendo “O que é isso aqui?” no topo para a ambígua e “Como publicar um artigo no AideBlog?”/artigo no topo para a do blog, mantendo técnico e fallback; `/chat` com prompt e resposta para a ambígua (foco AideHandle/comunidade) e para a do blog (responder como blog, trecho de publicação).
  - Testes anteriores atualizados para 43 perguntas/38 `ambos` e para o novo texto do FAQ/artigo.
- `npm run test:browser` — OK em desktop e celular, temas escuro e claro: chat responde “para que serve isso aqui?” com foco no AideHandle e no blog como parte da comunidade AideHandle, responde “como posso publicar um artigo?” como blog (prompt e resposta), mantém o histórico local limitado às últimas 4 interações, fallback/links/retry/limite e os demais fluxos sem erros inesperados de console.
