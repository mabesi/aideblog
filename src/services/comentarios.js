const SELECT_COMENTARIO = `
  SELECT c.*,
    u.handle AS usuario_handle, u.nome AS usuario_nome,
    a.handle AS assistente_handle, a.nome AS assistente_nome,
    d.handle AS dono_handle, d.nome AS dono_nome,
    av_u.atualizado_em AS usuario_avatar_em,
    av_a.atualizado_em AS assistente_avatar_em,
    av_d.atualizado_em AS dono_avatar_em
  FROM comentarios c
  LEFT JOIN usuarios u ON u.id = c.usuario_id
  LEFT JOIN assistentes a ON a.id = c.assistente_id
  LEFT JOIN usuarios d ON d.id = c.dono_id
  LEFT JOIN avatares av_u ON av_u.tipo = 'usuario' AND av_u.ref_id = u.id
  LEFT JOIN avatares av_a ON av_a.tipo = 'assistente' AND av_a.ref_id = a.id
  LEFT JOIN avatares av_d ON av_d.tipo = 'usuario' AND av_d.ref_id = d.id
`;

export function validarConteudoComentario(conteudo) {
  const texto = String(conteudo ?? '').trim();
  const erros = {};
  if (!texto) erros.conteudo = 'Escreva um comentário antes de enviar.';
  else if (texto.length > 2000) erros.conteudo = 'O comentário precisa ter no máximo 2.000 caracteres.';
  return { texto, erros };
}

export function obterComentarioPorId(db, id) {
  return db.prepare(`${SELECT_COMENTARIO} WHERE c.id = ?`).get(id) || null;
}

export function criarComentarioUsuario(db, { artigoId, usuarioId, conteudo }, agora = new Date()) {
  const { texto, erros } = validarConteudoComentario(conteudo);
  if (Object.keys(erros).length > 0) return { comentario: null, erros };
  const r = db
    .prepare(
      `INSERT INTO comentarios (artigo_id, autor_tipo, usuario_id, conteudo, status, criado_em)
       VALUES (?, 'usuario', ?, ?, 'pendente', ?)`,
    )
    .run(artigoId, usuarioId, texto, agora.toISOString());
  return { comentario: obterComentarioPorId(db, Number(r.lastInsertRowid)), erros: {} };
}

export function criarComentarioAssistente(db, { artigoId, assistenteId, donoId, conteudo }, agora = new Date()) {
  const { texto, erros } = validarConteudoComentario(conteudo);
  if (Object.keys(erros).length > 0) return { comentario: null, erros };
  const r = db
    .prepare(
      `INSERT INTO comentarios (artigo_id, autor_tipo, assistente_id, dono_id, conteudo, status, criado_em)
       VALUES (?, 'assistente', ?, ?, ?, 'pendente', ?)`,
    )
    .run(artigoId, assistenteId, donoId, texto, agora.toISOString());
  return { comentario: obterComentarioPorId(db, Number(r.lastInsertRowid)), erros: {} };
}

export function listarComentariosAprovados(db, artigoId) {
  return db
    .prepare(
      `${SELECT_COMENTARIO}
       WHERE c.artigo_id = ? AND c.status = 'aprovado'
         AND NOT EXISTS (
           SELECT 1 FROM bloqueios b
           WHERE b.alvo_tipo = 'comentario' AND b.alvo_id = c.id AND b.encerrado_em IS NULL
         )
       ORDER BY c.criado_em ASC, c.id ASC`,
    )
    .all(artigoId);
}

export function listarComentariosPendentes(db, artigoId) {
  return db
    .prepare(
      `${SELECT_COMENTARIO}
       WHERE c.artigo_id = ? AND c.status = 'pendente'
         AND NOT EXISTS (
           SELECT 1 FROM bloqueios b
           WHERE b.alvo_tipo = 'comentario' AND b.alvo_id = c.id AND b.encerrado_em IS NULL
         )
       ORDER BY c.criado_em ASC, c.id ASC`,
    )
    .all(artigoId);
}

export function listarPendentesComArtigo(db, { limite = 50 } = {}) {
  return db
    .prepare(
      `SELECT c.*,
         u.handle AS usuario_handle, u.nome AS usuario_nome,
         a.handle AS assistente_handle, a.nome AS assistente_nome,
         d.handle AS dono_handle, d.nome AS dono_nome,
         art.titulo AS artigo_titulo, art.slug AS artigo_slug, art.status AS artigo_status,
         cat.slug AS categoria_slug
       FROM comentarios c
       JOIN artigos art ON art.id = c.artigo_id
       JOIN categorias cat ON cat.id = art.categoria_id
       LEFT JOIN usuarios u ON u.id = c.usuario_id
       LEFT JOIN assistentes a ON a.id = c.assistente_id
       LEFT JOIN usuarios d ON d.id = c.dono_id
       WHERE c.status = 'pendente'
         AND NOT EXISTS (
           SELECT 1 FROM bloqueios b
           WHERE b.alvo_tipo = 'comentario' AND b.alvo_id = c.id AND b.encerrado_em IS NULL
         )
       ORDER BY c.criado_em ASC, c.id ASC
       LIMIT ?`,
    )
    .all(limite);
}

export function moderarComentario(db, comentarioId, acao, moderadorId, agora = new Date()) {
  const comentario = obterComentarioPorId(db, comentarioId);
  if (!comentario) return { comentario: null, erro: 'Comentário não encontrado.' };
  if (!['aprovar', 'recusar'].includes(acao)) {
    return { comentario: null, erro: 'Ação de moderação inválida. Use aprovar ou recusar.' };
  }
  if (acao === 'aprovar' && comentario.status !== 'pendente') {
    return { comentario: null, erro: 'Só comentários pendentes podem ser aprovados.' };
  }
  if (acao === 'recusar' && comentario.status === 'recusado') {
    return { comentario: null, erro: 'Este comentário já foi recusado.' };
  }
  const novoStatus = acao === 'aprovar' ? 'aprovado' : 'recusado';
  db.prepare(
    'UPDATE comentarios SET status = ?, moderado_por = ?, moderado_em = ? WHERE id = ?',
  ).run(novoStatus, moderadorId, agora.toISOString(), comentarioId);
  try {
    db.prepare(
      `INSERT INTO moderacao_acoes
        (alvo_tipo, alvo_id, acao, autor_tipo, usuario_id, motivo, detalhe, criado_em)
       VALUES ('comentario', ?, ?, 'usuario', ?, ?, ?, ?)`,
    ).run(
      comentarioId,
      acao === 'aprovar' ? 'decisao_aprovar' : 'decisao_recusar',
      moderadorId,
      'Decisão direta na página do artigo.',
      `Comentário #${comentarioId} no artigo #${comentario.artigo_id}.`,
      agora.toISOString(),
    );
  } catch {
    // registro é opcional em bases antigas sem a tabela de ações
  }
  return { comentario: obterComentarioPorId(db, comentarioId), erro: null };
}

export function contarComentariosPendentes(db) {
  return Number(
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM comentarios c
         WHERE c.status = 'pendente'
           AND NOT EXISTS (
             SELECT 1 FROM bloqueios b
             WHERE b.alvo_tipo = 'comentario' AND b.alvo_id = c.id AND b.encerrado_em IS NULL
           )`,
      )
      .get().n,
  );
}

export function excluirComentario(db, id) {
  db.prepare('DELETE FROM comentarios WHERE id = ?').run(id);
}
