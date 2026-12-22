import { mapaSinonimosChat } from './sinonimos.js';

function iso(agora) {
  return (agora instanceof Date ? agora : new Date(agora)).toISOString();
}

export const DESTINOS_FAQ = ['blog', 'aidehandle', 'ambos'];
export const NOMES_SITES_FAQ = Object.freeze({
  blog: 'AideBlog',
  aidehandle: 'AideHandle',
});

function anexarSinonimos(grupos, db) {
  Object.defineProperty(grupos, 'sinonimos', {
    value: mapaSinonimosChat(db),
    enumerable: false,
    configurable: true,
  });
  return grupos;
}

export function normalizarDestinoFaq(valor, { padrao = 'ambos' } = {}) {
  if (valor === undefined || valor === null) return padrao;
  const texto = String(valor).trim().toLowerCase();
  if (!texto) return padrao;
  if (texto === 'blog' || texto === 'aideblog') return 'blog';
  if (texto === 'aidehandle' || texto === 'aidhandle') return 'aidehandle';
  if (texto === 'ambos' || texto === 'both') return 'ambos';
  return null;
}

export function resolverRespostaFaq(texto, site = 'blog') {
  const chave = Object.prototype.hasOwnProperty.call(NOMES_SITES_FAQ, site) ? site : 'blog';
  const nome = NOMES_SITES_FAQ[chave];
  return String(texto ?? '').replace(/\{\{?\s*site\s*\}?\}/gi, nome);
}

function destinosDoFiltro(destino) {
  if (!destino) return null;
  if (destino === 'blog') return new Set(['blog', 'ambos']);
  if (destino === 'aidehandle') return new Set(['aidehandle', 'ambos']);
  if (destino === 'ambos') return new Set(['ambos']);
  return null;
}

export function listarFaqPublico(db, { destino = null, site = 'blog' } = {}) {
  const permitidos = destinosDoFiltro(destino);
  const grupos = db
    .prepare('SELECT id, nome, ordem FROM faq_grupos WHERE publicado = 1 ORDER BY ordem ASC, id ASC')
    .all();
  const perguntasStmt = db.prepare(
    'SELECT id, grupo_id, pergunta, resposta, ordem, destino FROM faq_perguntas WHERE grupo_id = ? AND publicado = 1 ORDER BY ordem ASC, id ASC',
  );
  const resultado = grupos
    .map((grupo) => ({
      ...grupo,
      perguntas: perguntasStmt
        .all(grupo.id)
        .map((item) => {
          const destinoFinal = normalizarDestinoExistente(item.destino);
          return {
            ...item,
            destino: destinoFinal,
            resposta: resolverRespostaFaq(item.resposta, site),
          };
        })
        .filter((item) => !permitidos || permitidos.has(item.destino)),
    }))
    .filter((grupo) => grupo.perguntas.length > 0);
  return anexarSinonimos(resultado, db);
}

function normalizarDestinoExistente(valor) {
  return normalizarDestinoFaq(valor, { padrao: 'ambos' }) || 'ambos';
}

export function montarFaqPublicoJson(db, { site = 'aidehandle' } = {}) {
  const chaveSite = Object.prototype.hasOwnProperty.call(NOMES_SITES_FAQ, site) ? site : 'aidehandle';
  const grupos = listarFaqPublico(db, { site: chaveSite }).map((grupo) => ({
    id: Number(grupo.id),
    nome: grupo.nome,
    ordem: Number(grupo.ordem),
    perguntas: grupo.perguntas.map((item) => ({
      id: Number(item.id),
      pergunta: item.pergunta,
      resposta: item.resposta,
      ordem: Number(item.ordem),
      destino: item.destino,
    })),
  }));
  return { site: chaveSite, grupos };
}

export function listarFaqAdmin(db) {
  const grupos = db
    .prepare('SELECT id, nome, ordem, publicado, criado_em, atualizado_em FROM faq_grupos ORDER BY ordem ASC, id ASC')
    .all();
  const perguntasStmt = db.prepare(
    'SELECT id, grupo_id, pergunta, resposta, ordem, destino, publicado, criado_em, atualizado_em FROM faq_perguntas WHERE grupo_id = ? ORDER BY ordem ASC, id ASC',
  );
  return grupos.map((grupo) => ({
    ...grupo,
    publicado: Boolean(grupo.publicado),
    perguntas: perguntasStmt
      .all(grupo.id)
      .map((p) => ({
        ...p,
        destino: normalizarDestinoExistente(p.destino),
        publicado: Boolean(p.publicado),
      })),
  }));
}

