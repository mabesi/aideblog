import { CATEGORIAS_INICIAIS } from './seed.js';
import { FAQ_INICIAL } from '../data/faqInicial.js';

export const MIGRACAO_CATEGORIAS_AB008 = 'migracao_ab008_categorias';
export const MIGRACAO_FAQ_AB012 = 'migracao_ab012_faq';

/**
 * Migração de dados da AB-008: Segurança e Comunidade entram, Bastidores vira
 * tag e a categoria Bastidores é removida (os artigos vão para Comunidade).
 * Roda uma única vez por banco; depois disso a gestão livre de categorias no
 * painel pode recriar/renomear/excluir sem que o boot desfaça a escolha.
 */
export function aplicarMigracoesDeDados(db, { agora = new Date() } = {}) {
  const marcador = db
    .prepare('SELECT valor FROM configuracoes WHERE chave = ?')
    .get(MIGRACAO_CATEGORIAS_AB008);
  if (marcador?.valor === '1') return { aplicada: false };

  const agoraIso = agora.toISOString();
  const resultado = {
    aplicada: true,
    categoriasCriadas: [],
    artigosMovidos: 0,
    tagBastidoresAdicionada: 0,
    categoriaBastidoresRemovida: false,
  };

  db.exec('BEGIN');
  try {
    function garantirCategoria(nome) {
      const seed = CATEGORIAS_INICIAIS.find((c) => c.nome === nome);
      if (!seed) throw new Error(`Categoria inicial não encontrada: ${nome}`);
      const existente = db
        .prepare('SELECT * FROM categorias WHERE slug = ? OR nome = ? COLLATE NOCASE')
        .get(seed.slug, seed.nome);
      if (existente) return existente;
      const r = db
        .prepare(
          `INSERT INTO categorias (nome, slug, descricao, cor_inicio, cor_fim, icone, criado_em)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          seed.nome,
          seed.slug,
          seed.descricao,
          seed.cor_inicio,
          seed.cor_fim,
          seed.icone,
          agoraIso,
        );
      resultado.categoriasCriadas.push(seed.nome);
      return db.prepare('SELECT * FROM categorias WHERE id = ?').get(Number(r.lastInsertRowid));
    }

    garantirCategoria('Segurança');
    const comunidade = garantirCategoria('Comunidade');

    const bastidores = db
      .prepare('SELECT * FROM categorias WHERE slug = ? OR nome = ? COLLATE NOCASE')
      .get('bastidores', 'Bastidores');

    if (bastidores && Number(bastidores.id) !== Number(comunidade.id)) {
      const artigos = db
        .prepare('SELECT id FROM artigos WHERE categoria_id = ?')
        .all(bastidores.id);
      if (artigos.length > 0) {
        let tag = db
          .prepare('SELECT * FROM tags WHERE slug = ? OR nome = ? COLLATE NOCASE')
          .get('bastidores', 'bastidores');
        if (!tag) {
          const t = db
            .prepare('INSERT INTO tags (nome, slug, criado_em) VALUES (?, ?, ?)')
            .run('bastidores', 'bastidores', agoraIso);
          tag = db.prepare('SELECT * FROM tags WHERE id = ?').get(Number(t.lastInsertRowid));
        }
        const mover = db.prepare('UPDATE artigos SET categoria_id = ? WHERE id = ?');
        const vincularTag = db.prepare(
          'INSERT OR IGNORE INTO artigo_tags (artigo_id, tag_id) VALUES (?, ?)',
        );
        for (const artigo of artigos) {
          mover.run(comunidade.id, artigo.id);
          resultado.artigosMovidos += 1;
          const vinculo = vincularTag.run(artigo.id, tag.id);
          if (Number(vinculo.changes) > 0) resultado.tagBastidoresAdicionada += 1;
        }
      }
      db.prepare('DELETE FROM categorias WHERE id = ?').run(bastidores.id);
      resultado.categoriaBastidoresRemovida = true;
    }

    db.prepare(
      `INSERT INTO configuracoes (chave, valor) VALUES (?, '1')
       ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor`,
    ).run(MIGRACAO_CATEGORIAS_AB008);
    db.exec('COMMIT');
  } catch (erro) {
    db.exec('ROLLBACK');
    throw erro;
  }

  return resultado;
}

export function garantirFaqInicial(db, { agora = new Date() } = {}) {
  const marcador = db
    .prepare('SELECT valor FROM configuracoes WHERE chave = ?')
    .get(MIGRACAO_FAQ_AB012);
  if (marcador?.valor === '1') return { aplicada: false, grupos: 0, perguntas: 0 };

  const existentes = Number(db.prepare('SELECT COUNT(*) AS n FROM faq_grupos').get().n);
  let grupos = 0;
  let perguntas = 0;
  if (existentes === 0) {
    const agoraIso = agora.toISOString();
    const inserirGrupo = db.prepare(
      `INSERT INTO faq_grupos (nome, ordem, publicado, criado_em, atualizado_em)
       VALUES (?, ?, 1, ?, ?)`,
    );
    const inserirPergunta = db.prepare(
      `INSERT INTO faq_perguntas (grupo_id, pergunta, resposta, ordem, publicado, criado_em, atualizado_em)
       VALUES (?, ?, ?, ?, 1, ?, ?)`,
    );
    db.exec('BEGIN');
    try {
      FAQ_INICIAL.forEach((grupo, indiceGrupo) => {
        const rGrupo = inserirGrupo.run(grupo.nome, indiceGrupo + 1, agoraIso, agoraIso);
        const grupoId = Number(rGrupo.lastInsertRowid);
        grupos += 1;
        (grupo.perguntas || []).forEach((item, indicePergunta) => {
          inserirPergunta.run(
            grupoId,
            item.pergunta,
            item.resposta,
            indicePergunta + 1,
            agoraIso,
            agoraIso,
          );
          perguntas += 1;
        });
      });
      db.prepare(
        `INSERT INTO configuracoes (chave, valor) VALUES (?, '1')
         ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor`,
      ).run(MIGRACAO_FAQ_AB012);
      db.exec('COMMIT');
    } catch (erro) {
      db.exec('ROLLBACK');
      throw erro;
    }
  } else {
    db.prepare(
      `INSERT INTO configuracoes (chave, valor) VALUES (?, '1')
       ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor`,
    ).run(MIGRACAO_FAQ_AB012);
  }
  return { aplicada: existentes === 0, grupos, perguntas };
}
