# AB-054 — Base completa, ingestão da fila e variações de pergunta

Data: 2026-12-26

## O que foi construído

- **Base completa autenticada:** `GET /api/v1/base` (e aliases `/api/base`, `/api/v1/base-completa`, `/api/base-completa`, `/api/v1/base-conhecimento`, `/api/base-conhecimento`, `/api/v1/conhecimento`, `/api/conhecimento`) devolve `site: aidehandle`, `versao`, `base: { qa, documents, sinonimos }` e as mesmas listas no topo. `qa` traz o FAQ publicado marcado para AideHandle (`aidehandle` ou `ambos`) com `{site}` resolvido para AideHandle e aliases; `documents` traz os artigos publicados com `incluir_no_chat` ligado; `sinonimos` traz `chat_sinonimos`. A montagem fica em `montarBaseConhecimentoChat`, usada pelo contrato e alinhada ao chat interno do blog (`montarBaseChat`), que agora também aproveita as variações.
- **Marcador da base completa:** `versao` é SHA-256 sobre FAQ do AideHandle (incluindo aliases/variações), artigos incluídos e sinônimos. Muda quando qualquer uma das três partes muda (inclusive adicionar/remover variação) e não muda com rascunho, FAQ só do blog, capa ou tags. O `/faq.json` continua com `versaoBaseFaq` (só FAQ), sem quebrar consumidores atuais; a escolha está registrada em `docs/decisions/2026-12-26-ab054-base-completa-fila-variacoes.md`.
- **Chaves de serviço dedicadas:** nova tabela `chaves_servico`, separada das chaves de assistente. Em `/painel/chaves`, a seção “Chaves de serviço (AideHandle)” cria a chave com permissões `base:ler` e `fila:escrever`, mostra a chave completa uma única vez para entrega por caminho seguro, guarda só prefixo e hash e permite revogar com confirmação nomeando a chave. Sem chave/inválida/revogada devolve 401 exato sem dados; chave de assistente recebe 403 `permissao_negada`; falta de escopo recebe 403 citando a permissão. A chave de serviço não entra nas rotas de assistente.
- **Ingestão da fila única:** `POST /api/v1/perguntas-sem-resposta` (e aliases `/api/perguntas-sem-resposta`, `/api/v1/fila-perguntas`, `/api/fila-perguntas`, `/api/v1/fila/perguntas-sem-resposta`, `/api/v1/fila-perguntas-sem-resposta`, `/api/v1/base/perguntas-sem-resposta`, `/api/v1/perguntas-sem-resposta/ingestao`) grava na mesma `chat_perguntas_sem_resposta` com origem `aidehandle`, retenção padrão de 90 dias e agrupamento de variações. Valida campo a campo: pergunta vazia/não textual/acima de 500 caracteres (`campos.pergunta`), origem fora de `aidehandle` (`campos.origem`), campos extras como identidade de visitante (`campos.<campo>`), JSON vazio/inválido (400) e corpo acima de 1 MB (413 `corpo_grande`) não guardam nada.
- **Fluxo “É variação de…”:** na fila de perguntas sem resposta, ao lado de “Já revisada (limpar)”, o dono escolhe a pergunta do FAQ que já responde a redação. Cada redação distinta do item vira alias em `faq_pergunta_aliases` (sem duplicar pergunta nem resposta), o item sai da fila como revisado e as variações aparecem no detalhe da pergunta do FAQ, com remoção mediante confirmação nomeando a redação. O chat responde a redação diretamente pela mesma resposta, e editar a resposta uma vez reflete em todas as variações. Erros de alvo inexistente, duplicata ou fila vazia são exatos e não alteram nada.

## Arquivos alterados

- `src/db/schema.js`
- `src/services/chat.js`
- `src/services/chaves.js`
- `src/services/perguntasSemResposta.js`
- `src/services/variacoesFaq.js` (novo)
- `src/api.js`
- `src/services/apiGuia.js`
- `src/app.js`
- `src/views/painel.js`
- `src/public/styles.css`
- `docs/API.md`
- `docs/changes/README.md`
- `docs/decisions/2026-12-26-ab054-base-completa-fila-variacoes.md` (novo)
- `tests/ab054-base-completa-fila-variacoes.test.js` (novo)
- `tests/e2e/executar.js`

## Decisões registradas

- `docs/decisions/2026-12-26-ab054-base-completa-fila-variacoes.md`

## Testes executados

- `npm test` — **248 testes, 248 passando, 0 falhas**.
- `npm run test:browser` — **OK (desktop e celular, temas claro e escuro)**: chave de serviço criada no painel, ingestão na fila com origem `aidehandle`, vínculo “É variação de…” retirando o item da fila, variação visível no detalhe da pergunta com cancelamento no desktop e remoção confirmada nomeando a redação no celular sem overflow; capturas geradas em `docs/changes/capturas/` revertidas/removidas antes do commit.
- Regressões novas em `tests/ab054-base-completa-fila-variacoes.test.js`: criação e revogação de chave de serviço pelo painel; separação de chaves de assistente/serviço e escopos; base completa com FAQ do AideHandle, artigos incluídos e sinônimos; marcador mudando para cada parte e só para elas, com `/faq.json` preservado; ingestão na fila com origem `aidehandle`, agrupamento, retenção de 90 dias e rejeições campo a campo sem gravar; fluxo “É variação de…” vinculando alias, saída da fila, confirmação de remoção, chat respondendo direto e edição da resposta refletindo em todas as variações. E2E cobre chave de serviço no painel, ingestão, vínculo como variação e remoção confirmada no desktop e no celular.

## Fora de escopo

- Nenhuma publicação em produção, acesso a VPS, DNS, Caddy ou Hostinger foi realizado. Nenhum código do lado do AideHandle foi alterado.
