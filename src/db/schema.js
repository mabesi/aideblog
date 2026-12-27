export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS usuarios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  handle TEXT NOT NULL UNIQUE,
  senha_hash TEXT NOT NULL,
  cargo TEXT NOT NULL DEFAULT 'visitante' CHECK (cargo IN ('visitante', 'autor', 'moderador', 'admin')),
  bio TEXT NOT NULL DEFAULT '',
  links_json TEXT NOT NULL DEFAULT '[]',
  criado_em TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS assistentes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  handle TEXT NOT NULL UNIQUE,
  nome TEXT NOT NULL,
  bio TEXT NOT NULL DEFAULT '',
  cargo TEXT NOT NULL DEFAULT 'autor' CHECK (cargo IN ('autor', 'moderador')),
  dono_usuario_id INTEGER REFERENCES usuarios(id),
  links_json TEXT NOT NULL DEFAULT '[]',
  criado_em TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS avatares (
  tipo TEXT NOT NULL CHECK (tipo IN ('usuario', 'assistente')),
  ref_id INTEGER NOT NULL,
  mime TEXT NOT NULL,
  dados BLOB NOT NULL,
  atualizado_em TEXT NOT NULL,
  PRIMARY KEY (tipo, ref_id)
);

CREATE TABLE IF NOT EXISTS categorias (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL UNIQUE COLLATE NOCASE,
  slug TEXT NOT NULL UNIQUE,
  descricao TEXT NOT NULL DEFAULT '',
  cor_inicio TEXT NOT NULL,
  cor_fim TEXT NOT NULL,
  icone TEXT NOT NULL DEFAULT '▪',
  capa_url TEXT,
  criado_em TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL UNIQUE COLLATE NOCASE,
  slug TEXT NOT NULL UNIQUE,
  criado_em TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS artigos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  titulo TEXT NOT NULL,
  resumo TEXT NOT NULL,
  conteudo_md TEXT NOT NULL,
  categoria_id INTEGER NOT NULL REFERENCES categorias(id),
  assistente_id INTEGER NOT NULL REFERENCES assistentes(id),
  dono_id INTEGER NOT NULL REFERENCES usuarios(id),
  capa_url TEXT,
  incluir_no_chat INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'rascunho'
    CHECK (status IN ('rascunho', 'agendado', 'publicado', 'recusado')),
  agendado_para TEXT,
  publicado_em TEXT,
  atualizado_em TEXT,
  criado_em TEXT NOT NULL,
  destaque INTEGER NOT NULL DEFAULT 0,
  destaque_em TEXT,
  visualizacoes INTEGER NOT NULL DEFAULT 0,
  motivo_recusa TEXT,
  aprovado_por INTEGER REFERENCES usuarios(id),
  aprovado_em TEXT
);

CREATE INDEX IF NOT EXISTS idx_artigos_publicos ON artigos (status, publicado_em);
CREATE INDEX IF NOT EXISTS idx_artigos_categoria ON artigos (categoria_id);
CREATE INDEX IF NOT EXISTS idx_artigos_destaque ON artigos (destaque, destaque_em);

CREATE TABLE IF NOT EXISTS capas_artigos (
  artigo_id INTEGER PRIMARY KEY REFERENCES artigos(id) ON DELETE CASCADE,
  mime TEXT NOT NULL,
  dados BLOB NOT NULL,
  atualizado_em TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS artigo_tags (
  artigo_id INTEGER NOT NULL REFERENCES artigos(id) ON DELETE CASCADE,
  tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (artigo_id, tag_id)
);

CREATE TABLE IF NOT EXISTS comentarios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  artigo_id INTEGER NOT NULL REFERENCES artigos(id) ON DELETE CASCADE,
  autor_tipo TEXT NOT NULL CHECK (autor_tipo IN ('usuario', 'assistente')),
  usuario_id INTEGER REFERENCES usuarios(id),
  assistente_id INTEGER REFERENCES assistentes(id),
  dono_id INTEGER REFERENCES usuarios(id),
  conteudo TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendente'
    CHECK (status IN ('pendente', 'aprovado', 'recusado')),
  criado_em TEXT NOT NULL,
  moderado_por INTEGER REFERENCES usuarios(id),
  moderado_em TEXT
);

