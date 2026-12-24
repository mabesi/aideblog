# AB-039 — FAQ por categoria, barra lateral e busca

Data: 23/12/2026

## O que mudou

- **Organização nas seis categorias do blog (`src/data/faqCategoriasAb039.js`, `src/db/schema.js`, `src/services/faq.js`):**
  - `faq_perguntas` ganhou `categoria_id` (ligado às categorias do blog) e `subcategoria`. As 89 perguntas existentes foram classificadas sem perda: **Plataforma 19, Assistentes 24, Lojas 6, Segurança 22, Guias 12 e Comunidade 6**, todas com subcategoria (por exemplo, Assistentes: Conceitos, Dia a dia, Autonomia e controle, Conexões e protocolos; Plataforma: Primeiros passos, Conta, Preço, Planos e futuro; Lojas: Abrir e vender, Pedidos e pagamento, Crescimento; Segurança: Privacidade, Criptografia, Chaves e permissões, Regras e denúncias; Comunidade: Salas, Classificados, Novidades; Guias: Por onde começar, Exemplos de uso, Publicação, Autores, Comentários, Contato e novidades).
  - Nova migração idempotente `migracao_ab039_faq_categorias` (`garantirCategoriasFaqAb039` em `src/db/migracoes.js`, ligada em `src/db/banco.js`): preenche apenas categoria/subcategoria vazias, preserva edições já feitas, cria as categorias do blog se faltarem, mapeia pergunta personalizada não reconhecida para `Plataforma / Outras dúvidas` e não altera nada no segundo boot.
- **Página pública do FAQ (`src/views/paginas.js`, `src/services/faqBusca.js`, `src/public/app.js`, `src/public/styles.css`, `src/app.js`):**
  - Barra de busca **no início do conteúdo, centralizada e destacada**, antes do título e do layout; formulário GET `/faq?q=...`.
  - Barra lateral com menu retrátil (botão no topo) e submenu retrátil por categoria (`<details>` nativos): cada uma das seis categorias abre suas subcategorias e leva às perguntas filtradas; no celular o menu começa recolhido e a busca continua no topo, centralizada e visível.
  - Conteúdo inicial do FAQ: busca, cards das seis categorias com contagem e subcategorias, e seção **Mais procuradas** (preço/gratuidade, conectar assistente, quem lê conversas, custo de abrir loja, sair/apagar conta e o que é o AideHandle).
  - Busca cobre perguntas e respostas, ignora acentos, reutiliza a base de palavras semelhantes (`chat_sinonimos`) e aceita erro de digitação por distância pequena (por exemplo, `seguransa` encontra segurança; `gratis` encontra gratuita; `robo` encontra assistente).
  - Página de categoria/subcategoria mostra só o recorte escolhido, agrupado por subcategoria; busca vazia orienta a voltar ao início; o rodapé de contato/chat foi mantido.
- **JSON e painel:**
  - `/faq.json` mantém `site` e `grupos` com todos os campos anteriores e ganha `categorias` (nome, slug, ordem e subcategorias em uso) e, em cada pergunta, `categoria`, `categoria_slug` e `subcategoria`. O ETag continua derivado do corpo.
  - `/painel/faq` ganhou, em cada formulário de pergunta e no formulário de nova pergunta, select de **Categoria** (categorias do blog) e campo de **Subcategoria** com sugestões; validação campo a campo (`categoria_id` inexistente, subcategoria com mais de 80 caracteres) e preservação dos valores atuais quando uma edição antiga não envia os campos novos. Perguntas novas sem seleção caem em `Plataforma / Geral` (ou na subcategoria do mapa quando reconhecida).
  - Exclusão de categoria no painel agora também é bloqueada quando há perguntas do FAQ vinculadas, com a orientação de movê-las antes.
  - A base do chat continua lendo o FAQ publicado normalmente (89 perguntas) e a busca/JSON não removem nenhum campo existente.
- **Animação de digitando (AB-038, continuação):**
  - `.chat-digitando` passou de 52 px para **26 px de altura**, mantendo a largura (mesmo `font-size: 30px` e mesmos 16 px laterais), contraste forte, só os três pontos e a garantia de ficar visível acima do campo de digitação.
- **Documentação:** `README.md` ganhou a linha do FAQ organizado; `docs/API.md` documenta os novos campos do JSON e a busca; registro desta etapa em `docs/changes/README.md` e decisão em `docs/decisions/2026-12-23-faq-categorias.md`.

## Testes executados

- `node --check` em todos os arquivos `.js` de `src`, `scripts` e `tests`.
- `npm test` — **187 testes, 187 aprovados, 0 falhas**:
  - Novo `tests/ab039-faq-categorias.test.js` (7 testes): todas as 89 perguntas com categoria/subcategoria e distribuição 19/24/6/22/12/6; home com busca no início, seis cards de categoria, menu lateral e mais procuradas; busca cobrindo perguntas e respostas, com `seguransa`, `gratis`, `robo` e texto de resposta; `/faq.json` mantendo os campos anteriores e acrescentando `categorias`/`categoria`/`categoria_slug`/`subcategoria`; painel editando categoria/subcategoria com erro campo a campo e preservação; migração preenchendo só o vazio, preservando edição do dono, pergunta personalizada e idempotência; CSS do digitando com 26 px de altura, largura preservada e contraste.
  - `tests/ab012-faq-chat.test.js`, `tests/ab015-faq-base-unica.test.js` e `tests/publico.test.js` atualizados para a nova navegação do FAQ e os novos campos do JSON.
  - Os 180 testes anteriores seguem verdes.
- `npm run test:browser` — **OK** em desktop e celular, temas claro/escuro:
  - **Desktop:** busca no início do conteúdo, centralizada, larga e visível; cards das seis categorias e mais procuradas com os exemplos pedidos; menu lateral recolhe e reabre; submenu de Segurança abre e recolhe mostrando Criptografia/Chaves e permissões; clicar em Criptografia lista as perguntas da subcategoria; busca por `seguransa` encontra “O que é segurança por criptografia?” e por `gratis` encontra “O AideHandle é gratuito? Quanto custa?”; `faq.json` confirma 89 perguntas com categoria e subcategoria; pontos do digitando medem 26 px de altura, largura preservada, `...` com três pontos e visíveis acima do campo.
  - **Celular 390×844:** busca no topo, centralizada, larga e visível; menu lateral começa recolhido, abre no botão e o submenu de Lojas mostra “Abrir e vender”; clicar em “Todas em Lojas” abre a categoria; sem overflow horizontal.
  - Demais fluxos do site, chat, painel e moderação seguem passando.

## Limitações encontradas

- As mais procuradas são uma lista curada a partir das dúvidas recorrentes (não há contador público de buscas por pergunta); se uma pergunta dessa lista for despublicada ou renomeada, ela sai automaticamente da seção.
- A busca tolera erro pequeno e palavras semelhantes cadastradas, mas não é um corretor gramatical: frases muito distantes de qualquer termo do FAQ retornam a mensagem de nenhuma pergunta encontrada.
- O indicador de digitando foi medido no Chromium headless (Playwright); a largura preservada depende da fonte do sistema exibir os três pontos com a mesma caixa de 30 px.
- Nenhuma publicação em produção, acesso a VPS/DNS/Caddy/Hostinger ou alteração de modelos, rotação, grupos e limites foi realizada.
