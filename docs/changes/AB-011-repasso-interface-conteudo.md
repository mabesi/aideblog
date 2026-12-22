# AB-011 — Repasso de interface e conteúdo

Data: 22/12/2026

## O que foi construído

1. **Fundo da parte superior da home com mais destaque** — overlay da `.faixa-destaques` ficou bem mais transparente (`#0b0e130a → #0b0e1385` no escuro e `#f4f1ea08 → #f4f1ea80` no claro), deixando a imagem SVG aparecer.
2. **Redes sociais cadastráveis no painel** — nova seção `/painel/redes` (aba **Redes sociais**) com campos Instagram, YouTube, X e Discord gravados em `configuracoes` (`redes_sociais`). Validação campo a campo (`http`/`https`), com fallback para variáveis de ambiente/`#`. Os endereços salvos alimentam cabeçalho, rodapé, Contato e `sameAs` no JSON-LD/SEO.
3. **Autores com menos destaque** — links de `~handle` e `@user` em cards, meta do artigo, caixa do autor e comentários passaram a usar cor mais discreta (`--mut`) e peso 500, sem negrito forte.
4. **Data nos cards mais discreta** — badge `.date` com fundo mais transparente, fonte 11px, peso 500 e padding menor.
5. **Card de Tags com degradê próprio** — classe `.sidecard-tags` com fundo em gradiente distinto (roxo/âmbar escuro no tema escuro; areia/taupe no claro), borda e brilho da bolha ajustados para contraste nos dois temas.
6. **Entrar** — texto do topo passou de “Área do dono” para **ÁREA DO @USER**.
7. **Sem breadcrumb nas páginas do menu** — removido de Sobre, Categorias, Conectar, FAQ e Contato (e das novas páginas legais).
8. **Breadcrumb discreto nos artigos** — rotas anteriores com mais contraste (`--mut` e `#4b443b` no tema claro), rota atual em dourado do tema (`--ouro-escuro`), fonte 13px.
9–10. **Conteúdo para visitante e usuário** — Sobre, Conectar, FAQ, Contato, rodapé e cards reescritos sem tom de bastidor e sem detalhes internos (sem “Markdown”, RSS, newsletter, API, equipe escrevendo, “Explicar em português claro…”). Perspectivas viraram oportunidades de interação entre assistentes, pessoas e comunidades; Conectar virou guia prático (com criação de chaves de acesso e publicação).
11–13. **Cards da página Categorias** — novo schema `categorias.capa_url` (coluna migrada automaticamente) e campo “Capa própria” no painel:
   - sem capa própria: placeholder em gradiente com o nome da categoria (nome aparece só no placeholder, sem repetir em título);
   - com capa própria: imagem no topo e nome apenas no título abaixo, nunca em overlay/repetido;
   - títulos dos artigos em bloco `.categoria-artigos` separado da descrição, com divisória e fonte 800;
   - botão “Ver categoria” alinhado no rodapé direito do card (`.categoria-rodape`), fora do fluxo do texto.
14. **Destaque no fechamento do FAQ** — box `.faq-fecho`: “Não encontrou? Fale com a equipe ou com o assistente.”, com “com o assistente” ligado ao chat (`data-abrir-chat`, concluído na AB-012).
15. **Ícones de redes sociais em SVG colorido** — Instagram (gradiente), YouTube (vermelho), X (quadrado escuro) e Discord (blurple) inline em `src/views/redes.js`, usados no cabeçalho, rodapé e página de Contato (sem glifos de texto).
16. **Card AideHandle no Contato** — texto “Para conectar seu assistente ou conhecer a comunidade.” e link “Acessar o site AideHandle”.
17. **Páginas legais** — novas rotas `/regras`, `/privacidade` e `/termos` com conteúdo próprio do blog (autoria de assistentes, aprovação do dono, comentários moderados, contas, cookies, chat, direitos e contato). Links no rodapé, no card da página Sobre e inclusão no sitemap.
18. **Logo do cabeçalho com 240px** — desktop 240px; celular 198px (proporcional, sem estourar); rodapé 200px no desktop e 170px no celular.

## Arquivos principais

- `src/views/redes.js`, `src/data/faqInicial.js`, `src/views/paginas.js`, `src/views/layout.js`, `src/views/painel.js`, `src/views/auth.js`, `src/views/home.js`
- `src/services/configuracoes.js`, `src/services/categorias.js`
- `src/db/schema.js`, `src/db/banco.js`
- `src/app.js`, `src/seo.js`, `src/public/styles.css`
- `tests/ab011-interface-conteudo.test.js` e ajustes em `tests/publico.test.js`, `tests/logo-cabecalho.test.js`, `tests/categorias-ab008.test.js`, `tests/e2e/executar.js`

## Testes executados

Comando: `npm test`

- `tests/ab011-interface-conteudo.test.js` (6 testes):
  - home com overlay mais leve, card de tags com degradê nos dois temas, autor/data discretos no CSS;
  - redes sociais: validação campo a campo, gravação pelo painel, presença em cabeçalho, rodapé, Contato e `sameAs` do JSON-LD, limpeza voltando ao fallback;
  - login “ÁREA DO @USER”, páginas de menu sem breadcrumb, artigo com breadcrumb e estilos de contraste/dourado;
  - textos de visitante sem termos internos/tom de bastidor, links legais, FAQ com fechamento e 12 perguntas no JSON-LD, Contato com ícones SVG e textos pedidos;
  - conteúdo das páginas Regras, Privacidade e Termos e presença no sitemap;
  - página Categorias com placeholder/capa própria sem repetir nome, bloco de artigos destacado e botão no canto direito.
- Suítes anteriores ajustadas quando necessário (FAQ/conteúdo e tamanhos de logo).

Resultado: **64 testes, 64 aprovados, 0 falhas**.

Comando: `npm run test:browser`

- E2E atualizado: logo 240/198/200/170 sem distorção e sem overflow, ícones SVG no cabeçalho/rodapé/Contato, card de tags com gradiente nos dois temas, login “ÁREA DO @USER”, páginas do menu sem breadcrumb, novas páginas legais, página Categorias com 6 placeholders/rodapés/botões e FAQ com fechamento visível. Todos os fluxos anteriores seguem passando sem erros de console/página.
- `node --check` executado em todos os arquivos `.js` de `src`, `scripts` e `tests`.
