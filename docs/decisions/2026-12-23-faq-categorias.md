# Decisão do FAQ por categoria, barra lateral e busca — 23/12/2026

- **Organização nas seis categorias do blog.** Cada pergunta do FAQ recebe `categoria_id` (nas categorias já editáveis do blog) e `subcategoria`, com migração idempotente que preenche só o vazio e preserva edições do dono. Perguntas personalizadas sem mapa entram em `Plataforma / Outras dúvidas`.
- **Página pública enxuta no início.** `/faq` abre com a busca centralizada antes do título e do layout, cards das seis categorias e as mais procuradas; barra lateral com menu recolhível e submenu recolhível por categoria; no celular o menu começa recolhido e a busca permanece no topo.
- **Busca reutiliza as palavras semelhantes.** A busca cobre perguntas e respostas, ignora acentos, aceita erro pequeno de digitação e consulta os vínculos de `chat_sinonimos`; o JSON continua compatível e ganha `categorias`, `categoria`, `categoria_slug` e `subcategoria`.
- **Painel com a mesma liberdade das categorias do blog.** Categoria e subcategoria são editadas por pergunta no painel, com erro campo a campo; exclusão de categoria usada pelo FAQ é bloqueada com orientação de mover as perguntas.
- **Digitando na metade da altura.** O indicador mantém a largura, o contraste e os três pontos sem texto, agora com 26 px de altura e sempre visível acima do campo.
