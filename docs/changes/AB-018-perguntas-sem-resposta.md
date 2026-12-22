# AB-018 — Perguntas sem resposta para retroalimentar a base

Data: 22/12/2026

## O que foi construído

- **Guarda da pergunta quando o chat responde “não sei”**
  - Nova tabela `chat_perguntas_sem_resposta` com apenas `id`, `pergunta`, `criado_em` e `revisado_em` — sem hash de visitante, cookie, IP, sessão ou histórico de conversa.
  - São guardadas as perguntas quando o chat cai no fallback de “não sei” (`sem_base: true`, sem chamar o provedor) e também quando o provedor devolve uma resposta que diz não saber/não ter encontrado a informação. Respostas normais, erros do provedor, falta de chave, limite e validação não guardam nada.
  - O registro é feito por `src/services/perguntasSemResposta.js`, com limpeza automática antes de cada gravação/listagem.

- **Prazo de guarda e limpeza**
  - Retenção configurável por `CHAT_RETENCAO_PERGUNTAS_DIAS` (padrão 90 dias, mínimo 1).
  - Perguntas com `criado_em` mais antigo que o prazo e perguntas já revisadas (`revisado_em` preenchido) são removidas por `limparPerguntasSemRespostaChat`.
  - Exclusão manual e revisão também removem na hora; o serviço expõe marcação de revisadas, exclusão por ids e limpeza idempotente.

- **Lista no painel, junto da base de conhecimento**
  - Nova seção **Perguntas sem resposta** em `/painel/faq` (logo depois de Palavras semelhantes), exclusiva do dono.
  - As perguntas são agrupadas por tema parecido (tokens normalizados com Jaccard ≥ 0,5), mostrando a pergunta mais recente, a data/hora da última aparição, a quantidade de vezes que o tema apareceu (`N vezes (tema parecido)`) e as variações em um bloco expansível.
  - Cada grupo tem ações **Já revisada (limpar)** (marca `revisado_em` e limpa) e **Excluir**, com CSRF e confirmação; o estado de revisão é registrado antes da limpeza.
  - A orientação na tela lembra que a pergunta pode virar um item novo do FAQ ou um vínculo em Palavras semelhantes.

- **Aviso de privacidade**
  - A Política de Privacidade (`/privacidade`) informa que, quando o chat responde que não sabe, apenas o texto da pergunta pode ser guardado, sem identificar o visitante, por prazo limitado, e que perguntas revisadas ou vencidas são removidas.

## Arquivos principais

- `src/db/schema.js`, `src/config.js`
- `src/services/perguntasSemResposta.js`, `src/services/chat.js`
- `src/views/painel.js`, `src/views/paginas.js`, `src/app.js`, `src/public/styles.css`
- `tests/ab018-perguntas-sem-resposta.test.js`, `tests/e2e/executar.js`
- `docs/API.md`, `README.md`
- Captura: `docs/changes/capturas/painel-faq-sem-resposta.jpg`

## Testes executados

- `node --check` em todos os arquivos `.js` de `src`, `tests` e `scripts`.
- `npm test` — **90 testes, 90 aprovados, 0 falhas**:
  - `tests/ab018-perguntas-sem-resposta.test.js` (3 testes): pergunta sem base e resposta “não sei” do provedor guardadas só com texto/data (colunas mínimas, sem visitante/hash/IP), resposta normal não guardada, agrupamento de perguntas parecidas com contagem e ids; service e painel com data, `2 vezes (tema parecido)`, variações, permissão exclusiva do dono, CSRF, revisão que marca `revisado_em` e limpa, exclusão, expiração após 7 dias configurada, limpeza idempotente; ausência de chave e erro do provedor não guardam nada; política de privacidade com o aviso de guarda, finalidade, ausência de identificação do visitante e limpeza de revisadas/vencidas.
  - Demais 87 testes anteriores continuam passando.
- `npm run test:browser` — OK em desktop e celular, temas escuro e claro: pergunta respondida com “não sei” no chat apareceu em `/painel/faq` na seção **Perguntas sem resposta** com `1 vez (tema parecido)` e data, foi removida ao clicar em **Já revisada (limpar)** com flash de limpeza e estado vazio; captura `painel-faq-sem-resposta.jpg`; fluxos anteriores sem erros de console inesperados.
