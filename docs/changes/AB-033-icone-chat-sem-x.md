# AB-033 — Ícone do chat sem X sobre o robô e CSS versionado

Data: 23/12/2026

## O que mudou

- **Selo X removido do botão (`src/views/layout.js`, `src/public/styles.css`):**
  - O grupo SVG `chat-robo-fechar` (círculo escuro + caminho de “×” sobre a cabeça) foi removido do botão do chat. O robô agora tem apenas cabeça arredondada, antena, orelhas, dois olhos e sorriso nos estados fechado e aberto.
  - As regras CSS de `.chat-robo-fechar` (ocultar no fechado / mostrar no aberto) saíram; não há mais desenho de X dependente de CSS para dar errado com CSS antigo em cache.
  - O estado aberto continua distinto pela cor: fundo passa para `linear-gradient(135deg,#ffc857 0%,#fb8500 52%,#dc560d 100%)` e borda `#3b1c00`, sem desenho sobre a cabeça; o gradiente dourado/laranja fechado e o contraste dos dois temas permanecem.
  - Fechar o chat continua possível clicando novamente no botão do robô ou pelo botão “×” do topo do painel; `aria-label`, `title`, `aria-expanded` e `data-chat-estado` continuam corretos (`Falar com a assistente de IA`/`fechado`/`false` e `Fechar chat com a assistente de IA`/`aberto`/`true`).
  - Nenhuma outra mudança visual ou de comportamento do chat foi feita; base, modelos, respostas, rotação e revelação em partes seguem intactos.

- **CSS e JS versionados por conteúdo (`src/lib/estaticos.js`, `src/views/layout.js`):**
  - Novo helper `versaoAssetEstatico(nome)` calcula SHA-256 do arquivo em `src/public/` e devolve os 12 primeiros caracteres hexadecimais, com cache invalidado por `mtimeMs`+tamanho do arquivo.
  - `urlAssetEstatico(nome)` monta `/estaticos/<nome>?v=<hash>`; o layout passou a referenciar:
    - `/estaticos/styles.css?v=<hash>`
    - `/estaticos/tema.js?v=<hash>`
    - `/estaticos/app.js?v=<hash>`
  - Quando CSS ou JS muda em uma publicação, o hash muda automaticamente e a URL deixa de colidir com o arquivo antigo em cache do navegador; HTML e CSS/JS ficam sempre na mesma versão. O servidor estático existente ignora a query string e serve o arquivo daquele caminho sem alterar `Cache-Control`.
  - Nenhum mecanismo de publicação em produção foi acionado; na próxima publicação do responsável, o HTML já aponta para a URL nova do CSS.

## Testes executados

- `node --check` em todos os arquivos `.js` de `src`, `scripts` e `tests`.
- `npm test` — **162 testes, 162 aprovados, 0 falhas**:
  - Novo `tests/ab033-icone-chat-sem-x.test.js` (2 testes): ausência total do selo X/caminho de X no SVG do botão em `/`, `/faq`, `/sobre` e `/contato`, robô íntegro (cabeça, antena, olhos, sorriso) e ausência de `.chat-robo-fechar` no CSS; verificação de que HTML referencia `styles.css`, `tema.js` e `app.js` com `?v=<sha256 de 12 hex>` igual ao hash do conteúdo real, que as URLs versionadas respondem 200 com o mesmo conteúdo dos arquivos e que versões/futuras mudanças de conteúdo geram hash diferente.
  - Testes da AB-032 atualizados para exigir ausência do selo X e estado aberto distinto apenas por cor; `tests/seo-busca.test.js` passou a conferir os scripts locais versionados (`?v=hash`); os 160 testes anteriores seguem verdes.
- `npm run test:browser` — **OK** em desktop e celular, temas escuro e claro:
  - botão fechado e aberto sem nenhum selo/caminho de X sobre o robô (verificado no DOM/SVG e em captura visual do chat aberto), robô legível em ~32 px, contraste preservado;
  - fechamento pelo botão do robô e pelo “×” do painel, reabertura mantendo a conversa, estados acessíveis `aria-expanded`/`aria-label`/`title` corretos;
  - página referencia `/estaticos/styles.css?v=<hash>` e scripts versionados; CSS versionado responde 200 e não contém regra do selo X;
  - desktop e celular (390×844) sem overflow e com o chat funcionando.

## Limitações encontradas

- A versão dos estáticos é derivada do conteúdo (hash de 12 hex): uma publicação que não altere CSS/JS mantém a mesma URL (o que é seguro, pois o conteúdo é o mesmo); qualquer alteração nesses arquivos muda a URL automaticamente.
- A conferência visual foi feita por captura de tela e medições no navegador headless (Chromium/Playwright), não em dispositivo físico.
- Nenhuma publicação em produção, acesso a VPS/DNS/Caddy/Hostinger ou alteração de base/modelos/respostas foi realizada.
