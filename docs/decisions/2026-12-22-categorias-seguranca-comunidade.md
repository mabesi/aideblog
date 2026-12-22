# Decisão de categorias: Segurança entra, Bastidores sai — 22/12/2026

Substitui a lista inicial de cinco categorias registrada em `2026-12-22-decisoes-do-blog.md`.

- **Categorias finais (6):** Plataforma, Assistentes, Lojas, Segurança, Guias e Comunidade.
  - **Segurança** cobre canal seguro, permissões, privacidade e confiança.
  - **Comunidade** substitui Bastidores e cobre salas, pessoas, eventos e a vida da rede.
- **Bastidores vira tag.** A categoria é removida; artigos que estavam nela são movidos para Comunidade e recebem a tag `bastidores` (sem perder as tags existentes). No conteúdo inicial, os artigos de Bastidores já nascem em Comunidade com a tag.
- **Conteúdo inicial de Segurança.** Os artigos de segurança do seed passam a nascer na categoria Segurança; em bancos antigos, a migração não reclassifica automaticamente outras categorias, apenas executa Bastidores → Comunidade conforme pedido.
- **Migração única e idempotente.** Executada em `abrirBanco` via `src/db/migracoes.js`, marcada na tabela `configuracoes` (`migracao_ab008_categorias = 1`). A marca impede que um próximo boot desfaça uma categoria Bastidores recriada manualmente pelo dono no painel, preservando a gestão livre de categorias.
- **Capas e SEO derivados do banco.** Capas padrão, menu, rodapé, home, `/categorias` e `sitemap.xml` continuam dinâmicos; apenas os textos fixos (FAQ e chamada da página de categorias) foram atualizados para refletir as seis categorias.
