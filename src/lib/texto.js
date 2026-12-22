export function esc(valor) {
  return String(valor ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function normalizarTexto(valor) {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function gerarSlug(valor, { max = 80 } = {}) {
  return normalizarTexto(valor)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '');
}

export function slugUnico(db, tabela, slugBase, ignorarId = null) {
  let base = slugBase || 'item';
  let candidato = base;
  let n = 2;
  const sql = `SELECT id FROM ${tabela} WHERE slug = ? AND (? IS NULL OR id <> ?)`;
  const existe = db.prepare(sql);
  while (existe.get(candidato, ignorarId, ignorarId)) {
    candidato = `${base}-${n}`;
    n += 1;
  }
  return candidato;
}

export function dividirEmTags(valor) {
  if (Array.isArray(valor)) return valor.map((t) => String(t));
  if (typeof valor === 'string') return valor.split(',');
  return [];
}

export function parseCookie(header) {
  const out = {};
  if (!header) return out;
  for (const parte of header.split(';')) {
    const i = parte.indexOf('=');
    if (i < 0) continue;
    const chave = parte.slice(0, i).trim();
    const valor = parte.slice(i + 1).trim();
    if (!chave) continue;
    try {
      out[chave] = decodeURIComponent(valor);
    } catch {
      out[chave] = valor;
    }
  }
  return out;
}
