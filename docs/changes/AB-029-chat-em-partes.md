# AB-029 — Chat em partes e sem resposta acolhedor

Data: 23/12/2026

## Comportamento implementado

- **Sem resposta acolhedor em partes (`src/services/chat.js`, `src/lib/linksChat.js`):**
  - O texto padrão passou a começar exatamente por: `Desculpe, infelizmente ainda não tenho essa informação.`
  - A sugestão de termo, quando existe, é uma parte separada: `Por acaso você não estava se referindo a X, Y ou Z?`
  - Os temas que o assistente domina são outra parte: `Posso ajudar com temas como: ...` (pergunta vizinha, quando houver, continua em parte própria).
  - O Contato continua sendo o último recurso, em parte separada e com link clicável pelo nome (`página de Contato`), sem rota crua no texto.
  - A resposta passou a expor `partes` (lista de blocos, cada bloco com segmentos `texto`/`link`) além de `resposta`, `segmentos` e `links`; respostas longas de modelo/FAQ também são divididas em partes lógicas por parágrafo/frase, e respostas curtas ficam em uma parte só.

- **Sem corte de frase ou palavra e sem resposta truncada:** a divisão em partes só quebra em parágrafo/frase completa, nunca no meio de palavra/frase; com o `ragmotor@0.3.0` (AB-031), a proteção oficial `repairTruncatedModelText` descarta o rabicho incompleto ou devolve erro padronizado quando a resposta não pode ser reparada, sem entregar texto cortado ao visitante.

- **Revelação sequencial e indicador (`src/public/app.js`, `src/public/styles.css`):**
  - Resposta de uma parte aparece de uma vez, sem espera artificial.
  - Resposta com várias partes revela uma parte por vez, com espera entre 1,2 s e 2 s proporcional ao tamanho da parte anterior, limitada a 2 s.
  - Entre partes aparece o indicador discreto `Assistente de IA digitando`, sem provedor, modelo, rotas ou termos internos.
  - Se a pessoa envia outra pergunta durante a revelação, o restante da resposta anterior é completado imediatamente antes de processar a nova pergunta.
  - A rolagem só acompanha suavemente se a pessoa estiver no fim da conversa; quem rolou para cima para ler não é puxado para baixo a cada parte.
  - Com `prefers-reduced-motion: reduce`, todas as partes aparecem de uma vez, sem espera nem indicador de digitando.
  - Fechar e reabrir o widget mantém a conversa e não reinicia uma revelação concluída.

- **Erros acolhedores que não bloqueiam o chat (`src/services/chat.js`, `src/public/app.js`):**
  - A mensagem pública de cota/limite do provedor virou uma frase acolhedora (“O assistente está com bastante procura agora. Tente novamente em instantes ou pergunte algo que já está na base.”), sem a expressão “limite do provedor”, sem citar provedor/modelo e sem contagem regressiva; os campos `espera_segundos`/`retry_after_segundos` e o cabeçalho `Retry-After` continuam no contrato técnico quando conhecidos.
  - O erro de limite/cota não desabilita mais o campo nem o botão de enviar e não mostra contador regressivo; exibe mensagem acolhedora com botão “Tentar de novo”, permitindo tentar de novo ou fazer uma pergunta direta da base na mesma conversa.
  - O erro interno de limite do blog também aparece de forma acolhedora e sem contagem regressiva na interface, mantendo os campos utilizáveis.

- **Acessibilidade (`src/views/layout.js`, `src/public/app.js`):**
  - O chat mantém `role="log"`/`aria-live="polite"` na lista de mensagens.
  - Foi adicionada uma região `#chat-anuncio` com `role="status"`, `aria-live="polite"` e `aria-atomic="true"`, preenchida uma vez com a resposta completa; as mensagens da assistente usam `aria-live="off"` para que cada segmento revelado não seja anunciado como alerta separado.
  - O indicador de digitando é `aria-hidden="true"`; a revelação não mexe no foco.
  - Links continuam clicáveis pelo nome, com `target="_blank"` e `rel="noopener noreferrer"`.

## Testes executados

- `node --check` em todos os arquivos `.js` de `src`, `scripts` e `tests`.
- `npm test` — **153 testes, 153 aprovados, 0 falhas** (147 da AB-029/anteriores + 6 da AB-030):
  - Novo `tests/ab029-chat-em-partes.test.js` (6 testes): sem resposta com sugestão e temas em partes separadas na ordem aprovada e Contato por último com link pelo nome; resposta direta curta em uma única parte e resposta com link mantendo o link pelo nome; divisão de parágrafo longo em partes sem cortar palavra/frase; erro de cota com mensagem acolhedora sem provedor/modelo/contagem; HTML do chat com região de anúncio acessível separada e sem frases antigas; resposta truncada (`finish_reason: length`) não chega cortada ao visitante.
  - Testes anteriores atualizados para a nova frase padrão de sem resposta, para a nova mensagem acolhedora de cota e para os novos contratos de partes; os 141 testes anteriores seguem verdes.
- `npm run test:browser` — **OK** em desktop e celular, temas claro/escuro, com cobertura nova de:
  - sem resposta com sugestão e temas revelando três partes na ordem aprovada com indicador de digitando e espera observada dentro da faixa;
  - resposta curta aparecendo de uma vez;
  - nova pergunta durante a revelação completando a resposta anterior imediatamente antes de processar a nova;
  - `prefers-reduced-motion` revelando todas as partes de uma vez;
  - erro de cota mantendo campo/botão habilitados e pergunta direta seguinte respondida na mesma conversa;
  - ausência de “Não sei essa informação”, “limite do provedor”, provedor, modelo ou identificador interno nos textos do chat;
  - fechar/reabrir mantendo a conversa e a revelação concluída;
  - celular nos temas escuro e claro com a mesma revelação em partes, sem overflow.
  - O fluxo anterior de desktop/celular, temas, home, categorias, FAQ, artigos, login, painel, perfis e moderação continua coberto.

## Limitações encontradas

- A acessibilidade foi implementada com regiões ARIA e verificada por atributos/DOM e pelo teste de navegador; não houve teste manual com leitor de tela real (NVDA/VoiceOver) nesta etapa.
- A espera entre partes é visual/JavaScript e pode variar alguns milissegundos conforme o aparelho; o teto de 2 s e o piso de 1,2 s são aplicados no cliente.
- Nenhuma publicação em produção foi feita; código e testes ficam no repositório para publicação pelo responsável.
