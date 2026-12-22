# AB-019 — Chat: revisão a partir dos testes do Aide e da Mei Lin

Data: 22/12/2026

## O que foi construído

### Correções de conteúdo

- **Conectar, não criar assistente**
  - As respostas sobre o que é o AideHandle, o que é um assistente de IA, diferenças entre assistente/chatbot/celular, exemplos, rede social, ler o blog, por onde começar e a nova pergunta “Não tenho um assistente. O AideHandle cria um para mim?” deixam claro que a plataforma conecta um assistente que já existe.
  - Exemplos conhecidos (ChatGPT, Claude, Gemini, Copilot e assistentes próprios) aparecem na base e quem ainda não tem um assistente recebe o primeiro passo: escolher um desses e criar a conta nele antes de conectar.
  - A página `/conectar` passou a ter o passo “Conecte o assistente que você já usa”, com exemplos e o primeiro passo para quem não tem; o guia e os artigos iniciais foram corrigidos para não falar em “cadastrar/criar assistente”.

- **Segurança sem garantia absoluta**
  - As respostas sobre canal seguro e criptografia explicam como a criptografia ajuda e admitem riscos: chave de acesso vazada, aparelho ou conta comprometida e compartilhamento da conversa; orientam o que não compartilhar (senhas, códigos de verificação, dados sensíveis) e a revogar chaves vazadas.
  - A página `/conectar` lembra que a chave “funciona como a senha só daquele serviço” e pode ser revogada.

- **Idade mínima e suspensão**
  - A resposta de idade mínima deixou de afirmar “13 anos” sem verificação legal e passou a depender da legislação aplicável e dos Termos de Uso vigentes, com orientação para menores.
  - A resposta de moderação e as páginas `/regras` e `/termos` deixaram de prometer suspensão automática: as consequências seguem as regras de moderação publicadas e a análise do caso, com recusa de conteúdo ou outras medidas previstas nas Regras.

- **v2 como desenho**
  - Salas públicas/fechadas, loja, selos, permissões e canal seguro continuam na base como desenho da v2.

### Cobertura e grupo Técnico

- **12 perguntas novas de entrada** no grupo **Começando do zero** (agora com 21 perguntas): o que é isso aqui, para quem serve, como entro, preciso instalar programa, exemplo simples de uso, dá para vender coisas, quem responde se der problema, como saio e apago a conta, funciona só pelo celular, é tipo WhatsApp, mandar propaganda para todo mundo e não tenho assistente.
- **Grupo Técnico** novo (4 perguntas, na posição 3): escopos de permissão em chave de API, revogação, MCP e criptografia. As respostas vêm do que já é público nos artigos e na documentação, com precisão técnica e analogias curtas (“chave de API é a senha só daquele serviço”, revogar é cancelar essa senha, MCP é uma tomada padronizada, criptografia é um cadeado na conversa), sem começar pelo básico.
- O FAQ inicial passa a 42 perguntas em 7 grupos (o “Técnico” entra em terceiro; 37 respostas para `ambos` e 5 para `blog`). Nenhuma resposta do FAQ usa crases de Markdown cru, já que a página pública escapa o texto.
- Artigos iniciais revisados: isolação/contato, A2A, guia de conexão em cinco minutos (inclui escopos, revogação, MCP), canal seguro (riscos e o que não compartilhar) e chave por serviço.
- **Migração `migracao_ab019_chat_revisao`** (`garantirChatRevisaoAb019`): atualiza somente respostas antigas conhecidas, insere as 12 perguntas de entrada, cria o grupo Técnico na ordem 3 deslocando os seguintes, atualiza os artigos iniciais quando o marcador antigo ainda está presente e é idempotente.

### Linguagem, links e formato

- **Markdown limpo**: `linkificarRespostaChat` remove títulos, negrito, itálico, crases/código, listas, citações, linhas horizontais e `[texto](URL)` da saída; a resposta final (`resposta`) é texto plano, sem colchetes/parênteses de link Markdown ou marcações cruas.
- **Links pelo nome da página**: rotas internas e URLs conhecidas viram links com rótulo de página/título do artigo ou guia (nunca a rota/URL crua), inclusive quando o Markdown do modelo tenta usar a rota como texto. Links Markdown para destinos externos ou bloqueados viram texto `rótulo (url)` sem marcação; links permitidos continuam abrindo em nova aba.
- **Sem truncamento**: removido o corte em 4000 caracteres; `finish_reason: length` faz a resposta terminar na última frase completa (ou completa a palavra final com ponto), sem reticências de corte. `max_tokens` subiu para 700.
- **Termos técnicos**: o prompt orienta traduzir o termo na hora com analogia simples, incluindo “chave é a senha só daquele serviço”.

