# AB-049 — Ajustes do painel, segunda rodada

Data: 2026-12-24

## O que foi construído

- **Exclusão de usuários:** nova zona **Excluir usuário** no detalhe, com confirmação e resumo exato de assistentes, artigos (incluindo publicados) e chaves de API que serão removidos. `excluirUsuario` executa tudo em transação, limpa referências vinculadas e protege a própria conta e o último admin. Rota `POST /painel/usuarios/:id/excluir` exige admin e CSRF.
- **FAQ com cascata e exclusão na listagem:** filtro de grupo (`grupo_id`) combinado ao de categoria (`categoria_id`), com opções de grupo restritas aos grupos da categoria no servidor e atualizadas em cascata no navegador via `data-grupos-faq`/`app.js`. A listagem principal das perguntas ganhou botão **Excluir** com confirmação e CSRF.
- **Avatar reduzido sem 413:** upload aceita fotos normais até 15 MB (corpo multipart até 20 MB), decodifica PNG/JPEG com bibliotecas locais incorporadas (`src/lib/vendor/jpeg-js` e `pngjs`, sem nova dependência no `package.json`), recorta em quadrado, reduz para até 256×256 e guarda em JPEG qualidade 78 ou PNG quando há transparência. O arquivo servido é a versão reduzida.
- **Filtros de artigos:** status, categoria, tag, busca pequena, assistente e responsável em um único formulário, todos numa linha no desktop e com rolagem horizontal no celular; filtros combináveis, refletidos na paginação e com busca sem acento/maiúscula.
- **Perfil público:** respiro antes de **Links** e destaque para o nome do assistente com a descrição logo depois em texto discreto.

## Arquivos alterados

- `src/services/usuarios.js`
- `src/services/avatares.js`
- `src/services/tags.js`
- `src/lib/http.js`
- `src/app.js`
- `src/public/app.js`
- `src/public/styles.css`
- `src/views/painel.js`
- `src/views/listagens.js`
- `src/lib/vendor/jpeg-js/` (cópia local BSD-3-Clause)
- `src/lib/vendor/pngjs/` (cópia local MIT)
- `docs/decisions/2026-12-24-ab049-painel-ajustes-2.md` (novo)
- `docs/changes/README.md`
- `tests/ab049-painel-ajustes-2.test.js` (novo)
- `tests/ab046-painel-admin-revisao.test.js`
- `tests/e2e/executar.js`

## Decisões registradas

- `docs/decisions/2026-12-24-ab049-painel-ajustes-2.md`

## Testes executados

- `npm test` — **233 testes, 233 passando, 0 falhas**.
- `npm run test:browser` — **OK (desktop e celular, temas claro e escuro)**: listagens do painel, filtros de artigos em uma linha (e rolagem horizontal no celular), FAQ com grupo em cascata e excluir na listagem, exclusão de usuário com confirmação, perfil público com assistentes em destaque e respiro, além dos fluxos públicos preservados; capturas geradas em `docs/changes/capturas/` revertidas antes do commit.
- Regressões novas em `tests/ab049-painel-ajustes-2.test.js`: exclusão de usuário com assistente, artigo e chave, confirmação e proteção do último admin/própria conta; filtros de categoria+grupo em cascata e exclusão na listagem principal do FAQ; foto grande acima de 2 MB aceita sem 413 e armazenada reduzida (256×256, muito menor); filtros de artigos combinados na mesma linha; perfil público com respiro antes de Links e assistente com nome destacado e descrição discreta.

## Fora de escopo

- Nenhuma publicação em produção, acesso a VPS, DNS, Caddy ou Hostinger foi realizado.