function normalizarPublicado(valor) {
  if (typeof valor === 'boolean') return valor;
  if (typeof valor === 'number') return valor !== 0;
  if (typeof valor === 'string') {
    const texto = valor.trim().toLowerCase();
    return texto === '1' || texto === 'true' || texto === 'on' || texto === 'sim';
  }
  return false;
}

function validarOrdem(valor, erros, campo, rotulo) {
  const texto = String(valor ?? '').trim();
  if (!texto) {
    erros[campo] = `Informe a ordem ${rotulo}.`;
    return 0;
  }
  if (!/^\d+$/.test(texto)) {
    erros[campo] = `A ordem ${rotulo} precisa ser um número inteiro maior ou igual a zero.`;
    return 0;
  }
  const numero = Number(texto);
  if (!Number.isSafeInteger(numero) || numero > 99999) {
    erros[campo] = `A ordem ${rotulo} precisa ser um número inteiro entre 0 e 99999.`;
    return 0;
  }
  return numero;
}

export function validarGrupoFaq(db, dados = {}, { idAtual = null } = {}) {
  const erros = {};
  const nome = String(dados.nome ?? '').trim().replace(/\s+/g, ' ');
  const publicado = normalizarPublicado(dados.publicado);
  if (!nome) erros.nome = 'Informe o nome do grupo.';
  else if (nome.length > 100) erros.nome = 'O nome do grupo precisa ter no máximo 100 caracteres.';
  else {
    const existente = db
      .prepare('SELECT id FROM faq_grupos WHERE nome = ? COLLATE NOCASE AND (? IS NULL OR id <> ?)')
      .get(nome, idAtual, idAtual);
    if (existente) erros.nome = 'Já existe um grupo com este nome.';
  }
  const ordem = validarOrdem(dados.ordem, erros, 'ordem', 'do grupo');
  return { valores: { nome, ordem, publicado }, erros };
}

