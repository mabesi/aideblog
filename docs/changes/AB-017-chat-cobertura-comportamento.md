# AB-017 — Chat: cobertura, artigos na base e comportamento

Data: 22/12/2026

## O que foi construído

### Base de conhecimento

- **FAQ ampliado em linguagem simples**
  - Dois grupos novos no início do FAQ (`src/data/faqInicial.js`): **Começando do zero** (9 perguntas: o que é IA; o que é assistente; diferença entre assistente, chatbot e assistente do celular; exemplos; o ~ e o @; se o AideHandle é rede social; se precisa de assistente para ler o blog; ganho prático; por onde começo) e **Básico da plataforma** (5 perguntas: gratuito/preço, idade mínima, moderação e consequências, salas públicas x fechadas, canal seguro em linguagem simples).
  - Total de 26 perguntas publicadas (5 só blog, 21 para ambos), todas as novas com destino `ambos`, sem detalhes internos de moderação, chaves, banco ou limites que ajudem a burlar regras.
  - Migração `garantirFaqAmpliadoAb017` (`migracao_ab017_faq_ampliado`) insere os dois grupos no início em bancos existentes, desloca a ordem dos grupos antigos preservando o conteúdo/editais do dono, e é idempotente.

- **Palavras semelhantes gerenciadas no painel**
  - Nova tabela `chat_sinonimos` (`sinonimo`, `termo`, único por par) e serviço `src/services/sinonimos.js`.
  - Carga inicial via `garantirSinonimosChatAb017` (`migracao_ab017_sinonimos_chat`): `robo → assistente`, `gratis → gratuito`, `bagunca → moderacao`, `sala → salas`.
  - Seção **Palavras semelhantes** dentro de `/painel/faq`, com incluir, editar e excluir vínculos, normalização de acentos/caixa, validação campo a campo (vazio, palavra inválida, sinônimo igual ao termo, vínculo duplicado) e CSRF. Exclusivo do dono.
  - A busca do chat usa os vínculos do banco (inclusive encadeados), então `robo` encontra `assistente`, `gratis` encontra `gratuito`, etc., sem precisar repetir o sinônimo em cada resposta. Remover um vínculo no painel deixa de aplicar o sinônimo na busca.

- **Artigos publicados na base do chat**
  - Nova coluna `artigos.incluir_no_chat` (padrão `1`), com migração estrutural para bancos existentes e checkbox **Usar este artigo para responder no chat** no editor `/painel/artigos/:id/editar`. A API também expõe `incluir_no_chat` na leitura e aceita o campo na criação/edição.
  - `montarBaseConhecimentoChat` combina o FAQ publicado (destino blog/ambos, `{site}` = AideBlog) com artigos publicados para humanos (`listarPublicos`: status publicado, data no passado, sem bloqueio ativo) que estejam com `incluir_no_chat` ligado. Rascunhos, artigos bloqueados e artigos desmarcados ficam de fora; só título, resumo, texto público, URL ecategoria entram no contexto, sem dados internos de painel/usuário.
  - Artigos longos são divididos em blocos de até ~900 caracteres e convertidos para texto simples; o contexto inclui título, trecho e link interno do artigo para o modelo poder citar.
  - Alterar só o checkbox de chat não marca o artigo como “Atualizado em”.

### Comportamento do chat

