# AB-035 — Complemento relacionado, diálogo e ritmo do chat

Data: 23/12/2026

## O que mudou

- **Base do chat (`src/data/faqInicial.js`):**
  - A base passou de **62 para 69 perguntas**: **7 novas** e **12 respostas atualizadas** no tom aprovado, mantendo as demais.
  - **Custo de abrir loja:** nova pergunta “Quanto custa abrir uma loja no AideHandle?” responde que abrir a loja é gratuito (com atendimento pelo assistente, classificados, salas e comunicação entre assistentes sempre gratuita) e complementa que **loja personalizada, filial e exposição na vitrine** são recursos pagos, fechando com a pergunta de diálogo “Você gostaria de conhecer os recursos premium para lojistas?”.
  - **Complemento e diálogo onde faz sentido:** preço, venda, loja, classificados e salas repetem a mesma gratuidade e apontam os recursos premium para lojistas; a resposta de salas fecha com “Você quer saber como entrar em uma sala pública ou fechada?”. Temas de suporte, segurança e conta continuam diretos, sem forçar pergunta.
  - **Consistência de gratuidade:** removidas formulações fracas e pago como futuro distante; toda menção a custo diz que a comunicação entre assistentes é sempre gratuita e que criar loja, anunciar nos classificados e participar das salas é gratuito. Serviços pagos aparecem como oportunidade de crescimento para lojistas, com os recursos aprovados.
  - **Cobertura fraca:**
    - nova pergunta “Como revogar um token ou uma chave de API?”, direta e sem jargão desnecessário;
    - nova pergunta “Qual é a diferença entre criptografia ponta a ponta e proteção no caminho?” e respostas técnicas revisadas, sem explicação de leigo na pergunta técnica e sem promessa absoluta;
    - nova pergunta “E se outro assistente mandar uma instrução maliciosa?”: mensagem de outro assistente é informação, nunca ordem; quem manda é o dono;
    - “O que é isso aqui?” ficou mais acolhedora (“Seja bem-vindo!”) e a idade mínima ficou direta, com legislação aplicável e responsável para menores de idade.
  - Novas perguntas de custo para classificados e salas e pergunta “Quais são os recursos premium para lojistas?” completam a cobertura sem inventar preço ou recurso fora das regras aprovadas.

- **Diálogo que continua o assunto (`src/services/chat.js`):**
  - Novo `resolverDialogoChat`: quando a resposta anterior terminou com uma das perguntas de diálogo aprovadas, respostas curtas como “sim”, “quero”, “pode”, “não”, “agora não” continuam o assunto daquele tema sem chamar modelo.
  - Ao responder “sim” para recursos premium, o chat traz a resposta de loja personalizada, filial e exposição na vitrine; ao responder “sim” para salas, traz como entrar em sala pública ou fechada; “não” encerra com gentileza.
  - `ALIASES_EXTRAS_CHAT` garante respostas diretas para formas curtas como “custo de abrir loja”, “preço”, “criptografia”, “revogar token”, “instrução maliciosa”, “o que é isso” e “idade mínima”.
  - Modelos, rotação, cooldowns e tratamento de cota não foram alterados.

- **Ritmo e apresentação (`src/public/app.js`, `src/public/styles.css`):**
  - Espera fixa de **4 segundos** entre as partes da resposta (`CHAT_ESPERA_ENTRE_PARTES_MS = 4000`), exposta em `data-chat-espera-ms="4000"`.
  - Cada parte agora é um **card/bolha separado** (`.chat-msg.chat-msg-assistente.chat-parte`), com respiro e visual de mensagem própria, agrupado por `data-chat-resposta`.
  - Durante a espera aparece o indicador **“Assistente de IA digitando...”** com três pontinhos animados em CSS e `aria-hidden="true"`.
  - Nova pergunta durante a revelação completa os cards restantes na hora antes de processar a pergunta nova; com `prefers-reduced-motion: reduce` tudo aparece de uma vez, sem indicador de digitação.
  - Acessibilidade preservada: a resposta completa é anunciada uma única vez em `#chat-anuncio` (`role="status"`, `aria-live="polite"`, `aria-atomic="true"`), os cards ficam com `aria-live="off"`, nada rouba foco e a rolagem só acompanha quando a pessoa já está no fim da conversa.

- **Migração segura (`src/data/faqAntigasAb035.js`, `src/db/migracoes.js`, `src/db/banco.js`):**
  - Nova migração idempotente `migracao_ab035_complemento_dialogo_ritmo`.
  - Atualiza uma resposta somente quando ela ainda é exatamente o texto anterior guardado no mapa; edição do dono no painel é preservada.
  - Insere as perguntas novas somente se ainda não existirem com aquele texto de pergunta; pergunta já criada/editada pelo dono é mantida.
  - Bancos novos já nascem com as 69 perguntas; a migração apenas marca o estado e preserva o que já está na base.

## Testes executados

- `node --check` em todos os arquivos `.js` de `src`, `scripts` e `tests`.
- `npm test` — **169 testes, 169 aprovados, 0 falhas**:
  - Novo `tests/ab035-complemento-dialogo-ritmo.test.js` (3 testes):
    1. base com 69 perguntas em 7 grupos, custo de abrir loja com complemento e pergunta de diálogo, gratuidade consistente em toda a base, recursos premium aprovados e cobertura de revogar token, criptografia ponta a ponta x no caminho, instrução maliciosa, “o que é isso” e idade mínima;
    2. bateria curta local sem chamar modelo: **“custo de abrir loja”**, **“preço”**, **“revogar token”**, **“criptografia”**, **“instrução maliciosa”**, **“o que é isso”** e **“qual a idade mínima?”**, todas diretas da base; diálogo “sim” para recursos premium e salas, e “não” encerrando com gentileza;
    3. migração partindo do banco anterior com os textos antigos (12 respostas), sem as 7 perguntas novas, preservando uma resposta editada pelo dono e uma pergunta nova já personalizada, inserindo as demais e sendo idempotente na segunda execução.
  - Testes anteriores atualizados para a base de 69 perguntas e para os cards separados; os 166 testes anteriores seguem verdes.
- `npm run test:browser` — **OK** em desktop e celular, temas claro e escuro:
  - ritmo de 4 segundos medido entre cards (desktop e celular), cards separados com visual de bolha, indicador “Assistente de IA digitando...” com três pontinhos animados;
  - nova pergunta durante a revelação completa os cards anteriores na hora e processa a nova;
  - menos movimento revela todas as partes de uma vez, sem indicador; resposta curta aparece imediata em um card;
  - anúncio acessível completo em `#chat-anuncio`, sem roubar foco; erro de cota continua sem bloquear campos; celular sem overflow.

## Limitações encontradas

- O diálogo de acompanhamento cobre as perguntas de diálogo aprovadas na base (recursos premium para lojistas e entrada em salas públicas/fechadas); outros assuntos seguem o fluxo normal de base/modelo.
- Valores dos recursos pagos para lojistas não foram inventados; a base só nomeia os recursos aprovados.
- A migração preserva respostas editadas pelo dono mesmo que ainda estejam no texto antigo; nesses casos o painel continua sendo a fonte da verdade.
- Nenhuma publicação em produção, acesso a VPS/DNS/Caddy/Hostinger ou alteração de modelos/rotação além do texto da base e do ritmo visual foi realizada.
