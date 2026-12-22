# AB-015 — FAQ como base única do blog e do AideHandle

Data: 22/12/2026

## O que foi construído

- **Destino por pergunta**
  - Nova coluna `faq_perguntas.destino` (`blog`, `aidehandle` ou `ambos`, padrão `ambos`) em `src/db/schema.js`, com migração estrutural em `src/db/banco.js` para bancos existentes.
  - A edição continua só no painel do blog (`/painel/faq`): cada pergunta (existente ou nova) ganhou o select **Destino** com “Só blog (AideBlog)”, “Só AideHandle” e “Blog e AideHandle (ambos)”, validado campo a campo (`Escolha um destino válido para a pergunta: blog, AideHandle ou ambos.`).
  - A dica do painel explica os destinos, o uso de `{site}` na resposta e o JSON público em `/faq.json`.

- **Classificação inicial do conteúdo atual**
  - Carga inicial (`src/data/faqInicial.js`) e migração `garantirDestinosFaqAb015` (`migracao_ab015_faq_destino`) aplicam:
    - **Só blog**: grupo “O blog” inteiro (3 perguntas), “O que posso aprender aqui?” e “Como acompanho as novidades do blog?” — 5 perguntas.
    - **Ambos**: grupo “A plataforma” inteiro (3), “Como um assistente ajuda em uma loja?”, “O AideBlog substitui o atendimento humano?”, “Como falo com a equipe?” e “Onde encontro as regras de privacidade e uso?” — 7 perguntas.
    - **Só AideHandle**: nenhuma pergunta inicial.
  - Em bancos antigos, a migração só altera o que ainda estava no texto inicial: respostas editadas pelo dono são preservadas. A migração roda uma única vez e é idempotente.

- **Resposta adaptada por site**
  - `resolverRespostaFaq(texto, site)` substitui `{site}` (ou `{{site}}`) por `AideBlog` ou `AideHandle` conforme o site que está exibindo.
  - As respostas iniciais de “Como falo com a equipe?” e “Onde encontro as regras de privacidade e uso?” usam `{site}`; na página `/faq`, no JSON-LD e no chat do blog aparece “AideBlog”; no JSON consumido pelo AideHandle aparece “AideHandle”. Bancos antigos têm as respostas padrão antigas adaptadas na migração.

- **Página e chat do blog filtram por destino**
  - `/faq` e o JSON-LD `FAQPage` usam apenas perguntas publicadas com destino `blog` ou `ambos`, adaptadas para `AideBlog`.
  - O chat (`src/services/chat.js`, RAG e contexto enviado ao provedor) também usa somente `blog` ou `ambos`, com `{site}` resolvido para `AideBlog`. Pergunta publicada só para o AideHandle não entra no FAQ do blog nem aciona o provedor no chat do blog.
  - A página `/faq` não cai mais no FAQ inicial estático quando não há perguntas publicadas para o blog.

- **Rota pública de leitura em JSON**
  - `GET /faq.json` (aliases públicos `GET /api/faq` e `GET /api/v1/faq`; também `GET /faq?formato=json` ou `Accept: application/json` com adaptação padrão do blog) devolve JSON sem autenticação e sem dados de usuário, somente com grupos e perguntas publicados, ordenados:
    ```json
    {
      "site": "aidehandle",
      "grupos": [
        {
          "id": 1,
          "nome": "O blog",
          "ordem": 1,
          "perguntas": [
            { "id": 1, "pergunta": "...", "resposta": "...", "ordem": 1, "destino": "blog" }
          ]
        }
      ]
    }
    ```
  - Traz todos os itens publicados com `destino` para o AideHandle filtrar (`aidehandle` ou `ambos`). `?site=blog|aidehandle` adapta `{site}`; o padrão de `/faq.json` é `aidehandle`.
  - **Cache amigável**: `ETag` forte derivado do corpo (`"faq-<sha256>"`) e `Cache-Control: public, max-age=300`. `If-None-Match` igual (inclusive `W/` ou `*`) devolve `304` sem corpo; edição, despublicação, publicação ou reordenação mudam o `ETag`. Respostas JSON de erro também saem em JSON.

## Arquivos principais

- `src/db/schema.js`, `src/db/banco.js`, `src/db/migracoes.js`, `src/data/faqInicial.js`
- `src/services/faq.js`, `src/services/chat.js`
- `src/views/painel.js`, `src/views/paginas.js`, `src/app.js`
- `tests/ab015-faq-base-unica.test.js`, `tests/e2e/executar.js`
- `docs/API.md`, `README.md`
- Captura: `docs/changes/capturas/painel-faq.jpg`

## Testes executados

- `node --check` em todos os arquivos `.js` de `src`, `tests` e `scripts`.
- `npm test` — **80 testes, 80 aprovados, 0 falhas**:
  - `tests/ab015-faq-base-unica.test.js` (4 testes):
    - classificação inicial das 12 perguntas (5 blog, 7 ambos, 0 aidehandle), adaptação `{site}` para AideBlog/AideHandle em serviço, página `/faq`, JSON-LD e JSON, filtro de destinos;
    - `GET /faq.json` com grupos/perguntas/respostas/ordem/destino somente publicados, sem dados de usuário nem metadados internos, `ETag` forte + `Cache-Control`, `304` com `If-None-Match` exato/fraco, `ETag` diferente por `site`, negociação `?formato=json`/`Accept`, aliases `/api/faq` e `/api/v1/faq`, alteração de `ETag` ao despublicar pergunta e exclusão imediata do blog/JSON-LD;
    - painel com selects de destino, validação de destino inválido, criação de perguntas só blog/só AideHandle/ambos/oculta, filtro do blog e do JSON-LD, JSON com todos os publicados e destino/adaptação AideHandle, edição de destino refletindo no blog/JSON, publicação de pergunta e de grupo oculto alterando JSON/`ETag`, chat do blog sem acionar provedor para item só do AideHandle, recuperando item só do blog e item ambos com `{site}` → AideBlog no contexto;
    - migração de banco antigo sem a coluna `destino`, classificação das perguntas iniciais, adaptação da resposta antiga de contato, preservação de resposta personalizada, idempotência e marcador `migracao_ab015_faq_destino`.
  - Demais 76 testes anteriores continuam passando.
- `npm run test:browser` — OK em desktop e celular, temas escuro e claro: painel `/painel/faq` com selects de destino e dica do `/faq.json` (captura `painel-faq.jpg`), página `/faq` com respostas adaptadas para AideBlog sem `{site}`, `GET /faq.json` com 12 perguntas publicadas e `destino`, `ETag` e `304` com `If-None-Match`, além dos fluxos anteriores sem erros de console.
