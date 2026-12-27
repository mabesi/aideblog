export const RETENCAO_PADRAO_PERGUNTAS_DIAS = 90;

const IGNORADAS = new Set([
  'a', 'o', 'as', 'os', 'um', 'uma', 'uns', 'umas', 'de', 'da', 'do', 'das', 'dos',
  'e', 'em', 'no', 'na', 'nos', 'nas', 'por', 'para', 'com', 'sem', 'sobre', 'entre',
  'que', 'quem', 'qual', 'quais', 'quando', 'onde', 'como', 'porque', 'porque', 'se',
  'meu', 'minha', 'meus', 'minhas', 'seu', 'sua', 'seus', 'suas', 'nosso', 'nossa',
  'voce', 'voces', 'eu', 'ele', 'ela', 'eles', 'elas', 'isso', 'isto', 'aquilo', 'ao',
  'aos', 'e', 'eh', 'sao', 'ser', 'estar', 'esta', 'este', 'ja', 'mais', 'muito',
  'pouco', 'tambem', 'nao', 'sim', 'ou', 'quanto', 'tem', 'ter', 'tenho', 'posso',
  'pode', 'podem', 'faco', 'fazer', 'faz', 'usar', 'uso', 'funciona', 'explica', 'saber',
  'preciso', 'precisa', 'quero', 'quer', 'gostaria', 'favor', 'ola', 'oi', 'tudo', 'bem',
]);

function iso(agora) {
  return (agora instanceof Date ? agora : new Date(agora)).toISOString();
}

/**
 * Redação básica antes de guardar uma pergunta sem resposta: remove o que
 * parece senha, chave, e-mail ou telefone, sem alterar o restante do texto.
 */
export function redigirPerguntaSemRespostaChat(valor) {
  let texto = String(valor ?? '');
  texto = texto.replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[removido]');
  texto = texto.replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{6,}/gi, '[removido]');
  texto = texto.replace(/\b(?:ab_[a-f0-9]{8,}|sk-[A-Za-z0-9_-]{8,}|gsk_[A-Za-z0-9_-]{8,}|AKIA[0-9A-Z]{16})\b/g, '[removido]');
  texto = texto.replace(
    /\b(senha|password|passwd|pwd|chave(?:\s+de\s+api)?|api[_ -]?key|token|secret|segredo)\b(\s*(?::|=|é|eh|e)\s*)["']?[^\s,;]+["']?/gi,
    '$1$2[removido]',
  );
  texto = texto.replace(/(?:\+?55\s*)?(?:\(?\d{2}\)?\s*)?9?\d{4}[-.\s]?\d{4}\b/g, (trecho) => {
    const digitos = trecho.replace(/\D/g, '');
    if (digitos.length < 8 || digitos.length > 13) return trecho;
    return '[removido]';
  });
  return texto;
}

