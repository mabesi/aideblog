# AB-005 — Ajustes da home após publicação

Data: 22/12/2026

## O que foi construído

1. **Cards dos artigos em destaque sempre do mesmo tamanho**
   - A primeira linha da home agora tem altura fixa: `--altura-destaques: 588px` no desktop, com o card grande, os dois cards do meio e os três cards da direita ocupando exatamente a mesma coluna.
   - O card grande é um flex de altura fixa com capa fixa (300px) e corpo que se ajusta ao espaço restante; título e resumo usam `line-clamp` de 2 linhas, com o autor preso na base.
   - Os dois cards do meio dividem a coluna em partes iguais; os três cards da direita também. Títulos usam `line-clamp` de 2 linhas e o corpo tem `overflow: hidden`.
   - No celular as alturas continuam fixas por tipo de card: card grande 532px, cards do meio 242px e cards da direita 172px (tablet: 552px / 252px / 178px), independentes do título ou resumo.

2. **"Últimas notícias" virou "Publicações Recentes" com moldura**
   - Texto atualizado na home.
   - Título com moldura elegante: borda, cantos arredondados, fundo em gradiente discreto, barra vertical dourada/laranja e ornamento de canto dourado.

3. **Página dividida em três partes com fundos próprios**
   - **Parte 1 — cabeçalho, menu e destaques:** faixa `.faixa-destaques` com imagem de fundo própria em SVG, uma para o tema escuro (`fundo-destaques-escuro.svg`) e outra para o tema claro (`fundo-destaques-claro.svg`), com gradientes, grade, anéis e brilhos no estilo das capas.
   - **Parte 2 — publicações e menu lateral:** faixa `.faixa-conteudo` com fundo liso `--bg-conteudo` (`#11161f` no escuro e `#f8f5ef` no claro), mais claro que o rodapé em ambos os temas.
   - **Parte 3 — rodapé e créditos:** mantido como estava (`--foot`: `#080a0f` no escuro e `#ece7db` no claro).
   - A home passou a usar a estrutura em faixas somente nela; as demais páginas mantêm o layout anterior.

## Arquivos principais

- `src/views/home.js` — título novo e retorno separado das partes 1 e 2.
- `src/views/layout.js` — suporte ao layout em faixas da home.
- `src/app.js` — passa as partes para o layout.
- `src/public/styles.css` — faixas, fundos, moldura do título, alturas fixas e responsividade dos cards.
- `src/public/fundo-destaques-escuro.svg` e `src/public/fundo-destaques-claro.svg`.
- `tests/ajustes-home.test.js` e `tests/e2e/executar.js`.
- `tests/publico.test.js` — atualizado para o novo título.

## Testes executados

Comando: `npm test`

- `tests/ajustes-home.test.js` (3 testes):
  - presença de "Publicações Recentes" com a classe da moldura e ausência de "Últimas notícias";
  - estrutura em três faixas: cabeçalho/menu/destaques na faixa 1, publicações/menu lateral na faixa 2, rodapé depois; outras páginas sem as faixas;
  - CSS com fundos das duas faixas, imagens de fundo por tema, moldura do título, alturas fixas e `line-clamp`, além dos dois SVGs respondendo em `/estaticos/`.
- Suítes anteriores (unidade, web pública, painel, API, aprovação, comentários, painel interno, SEO/busca) continuam passando.

Resultado: **47 testes, 47 aprovados, 0 falhas**.

Comando: `npm run test:browser`

Fluxo conferido em navegador real (desktop 1366px e celular 390px, temas escuro e claro):
- fundos das três faixas e relação de claridade entre a faixa de conteúdo e o rodapé nos dois temas;
- imagem de fundo correta da faixa de destaques em cada tema;
- card grande, cards do meio e cards da direita com alturas iguais entre si e iguais às colunas;
- título e resumo muito longos não alteram a altura do card grande (limite de 2 linhas);
- título "Publicações Recentes" com moldura presente;
- ausência de rolagem horizontal em desktop e celular nos dois temas;
- demais fluxos da home e do site (tema, carrossel, nuvem de tags, busca, artigo, login, painel, moderação, contato) sem erros de console ou de página.

Resultado: **E2E navegador OK**.

Capturas atualizadas/novas em `docs/changes/capturas/`:

- `home-desktop.jpg` (escuro)
- `home-desktop-claro.jpg` (claro)
- `home-mobile.jpg` (escuro)
- `home-mobile-claro.jpg` (claro)