- **Cabeçalho e identificação de IA**: ícone/avatar no cabeçalho, título **Assistente de IA do AideBlog**, subtítulo “Pergunte sobre o blog e o AideHandle”, saudação inicial “Oi! Sou a assistente de IA do AideBlog...” e dica “Respostas geradas por IA; não guardamos o texto das mensagens.”. Nenhum texto visível do chat fala em FAQ, “perguntas frequentes”, “trechos disponíveis” ou base de conhecimento.
- **Tom e didática**: prompt orienta educação, paciência e didatismo; explicar termos técnicos em linguagem simples e responder com precisão técnica a perguntas técnicas; nunca mencionar FAQ/trechos/fonte; não revelar desenho interno ou limites exatos.
- **“Não sei” acolhedor**: `RESPOSTA_SEM_BASE` agora diz “Não sei essa informação, desculpa!”, oferece três temas (IA/AideHandle, assistente no dia a dia, blog/salas/comentários) e mantém o link opcional para `[página de Contato](/contato)`.
- **Erro com tentar de novo**: respostas de erro e falhas de conexão exibem bolha de erro com botão **Tentar de novo**; o retry reenvia a mesma pergunta sem duplicar a mensagem do usuário nem a mensagem de erro.
- **Resposta cortada**: removido o corte seco em 1500 caracteres; limite maior (4000) corta em fim de frase completa, `finish_reason: length` do provedor apara para a última frase completa ou termina com `…` sem palavra/preposição pendurada; `max_tokens` subiu para 500. O frontend exibe o texto integral.
- **Limite com contador e tempo exato**: o cálculo usa a janela real de uso por visitante e devolve `espera_segundos`, `limite`, `janela_minutos`, mensagem com tempo exato (“Espere 8 min para perguntar de novo”) e cabeçalho `Retry-After`. A interface mostra o contador `mm:ss` atualizando a cada segundo, desabilita campo/botão até zerar e mantém o contador fora da árvore acessível (`aria-hidden`) para não repetir anúncios.
- **Acessibilidade**: `#chat-mensagens` vira `role="log"` com `aria-live="polite"`, cada mensagem aparece uma única vez no DOM/texto acessível, links usam o próprio texto como nome acessível e o contador de limite é visual sem duplicar mensagens.

## Arquivos principais

- `src/data/faqInicial.js`, `src/data/sinonimosIniciais.js`, `src/db/schema.js`, `src/db/banco.js`, `src/db/migracoes.js`
- `src/services/faq.js`, `src/services/sinonimos.js`, `src/services/artigos.js`, `src/services/chat.js`, `src/api.js`
- `src/views/layout.js`, `src/views/painel.js`, `src/views/paginas.js`, `src/public/app.js`, `src/public/styles.css`, `src/app.js`
- `tests/ab017-chat-cobertura.test.js`, `tests/ab012-faq-chat.test.js`, `tests/ab015-faq-base-unica.test.js`, `tests/ab016-links-chat.test.js`, `tests/ab011-interface-conteudo.test.js`, `tests/seo-busca.test.js`, `tests/e2e/executar.js`
- `docs/API.md`, `README.md`
- Capturas: `docs/changes/capturas/faq-chat.jpg`, `faq-chat-links.jpg`, `faq-chat-limite.jpg`, `painel-faq.jpg`

## Testes executados

- `node --check` em todos os arquivos `.js` de `src`, `tests` e `scripts`.
- `npm test` — **87 testes, 87 aprovados, 0 falhas**:
  - `tests/ab017-chat-cobertura.test.js` (5 testes): conteúdo novo do FAQ (26 perguntas, grupos, destino, sem regras internas) e presença em `/faq`/JSON-LD/JSON; migração de banco existente inserindo grupos no início sem sobrescrever resposta editada; sinônimos `robo/gratis/bagunca/sala` via banco e artigos publicados na base (visível entra, rascunho e desmarcado ficam fora, link interno no contexto, checkbox do painel liga/desliga e não marca `atualizado_em`); CRUD de palavras semelhantes no painel com permissão de dono, normalização, validações campo a campo, duplicidade, edição, exclusão refletindo na busca e uso no chat; prompt sem linguagem de bastidor com explicação técnica, ajuste de resposta cortada, fallback acolhedor com tópicos e link de Contato, limite 429 com tempo exato/`Retry-After` e liberação após a janela.
  - Testes anteriores atualizados para 26 perguntas, nova mensagem de fallback e grupos novos; suítes restantes continuam passando.
- `npm run test:browser` — OK em desktop e celular, temas escuro e claro: painel `/painel/faq` com selects de destino e seção **Palavras semelhantes** (`robo → assistente`, `gratis → gratuito`); chat com avatar e título “Assistente de IA do AideBlog”, saudação de IA sem linguagem de FAQ; erro interceptado exibindo **Tentar de novo** e retry sem duplicar pergunta/erro; links seguros em nova aba; fallback acolhedor com link de Contato; limite 3/10 min mostrando mensagem exata, contador regressivo mudando a cada segundo, campo/botão desabilitados e contador fora da árvore acessível; demais fluxos anteriores sem erros inesperados de console.
