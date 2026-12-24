# AB-038 — Indicador de digitando sempre visível

Data: 23/12/2026

## O que mudou

- **Pontos maiores e com contraste forte (`src/public/styles.css`):**
  - O indicador continua com **somente os três pontos animados**, sem nenhum texto, agora com **30 px**, peso **900** e animação de subida/opacidade.
  - Tema escuro: bolha dourada `#ffd43b` com pontos `#1c1405` (contraste **12,79:1**).
  - Tema claro: bolha escura `#1c1405` com pontos dourados `#ffd43b` (contraste **12,79:1**).
  - Borda de 2 px, sombra/anel reforçado e `flex:0 0 auto` para o indicador não encolher no fluxo do chat; a classe antiga de texto ficou oculta por segurança (`display:none!important`).
- **Sempre acima do campo de digitação (`src/public/app.js`):**
  - A rolagem do chat passou a ser imediata quando a pessoa está acompanhando o fim da conversa (`rolarChatSeNoFim`), eliminando a corrida da rolagem suave que podia deixar o indicador abaixo da dobra.
  - Novo `manterIndicadorVisivelChat(elemento, noFim)`: rola até o fim e confere a geometria do indicador contra a área visível; se necessário ajusta o `scrollTop` para o indicador ficar inteiro acima do formulário de digitação.
  - Aplicado ao indicador pendente enviado junto com a pergunta, antes da primeira mensagem e entre cada mensagem do ritmo de 4 segundos.
  - Quando a pessoa está lendo mensagens antigas, `usuarioNoFimChat()` retorna falso e a rolagem não é forçada; com menos movimento o indicador continua sem aparecer e tudo é revelado de uma vez; conclusão, erro e interrupção continuam limpando os pontos.
- **Sem mudança de regra aprovada:** os pontos continuam sem texto, o ritmo de 4 segundos, a revelação em cards, o anúncio acessível, o diálogo e o portão de saída limpa da AB-037 seguem iguais.

## Testes executados

- `node --check` em todos os arquivos `.js` de `src`, `scripts` e `tests`.
- `npm test` — **180 testes, 180 aprovados, 0 falhas**:
  - Novo `tests/ab038-digitando-visivel.test.js` (1 teste): tamanho dos pontos >= 28 px, peso forte, só pontos (classe de texto oculta), contraste calculado >= 7:1 nos temas escuro e claro (12,79:1), borda/anel, `flex:0 0 auto`, animação e presença de `manterIndicadorVisivelChat`/rolagem imediata; ausência de texto "Assistente de IA digitando" no script e de rolagem suave concorrente.
  - Os 179 testes anteriores seguem verdes.
- `npm run test:browser` — **OK** em desktop e celular, temas claro/escuro:
  - Desktop escuro com conversa longa (8 interações antes, overflow confirmado): pontos aparecem antes da primeira mensagem e entre as mensagens, com 30 px, contraste 12,79:1, centro clicável dentro do indicador e caixa inteira acima do campo de digitação;
  - Celular 390×844 no tema claro com conversa longa: mesma conferência de tamanho, contraste e visibilidade antes e entre mensagens, sem overflow horizontal;
  - Visitante que rola para o topo durante a revelação não é forçado de volta ao fim;
  - Demais fluxos do chat, painel, FAQ, links e navegador continuam passando.

## Limitações encontradas

- A conferência de tamanho/contraste/visibilidade foi feita por medições no navegador headless (Chromium/Playwright), não em aparelho físico.
- Com o visitante lendo mensagens antigas, o indicador pode ficar fora da área visível enquanto ele está no topo; nesse caso a rolagem não é forçada para respeitar a leitura, conforme a regra existente.
- Nenhuma publicação em produção, acesso a VPS/DNS/Caddy/Hostinger ou alteração de modelos, rotação, grupos ou limites foi realizada.
