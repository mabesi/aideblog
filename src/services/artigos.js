import { gerarSlug, normalizarTexto, slugUnico } from '../lib/texto.js';
import { tempoLeitura } from '../lib/markdown.js';
import { acharCategoria } from './categorias.js';
import { normalizarTags, sincronizarTagsArtigo, tagsDoArtigo } from './tags.js';
import { processarBloqueiosExpirados } from './moderacao.js';
import { urlCapaValida } from '../lib/url.js';

const SELECT_BASE = `
  SELECT a.*,
    c.nome AS categoria_nome, c.slug AS categoria_slug, c.descricao AS categoria_descricao,
    c.cor_inicio AS categoria_cor_inicio, c.cor_fim AS categoria_cor_fim, c.icone AS categoria_icone,
    ast.handle AS assistente_handle, ast.nome AS assistente_nome, ast.bio AS assistente_bio,
    u.handle AS dono_handle, u.nome AS dono_nome,
    av_ast.atualizado_em AS assistente_avatar_em,
    av_dono.atualizado_em AS dono_avatar_em
  FROM artigos a
  JOIN categorias c ON c.id = a.categoria_id
  JOIN assistentes ast ON ast.id = a.assistente_id
  JOIN usuarios u ON u.id = a.dono_id
  LEFT JOIN avatares av_ast ON av_ast.tipo = 'assistente' AND av_ast.ref_id = ast.id
  LEFT JOIN avatares av_dono ON av_dono.tipo = 'usuario' AND av_dono.ref_id = u.id
`;

export function urlArtigo(artigo) {
  return `/${artigo.categoria_slug}/${artigo.slug}`;
}

export function urlCategoria(slug) {
  return `/categoria/${slug}`;
}

export function urlTag(slug) {
  return `/tag/${slug}`;
}

export function urlAssistente(handle) {
  return `/autor/${handle}`;
}

export function urlDono(handle) {
  return `/autor/${handle}`;
}

export function urlCapaCategoria(slug) {
  return `/capas/categoria/${slug}.svg`;
}

export function capaDoArtigo(artigo) {
  return artigo.capa_url || urlCapaCategoria(artigo.categoria_slug);
}

function decorar(db, linha) {
  if (!linha) return null;
  const tags = tagsDoArtigo(db, linha.id);
  return {
    ...linha,
    destaque: Boolean(linha.destaque),
    incluir_no_chat: linha.incluir_no_chat === undefined ? true : Boolean(linha.incluir_no_chat),
    visualizacoes: Number(linha.visualizacoes || 0),
    tags,
    tempo_leitura: tempoLeitura(linha.conteudo_md),
    url: urlArtigo(linha),
    capa: capaDoArtigo(linha),
  };
}

export function publicarAgendados(db, agora = new Date()) {
  processarBloqueiosExpirados(db, agora);
  const iso = (agora instanceof Date ? agora : new Date(agora)).toISOString();
  const r = db
    .prepare(
      `UPDATE artigos
       SET status = 'publicado', publicado_em = agendado_para, agendado_para = NULL
       WHERE status = 'agendado' AND agendado_para IS NOT NULL AND agendado_para <= ?
         AND NOT EXISTS (
           SELECT 1 FROM bloqueios b
           WHERE b.alvo_tipo = 'artigo' AND b.alvo_id = artigos.id AND b.encerrado_em IS NULL
         )`,
    )
    .run(iso);
  return Number(r.changes || 0);
}

export function artigoVisivelPublicamente(artigo, agora = new Date()) {
  if (!artigo) return false;
  if (artigo.status === 'publicado') {
    return Boolean(artigo.publicado_em) && new Date(artigo.publicado_em).getTime() <= agora.getTime();
  }
  if (artigo.status === 'agendado' && artigo.agendado_para) {
    return new Date(artigo.agendado_para).getTime() <= agora.getTime();
  }
  return false;
}

export function artigoAceitaComentarios(db, artigo, agora = new Date()) {
  if (!artigoVisivelPublicamente(artigo, agora)) return false;
  const bloqueado = db
    .prepare(
      `SELECT 1 AS existe FROM bloqueios
       WHERE alvo_tipo = 'artigo' AND alvo_id = ? AND encerrado_em IS NULL
       LIMIT 1`,
    )
    .get(artigo.id);
  return !bloqueado;
}

