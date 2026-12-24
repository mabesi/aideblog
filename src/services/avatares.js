export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const AVATAR_MIMES = ['image/png', 'image/jpeg', 'image/webp'];

export function detectarMimeAvatar(buffer) {
  if (!buffer || buffer.length < 12) return null;
  if (
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
    buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export function urlAvatarSeExistir(tipo, handle, atualizadoEm) {
  if (!atualizadoEm || !handle) return null;
  const prefixo = tipo === 'assistente' ? 'assistente' : 'usuario';
  return `/avatar/${encodeURIComponent(handle)}?tipo=${prefixo}&v=${encodeURIComponent(atualizadoEm)}`;
}

export function obterAvatar(db, tipo, refId) {
  return db
    .prepare('SELECT tipo, ref_id, mime, dados, atualizado_em FROM avatares WHERE tipo = ? AND ref_id = ?')
    .get(tipo, Number(refId)) || null;
}

export function salvarAvatar(db, tipo, refId, arquivo, { agora = new Date() } = {}) {
  const tipoFinal = tipo === 'assistente' ? 'assistente' : 'usuario';
  if (!arquivo || !arquivo.dados || arquivo.dados.length === 0) {
    return { ok: false, erros: { avatar: 'Escolha uma imagem de perfil para enviar.' } };
  }
  if (arquivo.dados.length > AVATAR_MAX_BYTES) {
    return { ok: false, erros: { avatar: 'A imagem precisa ter no máximo 2 MB.' } };
  }
  const mime = detectarMimeAvatar(arquivo.dados);
  if (!mime) {
    return { ok: false, erros: { avatar: 'Envie uma imagem PNG, JPEG ou WebP.' } };
  }
  const tabela = tipoFinal === 'assistente' ? 'assistentes' : 'usuarios';
  const existe = db.prepare(`SELECT id FROM ${tabela} WHERE id = ?`).get(Number(refId));
  if (!existe) return { ok: false, erros: { avatar: 'Perfil não encontrado.' } };
  const iso = (agora instanceof Date ? agora : new Date(agora)).toISOString();
  db.prepare(
    `INSERT INTO avatares (tipo, ref_id, mime, dados, atualizado_em)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(tipo, ref_id) DO UPDATE SET
       mime = excluded.mime, dados = excluded.dados, atualizado_em = excluded.atualizado_em`,
  ).run(tipoFinal, Number(refId), mime, arquivo.dados, iso);
  return { ok: true, erros: {}, mime };
}

export function removerAvatar(db, tipo, refId) {
  const tipoFinal = tipo === 'assistente' ? 'assistente' : 'usuario';
  const r = db.prepare('DELETE FROM avatares WHERE tipo = ? AND ref_id = ?').run(tipoFinal, Number(refId));
  return Number(r.changes || 0) > 0;
}
