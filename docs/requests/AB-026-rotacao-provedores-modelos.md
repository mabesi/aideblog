# AB-026 — Rotação entre grupos de provedores e modelos no chat

Status: approved
Data da decisão: 2026-12-23
Substitui: AB-025 (fallback de três modelos em um único provedor)

## Objetivo

Preparar o chat do AideBlog para rotacionar entre vários grupos de
provedores, cada grupo com vários modelos, sempre tentando primeiro os
menores/mais baratos e subindo na ordem configurada pelo dono:

```text
provedor 1 (modelo 1, modelo 2, modelo n)
provedor 2 (modelo 1, modelo 2, modelo n)
provedor n (modelo 1, modelo 2, modelo n)
```

Motivo: modelo gratuito pode bater limite, sair do catálogo, não estar
incluído na rota do provedor ou só funcionar dentro do cliente do provedor.
O chat não pode travar no primeiro candidato: ele sobe para o próximo modelo
e, esgotado o grupo, para o próximo provedor, até um responder. Resposta
direta da base continua sem chamar modelo nenhum.

## Ordem de tentativa

- A ordem é exatamente a ordem declarada na configuração: grupo 1 modelo 1,
  grupo 1 modelo 2, ..., grupo 2 modelo 1, e assim por diante.
- O dono declara do menor/mais barato para o maior/mais caro. O sistema não
  infere preço, tamanho nem qualidade pelo nome do modelo e não reordena.
- Não é rodízio de carga: a cada pergunta, tenta-se de novo o menor
  candidato disponível. Candidato em espera por bloqueio recente é pulado
  até a espera acabar (ver "Espera após bloqueio").
- Uma pergunta conta uma vez no limite interno do blog, mesmo com várias
  tentativas entre modelos/provedores.

## Configuração

Grupos numerados a partir de 1, sem limite fixo de grupos nem de modelos
por grupo. Para cada grupo `G`:

```text
MODEL_PROVIDER_G=<provedor, ex.: opencode-go, groq, openai>
MODEL_BASE_URL_G=<URL base da rota, quando o provedor exigir>
MODEL_API_KEY_G=<chave daquele provedor, colocada pelo dono no servidor>
MODEL_NAME_G_1=<primeiro modelo do grupo, o menor/mais barato>
MODEL_NAME_G_2=<segundo modelo do grupo>
MODEL_NAME_G_n=<demais modelos, na ordem crescente>
```

Exemplo de forma, sem valores reais:

```text
MODEL_PROVIDER_1=opencode-go
MODEL_BASE_URL_1=https://opencode.ai/inference/go/openai/v1
MODEL_API_KEY_1=
MODEL_NAME_1_1=
MODEL_NAME_1_2=
MODEL_NAME_1_3=

MODEL_PROVIDER_2=groq
MODEL_BASE_URL_2=
MODEL_API_KEY_2=
MODEL_NAME_2_1=
MODEL_NAME_2_2=
```

Regras de leitura:

- Grupo sem provedor, sem nenhum modelo ou sem chave é ignorado por inteiro,
  sem derrubar o chat, com log interno mínimo dizendo qual grupo e o que
  faltou, sem valor de chave.
- Modelo vazio é ignorado, preservando a ordem dos preenchidos.
- Mesmo provedor + mesma rota + mesmo modelo repetido é deduplicado,
  preservando a primeira ocorrência. Mesmo modelo em provedores/rotas
  diferentes é candidato diferente.
- Numeração com buraco não quebra: ler todos os grupos/modelos presentes e
  ordenar pelo número.
- Compatibilidade com a configuração atual, nesta ordem de precedência:
  1. Se houver qualquer grupo numerado válido, só os grupos numerados valem.
  2. Senão, `MODEL_NAME_1..3` com `MODEL_PROVIDER`/`MODEL_BASE_URL`/
     `MODEL_API_KEY` forma um único grupo com até três modelos.
  3. Senão, `MODEL_NAME` único forma um grupo com um modelo.
