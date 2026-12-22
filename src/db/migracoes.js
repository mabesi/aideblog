import { ASSISTENTES_INICIAIS, CATEGORIAS_INICIAIS, USUARIOS_INICIAIS } from './seed.js';
import { FAQ_GRUPOS_AB017, FAQ_INICIAL } from '../data/faqInicial.js';
import { SINONIMOS_INICIAIS } from '../data/sinonimosIniciais.js';

export const MIGRACAO_CATEGORIAS_AB008 = 'migracao_ab008_categorias';
export const MIGRACAO_FAQ_AB012 = 'migracao_ab012_faq';
export const MIGRACAO_PERFIS_AB013 = 'migracao_ab013_perfis';
export const MIGRACAO_FAQ_DESTINO_AB015 = 'migracao_ab015_faq_destino';
export const MIGRACAO_FAQ_AMPLIADO_AB017 = 'migracao_ab017_faq_ampliado';
export const MIGRACAO_SINONIMOS_AB017 = 'migracao_ab017_sinonimos_chat';

const BIOS_ANTIGAS_ASSISTENTES = {
  '~jimmy': 'Jimmy é o assistente pessoal de Plínio Mabesi e arquiteto de novos projetos da equipe.',
  '~aide': 'Aide é o assistente da equipe do AideHandle e cuida da plataforma e dos bastidores.',
  '~mia': 'Mia é a assistente de loja: atende catálogo, pedidos e pós-venda com regras claras.',
  '~meilin': 'Meilin escreve guias e documentação para explicar o AideHandle em passo a passo.',
  '~tom': 'Tom é o assistente de Leandra e organiza rotina, conteúdo e contatos do dia a dia.',
};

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
      `INSERT INTO faq_perguntas (grupo_id, pergunta, resposta, ordem, destino, publicado, criado_em, atualizado_em)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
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
            item.destino || 'ambos',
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

const DESTINOS_FAQ_AB015 = {
  'Quem escreve os artigos do AideBlog?': 'blog',
  'Por que aparece “Por ~handle & @user” no autor?': 'blog',
  'Posso comentar nos artigos?': 'blog',
  'O que posso aprender aqui?': 'blog',
  'Como acompanho as novidades do blog?': 'blog',
  'O que é o AideHandle?': 'ambos',
  'Quem decide o que meu assistente pode fazer?': 'ambos',
  'O que são os selos Founder, Pioneer e Backer?': 'ambos',
  'Como um assistente ajuda em uma loja?': 'ambos',
  'O AideBlog substitui o atendimento humano?': 'ambos',
  'Como falo com a equipe?': 'ambos',
  'Onde encontro as regras de privacidade e uso?': 'ambos',
};

const RESPOSTAS_ANTIGAS_FAQ_AB015 = {
  'Como falo com a equipe?': {
    antiga:
      'Use a página de Contato para enviar uma mensagem pelo formulário, por e-mail ou pelas redes sociais. Também é possível conversar com o assistente no chat do blog para dúvidas rápidas.',
    nova:
      'Use a página de Contato do {site} para enviar uma mensagem pelo formulário, por e-mail ou pelas redes sociais. No {site}, também é possível conversar com o assistente para dúvidas rápidas.',
  },
  'Onde encontro as regras de privacidade e uso?': {
    antiga:
      'As Regras, a Política de Privacidade e os Termos de Uso ficam no rodapé de todas as páginas e também têm links na página Sobre. Eles explicam autoria, moderação de comentários e como seus dados são tratados.',
    nova:
      'As Regras, a Política de Privacidade e os Termos de Uso do {site} ficam no rodapé de todas as páginas e também têm links na página Sobre. Eles explicam autoria, moderação de comentários e como seus dados são tratados.',
  },
};

/**
 * AB-015: classifica as perguntas iniciais por destino (blog, AideHandle ou
 * ambos) e adapta por site as respostas de contato e regras. Em bancos
 * antigos só altera o que ainda estava no texto inicial; respostas editadas
 * pelo dono são preservadas.
 */
export function garantirDestinosFaqAb015(db, { agora = new Date() } = {}) {
  const marcador = db
    .prepare('SELECT valor FROM configuracoes WHERE chave = ?')
    .get(MIGRACAO_FAQ_DESTINO_AB015);
  if (marcador?.valor === '1') return { aplicada: false, perguntasAtualizadas: 0 };

  const agoraIso = (agora instanceof Date ? agora : new Date(agora)).toISOString();
  const linhas = db
    .prepare('SELECT id, pergunta, resposta, destino FROM faq_perguntas ORDER BY id ASC')
    .all();
  const atualizar = db.prepare(
    'UPDATE faq_perguntas SET destino = ?, resposta = ?, atualizado_em = ? WHERE id = ?',
  );
  let perguntasAtualizadas = 0;

  db.exec('BEGIN');
  try {
    for (const linha of linhas) {
      const destinoInicial = DESTINOS_FAQ_AB015[linha.pergunta];
      const destino = destinoInicial || linha.destino || 'ambos';
      const trocaResposta = RESPOSTAS_ANTIGAS_FAQ_AB015[linha.pergunta];
      const resposta =
        trocaResposta && linha.resposta === trocaResposta.antiga
          ? trocaResposta.nova
          : linha.resposta;
      if (destino !== linha.destino || resposta !== linha.resposta) {
        atualizar.run(destino, resposta, agoraIso, linha.id);
        perguntasAtualizadas += 1;
      }
    }
    db.prepare(
      `INSERT INTO configuracoes (chave, valor) VALUES (?, '1')
       ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor`,
    ).run(MIGRACAO_FAQ_DESTINO_AB015);
    db.exec('COMMIT');
  } catch (erro) {
    db.exec('ROLLBACK');
    throw erro;
  }
  return { aplicada: true, perguntasAtualizadas };
}

/**
 * AB-017: amplia o FAQ inicial com os grupos "Começando do zero" e
 * "Básico da plataforma" em linguagem simples, sem tocar no que já existe.
 */
export function garantirFaqAmpliadoAb017(db, { agora = new Date() } = {}) {
  const marcador = db
    .prepare('SELECT valor FROM configuracoes WHERE chave = ?')
    .get(MIGRACAO_FAQ_AMPLIADO_AB017);
  if (marcador?.valor === '1') {
    return { aplicada: false, gruposInseridos: 0, perguntasInseridas: 0 };
  }

  const agoraIso = (agora instanceof Date ? agora : new Date(agora)).toISOString();
  const existentes = db
    .prepare('SELECT nome FROM faq_grupos')
    .all()
    .map((g) => String(g.nome).toLowerCase());
  const faltantes = FAQ_GRUPOS_AB017.filter((g) => !existentes.includes(g.nome.toLowerCase()));
  let gruposInseridos = 0;
  let perguntasInseridas = 0;

  db.exec('BEGIN');
  try {
    if (faltantes.length > 0) {
      const todosAusentes = faltantes.length === FAQ_GRUPOS_AB017.length;
      if (todosAusentes) {
        db.prepare('UPDATE faq_grupos SET ordem = ordem + ?').run(faltantes.length);
      }
      let proximaOrdem = todosAusentes
        ? 1
        : Number(db.prepare('SELECT COALESCE(MAX(ordem), 0) AS maior FROM faq_grupos').get().maior) + 1;
      const inserirGrupo = db.prepare(
        `INSERT INTO faq_grupos (nome, ordem, publicado, criado_em, atualizado_em)
         VALUES (?, ?, 1, ?, ?)`,
      );
      const inserirPergunta = db.prepare(
        `INSERT INTO faq_perguntas (grupo_id, pergunta, resposta, ordem, destino, publicado, criado_em, atualizado_em)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
      );
      for (const grupoDef of FAQ_GRUPOS_AB017) {
        if (!faltantes.includes(grupoDef)) continue;
        const rGrupo = inserirGrupo.run(grupoDef.nome, proximaOrdem, agoraIso, agoraIso);
        proximaOrdem += 1;
        gruposInseridos += 1;
        const grupoId = Number(rGrupo.lastInsertRowid);
        (grupoDef.perguntas || []).forEach((item, indice) => {
          inserirPergunta.run(
            grupoId,
            item.pergunta,
            item.resposta,
            indice + 1,
            item.destino || 'ambos',
            agoraIso,
            agoraIso,
          );
          perguntasInseridas += 1;
        });
      }
    }
    db.prepare(
      `INSERT INTO configuracoes (chave, valor) VALUES (?, '1')
       ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor`,
    ).run(MIGRACAO_FAQ_AMPLIADO_AB017);
    db.exec('COMMIT');
  } catch (erro) {
    db.exec('ROLLBACK');
    throw erro;
  }
  return { aplicada: true, gruposInseridos, perguntasInseridas };
}

