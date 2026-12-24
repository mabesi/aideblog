# AB-043 — Aviso no chat, marcador da base, teto diário, tema do FAQ e home

Data: 2026-12-24

## O que foi construído

- **Aviso no chat:** a linha discreta abaixo do campo agora diz “Respostas geradas com apoio de inteligência artificial. Não cole senhas, chaves ou dados pessoais.”.
- **Redação antes de guardar pergunta sem resposta:** nova função `redigirPerguntaSemRespostaChat` em `src/services/perguntasSemResposta.js` remove padrões de e-mail, telefone, Bearer/chaves conhecidas (`ab_`, `sk-`, `gsk_`, `AKIA`) e valores após rótulos como senha/chave/token/segredo, substituindo por `[removido]`; aplicada em `registrarPerguntaSemRespostaChat` antes do limite de tamanho.
- **Marcador de versão da base:** `GET /faq.json` (e aliases) agora inclui `versao`, um SHA-256 da base publicada do FAQ (categorias + grupos/perguntas publicados), igual para `site=blog` e `site=aidehandle` e alterado quando a base muda. Os campos existentes foram preservados e o `ETag` continua derivado do corpo.
- **Teto diário global de respostas com modelo:** novo limite configurável `CHAT_TETO_DIARIO` (padrão 500; aliases `CHAT_LIMITE_DIARIO`, `CHAT_TETO_DIARIO_MODELO`, `CHAT_LIMITE_DIARIO_MODELO`), contado por dia UTC em `chat_consumo_modelo_diario` somente quando a resposta usa o modelo. Respostas diretas da base não contam e continuam funcionando no teto. Ao atingir o teto, o chat tenta a base; se precisaria do modelo, devolve fallback público com links para `/faq` e `/contato`, sem termos de bastidor, registra alerta interno em `chat_alertas` e loga `chat_logs.resultado = 'teto_diario'`. O limite reinicia no dia seguinte; `chat_logs` continua limitado em retenção e quantidade.
- **Página de tema do FAQ:** removido o bloco de cabeçalho de categoria (título duplicado, descrição e contagem “no total”); a página de categoria/subcategoria mantém apenas o breadcrumb `.faq-migalha`, agora com fonte 16px (antes 14px), seguido das perguntas agrupadas por subcategoria e do restante da navegação.
- **Home sem repetição de destaque:** os artigos exibidos no carrossel de destaques são removidos das “Publicações Recentes” principais e do card lateral “Recentes”; o preenchimento de grade também não reintroduz destaques.

## Arquivos alterados

- `src/views/layout.js`
- `src/services/perguntasSemResposta.js`
- `src/services/faq.js`
- `src/services/chat.js`
- `src/config.js`
- `src/db/schema.js`
- `src/views/paginas.js`
- `src/public/styles.css`
- `src/app.js`
- `.env.example`
- `docs/API.md`
- `tests/ab043-aviso-marcador-teto-faq-home.test.js`
- `tests/ab015-faq-base-unica.test.js`
- `tests/ab039-faq-categorias.test.js`
- `tests/e2e/executar.js`

## Decisões registradas

- `docs/decisions/2026-12-24-ab043-chat-faq-home.md`

## Testes executados

- `npm test` — **206 testes, 206 passando, 0 falhas**.
- `npm run test:browser` — **OK** em desktop e celular, temas claro e escuro: aviso do chat visível, home sem destaque repetido nas recentes e no card lateral, página de tema do FAQ só com breadcrumb maior, busca, sidebar, chat, artigos, login, painel e moderação preservados.
- Regressões novas em `tests/ab043-aviso-marcador-teto-faq-home.test.js`: aviso e redação de pergunta sem resposta; marcador de versão presente, estável entre sites e alterado após atualização da base; teto diário com degradação pública por FAQ/Contato, resposta direta preservada, alerta interno, contagem por dia e reinício no dia seguinte; página de tema apenas com breadcrumb maior; destaque ausente das publicações recentes e do card lateral.

## Fora de escopo

- O refresh manual no lado do AideHandle (painel e API) permanece no repositório do AideHandle; o blog apenas expõe o marcador `versao`.
- Nenhuma publicação em produção, acesso a VPS, DNS, Caddy ou Hostinger foi realizado.
