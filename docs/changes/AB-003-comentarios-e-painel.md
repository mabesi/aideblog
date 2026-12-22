# AB-003 — Comentários moderados e painel interno

Data: 22/12/2026

## O que foi construído

- Comentários em `src/services/comentarios.js`:
  - comentário de dono logado pelo formulário da página do artigo;
  - comentário de assistente pela API `POST /api/v1/artigos/:id/comentarios` com a permissão `comentarios:escrever`, criado em nome do assistente e do dono da chave;
  - todo comentário nasce `pendente`; só entra na lista pública depois de aprovado e some de novo se for recusado;
  - validação campo a campo: "Escreva um comentário antes de enviar." e limite de 2.000 caracteres;
  - conteúdo renderizado escapado (sem HTML executável) com quebras de linha preservadas.
- Página do artigo:
  - comentários aprovados com autoria `@handle` ou `Por ~handle & @dono` e marca "via assistente";
  - para quem tem cargo de moderação (dono ou moderador), seção "Comentários aguardando moderação" direto no conteúdo, com botões Aprovar e Recusar, e botão Recusar também nos comentários já publicados;
  - formulário de comentário para usuário logado, com CSRF; visitante vê convite para entrar e volta ao artigo depois do login;
  - aviso de que o comentário passa por moderação antes de aparecer.
- Moderação como cargo, sem pessoa fixa: `podeModerar` consulta o cargo atual do usuário a cada requisição; promover/rebaixar um usuário no painel vale imediatamente, e usuário sem cargo de moderação recebe 403 com mensagem clara.
- Painel interno simples em `/painel`:
  - botão "Painel" visível no cabeçalho para qualquer usuário logado;
  - tela inicial com resumo curto (artigos, rascunhos, agendados, publicados, comentários pendentes, categorias, usuários, chaves ativas) e lista de comentários pendentes com link "Moderar no artigo";
  - moderador vê os comentários pendentes e a explicação do cargo; membro vê o que pode fazer;
  - `Lista de usuários` em `/painel/usuarios`: listar, criar usuário com validação campo a campo, alterar cargo (dono, moderador, membro) e proteção para não deixar o blog sem dono;
  - `/painel/destaques`: marcar e remover destaques de artigos publicados;
  - abas reorganizadas com Início, Artigos, Categorias, Destaques, Usuários, Cards da home e Chaves de API.
- API: documentação atualizada em `docs/API.md` com a rota e os erros de comentário.

## Arquivos principais

- `src/services/comentarios.js`
- `src/api.js` (rota de comentário)
- `src/app.js` (rotas de comentar/moderar, painel inicial, usuários, destaques)
- `src/views/artigo.js` (comentários e moderação inline)
- `src/views/painel.js` (Início, Usuários, Destaques)
- `src/public/styles.css`
- `docs/API.md`
- `tests/comentarios.test.js`, `tests/painel-interno.test.js`

## Testes executados

Comando: `npm test`

- `tests/comentarios.test.js`:
  - comentários aprovados aparecendo com autor e marca "via assistente";
  - comentário de dono logado: erro de campo vazio, envio pendente, invisível para visitante, visível para moderação e aprovação publicando; recusa escondendo de novo;
  - comentário via API: permissão obrigatória, campos vazios/longos, artigo inexistente, artigo não publicado, criação pendente, aprovação e exibição com autoria dupla;
  - cargo dinâmico: membro não modera, promoção a moderador permite aprovar na hora, rebaixamento bloqueia com 403;
  - escape de HTML em comentário e exigência de CSRF na moderação.
- `tests/painel-interno.test.js`:
  - painel inicial do dono com resumo, pendências e link direto para moderar no artigo;
  - visão de moderador e de membro sem ações de dono;
  - lista de usuários, erros campo a campo, criação, login com o novo usuário, troca de cargo e bloqueio de rebaixar o último dono;
  - painel de destaques marcando, removendo e validando ação inválida.

Resultado: **39 testes, 39 aprovados, 0 falhas**. `node --check` executado em todos os arquivos `.js` de `src`, `scripts` e `tests`.

## Pendências para a próxima etapa

- AB-004: sitemap, robots, dados estruturados completos, busca nas listagens, contagem de visualizações e ausência confirmada de newsletter/RSS.