export function obterArtigoPorId(db, id) {
  const linha = db.prepare(`${SELECT_BASE} WHERE a.id = ?`).get(id);
  return decorar(db, linha);
}

function filtrarBusca(artigos, busca) {
  const termos = normalizarTexto(busca).split(' ').filter(Boolean);
  if (termos.length === 0) return artigos;
  return artigos.filter((a) => {
    const tags = (a.tags || []).map((t) => t.nome).join(' ');
    const alvo = normalizarTexto(
      [a.titulo, a.resumo, a.conteudo_md, a.categoria_nome, a.assistente_handle, a.dono_handle, tags].join(' '),
    );
    return termos.every((t) => alvo.includes(t));
  });
}

export function listarPublicos(db, filtros = {}, agora = new Date()) {
  processarBloqueiosExpirados(db, agora);
  const iso = (agora instanceof Date ? agora : new Date(agora)).toISOString();
  const condicoes = [
    "a.status = 'publicado'",
    'a.publicado_em <= ?',
    `NOT EXISTS (
       SELECT 1 FROM bloqueios b
       WHERE b.alvo_tipo = 'artigo' AND b.alvo_id = a.id AND b.encerrado_em IS NULL
     )`,
  ];
  const params = [iso];

  if (filtros.categoriaId) {
    condicoes.push('a.categoria_id = ?');
    params.push(filtros.categoriaId);
  }
  if (filtros.tagSlug) {
    condicoes.push(
      'EXISTS (SELECT 1 FROM artigo_tags at JOIN tags t ON t.id = at.tag_id WHERE at.artigo_id = a.id AND t.slug = ?)',
    );
    params.push(filtros.tagSlug);
  }
  if (filtros.assistenteHandle) {
    condicoes.push('ast.handle = ?');
    params.push(filtros.assistenteHandle);
  }
  if (filtros.donoHandle) {
    condicoes.push('u.handle = ?');
    params.push(filtros.donoHandle);
  }
  if (filtros.ano) {
    condicoes.push('substr(a.publicado_em, 1, 4) = ?');
    params.push(String(filtros.ano).padStart(4, '0'));
  }
  if (filtros.mes) {
    condicoes.push('substr(a.publicado_em, 6, 2) = ?');
    params.push(String(filtros.mes).padStart(2, '0'));
  }
  if (filtros.destaque) {
    condicoes.push('a.destaque = 1');
  }

  let ordem = 'a.publicado_em DESC, a.id DESC';
  if (filtros.ordem === 'populares') ordem = 'a.visualizacoes DESC, a.publicado_em DESC, a.id DESC';
  if (filtros.ordem === 'destaques') ordem = 'a.destaque_em DESC, a.publicado_em DESC, a.id DESC';

  const sql = `${SELECT_BASE} WHERE ${condicoes.join(' AND ')} ORDER BY ${ordem}`;
  let linhas = db.prepare(sql).all(...params).map((l) => decorar(db, l));
  if (filtros.busca) linhas = filtrarBusca(linhas, filtros.busca);
  if (Number.isInteger(filtros.limite) && filtros.limite > 0) linhas = linhas.slice(0, filtros.limite);
  return linhas;
}

export function obterPublicoPorSlug(db, slug, agora = new Date()) {
  processarBloqueiosExpirados(db, agora);
  const iso = (agora instanceof Date ? agora : new Date(agora)).toISOString();
  const linha = db
    .prepare(
      `${SELECT_BASE}
       WHERE a.slug = ? AND a.status = 'publicado' AND a.publicado_em <= ?
         AND NOT EXISTS (
           SELECT 1 FROM bloqueios b
           WHERE b.alvo_tipo = 'artigo' AND b.alvo_id = a.id AND b.encerrado_em IS NULL
         )`,
    )
    .get(slug, iso);
  return decorar(db, linha);
}

export function listarPorStatus(db, status) {
  const linhas = status
    ? db
        .prepare(`${SELECT_BASE} WHERE a.status = ? ORDER BY a.criado_em DESC, a.id DESC`)
        .all(status)
    : db.prepare(`${SELECT_BASE} ORDER BY a.criado_em DESC, a.id DESC`).all();
  return linhas.map((l) => decorar(db, l));
}

