# AB-032 — Ícone do chat como carinha de robô assistente

## Pedido

Trocar o ícone do botão do chat do AideBlog por uma carinha de robô assistente, com cor mais chamativa.

## Regras obrigatórias

1. O botão flutuante do chat mostra uma carinha de robô assistente reconhecível em tamanho pequeno: cabeça arredondada, dois olhos e antena ou detalhe equivalente, sem depender de emoji.
2. Cor chamativa e com contraste nos temas claro e escuro, combinando com a identidade dourada do AideBlog sem ficar apagada no fundo da página.
3. O ícone continua legível no celular e no desktop, sem cortar, sem deformar e sem aumentar o botão a ponto de cobrir conteúdo.
4. Acessibilidade preservada: nome acessível do botão continua indicando abrir o chat com o assistente; ícone decorativo não é anunciado separadamente.
5. Estado aberto/fechado continua claro para quem usa; fechar o chat não pode parecer o mesmo botão de abrir se isso confundir.
6. Nenhuma imagem externa nova; usar SVG ou CSS no próprio projeto.

## Testes obrigatórios

1. Suíte completa verde, registrando o total.
2. Teste de navegador desktop e celular, temas claro e escuro, conferindo o botão fechado, aberto e a conversa.
3. Conferência visual de contraste e legibilidade em tamanho pequeno.

## Fora de escopo

- Não publicar em produção nem acessar VPS, DNS, Caddy ou Hostinger.
- Não alterar comportamento, base ou modelos do chat.

## Entrega

- Código e testes no repositório `mabesi/aideblog`.
- Registro em `docs/changes/AB-032-icone-chat-robo.md`.
- Atualizar `docs/changes/README.md` se esse índice listar os blocos.
