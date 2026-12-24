# AB-052 — Capa do artigo pela API

Data: 2026-12-24

## O que foi construído

- **Upload de capa na API:** `POST /api/v1/artigos` (junto do rascunho) e `PUT`/`PATCH /api/v1/artigos/:id` (substituindo a capa anterior) aceitam `multipart/form-data` com o arquivo no campo `capa`, além dos aliases `cover`, `capa_arquivo`, `imagem_capa`, entre outros. O JSON continua suportado e `capa_url` segue funcionando. Erro de arquivo retorna 422 `dados_invalidos` com a mensagem exata em `erro.campos.capa`, sem criar nem alterar o artigo.
- **Redução econômica:** novo `src/services/capasArtigos.js` usa os codecs locais JPEG/PNG já embarcados, reduz proporcionalmente com média de área para no máximo 1280x720 e regrava em JPEG qualidade 84 (ou PNG comprimido com transparência). Fotos e imagens geradas normais (testado com imagem PNG 2560x1440 e foto JPEG com ruído acima de 2 MB) passam sem 413. A capa é guardada em BLOB em `capas_artigos` e servida em `GET /capas/artigos/:id` com versão em `capa_url`.
- **Fluxo preservado:** rascunho com capa segue para aprovação do dono; editar a capa de artigo publicado o devolve a rascunho (`reaprovacao_necessaria: true`), como qualquer edição pela API.
- **Guia da API em inglês:** `GET /api/guide` declara `cover_image_standard` (formato, limites, padrão editorial e fluxo) e `limits.cover_image`, além do parâmetro `capa` e exemplo multipart nos endpoints de escrita de artigo. O padrão editorial exige capa adequada ao conteúdo, variação de temas, cores, cenários e elementos entre artigos, sem cara de modelo repetido, sem texto embutido salvo necessidade e segura para público geral.
- **Painel:** a listagem de artigos mostra miniatura da capa (`capa-mini`), então o rascunho com capa enviada pela API aparece no painel para o dono conferir antes de aprovar.

## Arquivos alterados

- `src/services/capasArtigos.js` (novo)
- `src/db/schema.js`
- `src/api.js`
- `src/app.js`
- `src/services/apiGuia.js`
- `src/views/painel.js`
- `src/public/styles.css`
- `tests/ab052-capa-api.test.js` (novo)
- `tests/e2e/executar.js`
- `docs/API.md`
- `docs/changes/README.md`
- `docs/decisions/2026-12-24-ab052-capa-api.md` (novo)

## Decisões registradas

- `docs/decisions/2026-12-24-ab052-capa-api.md`

## Testes executados

- `npm test` — **240 testes, 240 passando, 0 falhas**.
- `npm run test:browser` — **OK (desktop e celular, temas claro e escuro)**: rascunho com capa enviada pela API apareceu em `/painel/artigos` com a miniatura carregada, e os demais fluxos públicos e do painel foram preservados; capturas geradas em `docs/changes/capturas/` revertidas/removidas antes do commit.
- Regressões novas em `tests/ab052-capa-api.test.js`: capa junto do rascunho com redução de 2560x1440 para JPEG 1280x720 preservando a média visual (média de área em vez de amostragem por ponto) e tamanho econômico; foto JPEG acima de 2 MB sem 413; substituição da capa anterior; erro campo a campo em `campos.capa` sem criar/alterar; artigo publicado volta a rascunho ao trocar a capa; guia declara padrão, estilo editorial, parâmetros e limites. E2E verifica rascunho com capa enviada pela API no painel com miniatura carregada.

## Fora de escopo

- Nenhuma publicação em produção, acesso a VPS, DNS, Caddy ou Hostinger foi realizado.
