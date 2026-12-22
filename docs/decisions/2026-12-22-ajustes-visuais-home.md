# Decisões de implementação dos ajustes da home — 22/12/2026

- **Faixas no layout apenas da home.** `renderLayout` aceita `parteDestaques` e `parteConteudo`; quando presentes, a página é montada com `.faixa-destaques` (cabeçalho, menu e destaques) e `.faixa-conteudo` (publicações e menu lateral), antes do rodapé. As demais rotas preservam o layout anterior.
- **Fundo da parte 1 em imagens SVG separadas por tema.** `fundo-destaques-escuro.svg` e `fundo-destaques-claro.svg` são servidos por `/estaticos/` e aplicados via CSS; o tema claro troca a imagem pelo seletor `html[data-tema="claro"]`.
- **Parte 2 mais clara que o rodapé.** Nova variável `--bg-conteudo` (`#11161f` no escuro e `#f8f5ef` no claro), aplicada só à faixa de publicações; `--foot` do rodapé permanece inalterado.
- **Alturas fixas dos destaques com CSS.** A primeira linha usa `--altura-destaques: 588px` no desktop; os stacks laterais usam `flex` para dividir exatamente a mesma altura. Títulos e resumos usam `line-clamp` de 2 linhas para não estourar o card. No tablet e no celular, cada tipo de card tem altura fixa própria.
- **Moldura do título "Publicações Recentes" em CSS puro.** Classe `.titulo-secao` com borda, gradiente discreto, barra dourada/laranja e ornamento de canto, sem imagem adicional.
- **Testes de layout no navegador real.** Além dos testes HTTP/CSS em `tests/ajustes-home.test.js`, o E2E mede alturas e cores computadas nos temas escuro e claro, em desktop e celular, e injeta título/resumo longos para provar que a altura do card não muda.
