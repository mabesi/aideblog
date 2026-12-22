# AB-007 — Logo horizontal no cabeçalho e rodapé

Data: 22/12/2026

## O que foi construído

- Logo horizontal aprovado (`docs/assets/logo-horizontal.webp`, 1700×460) copiado para `src/public/logo-horizontal.webp` e servido pela aplicação em caminho público estável: `/estaticos/logo-horizontal.webp`.
- Cabeçalho: o texto `~aideblog` foi substituído por uma imagem do logo horizontal dentro do link para a home, com `aria-label="AideBlog, página inicial"` e dimensões intrínsecas `width="1700" height="460"`. Largura de 234px no desktop e 180px no celular, com `height:auto` e `object-fit:contain` para não distorcer.
- Rodapé: o bloco de texto do logo virou imagem do mesmo logo horizontal (`alt="AideBlog"`), com largura de 190px no desktop, `height:auto`, cantos arredondados e moldura discreta; o restante do rodapé e os créditos permanecem iguais.
- Acabamento nos dois temas: o logo tem fundo azul-marinho próprio; no escuro fica integrado ao cabeçalho/rodapé e no claro aparece como selo emoldurado, com borda e sombra adaptadas via `html[data-tema="claro"]`.
- Servidor de arquivos estáticos corrigido para enviar binários crus (`enviarArquivo`) e reconhecer `.webp` com `Content-Type: image/webp`; antes o envio passava por string UTF-8, o que corrompia a imagem WebP.
- Capturas atualizadas em `docs/changes/capturas/` (`home-desktop`, `home-desktop-claro`, `home-mobile`, `home-mobile-claro`, `artigo-desktop`, `painel-moderacao`).

## Arquivos principais

- `src/public/logo-horizontal.webp` (cópia de `docs/assets/logo-horizontal.webp`)
- `src/views/layout.js` — logo no cabeçalho e no rodapé
- `src/public/styles.css` — `.logo-marca`, `.flogo-marca`, `.logo-rodape` e ajuste mobile/tema claro
- `src/app.js` e `src/lib/http.js` — MIME `.webp` e envio binário de estáticos
- `tests/logo-cabecalho.test.js`, `tests/publico.test.js`, `tests/e2e/executar.js`

## Testes executados

Comando: `npm test`

- `tests/logo-cabecalho.test.js` (3 testes):
  - logo horizontal presente no cabeçalho e no rodapé de home, sobre, listagem e login, sem o logo em texto antigo;
  - `/estaticos/logo-horizontal.webp` responde 200, `image/webp`, cache público, `nosniff`, bytes WebP válidos (RIFF/WEBP com tamanho coerente);
  - CSS com largura desktop/celular, `height:auto`/`object-fit:contain`, moldura no wrapper do rodapé e acabamento para tema claro.
- `tests/publico.test.js` atualizado para conferir o logo em imagem no cabeçalho e no rodapé.
- Demais suítes (52 testes anteriores) continuam passando.

Resultado: **55 testes, 55 aprovados, 0 falhas**.

Comando: `npm run test:browser`

- E2E confere, em desktop (1366px) e celular (390px), nos temas escuro e claro:
  - logo do cabeçalho e do rodapé carregado (`naturalWidth = 1700`, `naturalHeight = 460`);
  - proporção renderizada igual à proporção intrínseca (sem distorção);
  - largura adequada: cabeçalho 234px no desktop e 180px no celular; rodapé 190px no desktop;
  - nenhuma rolagem horizontal causada pelo logo e todos os fluxos anteriores sem erros de console/página.
- Capturas conferidas visualmente nos temas escuro e claro.

Resultado: **E2E navegador OK**. `node --check` executado em todos os arquivos `.js` de `src`, `scripts` e `tests`.
