# AB-009 — Logo em tamanho de cabeçalho

Data: 22/12/2026

## O que foi construído

- Logo horizontal do cabeçalho reduzido de 234px para **170px de largura no desktop** (≈46px de altura) e de 180px para **140px no celular** (≈38px de altura), mantendo a proporção original 1700×460 com `height:auto` e `object-fit:contain`.
- Rodapé reduzido proporcionalmente: de 190px para **140px no desktop** e **120px no celular**, com cantos e sombra um pouco mais discretos.
- Moldura e acabamento nos temas claro e escuro mantidos (borda/sombra adaptadas), sem alterar o arquivo oficial nem a proporção em nenhum breakpoint.
- Capturas atualizadas em `docs/changes/capturas/` (`home-desktop`, `home-desktop-claro`, `home-mobile`, `home-mobile-claro`, `artigo-desktop`, `painel-moderacao`).

## Arquivos alterados

- `src/public/styles.css`
- `tests/logo-cabecalho.test.js`
- `tests/e2e/executar.js`

## Testes executados

Comando: `npm test`

- `tests/logo-cabecalho.test.js` atualizado para exigir `.logo-marca` com 170px, `.flogo-marca` com 140px no desktop e, no breakpoint de 640px, 140px no cabeçalho e 120px no rodapé, mantendo `height:auto`, `object-fit:contain` e os estilos de tema claro.
- Demais suítes anteriores inalteradas.

Resultado: **55 testes, 55 aprovados, 0 falhas**.

Comando: `npm run test:browser`

- E2E confere nos temas escuro e claro, em desktop (1366px) e celular (390px):
  - logo do cabeçalho carregado (1700×460) com largura entre 165–175px no desktop e 135–145px no celular;
  - logo do rodapé com largura entre 135–145px no desktop e 115–125px no celular;
  - proporção renderizada igual à intrínseca (sem distorção) e sem rolagem horizontal;
  - todos os fluxos anteriores do site continuam passando sem erros de console/página.
- Capturas conferidas visualmente: o logo deixa de dominar o cabeçalho e fica proporcional ao rodapé.

Resultado: **E2E navegador OK**. `node --check` executado em todos os arquivos `.js` de `src`, `scripts` e `tests`.
