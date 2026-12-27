import { normalizarTexto } from '../lib/texto.js';

function iso(agora) {
  return (agora instanceof Date ? agora : new Date(agora)).toISOString();
}

function normalizarId(valor) {
  const n = Number(valor);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export function listarVariacoesFaq(db, perguntaId) {
  const id = normalizarId(perguntaId);
  if (!id) return [];
  return db
    .prepare(
      `SELECT id, pergunta_id, alias, criado_em
       FROM faq_pergunta_aliases
       WHERE pergunta_id = ?
       ORDER BY id ASC`,
    )
    .all(id)
    .map((v) => ({ ...v, id: Number(v.id), pergunta_id: Number(v.pergunta_id) }));
}

export function listarVariacoesFaqPorPergunta(db) {
  const mapa = new Map();
  const linhas = db
    .prepare(
      `SELECT id, pergunta_id, alias, criado_em
       FROM faq_pergunta_aliases
       ORDER BY pergunta_id ASC, id ASC`,
    )
    .all();
  for (const linha of linhas) {
    const chave = Number(linha.pergunta_id);
    if (!mapa.has(chave)) mapa.set(chave, []);
    mapa.get(chave).push({
      id: Number(linha.id),
      pergunta_id: chave,
      alias: linha.alias,
      criado_em: linha.criado_em,
    });
  }
  return mapa;
}

export function listarPerguntasFaqParaVariacao(db) {
  return db
    .prepare(
      `SELECT p.id, p.pergunta, p.publicado, p.grupo_id, g.nome AS grupo_nome
       FROM faq_perguntas p
       JOIN faq_grupos g ON g.id = p.grupo_id
       ORDER BY g.ordem ASC, g.id ASC, p.ordem ASC, p.id ASC`,
    )
    .all()
    .map((p) => ({ ...p, id: Number(p.id), grupo_id: Number(p.grupo_id), publicado: Boolean(p.publicado) }));
}

export function adicionarVariacaoFaq(db, perguntaId, alias, { agora = new Date() } = {}) {
  const pergunta = db.prepare('SELECT * FROM faq_perguntas WHERE id = ?').get(Number(perguntaId));
  if (!pergunta) {
    return { ok: false, erro: `Pergunta do FAQ #${perguntaId} não encontrada; nada foi alterado.`, variacao: null };
  }
  const texto = String(alias ?? '').trim().replace(/\s+/g, ' ');
  if (!texto) {
    return { ok: false, erro: 'Informe a nova redação da variação; nada foi alterado.', variacao: null };
  }
  if (texto.length > 500) {
    return { ok: false, erro: 'A variação precisa ter no máximo 500 caracteres; nada foi alterado.', variacao: null };
  }
  const atuais = listarVariacoesFaq(db, pergunta.id);
  const normalizado = normalizarTexto(texto);
  const repetida = atuais.find((v) => normalizarTexto(v.alias) === normalizado);
  if (repetida) {
    return {
      ok: false,
      erro: `A redação “${texto}” já é variação da pergunta #${pergunta.id} “${pergunta.pergunta}”; nada foi alterado.`,
      variacao: null,
    };
  }
  const criadoEm = iso(agora);
  const r = db
    .prepare('INSERT INTO faq_pergunta_aliases (pergunta_id, alias, criado_em) VALUES (?, ?, ?)')
    .run(Number(pergunta.id), texto, criadoEm);
  return {
    ok: true,
    erro: null,
    pergunta,
    variacao: {
      id: Number(r.lastInsertRowid),
      pergunta_id: Number(pergunta.id),
      alias: texto,
      criado_em: criadoEm,
    },
  };
}

export function excluirVariacaoFaq(db, perguntaId, variacaoId) {
  const pergunta = db.prepare('SELECT * FROM faq_perguntas WHERE id = ?').get(Number(perguntaId));
  if (!pergunta) {
    return { ok: false, erro: `Pergunta do FAQ #${perguntaId} não encontrada; nada foi removido.`, variacao: null };
  }
  const variacao = db
    .prepare('SELECT * FROM faq_pergunta_aliases WHERE id = ? AND pergunta_id = ?')
    .get(Number(variacaoId), Number(pergunta.id));
  if (!variacao) {
    return {
      ok: false,
      erro: `Variação #${variacaoId} não encontrada na pergunta #${pergunta.id} “${pergunta.pergunta}”; nada foi removido.`,
      variacao: null,
    };
  }
  db.prepare('DELETE FROM faq_pergunta_aliases WHERE id = ? AND pergunta_id = ?').run(Number(variacaoId), Number(pergunta.id));
  return { ok: true, erro: null, pergunta, variacao: { ...variacao, id: Number(variacao.id), pergunta_id: Number(variacao.pergunta_id) } };
}

export function vincularPerguntasSemRespostaComoVariacao(
  db,
  { ids = [], perguntaId = null, agora = new Date() } = {},
) {
  const validos = [...new Set((Array.isArray(ids) ? ids : [ids]).map(normalizarId).filter(Boolean))];
  if (validos.length === 0) {
    return { ok: false, erro: 'Nenhuma pergunta sem resposta foi indicada para virar variação; nada foi alterado.', variacoes: [] };
  }
  const alvoId = normalizarId(perguntaId);
  if (!alvoId) {
    return { ok: false, erro: 'Escolha a pergunta do FAQ que já responde essa redação; nada foi alterado.', variacoes: [] };
  }
  const pergunta = db.prepare('SELECT * FROM faq_perguntas WHERE id = ?').get(alvoId);
  if (!pergunta) {
    return { ok: false, erro: `Pergunta do FAQ #${alvoId} não encontrada; nada foi alterado.`, variacoes: [] };
  }
  const marcadores = validos.map(() => '?').join(', ');
  const linhas = db
    .prepare(`SELECT id, pergunta FROM chat_perguntas_sem_resposta WHERE revisado_em IS NULL AND id IN (${marcadores}) ORDER BY id ASC`)
    .all(...validos);
  if (linhas.length === 0) {
    return { ok: false, erro: 'As perguntas sem resposta selecionadas não existem mais na fila; nada foi alterado.', variacoes: [] };
  }
  const textos = [...new Set(linhas.map((l) => String(l.pergunta ?? '').trim().replace(/\s+/g, ' ')).filter(Boolean))];
  if (textos.length === 0) {
    return { ok: false, erro: 'A pergunta sem resposta selecionada está vazia; nada foi alterado.', variacoes: [] };
  }
  const atuais = listarVariacoesFaq(db, pergunta.id).map((v) => normalizarTexto(v.alias));
  const vistos = new Set(atuais);
  for (const texto of textos) {
    if (texto.length > 500) {
      return { ok: false, erro: `A redação “${texto.slice(0, 40)}...” passa de 500 caracteres; nada foi alterado.`, variacoes: [] };
    }
    const norm = normalizarTexto(texto);
    if (vistos.has(norm)) {
      return {
        ok: false,
        erro: `A redação “${texto}” já é variação da pergunta #${pergunta.id} “${pergunta.pergunta}”; nada foi alterado.`,
        variacoes: [],
      };
    }
    vistos.add(norm);
  }
  const criadoEm = iso(agora);
  try {
    db.exec('BEGIN');
    const inserir = db.prepare(
      'INSERT INTO faq_pergunta_aliases (pergunta_id, alias, criado_em) VALUES (?, ?, ?)',
    );
    const variacoes = [];
    for (const texto of textos) {
      const r = inserir.run(Number(pergunta.id), texto, criadoEm);
      variacoes.push({ id: Number(r.lastInsertRowid), pergunta_id: Number(pergunta.id), alias: texto, criado_em: criadoEm });
    }
    db.prepare(
      `UPDATE chat_perguntas_sem_resposta SET revisado_em = ? WHERE revisado_em IS NULL AND id IN (${marcadores})`,
    ).run(criadoEm, ...validos);
    db.exec('COMMIT');
    return { ok: true, erro: null, pergunta, variacoes, idsRevisados: linhas.map((l) => Number(l.id)) };
  } catch (erro) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // sem transação aberta
    }
    const motivo = String(erro?.message || 'erro desconhecido').replace(/\.$/, '');
    return {
      ok: false,
      erro: `Não foi possível vincular a variação à pergunta #${pergunta.id} “${pergunta.pergunta}”: ${motivo}. Nada foi alterado.`,
      variacoes: [],
    };
  }
}
