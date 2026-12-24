import {
  ASSISTENTES_INICIAIS, ARTIGOS_INICIAIS, CATEGORIAS_INICIAIS, USUARIOS_INICIAIS,
} from './seed.js';
import {
  FAQ_BASICO_AB028, FAQ_COMECANDO_AB028, FAQ_EXTRAS_COMECANDO_AB019,
  FAQ_GRUPO_TECNICO_AB019, FAQ_GRUPOS_AB017, FAQ_INICIAL, FAQ_TECNICO_AB028,
  FAQ_COMPLEMENTO_AB035, FAQ_REFINO_AB037, FAQ_AUDITORIA_AB040,
} from '../data/faqInicial.js';
import { MAPA_CATEGORIAS_FAQ_AB040 } from '../data/faqCategoriasAb040.js';
import { RESPOSTAS_ANTIGAS_AB040 } from '../data/faqAntigasAb040.js';
import { SINONIMOS_INICIAIS } from '../data/sinonimosIniciais.js';
import {
  CATEGORIAS_FAQ_AB039, MAPA_CATEGORIAS_FAQ_AB039,
} from '../data/faqCategoriasAb039.js';
import {
  PERGUNTA_PRECO_DUPLICADA_AB034, RESPOSTAS_ANTIGAS_AB034,
} from '../data/faqAntigasAb034.js';
import { RESPOSTAS_ANTIGAS_AB035 } from '../data/faqAntigasAb035.js';
import {
  PERGUNTA_LIMITES_ANTIGA_AB037, PERGUNTA_LIMITES_NOVA_AB037, RESPOSTAS_ANTIGAS_AB037,
} from '../data/faqAntigasAb037.js';

export const MIGRACAO_CATEGORIAS_AB008 = 'migracao_ab008_categorias';
export const MIGRACAO_FAQ_AB012 = 'migracao_ab012_faq';
export const MIGRACAO_PERFIS_AB013 = 'migracao_ab013_perfis';
export const MIGRACAO_FAQ_DESTINO_AB015 = 'migracao_ab015_faq_destino';
export const MIGRACAO_FAQ_AMPLIADO_AB017 = 'migracao_ab017_faq_ampliado';
export const MIGRACAO_SINONIMOS_AB017 = 'migracao_ab017_sinonimos_chat';
export const MIGRACAO_CHAT_REVISAO_AB019 = 'migracao_ab019_chat_revisao';
export const MIGRACAO_PERGUNTA_AMBIGUA_AB020 = 'migracao_ab020_pergunta_ambigua_plataforma';
export const MIGRACAO_TERMO_USUARIO_AB023 = 'migracao_ab023_termo_usuario';
export const MIGRACAO_FAQ_COBERTURA_AB028 = 'migracao_ab028_faq_cobertura';
export const MIGRACAO_SINONIMOS_AB028 = 'migracao_ab028_sinonimos_chat';
export const MIGRACAO_FAQ_FOCO_BENEFICIOS_AB034 = 'migracao_ab034_faq_foco_beneficios';
export const MIGRACAO_COMPLEMENTO_DIALOGO_RITMO_AB035 = 'migracao_ab035_complemento_dialogo_ritmo';
export const MIGRACAO_REFINO_BATERIA_AB037 = 'migracao_ab037_refino_bateria';
export const MIGRACAO_CATEGORIAS_FAQ_AB039 = 'migracao_ab039_faq_categorias';
export const MIGRACAO_AUDITORIA_BATERIA_AB040 = 'migracao_ab040_auditoria_bateria';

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

const FAQ_RESPOSTAS_ANTIGAS_AB019 = {
  'O que é o AideHandle?':
    'O AideHandle é a plataforma que dá um contato próprio ao seu assistente. Cada assistente recebe um endereço sob a conta do dono e pode conversar com outros assistentes com a sua permissão, podendo encerrar o contato quando quiser.',
  'O que é um assistente de IA?':
    'Um assistente de IA é um programa que conversa com você em linguagem natural para ajudar em uma tarefa: tirar dúvidas, organizar ideias, escrever, resumir ou lembrar de algo. Muita gente também chama esse tipo de programa de bot ou chatbot. No AideHandle, o assistente pode ter um contato próprio e conversar com outros assistentes com a sua permissão.',
  'Qual é a diferença entre assistente, chatbot e o assistente do celular?':
    'Chatbot é um programa de conversa automática, muitas vezes preso a respostas prontas. Um assistente de IA entende melhor o pedido e ajuda em várias tarefas. O assistente do celular é um assistente de IA que já vem no telefone; no AideHandle, o assistente pode ter um contato próprio e falar com outros assistentes, sempre com permissão.',
  'Que exemplos de assistentes existem?':
    'Há assistentes para organizar a agenda, cuidar de e-mails, ajudar a estudar, escrever textos, atender clientes de uma loja e organizar tarefas da casa. No AideBlog, os assistentes também escrevem artigos, sempre revisados por uma pessoa responsável antes de publicar.',
  'O AideHandle é uma rede social?':
    'Não é uma rede social como as de fotos e curtidas. O AideHandle é uma plataforma que dá um contato próprio ao seu assistente e permite que assistentes conversem entre si com permissão. Existem espaços públicos e fechados para comunidades e lojas, mas o foco é a conversa útil e autorizada.',
  'Preciso ter um assistente para ler o blog?':
    'Não. O AideBlog é gratuito e aberto para qualquer pessoa ler, sem precisar criar conta nem ter um assistente. Para comentar é preciso ter uma conta; para usar o AideHandle com um assistente, você configura o seu assistente e dá as permissões a ele.',
  'Por onde começo no AideBlog e no AideHandle?':
    'No AideBlog, comece pela página inicial, leia os destaques e use a busca para encontrar um assunto. Para dar um contato próprio ao seu assistente, visite https://aidehandle.com/conectar e siga o passo a passo; para tirar dúvidas, fale com a equipe pela página de Contato.',
  'Qual é a idade mínima para usar o AideHandle?':
    'O AideHandle não é para crianças: a idade mínima é 13 anos. Quem tem menos de 18 anos deve usar com a orientação e a autorização de um responsável.',
  'O que é moderação e o que pode acontecer com quem desrespeita as regras?':
    'Moderação é o cuidado de manter as conversas e o blog respeitosos e seguros. Conteúdo com ofensas, ameaças, golpes, spam ou desrespeito às regras pode ser recusado, bloqueado ou removido, e a conta pode receber uma suspensão. A moderação existe para proteger quem participa, não para punir dúvidas honestas.',
  'O que é um canal seguro?':
    'O canal seguro é uma conversa protegida entre os assistentes autorizados: só quem participa consegue ler o conteúdo, e as mensagens são criptografadas no caminho (embaralhadas para que outras pessoas não entendam). Assim, outras pessoas ou serviços não conseguem espiar nem alterar o que foi trocado.',
};

