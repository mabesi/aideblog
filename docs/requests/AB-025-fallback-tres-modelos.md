# AB-025 — Fallback de três modelos no chat do AideBlog

Status: approved (substituída pela AB-026)
Data da decisão: 2026-12-23
Substituída por: AB-026 (rotação entre grupos de provedores e modelos)

## Objetivo

Configurar três modelos para o chat do AideBlog, na ordem escolhida pelo dono:
dois modelos gratuitos primeiro e um modelo pago barato por último, dentro da
cota do plano dele. Se um modelo gratuito bloquear por limite/cota, o chat
tenta o próximo; o pago só é usado quando os gratuitos anteriores bloquearem.

Motivo: em 23/12/2026 o SubQ Savant 1.4 Free atingiu o limite do provedor
durante a bateria de testes. A resposta direta da base continuou funcionando,
mas perguntas que precisavam do modelo ficaram esperando a cota liberar.

## Configuração

Variáveis de ambiente do servidor:

```text
MODEL_PROVIDER=opencode-go
MODEL_API_KEY=<chave colocada pelo dono direto no servidor>
MODEL_BASE_URL=https://opencode.ai/inference/go/openai/v1
MODEL_NAME_1=<primeiro modelo free>
MODEL_NAME_2=<segundo modelo free>
MODEL_NAME_3=<modelo pago barato>
```

Regras:

- `MODEL_NAME_1`, `MODEL_NAME_2` e `MODEL_NAME_3` definem a ordem de tentativa.
- Valores vazios são ignorados, preservando a ordem dos preenchidos.
- Nomes repetidos são deduplicados, preservando a primeira ocorrência.
- Compatibilidade: sem nenhum `MODEL_NAME_N`, `MODEL_NAME` continua valendo
  como modelo único. Com `MODEL_NAME_N` presente, ele manda e `MODEL_NAME`
  não entra como quarto modelo.
- Provedor, chave e URL base são os mesmos para os três nesta etapa. Não criar
  chave por modelo nem colocar chave em código, documento, teste ou chat.
- Nenhum nome de modelo fica fixo no código. O dono troca os três pelo
  ambiente, sem novo deploy de código.
- Timeout, temperatura e demais parâmetros atuais do modelo são preservados,
  salvo ajuste já existente por ambiente.

## Comportamento

1. Resposta direta da base continua sem chamar modelo nenhum.
2. Quando o ragmotor decidir chamar modelo, tentar `MODEL_NAME_1`.
3. Só cair para o próximo modelo em erro de limite/cota do provedor
   (`tipo: "quota"` / HTTP 429 do provedor), incluindo espera informada.
4. Não fazer fallback em:
   - resposta válida do modelo, inclusive `SEM_RESPOSTA`;
   - sem resposta da base;
   - erro de configuração/autenticação;
   - pergunta inválida ou limite interno do blog;
   - erro temporário genérico, salvo se ele for classificado pelo ragmotor
     como cota. Erro temporário continua com o comportamento atual de
     tentar de novo, sem gastar o modelo pago por falha passageira.
5. Se os três bloquearem por cota, devolver o erro padronizado atual de
   limite do provedor, com a espera informada pelo último modelo tentado ou,
   se ele não informar, a menor espera conhecida entre os tentados.
6. A resposta ao visitante não revela qual modelo respondeu, quantos foram
   tentados, nome de provedor nem detalhe interno. `fonte: "model"` continua
   igual.
7. Log interno mínimo pode registrar apenas a posição tentada/usada
   (`modelo 1`, `modelo 2`, `modelo 3`) e o tipo do erro, sem chave, sem
   pergunta completa e sem resposta completa.
8. Contexto anterior, links separados, sem resposta guardada com origem
   `blog`, regras de redação e limite interno por visitante permanecem iguais.
9. Uma pergunta conta uma vez no limite interno do blog, mesmo se houver
   fallback entre modelos.

## Implementação esperada

- `src/config.js`: ler `MODEL_NAME_1..3`, aplicar regras de vazio/dedupe/
  compatibilidade e expor a lista ordenada de modelos para o serviço de chat.
- `src/services/chat.js`: manter uma instância do ragmotor por modelo
  configurado, todas com a mesma base, termos, sinônimos, regras, contato e
  provedor/chave/URL; muda só o nome do modelo.
- Atualização de base: quando FAQ/artigos mudarem, aplicar `updateBase` em
  todas as instâncias; se uma falhar ao preparar, manter a base anterior
  naquela instância e registrar log mínimo, sem derrubar o chat.
- Mudança de sinônimos continua reconfigurando as instâncias, como hoje.
- Assinatura de cache inclui a lista ordenada de modelos e hash da chave,
  nunca a chave em texto.
- Não alterar o pacote ragmotor nesta etapa. Fallback é responsabilidade do
  sistema dono, que é quem escolhe provedor, modelos e ordem.
- Não publicar em produção nesta etapa. Publicação é aprovação separada do
  dono, depois que ele preencher os três nomes no servidor.

## Testes

Adicionar `tests/ab025-fallback-modelos.test.js` cobrindo, com servidor/modelo
falso local e sem chave real:

- três nomes configurados na ordem, vazios ignorados e duplicados removidos;
- compatibilidade com `MODEL_NAME` único quando não há `MODEL_NAME_N`;
- primeiro modelo responde: segundo e terceiro não são chamados;
- primeiro bloqueia por cota e segundo responde: terceiro pago não é chamado;
- primeiro e segundo bloqueiam por cota e terceiro responde;
- os três bloqueiam por cota: erro padronizado de limite do provedor com
  espera, sem revelar modelo/provedor ao visitante;
- `SEM_RESPOSTA` do primeiro não chama o segundo;
- erro de configuração/autenticação não chama o próximo;
- resposta direta da base não chama modelo nenhum;
- pergunta conta uma vez no limite interno mesmo com fallback;
- edição de FAQ/artigo atualiza a base das instâncias sem reiniciar servidor;
- nenhum nome de modelo real nem chave aparece no repositório.

Rodar suíte completa e teste de navegador existente.

## Registro

Registrar em `docs/changes/AB-025-fallback-tres-modelos.md`: variáveis novas,
ordem de fallback, quando cai para o próximo, quando não cai, testes e
limites conhecidos. Atualizar README/API somente onde a configuração pública
mudar, sem citar chave nem modelo escolhido pelo dono.

## Fora do escopo

- Escolher os modelos pelo dono ou preencher nome/chave no servidor.
- Publicar em produção.
- Fallback entre provedores diferentes ou chaves diferentes.
- Alterar o pacote ragmotor.
- Mudar limite interno do blog, base, regras de redação ou layout.

## Critérios de aceite

- Com três nomes no ambiente, a ordem free, free, pago é respeitada.
- Pago só é chamado após bloqueio por cota dos anteriores.
- Erros que não são cota não gastam o próximo modelo.
- Visitante não vê nome de modelo/provedor nem detalhe interno.
- Suíte completa e navegador verdes, sem provedor/chave reais nos testes.
- Etapa registrada em `docs/changes/AB-025-fallback-tres-modelos.md`.
