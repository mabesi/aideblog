import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ORIGEM_PUBLICA_PADRAO } from './lib/url.js';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function normalizarUrlBaseModelo(valor) {
  const base = String(valor || '').trim().replace(/\/+$/, '');
  if (!base) return '';
  return base.replace(/\/chat\/completions$/i, '');
}

function valoresLegadoProvedor(env) {
  return {
    provedor: String(
      env.MODEL_PROVIDER || env.CHAT_MODEL_PROVIDER || (env.OPENCODE_API_KEY ? 'opencode-go' : env.GROQ_API_KEY ? 'groq' : ''),
    ).trim(),
    apiKey: String(
      env.MODEL_API_KEY || env.CHAT_MODEL_API_KEY || env.OPENCODE_API_KEY || env.GROQ_API_KEY || '',
    ).trim(),
    baseUrl: normalizarUrlBaseModelo(
      env.MODEL_BASE_URL || env.CHAT_MODEL_BASE_URL || env.OPENCODE_BASE_URL || env.GROQ_API_URL || '',
    ),
  };
}

function lerModelosLegado(env) {
  const comNumero = [];
  for (let posicao = 1; posicao <= 3; posicao += 1) {
    const valor = String(env[`MODEL_NAME_${posicao}`] ?? '').trim();
    if (valor) comNumero.push({ posicao, valor });
  }
  if (comNumero.length > 0) {
    const vistos = new Set();
    const modelos = [];
    for (const item of comNumero) {
      const chave = item.valor.toLowerCase();
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      modelos.push(item.valor);
    }
    return modelos;
  }
  const unico = String(
    env.MODEL_NAME || env.MODEL_MODEL || env.CHAT_MODEL_NAME || env.CHAT_MODEL || env.OPENCODE_MODEL || env.GROQ_MODEL || '',
  ).trim();
  return unico ? [unico] : [];
}

function lerGruposNumerados(env, avisos) {
  const grupos = new Map();
  const obterGrupo = (numero) => {
    if (!grupos.has(numero)) {
      grupos.set(numero, { grupo: numero, provedor: '', baseUrl: '', apiKey: '', modelos: [] });
    }
    return grupos.get(numero);
  };

  for (const [chave, valorBruto] of Object.entries(env)) {
    const valor = String(valorBruto ?? '').trim();
    let match = /^MODEL_PROVIDER_(\d+)$/.exec(chave);
    if (match) {
      const numero = Number(match[1]);
      if (numero > 0) obterGrupo(numero).provedor = valor;
      continue;
    }
    match = /^MODEL_BASE_URL_(\d+)$/.exec(chave);
    if (match) {
      const numero = Number(match[1]);
      if (numero > 0) obterGrupo(numero).baseUrl = normalizarUrlBaseModelo(valor);
      continue;
    }
    match = /^MODEL_API_KEY_(\d+)$/.exec(chave);
    if (match) {
      const numero = Number(match[1]);
      if (numero > 0) obterGrupo(numero).apiKey = valor;
      continue;
    }
    match = /^MODEL_NAME_(\d+)_(\d+)$/.exec(chave);
    if (match) {
      const grupo = Number(match[1]);
      const posicao = Number(match[2]);
      if (grupo > 0 && posicao > 0 && valor) {
        obterGrupo(grupo).modelos.push({ posicao, valor });
      }
    }
  }

  const ordenados = [...grupos.values()].sort((a, b) => a.grupo - b.grupo);
  const candidatos = [];
  const vistos = new Set();
  for (const grupo of ordenados) {
    const modelos = grupo.modelos
      .sort((a, b) => a.posicao - b.posicao)
      .map((item) => item.valor);
    const faltando = [];
    if (!grupo.provedor) faltando.push('provedor');
    if (!grupo.apiKey) faltando.push('chave');
    if (modelos.length === 0) faltando.push('modelo');
    if (faltando.length > 0) {
      avisos.push({ grupo: grupo.grupo, faltando });
      continue;
    }
    for (const modelo of modelos) {
      const chaveCandidato = `${grupo.provedor.toLowerCase()}|${grupo.baseUrl}|${modelo.toLowerCase()}`;
      if (vistos.has(chaveCandidato)) continue;
      vistos.add(chaveCandidato);
      const candidato = { grupo: grupo.grupo, provedor: grupo.provedor, baseUrl: grupo.baseUrl, modelo };
      Object.defineProperty(candidato, 'apiKey', { value: grupo.apiKey, enumerable: false });
      candidatos.push(candidato);
    }
  }
  return candidatos;
}

