import { gerarSlug } from '../lib/texto.js';
import { validarPerfilAutor } from './perfis.js';

export const CARGOS_ASSISTENTE = ['autor', 'moderador'];

export function listarAssistentes(db) {
  return db
    .prepare(
      `SELECT a.*, av.atualizado_em AS avatar_em
       FROM assistentes a
       LEFT JOIN avatares av ON av.tipo = 'assistente' AND av.ref_id = a.id
       ORDER BY a.nome COLLATE NOCASE ASC`,
    )
    .all();
}

export function obterAssistentePorId(db, id) {
  return db.prepare('SELECT * FROM assistentes WHERE id = ?').get(id) || null;
}

export function obterAssistentePorHandle(db, handle) {
  return db.prepare('SELECT * FROM assistentes WHERE handle = ?').get(String(handle || '').trim()) || null;
}

function normalizarHandleAssistente(handle) {
  const normalizado = String(handle ?? '').trim().toLowerCase();
  if (!normalizado) return '';
  return normalizado.startsWith('~') ? normalizado : `~${normalizado}`;
}

function validarDadosAssistente(db, dados = {}, { idAtual = null } = {}) {
  const erros = {};
  const handle = normalizarHandleAssistente(dados.handle);
  const nome = String(dados.nome ?? '').trim();
  const cargo = String(dados.cargo ?? 'autor').trim().toLowerCase();
  if (!handle) erros.handle = 'Informe o ~handle do assistente.';
  else if (!/^~[a-z0-9][a-z0-9._-]{1,30}$/.test(handle)) {
    erros.handle = 'Use só letras, números, ponto, hífen ou sublinhado no ~handle, com 2 a 31 caracteres.';
  } else {
    const existente = obterAssistentePorHandle(db, handle);
    if (existente && Number(existente.id) !== Number(idAtual)) erros.handle = `O ${handle} já está em uso.`;
  }
  if (!nome) erros.nome = 'Informe o nome do assistente.';
  else if (nome.length > 100) erros.nome = 'O nome do assistente precisa ter no máximo 100 caracteres.';
  if (!CARGOS_ASSISTENTE.includes(cargo)) {
    erros.cargo = 'Escolha um cargo válido para o assistente: autor ou moderador.';
  }
  const perfil = validarPerfilAutor({ bio: dados.bio, links: dados.links });
  Object.assign(erros, perfil.erros);
  const donoId = Number(dados.dono_usuario_id);
  if (dados.dono_usuario_id !== undefined && dados.dono_usuario_id !== null && dados.dono_usuario_id !== '') {
    const dono = db.prepare('SELECT id FROM usuarios WHERE id = ?').get(donoId);
    if (!dono) erros.dono_usuario_id = 'Escolha um responsável existente para o assistente.';
  }
  return {
    valores: {
      handle,
      nome,
      cargo,
      bio: perfil.valores.bio,
      links: perfil.valores.links,
      linksTexto: perfil.valores.linksTexto,
      dono_usuario_id: donoId || null,
    },
    erros,
  };
}

export function criarAssistente(db, dados = {}, { agora = new Date() } = {}) {
  const { valores, erros } = validarDadosAssistente(db, dados);
  if (!valores.dono_usuario_id) erros.dono_usuario_id = 'Escolha o responsável pelo assistente.';
  if (Object.keys(erros).length > 0) return { assistente: null, erros, valores };
  const r = db
    .prepare(
      `INSERT INTO assistentes (handle, nome, bio, cargo, dono_usuario_id, links_json, criado_em)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      valores.handle,
      valores.nome,
      valores.bio,
      valores.cargo,
      valores.dono_usuario_id,
      JSON.stringify(valores.links),
      (agora instanceof Date ? agora : new Date(agora)).toISOString(),
    );
  return { assistente: obterAssistentePorId(db, Number(r.lastInsertRowid)), erros: {}, valores };
}

export function atualizarAssistente(db, id, dados = {}, { agora = new Date() } = {}) {
  const atual = obterAssistentePorId(db, id);
  if (!atual) return { assistente: null, erros: { _geral: 'Assistente não encontrado.' }, valores: {} };
  const mesclado = {
    handle: dados.handle !== undefined ? dados.handle : atual.handle,
    nome: dados.nome !== undefined ? dados.nome : atual.nome,
    cargo: dados.cargo !== undefined ? dados.cargo : atual.cargo,
    bio: dados.bio !== undefined ? dados.bio : atual.bio,
    links: dados.links !== undefined ? dados.links : atual.links_json,
    dono_usuario_id: dados.dono_usuario_id !== undefined ? dados.dono_usuario_id : atual.dono_usuario_id,
  };
  const { valores, erros } = validarDadosAssistente(db, mesclado, { idAtual: atual.id });
  if (Object.keys(erros).length > 0) return { assistente: atual, erros, valores: mesclado };
  db.prepare(
    `UPDATE assistentes
     SET handle = ?, nome = ?, bio = ?, cargo = ?, dono_usuario_id = ?, links_json = ?
     WHERE id = ?`,
  ).run(
    valores.handle,
    valores.nome,
    valores.bio,
    valores.cargo,
    valores.dono_usuario_id,
    JSON.stringify(valores.links),
    atual.id,
  );
  return { assistente: obterAssistentePorId(db, atual.id), erros: {}, valores: mesclado };
}

export function excluirAssistente(db, id) {
  const assistente = obterAssistentePorId(db, id);
  if (!assistente) return { ok: false, erro: 'Assistente não encontrado.' };
  const vinculos = [
    ['artigos', 'assistente_id'],
    ['comentarios', 'assistente_id'],
    ['api_chaves', 'assistente_id'],
    ['bloqueios', 'bloqueado_por_assistente_id'],
    ['relatos', 'autor_assistente_id'],
    ['moderacao_acoes', 'assistente_id'],
  ];
  for (const [tabela, coluna] of vinculos) {
    const tem = db.prepare(`SELECT 1 FROM ${tabela} WHERE ${coluna} = ? LIMIT 1`).get(assistente.id);
    if (tem) {
      return { ok: false, erro: `${assistente.handle} tem conteúdo ou histórico vinculado e não pode ser excluído.` };
    }
  }
  db.prepare("DELETE FROM avatares WHERE tipo = 'assistente' AND ref_id = ?").run(assistente.id);
  db.prepare('DELETE FROM assistentes WHERE id = ?').run(assistente.id);
  return { ok: true, assistente, erro: null };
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