- Nenhum nome de modelo, provedor ou chave fica fixo no código. O dono troca
  grupos e modelos pelo ambiente, sem novo deploy de código.
- Chave é por grupo/provedor e só existe no ambiente do servidor. Nunca em
  código, documento, teste, log, resposta ao visitante ou chat.
- Timeout e temperatura atuais são preservados, salvo ajuste por ambiente.
  Se um provedor exigir parâmetro próprio já suportado pelo ragmotor, usar o
  adaptador dele; não criar adaptador novo nesta etapa.

## Quando sobe para o próximo

Cair para o próximo candidato quando o atual não puder responder por motivo
dele, não da pergunta:

- limite/cota do modelo ou do provedor (HTTP 429 / tipo quota), incluindo
  limite de uso gratuito;
- modelo depreciado, removido, não encontrado ou não incluído na rota/plano
  daquele provedor;
- modelo recusando chamada fora do cliente do provedor;
- falha temporária do provedor (5xx, timeout, rede) após a tentativa atual,
  sem repetir o mesmo candidato na mesma pergunta.

Escopo do bloqueio:

- Modelo depreciado/não incluído/recusando fora do cliente: bloqueia só
  aquele candidato; próximo modelo do mesmo grupo ainda é tentado.
- Cota/limite que o provedor atribui à conta/provedor, chave inválida,
  autenticação recusada ou configuração do grupo inválida: pula o resto do
  grupo e sobe para o próximo provedor, sem martelar modelos do mesmo grupo
  com a mesma chave/rota.
- Quando não der para distinguir cota do modelo de cota do provedor, tratar
  como cota do candidato e tentar o próximo modelo do grupo; se o grupo
  inteiro bloquear em sequência, o próximo provedor é tentado naturalmente.

Não subir para o próximo em:

- resposta válida do modelo, inclusive `SEM_RESPOSTA`;
- sem resposta da base;
- pergunta inválida ou limite interno do blog;
- erro de programação do próprio blog. Esse erro aparece no log interno e
  devolve o erro padronizado atual, sem gastar outros provedores.

Se todos os candidatos bloquearem, devolver o erro padronizado atual de
limite/indisponibilidade do assistente, com a menor espera conhecida entre
os candidatos em cota, sem revelar provedor, modelo, rota nem detalhe
interno ao visitante. `fonte: "model"` continua igual quando algum responde.

## Espera após bloqueio

Para não martelar candidato bloqueado a cada pergunta, manter em memória,
por candidato, o instante em que ele pode ser tentado de novo:

- cota com espera informada pelo provedor: usar essa espera;
- cota sem espera informada: 15 minutos;
- modelo depreciado/não incluído/recusando fora do cliente: 24 horas, pois
  só volta se o dono trocar a configuração ou o catálogo mudar;
- chave/autenticação/configuração do grupo: 15 minutos para o grupo inteiro;
- falha temporária: 1 minuto.

Durante a espera, o candidato/grupo é pulado e o próximo é tentado direto.
Passada a espera, ele volta à posição original na ordem, ou seja, o menor
disponível volta a ser tentado primeiro. Reiniciar o servidor limpa as
esperas. Nada disso é guardado em banco nem exposto ao visitante.

## Implementação esperada

- `src/config.js`: ler grupos numerados e compatibilidade, validar e expor
  a lista ordenada de candidatos `{ grupo, provedor, baseUrl, modelo }` e a
  chave apenas para uso interno do serviço, nunca para log/resposta.
- `src/services/chat.js`: uma instância do ragmotor por candidato, todas com
  a mesma base, termos, sinônimos, regras e contato; muda só provedor, rota,
  chave e modelo.
- Atualização de base: aplicar `updateBase` em todas as instâncias; falha em
  uma mantém a base anterior nela, com log mínimo, sem derrubar o chat.
  Mudança de sinônimos reconfigura as instâncias, como hoje.
