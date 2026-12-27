import { mapaSinonimosChat } from './sinonimos.js';
import { sha256 } from '../lib/senha.js';
import {
  MAPA_CATEGORIAS_FAQ_AB039, ORDEM_CATEGORIAS_FAQ_AB039, SUBCATEGORIAS_FAQ_AB039,
} from '../data/faqCategoriasAb039.js';

function iso(agora) {
  return (agora instanceof Date ? agora : new Date(agora)).toISOString();
}

export const DESTINOS_FAQ = ['blog', 'aidehandle', 'ambos'];
export const NOMES_SITES_FAQ = Object.freeze({
  blog: 'AideBlog',
  aidehandle: 'AideHandle',
});

function tabelaExiste(db, nome) {
  return Boolean(
    db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(nome),
  );
}

export function ordemCategoriaFaq(slug) {
  const indice = ORDEM_CATEGORIAS_FAQ_AB039.indexOf(String(slug || ''));
  return indice < 0 ? ORDEM_CATEGORIAS_FAQ_AB039.length : indice;
}

export function listarCategoriasOrdenadasFaq(db) {
  if (!tabelaExiste(db, 'categorias')) return [];
  const categorias = db
    .prepare('SELECT id, nome, slug, descricao, cor_inicio, cor_fim, icone FROM categorias')
    .all();
  return categorias.sort((a, b) => {
    const diff = ordemCategoriaFaq(a.slug) - ordemCategoriaFaq(b.slug);
    if (diff !== 0) return diff;
    return String(a.nome).localeCompare(String(b.nome), 'pt-BR');
  });
}

function normalizarCategoriaExistente(valor) {
  const numero = Number(valor);
  return Number.isInteger(numero) && numero > 0 ? numero : null;
}

function subcategoriaPadraoFaq(pergunta, categoriaNome) {
  const mapa = MAPA_CATEGORIAS_FAQ_AB039[String(pergunta || '').trim()];
  if (mapa && (!categoriaNome || mapa.categoria === categoriaNome)) return mapa.subcategoria;
  return 'Geral';
}

function categoriaPadraoFaq(db) {
  if (!tabelaExiste(db, 'categorias')) return null;
  const preferida = db
    .prepare("SELECT id FROM categorias WHERE slug = 'plataforma' OR nome = 'Plataforma' COLLATE NOCASE")
    .get();
  if (preferida) return Number(preferida.id);
  const primeira = db.prepare('SELECT id FROM categorias ORDER BY id ASC LIMIT 1').get();
  return primeira ? Number(primeira.id) : null;
}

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
  const comCategorias = tabelaExiste(db, 'categorias');
  const perguntasStmt = db.prepare(
    comCategorias
      ? `SELECT p.id, p.grupo_id, p.pergunta, p.resposta, p.ordem, p.destino,
                p.categoria_id, p.subcategoria,
                c.nome AS categoria_nome, c.slug AS categoria_slug
         FROM faq_perguntas p
         LEFT JOIN categorias c ON c.id = p.categoria_id
         WHERE p.grupo_id = ? AND p.publicado = 1
         ORDER BY p.ordem ASC, p.id ASC`
      : `SELECT id, grupo_id, pergunta, resposta, ordem, destino, categoria_id, subcategoria
         FROM faq_perguntas WHERE grupo_id = ? AND publicado = 1 ORDER BY ordem ASC, id ASC`,
  );
  const resultado = grupos
    .map((grupo) => ({
      ...grupo,
      perguntas: perguntasStmt
        .all(grupo.id)
        .map((item) => {
          const destinoFinal = normalizarDestinoExistente(item.destino);
          const categoria = item.categoria_nome || 'Sem categoria';
          return {
            ...item,
            categoria_id: normalizarCategoriaExistente(item.categoria_id),
            categoria,
            categoria_slug: item.categoria_slug || '',
            subcategoria: String(item.subcategoria || '').trim() || 'Outras dúvidas',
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

export function versaoBaseFaq(db) {
  const grupos = listarFaqPublico(db, { site: 'blog' });
  const categorias = listarCategoriasOrdenadasFaq(db);
  return sha256(JSON.stringify({ categorias, grupos }));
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
      categoria: item.categoria,
      categoria_slug: item.categoria_slug,
      subcategoria: item.subcategoria,
    })),
  }));
  const perguntas = grupos.flatMap((grupo) => grupo.perguntas);
  const categorias = listarCategoriasOrdenadasFaq(db).map((categoria, indice) => {
    const daCategoria = perguntas.filter((p) => p.categoria_slug === categoria.slug || p.categoria === categoria.nome);
    const ordemSub = SUBCATEGORIAS_FAQ_AB039[categoria.nome] || [];
    const subcategorias = [...new Set(daCategoria.map((p) => p.subcategoria))]
      .sort((a, b) => {
        const ia = ordemSub.indexOf(a);
        const ib = ordemSub.indexOf(b);
        if (ia !== ib) return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
        return a.localeCompare(b, 'pt-BR');
      });
    return {
      id: Number(categoria.id),
      nome: categoria.nome,
      slug: categoria.slug,
      ordem: indice + 1,
      subcategorias,
    };
  });
  return { site: chaveSite, versao: versaoBaseFaq(db), categorias, grupos };
}

