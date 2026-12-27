import crypto from 'node:crypto';
import { sha256 } from '../lib/senha.js';
import { PERMISSOES } from './usuarios.js';
import { obterAssistentePorHandle, obterAssistentePorId } from './assistentes.js';
import { obterUsuarioPorId } from './usuarios.js';

const LISTA_PERMISSOES = PERMISSOES.map((p) => p.chave);

export function gerarChaveApi() {
  return `ab_${crypto.randomBytes(24).toString('hex')}`;
}

export function listarChaves(db) {
  return db
    .prepare(
      `SELECT k.*, a.handle AS assistente_handle, a.nome AS assistente_nome, a.cargo AS assistente_cargo,
              u.handle AS dono_handle, u.nome AS dono_nome
       FROM api_chaves k
       JOIN assistentes a ON a.id = k.assistente_id
       JOIN usuarios u ON u.id = k.dono_id
       ORDER BY k.criado_em DESC, k.id DESC`,
    )
    .all()
    .map((k) => ({
      ...k,
      permissoes: String(k.permissoes || '').split(',').map((p) => p.trim()).filter(Boolean),
      revogada: Boolean(k.revogada_em),
    }));
}

export function criarChaveApi(db, dados = {}, { agora = new Date() } = {}) {
  const erros = {};
  const nome = String(dados.nome ?? '').trim();
  if (!nome) erros.nome = 'Informe um nome para a chave.';
  else if (nome.length > 80) erros.nome = 'O nome da chave precisa ter no máximo 80 caracteres.';

  let assistente = null;
  if (dados.assistente_id !== undefined && dados.assistente_id !== null && String(dados.assistente_id).trim() !== '') {
    assistente = obterAssistentePorId(db, Number(dados.assistente_id));
    if (!assistente) erros.assistente_id = 'Escolha um assistente existente.';
  } else if (dados.assistenteHandle) {
    assistente = obterAssistentePorHandle(db, dados.assistenteHandle);
    if (!assistente) erros.assistente_id = `O assistente ${dados.assistenteHandle} não existe.`;
  } else {
    erros.assistente_id = 'Escolha o assistente responsável pela chave.';
  }

  let dono = null;
  if (assistente) {
    if (!assistente.dono_usuario_id) {
      erros.assistente_id = 'O assistente escolhido precisa ter um responsável cadastrado.';
    } else {
      dono = obterUsuarioPorId(db, Number(assistente.dono_usuario_id));
      if (!dono) erros.assistente_id = 'O responsável cadastrado para o assistente não existe mais.';
    }
  }

  const permissoesBrutas = Array.isArray(dados.permissoes)
    ? dados.permissoes
    : typeof dados.permissoes === 'string'
      ? dados.permissoes.split(',')
      : [];
  const permissoes = [...new Set(permissoesBrutas.map((p) => String(p).trim()).filter(Boolean))];
  const invalidas = permissoes.filter((p) => !LISTA_PERMISSOES.includes(p));
  if (permissoes.length === 0) {
    erros.permissoes = 'Escolha pelo menos uma permissão para a chave.';
  } else if (invalidas.length > 0) {
    erros.permissoes = `Permissão desconhecida: ${invalidas.join(', ')}. Use: ${LISTA_PERMISSOES.join(', ')}.`;
  } else if (permissoes.includes('moderacao:relatar') && assistente && assistente.cargo !== 'moderador') {
    erros.permissoes = 'A permissão moderacao:relatar só pode ser atribuída a um assistente com o cargo de moderador.';
  }

  const valores = { nome, assistente_id: assistente ? assistente.id : '', dono_id: dono ? dono.id : '', permissoes };
  if (Object.keys(erros).length > 0) return { chave: null, registro: null, erros, valores };

  const chave = gerarChaveApi();
  const prefixo = chave.slice(0, 10);
  const ordenadas = LISTA_PERMISSOES.filter((p) => permissoes.includes(p));
  const resultado = db
    .prepare(
      `INSERT INTO api_chaves (nome, assistente_id, dono_id, prefixo, chave_hash, permissoes, criado_em)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      nome,
      assistente.id,
      dono.id,
      prefixo,
      sha256(chave),
      ordenadas.join(','),
      agora.toISOString(),
    );
  const registro = listarChaves(db).find((k) => Number(k.id) === Number(resultado.lastInsertRowid));
  return { chave, registro, erros: {}, valores };
}

export function autenticarChave(db, valorChave, agora = new Date()) {
  if (!valorChave) return null;
  const hash = sha256(valorChave);
  const linha = db
    .prepare(
      `SELECT k.*, a.handle AS assistente_handle, a.nome AS assistente_nome, a.cargo AS assistente_cargo,
              u.handle AS dono_handle, u.nome AS dono_nome
       FROM api_chaves k
       JOIN assistentes a ON a.id = k.assistente_id
       JOIN usuarios u ON u.id = k.dono_id
       WHERE k.chave_hash = ?`,
    )
    .get(hash);
  if (!linha) return null;
  if (linha.revogada_em) return { revogada: true };
  db.prepare('UPDATE api_chaves SET ultimo_uso_em = ? WHERE id = ?').run(agora.toISOString(), linha.id);
  return {
    ...linha,
    permissoes: String(linha.permissoes || '').split(',').map((p) => p.trim()).filter(Boolean),
  };
}

export function chaveTemPermissao(chave, permissao) {
  return Boolean(chave && Array.isArray(chave.permissoes) && chave.permissoes.includes(permissao));
}

export function revogarChave(db, id, agora = new Date()) {
  const chave = db.prepare('SELECT * FROM api_chaves WHERE id = ?').get(id);
  if (!chave) return { erro: `Chave de API #${id} não encontrada para revogar; nada foi alterado.`, chave: null };
  if (chave.revogada_em) return { erro: `A chave “${chave.nome}” já foi revogada em ${chave.revogada_em}; nada foi alterado.`, chave };
  db.prepare('UPDATE api_chaves SET revogada_em = ? WHERE id = ?').run(agora.toISOString(), id);
  return { erro: null, chave };
}


export const PERMISSOES_SERVICO = [
  { chave: 'base:ler', nome: 'Ler a base completa do conhecimento' },
  { chave: 'fila:escrever', nome: 'Enviar perguntas sem resposta para a fila' },
];
const LISTA_PERMISSOES_SERVICO = PERMISSOES_SERVICO.map((p) => p.chave);

export function gerarChaveServico() {
  return `as_${crypto.randomBytes(24).toString('hex')}`;
}

export function listarChavesServico(db) {
  return db
    .prepare(
      `SELECT id, nome, prefixo, permissoes, criado_em, revogada_em, ultimo_uso_em
       FROM chaves_servico
       ORDER BY criado_em DESC, id DESC`,
    )
    .all()
    .map((k) => ({
      ...k,
      id: Number(k.id),
      permissoes: String(k.permissoes || '').split(',').map((p) => p.trim()).filter(Boolean),
      revogada: Boolean(k.revogada_em),
    }));
}

export function criarChaveServico(db, dados = {}, { agora = new Date() } = {}) {
  const erros = {};
  const nome = String(dados.nome ?? '').trim();
  if (!nome) erros.nome = 'Informe um nome para a chave de serviço.';
  else if (nome.length > 80) erros.nome = 'O nome da chave de serviço precisa ter no máximo 80 caracteres.';

  const permissoesBrutas = dados.permissoes === undefined || dados.permissoes === null || dados.permissoes === ''
    ? LISTA_PERMISSOES_SERVICO
    : Array.isArray(dados.permissoes)
      ? dados.permissoes
      : String(dados.permissoes).split(',');
  const permissoes = [...new Set(permissoesBrutas.map((p) => String(p).trim()).filter(Boolean))];
  const invalidas = permissoes.filter((p) => !LISTA_PERMISSOES_SERVICO.includes(p));
  if (permissoes.length === 0) {
    erros.permissoes = 'Escolha pelo menos uma permissão para a chave de serviço.';
  } else if (invalidas.length > 0) {
    erros.permissoes = `Permissão de serviço desconhecida: ${invalidas.join(', ')}. Use: ${LISTA_PERMISSOES_SERVICO.join(', ')}.`;
  }
  const valores = { nome, permissoes };
  if (Object.keys(erros).length > 0) return { chave: null, registro: null, erros, valores };

  const chave = gerarChaveServico();
  const prefixo = chave.slice(0, 10);
  const ordenadas = LISTA_PERMISSOES_SERVICO.filter((p) => permissoes.includes(p));
  const resultado = db
    .prepare(
      `INSERT INTO chaves_servico (nome, prefixo, chave_hash, permissoes, criado_em)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(nome, prefixo, sha256(chave), ordenadas.join(','), agora.toISOString());
  const registro = listarChavesServico(db).find((k) => Number(k.id) === Number(resultado.lastInsertRowid));
  return { chave, registro, erros: {}, valores };
}

export const criarChaveDeServico = criarChaveServico;

export function autenticarChaveServico(db, valorChave, agora = new Date()) {
  if (!valorChave) return null;
  const hash = sha256(valorChave);
  const linha = db
    .prepare('SELECT * FROM chaves_servico WHERE chave_hash = ?')
    .get(hash);
  if (!linha) return null;
  const permissoes = String(linha.permissoes || '').split(',').map((p) => p.trim()).filter(Boolean);
  if (linha.revogada_em) return { revogada: true, id: Number(linha.id), nome: linha.nome, permissoes };
  db.prepare('UPDATE chaves_servico SET ultimo_uso_em = ? WHERE id = ?').run(agora.toISOString(), linha.id);
  return {
    ...linha,
    id: Number(linha.id),
    permissoes,
    revogada: false,
  };
}

export function chaveServicoTemPermissao(chave, permissao) {
  return Boolean(chave && Array.isArray(chave.permissoes) && chave.permissoes.includes(permissao));
}

export function revogarChaveServico(db, id, agora = new Date()) {
  const chave = db.prepare('SELECT * FROM chaves_servico WHERE id = ?').get(Number(id));
  if (!chave) {
    return { erro: `Chave de serviço #${id} não encontrada para revogar; nada foi alterado.`, chave: null };
  }
  if (chave.revogada_em) {
    return {
      erro: `A chave de serviço “${chave.nome}” já foi revogada em ${chave.revogada_em}; nada foi alterado.`,
      chave: { ...chave, id: Number(chave.id) },
    };
  }
  db.prepare('UPDATE chaves_servico SET revogada_em = ? WHERE id = ?').run(agora.toISOString(), chave.id);
  return { erro: null, chave: { ...chave, id: Number(chave.id), revogada_em: agora.toISOString() } };
}
