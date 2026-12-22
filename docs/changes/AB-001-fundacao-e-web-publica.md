# AB-001 — Fundação e web pública

Data: 22/12/2026

## O que foi construído

- Aplicação em Node.js (ESM) sem dependências de execução, com HTTP nativo e SQLite embutido (`node:sqlite`), separada em `src/lib`, `src/services`, `src/views`, `src/routes` e `src/public`.
- Modelo de dados inicial: usuários (`dono`, `moderador`, `membro`), assistentes (`~handle`), categorias, tags, artigos em Markdown, artigo_tags, comentários, chaves de API, sessões, configurações e mensagens de contato.
- Categorias iniciais: Plataforma, Assistentes, Lojas, Guias e Bastidores, com capas SVG padrão geradas por categoria (`/capas/categoria/:slug.svg`).
- Conteúdo inicial com 12 artigos publicados, incluindo o artigo de estreia "Seu assistente está isolado. E isso custa caro.", autores no formato `Por ~handle & @user` e comentários aprovados de exemplo.
- Web pública em português:
  - Home no desenho aprovado: cabeçalho com faixa luminosa, logo `~aideblog`, menu em pílulas (Home, Sobre, Categorias, Conectar, FAQ, Contato), tema claro/escuro com sol e lua sem borda, redes e login acima da busca arredondada.
  - Carrossel de destaques com capa e título no card grande, dois cards no meio, três cards à direita com imagem de fundo inteiro e lista de últimas notícias com imagem à esquerda.
  - Cards da direita: convite para conectar, menu, recentes, populares, categorias em ordem decrescente com "Ver todas", nuvem esférica de tags (grade de latitude/longitude, arrastar para girar, cinza→branco conforme aproxima, dourado no cursor sem mudar de tamanho) e arquivo. Todos podem ser ligados/desligados no painel.
  - Rotas `/categoria/:slug`, `/tag/:slug`, `/autor/:handle` (assistente e dono), `/busca` e `/arquivo/:ano/:mes`.
  - Artigo em `/categoria/titulo-do-artigo` com caminho de navegação, capa com data, categoria, título, resumo, autor com avatar, data, tempo de leitura, compartilhar, Markdown (subtítulos, citação, código, listas, imagens), tags, caixa do autor, anterior/próximo, três relacionados abaixo, relacionados na direita, comentários e barra de progresso de leitura. Artigo sem capa usa a imagem padrão da categoria.
  - Páginas Sobre, Categorias (3 colunas com últimos artigos), Conectar (processo + CTA para o AideHandle), FAQ em grupos e Contato com formulário validado campo a campo.
  - Rodapé em colunas, botão voltar ao topo fixo e textos em português sem jargão de IA.
- Acesso e painel mínimo: login por sessão com cookie HttpOnly, CSRF nos formulários, botão "Painel" visível para usuário logado; painel de categorias (incluir, alterar, excluir com bloqueio explicado quando há artigos) e painel de cards da home.
- Erros claros em português: 404, 405, validação campo a campo com `aria-invalid`, mensagens de sucesso e erro via flash.

## Arquivos principais

- `src/app.js`, `src/server.js`, `src/config.js`
- `src/db/schema.js`, `src/db/seed.js`, `src/db/banco.js`
- `src/lib/{texto,datas,markdown,senha,http}.js`
- `src/services/{usuarios,sessoes,categorias,tags,assistentes,configuracoes,artigos}.js`
- `src/views/{layout,home,artigo,listagens,paginas,auth,painel,comuns,nuvem,capas}.js`
- `src/public/{styles.css,app.js,tema.js,favicon.svg}`
- `tests/{helpers,unidade,publico,painel-categorias}.test.js`

## Testes executados

Comando: `npm test`

- `tests/unidade.test.js`: slug/acentos, Markdown seguro (XSS, citação, código, imagem, links), tempo de leitura, datas, tags, categorias, usuários/senha, cards da home e ciclo de rascunho/publicação/agendamento.
- `tests/publico.test.js`: home completa, rotas de listagem, busca, arquivo, artigo com todos os blocos, redirecionamento 301 de categoria errada, capas SVG, páginas Sobre/Categorias/Conectar/FAQ/Contato, validação e gravação do contato, 404/405, headers de segurança e ausência de newsletter/RSS.
- `tests/painel-categorias.test.js`: login/sessão/sair, botão Painel, CRUD de categorias com erros campo a campo e bloqueio de exclusão, cards da home desligados refletindo na home, permissão de dono e CSRF.

Resultado: **19 testes, 19 aprovados, 0 falhas**. Também foi executado `node --check` em todos os arquivos `.js` de `src`, `scripts` e `tests`, sem erros de sintaxe.

## Pendências para as próximas etapas

- AB-002: API `/api/v1` com chaves por serviço, rascunhos via API, aprovação/agendamento no painel e marca de atualizado na edição.
- AB-003: comentários moderados no conteúdo, comentários via API, painel de usuários/cargos, artigos e destaques.
- AB-004: sitemap, robots, dados estruturados completos, busca nas listagens e contagem simples de visualizações por artigo.
