# AB-026 — Rotação entre grupos de provedores e modelos no chat

Data: 23/12/2026

> Complementada pela [AB-027 — Rotação quando o modelo disser sem resposta com evidência](./AB-027-rotacao-sem-resposta.md): `SEM_RESPOSTA` com evidência na base passa a subir para o próximo candidato.

## Formato de configuração

- Grupos numerados a partir de 1, sem limite fixo de grupos nem de modelos por grupo:
  - `MODEL_PROVIDER_G`: provedor do grupo (ex.: `openai`, `groq`, `opencode-go` etc.).
  - `MODEL_BASE_URL_G`: rota base daquele grupo, opcional, sem `/chat/completions`; barra final e sufixo de completions são normalizados.
  - `MODEL_API_KEY_G`: chave daquele grupo, somente no ambiente do servidor.
  - `MODEL_NAME_G_1..n`: modelos do grupo, ordenados pelo número da posição, do menor/mais barato declarado para o maior.
- Valores vazios/só espaços em modelos são ignorados.
- Grupo sem provedor, sem chave ou sem nenhum modelo é descartado por inteiro, sem derrubar o chat; o log interno mínimo diz apenas o número do grupo e o que faltou (`provedor`, `chave`, `modelo`), nunca o valor da chave.
- Numeração com buraco não quebra: grupos e modelos são ordenados pelo número presente.
- Repetição de mesmo provedor + mesma rota + mesmo modelo é deduplicada preservando a primeira ocorrência; mesmo modelo em provedores/rotas diferentes continua sendo candidato diferente.
- Precedência de compatibilidade:
  1. Qualquer grupo numerado válido: só os grupos numerados valem, ignorando o legado.
  2. Sem grupo numerado válido, `MODEL_PROVIDER`/`MODEL_BASE_URL`/`MODEL_API_KEY` com `MODEL_NAME_1..3` formam um único grupo (até três modelos), mantendo a AB-025 como caso de compatibilidade.
  3. Sem esses nomes numerados, `MODEL_NAME` único forma um grupo de um modelo (com a cadeia de compatibilidade já existente).
- `src/config.js` expõe `chatModelCandidates` na ordem final com `{ grupo, provedor, baseUrl, modelo }` e a chave como propriedade não enumerável de uso interno do serviço; assinatura de cache usa grupos/modelos/rotas/provedores ordenados e hash SHA-256 de cada chave, nunca a chave em texto. `chatModelNames`/`chatModelName` e os campos legados continuam para compatibilidade.

## Ordem de tentativa

- Exatamente a ordem declarada: grupo 1 modelo 1, grupo 1 modelo 2, …, grupo 2 modelo 1, …; sem inferir preço/tamanho/qualidade pelo nome e sem rodízio de carga. A cada pergunta começa-se de novo pelo menor candidato disponível (não bloqueado em espera).
- Resposta direta da base (`fonte: "direct"`) continua sendo resolvida antes de qualquer modelo, sem chamada ao provedor, inclusive quando todos os candidatos estão em espera (um observador auxiliar sem modelo responde só a base direta nesse caso).
- Uma instância do `ragmotor@0.2.0` por candidato, todas com a mesma base, termos do produto, sinônimos, regras de redação, contato e parâmetros; mudam provedor, rota, chave e modelo. A rota OpenCode Go recebe `x-opencode-session` com valor estável derivado do serviço (nunca do visitante) pelos `headers` já suportados pelo `ragmotor@0.2.0`; o pacote não foi alterado.

## Quando sobe para o próximo candidato

- Cota/limite do modelo (`tipo: "quota"`/HTTP 429) sem atribuição explícita à conta/provedor: bloqueia só aquele candidato e tenta o próximo modelo (inclusive do próximo grupo ao esgotar o grupo).
- Modelo depreciado/removido/não encontrado/não incluído na rota/plano ou recusando chamada fora do cliente do provedor: bloqueia só aquele candidato (24 h) e tenta o próximo modelo.
- Falha temporária do provedor (5xx, timeout, rede): bloqueia o candidato por 1 min e sobe para o próximo, sem repetir o mesmo candidato na mesma pergunta.
- Erro de programação do próprio blog (exceção inesperada ou resposta interna inválida do motor): registra log interno mínimo, devolve o erro padronizado e não gasta outros provedores.

## Quando pula o grupo inteiro

- Cota/limite atribuído à conta/provedor (ex.: `insufficient_quota`, conta, faturamento, créditos, organização/workspace, provedor): bloqueia o grupo por 15 min (ou pela espera informada pelo provedor) e sobe para o próximo provedor sem tentar os demais modelos do grupo com a mesma chave/rota.
- Chave inválida, autenticação recusada (401/403) ou configuração inválida do grupo (provedor desconhecido, ausência de chave/modelo etc.): bloqueia o grupo por 15 min e vai ao próximo provedor.
- Quando não é possível distinguir cota do modelo de cota do provedor, prevalece o padrão seguro de tratar como cota do candidato; se todos os modelos do grupo bloquearem em sequência, o próximo provedor é tentado naturalmente na mesma pergunta.

## Quando não sobe

- Resposta válida do modelo, inclusive `SEM_RESPOSTA` (`fonte: "model"`/`sem_resposta: true`).
- Sem resposta da base (`sem_base: true`) resolvida antes do modelo.
- Pergunta inválida (422) e limite interno do blog (429 `limite_chat`).
- Erro de programação do próprio blog.

