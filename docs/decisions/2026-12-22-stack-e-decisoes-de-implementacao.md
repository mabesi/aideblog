# Decisões técnicas — 22/12/2026

Complementam `2026-12-22-decisoes-do-blog.md` com escolhas de implementação da fundação.

- **Node.js ESM + HTTP nativo + `node:sqlite`, sem dependências de execução.** Mantém o projeto simples de rodar (`npm start`) e de testar (`npm test`), com banco em arquivo local por padrão (`data/aideblog.sqlite`).
- **Um único processo serve web pública, painel e API.** As rotas públicas ficam em `/`, listagens, artigo e páginas estáticas; painel em `/painel`; API em `/api/v1`; arquivos em `/estaticos`.
- **Autenticação por sessão em cookie HttpOnly + CSRF double-submit.** Senhas guardadas com `scrypt` e sal por usuário. O cargo fica no usuário (`dono`, `moderador`, `membro`) e é consultado a cada requisição, sem pessoa fixa de moderação.
- **Chaves de API separadas do login do blog.** Cada chave pertence a um assistente e a um dono, tem permissões próprias (`artigos:ler`, `artigos:escrever`, `comentarios:escrever`), é guardada só como hash SHA-256 e pode ser revogada.
- **Conteúdo em Markdown puro, renderizado no servidor com escape de HTML.** O renderer próprio cobre subtítulos, parágrafos, listas, citação, blocos de código, links, imagens e HTML literal escapado; URLs perigosas como `javascript:` são descartadas.
- **Capas padrão em SVG por categoria.** A cor e o ícone de cada categoria geram uma imagem discreta usada quando o artigo não tem `capa_url`; artigos com capa própria usam a URL informada.
- **Destaques com carrossel no card grande da home.** O card grande à esquerda gira os artigos marcados como destaque (com capa e título) e os demais espaços da primeira linha usam os artigos recentes seguintes, respeitando o desenho do mockup.
- **Datas armazenadas em ISO 8601 UTC.** A exibição pública usa datas em português; entradas de agendamento aceitam ISO 8601 pela API e `datetime-local` no painel.
- **Senha inicial do dono nunca fica fixa no código.** Na primeira execução, se `DONO_SENHA` não for informada, uma senha aleatória é gerada e mostrada uma única vez no console; `npm run criar-dono` cria ou atualiza a conta de dono em um banco existente.
