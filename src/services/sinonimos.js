function iso(agora) {
  return (agora instanceof Date ? agora : new Date(agora)).toISOString();
}

export function normalizarPalavraSinonimoChat(valor) {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

export function listarSinonimosChat(db) {
  return db
    .prepare(
      `SELECT id, sinonimo, termo, criado_em, atualizado_em
       FROM chat_sinonimos
       ORDER BY sinonimo COLLATE NOCASE ASC, termo COLLATE NOCASE ASC, id ASC`,
    )
    .all();
}

export function mapaSinonimosChat(db) {
  const mapa = new Map();
  for (const linha of listarSinonimosChat(db)) {
    if (!mapa.has(linha.sinonimo)) mapa.set(linha.sinonimo, []);
    mapa.get(linha.sinonimo).push(linha.termo);
  }
  return mapa;
}

export function validarSinonimoChat(db, dados = {}, { idAtual = null } = {}) {
  const erros = {};
  const sinonimo = normalizarPalavraSinonimoChat(dados.sinonimo);
  const termo = normalizarPalavraSinonimoChat(dados.termo);
  const palavraValida = /^[a-z0-9]{2,40}$/;

  if (!sinonimo) erros.sinonimo = 'Informe o sinônimo.';
  else if (!palavraValida.test(sinonimo)) {
    erros.sinonimo = 'O sinônimo deve ser uma palavra só, com letras ou números, de 2 a 40 caracteres.';
  }

  if (!termo) erros.termo = 'Informe o termo da base.';
  else if (!palavraValida.test(termo)) {
    erros.termo = 'O termo da base deve ser uma palavra só, com letras ou números, de 2 a 40 caracteres.';
  }

  if (!erros.sinonimo && !erros.termo && sinonimo === termo) {
    erros.termo = 'O sinônimo e o termo da base precisam ser diferentes.';
  }

  if (Object.keys(erros).length === 0) {
    const existente = db
      .prepare(
        `SELECT id FROM chat_sinonimos
         WHERE sinonimo = ? AND termo = ? AND (? IS NULL OR id <> ?)`,
      )
      .get(sinonimo, termo, idAtual, idAtual);
    if (existente) {
      erros._geral = `Este vínculo já existe: “${sinonimo}” → “${termo}”.`;
    }
  }

  return { valores: { sinonimo, termo }, erros };
}

export function criarSinonimoChat(db, dados = {}, { agora = new Date() } = {}) {
  const { valores, erros } = validarSinonimoChat(db, dados);
  if (Object.keys(erros).length > 0) return { sinonimo: null, erros, valores };
  const agoraIso = iso(agora);
  const r = db
    .prepare(
      `INSERT INTO chat_sinonimos (sinonimo, termo, criado_em, atualizado_em)
       VALUES (?, ?, ?, ?)`,
    )
    .run(valores.sinonimo, valores.termo, agoraIso, agoraIso);
  return {
    sinonimo: db.prepare('SELECT * FROM chat_sinonimos WHERE id = ?').get(Number(r.lastInsertRowid)),
    erros: {},
    valores,
  };
}

export function atualizarSinonimoChat(db, id, dados = {}, { agora = new Date() } = {}) {
  const atual = db.prepare('SELECT * FROM chat_sinonimos WHERE id = ?').get(id);
  if (!atual) {
    return { sinonimo: null, erros: { _geral: 'Vínculo de palavra semelhante não encontrado.' }, valores: {} };
  }
  const { valores, erros } = validarSinonimoChat(db, dados, { idAtual: Number(id) });
  if (Object.keys(erros).length > 0) return { sinonimo: atual, erros, valores };
  db.prepare(
    'UPDATE chat_sinonimos SET sinonimo = ?, termo = ?, atualizado_em = ? WHERE id = ?',
  ).run(valores.sinonimo, valores.termo, iso(agora), id);
  return {
    sinonimo: db.prepare('SELECT * FROM chat_sinonimos WHERE id = ?').get(id),
    erros: {},
    valores,
  };
}

export function excluirSinonimoChat(db, id) {
  const atual = db.prepare('SELECT * FROM chat_sinonimos WHERE id = ?').get(id);
  if (!atual) return { erro: `Vínculo de palavra semelhante #${id} não encontrado para excluir; nada foi removido.`, excluido: false };
  db.prepare('DELETE FROM chat_sinonimos WHERE id = ?').run(id);
  return { erro: null, excluido: true, sinonimo: atual };
}
