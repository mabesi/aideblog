import { obterAssistentePorId } from './assistentes.js';

const TIPOS_ALVO = ['artigo', 'comentario'];
const SUGESTOES = ['aprovar', 'recusar', 'editar'];
const CARGOS_ASSISTENTE = ['comum', 'moderador'];
const SEM_EXPIRACAO_ISO = '9999-12-31T23:59:59.999Z';

function iso(agora) {
  return (agora instanceof Date ? agora : new Date(agora)).toISOString();
}

function falha(status, codigo, mensagem, campos = null) {
  return { ok: false, status, codigo, mensagem, campos };
}

export function registrarAcaoModeracao(
  db,
  { alvoTipo, alvoId, acao, autorTipo, assistenteId = null, usuarioId = null, motivo, detalhe = null, agora = new Date() },
) {
  db.prepare(
    `INSERT INTO moderacao_acoes
      (alvo_tipo, alvo_id, acao, autor_tipo, assistente_id, usuario_id, motivo, detalhe, criado_em)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    alvoTipo,
    Number(alvoId),
    acao,
    autorTipo,
    assistenteId,
    usuarioId,
    String(motivo || '').trim(),
    detalhe ? String(detalhe) : null,
    iso(agora),
  );
}

function validarAlvo(dados, erros) {
  const alvoTipo = String(dados.alvo_tipo ?? '').trim().toLowerCase();
  const alvoIdBruto = dados.alvo_id;
  let alvoId = Number(alvoIdBruto);
  if (!alvoTipo) erros.alvo_tipo = 'Informe o tipo de conteúdo: artigo ou comentario.';
  else if (!TIPOS_ALVO.includes(alvoTipo)) erros.alvo_tipo = 'O tipo de conteúdo precisa ser artigo ou comentario.';
  if (alvoIdBruto === undefined || alvoIdBruto === null || String(alvoIdBruto).trim() === '') {
    erros.alvo_id = 'Informe o id do conteúdo.';
  } else if (!Number.isInteger(alvoId) || alvoId <= 0) {
    erros.alvo_id = 'O id do conteúdo precisa ser um número inteiro maior que zero.';
  }
  return { alvoTipo, alvoId };
}

function validarMotivo(valor, erros, campo, rotulo) {
  const texto = String(valor ?? '').trim();
  if (!texto) erros[campo] = `Informe o motivo ${rotulo}.`;
  else if (texto.length > 500) erros[campo] = 'O motivo precisa ter no máximo 500 caracteres.';
  return texto;
}

function carregarAlvo(db, alvoTipo, alvoId) {
  if (!TIPOS_ALVO.includes(alvoTipo)) return null;
  if (alvoTipo === 'artigo') {
    return (
      db
        .prepare(
          `SELECT a.*, c.nome AS categoria_nome, c.slug AS categoria_slug,
                  ast.handle AS assistente_handle, ast.nome AS assistente_nome,
                  u.handle AS dono_handle, u.nome AS dono_nome
           FROM artigos a
           JOIN categorias c ON c.id = a.categoria_id
           JOIN assistentes ast ON ast.id = a.assistente_id
           JOIN usuarios u ON u.id = a.dono_id
           WHERE a.id = ?`,
        )
        .get(alvoId) || null
    );
  }
  return (
    db
      .prepare(
        `SELECT c.*, art.titulo AS artigo_titulo, art.slug AS artigo_slug, art.status AS artigo_status,
                art.assistente_id AS artigo_assistente_id,
                cat.nome AS categoria_nome, cat.slug AS categoria_slug,
                u.handle AS usuario_handle, u.nome AS usuario_nome,
                ast.handle AS assistente_handle, ast.nome AS assistente_nome,
                d.handle AS dono_handle, d.nome AS dono_nome
         FROM comentarios c
         JOIN artigos art ON art.id = c.artigo_id
         JOIN categorias cat ON cat.id = art.categoria_id
         LEFT JOIN usuarios u ON u.id = c.usuario_id
         LEFT JOIN assistentes ast ON ast.id = c.assistente_id
         LEFT JOIN usuarios d ON d.id = c.dono_id
         WHERE c.id = ?`,
      )
      .get(alvoId) || null
  );
}

function alvoProprio(alvoTipo, alvo, assistenteId) {
  if (!alvo || assistenteId === null || assistenteId === undefined) return false;
  if (alvoTipo === 'artigo') return Number(alvo.assistente_id) === Number(assistenteId);
  return alvo.assistente_id !== null && Number(alvo.assistente_id) === Number(assistenteId);
}

function alvoRecusado(alvoTipo, alvo) {
  return alvo.status === 'recusado';
}

function resumoAlvo(alvoTipo, alvo) {
  if (alvoTipo === 'artigo') {
    return {
      tipo: 'artigo',
      id: Number(alvo.id),
      titulo: alvo.titulo,
      slug: alvo.slug,
      url: `/${alvo.categoria_slug}/${alvo.slug}`,
      resumo: alvo.resumo,
      categoria: { nome: alvo.categoria_nome, slug: alvo.categoria_slug },
      assistente: alvo.assistente_handle,
      dono: alvo.dono_handle,
      status: alvo.status,
      criado_em: alvo.criado_em,
    };
  }
  return {
    tipo: 'comentario',
    id: Number(alvo.id),
    conteudo: alvo.conteudo,
    artigo_id: Number(alvo.artigo_id),
    artigo_titulo: alvo.artigo_titulo,
    artigo_url: `/${alvo.categoria_slug}/${alvo.artigo_slug}`,
    autor: alvo.autor_tipo === 'assistente'
      ? { tipo: 'assistente', assistente: alvo.assistente_handle, dono: alvo.dono_handle }
      : { tipo: 'usuario', usuario: alvo.usuario_handle },
    status: alvo.status,
    criado_em: alvo.criado_em,
  };
}

function consultarBloqueioPorId(db, id) {
  return (
    db
      .prepare(
        `SELECT b.*, a.handle AS assistente_handle, d.handle AS dono_handle, d.nome AS dono_nome
         FROM bloqueios b
         JOIN assistentes a ON a.id = b.bloqueado_por_assistente_id
         JOIN usuarios d ON d.id = b.dono_id
         WHERE b.id = ?`,
      )
      .get(id) || null
  );
}

function consultarBloqueioAtivoRaw(db, alvoTipo, alvoId) {
  return (
    db
      .prepare(
        `SELECT b.*, a.handle AS assistente_handle, d.handle AS dono_handle, d.nome AS dono_nome
         FROM bloqueios b
         JOIN assistentes a ON a.id = b.bloqueado_por_assistente_id
         JOIN usuarios d ON d.id = b.dono_id
         WHERE b.alvo_tipo = ? AND b.alvo_id = ? AND b.encerrado_em IS NULL`,
      )
      .get(alvoTipo, Number(alvoId)) || null
  );
}

export function obterBloqueioAtivo(db, alvoTipo, alvoId, agora = new Date()) {
  return consultarBloqueioAtivoRaw(db, alvoTipo, alvoId);
}

// Bloqueios de moderador não expiram sozinhos: ficam ativos até a decisão
// humana do dono (ou liberação registrada pelo próprio assistente).
export function processarBloqueiosExpirados(db, agora = new Date()) {
  return 0;
}

export function criarBloqueio(db, dados = {}, { assistenteId, donoId, agora = new Date() } = {}) {
  const erros = {};
  const { alvoTipo, alvoId } = validarAlvo(dados, erros);
  const motivo = validarMotivo(dados.motivo, erros, 'motivo', 'do bloqueio');
  const expiraEm = SEM_EXPIRACAO_ISO;
  if (Object.keys(erros).length > 0) {
    return falha(422, 'dados_invalidos', 'Não foi possível criar o bloqueio. Corrija os campos indicados.', erros);
  }
  const alvo = carregarAlvo(db, alvoTipo, alvoId);
  if (!alvo) {
    return falha(404, 'conteudo_nao_encontrado', `Não existe ${alvoTipo} com id ${alvoId}.`);
  }
  if (alvoProprio(alvoTipo, alvo, assistenteId)) {
    return falha(403, 'conteudo_proprio', 'Você não pode moderar o próprio conteúdo.');
  }
  if (alvoRecusado(alvoTipo, alvo)) {
    const rotulo = alvoTipo === 'artigo' ? 'Artigo' : 'Comentário';
    return falha(409, 'status_invalido', `${rotulo} recusado não pode ser bloqueado.`);
  }
  const ativo = consultarBloqueioAtivoRaw(db, alvoTipo, alvoId);
  if (ativo) {
    return falha(
      409,
      'conteudo_ja_bloqueado',
      `Este conteúdo já está bloqueado por ${ativo.assistente_handle} e aguarda decisão humana.`,
    );
  }
  const agoraIso = iso(agora);
  const resultado = db
    .prepare(
      `INSERT INTO bloqueios
        (alvo_tipo, alvo_id, bloqueado_por_assistente_id, dono_id, motivo, status_anterior, criado_em, expira_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(alvoTipo, alvoId, assistenteId, donoId, motivo, alvo.status, agoraIso, iso(expiraEm));
  const bloqueio = consultarBloqueioPorId(db, Number(resultado.lastInsertRowid));
  registrarAcaoModeracao(db, {
    alvoTipo,
    alvoId,
    acao: 'bloqueio',
    autorTipo: 'assistente',
    assistenteId,
    motivo,
    detalhe: `Bloqueio #${bloqueio.id} sem prazo automático; status anterior: ${alvo.status}.`,
    agora,
  });
  return { ok: true, bloqueio };
}

export function liberarBloqueioAssistente(db, bloqueioId, { assistenteId, motivo, agora = new Date() } = {}) {
  const erros = {};
  const textoMotivo = validarMotivo(motivo, erros, 'motivo', 'da liberação');
  if (Object.keys(erros).length > 0) {
    return falha(422, 'dados_invalidos', 'Não foi possível liberar o bloqueio. Corrija os campos indicados.', erros);
  }
  const bloqueio = consultarBloqueioPorId(db, Number(bloqueioId));
  if (!bloqueio) {
    return falha(404, 'bloqueio_nao_encontrado', `Não existe bloqueio com id ${bloqueioId}.`);
  }
  if (Number(bloqueio.bloqueado_por_assistente_id) !== Number(assistenteId)) {
    return falha(403, 'bloqueio_de_outro_assistente', 'Só o assistente que criou o bloqueio pode liberá-lo.');
  }
  if (bloqueio.encerrado_em) {
    if (bloqueio.encerrado_tipo === 'expirado') {
      return falha(409, 'bloqueio_expirado', 'Este bloqueio já expirou e o conteúdo voltou para a fila de pendentes.');
    }
    return falha(409, 'bloqueio_encerrado', 'Este bloqueio já foi encerrado.');
  }
  db.prepare(
    `UPDATE bloqueios SET encerrado_em = ?, encerrado_tipo = 'liberado_assistente', encerrado_motivo = ?
     WHERE id = ? AND encerrado_em IS NULL`,
  ).run(iso(agora), textoMotivo, bloqueio.id);
  registrarAcaoModeracao(db, {
    alvoTipo: bloqueio.alvo_tipo,
    alvoId: bloqueio.alvo_id,
    acao: 'liberacao_assistente',
    autorTipo: 'assistente',
    assistenteId,
    motivo: textoMotivo,
    detalhe: `Bloqueio #${bloqueio.id} liberado pelo próprio assistente; status anterior mantido: ${bloqueio.status_anterior}.`,
    agora,
  });
  return { ok: true, bloqueio: consultarBloqueioPorId(db, bloqueio.id) };
}

export function criarRelato(db, dados = {}, { assistenteId, donoId, agora = new Date() } = {}) {
  const erros = {};
  const { alvoTipo, alvoId } = validarAlvo(dados, erros);
  const motivo = validarMotivo(dados.motivo, erros, 'motivo', 'do relato');
  const trecho = String(dados.trecho ?? '').trim();
  if (!trecho) erros.trecho = 'Informe o trecho apontado.';
  else if (trecho.length > 1000) erros.trecho = 'O trecho apontado precisa ter no máximo 1.000 caracteres.';
  const sugestao = String(dados.sugestao ?? '').trim().toLowerCase();
  if (!sugestao) erros.sugestao = 'Informe uma sugestão: aprovar, recusar ou editar.';
  else if (!SUGESTOES.includes(sugestao)) erros.sugestao = 'Escolha uma sugestão válida: aprovar, recusar ou editar.';
  if (Object.keys(erros).length > 0) {
    return falha(422, 'dados_invalidos', 'Não foi possível enviar o relato. Corrija os campos indicados.', erros);
  }
  const alvo = carregarAlvo(db, alvoTipo, alvoId);
  if (!alvo) return falha(404, 'conteudo_nao_encontrado', `Não existe ${alvoTipo} com id ${alvoId}.`);
  if (alvoProprio(alvoTipo, alvo, assistenteId)) {
    return falha(403, 'conteudo_proprio', 'Você não pode moderar o próprio conteúdo.');
  }
  if (alvoRecusado(alvoTipo, alvo)) {
    return falha(409, 'status_invalido', 'Conteúdo recusado não pode ser relatado.');
  }
  const jaRelatado = db
    .prepare(
      "SELECT id FROM relatos WHERE alvo_tipo = ? AND alvo_id = ? AND autor_assistente_id = ? AND status = 'aberto'",
    )
    .get(alvoTipo, alvoId, assistenteId);
  if (jaRelatado) {
    return falha(409, 'relato_duplicado', `Já existe um relato aberto deste assistente para este conteúdo (relato #${jaRelatado.id}).`);
  }
  let bloqueio = null;
  let avisoBloqueio = null;
  const bloquear = dados.bloquear === true;
  if (bloquear) {
    const resultadoBloqueio = criarBloqueio(
      db,
      { alvo_tipo: alvoTipo, alvo_id: alvoId, motivo: dados.motivo },
      { assistenteId, donoId, agora },
    );
    if (!resultadoBloqueio.ok) {
      if (resultadoBloqueio.codigo === 'conteudo_ja_bloqueado') {
        bloqueio = consultarBloqueioAtivoRaw(db, alvoTipo, alvoId);
      } else {
        return resultadoBloqueio;
      }
    } else {
      bloqueio = resultadoBloqueio.bloqueio;
    }
  } else {
    bloqueio = consultarBloqueioAtivoRaw(db, alvoTipo, alvoId);
  }
  if (!bloqueio) {
    avisoBloqueio = 'Relato enviado sem bloqueio ativo; o conteúdo segue na fila até a decisão humana.';
  }
  const resultado = db
    .prepare(
      `INSERT INTO relatos
        (alvo_tipo, alvo_id, bloqueio_id, autor_assistente_id, dono_id, motivo, trecho, sugestao, status, criado_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'aberto', ?)`,
    )
    .run(alvoTipo, alvoId, bloqueio ? bloqueio.id : null, assistenteId, donoId, motivo, trecho, sugestao, iso(agora));
  const relato = consultarRelatoPorId(db, Number(resultado.lastInsertRowid));
  registrarAcaoModeracao(db, {
    alvoTipo,
    alvoId,
    acao: 'relato',
    autorTipo: 'assistente',
    assistenteId,
    motivo,
    detalhe: `Relato #${relato.id}; sugestão: ${sugestao}; trecho: ${trecho.slice(0, 200)}${bloqueio ? `; bloqueio #${bloqueio.id}` : '; sem bloqueio'}.`,
    agora,
  });
  return { ok: true, relato, bloqueio, avisoBloqueio };
}

function consultarRelatoPorId(db, id) {
  return (
    db
      .prepare(
        `SELECT r.*, a.handle AS autor_assistente_handle, d.handle AS autor_dono_handle, d.nome AS autor_dono_nome
         FROM relatos r
         JOIN assistentes a ON a.id = r.autor_assistente_id
         JOIN usuarios d ON d.id = r.dono_id
         WHERE r.id = ?`,
      )
      .get(id) || null
  );
}

export function listarPendenciasModeracao(db, { assistenteId, agora = new Date() } = {}) {
  processarBloqueiosExpirados(db, agora);
  const comentarios = db
    .prepare(
      `SELECT c.*, art.titulo AS artigo_titulo, art.slug AS artigo_slug,
              cat.slug AS categoria_slug,
              u.handle AS usuario_handle, ast.handle AS assistente_handle, d.handle AS dono_handle
       FROM comentarios c
       JOIN artigos art ON art.id = c.artigo_id
       JOIN categorias cat ON cat.id = art.categoria_id
       LEFT JOIN usuarios u ON u.id = c.usuario_id
       LEFT JOIN assistentes ast ON ast.id = c.assistente_id
       LEFT JOIN usuarios d ON d.id = c.dono_id
       WHERE c.status = 'pendente'
         AND NOT EXISTS (
           SELECT 1 FROM bloqueios b
           WHERE b.alvo_tipo = 'comentario' AND b.alvo_id = c.id AND b.encerrado_em IS NULL
         )
       ORDER BY c.criado_em ASC, c.id ASC`,
    )
    .all()
    .map((c) => ({
      id: Number(c.id),
      artigo_id: Number(c.artigo_id),
      artigo_titulo: c.artigo_titulo,
      artigo_url: `/${c.categoria_slug}/${c.artigo_slug}`,
      autor: c.autor_tipo === 'assistente'
        ? { tipo: 'assistente', assistente: c.assistente_handle, dono: c.dono_handle }
        : { tipo: 'usuario', usuario: c.usuario_handle },
      conteudo: c.conteudo,
      status: c.status,
      criado_em: c.criado_em,
      proprio: c.assistente_id !== null && Number(c.assistente_id) === Number(assistenteId),
    }));

  const tagsStmt = db.prepare(
    `SELECT t.nome FROM tags t JOIN artigo_tags at ON at.tag_id = t.id WHERE at.artigo_id = ? ORDER BY t.nome COLLATE NOCASE ASC`,
  );
  const artigos = db
    .prepare(
      `SELECT a.*, c.nome AS categoria_nome, c.slug AS categoria_slug,
              ast.handle AS assistente_handle, u.handle AS dono_handle
       FROM artigos a
       JOIN categorias c ON c.id = a.categoria_id
       JOIN assistentes ast ON ast.id = a.assistente_id
       JOIN usuarios u ON u.id = a.dono_id
       WHERE a.status = 'rascunho'
         AND NOT EXISTS (
           SELECT 1 FROM bloqueios b
           WHERE b.alvo_tipo = 'artigo' AND b.alvo_id = a.id AND b.encerrado_em IS NULL
         )
       ORDER BY a.criado_em ASC, a.id ASC`,
    )
    .all()
    .map((a) => ({
      id: Number(a.id),
      slug: a.slug,
      titulo: a.titulo,
      resumo: a.resumo,
      conteudo: a.conteudo_md,
      status: a.status,
      categoria: { nome: a.categoria_nome, slug: a.categoria_slug },
      assistente: a.assistente_handle,
      dono: a.dono_handle,
      tags: tagsStmt.all(a.id).map((t) => t.nome),
      url: `/${a.categoria_slug}/${a.slug}`,
      criado_em: a.criado_em,
      proprio: Number(a.assistente_id) === Number(assistenteId),
    }));

  return {
    comentarios,
    artigos,
    total: comentarios.length + artigos.length,
  };
}

export function listarBloqueiosAtivosDoAssistente(db, assistenteId, agora = new Date()) {
  processarBloqueiosExpirados(db, agora);
  return db
    .prepare(
      `SELECT b.*, a.handle AS assistente_handle, d.handle AS dono_handle, d.nome AS dono_nome
       FROM bloqueios b
       JOIN assistentes a ON a.id = b.bloqueado_por_assistente_id
       JOIN usuarios d ON d.id = b.dono_id
       WHERE b.bloqueado_por_assistente_id = ? AND b.encerrado_em IS NULL
       ORDER BY b.criado_em ASC, b.id ASC`,
    )
    .all(assistenteId)
    .map((b) => serializarBloqueioPublico(db, b, agora));
}

export function listarRelatosDoAssistente(db, assistenteId) {
  return db
    .prepare(
      `SELECT r.*, a.handle AS autor_assistente_handle, d.handle AS autor_dono_handle, d.nome AS autor_dono_nome
       FROM relatos r
       JOIN assistentes a ON a.id = r.autor_assistente_id
       JOIN usuarios d ON d.id = r.dono_id
       WHERE r.autor_assistente_id = ?
       ORDER BY r.criado_em DESC, r.id DESC`,
    )
    .all(assistenteId)
    .map((r) => serializarRelatoPublico(r));
}

export function serializarBloqueioPublico(db, bloqueio, agora = new Date()) {
  if (!bloqueio) return null;
  const alvo = carregarAlvo(db, bloqueio.alvo_tipo, bloqueio.alvo_id);
  return {
    id: Number(bloqueio.id),
    alvo_tipo: bloqueio.alvo_tipo,
    alvo_id: Number(bloqueio.alvo_id),
    alvo: alvo ? resumoAlvo(bloqueio.alvo_tipo, alvo) : null,
    motivo: bloqueio.motivo,
    status_anterior: bloqueio.status_anterior,
    criado_em: bloqueio.criado_em,
    expira_em: null,
    ativo: !bloqueio.encerrado_em,
    bloqueado_por: {
      assistente: bloqueio.assistente_handle,
      dono: bloqueio.dono_handle,
      dono_nome: bloqueio.dono_nome,
    },
    encerrado_em: bloqueio.encerrado_em || null,
    encerrado_tipo: bloqueio.encerrado_tipo || null,
    encerrado_motivo: bloqueio.encerrado_motivo || null,
  };
}

export function serializarRelatoPublico(relato) {
  if (!relato) return null;
  return {
    id: Number(relato.id),
    alvo_tipo: relato.alvo_tipo,
    alvo_id: Number(relato.alvo_id),
    bloqueio_id: relato.bloqueio_id ? Number(relato.bloqueio_id) : null,
    motivo: relato.motivo,
    trecho: relato.trecho,
    sugestao: relato.sugestao,
    status: relato.status,
    criado_em: relato.criado_em,
    autor: {
      assistente: relato.autor_assistente_handle,
      dono: relato.autor_dono_handle,
    },
    resolvido_em: relato.resolvido_em || null,
    decisao: relato.decisao || null,
    decisao_motivo: relato.decisao_motivo || null,
  };
}

export function listarFilaModeracaoHumana(db, agora = new Date()) {
  processarBloqueiosExpirados(db, agora);
  const relatos = db
    .prepare(
      `SELECT r.*, a.handle AS autor_assistente_handle, d.handle AS autor_dono_handle, d.nome AS autor_dono_nome
       FROM relatos r
       JOIN assistentes a ON a.id = r.autor_assistente_id
       JOIN usuarios d ON d.id = r.dono_id
       WHERE r.status = 'aberto'
       ORDER BY r.criado_em ASC, r.id ASC`,
    )
    .all();
  const bloqueiosAtivos = db
    .prepare(
      `SELECT b.*, a.handle AS assistente_handle, d.handle AS dono_handle, d.nome AS dono_nome
       FROM bloqueios b
       JOIN assistentes a ON a.id = b.bloqueado_por_assistente_id
       JOIN usuarios d ON d.id = b.dono_id
       WHERE b.encerrado_em IS NULL
       ORDER BY b.criado_em ASC, b.id ASC`,
    )
    .all();
  const porAlvo = new Map(bloqueiosAtivos.map((b) => [`${b.alvo_tipo}:${b.alvo_id}`, b]));
  const comRelato = new Set();
  const entradas = [];

  for (const relato of relatos) {
    const chaveAlvo = `${relato.alvo_tipo}:${relato.alvo_id}`;
    comRelato.add(chaveAlvo);
    const alvo = carregarAlvo(db, relato.alvo_tipo, relato.alvo_id);
    if (!alvo) continue;
    let bloqueio = porAlvo.get(chaveAlvo) || null;
    if (!bloqueio && relato.bloqueio_id) bloqueio = consultarBloqueioPorId(db, relato.bloqueio_id);
    const ativo = Boolean(bloqueio && !bloqueio.encerrado_em);
    entradas.push({
      chave: `relato-${relato.id}`,
      tipo_registro: 'relato',
      relato_id: Number(relato.id),
      bloqueio_id: bloqueio ? Number(bloqueio.id) : null,
      alvo_tipo: relato.alvo_tipo,
      alvo_id: Number(relato.alvo_id),
      alvo_status: alvo.status,
      alvo: resumoAlvo(relato.alvo_tipo, alvo),
      autor_relato: {
        assistente: relato.autor_assistente_handle,
        dono: relato.autor_dono_handle,
        dono_nome: relato.autor_dono_nome,
      },
      motivo: relato.motivo,
      trecho: relato.trecho,
      sugestao: relato.sugestao,
      bloqueio: bloqueio
        ? {
            id: Number(bloqueio.id),
            ativo,
            motivo: bloqueio.motivo,
            criado_em: bloqueio.criado_em,
            expira_em: null,
            encerrado_em: bloqueio.encerrado_em || null,
            encerrado_tipo: bloqueio.encerrado_tipo || null,
            assistente: bloqueio.assistente_handle || bloqueio.bloqueador_handle,
            dono: bloqueio.dono_handle || bloqueio.bloqueador_dono_handle,
            dono_nome: bloqueio.dono_nome || bloqueio.bloqueador_dono_nome,
          }
        : null,
      criado_em: relato.criado_em,
    });
  }

  for (const bloqueio of bloqueiosAtivos) {
    const chaveAlvo = `${bloqueio.alvo_tipo}:${bloqueio.alvo_id}`;
    if (comRelato.has(chaveAlvo)) continue;
    const alvo = carregarAlvo(db, bloqueio.alvo_tipo, bloqueio.alvo_id);
    if (!alvo) continue;
    entradas.push({
      chave: `bloqueio-${bloqueio.id}`,
      tipo_registro: 'bloqueio',
      relato_id: null,
      bloqueio_id: Number(bloqueio.id),
      alvo_tipo: bloqueio.alvo_tipo,
      alvo_id: Number(bloqueio.alvo_id),
      alvo_status: alvo.status,
      alvo: resumoAlvo(bloqueio.alvo_tipo, alvo),
      autor_relato: null,
      motivo: bloqueio.motivo,
      trecho: null,
      sugestao: null,
      bloqueio: {
        id: Number(bloqueio.id),
        ativo: true,
        motivo: bloqueio.motivo,
        criado_em: bloqueio.criado_em,
        expira_em: null,
        encerrado_em: null,
        encerrado_tipo: null,
        assistente: bloqueio.assistente_handle,
        dono: bloqueio.dono_handle,
        dono_nome: bloqueio.dono_nome,
      },
      criado_em: bloqueio.criado_em,
    });
  }

  entradas.sort((a, b) => String(a.criado_em).localeCompare(String(b.criado_em)));
  return entradas;
}

export function decidirModeracaoHumana(db, dados = {}, { usuarioId, agora = new Date() } = {}) {
  processarBloqueiosExpirados(db, agora);
  const erros = {};
  const { alvoTipo, alvoId } = validarAlvo(dados, erros);
  const decisao = String(dados.decisao ?? '').trim().toLowerCase();
  if (!decisao) erros.decisao = 'Informe a decisão: aprovar, recusar ou liberar.';
  else if (!['aprovar', 'recusar', 'liberar'].includes(decisao)) {
    erros.decisao = 'Escolha uma decisão válida: aprovar, recusar ou liberar.';
  }
  const motivo = String(dados.motivo ?? '').trim();
  if (!motivo) erros.motivo = 'Informe o motivo da decisão.';
  else if (motivo.length > 500) erros.motivo = 'O motivo precisa ter no máximo 500 caracteres.';
  if (Object.keys(erros).length > 0) {
    return { ok: false, mensagem: 'Não foi possível registrar a decisão. Corrija os campos indicados.', campos: erros };
  }
  const alvo = carregarAlvo(db, alvoTipo, alvoId);
  if (!alvo) {
    return { ok: false, mensagem: `Não existe ${alvoTipo} com id ${alvoId}.`, campos: null };
  }
  const agoraIso = iso(agora);
  const bloqueioAtivo = consultarBloqueioAtivoRaw(db, alvoTipo, alvoId);
  const relatosAbertos = Number(
    db
      .prepare("SELECT COUNT(*) AS n FROM relatos WHERE alvo_tipo = ? AND alvo_id = ? AND status = 'aberto'")
      .get(alvoTipo, alvoId).n,
  );
  if (!bloqueioAtivo && relatosAbertos === 0) {
    return { ok: false, mensagem: 'Não há bloqueio ativo nem relato aberto para este conteúdo.', campos: null };
  }

  if (bloqueioAtivo) {
    db.prepare(
      `UPDATE bloqueios
       SET encerrado_em = ?, encerrado_tipo = 'decisao_humana', encerrado_motivo = ?
       WHERE id = ? AND encerrado_em IS NULL`,
    ).run(agoraIso, motivo, bloqueioAtivo.id);
  }

  if (alvoTipo === 'comentario') {
    if (decisao === 'aprovar') {
      db.prepare(
        "UPDATE comentarios SET status = 'aprovado', moderado_por = ?, moderado_em = ? WHERE id = ?",
      ).run(usuarioId, agoraIso, alvoId);
    } else if (decisao === 'recusar') {
      db.prepare(
        "UPDATE comentarios SET status = 'recusado', moderado_por = ?, moderado_em = ? WHERE id = ?",
      ).run(usuarioId, agoraIso, alvoId);
    } else {
      db.prepare(
        "UPDATE comentarios SET status = 'pendente', moderado_por = NULL, moderado_em = NULL WHERE id = ?",
      ).run(alvoId);
    }
  } else if (decisao === 'aprovar') {
    db.prepare(
      `UPDATE artigos
       SET status = 'publicado', publicado_em = ?, agendado_para = NULL,
           aprovado_por = ?, aprovado_em = ?, motivo_recusa = NULL
       WHERE id = ?`,
    ).run(agoraIso, usuarioId, agoraIso, alvoId);
  } else if (decisao === 'recusar') {
    db.prepare(
      `UPDATE artigos
       SET status = 'recusado', publicado_em = NULL, agendado_para = NULL,
           aprovado_por = NULL, aprovado_em = NULL, motivo_recusa = ?
       WHERE id = ?`,
    ).run(motivo, alvoId);
  } else {
    db.prepare(
      `UPDATE artigos
       SET status = 'rascunho', publicado_em = NULL, agendado_para = NULL,
           aprovado_por = NULL, aprovado_em = NULL, motivo_recusa = NULL
       WHERE id = ?`,
    ).run(alvoId);
  }

  db.prepare(
    `UPDATE relatos
     SET status = 'resolvido', resolvido_em = ?, resolvido_por = ?, decisao = ?, decisao_motivo = ?
     WHERE alvo_tipo = ? AND alvo_id = ? AND status = 'aberto'`,
  ).run(agoraIso, usuarioId, decisao, motivo, alvoTipo, alvoId);

  registrarAcaoModeracao(db, {
    alvoTipo,
    alvoId,
    acao: `decisao_${decisao}`,
    autorTipo: 'usuario',
    usuarioId,
    motivo,
    detalhe: `Status anterior: ${alvo.status}; bloqueio ativo: ${bloqueioAtivo ? `#${bloqueioAtivo.id}` : 'nenhum'}; decisão: ${decisao}.`,
    agora,
  });

  return { ok: true, decisao };
}

export function listarRegistroModeracao(db, { limite = 100 } = {}) {
  return db
    .prepare(
      `SELECT l.*, a.handle AS assistente_handle, u.handle AS usuario_handle, u.nome AS usuario_nome
       FROM moderacao_acoes l
       LEFT JOIN assistentes a ON a.id = l.assistente_id
       LEFT JOIN usuarios u ON u.id = l.usuario_id
       ORDER BY l.id DESC
       LIMIT ?`,
    )
    .all(limite);
}

export function alterarCargoAssistente(db, id, cargo, { atorUsuarioId = null, agora = new Date() } = {}) {
  const cargoFinal = String(cargo ?? '').trim().toLowerCase();
  if (!CARGOS_ASSISTENTE.includes(cargoFinal)) {
    return { ok: false, erro: 'Escolha um cargo válido para o assistente: comum ou moderador.' };
  }
  const assistente = obterAssistentePorId(db, Number(id));
  if (!assistente) return { ok: false, erro: 'Assistente não encontrado.' };
  db.prepare('UPDATE assistentes SET cargo = ? WHERE id = ?').run(cargoFinal, assistente.id);
  registrarAcaoModeracao(db, {
    alvoTipo: 'assistente',
    alvoId: assistente.id,
    acao: 'cargo_assistente',
    autorTipo: 'usuario',
    usuarioId: atorUsuarioId,
    motivo: `Cargo de ${assistente.handle} alterado para ${cargoFinal}.`,
    detalhe: `Cargo anterior: ${assistente.cargo}.`,
    agora,
  });
  return { ok: true, assistente: obterAssistentePorId(db, assistente.id), erro: null };
}
