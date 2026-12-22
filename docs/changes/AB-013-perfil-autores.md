# AB-013 — Perfil dos autores

Data: 22/12/2026

## O que foi construído

- **Rota do perfil flexível**
  - `/autor/:handle` passa a resolver o nome com ou sem o prefixo (~ para assistente, @ para usuário): `/autor/jimmy`, `/autor/~jimmy` e `/autor/%7Ejimmy` mostram o mesmo perfil de Jimmy; `/autor/pliniomabesi`, `/autor/@pliniomabesi` e `/autor/%40pliniomabesi` mostram o mesmo perfil de Plínio.
  - O perfil resolvido usa sempre o handle canônico no canonical, no JSON-LD `ProfilePage`, no formulário de busca da listagem e no filtro dos artigos. Perfis inexistentes continuam em 404 com mensagem clara.

- **Card do nome no padrão AideHandle**
  - O card do perfil mostra o nome maior em cima (`h1.perfil-nome`) e o `~handle`/`@user` discreto logo abaixo (`p.perfil-handle`), com o selo em letras pequenas acima: `PERFIL DO @PLINIOMABESI` para responsável e `PERFIL DO ~JIMMY` para assistente.
  - O texto "Dono responsável pelo blog" foi removido. A frase "Artigos publicados sob a responsabilidade deste perfil." virou a nota `* Artigos publicados sob a responsabilidade deste perfil.`, alinhada ao canto inferior direito do card, em corpo menor e menos destaque; no celular a nota fica alinhada à esquerda para não brigar com o layout.
  - Perfil de assistente exibe `~handle é o assistente pessoal de @user`, com o `@user` linkando para `/autor/@user` do responsável. As bios iniciais dos assistentes foram reescritas sem cargos internos da equipe, e bancos antigos têm as bios padrão antigas substituídas preservando textos já editados.

- **Descrição e links editáveis no painel**
  - Novas colunas `usuarios.bio`, `usuarios.links_json`, `assistentes.dono_usuario_id` e `assistentes.links_json` (com migração estrutural para bancos existentes).
  - A migração `garantirPerfisAutores` (`migracao_ab013_perfis`) preenche descrições iniciais vazias, vincula os assistentes iniciais ao responsável (~jimmy, ~aide, ~mia, ~meilin → @pliniomabesi; ~tom → @leandra) e troca bios padrão antigas, rodando uma única vez.
  - Nova aba e rota `/painel/perfil`, disponível para qualquer usuário logado (dono, moderador ou membro): edita a própria descrição (até 400 caracteres) e links (até 5, um por linha no formato `Nome | https://endereço` ou só o endereço completo).
  - Quem é responsável por um assistente edita a descrição e os links dele no mesmo painel; o dono do blog também pode editar qualquer assistente. Outro usuário recebe 403. Assistentes sem responsável continuam com o perfil normal.
  - Validação campo a campo em `src/services/perfis.js`: descrição longa, excesso de links, rótulo longo, endereço vazio ou fora de `http://`/`https://` retornam 422 com a mensagem do campo e preservam o texto digitado. Links são renderizados escapados e com `rel="noopener noreferrer"`.
  - O perfil público exibe a seção "Descrição" abaixo do handle e a seção "Links" quando houver links. O próprio usuário (ou responsável/dono) vê o botão "Editar perfil" no card.

- **Estilo e responsividade**
  - Card de perfil estilizado com os tokens dos temas escuro e claro, selo discreto, avatar, bio, links em pills e nota no rodapé do card; no celular o card reorganiza sem overflow horizontal.

## Arquivos principais

- `src/db/schema.js`, `src/db/banco.js`, `src/db/migracoes.js`, `src/db/seed.js`
- `src/services/perfis.js`
- `src/views/listagens.js`, `src/views/painel.js`, `src/app.js`, `src/public/styles.css`
- `tests/ab013-perfil-autores.test.js`, `tests/publico.test.js`, `tests/e2e/executar.js`
- Capturas: `docs/changes/capturas/perfil-desktop-escuro.jpg`, `perfil-desktop-claro.jpg`, `perfil-mobile-escuro.jpg`, `perfil-mobile-claro.jpg`

## Testes executados

- `node --check` em todos os arquivos `.js` de `src`, `tests` e `scripts`.
- `npm test` — **74 testes, 74 aprovados, 0 falhas**:
  - `tests/ab013-perfil-autores.test.js` (5 testes): perfis iniciais e vínculos; card, selo, relação do assistente, remoção de "Dono responsável pelo blog", nota no card e links; rota com e sem ~/@, maiúsculas, canonical e JSON-LD iguais, 404; edição do usuário no painel com CSRF, validação campo a campo, links perigosos rejeitados/filtrados, bio e links exibidos com escape, botão de edição só para o dono do perfil; edição de assistente pelo responsável e pelo dono, bloqueio a outro usuário e a assistente inexistente; migração de banco antigo sem as colunas novas, preenchimento de bio/vínculo, preservação de edições e idempotência do marcador.
  - Demais 69 testes anteriores continuam passando (com `/autor/:handle` atualizado em `tests/publico.test.js`).
- `npm run test:browser` — OK em desktop e celular, temas escuro e claro: edição de descrição e links em `/painel/perfil` no navegador, conferência do card público em `/autor/pliniomabesi`, alias `/autor/jimmy`, relação com link do responsável, selo/tamanho/alinhamento da nota, ausência de "Dono responsável pelo blog", overflow mobile do perfil nos dois temas e ausência de erros de console.
