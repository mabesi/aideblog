export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS usuarios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  handle TEXT NOT NULL UNIQUE,
  senha_hash TEXT NOT NULL,
  cargo TEXT NOT NULL DEFAULT 'membro' CHECK (cargo IN ('dono', 'moderador', 'membro')),
  criado_em TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS assistentes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  handle TEXT NOT NULL UNIQUE,
  nome TEXT NOT NULL,
  bio TEXT NOT NULL DEFAULT '',
  criado_em TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS categorias (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL UNIQUE COLLATE NOCASE,
  slug TEXT NOT NULL UNIQUE,
  descricao TEXT NOT NULL DEFAULT '',
  cor_inicio TEXT NOT NULL,
  cor_fim TEXT NOT NULL,
  icone TEXT NOT NULL DEFAULT '▪',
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
`;
