# AB-021 — Entender pergunta mal escrita

Data: 22/12/2026

## O que foi construído

- **Contexto geral e orientação no prompt**
  - `src/services/chat.js` passa a enviar ao modelo um contexto geral com os principais termos do produto: AideHandle, AideBlog, assistente de IA/chatbot/robô/bot, IA, conectar, `~handle`/`@handle`, FAQ, blog, artigo, guia, rascunho, publicação, comentário, autor, categoria, tag, loja, pedido, catálogo, salas, selos, comunidade, chave de API, escopo, revogação, MCP, criptografia, canal seguro, privacidade, WhatsApp, celular, idade, moderação, regras e termos.
  - Orientação expressa no prompt: entender a pergunta quando houver palavra semelhante aos termos citados, mesmo escrita errada, sem pontuação, com concordância trocada, frase incompleta ou em ordem incorreta; responder ao que a pessoa quis perguntar, sem corrigir a escrita dela nem comentar erros de digitação.
  - A mensagem do usuário continua chegando ao provedor exatamente como escrita; a normalização é só interna para busca e classificação.

- **Busca aproximada na base**
  - `recuperarTrechosFaq` agora compara os termos da pergunta com o vocabulário da base (FAQ e artigos publicados), com os termos principais do produto e com os vínculos de Palavras semelhantes usando distância de edição com limite proporcional ao tamanho da palavra (1 edição até 7 letras, 2 até 12, 3 acima disso).
  - Isso cobre erros de digitação comuns (`aidehandl`, `conecta`, `asistente`, `artgos`, `publico`, `inteligência`), acentos e abreviações (`oq`, `q`, `aki`, `aq`, `vc`, `tbm`, `pq`, `qnd`, `msm`), plurais/concordância (`salas fechada`, `lojas`, `chaves`, `comentários`), palavras incompletas (`conecta`, `escop`, `artgo`) e ordem trocada (a busca já é por conjunto de termos). Junções de palavras como `aide handle` viram o termo composto `aidehandle`.
  - As variações comuns de verbo (`publico/publica → publicar`, `conecto/conecta → conectar`, `comento/comenta → comentar`, `revogo/revoga → revogar`, `escrevo/escreve → escrever`, `entra/entro → entrar`) e os sinônimos do painel também são considerados.
  - A classificação de intenção (AB-020), o nível técnico e o tema acompanham a palavra errada: `oq e o aidehandl` vira plataforma/assistentes e IA; `oq eh criptografa` vira técnico/segurança e privacidade; `como publico um artgo` vira blog.
  - Palavras que não são parecidas com nada da base continuam sem trechos (`xilofonecobalto`, `carango`, `qual o preco do bolo de morango?`), preservando o fallback “não sei”.

## Arquivos principais

- `src/services/chat.js`
- `tests/ab021-entender-pergunta-mal-escrita.test.js`, `tests/ab017-chat-cobertura.test.js`
- `docs/API.md`, `README.md`

## Testes executados

- `node --check` em todos os arquivos `.js` de `src` e `tests`.
- `npm test` — **103 testes, 103 aprovados, 0 falhas**:
  - `tests/ab021-entender-pergunta-mal-escrita.test.js` (2 testes): busca aproximada com palavra errada, sem acento/pontuação, abreviações, concordância trocada, palavra incompleta e ordem incorreta; `aide handle`, `oq e o aidehandl`, `qem escreve os artgos`, `como publico um artgo`, `oq eh criptografa`, `salas fechada`, `assistente conecta como`; intenção, nível e tema acompanhando; não falsos positivos para `xilofonecobalto`, `carango` e `qual o preco do bolo de morango?`; prompt com contexto geral dos termos do produto e todas as orientações de compreensão, pergunta original preservada e respostas para typo de plataforma e de blog.
  - `tests/ab017-chat-cobertura.test.js` ajustado para excluir um vínculo cuja palavra não é parecida com a base (`bagunca`), já que `sala` agora encontra `salas` também por semelhança.
  - Demais 101 testes anteriores continuam passando.
- `npm run test:browser` — OK em desktop e celular, temas escuro e claro, com os fluxos de chat, links, contexto, pergunta ambígua, blog, erros, fallback, limite e painel sem regressões.
