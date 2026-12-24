# AB-042 — Ajustes da página FAQ

Data: 2026-12-24

## O que foi construído

- **Título único e menor:** o cabeçalho da página `/faq` agora tem apenas `<h1>Perguntas frequentes</h1>`, sem o eyebrow repetido e sem o texto de descrição abaixo. O tamanho caiu para 28px no desktop e 24px no celular.
- **Categorias mais compactas:** removidos o título e os textos descritivos da seção de categorias; removidos os temas (subcategorias) e o link "Ver perguntas de..." dos cards. Cada card pequeno mostra apenas ícone, título, contagem de perguntas e descrição em fonte menor (12,5px), com grade e espaçamentos reduzidos.
- **ACESSO RÁPIDO sozinho:** a seção de mais procuradas agora exibe somente o título `ACESSO RÁPIDO`, sem eyebrow, sem "Mais procuradas" e sem texto descritivo.
- **Pergunta fixada em primeiro:** `O que é o AideHandle?` é sempre incluída e posicionada como primeira pergunta do acesso rápido pela seleção (`selecionarMaisProcuradasFaq`) e pela ordenação da view, mesmo se a ordem da lista mudar.
- **Busca e menu lateral preservados:** formulário de busca, dica de busca, sidebar recolhível, subcategorias, visualização por categoria e busca tolerante continuam funcionando.

## Arquivos alterados

- `src/views/paginas.js` — markup do cabeçalho, cards de categoria, acesso rápido e ordenação da pergunta fixada.
- `src/services/faqBusca.js` — constante `PERGUNTA_FIXADA_FAQ` e inclusão/priorização na seleção das mais procuradas.
- `src/public/styles.css` — título menor, cards compactos, descrição em fonte menor e remoção dos estilos de temas/link dos cards.
- `tests/ab042-faq-ajustes-pagina.test.js` — novos testes de regressão da página.
- `tests/e2e/executar.js` — verificações de navegador desktop e celular para título único, cards pequenos, acesso rápido sozinho, pergunta fixada, busca e sidebar.

## Decisões registradas

- `docs/decisions/2026-12-24-faq-ajustes-pagina.md`

## Testes executados

- `npm test` — **200 testes, 200 passando, 0 falhas**.
- `npm run test:browser` — **OK** em desktop e celular, temas claro e escuro: título único e menor, cards pequenos com fonte de descrição reduzida, `ACESSO RÁPIDO` sozinho, `O que é o AideHandle?` em primeiro, busca e menu lateral funcionando, além dos fluxos anteriores de chat, artigo, login, painel e moderação.

## Fora de escopo

- Nenhuma publicação em produção, acesso a VPS, DNS, Caddy ou Hostinger foi realizado.
- Nenhuma alteração de dados do FAQ, perguntas ou respostas foi feita; somente apresentação e ordenação do acesso rápido.
