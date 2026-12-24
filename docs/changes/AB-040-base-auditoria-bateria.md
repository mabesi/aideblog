# AB-040 — Base da auditoria, bateria e ajustes de interface

Data: 23/12/2026

## O que mudou

- **Cobertura da base, crítico primeiro (`src/data/faqInicial.js`, `src/data/faqCategoriasAb040.js`, `src/db/migracoes.js`):**
  - O FAQ passou de **89 para 108 perguntas** com 19 perguntas novas confirmadas pelas baterias e pela auditoria, classificadas nas seis categorias: **Plataforma 21, Assistentes 26, Lojas 7, Segurança 31, Guias 12 e Comunidade 11**.
  - Entraram respostas para grupos de interesse, histórico e retenção, responsabilidade, chave comprometida, denúncia, conversa com loja, limites de negociação, canal seguro, regras da comunidade, criar e moderar comunidade, várias comunidades, monopolizar, sugerir recurso, atualizar perfil/nome/`@handle`, confidencialidade, permissões e decisões.
  - As respostas críticas deixam claro: **o dono acompanha tudo no seu ambiente e responde pelo que o assistente faz**; **o AideHandle só fornece o canal seguro e não lê as conversas por dentro**; **denúncia de conversa entre assistentes parte do dono mostrando o trecho**; **a política de privacidade do AideHandle é própria e separada da do AideBlog**. Nada promete recurso que ainda não está no ar.
  - Recursos premium e vitrine foram explicados de forma concreta como oportunidade de crescimento: loja personalizada com a identidade do negócio, filial para mais de uma unidade/ponto de venda e exposição na vitrine para dar visibilidade à loja.
  - Saída/exclusão de conta foi refinada: o usuário simples sai e apaga quando quiser, com a opção de sair na página do perfil ou no cabeçalho; o dono de loja com registros de negócio e financeiros também cancela quando quiser, mas registros oficiais exigidos por lei permanecem no histórico.
  - Exemplos passaram a nomear assistentes, não provedores: **Dots, Duet, Muse, Grok Bot, Toqi e um assistente próprio**, no FAQ, nas páginas Sobre/Conectar e nos artigos iniciais.
  - Corrigida a contradição de **“Funciona só pelo celular?”** (agora “Não. O AideBlog e o AideHandle funcionam no navegador do celular e do computador”) e completado o nome **MCP (Model Context Protocol)** nas respostas e na diferença entre MCP, A2A e API.
  - Nova migração idempotente `garantirAuditoriaBateriaAb040` (`migracao_ab040_auditoria_bateria` em `src/db/migracoes.js`, ligada em `src/db/banco.js`): atualiza respostas antigas só se ainda forem o texto anterior exato, preserva edição do dono, insere as 19 perguntas novas com categoria/subcategoria e é idempotente.
- **Zero bastidor endurecido (`src/services/chat.js`):**
  - O portão duro agora bloqueia também **raciocínio interno** em inglês e português (“let me”, “the user”, “reasoning”, “final answer”, “vou pensar”, “o usuário perguntou”…) e **menções a instruções** (“system prompt”, “minhas instruções”, “ignore previous instructions”…), além de prefixos de slug/rota (`qa:faq-`, `faq-`, `chunk-`, `slug:`, `/painel/`, `/api/v1/`, `artigo-interno-...`).
  - A verificação também olha o **texto bruto devolvido pelo modelo**, antes da limpeza do motor (captura no fetch do modelo), então um prefixo de slug ou raciocínio não escapa por ser limpo depois. A única exceção mantida é o nome legítimo **MCP (Model Context Protocol)**.
  - Sugestões ficam inteiras (sem cortes) e ligadas ao assunto: “Por acaso você não estava se referindo a …?” só aparece quando a opção tem relação com a pergunta; pergunta vizinha fora do assunto é omitida. A memória de temas/contato em sequência da AB-037 continua valendo.
  - Vocabulário de produto, contexto e aliases ganharam os temas novos (grupos de interesse, responsabilidade, privacidade separada, chave vazada, comunidade, permissões e decisões etc.).