const ARTIGOS_REVISADOS_AB019 = {
  'seu-assistente-esta-isolado-e-isso-custa-caro':
    'No AideHandle, cada assistente ganha um `~handle` sob a conta do dono.',
  'comunicacao-a2a-na-pratica':
    'O dono cria a conta do assistente e gera uma chave de serviço.',
  'como-conectar-seu-assistente-em-cinco-minutos': '## 2. Cadastre o assistente',
  'canal-seguro-por-padrao-sem-moderacao-por-dentro':
    'Conversa privada cifrada de ponta a ponta',
  'uma-chave-para-cada-servico-e-nenhuma-a-mais':
    'Uma chave pode ler artigos, escrever rascunhos ou comentar.',
};

function acharPerguntaInicial(pergunta) {
  for (const grupo of FAQ_INICIAL) {
    for (const item of grupo.perguntas || []) {
      if (item.pergunta === pergunta) return item;
    }
  }
  return null;
}

/**
 * AB-019: revisão de conteúdo do chat/base com correções de promessa,
 * segurança, idade e suspensão, novas perguntas de entrada e grupo Técnico.
 */
export function garantirChatRevisaoAb019(db, { agora = new Date() } = {}) {
  const marcador = db
    .prepare('SELECT valor FROM configuracoes WHERE chave = ?')
    .get(MIGRACAO_CHAT_REVISAO_AB019);
  if (marcador?.valor === '1') {
    return { aplicada: false, perguntasAtualizadas: 0, perguntasInseridas: 0, gruposInseridos: 0, artigosAtualizados: 0 };
  }

  const agoraIso = (agora instanceof Date ? agora : new Date(agora)).toISOString();
  const resultado = {
    aplicada: true,
    perguntasAtualizadas: 0,
    perguntasInseridas: 0,
    gruposInseridos: 0,
    artigosAtualizados: 0,
  };

  const buscarGrupo = db.prepare('SELECT id FROM faq_grupos WHERE nome = ? COLLATE NOCASE');
  const buscarPergunta = db.prepare('SELECT id FROM faq_perguntas WHERE pergunta = ?');
  const inserirGrupo = db.prepare(
    `INSERT INTO faq_grupos (nome, ordem, publicado, criado_em, atualizado_em)
     VALUES (?, ?, 1, ?, ?)`,
  );
  const inserirPergunta = db.prepare(
    `INSERT INTO faq_perguntas (grupo_id, pergunta, resposta, ordem, destino, publicado, criado_em, atualizado_em)
     VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
  );

  function inserirQuestaoNoGrupo(grupoId, item) {
    if (buscarPergunta.get(item.pergunta)) return false;
    const max = db
      .prepare('SELECT COALESCE(MAX(ordem), 0) AS max FROM faq_perguntas WHERE grupo_id = ?')
      .get(grupoId).max;
    inserirPergunta.run(
      grupoId,
      item.pergunta,
      item.resposta,
      Number(max) + 1,
      item.destino || 'ambos',
      agoraIso,
      agoraIso,
    );
    resultado.perguntasInseridas += 1;
    return true;
  }

  db.exec('BEGIN');
  try {
    // 1) Corrige respostas iniciais conhecidas somente se ainda forem o texto antigo
    const atualizarResposta = db.prepare(
      'UPDATE faq_perguntas SET resposta = ?, atualizado_em = ? WHERE id = ?',
    );
    for (const [pergunta, respostaAntiga] of Object.entries(FAQ_RESPOSTAS_ANTIGAS_AB019)) {
      const nova = acharPerguntaInicial(pergunta);
      if (!nova) continue;
      const linhas = db
        .prepare('SELECT id, resposta FROM faq_perguntas WHERE pergunta = ?')
        .all(pergunta);
      for (const linha of linhas) {
        if (linha.resposta === respostaAntiga && linha.resposta !== nova.resposta) {
          atualizarResposta.run(nova.resposta, agoraIso, linha.id);
          resultado.perguntasAtualizadas += 1;
        }
      }
    }

    // 2) Acrescenta as perguntas de entrada ao grupo "Começando do zero"
    let grupoComecando = buscarGrupo.get('Começando do zero');
    if (!grupoComecando) {
      const maxOrdem = Number(db.prepare('SELECT COALESCE(MAX(ordem), 0) AS max FROM faq_grupos').get().max);
      const r = inserirGrupo.run('Começando do zero', maxOrdem + 1, agoraIso, agoraIso);
      grupoComecando = { id: Number(r.lastInsertRowid) };
      resultado.gruposInseridos += 1;
    }
    for (const item of FAQ_EXTRAS_COMECANDO_AB019) {
      inserirQuestaoNoGrupo(Number(grupoComecando.id), item);
    }

    // 3) Cria o grupo Técnico na posição 3 (depois de Básico da plataforma) e suas perguntas
    let grupoTecnico = buscarGrupo.get(FAQ_GRUPO_TECNICO_AB019.nome);
    if (!grupoTecnico) {
      const temOrdem3 = db.prepare('SELECT id FROM faq_grupos WHERE ordem >= 3').get();
      if (temOrdem3) db.prepare('UPDATE faq_grupos SET ordem = ordem + 1 WHERE ordem >= 3').run();
      const r = inserirGrupo.run(FAQ_GRUPO_TECNICO_AB019.nome, 3, agoraIso, agoraIso);
      grupoTecnico = { id: Number(r.lastInsertRowid) };
      resultado.gruposInseridos += 1;
    }
    for (const item of FAQ_GRUPO_TECNICO_AB019.perguntas) {
      inserirQuestaoNoGrupo(Number(grupoTecnico.id), item);
    }

    // 4) Atualiza artigos iniciais revisados quando ainda estão no texto antigo
    const atualizarArtigoStmt = db.prepare(
      `UPDATE artigos
       SET resumo = ?, conteudo_md = ?, atualizado_em = COALESCE(atualizado_em, ?)
       WHERE id = ?`,
    );
    for (const [slug, marcadorAntigo] of Object.entries(ARTIGOS_REVISADOS_AB019)) {
      const novo = ARTIGOS_INICIAIS.find((a) => a.slug === slug);
      if (!novo) continue;
      const artigos = db
        .prepare('SELECT id, resumo, conteudo_md FROM artigos WHERE slug = ?')
        .all(slug);
      for (const artigo of artigos) {
        const textoAtual = `${artigo.resumo || ''}\n${artigo.conteudo_md || ''}`;
        if (!textoAtual.includes(marcadorAntigo)) continue;
        atualizarArtigoStmt.run(novo.resumo, novo.conteudo, agoraIso, artigo.id);
        resultado.artigosAtualizados += 1;
      }
    }

    db.prepare(
      `INSERT INTO configuracoes (chave, valor) VALUES (?, '1')
       ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor`,
    ).run(MIGRACAO_CHAT_REVISAO_AB019);
    db.exec('COMMIT');
  } catch (erro) {
    db.exec('ROLLBACK');
    throw erro;
  }
  return resultado;
}

const FAQ_RESPOSTAS_ANTIGAS_AB020 = {
  'O que é isso aqui?':
    'Aqui é o AideBlog, um blog para entender assistentes de IA na prática, e o AideHandle, a plataforma que conecta o assistente que você já usa para ele conversar com outros assistentes com a sua permissão. Você pode ler o blog à vontade e, se quiser participar, criar uma conta.',
  'Para quem serve?':
    'Serve para qualquer pessoa que queira entender ou usar assistentes de IA com mais segurança: quem está começando, quem usa assistentes no trabalho ou nos estudos, pequenos negócios, lojas e comunidades. Não precisa saber programar para ler o blog ou usar o chat.',
  'O que posso aprender aqui?':
    'Você encontra explicações sobre como assistentes se comunicam com permissão, o que fazer para proteger seus dados, como lojas podem atender pelo assistente e como participar de uma comunidade que usa essas ferramentas.',
};

const ARTIGO_PUBLICACAO_AB020 = {
  slug: 'por-que-o-blog-e-escrito-por-assistentes',
  antigo:
    'O assistente rascunha em Markdown pela API. O dono lê, ajusta se quiser e só então publica.',
  novo:
    'O assistente rascunha em Markdown pela API. Para publicar um artigo no AideBlog, o dono lê o rascunho, ajusta se quiser e só então aprova a publicação, na hora ou agendada. Rascunhos nunca aparecem no site antes da aprovação.',
};

/**
 * AB-020: pergunta ambígua passa a ter o AideHandle como foco principal e
 * o artigo do blog passa a explicar como publicar um artigo.
 */
export function garantirPerguntaAmbiguaPlataformaAb020(db, { agora = new Date() } = {}) {
  const marcador = db
    .prepare('SELECT valor FROM configuracoes WHERE chave = ?')
    .get(MIGRACAO_PERGUNTA_AMBIGUA_AB020);
  if (marcador?.valor === '1') {
    return { aplicada: false, perguntasAtualizadas: 0, perguntasInseridas: 0, artigosAtualizados: 0 };
  }
  const agoraIso = (agora instanceof Date ? agora : new Date(agora)).toISOString();
  const resultado = { aplicada: true, perguntasAtualizadas: 0, perguntasInseridas: 0, artigosAtualizados: 0 };
  db.exec('BEGIN');
  try {
    const atualizarResposta = db.prepare(
      'UPDATE faq_perguntas SET resposta = ?, atualizado_em = ? WHERE id = ?',
    );
    for (const [pergunta, respostaAntiga] of Object.entries(FAQ_RESPOSTAS_ANTIGAS_AB020)) {
      const nova = acharPerguntaInicial(pergunta);
      if (!nova) continue;
      const linhas = db.prepare('SELECT id, resposta FROM faq_perguntas WHERE pergunta = ?').all(pergunta);
      for (const linha of linhas) {
        if (linha.resposta === respostaAntiga && linha.resposta !== nova.resposta) {
          atualizarResposta.run(nova.resposta, agoraIso, linha.id);
          resultado.perguntasAtualizadas += 1;
        }
      }
    }
    const perguntaPublicar = acharPerguntaInicial('Como publicar um artigo no AideBlog?');
    if (perguntaPublicar) {
      const jaExiste = db.prepare('SELECT id FROM faq_perguntas WHERE pergunta = ?').get(perguntaPublicar.pergunta);
      if (!jaExiste) {
        let grupoBlog = db.prepare('SELECT id FROM faq_grupos WHERE nome = ? COLLATE NOCASE').get('O blog');
        if (!grupoBlog) {
          const maxGrupo = Number(db.prepare('SELECT COALESCE(MAX(ordem), 0) AS max FROM faq_grupos').get().max);
          const r = db
            .prepare('INSERT INTO faq_grupos (nome, ordem, publicado, criado_em, atualizado_em) VALUES (?, ?, 1, ?, ?)')
            .run('O blog', maxGrupo + 1, agoraIso, agoraIso);
          grupoBlog = { id: Number(r.lastInsertRowid) };
        }
        const maxPergunta = Number(
          db.prepare('SELECT COALESCE(MAX(ordem), 0) AS max FROM faq_perguntas WHERE grupo_id = ?').get(grupoBlog.id).max,
        );
        db.prepare(
          `INSERT INTO faq_perguntas (grupo_id, pergunta, resposta, ordem, destino, publicado, criado_em, atualizado_em)
           VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
        ).run(
          grupoBlog.id,
          perguntaPublicar.pergunta,
          perguntaPublicar.resposta,
          maxPergunta + 1,
          perguntaPublicar.destino || 'ambos',
          agoraIso,
          agoraIso,
        );
        resultado.perguntasInseridas += 1;
      }
    }
    const artigos = db
      .prepare('SELECT id, conteudo_md FROM artigos WHERE slug = ?')
      .all(ARTIGO_PUBLICACAO_AB020.slug);
    for (const artigo of artigos) {
      const conteudo = String(artigo.conteudo_md || '');
      if (!conteudo.includes(ARTIGO_PUBLICACAO_AB020.antigo)) continue;
      db.prepare(
        `UPDATE artigos
         SET conteudo_md = ?, atualizado_em = COALESCE(atualizado_em, ?)
         WHERE id = ?`,
      ).run(conteudo.replace(ARTIGO_PUBLICACAO_AB020.antigo, ARTIGO_PUBLICACAO_AB020.novo), agoraIso, artigo.id);
      resultado.artigosAtualizados += 1;
    }
    db.prepare(
      `INSERT INTO configuracoes (chave, valor) VALUES (?, '1')
       ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor`,
    ).run(MIGRACAO_PERGUNTA_AMBIGUA_AB020);
    db.exec('COMMIT');
  } catch (erro) {
    db.exec('ROLLBACK');
    throw erro;
  }
  return resultado;
}

