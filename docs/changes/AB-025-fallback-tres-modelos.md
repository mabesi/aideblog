# AB-025 — Fallback de três modelos no chat do AideBlog

Data: 23/12/2026

> Substituída por [AB-026 — Rotação entre grupos de provedores e modelos](./AB-026-rotacao-provedores-modelos.md). A lógica de três modelos em um único provedor passou a ser o caso de compatibilidade de um grupo numerado.

## O que foi construído

- **Configuração por ambiente (`src/config.js`):**
  - `MODEL_NAME_1`, `MODEL_NAME_2`, `MODEL_NAME_3` definem a ordem de tentativa.
  - Valores vazios/só espaços são ignorados; valores repetidos são deduplicados (comparação sem diferenciar maiúsculas/minúsculas), preservando a primeira ocorrência.
  - Sem nenhum `MODEL_NAME_N` preenchido, `MODEL_NAME` continua valendo como modelo único (compatibilidade com o ambiente anterior). Com ao menos um `MODEL_NAME_N` preenchido, ele manda e `MODEL_NAME` não vira um quarto modelo.
  - `MODEL_PROVIDER`, `MODEL_API_KEY`, `MODEL_BASE_URL`, `MODEL_TIMEOUT_MS`, temperatura (`0.1`) e `maxTokens` (`700`) continuam os mesmos para todos os modelos; provedor/chave/URL nunca mudam entre posições.
  - A lista ordenada é exposta como `config.chatModelNames`; `config.chatModelName` continua sendo a primeira posição/compatibilidade.

- **Instâncias do motor (`src/services/chat.js`):**
  - É mantida uma instância do `ragmotor@0.2.0` por modelo configurado, todas com a mesma base, termos do produto, sinônimos, regras de redação, contato, provedor, chave e URL; só o nome do modelo muda.
  - A assinatura de cache inclui a lista ordenada de modelos, provedor, URL base, timeout, hash SHA-256 da chave (nunca a chave em texto), sinônimos, termos, regras e contato. Mudança de configuração/sinônimos recria as instâncias; mudança de FAQ/artigo chama `updateBase` em cada instância e preserva as instâncias existentes.
  - Se `updateBase` falhar em uma instância, as outras podem atualizar, a instância que falhou mantém a base anterior e o servidor registra apenas log mínimo (`modelo N`, tipo/nome do erro) sem derrubar o chat.
  - Avisos do motor continuam no log do servidor; nenhuma estatística ou nome de modelo vai para a resposta do visitante.

- **Ordem de fallback em `gerarRespostaChat`:**
  1. Validação e limite interno por visitante continuam antes de qualquer modelo (uma pergunta conta uma vez só, mesmo com tentativas).
  2. Resposta direta da base retorna na primeira instância sem chamar nenhum modelo.
  3. Quando o motor decide chamar modelo, tenta o primeiro nome; só há próxima tentativa em erro classificado pelo `ragmotor` como `quota` (HTTP 429/limite/cota), incluindo `retryAfterSeconds`.
  4. Não faz fallback em: resposta válida do modelo (inclusive `SEM_RESPOSTA`), `semResposta` da base, erro de configuração/autenticação, erro temporário genérico, validação (422) ou limite interno do blog (429 `limite_chat`).
  5. Se todos os modelos da lista bloquearem por cota, devolve `429 limite_provedor` (`erro.tipo: "quota"`): usa a espera informada pelo último modelo tentado; se o último não informar, usa a menor espera conhecida entre os tentados; se ninguém informar, mostra a mensagem padronizada sem tempo exato.
  6. O visitante recebe apenas o texto padrão e `fonte: "model"`/erro padronizado, sem modelo, posição, provedor ou detalhe interno. O log interno mínimo usa somente `modelo 1/2/3`, situação (`direto`, `sem_resposta`, `respondido`, `erro quota` etc.) e tipo do erro, sem chave, pergunta ou resposta completa.

## Testes executados

- `node --check` em todos os arquivos `.js` de `src` e `tests`.
- `npm test` — **118 testes, 118 aprovados, 0 falhas**:
  - `tests/ab025-fallback-modelos.test.js` (8 testes): leitura de `MODEL_NAME_1..3`, vazios/duplicados e compatibilidade com `MODEL_NAME`; resposta direta sem modelo; primeiro modelo respondendo sem chamar segundo/terceiro; `SEM_RESPOSTA` do primeiro não chamando o segundo; fallback por cota do primeiro para o segundo e só para o terceiro pago após dois bloqueios; três cotas com espera do último/minor conhecida e sem revelar modelos/provedor/chave; erro de configuração e temporário sem fallback; limite interno contado uma vez com fallback; edição de FAQ/artigo atualizando a base via `updateBase` nas três instâncias com preservação das instâncias; ausência de nomes reais/chaves fixas no código.
  - Testes anteriores (110) continuam verdes, incluindo modo `MODEL_NAME` único.
- `npm run test:browser` — OK em desktop e celular, temas escuro e claro, com todos os fluxos anteriores preservados.

## Limites conhecidos

- Fallback só por cota/limite do provedor; erros temporários (500, rede, timeout) não gastam o próximo modelo, conforme decidido.
- Provedor, chave, URL e demais parâmetros são compartilhados entre os três modelos; não há fallback entre provedores/chaves diferentes.
- O tempo de espera da última cota é informativo para o visitante (contador/cabeçalho `Retry-After`); o fallback não dorme/espera internamente, apenas tenta a próxima posição.
- Nomes de modelos reais e chaves ficam somente no ambiente do servidor; nenhum foi adicionado ao repositório, testes ou chat.