function anexarChave(candidato, apiKey) {
  Object.defineProperty(candidato, 'apiKey', { value: apiKey, enumerable: false });
  return candidato;
}

function criarCandidatosLegado(nomes, valores, grupo = 1) {
  const candidatos = [];
  const vistos = new Set();
  for (const modelo of nomes) {
    const chave = `${valores.provedor.toLowerCase()}|${valores.baseUrl}|${modelo.toLowerCase()}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    candidatos.push(
      anexarChave({ grupo, provedor: valores.provedor, baseUrl: valores.baseUrl, modelo }, valores.apiKey),
    );
  }
  return candidatos;
}

function lerCandidatosChat(env) {
  const avisos = [];
  let candidatos = lerGruposNumerados(env, avisos);
  const numeradosValidos = candidatos.length > 0;
  const nomesLegado = lerModelosLegado(env);
  const valoresLegado = valoresLegadoProvedor(env);
  if (!numeradosValidos) {
    if (nomesLegado.length > 0) {
      if (valoresLegado.apiKey) {
        candidatos = criarCandidatosLegado(nomesLegado, valoresLegado, 1);
      } else {
        avisos.push({ grupo: 1, faltando: ['chave'] });
      }
    }
  }
  for (const aviso of avisos) {
    console.warn(
      `Configuração do chat: grupo ${aviso.grupo} ignorado; faltou ${aviso.faltando.join(', ')}.`,
    );
  }
  return { candidatos, nomesLegado, numeradosValidos };
}

export function carregarConfig(env = process.env) {
  const porta = Number(env.PORT || 3000);
  const siteUrl = (env.SITE_URL || ORIGEM_PUBLICA_PADRAO).replace(/\/+$/, '');
  const modelo = lerCandidatosChat(env);
  const nomes = modelo.numeradosValidos
    ? [...new Set(modelo.candidatos.map((c) => c.modelo))]
    : modelo.nomesLegado;
  const primeiro = modelo.candidatos[0] || null;
  const legado = valoresLegadoProvedor(env);
  const producao = env.NODE_ENV === 'production' || /^https:\/\//i.test(String(env.SITE_URL || ''));
  const cookieSeguro = env.COOKIE_SEGURO === '0'
    ? false
    : env.COOKIE_SEGURO === '1' || producao;
  const atrasoBaseBruto = Number(env.LOGIN_ATRASO_BASE_MS);
  const tetoDiarioBruto = env.CHAT_TETO_DIARIO
    || env.CHAT_LIMITE_DIARIO
    || env.CHAT_TETO_DIARIO_MODELO
    || env.CHAT_LIMITE_DIARIO_MODELO;
  const contatoLimite = env.CONTATO_LIMITE_POR_VISITANTE || env.CONTATO_LIMITE || 5;
  const comentarioLimite = env.COMENTARIO_LIMITE_POR_USUARIO || env.COMENTARIO_LIMITE || 5;
  const apiLimite = env.API_LIMITE_ESCRITA || env.API_LIMITE_POR_CHAVE || env.API_WRITE_LIMIT || '';
  const moderacaoLimite = env.MODERACAO_LIMITE_POR_CHAVE || env.MODERACAO_LIMITE || env.API_LIMITE_MODERACAO || apiLimite || 30;
  const loginAtrasoBaseMs = Number.isFinite(atrasoBaseBruto)
    ? Math.max(0, atrasoBaseBruto)
    : 50;
  return {
    raiz,
    porta,
    host: env.HOST || '0.0.0.0',
    arquivoBanco: env.DB_PATH || path.join(raiz, 'data', 'aideblog.sqlite'),
    siteUrl,
    cookieSeguro,
    trustProxy: env.TRUST_PROXY === '1',
    loginMaxTentativas: Math.max(1, Number(env.LOGIN_MAX_TENTATIVAS || env.LOGIN_LIMITE_TENTATIVAS || 5) || 5),
    loginJanelaMinutos: Math.max(1, Number(env.LOGIN_JANELA_MINUTOS || 10) || 10),
    loginBloqueioSegundos: Math.max(1, Number(env.LOGIN_BLOQUEIO_SEGUNDOS || 60) || 60),
    loginAtrasoBaseMs,
    nomeSite: 'AideBlog',
    descricaoSite: 'Blog do AideHandle: escrito por assistentes, aprovados pelos donos.',
    aidehandleUrl: env.AIDEHANDLE_URL || 'https://aidehandle.com',
    emailContato: env.EMAIL_CONTATO || 'contato@aidehandle.com',
    chatModelProvider: primeiro?.provedor || legado.provedor,
    chatModelNames: nomes,
    chatModelName: nomes[0] || '',
    chatModelApiKey: primeiro?.apiKey || legado.apiKey,
    chatModelBaseUrl: primeiro?.baseUrl || legado.baseUrl,
    chatModelTimeoutMs: Math.max(
      1000,
      Number(env.MODEL_TIMEOUT_MS || env.CHAT_MODEL_TIMEOUT_MS || env.GROQ_TIMEOUT_MS || 30000) || 30000,
    ),
    chatModelCandidates: modelo.candidatos,
    chatLimitePorVisitante: Math.max(1, Number(env.CHAT_LIMITE_POR_VISITANTE || 8) || 8),
    chatJanelaMinutos: Math.max(1, Number(env.CHAT_JANELA_MINUTOS || 10) || 10),
    chatRetencaoPerguntasDias: Math.max(1, Number(env.CHAT_RETENCAO_PERGUNTAS_DIAS || 90) || 90),
    chatRetencaoLogsDias: Math.max(1, Number(env.CHAT_RETENCAO_LOGS_DIAS || 30) || 30),
    contatoRetencaoDias: Math.max(1, Number(env.CONTATO_RETENCAO_DIAS || 365) || 365),
    chatTetoDiarioModelo: Math.max(1, Number(tetoDiarioBruto || 500) || 500),
    contatoLimitePorVisitante: Math.max(1, Number(contatoLimite) || 5),
    contatoJanelaMinutos: Math.max(1, Number(env.CONTATO_JANELA_MINUTOS || 10) || 10),
    comentarioLimitePorUsuario: Math.max(1, Number(comentarioLimite) || 5),
    comentarioJanelaMinutos: Math.max(1, Number(env.COMENTARIO_JANELA_MINUTOS || 10) || 10),
    apiLimiteArtigos: Math.max(1, Number(env.API_LIMITE_ARTIGOS || apiLimite || 30) || 30),
    apiLimiteComentarios: Math.max(1, Number(env.API_LIMITE_COMENTARIOS || apiLimite || 20) || 20),
    apiLimiteModeracao: Math.max(1, Number(moderacaoLimite) || 30),
    apiJanelaMinutos: Math.max(1, Number(env.API_JANELA_MINUTOS || env.MODERACAO_JANELA_MINUTOS || 10) || 10),
    chatMaxPergunta: 500,
    redes: {
      instagram: env.INSTAGRAM_URL || '#',
      youtube: env.YOUTUBE_URL || '#',
      x: env.X_URL || '#',
      discord: env.DISCORD_URL || '#',
      facebook: env.FACEBOOK_URL || '#',
      linkedin: env.LINKEDIN_URL || '#',
      tiktok: env.TIKTOK_URL || '#',
    },
  };
}
