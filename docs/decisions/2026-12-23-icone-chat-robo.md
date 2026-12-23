# Decisão do ícone de robô no botão do chat — 23/12/2026

- **Robô em SVG inline, sem emoji nem imagem externa.** O botão flutuante de 52×52 px exibe cabeça arredondada, antena, orelhas, dois olhos e sorriso em SVG decorativo (`aria-hidden`/`focusable="false"`), mantendo nome acessível de abrir o chat.
- **Identidade dourada com contraste nos dois temas.** Gradiente quente `#ffe066 → #ffb020 → #e05a00`, ícone escuro `#1f1400`, borda escura `#4a2600` e anel/sombra garantem destaque contra o fundo escuro e contra o tema claro; o tamanho do botão não aumenta.
- **Estado aberto distinto.** Ao abrir, o fundo passa para a variação mais alaranjada, surge o selo redondo com “×” sobre o robô e `aria-expanded`/`aria-label`/`title`/`data-chat-estado` mudam para fechar; fechar pelo botão ou pelo “×” do cabeçalho restaura o estado de abrir.
