# AB-027 — Rotacionar quando o modelo disser sem resposta com evidência na base

Data: 23/12/2026

## O que mudou

- **Diagnóstico interno do chat (`src/services/chat.js`):**
  - O chat passou a criar os motores do `ragmotor@0.2.0` com `retrieval.debug: true`, mantendo `directMarginRatio: 1.02`, `directMarginDelta: 0.02` e o mesmo restante da configuração de recuperação/redação/termos/sinônimos/contato. O observador auxiliar sem modelo usado para respostas diretas durante esperas também usa o mesmo `retrieval`.
  - A assinatura de cache usa a mesma configuração de recuperação.
  - Nenhuma alteração foi feita no pacote `ragmotor@0.2.0`.

- **Detecção de evidência:**
  - Quando um candidato retorna `ok: true` e `semResposta: true`, o diagnóstico interno é lido antes de ser descartado.
  - Há evidência apenas quando `diagnostics.topCandidates` tem pelo menos um candidato principal e `diagnostics.weightedCoverage` é um número maior que zero.
  - Diagnóstico ausente, sem candidatos ou com cobertura zero/ inválida é tratado como sem evidência: o chat encerra no candidato atual, sem chamar os próximos.
  - `diagnostics` é removido de todo resultado do motor (inclusive do observador) antes de seguir para log/saída; a resposta JSON e o HTML público não recebem esse diagnóstico.

- **Rotação por sem resposta com evidência:**
  - Com evidência, o candidato atual não entra em cooldown (não é erro do provedor) e o laço segue para o próximo candidato disponível na ordem declarada do AB-026, pulando candidatos/grupos em espera e respeitando cota/modelo indisponível/falha temporária/configuração.
  - Se um candidato posterior responder (texto de modelo ou resposta direta), essa resposta é entregue normalmente.
  - Se todos os candidatos disponíveis disserem sem resposta, o resultado final é o sem resposta acolhedor atual, com temas, opções e Contato; a pergunta é registrada uma única vez em `chat_perguntas_sem_resposta` com `origem: "blog"` e apenas um log de uso é gravado.
  - Resposta direta da base, validação, limite interno, cota e demais regras/cooldowns do AB-026 seguem iguais.
  - Log interno mínimo continua sem chave, pergunta, resposta ou texto da base, agora distinguindo `sem_resposta_evidencia` da subida por evidência e `sem_resposta` do encerramento sem evidência no formato `Chat: grupo G modelo N - situação.`.

## Testes executados

- `node --check` em todos os arquivos `.js` de `src`, `scripts` e `tests`.
- `npm test` — **137 testes, 137 aprovados, 0 falhas**:
  - Novo `tests/ab027-rotacao-sem-resposta.test.js` (6 testes): primeiro candidato sem resposta com evidência sobe para o segundo e não entra em cooldown; primeiro sem evidência encerra nele sem chamar o segundo; todos sem resposta com evidência são tentados na ordem e entregam um único sem resposta final com um único registro e um único log de uso; sem resposta com evidência seguida de cota no próximo continua para o seguinte e a cota respeita cooldown; resposta direta da base não chama modelo; regressão do AB-026 com cota subindo e voltando após a espera. Os testes também verificam que `diagnostics`/campos internos não aparecem no JSON nem no HTML público, que o log interno distingue `sem_resposta_evidencia` e não contém modelo/provedor/chave, e que o registro da pergunta sem resposta ocorre uma única vez.
  - `tests/ab026-rotacao-provedores-modelos.test.js` ajustado no cenário de `SEM_RESPOSTA` sem evidência (pergunta que não tem evidência na base) para refletir a regra da AB-027; os demais testes anteriores (131) seguem verdes.
- `npm run test:browser` — **OK** em desktop e celular, temas claro/escuro, FAQ, chat com respostas diretas/links/contexto/fallback/limite, artigos, perfis, painel e login.

## Limitações encontradas

- A detecção segue estritamente o diagnóstico do `ragmotor@0.2.0`: qualquer candidato principal com `weightedCoverage > 0` conta como evidência. Termos genéricos do produto (por exemplo “preço”) podem gerar candidato/cobertura positiva em perguntas fora do tema, fazendo-as rotacionar; reduzir isso exigiria ajuste de recuperação/limiar no próprio `ragmotor` ou heurística paralela no blog, ambos fora do escopo desta etapa. Perguntas sem nenhum candidato/cobertura, como receitas desconhecidas, encerram sem rotação conforme exigido.
- Não houve publicação em produção, acesso a VPS/DNS/Caddy/Hostinger, alteração de `.env`, chaves, grupos/modelos configurados ou alteração do pacote `ragmotor`.