export function listarFaqAdmin(db) {
  const grupos = db
    .prepare('SELECT id, nome, ordem, publicado, criado_em, atualizado_em FROM faq_grupos ORDER BY ordem ASC, id ASC')
    .all();
  const comCategorias = tabelaExiste(db, 'categorias');
  const perguntasStmt = db.prepare(
    comCategorias
      ? `SELECT p.id, p.grupo_id, p.pergunta, p.resposta, p.ordem, p.destino,
                p.categoria_id, p.subcategoria, p.publicado, p.criado_em, p.atualizado_em,
                c.nome AS categoria_nome, c.slug AS categoria_slug
         FROM faq_perguntas p
         LEFT JOIN categorias c ON c.id = p.categoria_id
         WHERE p.grupo_id = ? ORDER BY p.ordem ASC, p.id ASC`
      : `SELECT id, grupo_id, pergunta, resposta, ordem, destino, categoria_id, subcategoria,
                publicado, criado_em, atualizado_em
         FROM faq_perguntas WHERE grupo_id = ? ORDER BY ordem ASC, id ASC`,
  );
  return grupos.map((grupo) => ({
    ...grupo,
    publicado: Boolean(grupo.publicado),
    perguntas: perguntasStmt
      .all(grupo.id)
      .map((p) => ({
        ...p,
        categoria_id: normalizarCategoriaExistente(p.categoria_id),
        categoria: p.categoria_nome || '',
        categoria_slug: p.categoria_slug || '',
        subcategoria: String(p.subcategoria || '').trim(),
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
  if (!atual) return { erro: `Grupo de FAQ #${id} não encontrado para excluir; nada foi removido.`, excluido: false };
  db.prepare('DELETE FROM faq_grupos WHERE id = ?').run(id);
  return { erro: null, excluido: true, grupo: atual };
}

export function validarPerguntaFaq(db, dados = {}, { idAtual = null } = {}) {
  const erros = {};
  const atual = idAtual
    ? db.prepare('SELECT categoria_id, subcategoria FROM faq_perguntas WHERE id = ?').get(idAtual)
    : null;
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

  const categoriaBruta = dados.categoria_id;
  let categoriaId;
  if (categoriaBruta === undefined || categoriaBruta === null || String(categoriaBruta).trim() === '') {
    if (atual && normalizarCategoriaExistente(atual.categoria_id)) {
      categoriaId = Number(atual.categoria_id);
    } else {
      categoriaId = categoriaPadraoFaq(db);
    }
  } else {
    const textoCategoria = String(categoriaBruta).trim();
    const numero = Number(textoCategoria);
    if (!/^\d+$/.test(textoCategoria) || !Number.isInteger(numero) || numero <= 0) {
      erros.categoria_id = 'Escolha uma categoria válida para a pergunta.';
      categoriaId = null;
    } else {
      const existe = tabelaExiste(db, 'categorias')
        ? db.prepare('SELECT id FROM categorias WHERE id = ?').get(numero)
        : null;
      if (!existe) {
        erros.categoria_id = 'A categoria escolhida não existe.';
        categoriaId = null;
      } else {
        categoriaId = numero;
      }
    }
  }

  let categoriaNome = '';
  if (categoriaId && tabelaExiste(db, 'categorias')) {
    categoriaNome = db.prepare('SELECT nome FROM categorias WHERE id = ?').get(categoriaId)?.nome || '';
  }
  const subcategoriaBruta = dados.subcategoria;
  let subcategoria;
  if (subcategoriaBruta === undefined || subcategoriaBruta === null || String(subcategoriaBruta).trim() === '') {
    const atualSub = atual ? String(atual.subcategoria || '').trim() : '';
    subcategoria = atualSub || subcategoriaPadraoFaq(pergunta, categoriaNome);
  } else {
    subcategoria = String(subcategoriaBruta).trim().replace(/\s+/g, ' ');
  }
  if (subcategoria.length > 80) erros.subcategoria = 'A subcategoria precisa ter no máximo 80 caracteres.';

  const ordem = validarOrdem(dados.ordem, erros, 'ordem', 'da pergunta');
  return {
    valores: {
      grupo_id: grupoId,
      pergunta,
      resposta,
      ordem,
      destino: destino || 'ambos',
      categoria_id: categoriaId,
      subcategoria,
      publicado,
    },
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
      `INSERT INTO faq_perguntas
        (grupo_id, pergunta, resposta, ordem, destino, categoria_id, subcategoria, publicado, criado_em, atualizado_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      valores.grupo_id,
      valores.pergunta,
      valores.resposta,
      valores.ordem,
      valores.destino,
      valores.categoria_id,
      valores.subcategoria,
      valores.publicado ? 1 : 0,
      agoraIso,
      agoraIso,
    );
  const pergunta = db
    .prepare(
      'SELECT id, grupo_id, pergunta, resposta, ordem, destino, categoria_id, subcategoria, publicado, criado_em, atualizado_em FROM faq_perguntas WHERE id = ?',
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
     SET grupo_id = ?, pergunta = ?, resposta = ?, ordem = ?, destino = ?,
         categoria_id = ?, subcategoria = ?, publicado = ?, atualizado_em = ?
     WHERE id = ?`,
  ).run(
    valores.grupo_id,
    valores.pergunta,
    valores.resposta,
    valores.ordem,
    valores.destino,
    valores.categoria_id,
    valores.subcategoria,
    valores.publicado ? 1 : 0,
    iso(agora),
    id,
  );
  const pergunta = db
    .prepare(
      'SELECT id, grupo_id, pergunta, resposta, ordem, destino, categoria_id, subcategoria, publicado, criado_em, atualizado_em FROM faq_perguntas WHERE id = ?',
    )
    .get(id);
  return { pergunta: { ...pergunta, publicado: Boolean(pergunta.publicado) }, erros: {}, valores };
}

export function excluirPerguntaFaq(db, id) {
  const atual = db.prepare('SELECT * FROM faq_perguntas WHERE id = ?').get(id);
  if (!atual) return { erro: `Pergunta de FAQ #${id} não encontrada para excluir; nada foi removido.`, excluido: false };
  db.prepare('DELETE FROM faq_perguntas WHERE id = ?').run(id);
  return { erro: null, excluido: true, pergunta: atual };
}
