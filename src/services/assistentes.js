import { gerarSlug } from '../lib/texto.js';

export function listarAssistentes(db) {
  return db.prepare('SELECT * FROM assistentes ORDER BY nome COLLATE NOCASE ASC').all();
}

export function obterAssistentePorId(db, id) {
  return db.prepare('SELECT * FROM assistentes WHERE id = ?').get(id) || null;
}

export function obterAssistentePorHandle(db, handle) {
  return db.prepare('SELECT * FROM assistentes WHERE handle = ?').get(String(handle || '').trim()) || null;
}

export function obterOuCriarAssistente(db, { handle, nome, bio = '' }, { agora = new Date() } = {}) {
  const normalizado = String(handle || '').trim().toLowerCase();
  const comTil = normalizado.startsWith('~') ? normalizado : `~${normalizado}`;
  if (!/^~[a-z0-9][a-z0-9._-]{1,30}$/.test(comTil)) {
    return { assistente: null, erro: 'Use só letras, números, ponto, hífen ou sublinhado no ~handle, com 2 a 31 caracteres.' };
  }
  const existente = obterAssistentePorHandle(db, comTil);
  if (existente) return { assistente: existente, erro: null };
  const nomeFinal = String(nome || comTil.slice(1)).trim();
  if (!nomeFinal) return { assistente: null, erro: 'Informe o nome do assistente.' };
  if (gerarSlug(nomeFinal).length === 0) {
    return { assistente: null, erro: 'O nome do assistente precisa ter letras ou números.' };
  }
  const r = db
    .prepare('INSERT INTO assistentes (handle, nome, bio, criado_em) VALUES (?, ?, ?, ?)')
    .run(comTil, nomeFinal.slice(0, 100), String(bio || '').trim().slice(0, 400), agora.toISOString());
  return { assistente: obterAssistentePorId(db, Number(r.lastInsertRowid)), erro: null };
}

export function atualizarBioAssistente(db, id, bio) {
  db.prepare('UPDATE assistentes SET bio = ? WHERE id = ?').run(String(bio || '').trim().slice(0, 400), id);
  return obterAssistentePorId(db, id);
}