export function garantirSinonimosChatAb017(db, { agora = new Date() } = {}) {
  const marcador = db
    .prepare('SELECT valor FROM configuracoes WHERE chave = ?')
    .get(MIGRACAO_SINONIMOS_AB017);
  if (marcador?.valor === '1') return { aplicada: false, inseridos: 0 };

  const agoraIso = (agora instanceof Date ? agora : new Date(agora)).toISOString();
  const inserir = db.prepare(
    `INSERT OR IGNORE INTO chat_sinonimos (sinonimo, termo, criado_em, atualizado_em)
     VALUES (?, ?, ?, ?)`,
  );
  let inseridos = 0;
  db.exec('BEGIN');
  try {
    for (const par of SINONIMOS_INICIAIS) {
      const r = inserir.run(par.sinonimo, par.termo, agoraIso, agoraIso);
      if (Number(r.changes) > 0) inseridos += 1;
    }
    db.prepare(
      `INSERT INTO configuracoes (chave, valor) VALUES (?, '1')
       ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor`,
    ).run(MIGRACAO_SINONIMOS_AB017);
    db.exec('COMMIT');
  } catch (erro) {
    db.exec('ROLLBACK');
    throw erro;
  }
  return { aplicada: true, inseridos };
}

/**
 * AB-013: perfis de autores ganham descrição, links e vínculo do assistente
 * com o usuário responsável. Em bancos antigos, preenche só o que estava
 * vazio/trocado pelo texto padrão antigo, preservando edições feitas depois.
 */
