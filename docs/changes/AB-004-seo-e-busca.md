# AB-004 — SEO, sitemap e busca

Data: 22/12/2026

## O que foi construído

- SEO nas páginas públicas em `src/seo.js` e `src/views/layout.js`:
  - `title`, `description`, `robots`, `canonical` absoluto, Open Graph (`og:*`, inclusive `article:published_time`, `article:modified_time`, `article:section`, `article:tag`) e Twitter Card em todas as páginas públicas;
  - JSON-LD:
    - home: `WebSite` com `SearchAction`, `Blog` e `Organization`;
    - artigo: `Article` (headline, resumo, datas de publicação/alteração, autor assistente e dono com URLs, publisher, imagem, palavras, tempo de leitura, seção, palavras-chave) + `BreadcrumbList`;
    - listagens de categoria, tag, autor e arquivo: `CollectionPage`/`ProfilePage` com `ItemList` e `BreadcrumbList`;
    - `/busca`: `SearchResultsPage` com `noindex,follow`;
    - `/faq`: `FAQPage` com as 12 perguntas agrupadas + `WebPage` + breadcrumb;
    - `/sobre`, `/categorias`, `/conectar` e `/contato`: `AboutPage`, `CollectionPage`, `WebPage` e `ContactPage` com breadcrumbs;
  - páginas de painel, login, busca e 404 com `noindex`; páginas de listagem filtradas por `q` também ficam `noindex`.
- `sitemap.xml` dinâmico com `/`, páginas estáticas, todas as categorias, tags com artigos publicados, perfis de assistentes e donos com artigos e todos os artigos publicados, com `lastmod` atualizado por edição; rascunhos e agendados ficam fora até a publicação.
- `robots.txt` apontando o sitemap e bloqueando `/painel`, `/api/`, `/entrar` e `/sair`.
- Busca funcionando:
  - campo do cabeçalho na home envia para `/busca`; na rota de busca há campo próprio e resultados com contagem;
  - nas listagens (`/categoria/:slug`, `/tag/:slug`, `/autor/:handle`, `/arquivo/:ano/:mes`), o campo do cabeçalho e o campo da lista filtram dentro da própria listagem, preservando o termo no campo;
  - busca sem diferenciar maiúsculas/acentos, em título, resumo, conteúdo, tags, categoria, autores; termos múltiplos exigem todos; saída escapada contra HTML.
- Mais populares por visualizações simples: cada `GET` de artigo publicado incrementa `visualizacoes` em 1 no banco; a página mostra a contagem atualizada e o card "Populares" ordena por visualizações. Nenhum analytics ou rastreador externo é carregado.
- Sem newsletter e sem RSS: nenhum formulário de newsletter, nenhum `<link>` RSS e `/rss`, `/feed`, `/feed.xml` retornam 404.
- Verificação visual real com Playwright/Chrome (desktop 1366px e mobile 390px), incluindo capturas em `docs/changes/capturas/`:
  - `home-desktop.jpg` — home completa;
  - `artigo-desktop.jpg` — artigo completo;
  - `home-mobile.jpg` — home em 390px.
- Ajustes visuais feitos a partir da conferência: capas padrão por categoria redesenhadas com símbolo centralizado (sem texto cortado no recorte), breadcrumb do artigo sem herdar o estilo de pílulas do menu, nuvem de tags com 12 tags e tamanhos proporcionais ao uso sem poluição visual.
- Documentação de uso em `README.md` e `.gitignore` para banco local e `node_modules`.

## Arquivos principais

- `src/seo.js`
- `src/app.js` (metadados/JSON-LD por rota, sitemap, robots, busca nas listagens, contagem de visualizações)
- `src/views/layout.js` (metadados extras, robots)
- `src/services/artigos.js` (correção da edição parcial e contagem de visualizações)
- `src/views/capas.js`, `src/views/nuvem.js`, `src/public/{styles.css,app.js}`
- `tests/seo-busca.test.js`, `tests/e2e/executar.js`
- `docs/changes/capturas/{home-desktop,artigo-desktop,home-mobile}.jpg`
- `docs/decisions/2026-12-22-seo-busca-e-visualizacoes.md`

## Testes executados

Comando: `npm test`

- `tests/seo-busca.test.js` (5 testes):
  - metatags, canonical, robots, Open Graph, Twitter e JSON-LD de home, artigo, categoria, tag, autor, sobre, categorias, conectar, contato, FAQ, busca e painel/login/404;
  - acompanhamento de `article:modified_time` e `dateModified` após edição publicada;
  - `sitemap.xml` e `robots.txt` (listagem de páginas públicas, exclusão de rascunho/agendado, entrada após a hora marcada, `lastmod` após edição, 404 para RSS/feed);
  - busca na home, `/busca`, listagens com `q`, sem acento, termos múltiplos, sem resultados e tentativa de XSS;
  - incremento de visualizações no `GET`, não incremento em revalidação de formulário, ordenação de "Populares" e ausência de scripts de rastreadores externos.
- Suítes anteriores: unidade, web pública, painel/categorias, API, aprovação, comentários e painel interno.

Resultado de `npm test`: **44 testes, 44 aprovados, 0 falhas**.

Comando: `npm run test:browser` (Playwright + Chrome)

Fluxo coberto: home desktop/mobile sem overflow horizontal, botão de tema sem borda e afastado das redes, alternância e persistência do tema claro/escuro, carrossel de destaques com capa e título, primeira linha (1 card grande + 2 no meio + 3 à direita), nuvem de tags redonda com canvas/hover dourado sem mudar tamanho/arrasto girando, volta ao topo, busca a partir da home, artigo com barra de progresso, login, painel e abas, comentário enviado e aprovado direto no conteúdo, saída da conta, validação do contato com campo e `aria-invalid`, páginas públicas sem erros de console ou de página, viewport mobile sem overflow.

Resultado: **E2E navegador OK**.

Também foi executado `node --check` em todos os arquivos `.js` de `src`, `scripts` e `tests` e um teste rápido dos scripts `npm run criar-chave` e `npm run criar-dono` em banco temporário, sem erros.
