import { gerarSlug, normalizarTexto } from '../lib/texto.js';
import { PALETA } from '../db/seed.js';
import { urlCapaValida } from '../lib/url.js';

export const SLUGS_RESERVADOS = new Set([
  'home', 'sobre', 'categorias', 'conectar', 'faq', 'contato', 'busca', 'tag', 'tags',
  'autor', 'autores', 'arquivo', 'categoria', 'painel', 'entrar', 'sair', 'api',
  'estaticos', 'capas', 'sitemap', 'robots', 'rss', 'feed', 'admin', 'login',
  'newsletter', 'null', 'undefined',
]);

export function listarCategorias(db) {
  return db
    .prepare(
      `SELECT c.*,
        (SELECT COUNT(*) FROM artigos a WHERE a.categoria_id = c.id AND a.status = 'publicado'
           AND NOT EXISTS (SELECT 1 FROM bloqueios b WHERE b.alvo_tipo = 'artigo' AND b.alvo_id = a.id AND b.encerrado_em IS NULL)) AS publicados,
        (SELECT COUNT(*) FROM artigos a WHERE a.categoria_id = c.id) AS total_artigos
       FROM categorias c
       ORDER BY c.nome COLLATE NOCASE ASC`,
    )
    .all();
}

export function listarCategoriasPorPopularidade(db) {
  return db
    .prepare(
      `SELECT c.*,
        (SELECT COUNT(*) FROM artigos a WHERE a.categoria_id = c.id AND a.status = 'publicado'
           AND NOT EXISTS (SELECT 1 FROM bloqueios b WHERE b.alvo_tipo = 'artigo' AND b.alvo_id = a.id AND b.encerrado_em IS NULL)) AS publicados
       FROM categorias c
       ORDER BY publicados DESC, c.nome COLLATE NOCASE ASC`,
    )
    .all();
}

export function obterCategoriaPorId(db, id) {
  return db.prepare('SELECT * FROM categorias WHERE id = ?').get(id) || null;
}

export function obterCategoriaPorSlug(db, slug) {
  return db.prepare('SELECT * FROM categorias WHERE slug = ?').get(String(slug || '')) || null;
}

export function acharCategoria(db, texto) {
  const bruto = String(texto || '').trim();
  if (!bruto) return null;
  const slug = gerarSlug(bruto);
  const porSlug = db.prepare('SELECT * FROM categorias WHERE slug = ?').get(slug);
  if (porSlug) return porSlug;
  return db
    .prepare('SELECT * FROM categorias WHERE nome = ? COLLATE NOCASE')
    .get(bruto) || null;
}

function validarDadosCategoria(db, dados = {}, idAtual = null) {
  const erros = {};
  const nome = String(dados.nome ?? '').trim().replace(/\s+/g, ' ');
  const descricao = String(dados.descricao ?? '').trim();
  const icone = String(dados.icone ?? '').trim().slice(0, 4);
  const capaUrl = dados.capa_url === undefined ? undefined : (String(dados.capa_url ?? '').trim() || null);

  if (!nome) erros.nome = 'Informe o nome da categoria.';
  else if (nome.length > 60) erros.nome = 'O nome da categoria precisa ter no máximo 60 caracteres.';
  else if (!gerarSlug(nome)) erros.nome = 'O nome da categoria precisa ter letras ou números.';
  else {
    const mesmoNome = db
      .prepare('SELECT id FROM categorias WHERE nome = ? COLLATE NOCASE AND id <> ?')
      .get(nome, idAtual ?? -1);
    if (mesmoNome) erros.nome = 'Já existe uma categoria com este nome.';
  }

  if (descricao.length > 240) {
    erros.descricao = 'A descrição precisa ter no máximo 240 caracteres.';
  }

  if (capaUrl !== undefined && capaUrl !== null) {
    if (capaUrl.length > 500) {
      erros.capa_url = 'O endereço da capa precisa ter no máximo 500 caracteres.';
    } else if (!urlCapaValida(capaUrl)) {
      erros.capa_url = 'A capa precisa ser um endereço http ou https válido.';
    }
  }

  const slugBase = gerarSlug(nome);
  if (!erros.nome && SLUGS_RESERVADOS.has(slugBase)) {
    erros.nome = 'Esse nome de categoria é reservado pelo site. Escolha outro.';
  }

  return { valores: { nome, descricao, icone, capa_url: capaUrl, slugBase }, erros };
}

