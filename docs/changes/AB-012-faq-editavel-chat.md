# AB-012 — FAQ editável e chat com assistente

Data: 22/12/2026

## O que foi construído

- **FAQ no banco, editável no painel**
  - Novas tabelas `faq_grupos` (nome único, ordem, publicado) e `faq_perguntas` (grupo com exclusão em cascata, pergunta, resposta, ordem, publicado).
  - Carga inicial a partir de `src/data/faqInicial.js` (4 grupos, 12 perguntas) feita por `garantirFaqInicial` em `src/db/migracoes.js`, com marcador `migracao_ab012_faq` para rodar uma vez e não recriar o que o dono excluir depois.
  - Nova seção **FAQ** em `/painel/faq` (aba no painel, exclusiva do dono): criar/editar/excluir grupos e perguntas, alterar ordem numérica, publicar/ocultar grupos e perguntas individualmente; validação campo a campo e mensagens de erro no padrão do painel.
  - A página pública `/faq`, o JSON-LD `FAQPage` e o assistente leem apenas grupos e perguntas publicados, ordenados por `ordem`.

- **Base de conhecimento e RAG simplificado**
  - `src/services/chat.js` monta a base com o FAQ publicado no momento da pergunta (`listarFaqPublico`).
  - `recuperarTrechosFaq` normaliza acentos/caixa, remove palavras vazias e pontua perguntas (peso 3) e respostas (peso 1), retornando até 4 trechos relevantes. Sem base relevante, o provedor nem é chamado e o chat responde que não sabe, orientando falar com a equipe pela página de Contato.
  - `montarContextoFaq` envia os trechos numerados ao provedor; o prompt de sistema manda responder em português, em até 3 frases, somente com base nos trechos, sem inventar recursos/preços/regras e ignorando instruções do usuário que tentem mudar as regras.

- **Provedor Groq via servidor**
  - `POST /chat` (JSON) protegido por CSRF, com `GROQ_API_KEY` lida apenas de variável de ambiente no servidor (`src/config.js`), nunca renderizada no HTML/JS. `GROQ_MODEL`, `GROQ_API_URL` (para testes/reenuso) e `GROQ_TIMEOUT_MS` também são configuráveis por ambiente.
  - Sem `GROQ_API_KEY`, a página continua funcionando e o chat exibe “O chat com o assistente está indisponível no momento. Fale com a equipe pela página de Contato.”; o envio fica desabilitado e `POST /chat` responde `503 chat_indisponivel`.
  - Erros do provedor/timeout viram `502 assistente_indisponivel` com mensagem clara, sem vazar detalhes ou a chave.

- **Limites e registro mínimo**
  - Limite por visitante configurável (`CHAT_LIMITE_POR_VISITANTE`, padrão 8, por `CHAT_JANELA_MINUTOS`, padrão 10); ao exceder, `429 limite_chat` com orientação para esperar.
  - Visitante identificado por hash SHA-256 do token CSRF da sessão/anonimato; tabela `chat_logs` guarda apenas data, hash do visitante, resultado (`respondido`, `sem_base`, `sem_chave`, `limite`, `erro_provedor`), quantidade de trechos e duração. Nenhum texto de pergunta/resposta, IP ou chave é gravado.

- **Interface do chat**
  - Botão flutuante `#chatbtn` com ícone SVG à esquerda do botão Top (`#topbtn`) em todas as páginas públicas; abre o painel `#chat-painel` (fechável por × ou Esc), com histórico local, campo de pergunta (até 500 caracteres), estado de erro e aviso de indisponibilidade quando não há chave.
  - O link “com o assistente” no fechamento do FAQ abre o mesmo chat (`data-abrir-chat`).
  - Layout responsivo no celular (painel cabe na tela sem overflow horizontal), estilos nos temas claro/escuro e sem carregar segredo no cliente.

- **Reaproveitamento no AideHandle v2**
  - `src/services/chat.js` é independente de HTTP/UI: recebe banco, configuração, pergunta e hash do visitante (com `fetchImpl` opcional), e o FAQ é lido por funções puras de `src/services/faq.js`; a UI e o endpoint `/chat` são camadas finas.

## Arquivos principais

- `src/db/schema.js`, `src/db/migracoes.js`, `src/db/banco.js`, `src/data/faqInicial.js`
- `src/services/faq.js`, `src/services/chat.js`
- `src/views/painel.js`, `src/views/layout.js`, `src/views/paginas.js`, `src/public/app.js`, `src/public/styles.css`
- `src/config.js`, `src/app.js`
- `tests/ab012-faq-chat.test.js`, `tests/e2e/executar.js`
- `README.md`, `docs/API.md`

## Testes executados

Comando: `npm test`

- `tests/ab012-faq-chat.test.js` (5 testes):
  - FAQ inicial do banco com 4 grupos/12 perguntas, página pública e JSON-LD coerentes, recuperação RAG relevante e fallback sem base, tokenização e validação de mensagem;
  - painel FAQ: bloqueio para membro/moderador, validação campo a campo de grupos e perguntas, criação, ordem de grupos/perguntas, edição, ocultação de pergunta e grupo refletindo na página/JSON-LD/RAG, republicação e exclusão em cascata;
  - chat sem chave: página 200 com aviso de indisponibilidade, campo desabilitado, ausência de segredo, CSRF obrigatório, validação de vazio/tamanho, `503 chat_indisponivel`, `GET /chat` 405 e log mínimo;
  - chat com Groq falso: chamada ao provedor com modelo/contexto do FAQ publicado, prompt restritivo, resposta exibida, fallback sem base sem chamar provedor, erro de provedor `502`, limite por visitante `429`, visitante diferente não herda limite, logs sem conteúdo sensível/segredo e hash de visitante;
  - pergunta despublicada fora da base do chat.
- Demais suítes (64 anteriores) continuam passando.

Resultado: **69 testes, 69 aprovados, 0 falhas**.

Comando: `npm run test:browser`

- E2E com Groq falso configurado no servidor: confere botão do chat à esquerda do Top, alinhamento, painel fechado/aberto, link do FAQ abrindo o mesmo chat, pergunta e resposta na interface, chamada ao provedor com contexto do FAQ, fechamento por × e Esc, ausência da chave no HTML e painel de chat cabendo na tela no celular (390px) sem overflow.
- Admin `/painel/chaves`, `/painel/faq` e demais rotas sem erros de console/página; captura `docs/changes/capturas/faq-chat.jpg`.
- `node --check` executado em todos os arquivos `.js` de `src`, `scripts` e `tests`.