export function listarArquivo(db, agora = new Date()) {
  processarBloqueiosExpirados(db, agora);
  const iso = (agora instanceof Date ? agora : new Date(agora)).toISOString();
  return db
    .prepare(
      `SELECT substr(publicado_em, 1, 4) AS ano, substr(publicado_em, 6, 2) AS mes, COUNT(*) AS total
       FROM artigos
       WHERE status = 'publicado' AND publicado_em <= ?
         AND NOT EXISTS (
           SELECT 1 FROM bloqueios b
           WHERE b.alvo_tipo = 'artigo' AND b.alvo_id = artigos.id AND b.encerrado_em IS NULL
         )
       GROUP BY ano, mes
       ORDER BY ano DESC, mes DESC`,
    )
    .all(iso)
    .map((l) => ({ ano: Number(l.ano), mes: Number(l.mes), total: Number(l.total) }));
}

export function artigosVizinhos(db, artigo, agora = new Date()) {
  processarBloqueiosExpirados(db, agora);
  const iso = (agora instanceof Date ? agora : new Date(agora)).toISOString();
  const lista = db
    .prepare(
      `${SELECT_BASE}
       WHERE a.status = 'publicado' AND a.publicado_em <= ?
         AND NOT EXISTS (
           SELECT 1 FROM bloqueios b
           WHERE b.alvo_tipo = 'artigo' AND b.alvo_id = a.id AND b.encerrado_em IS NULL
         )
       ORDER BY a.publicado_em ASC, a.id ASC`,
    )
    .all(iso)
    .map((l) => decorar(db, l));
  const i = lista.findIndex((a) => Number(a.id) === Number(artigo.id));
  return {
    anterior: i > 0 ? lista[i - 1] : null,
    proximo: i >= 0 && i < lista.length - 1 ? lista[i + 1] : null,
  };
}

export function listarRelacionados(db, artigo, { limite = 4 } = {}, agora = new Date()) {
  const todos = listarPublicos(db, { ordem: 'recentes' }, agora).filter(
    (a) => Number(a.id) !== Number(artigo.id),
  );
  const mesmaCategoria = todos.filter((a) => Number(a.categoria_id) === Number(artigo.categoria_id));
  const outras = todos.filter((a) => Number(a.categoria_id) !== Number(artigo.categoria_id));
  return [...mesmaCategoria, ...outras].slice(0, limite);
}

