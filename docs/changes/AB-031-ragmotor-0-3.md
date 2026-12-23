# AB-031 — Atualizar o chat para ragmotor 0.3.0

Data: 23/12/2026

## Dependência instalada

- Confirmado no npm antes de executar: `ragmotor` com dist-tag `latest` em `0.3.0`.
- `package.json` atualizado para dependência exata `ragmotor: "0.3.0"`.
- `package-lock.json` atualizado pelo `npm install ragmotor@0.3.0 --save-exact`, com `resolved` para `https://registry.npmjs.org/ragmotor/-/ragmotor-0.3.0.tgz` e `node_modules/ragmotor` em `0.3.0`.
- Nenhuma publicação de pacote npm nem alteração de `.env`, grupos, modelos ou chaves.

## O que mudou

- **Evidência oficial (`src/services/chat.js`):**
  - A rotação em `SEM_RESPOSTA` deixou de ler `resultado.diagnostics`/`retrieval.debug` e passou a usar exclusivamente `resultado.evidence`: só sobe para o próximo candidato quando `evidence.hasEvidence === true` e `evidence.strength` é `weak` ou `strong`; sem evidência, para no candidato atual.
  - `retrieval.debug` foi removido da configuração normal do chat (`RETRIEVAL_CHAT` mantém apenas `directMarginRatio: 1.02` e `directMarginDelta: 0.02`). O chat não lê nem repassa `diagnostics`; `evidence` é usado só internamente e não vai para o JSON/HTML público.
  - O chat mantém uma instância do `ragmotor@0.3.0` por candidato, com grupos/provedores/rotas/chaves, `updateBase` e observador de resposta direta como antes.

- **Proteção oficial contra resposta cortada:**
  - Removido o wrapper caseiro de truncamento do AideBlog; a proteção passou a ser a do próprio `ragmotor@0.3.0` (`repairTruncatedModelText`): resposta reparável termina na última frase completa e resposta irrecuperável vira erro temporário padronizado, sem entregar texto cortado ao visitante.
  - A divisão em partes do chat continua quebrando apenas em parágrafo/frase completa, nunca no meio de palavra/frase.

- **Compatibilidade preservada:**
  - AB-026/AB-027: rotação entre grupos, cota, modelo indisponível, falha temporária, configuração e `SEM_RESPOSTA` com evidência continuam; `SEM_RESPOSTA` sem evidência para no candidato.
  - AB-028: base ampliada de 63 perguntas e sinônimos permanecem intactos; testes adaptados apenas onde a recuperação/sugestões oficiais do 0.3.0 mudaram o formato de `options`.
  - AB-029: sem resposta acolhedor em partes (`partes`/`segmentos`), frase padrão, revelação sequencial, indicador de digitando, acessibilidade, erro acolhedor sem bloqueio e ausência de texto interno continuam.
  - AB-030: cooldown vencido na leitura, rechecagem de espera vencendo em até 30 s, limpeza de candidato/grupo no sucesso e resposta direta com todos em espera continuam.

## Testes executados

- `node --check` em todos os arquivos `.js` de `src`, `scripts` e `tests`.
- `npm test` — **158 testes, 158 aprovados, 0 falhas**:
  - Novo `tests/ab031-ragmotor-0-3.test.js` (5 testes): versão exata `0.3.0` no `package.json`, lockfile e `node_modules`, com `src/services/chat.js` sem `retrieval.debug` e usando `evidence.hasEvidence`/`evidence.strength`; sem resposta com evidência oficial sobe para o próximo candidato e sem evidência para no atual, sem `diagnostics`/`evidence` no JSON público; resposta direta funciona com todos os modelos em espera; sem resposta acolhedor em partes na ordem aprovada com Contato linkado por último; proteção oficial contra truncamento repara resposta reparável e devolve erro padronizado sem vazar texto parcial quando irrecuperável.
  - Testes anteriores ajustados para a versão `0.3.0`, para o comportamento oficial de `options`/sugestões do motor e para a remoção do wrapper de truncamento; os 153 testes anteriores seguem verdes.
- `npm run test:browser` — **OK** em desktop e celular, temas claro/escuro, incluindo chat em partes, links, contexto, fallback, limite, erro, resposta direta, base ampliada, painel e moderação.

## Limitações encontradas

- O `ragmotor@0.3.0` mudou a geração de sugestões de sem resposta (campo oficial `evidence` + sugestões melhores; `options` só aparece quando há termo semelhante útil). O chat mantém o formato acolhedor em partes e a ordem aprovada; perguntas genéricas como “Qual o preço do bolo de morango?” agora não geram sugestão de termo, apenas temas/pergunta vizinha/Contato, conforme o motor oficial.
- O sinal `evidence` é consumido internamente; não é exposto no JSON público para não vazar detalhe de recuperação, conforme a regra de discrição.
- Nenhuma publicação em produção, acesso a VPS/DNS/Caddy/Hostinger ou alteração de `.env`/chaves/grupos/modelos foi realizada.
