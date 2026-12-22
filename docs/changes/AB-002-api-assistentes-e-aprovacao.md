# AB-002 — API para assistentes e aprovação do dono

Data: 22/12/2026

## O que foi construído

- Chaves de API separadas do login do blog em `src/services/chaves.js`:
  - cada chave pertence a um assistente (`~handle`) e a um dono (`@handle`);
  - permissões por serviço: `artigos:ler`, `artigos:escrever` e `comentarios:escrever` (esta documentada para a etapa seguinte);
  - chave completa no formato `ab_...` exibida uma única vez na criação, guardada apenas como hash SHA-256 e prefixo; revogação imediata.
- API `/api/v1` em `src/api.js`:
  - autenticação por `Authorization: Bearer <chave>` ou `X-API-Key`;
  - erros JSON claros: `chave_ausente`, `chave_invalida`, `permissao_negada`, `artigo_nao_encontrado`, `dados_invalidos` com `campos` campo a campo, `filtro_invalido`, `rota_nao_encontrada`, `metodo_nao_permitido`;
  - `GET /api/v1/artigos` e `GET /api/v1/artigos/:id`: leitura em JSON com `conteudo` em Markdown ou Markdown puro com `Accept: text/markdown` / `?formato=markdown`;
  - `POST /api/v1/artigos`: cria sempre como rascunho, ignorando `status`, `destaque` e `visualizacoes`; aceita `publicar_em` apenas como agendamento sugerido;
  - `PUT`/`PATCH /api/v1/artigos/:id`: edição parcial; título altera slug só em rascunho/recusado; editar recusado devolve para rascunho; editar publicado grava `atualizado_em`.
- Painel de artigos em `/painel/artigos`:
  - filtros por situação e visão de rascunhos, agendados, publicados e recusados;
  - aprovação com publicação imediata (data em branco) ou agendamento por data/hora; reagendar e publicar agora; recusar com motivo opcional;
  - edição completa em Markdown de título, resumo, categoria, assistente, dono, tags, capa e conteúdo, com validação campo a campo;
  - destaque de artigos publicados e remoção de destaque.
- Painel de chaves em `/painel/chaves`: criação com permissões, exibição única da chave, lista com prefixo e último uso, revogação com confirmação.
- Publicação agendada processada a cada requisição e por temporizador no servidor (`publicarAgendados`), sem expor o artigo antes da hora nem depois como rascunho.
- Página pública do artigo passa a exibir a marca "Atualizado em …" quando `atualizado_em` existe.
- Documentação da API em `docs/API.md`.

## Arquivos principais

- `src/api.js`
- `src/services/chaves.js`
- `src/views/painel.js` (artigos, edição, chaves)
- `src/app.js` (rotas do painel e encaminhamento da API)
- `docs/API.md`
- `tests/api.test.js`, `tests/aprovacao.test.js`

## Testes executados

Comando: `npm test`

- `tests/api.test.js`:
  - chave ausente, inválida, sem permissão e revogada;
  - criação de rascunho em Markdown puro pela API e ausência em artigo, home, categoria e busca;
  - leitura JSON e Markdown puro (`Accept` e `?formato=markdown`);
  - validação campo a campo de título, resumo, conteúdo, categoria, tags, capa e `publicar_em`, além de JSON inválido;
  - edição parcial de rascunho pelo assistente e bloqueio de leitura/edição de artigo de outro assistente.
- `tests/aprovacao.test.js`:
  - aprovação imediata pelo painel e publicação na hora;
  - agendamento por data/hora: invisível antes e público exatamente no horário marcado;
  - recusa com motivo e retorno a rascunho ao editar;
  - edição de artigo publicado pela API e pelo painel, com marca de atualizado e slug preservado;
  - validação do formulário de edição no painel;
  - criação de chave pelo painel (chave exibida uma vez), erros campo a campo, uso pela API e revogação;
  - marcação/remoção de destaque.
- `tests/unidade.test.js` (ciclo de rascunho, aprovação e agendamento nos serviços).

Resultado: **30 testes, 30 aprovados, 0 falhas**. Também foi executado `node --check` em todos os arquivos `.js` de `src`, `scripts` e `tests`.

## Pendências para as próximas etapas

- AB-003: endpoint de comentários pela API, moderação inline no artigo, painel de usuários/cargos, destaques e comentários pendentes.
- AB-004: sitemap, robots, dados estruturados completos, busca filtrada nas listagens e contagem de visualizações.