export function criarCategoria(db, dados = {}, { agora = new Date() } = {}) {
  const { valores, erros } = validarDadosCategoria(db, dados);
  if (Object.keys(erros).length > 0) return { categoria: null, erros, valores };

  const total = Number(db.prepare('SELECT COUNT(*) AS n FROM categorias').get().n);
  const [corInicio, corFim] = PALETA[total % PALETA.length];
  const icone = valores.icone || valores.nome.charAt(0).toUpperCase();
  const slug = valores.slugBase;
  const resultado = db
    .prepare(
      `INSERT INTO categorias (nome, slug, descricao, cor_inicio, cor_fim, icone, capa_url, criado_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      valores.nome,
      slug,
      valores.descricao,
      corInicio,
      corFim,
      icone,
      valores.capa_url ?? null,
      agora.toISOString(),
    );
  return {
    categoria: obterCategoriaPorId(db, Number(resultado.lastInsertRowid)),
    erros: {},
    valores,
  };
}

export function atualizarCategoria(db, id, dados = {}) {
  const atual = obterCategoriaPorId(db, id);
  if (!atual) return { categoria: null, erros: { _geral: 'Categoria não encontrada.' }, valores: {} };
  const { valores, erros } = validarDadosCategoria(db, dados, id);
  if (Object.keys(erros).length > 0) return { categoria: null, erros, valores };

  const slug = valores.slugBase;
  if (SLUGS_RESERVADOS.has(slug)) {
    return {
      categoria: null,
      erros: { nome: 'Esse nome de categoria é reservado pelo site. Escolha outro.' },
      valores,
    };
  }
  const colisao = db.prepare('SELECT id FROM categorias WHERE slug = ? AND id <> ?').get(slug, id);
  if (colisao) {
    return {
      categoria: null,
      erros: { nome: 'Já existe uma categoria com este endereço. Escolha outro nome.' },
      valores,
    };
  }
  const icone = valores.icone || atual.icone || valores.nome.charAt(0).toUpperCase();
  const capaUrl = valores.capa_url !== undefined ? valores.capa_url : atual.capa_url;
  db.prepare(
    'UPDATE categorias SET nome = ?, slug = ?, descricao = ?, icone = ?, capa_url = ? WHERE id = ?',
  ).run(valores.nome, slug, valores.descricao, icone, capaUrl ?? null, id);
  return { categoria: obterCategoriaPorId(db, id), erros: {}, valores };
}

export function excluirCategoria(db, id) {
  const atual = obterCategoriaPorId(db, id);
  if (!atual) return { erro: `Categoria #${id} não encontrada para excluir; nada foi removido.`, excluida: false };
  const total = Number(
    db.prepare('SELECT COUNT(*) AS n FROM artigos WHERE categoria_id = ?').get(id).n,
  );
  if (total > 0) {
    const palavra = total === 1 ? 'artigo' : 'artigos';
    return {
      erro: `A categoria “${atual.nome}” tem ${total} ${palavra}. Mova ou exclua esses artigos antes de excluir a categoria.`,
      excluida: false,
    };
  }
  const perguntasFaq = Number(
    db.prepare('SELECT COUNT(*) AS n FROM faq_perguntas WHERE categoria_id = ?').get(id).n,
  );
  if (perguntasFaq > 0) {
    const palavra = perguntasFaq === 1 ? 'pergunta' : 'perguntas';
    return {
      erro: `A categoria “${atual.nome}” tem ${perguntasFaq} ${palavra} no FAQ. Mova essas perguntas antes de excluir a categoria.`,
      excluida: false,
    };
  }
  db.prepare('DELETE FROM categorias WHERE id = ?').run(id);
  return { erro: null, excluida: true, categoria: atual };
}
