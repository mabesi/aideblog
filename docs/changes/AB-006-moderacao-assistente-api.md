# AB-006 — Moderação por assistente via API

Data: 22/12/2026

## O que foi construído

- **Cargo de assistente moderador**
  - Nova coluna `cargo` em `assistentes` (`comum` ou `moderador`, padrão `comum`), com migração automática para bancos existentes em `src/db/banco.js`.
  - Atribuição/remoção pelo dono em `/painel/usuarios`, na seção **Assistentes**, ligada ao `~handle`; mudança registrada no histórico de ações.
  - Nova permissão de API `moderacao:relatar`. A criação da chave recusa essa permissão para assistente que não esteja com o cargo de moderador; a API confere o cargo atual no banco a cada requisição, então retirar o cargo ou revogar a chave corta o acesso na hora.

- **API de moderação (`/api/v1/moderacao`)**
  - `GET /api/v1/moderacao/pendencias` (alias `/pendentes`): lista comentários pendentes e artigos em rascunho aguardando aprovação, com conteúdo completo em Markdown, autor, categoria, tags, URL e indicador `proprio`.
  - `POST /api/v1/moderacao/bloqueios` (aliases `/artigos/:id/bloquear` e `/comentarios/:id/bloquear`): bloqueio temporário com motivo obrigatório e expiração opcional (`expira_em`, padrão 24h); tira artigo publicado do ar, segura publicação agendada e esconde comentário/pendência.
  - `GET /api/v1/moderacao/bloqueios`: lista bloqueios ativos do próprio assistente.
  - `POST /api/v1/moderacao/bloqueios/:id/liberar` (aliases `/artigos/:id/liberar` e `/comentarios/:id/liberar`): libera o próprio bloqueio com motivo obrigatório; outro assistente recebe `403 bloqueio_de_outro_assistente`.
  - `POST /api/v1/moderacao/relatos`: relato ao humano com `motivo`, `trecho` e `sugestao` (`aprovar`, `recusar` ou `editar`), opcionalmente com `bloquear: true`; não executa decisão final.
  - `GET /api/v1/moderacao/relatos`: lista relatos do próprio assistente.
  - Erros JSON no padrão existente, com `codigo`, `mensagem` e `campos` campo a campo.
  - O assistente moderador não tem rota para aprovar/publicar artigo, aprovar comentário, excluir conteúdo, alterar cargo ou moderar o próprio conteúdo (`403 conteudo_proprio`).

- **Bloqueios, expiração e visibilidade**
  - Novas tabelas `bloqueios`, `relatos` e `moderacao_acoes` em `src/db/schema.js` (com índice único parcial para impedir dois bloqueios ativos no mesmo conteúdo).
  - Enquanto há bloqueio ativo: artigo sai de home, listagens, busca, relacionados, autor, arquivo, sitemap e da própria URL pública; comentário some da página pública; artigo agendado não é promovido por `publicarAgendados`.
  - Bloqueio sem decisão humana expira: processamento preguiçoso a cada requisição e temporizador do servidor encerram o bloqueio como `expirado`, devolvem comentário para `pendente` e artigo para `rascunho` (limpando publicação/agendamento, inclusive publicado ou agendado), sem publicar nada sozinho, e registram a ação com autor `sistema`.
  - Liberação pelo próprio assistente encerra o bloqueio e devolve o conteúdo ao estado anterior (o status não é alterado no bloqueio), registrando motivo e autor.

- **Painel humano**
  - Nova fila em `/painel/moderacao`, também resumida em `/painel`, com: conteúdo bloqueado, quem bloqueou (`~handle` e `@dono`), motivo do bloqueio, motivo/trecho/sugestão do relato, bloqueios sem relato formal, botões **Aprovar**, **Recusar** e **Liberar** e campo de motivo obrigatório.
  - Decisão humana: **Aprovar** publica o artigo na hora ou aprova o comentário; **Recusar** marca artigo/comentário como recusado; **Liberar** encerra bloqueio/relato e devolve para a fila de pendentes sem publicar sozinho.
  - Registro de ações visível no painel com data, autor, ação, conteúdo, motivo e detalhe: bloqueio, relato, liberação pelo assistente, expiração, decisões humanas, cargo de assistente e também a moderação direta de comentários na página do artigo.
  - Acesso à fila restrito a dono ou moderador humano; membro recebe 403.

- **Documentação**: `docs/API.md` atualizado com permissão, rotas, exemplos, erros e regras de expiração/decisão.

## Arquivos principais

- `src/services/moderacao.js`
- `src/db/schema.js`, `src/db/banco.js`
- `src/services/{chaves,usuarios,artigos,comentarios,categorias,tags}.js`
- `src/api.js`
- `src/app.js`, `src/server.js`, `src/seo.js`, `src/views/{layout,painel}.js`
- `src/public/styles.css`
- `docs/API.md`
- `tests/moderacao-assistente.test.js`, `tests/e2e/executar.js`

## Testes executados

Comando: `npm test`

- `tests/moderacao-assistente.test.js` (5 testes):
  - cargo de assistente moderador: recusa da permissão sem cargo, atribuição pelo dono no painel, criação de chave com `moderacao:relatar`, bloqueio para chave sem permissão, corte imediato ao retirar o cargo, retorno ao devolver o cargo, corte ao revogar a chave e bloqueio de moderador humano tentando alterar cargo de assistente;
  - pendências: comentário pendente e rascunho com conteúdo/autoria/tags/URL, indicador `proprio`, primos de validação campo a campo do bloqueio e do relato, recusa de conteúdo próprio e de alvo inexistente;
  - bloqueio: artigo publicado fora do ar (URL, home, categoria, sitemap), duplicidade, artigo agendado segurado mesmo após o horário, bloqueio de rascunho/comentário, expiração devolvendo tudo para `pendente`/`rascunho` sem publicar, registro de expiração pelo sistema;
  - relato e liberação: validação de motivo/trecho/sugestão, relato com e sem bloqueio, duplicidade, liberação pelo próprio assistente com motivo, recusa de liberação por outro assistente, bloqueio de comentário aprovado sumindo e voltando ao liberar;
  - painel humano: fila visível para dono/moderador e 403 para membro, conteúdo bloqueado, bloqueador `~handle`/`@dono`, motivo, trecho, sugestão, bloqueio sem relato, motivo obrigatório e decisão inválida sem efeito, decisões humanas de aprovar/recusar/liberar em artigos e comentários refletindo no site público, relatos resolvidos, bloqueios encerrados, registro de todas as ações com autor/data/motivo e recusa de rotas de aprovação/exclusão/cargo pela API.
- Suítes anteriores (unidade, web pública, painel/categorias, API, aprovação, comentários, painel interno, SEO/busca, ajustes da home) continuam passando.

Resultado: **52 testes, 52 aprovados, 0 falhas**.

Comando: `npm run test:browser`

Além dos fluxos anteriores, o E2E cria um rascunho bloqueado e relatado por `~aide` (promovido a moderador), abre `/painel/moderacao` como dono, confere bloqueador/motivo/sugestão, preenche o motivo e clica **Aprovar**, verificando o aviso, o registro da decisão e a publicação do artigo. Sem erros de console ou de página em desktop e celular, nos dois temas. Captura em `docs/changes/capturas/painel-moderacao.jpg`.

Também foi executado `node --check` em todos os arquivos `.js` de `src`, `scripts` e `tests`, e testada a migração de um banco no formato anterior (sem `assistentes.cargo` e sem as tabelas novas), que recebeu a coluna `cargo` com padrão `comum` e as tabelas `bloqueios`, `relatos` e `moderacao_acoes`.
