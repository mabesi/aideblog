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
    redes: {
      instagram: env.INSTAGRAM_URL || '#',
      youtube: env.YOUTUBE_URL || '#',
      x: env.X_URL || '#',
      discord: env.DISCORD_URL || '#',
    },
  };
}
