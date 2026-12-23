# AB-027 — Rotacionar quando o modelo disser sem resposta havendo evidência na base

## Contexto

O AB-026 criou a rotação entre grupos de provedores e modelos: menores primeiro, subindo em cota, modelo indisponível, falha temporária e chave inválida. Em produção em 23/12/2026, com Groq primeiro, OpenRouter free segundo e OpenCode Go pago terceiro, apareceu um caso não coberto:

- Groq bateu cota e a rotação subiu corretamente.
- O modelo free do OpenRouter respondeu `semResposta` mesmo havendo trecho relacionado na base.
- Como sem resposta é resultado `ok`, a rotação parou nele e nunca chegou ao modelo pago, que respondia a mesma pergunta com a base.

Decisão de Plínio em 23/12/2026: rotacionar também quando o modelo disser sem resposta, desde que haja evidência na base. Pergunta realmente fora da base não deve chamar todos os candidatos à toa.

## Objetivo

Quando um candidato devolver `ok: true` com `semResposta: true` e houver evidência relacionada na base, tentar o próximo candidato na ordem declarada. Se um candidato posterior responder, entregar essa resposta. Se todos disserem sem resposta, entregar o sem resposta final uma única vez, com o comportamento atual de temas, opções e registro da pergunta sem resposta.

## Regras obrigatórias

1. A ordem declarada dos grupos e modelos do AB-026 não muda. Menores primeiro, subindo.
2. Sem resposta com evidência não coloca o candidato em cooldown. Não é erro do provedor; é limite daquele modelo naquela pergunta.
3. Sem resposta sem evidência encerra no candidato atual, sem chamar os próximos. Exemplo: pergunta sobre preço de bolo de morango não chama todos os provedores.
4. Resposta direta da base continua encerrando na hora, sem chamar modelo.
5. Cota, modelo indisponível, falha temporária e configuração continuam com as regras e cooldowns do AB-026.
6. Se um candidato disser sem resposta com evidência e o próximo bater cota, a rotação continua para o seguinte, respeitando cooldowns.
7. Se todos os candidatos disponíveis disserem sem resposta, o visitante recebe um único sem resposta acolhedor, com temas úteis e sem mencionar provedor, modelo, grupo, rotação ou evidência.
8. A pergunta sem resposta é registrada uma única vez, só no resultado final, nunca uma vez por candidato tentado.
9. Log interno continua sem chave, sem pergunta e sem texto da base. Registrar grupo, posição e situação, incluindo a subida por sem resposta com evidência de forma distinguível no log, por exemplo `sem_resposta_evidencia`.
10. Nenhum diagnóstico interno do ragmotor pode vazar para o visitante, para a resposta JSON pública ou para o HTML.

## Como detectar evidência

O ragmotor 0.2.0 já procura na base antes de chamar o modelo e expõe diagnóstico quando `retrieval.debug` está ligado: rota, candidatos principais, cobertura ponderada e tipos de termo casados.

Implementação esperada no AideBlog:

- Ligar `retrieval.debug: true` somente no uso interno do chat, mantendo `directMarginRatio: 1.02` e `directMarginDelta: 0.02`.
- Considerar que há evidência quando o resultado sem resposta trouxer diagnóstico com pelo menos um candidato principal e cobertura ponderada maior que zero.
- Se o diagnóstico estiver ausente ou sem candidato, tratar como sem evidência e não rotacionar por sem resposta.
- Remover `diagnostics` de qualquer resultado antes de montar a saída pública.
- Não alterar o pacote ragmotor neste bloco. Se a detecção acima não for suficiente nos testes, registrar a limitação no bloco de mudanças em vez de inventar heurística paralela de busca no AideBlog.

## Testes obrigatórios

Adicionar testes automatizados cobrindo, no mínimo:

1. Primeiro candidato sem resposta com evidência, segundo responde: entrega a resposta do segundo.
2. Primeiro candidato sem resposta sem evidência: não chama o segundo e entrega sem resposta.
3. Todos sem resposta com evidência: chama todos na ordem e entrega um único sem resposta final.
4. Sem resposta com evidência seguido de cota no próximo e resposta no seguinte: entrega a resposta do seguinte.
5. Pergunta sem resposta registrada uma única vez mesmo com vários candidatos tentados.
6. Diagnóstico interno não aparece na saída pública.
7. Resposta direta continua sem chamar modelo.
8. Regressão do AB-026: cota continua subindo e respeitando cooldown.

Rodar a suíte completa e registrar o total de testes verdes no bloco de mudanças.

## Fora de escopo

- Não publicar em produção. Publicação é de Jimmy e Plínio, com aprovação registrada.
- Não acessar VPS, DNS, Caddy, Hostinger nem produção.
- Não alterar `.env`, chaves, grupos ou modelos configurados.
- Não alterar o pacote ragmotor.
- Não mudar textos públicos do chat além do necessário para manter o sem resposta final atual.

## Entrega

- Código e testes no repositório `mabesi/aideblog`.
- Registro em `docs/changes/AB-027-rotacao-sem-resposta.md`, com o que mudou, testes executados e limitações encontradas.
- Atualizar `docs/changes/README.md` se esse índice listar os blocos.
