# AB-053 — Excluir artigos no gerenciador

Data: 2026-12-26

## O que foi construído

- **Exclusão de artigos no painel:** nova ação `POST /painel/artigos/:id/excluir` para admin, visível na listagem de artigos e na tela de edição/detalhe, para qualquer situação (rascunho, agendado, publicado ou recusado). Autor e moderador não veem a ação e recebem 403 na tentativa direta. A API não ganhou rota de exclusão (`DELETE /api/v1/artigos/:id` segue 405).
- **Confirmação explícita:** o diálogo de confirmação nomeia o título e o id do artigo, avisa sobre comentários/vínculos de tags e que não é possível desfazer. Cancelar mantém tudo intacto.
- **Limpeza transacional:** `excluirArtigo` remove relatos e bloqueios vinculados ao artigo/comentários, os comentários, os vínculos de tags (as tags permanecem), a capa armazenada em BLOB e o artigo. Capa armazenada ausente não impede a exclusão e é informada na mensagem. Falhas revertem a transação e apontam a etapa exata que falhou.
- **Filtros preservados:** após excluir na listagem, o redirecionamento mantém os filtros atuais (lista validada no servidor); destinos externos caem em `/painel/artigos`.
- **Fora do site:** o artigo excluído some da home, categoria, busca, sitemap, URL pública, base do chat e do painel.

## Auditoria das exclusões do painel

| Ação no painel | Confirmação antes | Mensagem ao concluir/errar |
| --- | --- | --- |
| Artigo (nova: listagem e detalhe) | Nomeia título e id; avisa comentários, tags e irreversibilidade | `Artigo “Título” (#id) excluído com N comentários e M vínculos de tags.` + estado da capa; erro aponta a etapa exata e que nada foi aplicado |
| Usuário (`/painel/usuarios/:id/excluir`) | Já nomeava o `@user` e os vínculos | Contagem exata de assistentes, artigos e chaves; erros agora nomeiam o usuário (conta própria, último admin ou não encontrado) e dizem que nada foi removido |
| Assistente (`/painel/usuarios/:id/assistentes/:id/excluir`) | Já nomeava o `~handle` e a restrição | Nomeia o `~handle`; erro de vínculo já dizia exatamente o motivo |
| Categoria (`/painel/categorias/:id/excluir`) | Nomeia a categoria; passou a citar artigos e perguntas do FAQ e irreversibilidade | Nomeia a categoria e a contagem que bloqueia; não encontrada informa que nada foi removido |
| Pergunta do FAQ (listagem e detalhe) | Era genérica; agora nomeia a pergunta e avisa que não é possível desfazer | `Pergunta #id excluída (“texto”).`; erro nomeia o id e diz que nada foi removido |
| Grupo do FAQ (detalhe) | Nomeia o grupo, avisa cascata das perguntas e irreversibilidade | `Grupo “nome” excluído.`; erro nomeia o id e diz que nada foi removido |
| Vínculo de palavra semelhante (detalhe) | Nomeia `“sinônimo” → “termo”` e avisa que não é possível desfazer | `Vínculo “sinônimo” → “termo” excluído.`; erro nomeia o id e diz que nada foi removido |
| Pergunta sem resposta — Excluir | Era genérica; agora nomeia a pergunta (e a quantidade de variações) | `Pergunta sem resposta “texto” excluída.` ou `Perguntas sem resposta excluídas: “texto” e mais N variações.`; seleção vazia/inexistente informa que nada foi excluído |
| Pergunta sem resposta — Já revisada (limpar) | Não tinha; agora nomeia a pergunta e avisa que não é possível desfazer | Contagem e nome da pergunta revisada limpa |
| Revogação de chave de API | Já nomeava a chave e o efeito 401 | Agora nomeia a chave revogada; erro de chave já revogada nomeia a chave e a data, e informa que nada foi alterado |
| Remover avatar (perfil e detalhe do usuário) | Não tinha; agora nomeia o `@user` e avisa que o perfil volta às iniciais | `Avatar de @user removido.` ou informa que não estava cadastrado e nada foi removido |

Itens auditados sem ação de exclusão no painel: tags (não há exclusão de tag; só vínculos saem com o artigo), comentários (moderação só altera situação para recusado; não há botão de excluir), redes sociais e cards (só salvamento) e “Remover destaque” (alternância de destaque, não exclusão). A rota de avatar de assistente não expõe formulário de remoção no painel.

## Arquivos alterados

- `src/services/artigos.js`
- `src/services/usuarios.js`
- `src/services/categorias.js`
- `src/services/faq.js`
- `src/services/sinonimos.js`
- `src/services/chaves.js`
- `src/app.js`
- `src/views/painel.js`
- `tests/ab053-excluir-artigos.test.js` (novo)
- `tests/e2e/executar.js`
- `docs/changes/README.md`
- `docs/decisions/2026-12-26-ab053-exclusao-artigos.md` (novo)

## Testes executados

- `npm test` — **244 testes, 244 passando, 0 falhas**.
- `npm run test:browser` — **OK (desktop e celular, temas claro e escuro)**: exclusão de artigo na listagem com cancelar/confirmar e filtros preservados, exclusão no detalhe e cancelamento das confirmações de categoria, pergunta/grupo/sinônimo do FAQ, pergunta sem resposta (excluir e revisar), usuário, assistente, chave de API e avatar; as capturas geradas em `docs/changes/capturas/` foram revertidas/removidas antes do commit.
- Regressões novas em `tests/ab053-excluir-artigos.test.js`: admin exclui rascunho, publicado e recusado com confirmação nomeando o título, limpeza de comentários/vínculos/capa, tags preservadas e retorno com filtros; artigo publicado some de home, categoria, busca, sitemap, URL, base do chat e painel; autor e moderador não excluem nem veem a ação; API sem rota de exclusão e guia sem DELETE; auditoria das confirmações e mensagens de todas as ações de exclusão; falha simulada reverte tudo e indica a etapa exata. E2E navega exclusão na listagem e no detalhe com cancelar/confirmar e audita as demais confirmações do painel.

## Fora de escopo

- Nenhuma publicação em produção, acesso a VPS, DNS, Caddy ou Hostinger foi realizado.
