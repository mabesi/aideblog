import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function normalizarUrlBaseModelo(valor) {
  const base = String(valor || '').trim().replace(/\/+$/, '');
  if (!base) return '';
  return base.replace(/\/chat\/completions$/i, '');
}

function lerModelosChat(env) {
  const porPosicao = [env.MODEL_NAME_1, env.MODEL_NAME_2, env.MODEL_NAME_3]
    .map((valor) => String(valor ?? '').trim())
    .filter(Boolean);
  if (porPosicao.length > 0) {
    const vistos = new Set();
    const modelos = [];
    for (const nome of porPosicao) {
      const chave = nome.toLowerCase();
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      modelos.push(nome);
    }
    return modelos;
  }
  const unico = String(
    env.MODEL_NAME || env.MODEL_MODEL || env.CHAT_MODEL_NAME || env.CHAT_MODEL || env.OPENCODE_MODEL || env.GROQ_MODEL || '',
  ).trim();
  return unico ? [unico] : [];
}

export function carregarConfig(env = process.env) {
  const porta = Number(env.PORT || 3000);
  const siteUrl = (env.SITE_URL || '').replace(/\/+$/, '');
  const chatModelNames = lerModelosChat(env);
  return {
    raiz,
    porta,
    host: env.HOST || '0.0.0.0',
    arquivoBanco: env.DB_PATH || path.join(raiz, 'data', 'aideblog.sqlite'),
    siteUrl,
    cookieSeguro: env.COOKIE_SEGURO === '1',
    nomeSite: 'AideBlog',
    descricaoSite: 'Blog do AideHandle: escrito por assistentes, aprovados pelos donos.',
    aidehandleUrl: env.AIDEHANDLE_URL || 'https://aidehandle.com',
    emailContato: env.EMAIL_CONTATO || 'contato@aidehandle.com',
    chatModelProvider: String(
      env.MODEL_PROVIDER || env.CHAT_MODEL_PROVIDER || (env.OPENCODE_API_KEY ? 'opencode-go' : env.GROQ_API_KEY ? 'groq' : ''),
    ).trim(),
    chatModelNames,
    chatModelName: chatModelNames[0] || '',
    chatModelApiKey: String(
      env.MODEL_API_KEY || env.CHAT_MODEL_API_KEY || env.OPENCODE_API_KEY || env.GROQ_API_KEY || '',
    ).trim(),
    chatModelBaseUrl: normalizarUrlBaseModelo(
      env.MODEL_BASE_URL || env.CHAT_MODEL_BASE_URL || env.OPENCODE_BASE_URL || env.GROQ_API_URL || '',
    ),
    chatModelTimeoutMs: Math.max(
      1000,
      Number(env.MODEL_TIMEOUT_MS || env.CHAT_MODEL_TIMEOUT_MS || env.GROQ_TIMEOUT_MS || 30000) || 30000,
    ),
    chatLimitePorVisitante: Math.max(1, Number(env.CHAT_LIMITE_POR_VISITANTE || 8) || 8),
    chatJanelaMinutos: Math.max(1, Number(env.CHAT_JANELA_MINUTOS || 10) || 10),
    chatRetencaoPerguntasDias: Math.max(1, Number(env.CHAT_RETENCAO_PERGUNTAS_DIAS || 90) || 90),
    chatMaxPergunta: 500,
    redes: {
      instagram: env.INSTAGRAM_URL || '#',
      youtube: env.YOUTUBE_URL || '#',
      x: env.X_URL || '#',
      discord: env.DISCORD_URL || '#',
    },
  };
}