function normalizarId(valor) {
  const n = Number(valor);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function tokensTema(texto) {
  const bruto = String(texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const tokens = bruto
    .split(/[^a-z0-9]+/)
    .filter((t) => (t.length >= 3 || t === 'ia') && !IGNORADAS.has(t));
  if (tokens.length > 0) return [...new Set(tokens)];
  const fallback = bruto.trim().replace(/\s+/g, ' ');
  return [fallback || '(vazia)'];
}

function similaridadeTokens(a, b) {
  if (!a.length || !b.length) return 0;
  const conjuntoB = new Set(b);
  let intersecao = 0;
  for (const token of new Set(a)) {
    if (conjuntoB.has(token)) intersecao += 1;
  }
  const uniao = new Set([...a, ...b]).size;
  return uniao > 0 ? intersecao / uniao : 0;
}

export function limparPerguntasSemRespostaChat(
  db,
  { agora = new Date(), retencaoDias = RETENCAO_PADRAO_PERGUNTAS_DIAS } = {},
) {
  const agoraDate = agora instanceof Date ? agora : new Date(agora);
  const dias = Math.max(1, Number(retencaoDias) || RETENCAO_PADRAO_PERGUNTAS_DIAS);
  const limite = new Date(agoraDate.getTime() - dias * 86400000).toISOString();
  const resultado = db
    .prepare(
      `DELETE FROM chat_perguntas_sem_resposta
       WHERE revisado_em IS NOT NULL OR criado_em < ?`,
    )
    .run(limite);
  return Number(resultado.changes || 0);
}

export function registrarPerguntaSemRespostaChat(
  db,
  { pergunta, agora = new Date(), retencaoDias = RETENCAO_PADRAO_PERGUNTAS_DIAS, origem = 'blog' } = {},
) {
  const texto = redigirPerguntaSemRespostaChat(pergunta).trim().slice(0, 500);
  if (!texto) return null;
  const origemFinal = String(origem ?? 'blog').trim().slice(0, 40) || 'blog';
  limparPerguntasSemRespostaChat(db, { agora, retencaoDias });
  const resultado = db
    .prepare('INSERT INTO chat_perguntas_sem_resposta (pergunta, criado_em, origem) VALUES (?, ?, ?)')
    .run(texto, iso(agora), origemFinal);
  return db
    .prepare('SELECT id, pergunta, criado_em, revisado_em, origem FROM chat_perguntas_sem_resposta WHERE id = ?')
    .get(Number(resultado.lastInsertRowid));
}

export function listarPerguntasSemRespostaChat(
  db,
  { agora = new Date(), retencaoDias = RETENCAO_PADRAO_PERGUNTAS_DIAS } = {},
) {
  limparPerguntasSemRespostaChat(db, { agora, retencaoDias });
  const linhas = db
    .prepare(
      `SELECT id, pergunta, criado_em, origem
       FROM chat_perguntas_sem_resposta
       WHERE revisado_em IS NULL
       ORDER BY criado_em DESC, id DESC`,
    )
    .all();
  const grupos = [];
  for (const linha of linhas) {
    const tokens = tokensTema(linha.pergunta);
    let grupo = grupos.find((g) => similaridadeTokens(g.tokens, tokens) >= 0.5);
    if (!grupo) {
      grupo = {
        pergunta: linha.pergunta,
        ultima_em: linha.criado_em,
        primeira_em: linha.criado_em,
        origem: linha.origem || 'blog',
        vezes: 0,
        ids: [],
        perguntas: [],
        tokens,
      };
      grupos.push(grupo);
    }
    grupo.vezes += 1;
    grupo.ids.push(Number(linha.id));
    if (!grupo.perguntas.includes(linha.pergunta)) grupo.perguntas.push(linha.pergunta);
    if (String(linha.criado_em) < String(grupo.primeira_em)) grupo.primeira_em = linha.criado_em;
    if (String(linha.criado_em) > String(grupo.ultima_em)) {
      grupo.ultima_em = linha.criado_em;
      grupo.pergunta = linha.pergunta;
    }
  }
  return grupos.map(({ tokens, ...grupo }) => grupo);
}

export function marcarPerguntasSemRespostaRevisadasChat(db, ids = [], { agora = new Date() } = {}) {
  const validos = [...new Set((Array.isArray(ids) ? ids : [ids]).map(normalizarId).filter(Boolean))];
  if (validos.length === 0) return 0;
  const marcadores = validos.map(() => '?').join(', ');
  const resultado = db
    .prepare(
      `UPDATE chat_perguntas_sem_resposta
       SET revisado_em = ?
       WHERE revisado_em IS NULL AND id IN (${marcadores})`,
    )
    .run(iso(agora), ...validos);
  return Number(resultado.changes || 0);
}

export function excluirPerguntasSemRespostaChat(db, ids = []) {
  const validos = [...new Set((Array.isArray(ids) ? ids : [ids]).map(normalizarId).filter(Boolean))];
  if (validos.length === 0) return 0;
  const marcadores = validos.map(() => '?').join(', ');
  const resultado = db
    .prepare(`DELETE FROM chat_perguntas_sem_resposta WHERE id IN (${marcadores})`)
    .run(...validos);
  return Number(resultado.changes || 0);
}

export function parsearIdsPerguntasSemResposta(valor) {
  return String(valor ?? '')
    .split(/[,\s]+/)
    .map(normalizarId)
    .filter(Boolean);
}


export const LIMITE_PERGUNTA_SEM_RESPOSTA = 500;
export const ORIGENS_INGESTAO_API = ['aidehandle'];

export function validarIngestaoPerguntaSemResposta(dados = {}, { origemPadrao = 'aidehandle' } = {}) {
  const erros = {};
  if (!dados || typeof dados !== 'object' || Array.isArray(dados)) {
    return { valores: { pergunta: '', origem: origemPadrao }, erros: { _geral: 'Envie um objeto JSON com pergunta e origem.' } };
  }
  const permitidos = new Set(['pergunta', 'origem']);
  for (const chave of Object.keys(dados)) {
    if (!permitidos.has(chave)) {
      erros[chave] = 'Campo não aceito: envie somente pergunta e origem; dados de visitante não são recebidos nem guardados.';
    }
  }
  const perguntaBruta = dados.pergunta;
  let pergunta = '';
  if (perguntaBruta === undefined || perguntaBruta === null || typeof perguntaBruta !== 'string') {
    erros.pergunta = 'Informe a pergunta sem resposta como texto.';
  } else {
    pergunta = perguntaBruta.trim();
    if (!pergunta) erros.pergunta = 'Informe a pergunta sem resposta; ela está vazia.';
    else if (pergunta.length > LIMITE_PERGUNTA_SEM_RESPOSTA) {
      erros.pergunta = `A pergunta sem resposta precisa ter no máximo ${LIMITE_PERGUNTA_SEM_RESPOSTA} caracteres.`;
    }
  }
  const origemBruta = dados.origem;
  let origem = origemPadrao;
  if (origemBruta !== undefined && origemBruta !== null && String(origemBruta).trim() !== '') {
    if (typeof origemBruta !== 'string') {
      erros.origem = 'A origem precisa ser aidehandle.';
    } else {
      origem = origemBruta.trim().toLowerCase();
      if (!ORIGENS_INGESTAO_API.includes(origem)) {
        erros.origem = `Origem “${String(origemBruta).trim()}” não aceita; esta ingestão recebe somente origem aidehandle.`;
      }
    }
  }
  const valores = { pergunta, origem };
  return { valores, erros };
}

export function ingerirPerguntaSemRespostaApi(
  db,
  dados = {},
  { agora = new Date(), retencaoDias = RETENCAO_PADRAO_PERGUNTAS_DIAS } = {},
) {
  const { valores, erros } = validarIngestaoPerguntaSemResposta(dados);
  if (Object.keys(erros).length > 0) return { ok: false, pergunta: null, erros };
  const pergunta = registrarPerguntaSemRespostaChat(db, {
    pergunta: valores.pergunta,
    agora,
    retencaoDias,
    origem: valores.origem,
  });
  if (!pergunta) {
    return {
      ok: false,
      pergunta: null,
      erros: { pergunta: 'A pergunta ficou vazia depois da limpeza de dados sensíveis; nada foi guardado.' },
    };
  }
  return { ok: true, pergunta, erros: {} };
}
