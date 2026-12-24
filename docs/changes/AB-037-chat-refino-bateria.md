# AB-037 — Refino do chat após a bateria de 23/12

Data: 23/12/2026

## O que mudou

- **Zero bastidor e zero origem:**
  - A base foi limpa de menções de origem: saíram "fontes de dados" e "perguntas frequentes" das respostas; a pergunta de "quotas" virou "Quais são os limites de uso do chat e da plataforma?".
  - As regras de redação passaram a mandar responder só com informações confirmadas, sem dizer de onde veio a resposta nem citar base, FAQ, fonte, modelo, provedor ou cota, com resumo técnico + direção e mensagens de 20 a 25 palavras.
  - Novo portão duro em `src/services/chat.js` (`contemReferenciaOrigemChat`/`contemLinkCruChat`): resposta direta, composta, de modelo ou editada no painel que contenha termo de origem/bastidor, identificador, slug ou link cru/encoded não é entregue como está e cai na resposta padrão "Desculpe, infelizmente ainda não tenho essa informação.".
  - Links externos fora da lista de confiança nunca viram link nem exibem URL crua; ficam apenas como nome legível.
- **Cobertura na base primeiro (`src/data/faqInicial.js` + migração):**
  - A base passou de **69 para 89 perguntas**: 20 perguntas novas, 21 respostas atualizadas e a pergunta de limites renomeada.
  - Conceitos centrais agora estão na base: inteligência artificial, IA generativa, assistente de IA pessoal, segurança por criptografia, canal seguro do AideHandle, dados seguros, `~handle`, exemplos de IA e o que é o AideBlog.
  - Decisões de redação aplicadas: exemplos com ChatGPT, Gemini, Claude, Muse e outros + contato próprio `~handle`; assistentes podem conversar sozinhos sem o dono por perto, com o dono no comando (contatos aprovados, acompanhamento e encerramento); sair/apagar distingue o usuário simples (pode apagar quando quiser) do dono de loja com registros de negócio/financeiros (cancela quando quiser, mas registros oficiais exigidos por lei permanecem no histórico).
  - `~handle` foi repetido nas explicações de contato (19 respostas da base).
- **Respostas técnicas: resumo preciso + direção:**
  - Escopos, revogação de chave/token, MCP, A2A, API, criptografia, criptografia ponta a ponta x proteção no caminho, autenticação, LLM, prompt, agente de IA, injeção de instrução maliciosa, limites e dados foram reescritos sem analogia de leigo e com direção explícita para o artigo ou página que aprofunda.
  - Novo mapa de links de direção (`LINKS_DIRECAO_CHAT`) transforma títulos de artigos e páginas em links clicáveis pelo nome no chat, sem mudar o texto público do FAQ.
- **Diálogo e contexto que segura o assunto:**
  - O navegador mantém as últimas **8 interações** (dentro da faixa 6 a 8) e um resumo curto com `nivel`, `tema`, `tema_anterior`, `mudou_tema`, `topicos_sugeridos` e `contato_sugerido` no `localStorage`; o servidor só recebe/usa o contexto na requisição e não guarda conversa nem contexto no banco.
  - `sanitizarContextoChat` aceita até 8 interações, valida o resumo e o motor recebe o resumo com marcação de troca de tema (`tema (troca de tema: antes ...)`); `contexto_resumo` volta atualizado para o navegador.
  - O diálogo aprovado da AB-035 continua funcionando (recursos premium e salas); sugestões de temas e o link de contato já mostrados não se repetem em sequência (`memoriaSugestoesChat` + resumo).
- **Formato das mensagens:**
  - `dividirTextoEmPartesChat` foi refeito para dividir por frases em blocos de cerca de **20 a 25 palavras em média**, preservando frases inteiras e mantendo sozinha uma frase genuinamente longa que não pode ser resumida ou dividida.
  - O indicador de digitação agora mostra **somente os três pontinhos animados**, sem texto, aparecendo assim que a pergunta é enviada (antes da primeira mensagem) e entre cada mensagem no ritmo de 4 segundos; some ao concluir, em erro e na interrupção. Com menos movimento, tudo aparece de uma vez.
