import { gerarSlug } from '../lib/texto.js';

export const MAX_TAGS = 10;

export function normalizarTags(entrada) {
  const bruto = Array.isArray(entrada)
    ? entrada
    : typeof entrada === 'string'
      ? entrada.split(',')
      : [];
  const erros = [];
  const vistos = new Set();
  const tags = [];
  for (const item of bruto) {
    const nome = String(item ?? '').trim().replace(/^#+/, '').replace(/\s+/g, ' ').toLowerCase();
    if (!nome) continue;
    if (nome.length > 30) {
      erros.push(`A tag “${nome.slice(0, 30)}...” passa do limite de 30 caracteres.`);
      continue;
    }
    const slug = gerarSlug(nome);
    if (!slug) {
      erros.push(`A tag “${nome}” precisa ter letras ou números.`);
      continue;
    }
    if (vistos.has(slug)) continue;
    vistos.add(slug);
    tags.push({ nome, slug });
  }
  if (tags.length > MAX_TAGS) {
    erros.push(`Use no máximo ${MAX_TAGS} tags por artigo.`);
  }
  return { tags: tags.slice(0, MAX_TAGS), erros };
}

export function sincronizarTagsArtigo(db, artigoId, tags, agora = new Date()) {
  const inserirTag = db.prepare('INSERT INTO tags (nome, slug, criado_em) VALUES (?, ?, ?)');
  const buscarPorSlug = db.prepare('SELECT id FROM tags WHERE slug = ?');
  const limpar = db.prepare('DELETE FROM artigo_tags WHERE artigo_id = ?');
  const vincular = db.prepare('INSERT OR IGNORE INTO artigo_tags (artigo_id, tag_id) VALUES (?, ?)');
  limpar.run(artigoId);
  for (const tag of tags) {
    let linha = buscarPorSlug.get(tag.slug);
    let tagId;
    if (linha) {
      tagId = Number(linha.id);
    } else {
      const r = inserirTag.run(tag.nome, tag.slug, agora.toISOString());
      tagId = Number(r.lastInsertRowid);
    }
    vincular.run(artigoId, tagId);
  }
}

export function tagsDoArtigo(db, artigoId) {
  return db
    .prepare(
      `SELECT t.nome, t.slug FROM tags t
       JOIN artigo_tags at ON at.tag_id = t.id
       WHERE at.artigo_id = ?
       ORDER BY t.nome COLLATE NOCASE ASC`,
    )
    .all(artigoId);
}

export function obterTagPorSlug(db, slug) {
  return db.prepare('SELECT * FROM tags WHERE slug = ?').get(String(slug || '')) || null;
}

export function listarTagsComUso(db, { limite = 40, agora = new Date() } = {}) {
  return db
    .prepare(
      `SELECT t.nome, t.slug, COUNT(*) AS usos
       FROM tags t
       JOIN artigo_tags at ON at.tag_id = t.id
       JOIN artigos a ON a.id = at.artigo_id
       WHERE a.status = 'publicado' AND a.publicado_em <= ?
         AND NOT EXISTS (
           SELECT 1 FROM bloqueios b
           WHERE b.alvo_tipo = 'artigo' AND b.alvo_id = a.id AND b.encerrado_em IS NULL
         )
       GROUP BY t.id
       HAVING usos > 0
       ORDER BY usos DESC, t.nome COLLATE NOCASE ASC
       LIMIT ?`,
    )
    .all(agora.toISOString(), limite)
    .map((t) => ({ ...t, usos: Number(t.usos) }));
}

export function listarTagsAdmin(db) {
  return db
    .prepare('SELECT id, nome, slug FROM tags ORDER BY nome COLLATE NOCASE ASC')
    .all();
}
