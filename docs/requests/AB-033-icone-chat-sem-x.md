# AB-033 — Ícone do chat sem X sobre o robô

## Problema relatado

Em produção, o X aparece sobre a cabeça do robô mesmo com o chat fechado. O selo de fechar do AB-032 depende de CSS para sumir no estado fechado; com CSS antigo em cache, o X fica visível e parece parte do robô.

## Regras obrigatórias

1. Remover o selo com X do ícone do botão do chat. A carinha de robô fica limpa nos dois estados, aberto e fechado.
2. Fechar o chat continua possível pelo botão X do topo do painel e clicando de novo no botão do robô; o estado aberto pode mudar a cor do botão, sem desenho sobre a cabeça.
3. Nome acessível e `aria-expanded` continuam corretos nos dois estados.
4. Evitar cache desencontrado entre HTML e CSS nas próximas publicações: versionar a URL do CSS (e do JS, se houver) com parâmetro de versão que muda a cada publicação, ou mecanismo equivalente já usado no projeto.
5. Nenhuma outra mudança visual ou de comportamento do chat.

## Testes obrigatórios

1. Suíte completa verde, registrando o total.
2. Teste de navegador desktop e celular: chat fechado sem X sobre o robô, chat aberto sem X sobre o robô, fechar pelo painel e pelo botão.
3. Conferir que a página referencia a versão nova do CSS.

## Fora de escopo

- Não publicar em produção nem acessar VPS, DNS, Caddy ou Hostinger.
- Não alterar base, modelos ou comportamento das respostas.

## Entrega

- Código e testes no repositório `mabesi/aideblog`.
- Registro em `docs/changes/AB-033-icone-chat-sem-x.md`.