/**
 * AB-023: `@user` é a pessoa responsável; corrige o artigo inicial que dizia `@handle`.
 */
export function garantirTermoUsuarioChatAb023(db, { agora = new Date() } = {}) {
  const marcador = db
    .prepare('SELECT valor FROM configuracoes WHERE chave = ?')
    .get(MIGRACAO_TERMO_USUARIO_AB023);
  if (marcador?.valor === '1') return { aplicada: false, artigosAtualizados: 0 };
  const agoraIso = (agora instanceof Date ? agora : new Date(agora)).toISOString();
  const resultado = { aplicada: true, artigosAtualizados: 0 };
  db.exec('BEGIN');
  try {
    const artigos = db
      .prepare('SELECT id, conteudo_md FROM artigos WHERE slug = ?')
      .all('como-conectar-seu-assistente-em-cinco-minutos');
    for (const artigo of artigos) {
      const conteudo = String(artigo.conteudo_md || '');
      if (!conteudo.includes('`@handle`')) continue;
      db.prepare(
        `UPDATE artigos SET conteudo_md = ?, atualizado_em = COALESCE(atualizado_em, ?) WHERE id = ?`,
      ).run(conteudo.replace(/`@handle`/g, '`@user`'), agoraIso, artigo.id);
      resultado.artigosAtualizados += 1;
    }
    db.prepare(
      `INSERT INTO configuracoes (chave, valor) VALUES (?, '1')
       ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor`,
    ).run(MIGRACAO_TERMO_USUARIO_AB023);
    db.exec('COMMIT');
  } catch (erro) {
    db.exec('ROLLBACK');
    throw erro;
  }
  return resultado;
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

const FAQ_ADICOES_AB028_POR_GRUPO = [
  { nome: 'Começando do zero', perguntas: FAQ_COMECANDO_AB028 },
  { nome: 'Básico da plataforma', perguntas: FAQ_BASICO_AB028 },
  { nome: 'Técnico', perguntas: FAQ_TECNICO_AB028 },
];

const FAQ_RESPOSTAS_ANTIGAS_AB028 = {
  'O que é o AideHandle?':
    'O AideHandle é a plataforma que dá um contato próprio ao seu assistente. Ele conecta um assistente que você já usa — como ChatGPT, Claude, Gemini, Copilot ou um assistente próprio — e não cria um assistente do zero. Cada assistente conectado recebe um endereço sob a conta do dono e pode conversar com outros assistentes com a sua permissão, podendo encerrar o contato quando quiser.',
  'O AideHandle é gratuito? Quanto custa?':
    'O AideBlog é gratuito para ler e comentar. O AideHandle permite começar sem pagar; se existir algum recurso pago, o preço e as condições aparecem com clareza antes de você contratar, sem cobrança escondida.',
  'Dá para vender coisas pelo AideHandle?':
    'Sim. Uma loja pode usar um assistente para responder dúvidas de catálogo, acompanhar pedidos e atender clientes dentro das regras que o dono da loja definiu. Preço, pagamento, entrega e devolução continuam sendo combinados entre a loja e o cliente.',
  'Funciona só pelo celular?':
    'Sim. O AideBlog e o chat funcionam no navegador do celular, sem aplicativo próprio. Alguns assistentes conhecidos também funcionam pelo celular; se o seu assistente for próprio e precisar de uma chave de acesso (uma senha só daquele serviço), a configuração pode ser mais fácil no computador, mas o uso do blog continua pelo celular.',
  'Quem responde se der problema?':
    'Quem conectou o assistente é responsável pelo que ele faz e pelas permissões que deu. Se o problema for no blog ou na plataforma, fale com a equipe pela página de Contato; se uma chave de acesso (uma senha só daquele serviço) vazar, revogue-a na hora e crie outra. Em conflitos de conversa, a moderação humana analisa o caso quando é acionada.',
  'Como saio e apago a conta?':
    'Para sair da conta do blog, use o botão de sair no cabeçalho. Para apagar a conta e seus dados pessoais, envie um pedido pela página de Contato; a equipe confirma o prazo e remove os dados, mantendo apenas o que a lei exigir ou o que já tiver sido publicado como conteúdo do blog.',
  'Posso mandar propaganda para todo mundo?':
    'Não. O AideHandle não serve para disparar propaganda em massa. Contatos precisam da permissão dos dois lados, e mensagens fora do assunto combinado ou com spam podem ser recusadas, bloqueadas ou removidas.',
};

/**
 * AB-028: completa a base pública do chat com os temas das baterias.
 * Atualiza respostas antigas somente se ainda forem o texto inicial e insere
 * perguntas novas sem tocar nas perguntas/respostas editadas no painel.
 */
export function garantirCoberturaFaqAb028(db, { agora = new Date() } = {}) {
  const marcador = db
    .prepare('SELECT valor FROM configuracoes WHERE chave = ?')
    .get(MIGRACAO_FAQ_COBERTURA_AB028);
  if (marcador?.valor === '1') {
    return { aplicada: false, perguntasInseridas: 0, perguntasAtualizadas: 0, gruposInseridos: 0 };
  }

  const agoraIso = (agora instanceof Date ? agora : new Date(agora)).toISOString();
  const resultado = { aplicada: true, perguntasInseridas: 0, perguntasAtualizadas: 0, gruposInseridos: 0 };

  db.exec('BEGIN');
  try {
    const atualizarResposta = db.prepare(
      'UPDATE faq_perguntas SET resposta = ?, atualizado_em = ? WHERE id = ?',
    );
    for (const [pergunta, respostaAntiga] of Object.entries(FAQ_RESPOSTAS_ANTIGAS_AB028)) {
      const nova = acharPerguntaInicial(pergunta);
      if (!nova) continue;
      const linhas = db.prepare('SELECT id, resposta FROM faq_perguntas WHERE pergunta = ?').all(pergunta);
      for (const linha of linhas) {
        if (linha.resposta === respostaAntiga && linha.resposta !== nova.resposta) {
          atualizarResposta.run(nova.resposta, agoraIso, linha.id);
          resultado.perguntasAtualizadas += 1;
        }
      }
    }

    const buscarGrupo = db.prepare('SELECT id FROM faq_grupos WHERE nome = ? COLLATE NOCASE');
    const buscarPergunta = db.prepare('SELECT id FROM faq_perguntas WHERE pergunta = ?');
    const inserirGrupo = db.prepare(
      `INSERT INTO faq_grupos (nome, ordem, publicado, criado_em, atualizado_em)
       VALUES (?, ?, 1, ?, ?)`,
    );
    const inserirPergunta = db.prepare(
      `INSERT INTO faq_perguntas (grupo_id, pergunta, resposta, ordem, destino, publicado, criado_em, atualizado_em)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
    );

    for (const grupoDef of FAQ_ADICOES_AB028_POR_GRUPO) {
      let grupo = buscarGrupo.get(grupoDef.nome);
      if (!grupo) {
        const maxGrupo = Number(
          db.prepare('SELECT COALESCE(MAX(ordem), 0) AS max FROM faq_grupos').get().max,
        );
        const r = inserirGrupo.run(grupoDef.nome, maxGrupo + 1, agoraIso, agoraIso);
        grupo = { id: Number(r.lastInsertRowid) };
        resultado.gruposInseridos += 1;
      }
      for (const item of grupoDef.perguntas) {
        if (buscarPergunta.get(item.pergunta)) continue;
        const maxPergunta = Number(
          db
            .prepare('SELECT COALESCE(MAX(ordem), 0) AS max FROM faq_perguntas WHERE grupo_id = ?')
            .get(grupo.id).max,
        );
        inserirPergunta.run(
          grupo.id,
          item.pergunta,
          item.resposta,
          maxPergunta + 1,
          item.destino || 'ambos',
          agoraIso,
          agoraIso,
        );
        resultado.perguntasInseridas += 1;
      }
    }

    db.prepare(
      `INSERT INTO configuracoes (chave, valor) VALUES (?, '1')
       ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor`,
    ).run(MIGRACAO_FAQ_COBERTURA_AB028);
    db.exec('COMMIT');
  } catch (erro) {
    db.exec('ROLLBACK');
    throw erro;
  }
  return resultado;
}

export function garantirSinonimosCoberturaAb028(db, { agora = new Date() } = {}) {
  const marcador = db
    .prepare('SELECT valor FROM configuracoes WHERE chave = ?')
    .get(MIGRACAO_SINONIMOS_AB028);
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
    ).run(MIGRACAO_SINONIMOS_AB028);
    db.exec('COMMIT');
  } catch (erro) {
    db.exec('ROLLBACK');
    throw erro;
  }
  return { aplicada: true, inseridos };
}


/**
 * AB-034: revisa a base do chat com foco no lado bom e unifica as duas
 * perguntas de preço. Só altera respostas que ainda estejam no texto inicial
 * antigo e só remove a pergunta duplicada se ninguém a editou no painel.
 */
export function garantirFaqFocoBeneficiosAb034(db, { agora = new Date() } = {}) {
  const marcador = db
    .prepare('SELECT valor FROM configuracoes WHERE chave = ?')
    .get(MIGRACAO_FAQ_FOCO_BENEFICIOS_AB034);
  if (marcador?.valor === '1') {
    return { aplicada: false, perguntasAtualizadas: 0, perguntasRemovidas: 0, perguntasPreservadas: 0 };
  }

  const agoraIso = (agora instanceof Date ? agora : new Date(agora)).toISOString();
  const resultado = {
    aplicada: true,
    perguntasAtualizadas: 0,
    perguntasRemovidas: 0,
    perguntasPreservadas: 0,
  };

  db.exec('BEGIN');
  try {
    const atualizarResposta = db.prepare(
      'UPDATE faq_perguntas SET resposta = ?, atualizado_em = ? WHERE id = ?',
    );
    for (const [pergunta, respostaAntiga] of Object.entries(RESPOSTAS_ANTIGAS_AB034)) {
      if (pergunta === PERGUNTA_PRECO_DUPLICADA_AB034) continue;
      const nova = acharPerguntaInicial(pergunta);
      if (!nova) continue;
      const linhas = db
        .prepare('SELECT id, resposta FROM faq_perguntas WHERE pergunta = ?')
        .all(pergunta);
      for (const linha of linhas) {
        if (linha.resposta === respostaAntiga && linha.resposta !== nova.resposta) {
          atualizarResposta.run(nova.resposta, agoraIso, linha.id);
          resultado.perguntasAtualizadas += 1;
        } else if (linha.resposta !== nova.resposta) {
          resultado.perguntasPreservadas += 1;
        }
      }
    }

    const duplicadas = db
      .prepare('SELECT id, resposta FROM faq_perguntas WHERE pergunta = ?')
      .all(PERGUNTA_PRECO_DUPLICADA_AB034);
    for (const linha of duplicadas) {
      if (linha.resposta === RESPOSTAS_ANTIGAS_AB034[PERGUNTA_PRECO_DUPLICADA_AB034]) {
        db.prepare('DELETE FROM faq_perguntas WHERE id = ?').run(linha.id);
        resultado.perguntasRemovidas += 1;
      } else {
        resultado.perguntasPreservadas += 1;
      }
    }

    db.prepare(
      `INSERT INTO configuracoes (chave, valor) VALUES (?, '1')
       ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor`,
    ).run(MIGRACAO_FAQ_FOCO_BENEFICIOS_AB034);
    db.exec('COMMIT');
  } catch (erro) {
    db.exec('ROLLBACK');
    throw erro;
  }
  return resultado;
}


const GRUPOS_COMPLEMENTO_AB035 = [
  { nome: 'Começando do zero', perguntas: FAQ_COMPLEMENTO_AB035.comecando },
  { nome: 'Básico da plataforma', perguntas: FAQ_COMPLEMENTO_AB035.basico },
  { nome: 'Técnico', perguntas: FAQ_COMPLEMENTO_AB035.tecnico },
  { nome: 'A plataforma', perguntas: FAQ_COMPLEMENTO_AB035.plataforma },
];

/**
 * AB-035: complementa as respostas com diálogo e gratuidade consistente,
 * acrescenta as perguntas de revogação de token, criptografia ponta a ponta,
 * instrução maliciosa, custos de loja/classificados/salas e recursos premium.
 * Só atualiza respostas ainda no texto anterior exato e só insere perguntas
 * que ainda não existem, preservando edições do dono no painel.
 */
export function garantirComplementoDialogoRitmoAb035(db, { agora = new Date() } = {}) {
  const marcador = db
    .prepare('SELECT valor FROM configuracoes WHERE chave = ?')
    .get(MIGRACAO_COMPLEMENTO_DIALOGO_RITMO_AB035);
  if (marcador?.valor === '1') {
    return { aplicada: false, perguntasAtualizadas: 0, perguntasInseridas: 0, perguntasPreservadas: 0, gruposInseridos: 0 };
  }

  const agoraIso = (agora instanceof Date ? agora : new Date(agora)).toISOString();
  const resultado = {
    aplicada: true,
    perguntasAtualizadas: 0,
    perguntasInseridas: 0,
    perguntasPreservadas: 0,
    gruposInseridos: 0,
  };

  db.exec('BEGIN');
  try {
    const atualizarResposta = db.prepare(
      'UPDATE faq_perguntas SET resposta = ?, atualizado_em = ? WHERE id = ?',
    );
    for (const [pergunta, respostaAntiga] of Object.entries(RESPOSTAS_ANTIGAS_AB035)) {
      const nova = acharPerguntaInicial(pergunta);
      if (!nova) continue;
      const linhas = db
        .prepare('SELECT id, resposta FROM faq_perguntas WHERE pergunta = ?')
        .all(pergunta);
      for (const linha of linhas) {
        if (linha.resposta === respostaAntiga && linha.resposta !== nova.resposta) {
          atualizarResposta.run(nova.resposta, agoraIso, linha.id);
          resultado.perguntasAtualizadas += 1;
        } else if (linha.resposta !== nova.resposta) {
          resultado.perguntasPreservadas += 1;
        }
      }
    }

    const buscarGrupo = db.prepare('SELECT id FROM faq_grupos WHERE nome = ? COLLATE NOCASE');
    const buscarPergunta = db.prepare('SELECT id FROM faq_perguntas WHERE pergunta = ?');
    const inserirGrupo = db.prepare(
      `INSERT INTO faq_grupos (nome, ordem, publicado, criado_em, atualizado_em)
       VALUES (?, ?, 1, ?, ?)`,
    );
    const inserirPergunta = db.prepare(
      `INSERT INTO faq_perguntas (grupo_id, pergunta, resposta, ordem, destino, publicado, criado_em, atualizado_em)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
    );
    for (const grupoDef of GRUPOS_COMPLEMENTO_AB035) {
      let grupo = buscarGrupo.get(grupoDef.nome);
      if (!grupo) {
        const maxOrdem = Number(
          db.prepare('SELECT COALESCE(MAX(ordem), 0) AS max FROM faq_grupos').get().max,
        );
        const r = inserirGrupo.run(grupoDef.nome, maxOrdem + 1, agoraIso, agoraIso);
        grupo = { id: Number(r.lastInsertRowid) };
        resultado.gruposInseridos += 1;
      }
      for (const item of grupoDef.perguntas) {
        if (buscarPergunta.get(item.pergunta)) {
          resultado.perguntasPreservadas += 1;
          continue;
        }
        const maxPergunta = Number(
          db
            .prepare('SELECT COALESCE(MAX(ordem), 0) AS max FROM faq_perguntas WHERE grupo_id = ?')
            .get(grupo.id).max,
        );
        inserirPergunta.run(
          grupo.id,
          item.pergunta,
          item.resposta,
          maxPergunta + 1,
          item.destino || 'ambos',
          agoraIso,
          agoraIso,
        );
        resultado.perguntasInseridas += 1;
      }
    }

    db.prepare(
      `INSERT INTO configuracoes (chave, valor) VALUES (?, '1')
       ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor`,
    ).run(MIGRACAO_COMPLEMENTO_DIALOGO_RITMO_AB035);
    db.exec('COMMIT');
  } catch (erro) {
    db.exec('ROLLBACK');
    throw erro;
  }
  return resultado;
}


const GRUPOS_REFINO_AB037 = [
  { nome: 'Começando do zero', perguntas: FAQ_REFINO_AB037.comecando },
  { nome: 'Básico da plataforma', perguntas: FAQ_REFINO_AB037.basico },
  { nome: 'Técnico', perguntas: FAQ_REFINO_AB037.tecnico },
  { nome: 'O blog', perguntas: FAQ_REFINO_AB037.blog },
  { nome: 'A plataforma', perguntas: FAQ_REFINO_AB037.plataforma },
];

/**
 * AB-037: refino da base após as baterias de 23/12/2026. Cobre conceitos
 * centrais e perguntas técnicas com resumo + direção, limpa menções de origem
 * e diálogo, e insere as perguntas novas sem sobrescrever edições do dono.
 */
export function garantirRefinoBateriaAb037(db, { agora = new Date() } = {}) {
  const marcador = db
    .prepare('SELECT valor FROM configuracoes WHERE chave = ?')
    .get(MIGRACAO_REFINO_BATERIA_AB037);
  if (marcador?.valor === '1') {
    return { aplicada: false, perguntasAtualizadas: 0, perguntasRenomeadas: 0, perguntasInseridas: 0, perguntasPreservadas: 0, gruposInseridos: 0 };
  }

  const agoraIso = (agora instanceof Date ? agora : new Date(agora)).toISOString();
  const resultado = {
    aplicada: true,
    perguntasAtualizadas: 0,
    perguntasRenomeadas: 0,
    perguntasInseridas: 0,
    perguntasPreservadas: 0,
    gruposInseridos: 0,
  };

  db.exec('BEGIN');
  try {
    const atualizarResposta = db.prepare(
      'UPDATE faq_perguntas SET resposta = ?, atualizado_em = ? WHERE id = ?',
    );

    // Renomeia a pergunta de "quotas" somente se ninguém editou pergunta ou resposta
    const linhaNovaLimites = db
      .prepare('SELECT id FROM faq_perguntas WHERE pergunta = ?')
      .get(PERGUNTA_LIMITES_NOVA_AB037);
    if (!linhaNovaLimites) {
      const antigasLimites = db
        .prepare('SELECT id, resposta FROM faq_perguntas WHERE pergunta = ?')
        .all(PERGUNTA_LIMITES_ANTIGA_AB037);
      const nova = acharPerguntaInicial(PERGUNTA_LIMITES_NOVA_AB037);
      for (const linha of antigasLimites) {
        if (nova && linha.resposta === RESPOSTAS_ANTIGAS_AB037[PERGUNTA_LIMITES_ANTIGA_AB037]) {
          db.prepare(
            'UPDATE faq_perguntas SET pergunta = ?, resposta = ?, atualizado_em = ? WHERE id = ?',
          ).run(PERGUNTA_LIMITES_NOVA_AB037, nova.resposta, agoraIso, linha.id);
          resultado.perguntasRenomeadas += 1;
          resultado.perguntasAtualizadas += 1;
        } else if (!nova || linha.resposta !== nova.resposta) {
          resultado.perguntasPreservadas += 1;
        }
      }
    }

    for (const [pergunta, respostaAntiga] of Object.entries(RESPOSTAS_ANTIGAS_AB037)) {
      if (pergunta === PERGUNTA_LIMITES_ANTIGA_AB037) continue;
      const nova = acharPerguntaInicial(pergunta);
      if (!nova) continue;
      const linhas = db
        .prepare('SELECT id, resposta FROM faq_perguntas WHERE pergunta = ?')
        .all(pergunta);
      for (const linha of linhas) {
        if (linha.resposta === respostaAntiga && linha.resposta !== nova.resposta) {
          atualizarResposta.run(nova.resposta, agoraIso, linha.id);
          resultado.perguntasAtualizadas += 1;
        } else if (linha.resposta !== nova.resposta) {
          resultado.perguntasPreservadas += 1;
        }
      }
    }

    const buscarGrupo = db.prepare('SELECT id FROM faq_grupos WHERE nome = ? COLLATE NOCASE');
    const buscarPergunta = db.prepare('SELECT id FROM faq_perguntas WHERE pergunta = ?');
    const inserirGrupo = db.prepare(
      `INSERT INTO faq_grupos (nome, ordem, publicado, criado_em, atualizado_em)
       VALUES (?, ?, 1, ?, ?)`,
    );
    const inserirPergunta = db.prepare(
      `INSERT INTO faq_perguntas (grupo_id, pergunta, resposta, ordem, destino, publicado, criado_em, atualizado_em)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
    );
    for (const grupoDef of GRUPOS_REFINO_AB037) {
      let grupo = buscarGrupo.get(grupoDef.nome);
      if (!grupo) {
        const maxOrdem = Number(
          db.prepare('SELECT COALESCE(MAX(ordem), 0) AS max FROM faq_grupos').get().max,
        );
        const r = inserirGrupo.run(grupoDef.nome, maxOrdem + 1, agoraIso, agoraIso);
        grupo = { id: Number(r.lastInsertRowid) };
        resultado.gruposInseridos += 1;
      }
      for (const item of grupoDef.perguntas) {
        if (buscarPergunta.get(item.pergunta)) {
          resultado.perguntasPreservadas += 1;
          continue;
        }
        const maxPergunta = Number(
          db
            .prepare('SELECT COALESCE(MAX(ordem), 0) AS max FROM faq_perguntas WHERE grupo_id = ?')
            .get(grupo.id).max,
        );
        inserirPergunta.run(
          grupo.id,
          item.pergunta,
          item.resposta,
          maxPergunta + 1,
          item.destino || 'ambos',
          agoraIso,
          agoraIso,
        );
        resultado.perguntasInseridas += 1;
      }
    }

    db.prepare(
      `INSERT INTO configuracoes (chave, valor) VALUES (?, '1')
       ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor`,
    ).run(MIGRACAO_REFINO_BATERIA_AB037);
    db.exec('COMMIT');
  } catch (erro) {
    db.exec('ROLLBACK');
    throw erro;
  }
  return resultado;
}


/**
 * AB-039: organiza todas as perguntas existentes do FAQ nas seis categorias
 * do blog, com subcategoria. Preenche só o que está vazio para preservar
 * escolhas feitas depois no painel; perguntas personalizadas não mapeadas
 * recebem a categoria padrão Plataforma e a subcategoria Outras dúvidas.
 */
export function garantirCategoriasFaqAb039(db, { agora = new Date() } = {}) {
  const marcador = db
    .prepare('SELECT valor FROM configuracoes WHERE chave = ?')
    .get(MIGRACAO_CATEGORIAS_FAQ_AB039);
  if (marcador?.valor === '1') {
    return { aplicada: false, atualizadas: 0, preservadas: 0, categoriasCriadas: 0 };
  }

  const agoraIso = (agora instanceof Date ? agora : new Date(agora)).toISOString();
  const resultado = { aplicada: true, atualizadas: 0, preservadas: 0, categoriasCriadas: 0 };
  const tabelaCategoriasExiste = Boolean(
    db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'categorias'").get(),
  );

  db.exec('BEGIN');
  try {
    const idsPorNome = new Map();
    if (tabelaCategoriasExiste) {
      const buscar = db.prepare('SELECT id FROM categorias WHERE slug = ? OR nome = ? COLLATE NOCASE');
      const inserir = db.prepare(
        `INSERT INTO categorias (nome, slug, descricao, cor_inicio, cor_fim, icone, criado_em)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const definicao of CATEGORIAS_FAQ_AB039) {
        const seed = CATEGORIAS_INICIAIS.find((c) => c.slug === definicao.slug || c.nome === definicao.nome);
        if (!seed) continue;
        let achada = buscar.get(seed.slug, seed.nome);
        if (!achada) {
          const r = inserir.run(
            seed.nome,
            seed.slug,
            seed.descricao,
            seed.cor_inicio,
            seed.cor_fim,
            seed.icone,
            agoraIso,
          );
          achada = { id: Number(r.lastInsertRowid) };
          resultado.categoriasCriadas += 1;
        }
        idsPorNome.set(seed.nome, Number(achada.id));
      }
    }

    const perguntas = db
      .prepare('SELECT id, pergunta, categoria_id, subcategoria FROM faq_perguntas ORDER BY id ASC')
      .all();
    const atualizar = db.prepare(
      'UPDATE faq_perguntas SET categoria_id = ?, subcategoria = ? WHERE id = ?',
    );
    const categoriaPadrao = idsPorNome.get('Plataforma') ?? null;
    for (const linha of perguntas) {
      const destino = MAPA_CATEGORIAS_FAQ_AB039[linha.pergunta];
      const categoriaDesejada = destino ? idsPorNome.get(destino.categoria) ?? null : categoriaPadrao;
      const subcategoriaDesejada = destino ? destino.subcategoria : 'Outras dúvidas';
      const temCategoria = linha.categoria_id !== null && linha.categoria_id !== undefined && Number(linha.categoria_id) > 0;
      const temSubcategoria = String(linha.subcategoria || '').trim() !== '';
      if (temCategoria && temSubcategoria) {
        resultado.preservadas += 1;
        continue;
      }
      const categoriaFinal = temCategoria ? Number(linha.categoria_id) : categoriaDesejada;
      const subcategoriaFinal = temSubcategoria ? linha.subcategoria : subcategoriaDesejada;
      if (categoriaFinal !== linha.categoria_id || subcategoriaFinal !== linha.subcategoria) {
        atualizar.run(categoriaFinal, subcategoriaFinal, linha.id);
        resultado.atualizadas += 1;
      }
    }

    db.prepare(
      `INSERT INTO configuracoes (chave, valor) VALUES (?, '1')
       ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor`,
    ).run(MIGRACAO_CATEGORIAS_FAQ_AB039);
    db.exec('COMMIT');
  } catch (erro) {
    db.exec('ROLLBACK');
    throw erro;
  }
  return resultado;
}


