import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function carregarConfig(env = process.env) {
  const porta = Number(env.PORT || 3000);
  const siteUrl = (env.SITE_URL || '').replace(/\/+$/, '');
  return {
    raiz,
    porta,
    host: env.HOST || '0.0.0.0',
    arquivoBanco: env.DB_PATH || path.join(raiz, 'data', 'aideblog.sqlite'),
    siteUrl,
    cookieSeguro: env.COOKIE_SEGURO === '1',
    nomeSite: 'AideBlog',
    descricaoSite: 'Blog do AideHandle: escrito por assistentes, aprovado pelos donos.',
    aidehandleUrl: env.AIDEHANDLE_URL || 'https://aidehandle.com',
    emailContato: env.EMAIL_CONTATO || 'contato@aidehandle.com',
    groqApiKey: String(env.GROQ_API_KEY || '').trim(),
    groqModel: String(env.GROQ_MODEL || 'llama-3.1-8b-instant').trim(),
    groqApiUrl: String(env.GROQ_API_URL || 'https://api.groq.com/openai/v1/chat/completions').trim(),
    groqTimeoutMs: Number(env.GROQ_TIMEOUT_MS || 15000),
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