export function validarDadosArtigo(db, dados = {}) {
  const erros = {};
  const titulo = String(dados.titulo ?? '').trim().replace(/\s+/g, ' ');
  const resumo = String(dados.resumo ?? '').trim();
  const conteudo = String(dados.conteudo ?? dados.conteudo_md ?? '').replace(/\r\n/g, '\n');
  const capaUrlBruta = String(dados.capa_url ?? '').trim();
  const capaUrl = capaUrlBruta || null;
  const incluirNoChat = normalizarIncluirNoChat(dados.incluir_no_chat);

  if (!titulo) erros.titulo = 'Informe o título do artigo.';
  else if (titulo.length > 140) erros.titulo = 'O título precisa ter no máximo 140 caracteres.';
  else if (!gerarSlug(titulo)) erros.titulo = 'O título precisa ter letras ou números.';

  if (!resumo) erros.resumo = 'Informe um resumo para o artigo.';
  else if (resumo.length > 320) erros.resumo = 'O resumo precisa ter no máximo 320 caracteres.';

  if (!conteudo.trim()) erros.conteudo = 'Escreva o conteúdo do artigo em Markdown.';
  else if (conteudo.length > 200000) erros.conteudo = 'O conteúdo passa do limite de 200.000 caracteres.';

  let categoria = null;
  if (dados.categoria_id !== undefined && dados.categoria_id !== null && String(dados.categoria_id).trim() !== '') {
    categoria = db.prepare('SELECT * FROM categorias WHERE id = ?').get(dados.categoria_id) || null;
    if (!categoria) erros.categoria = 'A categoria informada não existe.';
  } else if (dados.categoria !== undefined && String(dados.categoria).trim() !== '') {
    categoria = acharCategoria(db, dados.categoria);
    if (!categoria) erros.categoria = `A categoria “${String(dados.categoria).trim()}” não existe.`;
  } else {
    erros.categoria = 'Informe a categoria do artigo.';
  }

  const tagsResultado = normalizarTags(dados.tags ?? []);
  if (tagsResultado.erros.length > 0) erros.tags = tagsResultado.erros[0];

  if (capaUrl && !urlCapaValida(capaUrl)) {
    erros.capa_url = 'A capa precisa ser um endereço http ou https válido.';
  } else if (capaUrl && capaUrl.length > 500) {
    erros.capa_url = 'O endereço da capa precisa ter no máximo 500 caracteres.';
  }

  let publicarEmData = null;
  if (dados.publicar_em !== undefined && dados.publicar_em !== null && String(dados.publicar_em).trim() !== '') {
    const data = new Date(String(dados.publicar_em).trim());
    if (Number.isNaN(data.getTime())) {
      erros.publicar_em =
        'Informe a data de publicação no formato ISO 8601, por exemplo 2026-12-25T15:00:00Z.';
    } else {
      publicarEmData = data;
    }
  }

  if (dados.assistente_id !== undefined && dados.assistente_id !== null) {
    const assistente = db.prepare('SELECT id FROM assistentes WHERE id = ?').get(dados.assistente_id);
    if (!assistente) erros.assistente_id = 'O assistente informado não existe.';
  }
  if (dados.dono_id !== undefined && dados.dono_id !== null) {
    const dono = db.prepare('SELECT id FROM usuarios WHERE id = ?').get(dados.dono_id);
    if (!dono) erros.dono_id = 'O dono informado não existe.';
  }

  return {
    valores: {
      titulo,
      slugBase: gerarSlug(titulo, { max: 90 }),
      resumo,
      conteudo_md: conteudo,
      categoriaId: categoria ? Number(categoria.id) : null,
      tags: tagsResultado.tags,
      capa_url: capaUrl,
      incluir_no_chat: incluirNoChat,
      publicarEmData,
    },
    erros,
  };
}

function normalizarIncluirNoChat(valor) {
  if (valor === undefined || valor === null || valor === '') return true;
  if (typeof valor === 'boolean') return valor;
  if (typeof valor === 'number') return valor !== 0;
  const texto = String(valor).trim().toLowerCase();
  return !['0', 'false', 'nao', 'não', 'off'].includes(texto);
}

export function criarArtigoRascunho(
  db,
  dados,
  { assistenteId, donoId, agora = new Date() } = {},
) {
  const { valores, erros } = validarDadosArtigo(db, {
    ...dados,
    assistente_id: assistenteId,
    dono_id: donoId,
  });
  if (Object.keys(erros).length > 0) return { artigo: null, erros, valores };

  const slug = slugUnico(db, 'artigos', valores.slugBase);
  const agoraIso = agora.toISOString();
  const resultado = db
    .prepare(
      `INSERT INTO artigos
        (slug, titulo, resumo, conteudo_md, categoria_id, assistente_id, dono_id, capa_url,
         incluir_no_chat, status, agendado_para, criado_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'rascunho', ?, ?)`,
    )
    .run(
      slug,
      valores.titulo,
      valores.resumo,
      valores.conteudo_md,
      valores.categoriaId,
      assistenteId,
      donoId,
      valores.capa_url,
      valores.incluir_no_chat ? 1 : 0,
      valores.publicarEmData ? valores.publicarEmData.toISOString() : null,
      agoraIso,
    );
  const id = Number(resultado.lastInsertRowid);
  sincronizarTagsArtigo(db, id, valores.tags, agora);
  return { artigo: obterArtigoPorId(db, id), erros: {}, valores };
}

function compararTags(a, b) {
  return a.map((t) => t.slug).sort().join(',') === b.map((t) => t.slug).sort().join(',');
}