export function criarGrupoFaq(db, dados = {}, { agora = new Date() } = {}) {
  const { valores, erros } = validarGrupoFaq(db, dados);
  if (Object.keys(erros).length > 0) return { grupo: null, erros, valores };
  const agoraIso = iso(agora);
  const r = db
    .prepare(
      `INSERT INTO faq_grupos (nome, ordem, publicado, criado_em, atualizado_em)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(valores.nome, valores.ordem, valores.publicado ? 1 : 0, agoraIso, agoraIso);
  const grupo = db
    .prepare('SELECT id, nome, ordem, publicado, criado_em, atualizado_em FROM faq_grupos WHERE id = ?')
    .get(Number(r.lastInsertRowid));
  return { grupo: { ...grupo, publicado: Boolean(grupo.publicado) }, erros: {}, valores };
}

export function atualizarGrupoFaq(db, id, dados = {}, { agora = new Date() } = {}) {
  const atual = db.prepare('SELECT * FROM faq_grupos WHERE id = ?').get(id);
  if (!atual) return { grupo: null, erros: { _geral: 'Grupo de FAQ não encontrado.' }, valores: {} };
  const { valores, erros } = validarGrupoFaq(db, dados, { idAtual: id });
  if (Object.keys(erros).length > 0) return { grupo: null, erros, valores };
  db.prepare(
    'UPDATE faq_grupos SET nome = ?, ordem = ?, publicado = ?, atualizado_em = ? WHERE id = ?',
  ).run(valores.nome, valores.ordem, valores.publicado ? 1 : 0, iso(agora), id);
  const grupo = db
    .prepare('SELECT id, nome, ordem, publicado, criado_em, atualizado_em FROM faq_grupos WHERE id = ?')
    .get(id);
  return { grupo: { ...grupo, publicado: Boolean(grupo.publicado) }, erros: {}, valores };
}

export function excluirGrupoFaq(db, id) {
  const atual = db.prepare('SELECT * FROM faq_grupos WHERE id = ?').get(id);
  if (!atual) return { erro: 'Grupo de FAQ não encontrado.', excluido: false };
  db.prepare('DELETE FROM faq_grupos WHERE id = ?').run(id);
  return { erro: null, excluido: true, grupo: atual };
}

export function validarPerguntaFaq(db, dados = {}, { idAtual = null } = {}) {
  const erros = {};
  const grupoIdBruto = String(dados.grupo_id ?? '').trim();
  const grupoId = Number(grupoIdBruto);
  if (!grupoIdBruto) erros.grupo_id = 'Escolha um grupo para a pergunta.';
  else if (!Number.isInteger(grupoId) || grupoId <= 0) erros.grupo_id = 'O grupo escolhido não existe.';
  else if (!db.prepare('SELECT id FROM faq_grupos WHERE id = ?').get(grupoId)) {
    erros.grupo_id = 'O grupo escolhido não existe.';
  }

  const pergunta = String(dados.pergunta ?? '').trim().replace(/\s+/g, ' ');
  const resposta = String(dados.resposta ?? '').trim();
  const publicado = normalizarPublicado(dados.publicado);
  const destino = normalizarDestinoFaq(dados.destino, { padrao: 'ambos' });
  if (!pergunta) erros.pergunta = 'Informe a pergunta.';
  else if (pergunta.length > 300) erros.pergunta = 'A pergunta precisa ter no máximo 300 caracteres.';
  if (!resposta) erros.resposta = 'Informe a resposta.';
  else if (resposta.length > 4000) erros.resposta = 'A resposta precisa ter no máximo 4.000 caracteres.';
  if (!destino) erros.destino = 'Escolha um destino válido para a pergunta: blog, AideHandle ou ambos.';
  const ordem = validarOrdem(dados.ordem, erros, 'ordem', 'da pergunta');
  return {
    valores: { grupo_id: grupoId, pergunta, resposta, ordem, destino: destino || 'ambos', publicado },
    erros,
    idAtual,
  };
}

export function criarPerguntaFaq(db, dados = {}, { agora = new Date() } = {}) {
  const { valores, erros } = validarPerguntaFaq(db, dados);
  if (Object.keys(erros).length > 0) return { pergunta: null, erros, valores };
  const agoraIso = iso(agora);
  const r = db
    .prepare(
      `INSERT INTO faq_perguntas (grupo_id, pergunta, resposta, ordem, destino, publicado, criado_em, atualizado_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      valores.grupo_id,
      valores.pergunta,
      valores.resposta,
      valores.ordem,
      valores.destino,
      valores.publicado ? 1 : 0,
      agoraIso,
      agoraIso,
    );
  const pergunta = db
    .prepare(
      'SELECT id, grupo_id, pergunta, resposta, ordem, destino, publicado, criado_em, atualizado_em FROM faq_perguntas WHERE id = ?',
    )
    .get(Number(r.lastInsertRowid));
  return { pergunta: { ...pergunta, publicado: Boolean(pergunta.publicado) }, erros: {}, valores };
}

export function atualizarPerguntaFaq(db, id, dados = {}, { agora = new Date() } = {}) {
  const atual = db.prepare('SELECT * FROM faq_perguntas WHERE id = ?').get(id);
  if (!atual) return { pergunta: null, erros: { _geral: 'Pergunta de FAQ não encontrada.' }, valores: {} };
  const { valores, erros } = validarPerguntaFaq(db, dados, { idAtual: id });
  if (Object.keys(erros).length > 0) return { pergunta: null, erros, valores };
  db.prepare(
    `UPDATE faq_perguntas
     SET grupo_id = ?, pergunta = ?, resposta = ?, ordem = ?, destino = ?, publicado = ?, atualizado_em = ?
     WHERE id = ?`,
  ).run(
    valores.grupo_id,
    valores.pergunta,
    valores.resposta,
    valores.ordem,
    valores.destino,
    valores.publicado ? 1 : 0,
    iso(agora),
    id,
  );
  const pergunta = db
    .prepare(
      'SELECT id, grupo_id, pergunta, resposta, ordem, destino, publicado, criado_em, atualizado_em FROM faq_perguntas WHERE id = ?',
    )
    .get(id);
  return { pergunta: { ...pergunta, publicado: Boolean(pergunta.publicado) }, erros: {}, valores };
}

export function excluirPerguntaFaq(db, id) {
  const atual = db.prepare('SELECT * FROM faq_perguntas WHERE id = ?').get(id);
  if (!atual) return { erro: 'Pergunta de FAQ não encontrada.', excluido: false };
  db.prepare('DELETE FROM faq_perguntas WHERE id = ?').run(id);
  return { erro: null, excluido: true, pergunta: atual };
}