## Esperas após bloqueio

- Em memória na entrada de cache por banco/processo, sem banco de dados e sem exposição ao visitante; reiniciar o servidor limpa tudo.
- Cota com espera informada pelo provedor: usa a espera informada (`Retry-After`/`retryAfterSeconds`).
- Cota sem espera informada: 15 minutos.
- Modelo depreciado/não incluído/recusando fora do cliente: 24 horas.
- Chave/autenticação/configuração do grupo: 15 minutos para o grupo inteiro.
- Falha temporária: 1 minuto.
- Durante a espera o candidato/grupo é pulado e o próximo é tentado direto; passada a espera, o candidato volta à posição original na ordem. A espera usa o relógio do aplicativo, permitindo teste com relógio falso.

## Resposta a todos bloqueados e discrição

- Se todos os candidatos falharem/bloquearem, devolve o erro padronizado atual: `429 limite_provedor` (`erro.tipo: "quota"`) com a menor espera conhecida entre os candidatos em cota quando houver cota; sem cota, `503 chat_indisponivel` (configuração) ou `502 assistente_indisponivel` (temporário). Se todos estiverem só em espera, usa o estado ativo em memória sem revelar nada.
- Visitante nunca recebe provedor, modelo, rota, chave, posição ou detalhe interno; `fonte: "model"` continua igual quando algum candidato responde.
- Log interno mínimo por tentativa: grupo, posição do modelo no grupo e situação/tipo do erro (`Chat: grupo G modelo N - erro quota.` etc.), sem chave, pergunta, resposta completa, provedor/modelo ou nome de rota. Avisos de configuração incompleta mostram só grupo e campo faltante.
- Uma pergunta conta uma única vez no limite interno do visitante mesmo com várias tentativas; os testes de fallback confirmam os logs `respondido` e depois `limite`.

## Atualização de base

- Edições de FAQ/artigo chamam `updateBase` em todas as instâncias dos grupos e no observador auxiliar, preservando as instâncias; falha em uma instância mantém a base anterior nela, registra log mínimo (`grupo N modelo M`/erro) e não derruba o chat.
- Mudança de sinônimos ou de configuração de grupos/modelos/rotas/chaves recria as instâncias pela assinatura de cache.

## Testes executados

- `node --check` em todos os arquivos `.js` de `src`, `scripts` e `tests`.
- `npm test` — **131 testes, 131 aprovados, 0 falhas**:
  - Novo `tests/ab026-rotacao-provedores-modelos.test.js` (13 testes): leitura de grupos/modelos na ordem com buraco, grupo incompleto ignorado com aviso sem chave e duplicado deduplicado; precedência entre grupo numerado, `MODEL_NAME_1..3` e `MODEL_NAME`; resposta direta sem modelo e primeiro candidato respondendo sem chamar outro; cota do modelo 1 subindo para o modelo 2 do mesmo grupo; modelo depreciado/não incluído/fora do cliente subindo para o próximo; cota de conta e chave inválida pulando o grupo inteiro até o próximo provedor; falha temporária subindo sem repetir candidato e respeitando 1 min; todos bloqueados com erro padronizado e menor espera conhecida sem vazar provedor/modelo/rota, com resposta direta funcionando durante a espera; candidato em espera pulado e voltando após a espera com relógio falso; `SEM_RESPOSTA`, sem resposta da base e limite interno sem chamar outro candidato; edição de FAQ/artigo atualizando `updateBase` nas quatro instâncias dos grupos; `x-opencode-session` estável e sem dado do visitante; ausência de chave/modelo fixo no código.
  - `tests/ab025-fallback-modelos.test.js` (8 testes) preservado e ajustado onde a AB-026 substituiu a regra: falha temporária agora tenta os demais candidatos e o relógio falso avança para expirar esperas entre cenários.
  - `tests/ab012-faq-chat.test.js` ajustado com avanço de relógio entre falha temporária, cota e configuração por causa das esperas em memória; restante da suíte anterior (110 testes) permanece verde.
- `npm run test:browser` — **OK** em desktop e celular, temas claro/escuro, home, categorias, logos, FAQ, chat com respostas diretas/links/contexto/fallback/limite, artigos, perfis, painel e login.

## Limites conhecidos

- Provedores/rotas/chaves/modelos reais continuam por conta do dono no ambiente do servidor; nenhum valor real foi incluído no repositório ou nos testes, e não houve publicação em produção nesta etapa.
- A classificação fina de “cota do modelo” versus “cota da conta/provedor” e de “modelo indisponível” versus erro genérico usa o tipo do erro e o texto da mensagem já sanitizada pelo `ragmotor@0.2.0`; quando ambíguo, adota o padrão de cota do candidato.
- As esperas são por processo/servidor e não são compartilhadas entre réplicas nem persistidas; reiniciar zera.
- O observador auxiliar sem modelo existe apenas para manter respostas diretas da base durante esperas; perguntas que exigem modelo continuam devolvendo o erro padronizado enquanto todos os candidatos estiverem bloqueados.
- Nenhum adaptador novo foi criado no `ragmotor`; o cabeçalho OpenCode Go usa o suporte a `headers` do adaptador OpenAI-compatível já publicado.
