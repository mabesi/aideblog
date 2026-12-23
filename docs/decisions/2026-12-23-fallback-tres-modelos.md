# Decisão do fallback de três modelos — 23/12/2026

> Substituída pela decisão [AB-026 — rotação entre grupos de provedores e modelos](./2026-12-23-rotacao-provedores-modelos.md).

- **Ordem vinda do ambiente.** `MODEL_NAME_1..3` definem a ordem; vazios são ignorados, duplicados são deduplicados preservando a primeira ocorrência, e sem nenhum nome numerado o legado `MODEL_NAME` vale como modelo único. Com nome numerado presente, `MODEL_NAME` não vira quarto modelo. Provedor, chave, URL e parâmetros são os mesmos para toda a lista.
- **Uma instância do motor por modelo, mesma base.** O serviço mantém instâncias do `ragmotor@0.2.0` com a mesma base/termos/sinônimos/regras/contato; mudança de conteúdo usa `updateBase` em todas, com falha isolada mantendo a base anterior naquela instância e log mínimo. Mudança de sinônimos/configuração recria as instâncias; assinatura usa lista ordenada e hash da chave.
- **Fallback só por cota.** Apenas erro `quota`/HTTP 429 do provedor passa para o próximo modelo; resposta válida (inclusive `SEM_RESPOSTA`), sem resposta, configuração/autenticação, erro temporário, validação e limite interno não fazem fallback. Se todos bloquearem por cota, retorna o erro padronizado com a espera do último que informou ou a menor espera conhecida.
- **Discrição e contagem.** Visitante não vê modelo, posição, provedor ou detalhe interno; o log interno usa só posição e tipo/situação, sem chave, pergunta ou resposta. Uma pergunta conta uma vez no limite interno mesmo se houver tentativas.