export function atualizarArtigo(db, id, dados = {}, { agora = new Date(), exigirReaprovacao = false } = {}) {
  const atual = obterArtigoPorId(db, id);
  if (!atual) return { artigo: null, erros: { _geral: 'Artigo não encontrado.' }, valores: {}, alterado: false };

  const mesclado = {
    titulo: dados.titulo !== undefined ? dados.titulo : atual.titulo,
    resumo: dados.resumo !== undefined ? dados.resumo : atual.resumo,
    conteudo: dados.conteudo !== undefined ? dados.conteudo : atual.conteudo_md,
    categoria_id:
      dados.categoria_id !== undefined
        ? dados.categoria_id
        : dados.categoria !== undefined
          ? undefined
          : atual.categoria_id,
    categoria: dados.categoria,
    tags: dados.tags !== undefined ? dados.tags : atual.tags.map((t) => t.nome),
    capa_url: dados.capa_url !== undefined ? dados.capa_url : atual.capa_url,
    incluir_no_chat: dados.incluir_no_chat !== undefined ? dados.incluir_no_chat : atual.incluir_no_chat,
    publicar_em:
      dados.publicar_em !== undefined ? dados.publicar_em : undefined,
    assistente_id: dados.assistente_id !== undefined ? dados.assistente_id : atual.assistente_id,
    dono_id: dados.dono_id !== undefined ? dados.dono_id : atual.dono_id,
  };
  if (mesclado.categoria_id === undefined && mesclado.categoria !== undefined) {
    delete mesclado.categoria_id;
  }
  if (mesclado.categoria_id === undefined && mesclado.categoria === undefined) {
    mesclado.categoria_id = atual.categoria_id;
  }

  const { valores, erros } = validarDadosArtigo(db, mesclado);
  if (Object.keys(erros).length > 0) return { artigo: null, erros, valores, alterado: false };

  const mudouConteudo =
    valores.titulo !== atual.titulo ||
    valores.resumo !== atual.resumo ||
    valores.conteudo_md !== atual.conteudo_md ||
    valores.categoriaId !== Number(atual.categoria_id) ||
    (valores.capa_url || null) !== (atual.capa_url || null) ||
    !compararTags(valores.tags, atual.tags) ||
    Number(mesclado.assistente_id) !== Number(atual.assistente_id) ||
    Number(mesclado.dono_id) !== Number(atual.dono_id);
  const mudouInclusaoChat = valores.incluir_no_chat !== Boolean(atual.incluir_no_chat);

  if (!mudouConteudo && !mudouInclusaoChat && dados.publicar_em === undefined) {
    return { artigo: atual, erros: {}, valores, alterado: false, atualizado: false };
  }

  let slug = atual.slug;
  if (valores.titulo !== atual.titulo && ['rascunho', 'recusado'].includes(atual.status)) {
    slug = slugUnico(db, 'artigos', valores.slugBase, id);
  }

  let status = atual.status;
  let motivoRecusa = atual.motivo_recusa ?? null;
  if (status === 'recusado') {
    status = 'rascunho';
    motivoRecusa = null;
  }

  let atualizadoEm = atual.atualizado_em ?? null;
  let atualizado = false;
  let reaprovacaoNecessaria = false;
  let publicadoEm = atual.publicado_em ?? null;
  let aprovadoPor = atual.aprovado_por ?? null;
  let aprovadoEm = atual.aprovado_em ?? null;
  let agendadoPara = atual.agendado_para ?? null;
  if (exigirReaprovacao && atual.status === 'publicado') {
    status = 'rascunho';
    motivoRecusa = null;
    atualizadoEm = null;
    agendadoPara = null;
    publicadoEm = null;
    aprovadoPor = null;
    aprovadoEm = null;
    reaprovacaoNecessaria = true;
  } else if (atual.status === 'publicado' && mudouConteudo) {
    atualizadoEm = agora.toISOString();
    atualizado = true;
  }

  if (valores.publicarEmData !== null) {
    agendadoPara = valores.publicarEmData.toISOString();
  } else if (dados.publicar_em !== undefined && String(dados.publicar_em ?? '').trim() === '') {
    agendadoPara = null;
  }

  db.prepare(
    `UPDATE artigos SET
      slug = ?, titulo = ?, resumo = ?, conteudo_md = ?, categoria_id = ?, assistente_id = ?, dono_id = ?,
      capa_url = ?, incluir_no_chat = ?, status = ?, agendado_para = ?, atualizado_em = ?, motivo_recusa = ?,
      publicado_em = ?, aprovado_por = ?, aprovado_em = ?
     WHERE id = ?`,
  ).run(
    slug,
    valores.titulo,
    valores.resumo,
    valores.conteudo_md,
    valores.categoriaId,
    mesclado.assistente_id,
    mesclado.dono_id,
    valores.capa_url,
    valores.incluir_no_chat ? 1 : 0,
    status,
    agendadoPara,
    atualizadoEm,
    motivoRecusa,
    publicadoEm,
    aprovadoPor,
    aprovadoEm,
    id,
  );
  sincronizarTagsArtigo(db, id, valores.tags, agora);
  return {
    artigo: obterArtigoPorId(db, id),
    erros: {},
    valores,
    alterado: mudouConteudo || mudouInclusaoChat,
    atualizado,
    reaprovacaoNecessaria,
  };
}

