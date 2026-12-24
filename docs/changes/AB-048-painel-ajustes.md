# AB-048 — Ajustes do painel: terminologia, redes, filtro do FAQ e listagens

Data: 2026-12-24

## O que foi construído

- **Terminologia `@user` × `~handle`:** painel, cabeçalhos de tabela, labels de formulário, dicas de perfil, erros de cadastro, FAQ base e sinônimos do chat passaram a usar `@user` para pessoa (`~handle` continua exclusivo do assistente). A resposta de perfil não encontrado também orienta `@user do responsável`. Uma migração no boot atualiza `faq_perguntas` e `chat_sinonimos` de bancos antigos, trocando `@handle` por `@user`, e a base inicial/mapa de categorias foram atualizados.
- **Redes sociais:** Facebook, LinkedIn e TikTok foram adicionados às redes do blog em `REDES_CHAVES`/`REDES_INFO` com ícones SVG próprios, campos no painel, suporte a `FACEBOOK_URL`, `LINKEDIN_URL` e `TIKTOK_URL`, exibição no cabeçalho, rodapé, Contato e `sameAs` do SEO; links vazios continuam ocultos.
- **Filtro de categoria no FAQ:** a listagem paginada de perguntas do FAQ ganhou seletor de categoria (`categoria_id`, aceitando também `categoria` por slug), combinável com a busca `q`, preservando o filtro nos links de paginação e deixando a opção marcada.
- **Palavras semelhantes paginadas:** nova página `/painel/faq/sinonimos` com listagem paginada (10 por página), contagem, paginação, botão Editar e cadastro de novo vínculo; detalhe em `/painel/faq/sinonimos/:id` com edição e exclusão. A página do FAQ aponta para essa listagem e para a de perguntas sem resposta.
- **Perguntas sem resposta paginadas:** nova página `/painel/faq/sem-resposta` com listagem paginada (10 por página), contagem, paginação, aviso de retenção/privacidade e ações de revisar/limpar e excluir; os redirecionamentos de revisar/excluir voltam para essa página.

## Arquivos alterados

- `src/views/painel.js`
- `src/views/redes.js`
- `src/app.js`
- `src/services/usuarios.js`
- `src/services/chat.js`
- `src/services/configuracoes.js`
- `src/config.js`
- `src/db/banco.js`
- `src/db/migracoes.js` (mantido o histórico de migração)
- `src/data/faqInicial.js`
- `src/data/faqCategoriasAb040.js`
- `src/public/styles.css`
- `.env.example`
- `docs/API.md`
- `docs/decisions/2026-12-24-ab048-painel-terminologia-redes-faq.md` (novo)
- `docs/changes/README.md`
- `tests/ab048-painel-ajustes.test.js` (novo)
- `tests/e2e/executar.js`
- testes existentes ajustados para `@user` e para as novas páginas de palavras semelhantes e perguntas sem resposta

## Decisões registradas

- `docs/decisions/2026-12-24-ab048-painel-terminologia-redes-faq.md`

## Testes executados

- `npm test` — **228 testes, 228 passando, 0 falhas**.
- `npm run test:browser` — **OK (desktop e celular, temas claro e escuro)**: ícones públicos de Facebook, LinkedIn e TikTok, filtro de categoria do FAQ, listagens paginadas de palavras semelhantes e perguntas sem resposta, painel e demais fluxos preservados; capturas geradas em `docs/changes/capturas/` revertidas antes do commit.
- Regressões novas em `tests/ab048-painel-ajustes.test.js`: vocabulário `@user`/`~handle` no painel, público, FAQ e chat; migração de textos antigos em FAQ e sinônimos; Facebook, LinkedIn e TikTok salvos, exibidos com ícones e no `sameAs`; filtro de categoria do FAQ combinado com slug/busca; listagem paginada e detalhe de palavras semelhantes; listagem paginada de perguntas sem resposta com revisão e exclusão.

## Fora de escopo

- Nenhuma publicação em produção, acesso a VPS, DNS, Caddy ou Hostinger foi realizado.
