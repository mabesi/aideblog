# AB-024 — Atualizar o chat do AideBlog para ragmotor 0.2.0

Data: 23/12/2026

## O que mudou

- **Dependência fixa:** `package.json` e `package-lock.json` fixam `ragmotor` em `0.2.0` exato; continua sendo a única dependência de execução. Nenhuma alteração foi feita no pacote do motor.
- **Base no formato 0.2.0:** cada item de FAQ continua com `id` estável (`faq-<id>`), pergunta, resposta, tópico, links e tema; os artigos publicados com `incluir_no_chat` continuam documentos soltos com `id` estável (`artigo-<id>`), título e Markdown puro.
- **Aliases determinísticos (até 20 por item):** derivados do texto publicado e dos termos/sinônimos cadastrados:
  - em perguntas de definição (`O que é...`, `O que são...`, `O que significa...`, `Quem é...`, `Como funciona...`, `Para que serve...`), o assunto sem artigo inicial vira alias (ex.: `assistente de ia`, `aidehandle`) e também a forma `O que é <assunto>`;
  - para cada termo canônico com sinônimos (padrões `assistente → robô/robo/bot/chatbot`, `gratuito → grátis/gratis` e vínculos do painel), são geradas variantes reais trocando o termo pelo sinônimo na frase (ex.: `O que é um robô de IA?`) e, em perguntas de definição, a forma curta `O que é <sinônimo>` (ex.: `O que é robô`, `O que é trem`);
  - títulos de artigos também ganham variantes com os sinônimos aplicáveis.
  - Valores vazios são ignorados e a deduplicação é feita após normalização (sem acentos, maiúsculas, pontuação e espaços repetidos), respeitando o limite de 20 do motor.
- **Keywords determinísticas (até 30 por item):** são apenas termos curtos e não o texto da resposta. Para cada FAQ entram os termos do produto, termos canônicos de sinônimos e valores de sinônimos que aparecem no texto publicado da resposta (com fallback para tokens da pergunta quando nenhum termo do produto aparece); para cada artigo entram os termos do produto/sinônimos presentes no título e no texto, mais os tokens do título. Tudo é deduplicado após normalização, ignorando vazios e respeitando o limite de 30 do motor.
- **Atualização sem reiniciar:** quando só o conteúdo publicado (FAQ, artigos) muda, a assinatura da base muda e `obterMotorChat` chama `motor.updateBase(novaBase)`, preservando a mesma instância do motor, modelo, provedor, chave, termos, sinônimos, regras e contato. Se a base nova falhar ao ser preparada, o erro é registrado no log do servidor e a base anterior continua ativa. Mudanças de sinônimos do painel exigem reconfigurar a instância do motor porque o léxico do `ragmotor` é criado na construção; depois disso a base é remontada normalmente.
- **Ajuste de `retrieval`:** a única configuração pública ajustada foi `retrieval: { directMarginRatio: 1.02, directMarginDelta: 0.02 }` (padrão do motor: 1.09 e 0.25). Motivo: com aliases/keywords derivados, os termos únicos com erro continuam com decisão direta apertada pelo motor (`aidhande`/`andehandle` margem ~1.03; `coneçao` margem ~1.028); o ajuste mantém esses casos direto sem chamar o modelo, enquanto perguntas sem relação continuam barradas por cobertura/score/margem (ex.: `qual o preço do bolo de morango?` tem razão ~1.008 e continua sem resposta; `lasanha`, `xilofone`, `futebol` continuam sem resposta). Nenhum outro parâmetro foi afrouxado.
- **Comportamento preservado:** resposta direta da base sem modelo, modelo só quando o motor decide, configuração de provedor/modelo/chave por ambiente, contexto anterior apenas no navegador, saída limpa com `links` separados e domínios conhecidos, sem resposta guardando origem `blog` com opções/temas/Contato, erros padronizados de cota/temporário/configuração, regras de redação (conecta assistente existente, sem garantia absoluta, jargão traduzido, links pelo nome, nível, `~handle`/`@user`) e limite interno padrão 8/10 configurável.

## Testes executados

- `node --check` em todos os arquivos `.js` de `src` e `tests`.
- `npm test` — **110 testes, 110 aprovados, 0 falhas**:
  - `tests/ab024-ragmotor-0-2-0.test.js` (4 testes): dependência `0.2.0` exata e única; aliases/keywords determinísticos, deduplicados, não vazios quando há termos, dentro de 20/30, presentes no FAQ/artigo e sem segredo; `aidhande`, `andehandle`, `coneçao`, `conetar`, `o que é robo`, `o que é grátis` e sinônimo novo do painel respondendo direto sem chamar o modelo; edição de FAQ e artigo usando `updateBase` no mesmo motor, mudança de sinônimo reconfigurando a base, falha simulada de `updateBase` mantendo a base anterior, pergunta sem relação continua sem resposta com origem `blog`, ambígua pelo AideHandle e blog respondido como blog.
  - `tests/ab023-ragmotor.test.js` ajustado para fixar `0.2.0`; testes de chat/FAQ/links/contexto/limites/erros e demais suítes continuam verdes.
- `npm run test:browser` — OK em desktop e celular, temas escuro e claro, com resposta direta, links, erro/retry, fallback, ambígua/blog, contexto, limite e demais fluxos sem regressões.
- Nenhum teste usa provedor real nem chave real; todos usam servidor/modelo falso local ou resposta direta da base.

## Limites conhecidos

- Os aliases/keywords são derivados de correspondência exata de termos/sinônimos no conteúdo publicado; variações verbais mais distantes continuam dependendo do reconhecimento de similaridade/stem do motor ou do modelo. Ex.: `como conecta o asistente` é reconhecida e respondida direto da base pelo item mais bem pontuado, enquanto `conetar` (erro do termo) leva ao guia de conexão.
- Alterar sinônimos no painel recria a instância do motor (para atualizar o léxico), não usando `updateBase`; `updateBase` é usado para mudanças de FAQ e artigos.
- Avisos de termo inconsistente do motor continuam apenas no log do servidor, sem exposição ao visitante.