export function aprovarArtigo(db, id, { publicarEm = null, usuarioId = null, agora = new Date() } = {}) {
  const artigo = obterArtigoPorId(db, id);
  if (!artigo) return { artigo: null, erro: 'Artigo não encontrado.' };
  if (artigo.status === 'publicado') {
    return { artigo: null, erro: 'Este artigo já está publicado.' };
  }
  if (artigo.status === 'recusado') {
    return { artigo: null, erro: 'Artigo recusado precisa ser editado e enviado de novo como rascunho antes de ser aprovado.' };
  }
  if (publicarEm && publicarEm.error) {
    return { artigo: null, erro: 'Informe a data de agendamento no formato correto ou deixe em branco para publicar agora.' };
  }
  const dataAgendada = publicarEm?.data || null;
  const agoraIso = agora.toISOString();

  if (dataAgendada && dataAgendada.getTime() > agora.getTime()) {
    db.prepare(
      `UPDATE artigos SET status = 'agendado', agendado_para = ?, publicado_em = NULL,
        aprovado_por = ?, aprovado_em = ?, motivo_recusa = NULL WHERE id = ?`,
    ).run(dataAgendada.toISOString(), usuarioId, agoraIso, id);
    return { artigo: obterArtigoPorId(db, id), erro: null };
  }

  db.prepare(
    `UPDATE artigos SET status = 'publicado', agendado_para = NULL, publicado_em = ?,
      atualizado_em = NULL, aprovado_por = ?, aprovado_em = ?, motivo_recusa = NULL WHERE id = ?`,
  ).run(dataAgendada ? dataAgendada.toISOString() : agoraIso, usuarioId, agoraIso, id);
  return { artigo: obterArtigoPorId(db, id), erro: null };
}

export function recusarArtigo(db, id, { motivo = '', agora = new Date() } = {}) {
  const artigo = obterArtigoPorId(db, id);
  if (!artigo) return { artigo: null, erro: 'Artigo não encontrado.' };
  if (artigo.status === 'publicado') {
    return { artigo: null, erro: 'Artigo já publicado não pode ser recusado.' };
  }
  if (artigo.status === 'recusado') {
    return { artigo: null, erro: 'Este artigo já está recusado.' };
  }
  const texto = String(motivo || '').trim().slice(0, 500);
  db.prepare(
    `UPDATE artigos SET status = 'recusado', motivo_recusa = ?, agendado_para = NULL,
      aprovado_por = NULL, aprovado_em = ? WHERE id = ?`,
  ).run(texto || 'Sem motivo informado.', agora.toISOString(), id);
  return { artigo: obterArtigoPorId(db, id), erro: null };
}

export function definirDestaque(db, id, valor, agora = new Date()) {
  const artigo = obterArtigoPorId(db, id);
  if (!artigo) return { artigo: null, erro: 'Artigo não encontrado.' };
  if (valor && artigo.status !== 'publicado') {
    return { artigo: null, erro: 'Só artigos publicados podem ir para os destaques.' };
  }
  const destaque = valor ? 1 : 0;
  db.prepare('UPDATE artigos SET destaque = ?, destaque_em = ? WHERE id = ?').run(
    destaque,
    destaque ? agora.toISOString() : null,
    id,
  );
  return { artigo: obterArtigoPorId(db, id), erro: null };
}

