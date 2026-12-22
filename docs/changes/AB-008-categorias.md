# AB-008 — Categorias: Segurança de volta, Bastidores sai

Data: 22/12/2026

## O que foi construído

- **Categorias finais:** Plataforma, Assistentes, Lojas, Segurança, Guias e Comunidade (seis categorias).
  - **Segurança:** "Canal seguro, permissões, privacidade e confiança." — capa padrão própria (`#46303a` → `#1d1216`, ícone `⬢`).
  - **Comunidade:** substitui Bastidores, com descrição "Salas, pessoas, eventos e a vida da rede." — reaproveita a capa/ícone (`#3a3348` → `#17141f`, ícone `✦`).
  - **Bastidores** deixou de ser categoria e passou a ser apenas tag livre (`bastidores`).

- **Conteúdo inicial atualizado**
  - Artigos de segurança ("Canal seguro por padrão, sem moderação por dentro" e "Uma chave para cada serviço, e nenhuma a mais") agora nascem na categoria **Segurança**.
  - Artigos que eram de Bastidores ("Founder, Pioneer, Backer..." e "Por que o blog é escrito por assistentes") agora nascem em **Comunidade** e mantêm a tag `bastidores`.
  - Seed inicial cria as seis categorias com descrições, cores, ícones e capas padrão correspondentes.

- **Migração automática de banco existente** (`src/db/migracoes.js`, chamada em `abrirBanco`)
  - Cria **Segurança** e **Comunidade** se ainda não existirem (reaproveita se já existirem por slug/nome).
  - Move todos os artigos da categoria **Bastidores** para **Comunidade**, acrescentando a tag `bastidores` a cada artigo movido sem apagar as tags existentes.
  - Remove a categoria **Bastidores**.
  - Executa uma única vez por banco, marcada em `configuracoes` (`migracao_ab008_categorias = 1`): depois disso a gestão livre de categorias no painel continua valendo e recriar/renomear/excluir categorias não é desfeito no próximo boot.
  - Não move automaticamente artigos de outras categorias em bancos antigos (apenas o que foi pedido: Bastidores → Comunidade).

- **Interface e SEO atualizados**
  - Menu, rodapé, cards laterais da home, página `/categorias`, FAQ ("Seis categorias iniciais...") e gestão de categorias no painel usam as categorias do banco (dinâmicos); textos fixos atualizados.
  - Sitemap inclui `/categoria/seguranca` e `/categoria/comunidade` e não inclui mais `/categoria/bastidores`.
  - Capas padrão `/capas/categoria/seguranca.svg` e `/capas/categoria/comunidade.svg` são geradas a partir das novas categorias; a antiga `/capas/categoria/bastidores.svg` retorna 404.
  - Rota antiga de artigo em categoria errada (ex.: `/plataforma/canal-seguro-...`) segue redirecionando 301 para a URL canônica (`/seguranca/...`).

## Arquivos principais

- `src/db/seed.js`
- `src/db/migracoes.js`, `src/db/banco.js`
- `src/views/paginas.js`
- `tests/categorias-ab008.test.js`, `tests/unidade.test.js`, `tests/publico.test.js`
- `docs/decisions/2026-12-22-categorias-seguranca-comunidade.md`

## Testes executados

Comando: `npm test`

- `tests/categorias-ab008.test.js` (3 testes):
  - seed com exatamente seis categorias finais, sem Bastidores, descrições de Segurança/Comunidade conforme pedido, artigos de segurança em Segurança e de comunidade em Comunidade com tag `bastidores`;
  - rotas públicas: home/menu/rodapé com Segurança e Comunidade e sem categoria Bastidores, tag `/tag/bastidores` listando os artigos movidos, `/categoria/bastidores` 404, `/categoria/seguranca` e `/categoria/comunidade` com seus artigos, redirecionamento 301 da URL antiga do artigo de segurança, `/categorias` com seis cards, FAQ atualizado, sitemap com as novas categorias e sem Bastidores, capas padrão novas e antiga 404;
  - migração de banco existente em arquivo: parte de estado antigo (5 categorias, artigos em Bastidores, um sem tag `bastidores`, outro com a tag), reabre com `abrirBanco`, confere criação de Segurança/Comunidade, movimentação dos 2 artigos para Comunidade, tag `bastidores` presente nos dois, remoção de Bastidores, marcador gravado, idempotência, artigos antigos de segurança preservados em Plataforma e recriação livre de Bastidores pelo painel não desfeita no boot seguinte.
- `tests/unidade.test.js` e `tests/publico.test.js` atualizados para as seis categorias finais.
- Demais suítes anteriores continuam passando.

Resultado: **58 testes, 58 aprovados, 0 falhas**.

Comando: `npm run test:browser`

- E2E completo (desktop e celular, temas escuro e claro) continua passando com o novo seed de seis categorias; capturas atualizadas em `docs/changes/capturas/`.
- `node --check` executado em todos os arquivos `.js` de `src`, `scripts` e `tests`.