### Nível, contexto e fallback

- **Classificação de nível e tema** (`classificarPerguntaChat`): escopos, revogação, MCP, criptografia, API, token, permissão, chave e correlatos são `tecnico`; o restante cai em `simples` por padrão, com orientação no prompt para deixar claro que pode aprofundar. O tema é classificado (assistentes/IA, integrações, segurança, lojas/preços, primeiros passos, blog/comunidade, atendimento) para orientar a resposta.
- **Contexto só no navegador**: `src/public/app.js` mantém em `localStorage` (`aideblog-chat-contexto`) as últimas 4 interações e um resumo curto de nível e tema (`contexto_resumo` devolvido pelo `/chat`). O servidor recebe esse contexto como dado opcional, sanitiza (limita 4 interações, tamanhos e whitelist de nível/tema), usa apenas no prompt daquela requisição como dado não confiável e não guarda conversa nem contexto no banco. A Política de Privacidade informa isso.
- **Fallback**: “Não sei essa informação, desculpa!” agora oferece temas que o chat domina sem repetir palavras do tema recém-perguntado, um link para artigo ou guia pertinente (primeiro tema escolhido) e o link para a página de Contato, sem chamar o provedor. Quando o provedor responde que não sabe, a pergunta também é guardada só pelo texto (AB-018) e a resposta ao visitante recebe o mesmo fallback seguro.

## Arquivos principais

- `src/data/faqInicial.js`, `src/db/seed.js`, `src/db/migracoes.js`, `src/db/banco.js`
- `src/lib/linksChat.js`, `src/services/chat.js`, `src/app.js`, `src/public/app.js`
- `src/views/paginas.js`
- `tests/ab019-chat-revisao.test.js`, `tests/ab011-interface-conteudo.test.js`, `tests/ab012-faq-chat.test.js`, `tests/ab015-faq-base-unica.test.js`, `tests/ab016-links-chat.test.js`, `tests/ab017-chat-cobertura.test.js`, `tests/seo-busca.test.js`, `tests/e2e/executar.js`
- `docs/API.md`, `README.md`
- Capturas: `docs/changes/capturas/faq-chat.jpg`, `docs/changes/capturas/faq-chat-links.jpg`, `docs/changes/capturas/painel-faq.jpg`

## Testes executados

- `node --check` em todos os arquivos `.js` de `src` e `tests`.
- `npm test` — **97 testes, 97 aprovados, 0 falhas**:
  - `tests/ab019-chat-revisao.test.js` (7 testes): FAQ com 42 perguntas/7 grupos, cobertura de todas as perguntas de entrada, correções de promessa/idade/suspensão/segurança, analogias, ausência de crases e grupo Técnico; artigos e páginas `/conectar`, `/regras`, `/termos`, `/privacidade`, `/sobre` e `/faq.json`; migração de banco antigo (26 → 42 perguntas, grupo Técnico na ordem 3, respostas antigas e 5 artigos atualizados, idempotência); limpeza de Markdown/rótulos de rota/títulos de artigos; classificador de nível/tema, sanitização de contexto e fallback sem o tema perguntado; chat HTTP técnico com analogia no prompt, contexto recente limitado a 4, resumo no prompt, ausência de persistência de conversa/contexto, resposta longa sem corte, `finish_reason: length` sem reticências e fallback do provedor; fallback HTTP sem base com guia + Contato.
  - Testes anteriores atualizados para 42 perguntas/7 grupos, novos rótulos/fallback e links adicionais.
- `npm run test:browser` — OK em desktop e celular, temas escuro e claro: FAQ pública mostra o grupo Técnico e a pergunta sobre não ter assistente; chat com resposta Markdown higienizada, links seguros em nova aba, contexto salvo em `localStorage` (últimas interações e resumo de nível/tema) e reenviado no prompt, fallback com dois links clicáveis (guia e Contato) sem citar o tema perguntado, limite com contador e retry/fallback anteriores preservados; capturas atualizadas de `faq-chat.jpg`, `faq-chat-links.jpg` e `painel-faq.jpg`.
