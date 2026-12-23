# AB-023 — Refatorar o chat do blog usando o pacote ragmotor

Data: 22/12/2026

## O que foi construído

### Dependência e remoção do RAG interno

- Adicionada a dependência de execução **`ragmotor@0.1.1`** (versão mais recente publicada no npm) no `package.json`/`package-lock.json`.
- `src/services/chat.js` foi refeito como integração fina do motor: mantém validação da mensagem, limite interno por visitante (padrão 8 perguntas a cada 10 minutos), logs mínimos em `chat_logs`, guarda de perguntas sem resposta, formatação de erro/link e o contrato HTTP do `/chat`.
- Removido o RAG interno que o pacote substitui: busca por palavras/fuzzy do FAQ, montagem manual do pedido ao modelo, limpeza interna de Markdown e classificação de erro do provedor. `src/lib/linksChat.js` deixou de limpar Markdown e passou a apenas filtrar domínios permitidos e montar os segmentos de exibição a partir dos links `{ name, address }` do motor.

### Base, termos e regras entregues ao motor

- **FAQ publicado:** perguntas e respostas com destino `blog`/`ambos`, com `question`, `answer` e `topic` (grupo do FAQ); FAQ público resolve `{site}` para AideBlog.
- **Documentos:** artigos publicados para humanos com `incluir_no_chat` ligado, entregues como documento solto (`title` + texto em Markdown puro); o motor fatia por assunto.
- **Cache com invalidação:** a base do motor é montada a partir do FAQ, artigos e Palavras semelhantes publicados e entra numa assinatura de conteúdo; edições no painel (FAQ, artigo, sinônimos) mudam a assinatura e remontam o motor sem reiniciar o servidor.
- **Termos do produto:** AideHandle, AideBlog, classificados, Cyber Market, lojas, salas, conexão, assistente, chave, selos, comunidade, FAQ, artigo, guia, rascunho, publicação, comentário, autor, categoria, tag, novidades, conta, entrar, instalar, preço, gratuito, vender e apagar conta.
- **Sinônimos:** robô/robo, bot e chatbot para assistente; grátis/gratis para gratuito; e todos os vínculos de Palavras semelhantes cadastrados no painel.
- **Contexto de termos:** `~handle` é o endereço do assistente; `@user` é a pessoa responsável. Nunca `@handle` para pessoa. O artigo inicial e as páginas que citavam `@handle` para pessoa foram corrigidos para `@user` (com migração idempotente `migracao_ab023_termo_usuario` para bancos antigos).
- **Regras de redação:** responder só com o que está na base; plataforma conecta assistente existente e nunca promete criar; segurança sem garantia absoluta (chave vazada, aparelho comprometido); termo técnico com analogia (`chave` é `senha só daquele serviço`); link pelo nome, nunca rota crua; nível acompanha a pergunta (na dúvida, simples com porta aberta); pergunta ambígua prioritariamente AideHandle com blog como comunidade; pergunta do blog respondida como blog; tela/botão/passo só se literal na base; compreensão de palavra semelhante/escrita errada/frase incompleta/ordem incorreta sem corrigir a escrita.
- Avisos de termo inconsistente retornados pelo motor são registrados com `console.warn` no servidor e nunca aparecem na resposta do visitante.

### Comportamento e exibição

- **Resposta direta primeiro:** pergunta parecida com o FAQ ou trecho de documento sai com `fonte: "direct"` sem chamar o modelo; o modelo só é chamado quando o motor decide que precisa (`fonte: "model"`). O provedor/modelo/chave vêm de `MODEL_PROVIDER`, `MODEL_NAME`, `MODEL_API_KEY`, `MODEL_BASE_URL` e `MODEL_TIMEOUT_MS` no ambiente do servidor, sem nome/chave fixos no código.
- **Saída limpa e links:** `/chat` devolve `resposta` (texto pronto sem Markdown cru), `links: [{ name, address }]` e `segmentos`; a interface monta os links clicáveis pelo nome. Só domínios conhecidos viram link; endereço externo fica como texto.
- **Contexto:** o navegador continua guardando as últimas 4 interações e o resumo de nível/tema no `localStorage`; o servidor repassa ao motor na requisição e não persiste conversa/contexto.
- **Sem resposta:** `semResposta` (inclusive quando o modelo devolve `SEM_RESPOSTA`) retorna `sem_base: true`, `sem_resposta: true`, `fonte: "none"`, texto acolhedor com opções de palavra quando existem (`Por acaso você não estava se referindo a ...?`), temas do chat sem repetir o tema perguntado, pergunta vizinha quando há e Contato como último recurso. A pergunta é guardada em `chat_perguntas_sem_resposta` só pelo texto, com nova coluna `origem` marcando `blog` (e exibida no painel), por `CHAT_RETENCAO_PERGUNTAS_DIAS`.
- **Erros padronizados:** cota do provedor (`tipo: "quota"`) vira `429 limite_provedor` com `espera_segundos`/`Retry-After` quando o provedor informa; falha temporária vira `502 assistente_indisponivel` (interface mostra “Tentar de novo”); configuração inválida/ausente vira `503 chat_indisponivel` com mensagem educada sem detalhe interno. Cota com espera usa o contador da interface; configuração não oferece retry.
- **Base sem modelo:** respostas diretas do FAQ funcionam mesmo sem chave/modelo configurado; perguntas que exigem o modelo mostram o erro de configuração educado.

## Arquivos principais

- `package.json`, `package-lock.json`
- `src/services/chat.js`, `src/lib/linksChat.js`, `src/config.js`, `src/app.js`, `src/public/app.js`, `src/views/layout.js`, `src/views/painel.js`, `src/views/paginas.js`
- `src/db/seed.js`, `src/db/schema.js`, `src/db/banco.js`, `src/db/migracoes.js`, `src/services/perguntasSemResposta.js`
- `tests/ab023-ragmotor.test.js` e testes de chat/FAQ/links atualizados (`ab012`, `ab015`, `ab016`, `ab017`, `ab018`, `ab019`, `ab020`, `ab021`, `tests/e2e/executar.js`)
- `docs/API.md`, `README.md`

## Testes executados

- `node --check` em todos os arquivos `.js` de `src` e `tests`.
- `npm test` — **106 testes, 106 aprovados, 0 falhas**:
  - `tests/ab023-ragmotor.test.js` (5 testes): `ragmotor` como única dependência de execução e sem nome de modelo no repositório; resposta direta sem chamar o modelo e base remontada após edição no FAQ pelo painel; pergunta sem resposta guardada com `origem: blog` e fallback com opções/temas/Contato; aviso de termo inconsistente só no log do servidor; contexto anterior repassado ao prompt sem persistência no banco.
  - Testes de chat existentes atualizados para o motor: resposta direta sem modelo, prompt com termos do produto/sinônimos/regras, links separados e bloqueio de domínio externo, limites, erros de cota/temporário/configuração, origem `blog`, perguntas mal escritas (`aidhande`, `andehandle`, `coneçao`, `conetar`, `como conecta o asistente`, `meu robo fala com outro sem eu deixa`), pergunta ambígua/blog e base compartilhada.
  - Demais testes de FAQ, artigos, painel, moderação, SEO e páginas continuam passando.
- `npm run test:browser` — OK em desktop e celular, temas escuro e claro: chat com resposta direta do FAQ sem chamar o modelo, link pelo nome em nova aba, erro temporário com retry, pergunta sem resposta vinda do modelo com temas/opções/Contato, pergunta ambígua pelo AideHandle, pergunta do blog respondida como blog, contexto no `localStorage` por 4 interações, limite com contador e demais fluxos preservados.