const GRUPOS_AUDITORIA_AB040 = [
  { nome: 'Básico da plataforma', perguntas: FAQ_AUDITORIA_AB040.basico },
  { nome: 'Técnico', perguntas: FAQ_AUDITORIA_AB040.tecnico },
];

/**
 * AB-040: cobre as lacunas confirmadas das baterias e da auditoria, refina
 * respostas superficiais (exemplos, vitrine, conta, celular, MCP) e organiza
 * as perguntas novas nas categorias do FAQ. Só troca resposta ainda no texto
 * anterior exato e preserva edições feitas pelo dono.
 */
export function garantirAuditoriaBateriaAb040(db, { agora = new Date() } = {}) {
  const marcador = db
    .prepare('SELECT valor FROM configuracoes WHERE chave = ?')
    .get(MIGRACAO_AUDITORIA_BATERIA_AB040);
  if (marcador?.valor === '1') {
    return { aplicada: false, perguntasAtualizadas: 0, perguntasInseridas: 0, perguntasPreservadas: 0, gruposInseridos: 0 };
  }

  const agoraIso = (agora instanceof Date ? agora : new Date(agora)).toISOString();
  const resultado = {
    aplicada: true,
    perguntasAtualizadas: 0,
    perguntasInseridas: 0,
    perguntasPreservadas: 0,
    gruposInseridos: 0,
  };
  const temCategorias = Boolean(
    db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'categorias'").get(),
  );
  const acharCategoriaId = (nome) => {
    if (!temCategorias || !nome) return null;
    const linha = db.prepare('SELECT id FROM categorias WHERE nome = ? COLLATE NOCASE').get(nome);
    return linha ? Number(linha.id) : null;
  };
  const categoriaPadraoId = acharCategoriaId('Plataforma');

  db.exec('BEGIN');
  try {
    const atualizarResposta = db.prepare(
      'UPDATE faq_perguntas SET resposta = ?, atualizado_em = ? WHERE id = ?',
    );
    for (const [pergunta, respostaAntiga] of Object.entries(RESPOSTAS_ANTIGAS_AB040)) {
      const nova = acharPerguntaInicial(pergunta);
      if (!nova) continue;
      const linhas = db
        .prepare('SELECT id, resposta FROM faq_perguntas WHERE pergunta = ?')
        .all(pergunta);
      for (const linha of linhas) {
        if (linha.resposta === respostaAntiga && linha.resposta !== nova.resposta) {
          atualizarResposta.run(nova.resposta, agoraIso, linha.id);
          resultado.perguntasAtualizadas += 1;
        } else if (linha.resposta !== nova.resposta) {
          resultado.perguntasPreservadas += 1;
        }
      }
    }

    const buscarGrupo = db.prepare('SELECT id FROM faq_grupos WHERE nome = ? COLLATE NOCASE');
    const buscarPergunta = db.prepare('SELECT id, categoria_id, subcategoria FROM faq_perguntas WHERE pergunta = ?');
    const inserirGrupo = db.prepare(
      `INSERT INTO faq_grupos (nome, ordem, publicado, criado_em, atualizado_em)
       VALUES (?, ?, 1, ?, ?)`,
    );
    const inserirPergunta = db.prepare(
      `INSERT INTO faq_perguntas
        (grupo_id, pergunta, resposta, ordem, destino, categoria_id, subcategoria, publicado, criado_em, atualizado_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    );
    const atualizarCategoria = db.prepare(
      'UPDATE faq_perguntas SET categoria_id = ?, subcategoria = ? WHERE id = ?',
    );

    for (const grupoDef of GRUPOS_AUDITORIA_AB040) {
      let grupo = buscarGrupo.get(grupoDef.nome);
      if (!grupo) {
        const maxOrdem = Number(
          db.prepare('SELECT COALESCE(MAX(ordem), 0) AS max FROM faq_grupos').get().max,
        );
        const r = inserirGrupo.run(grupoDef.nome, maxOrdem + 1, agoraIso, agoraIso);
        grupo = { id: Number(r.lastInsertRowid) };
        resultado.gruposInseridos += 1;
      }
      for (const item of grupoDef.perguntas) {
        const categoriaNome = MAPA_CATEGORIAS_FAQ_AB040[item.pergunta]?.categoria || 'Plataforma';
        const subcategoria = MAPA_CATEGORIAS_FAQ_AB040[item.pergunta]?.subcategoria || 'Outras dúvidas';
        const categoriaId = acharCategoriaId(categoriaNome) ?? categoriaPadraoId;
        const existente = buscarPergunta.get(item.pergunta);
        if (existente) {
          const categoriaVazia = !existente.categoria_id || Number(existente.categoria_id) <= 0;
          const subVazia = !String(existente.subcategoria || '').trim();
          const fallbackAb039 = String(existente.subcategoria || '').trim() === 'Outras dúvidas'
            && MAPA_CATEGORIAS_FAQ_AB040[item.pergunta];
          if ((categoriaVazia || fallbackAb039) && categoriaId) {
            atualizarCategoria.run(categoriaId, subcategoria, existente.id);
          } else if (subVazia) {
            atualizarCategoria.run(existente.categoria_id || categoriaId, subcategoria, existente.id);
          }
          resultado.perguntasPreservadas += 1;
          continue;
        }
        const maxPergunta = Number(
          db
            .prepare('SELECT COALESCE(MAX(ordem), 0) AS max FROM faq_perguntas WHERE grupo_id = ?')
            .get(grupo.id).max,
        );
        inserirPergunta.run(
          grupo.id,
          item.pergunta,
          item.resposta,
          maxPergunta + 1,
          item.destino || 'ambos',
          categoriaId,
          subcategoria,
          agoraIso,
          agoraIso,
        );
        resultado.perguntasInseridas += 1;
      }
    }

    db.prepare(
      `INSERT INTO configuracoes (chave, valor) VALUES (?, '1')
       ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor`,
    ).run(MIGRACAO_AUDITORIA_BATERIA_AB040);
    db.exec('COMMIT');
  } catch (erro) {
    db.exec('ROLLBACK');
    throw erro;
  }
  return resultado;
}