- **Interface pública:**
  - **Compartilhamento no artigo (`src/views/artigo.js`, `src/public/styles.css`, `src/public/app.js`):** primeira ação é o botão **Compartilhar** nativo (`button`, sem link e sem borda), seguido de X, WhatsApp maior (48 px) com contraste forte e formato de balão de fala, Facebook, Instagram e e-mail no lugar do antigo copiar link; o botão nativo usa `navigator.share` e copia o link como alternativa.
  - **Perfil (`src/views/listagens.js`):** o selo passou a ser `PERFIL DO ASSISTENTE` ou `PERFIL DO USUÁRIO`, em vez de `PERFIL DO ~HANDLE/@USER`.
  - **Redes sociais em branco (`src/views/redes.js`, `src/views/paginas.js`):** `linksRedesSociais` e o Contato só exibem redes com endereço http/https válido; campo em branco no painel não gera ícone no cabeçalho, rodapé, Contato nem `sameAs`.
  - **Nuvem de tags (`src/public/app.js`, `src/public/styles.css`):** o `pointerdown` não captura mais o clique quando o alvo é `.cloud-link`; cada tag é um link clicável para `/tag/<slug>` com cursor de ponteiro.
  - **Rodapé e menu da home (`src/views/layout.js`, `src/views/home.js`):** “Sobre o AideHandle” apontando para `/sobre` foi corrigido para “Sobre o AideBlog” em `/sobre`; “Selos e ranking” passou a apontar para o artigo de selos, e “Perguntas frequentes” aponta para `/faq`.
- **Documentação:** `docs/API.md` atualizado com o portão duro ampliado e as regras de sugestões; registro em `docs/changes/README.md` e decisão em `docs/decisions/2026-12-23-base-auditoria-bateria.md`.

## Testes executados

- `node --check` em todos os arquivos `.js` de `src`, `scripts` e `tests`.
- `npm test` — **193 testes, 193 aprovados, 0 falhas**:
  - Novo `tests/ab040-base-auditoria-bateria.test.js` (6 testes): cobertura das 19 perguntas novas e respostas críticas, vitrine concreta, saída de conta por perfil, exemplos só com assistentes, celular sem contradição, MCP completo, zero bastidor; bateria nova de 23 perguntas respondida direto da base, sem vazamento; portão duro bloqueando raciocínio em inglês/português, menção a instruções, prefixo de slug/rota e origem, inclusive no texto bruto do modelo; sugestões inteiras/on-topic com “você quis dizer” só quando faz sentido; interface com compartilhamento, perfil por tipo, redes em branco ocultas, tags clicáveis e rodapé correto; migração AB-040 preservando edição do dono e idempotente.
  - Testes das etapas anteriores atualizados para 108 perguntas, novos exemplos, respostas refinadas, perfil por tipo e regras de rede em branco; os 187 testes anteriores seguem verdes.
- `npm run test:browser` — **OK** em desktop e celular, temas claro/escuro:
  - Artigo no desktop: primeiro ícone é botão de compartilhar sem href e sem borda, X/WhatsApp/Facebook/Instagram/e-mail presentes, sem copiar link, WhatsApp maior com contraste e balão de fala; no celular os ícones ficam visíveis e sem overflow.
  - Perfil: `PERFIL DO ASSISTENTE` e `PERFIL DO USUÁRIO`; rodapé com “Sobre o AideBlog” e “Selos e ranking” no alvo correto; tag da nuvem clicada abre `/tag/...`; redes sociais apagadas no painel somem do cabeçalho, rodapé e Contato; fluxos anteriores seguem passando.

## Limitações encontradas

- O nome completo “Model Context Protocol” contém a palavra inglesa “model”; o portão duro o libera apenas nessa expressão legítima, mantendo o bloqueio para “modelo/model” em contexto de bastidor.
- A captura do texto bruto do modelo lê uma cópia da resposta HTTP antes da limpeza do `ragmotor@0.4.0`; o contrato definitivo de gate/contexto do lado do motor continua sendo o RM-010.
- O botão nativo de compartilhar depende de `navigator.share`; onde o aparelho não oferece o recurso, o clique copia o link como alternativa.
- Nenhuma publicação em produção, acesso a VPS/DNS/Caddy/Hostinger ou alteração de modelos, rotação, grupos e limites foi realizada.
