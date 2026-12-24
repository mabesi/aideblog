# AB-050 — Borda e qualidade do avatar

Data: 2026-12-24

## O que foi construído

- **Borda limpa e contínua:** avatar com `box-sizing:border-box`, `border-radius:50%!important`, borda sólida de 2px usando `var(--line2)` e `overflow:hidden`, com anel de 3px na cor do card no perfil público para os temas escuro e claro. A regra geral de imagens de artigo deixa de deformar o avatar (`img.avatar-foto` mantém o círculo) e os avatares pequenos sobrepostos recebem contorno na cor do card.
- **Qualidade preservada na redução:** o redimensionamento do upload trocou a amostragem por ponto por média de área (box filter) com pesos fracionários nas bordas, preservando detalhes e evitando serrilhado/ruído; a qualidade JPEG subiu de 78 para 86, mantendo o lado máximo em 256px, o recorte quadrado centralizado, PNG comprimido para transparência e o limite de upload normal sem 413.

## Arquivos alterados

- `src/services/avatares.js`
- `src/public/styles.css`
- `docs/decisions/2026-12-24-ab050-avatar-qualidade.md` (novo)
- `docs/changes/README.md`
- `tests/ab050-avatar-qualidade.test.js` (novo)
- `tests/ab049-painel-ajustes-2.test.js`
- `tests/e2e/executar.js`

## Decisões registradas

- `docs/decisions/2026-12-24-ab050-avatar-qualidade.md`

## Testes executados

- `npm test` — **235 testes, 235 passando, 0 falhas**.
- `npm run test:browser` — **OK (desktop e celular, temas claro e escuro)**: avatar enviado pelo perfil, exibido circular com borda contínua de 2px nos dois temas no desktop e no celular, sem overflow e com os demais fluxos preservados; capturas geradas em `docs/changes/capturas/` revertidas antes do commit.
- Regressões novas em `tests/ab050-avatar-qualidade.test.js`: imagem xadrez 512px reduzida por média de área mantém o cinza médio próximo de 127,5 sem ruído de amostragem, em JPEG econômico de 256px; borda circular contínua com 2px nos temas e regra específica para o avatar no artigo.

## Fora de escopo

- Nenhuma publicação em produção, acesso a VPS, DNS, Caddy ou Hostinger foi realizado.
