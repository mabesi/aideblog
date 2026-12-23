# AB-032 — Ícone do chat como carinha de robô assistente

Data: 23/12/2026

> O selo com “×” sobre o robô foi removido pela [AB-033](./AB-033-icone-chat-sem-x.md); o restante do ícone, cores e estados contínuos valem com a correção de cache da AB-033.

## O que mudou

- **Ícone do botão flutuante (`src/views/layout.js`):**
  - O antigo balão de conversa virou uma carinha de robô assistente em SVG inline no próprio HTML (`viewBox="0 0 32 32"`), sem imagem externa e sem emoji.
  - O desenho traz cabeça arredondada (`rect` com cantos arredondados), antena com bolinha, duas orelhinhas laterais, dois olhos preenchidos e um sorriso curvo — reconhecível mesmo em ~32 px.
  - O SVG é decorativo (`aria-hidden="true"`, `focusable="false"`) e o botão mantém nome acessível `Falar com a assistente de IA`, `title` equivalente, `aria-controls="chat-painel"` e `aria-expanded="false"` no estado fechado.
  - No estado aberto aparece um selo redondo com “×” no canto do robô, mudando também o gradiente do botão; o rótulo acessível e o `title` passam a ser `Fechar chat com a assistente de IA` e `data-chat-estado` alterna entre `fechado` e `aberto`.

- **Cores, contraste e tamanho (`src/public/styles.css`):**
  - O botão continua com 52×52 px (não cresce nem cobre conteúdo) e usa gradiente dourado/laranja da identidade do AideBlog: `linear-gradient(135deg,#ffe066 0%,#ffb020 52%,#e05a00 100%)`, ícone em tom escuro `#1f1400` e borda escura `#4a2600` de 2 px com anel claro e sombra.
  - No tema claro a borda/anel escuro garante recorte forte contra o fundo `#f4f1ea`; no tema escuro o gradiente quente se destaca contra `#0b0e13`.
  - No estado aberto o fundo passa para `linear-gradient(135deg,#ffc857 0%,#fb8500 52%,#dc560d 100%)`, com borda `#3b1c00` e o selo “×” visível; o estado aberto não se confunde com o fechado.
  - O SVG tem 32×32 px, proporção preservada e cabe inteiro dentro do botão; não há corte nem deformação em desktop ou celular.
  - Transições são desligadas pela regra global de `prefers-reduced-motion`.

- **Estado no script (`src/public/app.js`):**
  - `atualizarBotaoChat()` centraliza `aria-expanded`, `data-chat-estado`, `aria-label` e `title` ao abrir/fechar; clique no robô aberto continua fechando o chat, e o botão “×” do cabeçalho também atualiza o estado do botão flutuante.
  - Nenhum comportamento, base, modelo ou rotação do chat foi alterado.

## Testes executados

- `node --check` em todos os arquivos `.js` de `src`, `scripts` e `tests`.
- `npm test` — **160 testes, 160 aprovados, 0 falhas**:
  - Novo `tests/ab032-icone-chat-robo.test.js` (2 testes): HTML do botão com um único SVG inline de robô (cabeça, antena, olhos, sorriso, selo de fechar), sem emoji, sem imagem externa, decorativo e com nome acessível/atributos de estado; CSS com tamanho 52×52, gradiente dourado/laranja, cor do ícone, borda/anel nos dois temas, selo oculto no fechado e visível no aberto, além das trocas de rótulo/estado no script.
  - Os 158 testes anteriores seguem verdes.

- `npm run test:browser` — **OK** em desktop e celular, temas escuro e claro:
  - conferido botão fechado (robô visível, selo “×” oculto, rótulo de abrir), botão aberto (selo visível, gradiente distinto, rótulo de fechar), conversa direta da base com o chat aberto, fechamento pelo próprio botão e pelo “×” do cabeçalho, reabertura mantendo a conversa;
  - conferido no desktop e no celular (390×844 sem overflow) que o botão mede 52×52, o SVG mede 32×32 sem deformar, a cabeça do robô fica dentro do botão, o painel continua cabendo na tela e o botão não cobre conteúdo;
  - conferência de contraste calculada no navegador: ícone escuro sobre todos os pontos do gradiente com razão mínima acima de 4,5:1 (fechado ~4,86:1; aberto ~4,64:1) e botão/borda contra o fundo da página bem acima de 3:1 (tema escuro pelo gradiente ~14,8:1; tema claro pela borda escura ~11,9:1);
  - conferência visual da captura do chat aberto em desktop: carinha de robô legível no botão inferior, cor dourada/laranja destacada e selo de fechar perceptível.

## Limitações encontradas

- A conferência visual foi feita por captura de tela e por medições de estilo/contraste no navegador headless (Chromium/Playwright), não por inspeção em dispositivo físico.
- O avatar do cabeçalho do painel do chat continua com o ícone de brilho existente; a troca pedida foi aplicada ao botão flutuante do chat.
- Nenhuma publicação em produção, acesso a VPS/DNS/Caddy/Hostinger ou alteração de comportamento, base, modelos ou ambiente foi realizada.