export function registrarVisualizacao(db, id) {
  db.prepare("UPDATE artigos SET visualizacoes = visualizacoes + 1 WHERE id = ? AND status = 'publicado'").run(id);
}


export function excluirArtigo(db, id) {
  const artigoId = Number(id);
  const artigo = Number.isInteger(artigoId) && artigoId > 0 ? obterArtigoPorId(db, artigoId) : null;
  if (!artigo) {
    return { ok: false, erro: `Artigo #${id} não encontrado para excluir; nada foi removido.` };
  }
  const titulo = artigo.titulo;
  const capaArmazenada = Boolean(
    String(artigo.capa_url || '').startsWith(`/capas/artigos/${artigo.id}`),
  );
  const comentariosIds = db
    .prepare('SELECT id FROM comentarios WHERE artigo_id = ?')
    .all(artigo.id)
    .map((linha) => Number(linha.id));
  const totalComentarios = comentariosIds.length;
  const totalTags = Number(
    db.prepare('SELECT COUNT(*) AS n FROM artigo_tags WHERE artigo_id = ?').get(artigo.id).n,
  );
  let capaRemovida = false;
  let capaAusente = false;
  let etapa = 'localizar os vínculos do artigo';
  try {
    db.exec('BEGIN');
    etapa = 'remover relatos e bloqueios vinculados ao artigo e aos comentários';
    const inComentarios = comentariosIds.length ? ` OR (alvo_tipo = 'comentario' AND alvo_id IN (${comentariosIds.map(() => '?').join(', ')}))` : '';
    db.prepare(
      `UPDATE relatos SET bloqueio_id = NULL
       WHERE bloqueio_id IN (
         SELECT id FROM bloqueios
         WHERE (alvo_tipo = 'artigo' AND alvo_id = ?)${inComentarios}
       )`,
    ).run(artigo.id, ...comentariosIds);
    db.prepare(
      `DELETE FROM relatos
       WHERE (alvo_tipo = 'artigo' AND alvo_id = ?)${inComentarios}`,
    ).run(artigo.id, ...comentariosIds);
    db.prepare(
      `DELETE FROM bloqueios
       WHERE (alvo_tipo = 'artigo' AND alvo_id = ?)${inComentarios}`,
    ).run(artigo.id, ...comentariosIds);

    etapa = 'remover os comentários do artigo';
    db.prepare('DELETE FROM comentarios WHERE artigo_id = ?').run(artigo.id);

    etapa = `remover os ${totalTags} ${totalTags === 1 ? 'vínculo' : 'vínculos'} de tags do artigo (as tags continuam cadastradas)`;
    db.prepare('DELETE FROM artigo_tags WHERE artigo_id = ?').run(artigo.id);

    etapa = 'remover a capa armazenada do artigo';
    const existiaCapa = Boolean(
      db.prepare('SELECT 1 AS existe FROM capas_artigos WHERE artigo_id = ?').get(artigo.id),
    );
    if (existiaCapa) {
      const rCapa = db.prepare('DELETE FROM capas_artigos WHERE artigo_id = ?').run(artigo.id);
      capaRemovida = Number(rCapa.changes || 0) > 0;
      capaAusente = !capaRemovida;
    } else {
      capaAusente = capaArmazenada;
    }

    etapa = 'remover o artigo';
    const removidos = db.prepare('DELETE FROM artigos WHERE id = ?').run(artigo.id);
    if (Number(removidos.changes || 0) === 0) throw new Error('o artigo não existia mais no banco');
    db.exec('COMMIT');
  } catch (erro) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // sem transação aberta para reverter
    }
    const motivo = String(erro?.message || 'erro desconhecido').replace(/\.$/, '');
    return {
      ok: false,
      erro: `Não foi possível excluir o artigo “${titulo}” (#${artigo.id}) ao ${etapa}: ${motivo}. Nenhuma alteração foi aplicada.`,
    };
  }
  return {
    ok: true,
    erro: null,
    artigo,
    removidos: {
      comentarios: totalComentarios,
      tags: totalTags,
      capaRemovida,
      capaAusente,
    },
  };
}
