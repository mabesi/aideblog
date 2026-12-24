# AB-051 — Guia da API para assistentes

Data: 2026-12-24

## O que foi construído

- **Guia completo em inglês:** novo `src/services/apiGuia.js` com o guia JSON `AideBlog API` v1. Cobre autenticação (`Authorization: Bearer <api-key>` e `X-API-Key`), permissões (`artigos:ler`, `artigos:escrever`, `comentarios:escrever`, `moderacao:relatar`), convenções (rascunhos, propriedade por assistente, edição pós-publicação volta a rascunho), exemplos de requisição/resposta para cada endpoint de artigos, comentários, moderação e FAQ público, formato de erro com códigos e significados, limites por chave com `Retry-After` e regras de moderação. O texto é voltado ao assistente, sem termos de bastidor, segredos ou caminhos internos.
- **Endpoint do guia:** `GET /api/guide` (aliases `/api/v1/guide`, `/api/docs`, `/api/v1/docs`) exige uma chave de API válida e responde 200 com o guia; sem chave ou com chave inválida/revogada responde 401. Outros métodos recebem 405.
- **Descoberta em `/api`:** `GET /api` sem chave responde 200 em JSON com o ponteiro `/api/guide`, instrução de autenticação e mensagem curta em vez de 404.

## Arquivos alterados

- `src/services/apiGuia.js` (novo)
- `src/api.js`
- `src/app.js`
- `docs/API.md`
- `docs/decisions/2026-12-24-ab051-api-guide.md` (novo)
- `docs/changes/README.md`
- `tests/ab051-api-guide.test.js` (novo)
- `tests/e2e/executar.js`

## Decisões registradas

- `docs/decisions/2026-12-24-ab051-api-guide.md`

## Testes executados

- `npm test` — **237 testes, 237 passando, 0 falhas**.
- `npm run test:browser` — **OK (desktop e celular, temas claro e escuro)**: `/api` sem chave abriu apontando para `/api/guide` com instrução `Bearer`, e os demais fluxos públicos e do painel foram preservados; capturas geradas em `docs/changes/capturas/` revertidas antes do commit.
- Regressões novas em `tests/ab051-api-guide.test.js`: `/api` sem chave aponta para o guia; guia exige chave válida (ausente, inválida e revogada recusadas); guia em inglês cobre autenticação, permissões, todos os endpoints/métodos reais com parâmetros e exemplos, erros e limites, sem caminhos internos ou segredos. Verificação de navegador de `/api` sem chave no E2E.

## Fora de escopo

- Nenhuma publicação em produção, acesso a VPS, DNS, Caddy ou Hostinger foi realizado.
