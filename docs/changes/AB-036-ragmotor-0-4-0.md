# AB-036 — Atualizar o chat para ragmotor 0.4.0

Data: 23/12/2026

## Dependência instalada

- `npm install ragmotor@0.4.0 --save-exact` aplicado com a versão publicada no npm em 23/12/2026.
- `package.json` fixado em `ragmotor: "0.4.0"`.
- `package-lock.json` atualizado com `node_modules/ragmotor` em `0.4.0` e `resolved` para `https://registry.npmjs.org/ragmotor/-/ragmotor-0.4.0.tgz`.
- `node_modules/ragmotor/package.json` conferido em `0.4.0`.
- Nenhuma alteração em `.env`, chaves, grupos de provedores, modelos, rotação ou limites do chat.

## O que mudou

- **Motor atualizado para 0.4.0:** o chat passa a receber do próprio ragmotor o portão de saída limpa (identificador interno, slug, menção a base/provedor, placeholder vazio e URL/rota crua não chegam ao visitante), composição coerente entre partes, esclarecimento/sem resposta acolhedor em evidência fraca, bloqueio de menção a cota/provedor no texto da resposta, suavização de promessa absoluta criada na composição e nível da resposta seguindo o nível da pergunta.
- **Sem workaround residual no blog:** o chat continua sem `retrieval.debug`, sem leitura de diagnóstico interno e sem wrapper caseiro de truncamento; a limpeza, a composição, o portão de evidência fraca e a proteção contra corte ficam com o ragmotor 0.4.0. O blog mantém apenas o formato aprovado de resposta em partes, os links por nome de página, o diálogo da AB-035 e o ritmo visual de 4 segundos.
- **Comportamento aprovado preservado:** tom da AB-034, complemento com pergunta de diálogo da AB-035, rotação entre grupos/modelos, cooldown, limites, respostas diretas da base, sem resposta acolhedor em partes, links, acessibilidade e revelação em cards separados continuam iguais.
- **Ajuste de testes para o comportamento novo:** com o 0.4.0, pergunta de evidência fraca (como “Preço do bolo de morango?”) vira sem resposta acolhedor sem chamar o modelo; erro de configuração sem modelo passou a ser testado com pergunta que chega à rota do modelo (“Como faço um bolo de cenoura?”), preservando a regra de não guardar pergunta em erro de configuração. No navegador, o fluxo de fallback com contexto usa “Como faço um bolo de cenoura?” para continuar exercitando o prompt com contexto e o botão de revisão do painel.
- **Documentação de dependência:** `README.md` e `docs/API.md` passam a citar `ragmotor@0.4.0`.

## Testes executados

- `node --check` em todos os arquivos `.js` de `src`, `scripts` e `tests`.
- `npm test` — **173 testes, 173 aprovados, 0 falhas**:
  - Novo `tests/ab036-ragmotor-0-4-0.test.js` (4 testes):
    1. versão `0.4.0` exata em `package.json`, lockfile e `node_modules`, com `src/services/chat.js` usando `evidence` oficial e sem workaround caseiro de truncamento/diagnóstico;
    2. portão de saída limpa: texto de modelo com `qa:faq-19`, `faq-12`, slug, `chunk-abc`, “A base diz/indica”, `/painel/faq`, rota interna, `( )`, `100% seguro`/“garantido” e menção a cota/provedor é limpo ou vira sem resposta acolhedor, sem vazamento no HTML/JSON;
    3. evidência fraca (“Preço do bolo de morango?”) vira sem resposta acolhedor sem chamar o modelo, não responde tema errado e guarda a pergunta para revisão com origem `blog`;
    4. bateria local aprovada: **preço**, **custo de abrir loja** (complemento com loja personalizada, filial e exposição na vitrine + pergunta de diálogo), **revogar token**, **criptografia**, **instrução maliciosa**, **“o que é isso”** e **qual a idade mínima**, todas diretas da base, sem identificador/slug vazado, e diálogo “sim” para recursos premium preservado.
  - Testes históricos atualizados para `0.4.0` e para o novo comportamento de evidência fraca; os 169 testes anteriores seguem verdes.
- `npm run test:browser` — **OK** em desktop e celular, temas claro e escuro, com home, FAQ, chat direto, links, contexto, pergunta ambígua, blog, erro/retry, fallback, limite, painel, moderação, contato e revelação em cards de 4 segundos.

## Limitações encontradas

- Perguntas de evidência muito fraca agora recebem o sem resposta acolhedor diretamente do motor, sem chamar o modelo; é o comportamento novo do 0.4.0 (não é erro de configuração).
- Valores, prazos e detalhes de recursos pagos continuam fora da base; o 0.4.0 não inventa dados e o portão de saída limpa apenas protege o texto contra vazamento.
- Nenhuma publicação em produção, acesso a VPS/DNS/Caddy/Hostinger ou alteração de chaves/modelos/grupos/limites foi realizada.