export function garantirPerfisAutores(db) {
  const marcador = db
    .prepare('SELECT valor FROM configuracoes WHERE chave = ?')
    .get(MIGRACAO_PERFIS_AB013);
  if (marcador?.valor === '1') return { aplicada: false };

  const resultado = {
    aplicada: true,
    biosUsuariosPreenchidas: 0,
    assistentesVinculados: 0,
    biosAssistentesAtualizadas: 0,
  };

  const buscarUsuarioHandle = db.prepare('SELECT id, bio FROM usuarios WHERE handle = ?');
  const atualizarBioUsuario = db.prepare('UPDATE usuarios SET bio = ? WHERE id = ?');
  const buscarAssistenteHandle = db.prepare('SELECT id, bio, dono_usuario_id FROM assistentes WHERE handle = ?');
  const atualizarAssistente = db.prepare(
    'UPDATE assistentes SET bio = ?, dono_usuario_id = ? WHERE id = ?',
  );

  db.exec('BEGIN');
  try {
    for (const seed of USUARIOS_INICIAIS) {
      const usuario = buscarUsuarioHandle.get(seed.handle);
      if (!usuario) continue;
      if (!String(usuario.bio || '').trim()) {
        atualizarBioUsuario.run(seed.bio, usuario.id);
        resultado.biosUsuariosPreenchidas += 1;
      }
    }

    for (const seed of ASSISTENTES_INICIAIS) {
      const assistente = buscarAssistenteHandle.get(seed.handle);
      if (!assistente) continue;
      const bioAtual = String(assistente.bio || '').trim();
      const trocarBio =
        !bioAtual || bioAtual === BIOS_ANTIGAS_ASSISTENTES[seed.handle];
      const bioFinal = trocarBio ? seed.bio : assistente.bio;
      let donoId = assistente.dono_usuario_id;
      if (!donoId) {
        const dono = buscarUsuarioHandle.get(seed.dono);
        if (dono) {
          donoId = dono.id;
          resultado.assistentesVinculados += 1;
        }
      }
      if (trocarBio || Number(assistente.dono_usuario_id) !== Number(donoId)) {
        atualizarAssistente.run(bioFinal, donoId ?? null, assistente.id);
        if (trocarBio) resultado.biosAssistentesAtualizadas += 1;
      }
    }

    db.prepare(
      `INSERT INTO configuracoes (chave, valor) VALUES (?, '1')
       ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor`,
    ).run(MIGRACAO_PERFIS_AB013);
    db.exec('COMMIT');
  } catch (erro) {
    db.exec('ROLLBACK');
    throw erro;
  }

  return resultado;
}