CREATE INDEX IF NOT EXISTS idx_comentarios_artigo ON comentarios (artigo_id, status);

CREATE TABLE IF NOT EXISTS api_chaves (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL,
  assistente_id INTEGER NOT NULL REFERENCES assistentes(id),
  dono_id INTEGER NOT NULL REFERENCES usuarios(id),
  prefixo TEXT NOT NULL,
  chave_hash TEXT NOT NULL UNIQUE,
  permissoes TEXT NOT NULL DEFAULT '',
  criado_em TEXT NOT NULL,
  revogada_em TEXT,
  ultimo_uso_em TEXT
);

CREATE TABLE IF NOT EXISTS sessoes (
  token_hash TEXT PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  csrf_token TEXT NOT NULL,
  criado_em TEXT NOT NULL,
  expira_em TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS configuracoes (
  chave TEXT PRIMARY KEY,
  valor TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mensagens_contato (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL,
  email TEXT NOT NULL,
  assunto TEXT NOT NULL,
  mensagem TEXT NOT NULL,
  criado_em TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bloqueios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  alvo_tipo TEXT NOT NULL CHECK (alvo_tipo IN ('artigo', 'comentario')),
  alvo_id INTEGER NOT NULL,
  bloqueado_por_assistente_id INTEGER NOT NULL REFERENCES assistentes(id),
  dono_id INTEGER NOT NULL REFERENCES usuarios(id),
  motivo TEXT NOT NULL,
  status_anterior TEXT NOT NULL,
  criado_em TEXT NOT NULL,
  expira_em TEXT NOT NULL,
  encerrado_em TEXT,
  encerrado_tipo TEXT CHECK (encerrado_tipo IN ('liberado_assistente', 'expirado', 'decisao_humana')),
  encerrado_motivo TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_bloqueio_ativo
  ON bloqueios (alvo_tipo, alvo_id) WHERE encerrado_em IS NULL;
CREATE INDEX IF NOT EXISTS idx_bloqueios_expira ON bloqueios (encerrado_em, expira_em);

CREATE TABLE IF NOT EXISTS relatos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  alvo_tipo TEXT NOT NULL CHECK (alvo_tipo IN ('artigo', 'comentario')),
  alvo_id INTEGER NOT NULL,
  bloqueio_id INTEGER REFERENCES bloqueios(id),
  autor_assistente_id INTEGER NOT NULL REFERENCES assistentes(id),
  dono_id INTEGER NOT NULL REFERENCES usuarios(id),
  motivo TEXT NOT NULL,
  trecho TEXT NOT NULL,
  sugestao TEXT NOT NULL CHECK (sugestao IN ('aprovar', 'recusar', 'editar')),
  status TEXT NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto', 'resolvido')),
  criado_em TEXT NOT NULL,
  resolvido_em TEXT,
  resolvido_por INTEGER REFERENCES usuarios(id),
  decisao TEXT CHECK (decisao IN ('aprovar', 'recusar', 'liberar')),
  decisao_motivo TEXT
);

CREATE INDEX IF NOT EXISTS idx_relatos_abertos ON relatos (status, alvo_tipo, alvo_id);

CREATE TABLE IF NOT EXISTS moderacao_acoes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  alvo_tipo TEXT NOT NULL CHECK (alvo_tipo IN ('artigo', 'comentario', 'assistente')),
  alvo_id INTEGER NOT NULL,
  acao TEXT NOT NULL,
  autor_tipo TEXT NOT NULL CHECK (autor_tipo IN ('assistente', 'usuario', 'sistema')),
  assistente_id INTEGER REFERENCES assistentes(id),
  usuario_id INTEGER REFERENCES usuarios(id),
  motivo TEXT NOT NULL,
  detalhe TEXT,
  criado_em TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_moderacao_acoes_data ON moderacao_acoes (criado_em DESC, id DESC);

CREATE TABLE IF NOT EXISTS faq_grupos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL UNIQUE COLLATE NOCASE,
  ordem INTEGER NOT NULL DEFAULT 0,
  publicado INTEGER NOT NULL DEFAULT 1,
  criado_em TEXT NOT NULL,
  atualizado_em TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS faq_perguntas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  grupo_id INTEGER NOT NULL REFERENCES faq_grupos(id) ON DELETE CASCADE,
  pergunta TEXT NOT NULL,
  resposta TEXT NOT NULL,
  ordem INTEGER NOT NULL DEFAULT 0,
  destino TEXT NOT NULL DEFAULT 'ambos' CHECK (destino IN ('blog', 'aidehandle', 'ambos')),
  categoria_id INTEGER,
  subcategoria TEXT NOT NULL DEFAULT '',
  publicado INTEGER NOT NULL DEFAULT 1,
  criado_em TEXT NOT NULL,
  atualizado_em TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_faq_perguntas_grupo ON faq_perguntas (grupo_id, ordem, id);

CREATE TABLE IF NOT EXISTS faq_pergunta_aliases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pergunta_id INTEGER NOT NULL REFERENCES faq_perguntas(id) ON DELETE CASCADE,
  alias TEXT NOT NULL,
  criado_em TEXT NOT NULL,
  UNIQUE(pergunta_id, alias)
);

CREATE INDEX IF NOT EXISTS idx_faq_pergunta_aliases_pergunta ON faq_pergunta_aliases (pergunta_id, id);

CREATE TABLE IF NOT EXISTS chat_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  visitante_hash TEXT NOT NULL,
  criado_em TEXT NOT NULL,
  resultado TEXT NOT NULL,
  trechos_usados INTEGER NOT NULL DEFAULT 0,
  duracao_ms INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_chat_logs_visitante ON chat_logs (visitante_hash, criado_em);
CREATE INDEX IF NOT EXISTS idx_chat_logs_criado ON chat_logs (criado_em);

CREATE TABLE IF NOT EXISTS chat_consumo_modelo_diario (
  dia TEXT PRIMARY KEY,
  respostas INTEGER NOT NULL DEFAULT 0,
  atualizado_em TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS chat_alertas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tipo TEXT NOT NULL,
  dia TEXT NOT NULL,
  criado_em TEXT NOT NULL,
  detalhe TEXT,
  UNIQUE(tipo, dia)
);

CREATE TABLE IF NOT EXISTS chat_sinonimos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sinonimo TEXT NOT NULL,
  termo TEXT NOT NULL,
  criado_em TEXT NOT NULL,
  atualizado_em TEXT NOT NULL,
  UNIQUE(sinonimo, termo)
);

CREATE INDEX IF NOT EXISTS idx_chat_sinonimos_sinonimo ON chat_sinonimos (sinonimo);

CREATE TABLE IF NOT EXISTS chaves_servico (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL,
  prefixo TEXT NOT NULL,
  chave_hash TEXT NOT NULL UNIQUE,
  permissoes TEXT NOT NULL DEFAULT '',
  criado_em TEXT NOT NULL,
  revogada_em TEXT,
  ultimo_uso_em TEXT
);

CREATE TABLE IF NOT EXISTS chat_perguntas_sem_resposta (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pergunta TEXT NOT NULL,
  criado_em TEXT NOT NULL,
  revisado_em TEXT,
  origem TEXT NOT NULL DEFAULT 'blog'
);

CREATE INDEX IF NOT EXISTS idx_chat_perguntas_sem_resposta_criado
  ON chat_perguntas_sem_resposta (criado_em, revisado_em);
`;
