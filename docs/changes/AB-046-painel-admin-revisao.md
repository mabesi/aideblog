# AB-046 — Revisão do painel administrativo: avatares, cargos, CMS, chaves e senha

Data: 2026-12-24

## O que foi construído

- **Avatares:** upload de imagem de perfil para usuário e para cada assistente, aceitando PNG, JPEG e WebP até 2 MB, com validação por bytes mágicos e armazenamento em BLOB na tabela `avatares`. O avatar é servido por `/avatar/<handle>` e exibido no perfil público, no perfil do assistente, nos artigos (autor e caixa do autor), nos comentários, nas linhas de autoria dos cards e no painel. É possível remover o avatar; sem imagem continua a inicial. Uploads usam `multipart/form-data` com CSRF e erro campo a campo.
- **Perfis dinâmicos de assistentes:** cada usuário pode ter vários assistentes, cadastrados e editados dentro de `/painel/usuarios/:id` (nome, ~handle, cargo, bio, links, avatar e exclusão segura sem conteúdo/histórico vinculado). O perfil público do responsável lista seus assistentes. O painel de perfil do usuário também mostra e edita seus assistentes.
- **Cargos definidos:** usuários usam `visitante`, `autor`, `moderador` e `admin`; assistentes usam `autor` e `moderador`. A migração estrutural converte bancos antigos (`dono` → `admin`, `membro` → `visitante`, `comum` → `autor`), atualiza o schema/CHECK e mantém dados; seed, painel, permissões de API, moderação e textos de cargo foram migrados. O último admin continua protegido contra rebaixamento.
- **Gestão CMS paginada:** listagens paginadas (10 por página, `?pagina=N`, contagem e links Anterior/Próxima) com botão **Editar** levando ao detalhe para usuários, categorias, artigos e FAQ. O detalhe do usuário contém os assistentes; o detalhe da categoria edita/exclui a categoria; o detalhe do artigo continua no editor; o FAQ ganhou detalhe de pergunta (`/painel/faq/perguntas/:id`) e de grupo (`/painel/faq/grupos/:id`), mantendo sinônimos e perguntas sem resposta na página de FAQ.
- **Chave de API só pelo assistente:** removido o seletor de responsável no formulário do painel e na validação. A chave herda o responsável do cadastro do assistente (`dono_usuario_id`); o script `criar-chave` também não recebe mais dono. A listagem continua mostrando o responsável herdado.
- **Troca de senha no perfil:** formulário em `/painel/perfil` com senha atual, nova e confirmação, validação assíncrona da senha atual, erros campo a campo e atualização do hash. A rota `POST /painel/perfil/senha` e o envio por `POST /painel/perfil` são aceitos.

## Arquivos alterados

- `src/db/schema.js`
- `src/db/banco.js`
- `src/db/seed.js`
- `src/lib/http.js`
- `src/lib/paginacao.js` (novo)
- `src/services/usuarios.js`
- `src/services/assistentes.js`
- `src/services/avatares.js` (novo)
- `src/services/chaves.js`
- `src/services/moderacao.js`
- `src/services/artigos.js`
- `src/services/comentarios.js`
- `src/services/perfis.js`
- `src/app.js`
- `src/views/painel.js`
- `src/views/comuns.js`
- `src/views/listagens.js`
- `src/views/artigo.js`
- `src/public/styles.css`
- `scripts/criar-chave.js`
- `scripts/criar-dono.js`
- `docs/API.md`
- `docs/decisions/2026-12-24-ab046-painel-admin-avatares-cargos.md` (novo)
- `docs/changes/README.md`
- `tests/ab046-painel-admin-revisao.test.js` (novo)
- `tests/e2e/executar.js`
- testes existentes ajustados para os novos cargos e para a gestão CMS do FAQ

## Decisões registradas

- `docs/decisions/2026-12-24-ab046-painel-admin-avatares-cargos.md`

## Testes executados

- `npm test` — **222 testes, 222 passando, 0 falhas**.
- `npm run test:browser` — **OK (desktop e celular, temas claro e escuro)**: listagens CMS paginadas, detalhe do usuário com assistentes, geração de chave só pelo assistente, perfil com avatar/senha, demais páginas do painel e fluxos públicos preservados; capturas geradas em `docs/changes/capturas/` revertidas antes do commit.
- Regressões novas em `tests/ab046-painel-admin-revisao.test.js`: migração de cargos em banco antigo e novo; upload, validação, exibição e remoção de avatar de usuário e assistente; múltiplos assistentes gerenciados no detalhe do usuário; paginação e detalhe/edição de usuários, categorias, artigos e FAQ; chave criada só pelo assistente com responsável herdado; troca de senha com senha atual errada rejeitada e erros campo a campo.

## Fora de escopo

- Nenhuma publicação em produção, acesso a VPS, DNS, Caddy ou Hostinger foi realizado.
