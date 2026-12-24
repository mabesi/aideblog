import { gerarToken, sha256 } from '../lib/senha.js';
import { obterUsuarioPorId } from './usuarios.js';

export const COOKIE_SESSAO = 'aideblog_sessao';
export const DURACAO_SESSAO_MS = 7 * 24 * 3600 * 1000;

export function criarSessao(db, usuarioId, agora = new Date()) {
  const token = gerarToken(32);
  const csrf = gerarToken(24);
  const criadoEm = agora.toISOString();
  const expiraEm = new Date(agora.getTime() + DURACAO_SESSAO_MS).toISOString();
  db.prepare(
    `INSERT INTO sessoes (token_hash, usuario_id, csrf_token, criado_em, expira_em)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(sha256(token), usuarioId, csrf, criadoEm, expiraEm);
  return { token, csrf, criadoEm, expiraEm };
}

export function obterSessao(db, token, agora = new Date()) {
  if (!token) return null;
  const hash = sha256(token);
  const linha = db.prepare('SELECT * FROM sessoes WHERE token_hash = ?').get(hash);
  if (!linha) return null;
  if (new Date(linha.expira_em).getTime() <= agora.getTime()) {
    db.prepare('DELETE FROM sessoes WHERE token_hash = ?').run(hash);
    return null;
  }
  const usuario = obterUsuarioPorId(db, linha.usuario_id);
  if (!usuario) return null;
  return { tokenHash: hash, csrf: linha.csrf_token, usuario, expiraEm: linha.expira_em };
}

export function destruirSessao(db, token) {
  if (!token) return;
  db.prepare('DELETE FROM sessoes WHERE token_hash = ?').run(sha256(token));
}

export function limparSessoesExpiradas(db, agora = new Date()) {
  const resultado = db.prepare('DELETE FROM sessoes WHERE expira_em <= ?').run(agora.toISOString());
  return Number(resultado.changes || 0);
}
