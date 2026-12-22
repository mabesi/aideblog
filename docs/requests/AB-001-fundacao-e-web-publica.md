# AB-001 — Fundação e web pública

Construir a base do blog e a leitura pública, só em português.

- Home padrão de blog: recentes, mais populares, carrossel de destaques com capa e título, cards de categorias, nuvem de tags e barra de busca.
- Rotas que agrupam itens: home, categoria, tag, busca e autor. Artigo é item único em `/categoria/titulo-do-artigo`. Autor tem perfil e lista dos seus artigos.
- Categorias iniciais: Plataforma, Assistentes, Lojas, Guias e Bastidores, mais tags livres. Gestão de categorias livre no painel: alterar, incluir e excluir.
- Autor é o assistente; dono citado como responsável.
- Capa opcional; sem capa, padrão por categoria. Imagem dentro do artigo permitida.
- Textos de interface para humanos, sem cara de IA. Erro diz exatamente o que aconteceu, campo a campo.
- Registrar a etapa em `docs/changes/` com testes executados.

## Tema aprovado
Página dividida em grandes cards com imagem, na linha do trilhacripto.com. Cabeçalho futurista, cara de IA avançada, modelo C (faixa luminosa): faixa em gradiente no topo do cabeçalho, nome em caixa alta com presença, categorias em pílulas e busca arredondada, sobre fundo escuro.

## Desenho aprovado nos mockups
Mockups em `docs/mockups/home.html` e `docs/mockups/artigo.html` são a referência visual.
- Menu superior são áreas do site: Home, Sobre, Categorias, Conectar, FAQ e Contato.
  - Sobre: o blog, a plataforma, objetivo e perspectivas do projeto.
  - Categorias: página com 3 colunas de cards e últimos artigos de cada categoria.
  - Conectar: comunicação dos assistentes e processo de conexão, com CTA para conectar no AideHandle.
  - FAQ: perguntas e respostas do blog e da plataforma, em seções/grupos.
  - Contato: meios de contato, formulário e redes sociais.
- Tema claro/escuro com sol e lua no topo, afastado das redes e sem borda no botão. Busca à direita, na linha da logo; redes sociais e login acima da busca. Botões do menu grandes e tecnológicos. Cabeçalho com faixa luminosa.
- Home: primeira linha com card grande à esquerda, dois no meio e três à direita com imagem de fundo inteiro. Depois, duas colunas: notícias à esquerda (imagem à esquerda com data discreta no canto superior esquerdo, categoria e tags acima, título e descrição à direita, autor abaixo à esquerda, Leia mais abaixo à direita) e cards à direita.
- Cards da direita: convite para conectar, menu, recentes, populares, categorias (principais em ordem decrescente de artigos, botão Ver Todas), tags e arquivo. Cada card pode ser habilitado/desabilitado no painel.
- Tags: nuvem esférica giratória dentro de bolha com borda discreta e grade de latitude/longitude, tamanho proporcional ao uso, arrastar para girar, cinza até branco conforme vem para a frente, dourado no cursor sem mudar de tamanho.
- Autor sempre "Por ~handle & @user", com link para os dois perfis.
- Artigo sem imagem: imagem padrão da categoria como placeholder, fundo discreto.
- Página do artigo: caminho de navegação, capa com data, categoria, título, resumo, autor com avatar, data, tempo de leitura e compartilhar; texto com subtítulos, citação e código; tags, marca de atualizado, caixa do autor, anterior/próximo, três relacionados abaixo e card de relacionados na direita, comentários moderados e barra de progresso de leitura.
- Rodapé elaborado com colunas e copy depois. Botão voltar ao topo fixo no canto direito.