- **Migração (`src/data/faqAntigasAb037.js`, `src/db/migracoes.js`, `src/db/banco.js`):**
  - Nova migração idempotente `migracao_ab037_refino_bateria`: atualiza respostas só quando ainda são o texto antigo exato, renomeia a pergunta de limites só se pergunta e resposta estiverem intactas, insere as perguntas novas ausentes e preserva edições do dono.
- **Documentação:** `docs/API.md` e a página de privacidade citam até 8 interações, resumo com troca de tema e o portão duro de saída limpa.

## Testes executados

- `node --check` em todos os arquivos `.js` de `src`, `scripts` e `tests`.
- `npm test` — **179 testes, 179 aprovados, 0 falhas**:
  - Novo `tests/ab037-chat-refino-bateria.test.js` (6 testes):
    1. base com 89 perguntas em 7 grupos, conceitos centrais, decisões de redação, `~handle`, técnico com direção e zero menção de origem em perguntas/respostas; regras de redação e termos sem FAQ;
    2. divisão em mensagens com média 20–25 palavras preservando frases e mantendo longa intacta;
    3. portão duro: modelo com origem/FAQ/modelo/provedor/cota, cota/429, ragmotor/qa:faq/slug e link externo cru/encoded cai no sem resposta padrão ou é limpo; edição do dono com menção de origem também não passa;
    4. bateria local com 22 perguntas (preço, custo de abrir loja, revogar token, criptografia, instrução maliciosa, “o que é isso”, idade mínima, conceitos novos, decisões e técnicos) sem vazamento, zero link cru/encoded, links de direção presentes, média 20–25 palavras e diálogo “sim” com resumo marcando troca de tema;
    5. sem resposta não repete tema sugerido nem link de contato em sequência e guarda memória no resumo; `sanitizarContextoChat` entrega 8 interações;
    6. migração AB-037 atualiza textos, renomeia limites, insere perguntas novas e preserva edição do dono e pergunta nova personalizada, de forma idempotente.
  - Testes anteriores ajustados para 89 perguntas, novos textos técnicos, remoção de `FAQ` dos termos do produto, links de direção, contexto de 8 interações e fixtures sem palavras de origem; os 173 testes anteriores seguem verdes.
- `npm run test:browser` — **OK** em desktop e celular, temas claro e escuro:
  - pontos aparecem sozinhos (`...`, sem texto) antes da primeira mensagem e entre mensagens no ritmo de 4 s; mensagens mockadas de 20 a 25 palavras em cards separados; anúncio completo e sem roubo de foco;
  - mobile 390×844 repete pontos, 4 s, cards separados e zero overflow;
  - diálogo real no servidor local: “custo de abrir loja” → pergunta de recursos premium → “sim” traz a resposta de loja personalizada/filial/vitrine e mantém contexto no navegador;
  - fluxos anteriores (FAQ, links, fallback, limite, painel, moderação, vídeo, contato) seguem passando.

## Limitações encontradas

- O motor `ragmotor@0.4.0` ainda mantém o contexto do prompt nos últimos 4 itens; o blog entrega até 8 interações e o resumo atualizado, e o contrato/gate do lado do motor é o RM-010.
- Respostas curtas inevitavelmente ficam abaixo de 20 palavras e frases genuinamente longas podem passar de 25; a regra é média de 20 a 25 palavras por mensagem, sem cortar frase no meio.
- O resumo de sugestões usa os últimos 12 temas e a memória do contato; se o histórico for apagado no navegador, a conversa recomeça sem essa lembrança.
- Nenhuma publicação em produção, acesso a VPS/DNS/Caddy/Hostinger ou alteração de modelos, rotação, grupos ou limites foi realizada.
