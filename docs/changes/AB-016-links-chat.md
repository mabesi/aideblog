# AB-016 — Links clicáveis nas respostas do chat

Data: 22/12/2026

## O que foi construído

- **Links seguros na resposta do chat**
  - Novo `src/lib/linksChat.js` (`linkificarRespostaChat` e `dominiosPermitidosChat`) converte a resposta em segmentos `{ tipo: 'texto', texto }` e `{ tipo: 'link', texto, url }`.
  - Só viram link: caminhos internos do blog (`/contato`, `/faq`, `/conectar`, `/sobre`, `/regras`, `/privacidade`, `/termos`, etc.), URLs dos domínios do projeto (`aidehandle.com`, `www.aidehandle.com` e subdomínios de `aidehandle.com`, além do host atual do blog e dos domínios configurados em `aidehandleUrl`/`siteUrl`) e links Markdown que apontem para esses destinos.
  - Endereço fora da lista (`https://externo.example/...`), domínio parecido (`aidehandle.com.evil.example`, `evil-aidehandle.com`), credenciais na URL, protocolo relativo `//`, `javascript:`, `data:` e HTML bruto continuam como texto sem `<a>`; rótulos são limpos de `<>` e controles.
  - Rótulos claros: `[texto](URL)` preserva o texto do link; URLs cruas conhecidas usam nome da página (`/contato` → “página de Contato”, `/faq` → “Perguntas frequentes”, `/conectar` e `aidehandle.com/conectar` → “Conectar seu assistente”, etc.), sem mostrar a URL crua quando há nome. Pontuação final fica fora do `href`.

- **Resposta do chat e “não sei”**
  - `RESPOSTA_SEM_BASE` agora inclui `[página de Contato](/contato)`; a resposta de “não sei” (`sem_base: true`) aponta link clicável para `/contato` sem chamar o provedor.
  - O prompt do assistente orienta usar Markdown `[nome claro da página](URL)` quando a página/endereço estiver nos trechos do FAQ, sem inventar endereços e sem mostrar URL crua quando houver nome.
  - `POST /chat` devolve `segmentos` junto de `resposta` e `sem_base`, mantendo `resposta` com o texto original.

- **Interface do chat**
  - `src/public/app.js` renderiza `segmentos` com `createTextNode` e `createElement('a')` (sem `innerHTML`); links recebem classe `.chat-link`, `target="_blank"` e `rel="noopener noreferrer"`, abrindo em nova aba sem fechar nem perder a conversa.
  - Mensagens sem `segmentos` continuam renderizadas como texto puro. Estilo `.chat-link` nos temas escuro e claro com cor de destaque e sublinhado.
  - A dica do painel `/painel/faq` explica que links internos e de `aidehandle.com` nas respostas viram links clicáveis no chat e outros domínios ficam texto.

## Arquivos principais

- `src/lib/linksChat.js`, `src/services/chat.js`, `src/app.js`
- `src/public/app.js`, `src/public/styles.css`, `src/views/painel.js`
- `tests/ab016-links-chat.test.js`, `tests/e2e/executar.js`
- `docs/API.md`, `README.md`
- Captura: `docs/changes/capturas/faq-chat-links.jpg`

## Testes executados

- `node --check` em todos os arquivos `.js` de `src`, `tests` e `scripts`.
- `npm test` — **82 testes, 82 aprovados, 0 falhas**:
  - `tests/ab016-links-chat.test.js` (2 testes): allowlist de domínios (AideHandle, subdomínios, host atual e domínios configurados); links Markdown, URLs cruas, domínio sem esquema e caminhos internos; rótulos sem URL crua; pontuação preservada; bloqueio de domínio externo, domínio parecido, credenciais, protocolo relativo, `javascript:`, `data:` e XSS no rótulo; `/chat` via HTTP devolvendo `segmentos` com links internos/absolutos do blog e `aidehandle.com/conectar`, URL externa só como texto, prompt orientando Markdown seguro, fallback `sem_base` com link `/contato` e sem nova chamada ao provedor.
  - Demais 80 testes anteriores continuam passando.
- `npm run test:browser` — OK em desktop e celular, temas escuro e claro: respostas do chat com dois links clicáveis (`página de Contato` → `/contato` e `Conectar seu assistente` → `https://aidehandle.com/conectar`), URL externa exibida como texto sem link, `target="_blank"`/`rel="noopener noreferrer"`, clique em `/contato` abre nova aba e mantém o painel do chat aberto e as mensagens na aba original, fallback “não sei” com link clicável para Contato sem mostrar markdown/URL crua; captura `faq-chat-links.jpg`.