- Assinatura de cache inclui grupos/modelos/rotas ordenados e hash das
  chaves, nunca chave em texto.
- Na rota OpenCode Go, enviar o cabeçalho de sessão exigido pelo provedor
  (`x-opencode-session`) com valor estável do serviço, sem dado do visitante,
  se o adaptador do ragmotor ainda não enviar. Se o cabeçalho precisar entrar
  no ragmotor, registrar como dependência e não improvisar no blog sem
  registrar; a etapa do blog deve funcionar com o ragmotor publicado.
- Log interno mínimo por tentativa: grupo, posição do modelo no grupo e tipo
  do erro. Sem chave, sem pergunta completa, sem resposta completa e sem
  nome de modelo se isso puder vazar em tela pública; nome de modelo só em
  log de servidor.
- Não alterar o pacote ragmotor nesta etapa, salvo o cabeçalho acima se for
  indispensável e registrado. Rotação é responsabilidade do sistema dono.
- Não publicar em produção nesta etapa. Publicação é aprovação separada do
  dono, depois que ele preencher os grupos no servidor.

## Testes

Adicionar `tests/ab026-rotacao-provedores-modelos.test.js`, com provedores
falsos locais e sem chave real, cobrindo:

- leitura de vários grupos e modelos na ordem declarada, buraco de
  numeração, grupo incompleto ignorado e duplicado deduplicado;
- compatibilidade: grupos numerados vencem; sem eles, `MODEL_NAME_1..3`;
  sem eles, `MODEL_NAME` único;
- primeiro candidato responde: nenhum outro é chamado;
- modelo 1 em cota, modelo 2 do mesmo grupo responde;
- modelo depreciado/não incluído sobe para o próximo modelo;
- grupo inteiro em cota de conta/chave inválida pula para o próximo provedor
  sem tentar os demais modelos do grupo;
- falha temporária sobe para o próximo candidato sem repetir o atual;
- todos bloqueiam: erro padronizado com espera, sem revelar provedor/modelo;
- candidato em espera é pulado na pergunta seguinte e volta após a espera,
  com relógio falso no teste;
- `SEM_RESPOSTA`, sem resposta da base e limite interno não chamam outro
  candidato;
- resposta direta da base não chama modelo nenhum;
- pergunta conta uma vez no limite interno mesmo com várias tentativas;
- edição de FAQ/artigo atualiza a base de todas as instâncias;
- nenhuma chave nem nome de modelo real no repositório.

Rodar suíte completa e teste de navegador existente.

## Registro

Registrar em `docs/changes/AB-026-rotacao-provedores-modelos.md`: formato de
configuração, ordem de tentativa, quando sobe de modelo, quando pula o
grupo, esperas após bloqueio, compatibilidade, testes e limites conhecidos.
Marcar AB-025 como substituído por AB-026 onde ele for citado. Atualizar
README/API somente onde a configuração pública mudar, sem citar chave nem
modelo escolhido pelo dono.

## Fora do escopo

- Escolher provedores/modelos pelo dono ou preencher nome/chave no servidor.
- Publicar em produção.
- Rodízio de carga, balanceamento por latência/preço em tempo real ou
  consulta de catálogo/preço do provedor.
- Criar adaptador de provedor novo no ragmotor.
- Mudar limite interno do blog, base, regras de redação ou layout.

## Critérios de aceite

- Com vários grupos configurados, a tentativa segue provedor 1 modelo 1..n,
  provedor 2 modelo 1..n, sempre do menor declarado para o maior.
- Cota, modelo depreciado/não incluído e falha temporária sobem para o
  próximo; chave/cota de conta pula o grupo.
- Candidato bloqueado fica em espera e não é martelado; passada a espera,
  volta à posição original.
- Visitante não vê provedor, modelo, rota nem detalhe interno.
- Suíte completa e navegador verdes, sem provedor/chave reais nos testes.
- Etapa registrada em `docs/changes/AB-026-rotacao-provedores-modelos.md`.
