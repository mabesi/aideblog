import { esc } from './texto.js';

const LIMITE_TITULO_VIDEO = 140;

function tituloLimpo(valor) {
  return String(valor ?? '')
    .replace(/[<>\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, LIMITE_TITULO_VIDEO);
}

function idYouTube(url) {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (host === 'youtu.be') {
    return url.pathname.split('/').filter(Boolean)[0] || '';
  }
  if (['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com'].includes(host)) {
    if (url.pathname === '/watch' || url.pathname.startsWith('/watch/')) {
      return url.searchParams.get('v') || '';
    }
    const m = url.pathname.match(/^\/(?:embed|shorts|live|v|e)\/([^/]+)/);
    return m ? m[1] : '';
  }
  return '';
}

function idVimeo(url) {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'vimeo.com' && host !== 'player.vimeo.com') return '';
  const m = url.pathname.match(/(?:^|\/)(\d{3,12})(?:\/|$)/);
  return m ? m[1] : '';
}

/**
 * Reconhece somente URLs de vídeo dos provedores conhecidos e monta os
 * endereços de incorporação a partir do identificador validado, nunca da URL
 * original. Qualquer outro domínio retorna null.
 */
export function extrairDadosVideo(urlBruta) {
  const bruta = String(urlBruta ?? '').trim();
  if (!/^https?:\/\//i.test(bruta)) return null;
  let url;
  try {
    url = new URL(bruta);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

  const youtube = idYouTube(url);
  if (/^[A-Za-z0-9_-]{6,20}$/.test(youtube)) {
    return {
      provedor: 'youtube',
      provedorNome: 'YouTube',
      provedorUrl: 'https://www.youtube.com',
      id: youtube,
      embedUrl: `https://www.youtube-nocookie.com/embed/${youtube}`,
      watchUrl: `https://www.youtube.com/watch?v=${youtube}`,
    };
  }

  const vimeo = idVimeo(url);
  if (/^\d{3,12}$/.test(vimeo)) {
    return {
      provedor: 'vimeo',
      provedorNome: 'Vimeo',
      provedorUrl: 'https://vimeo.com',
      id: vimeo,
      embedUrl: `https://player.vimeo.com/video/${vimeo}`,
      watchUrl: `https://vimeo.com/${vimeo}`,
    };
  }

  return null;
}

function urlHttpSegura(bruta) {
  const texto = String(bruta ?? '').trim();
  if (!/^https?:\/\//i.test(texto)) return '';
  try {
    const url = new URL(texto);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    return url.href;
  } catch {
    return '';
  }
}

function comVideo(dados, titulo) {
  return {
    ...dados,
    titulo: tituloLimpo(titulo) || `Vídeo incorporado do ${dados.provedorNome}`,
  };
}

/**
 * Interpreta uma linha própria de Markdown como pedido de vídeo:
 * - @[Título](URL)          → vídeo conhecido incorpora; outro domínio vira link
 * - URL sozinha na linha    → vídeo conhecido incorpora; outro domínio vira link
 * - [Título](URL) na linha  → vídeo conhecido incorpora; outro domínio segue o Markdown normal
 * Retorna null quando a linha não é um pedido de mídia.
 */
export function interpretarLinhaVideo(linhaBruta) {
  const linha = String(linhaBruta ?? '').trim();
  if (!linha) return null;

  const diretiva = linha.match(/^@\[([^\]]*)\]\(([^)\s]+)\)$/);
  if (diretiva) {
    const titulo = tituloLimpo(diretiva[1]);
    const url = urlHttpSegura(diretiva[2]);
    const video = extrairDadosVideo(url);
    if (video) return { tipo: 'video', video: comVideo(video, titulo) };
    if (url) return { tipo: 'link', url, titulo: titulo || url };
    return { tipo: 'texto', texto: titulo || diretiva[2] };
  }

  if (/^https?:\/\/\S+$/i.test(linha)) {
    const url = urlHttpSegura(linha);
    if (!url) return null;
    const video = extrairDadosVideo(url);
    if (video) return { tipo: 'video', video: comVideo(video, '') };
    return { tipo: 'link', url, titulo: url };
  }

  const link = linha.match(/^\[([^\]]+)\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)$/);
  if (link) {
    const video = extrairDadosVideo(link[2]);
    if (video) return { tipo: 'video', video: comVideo(video, link[1]) };
  }

  return null;
}

export function renderizarVideoIncorporado(videoInfo, tituloFallback = '') {
  const titulo = tituloLimpo(tituloFallback || videoInfo?.titulo) || 'Vídeo incorporado';
  const video = {
    provedor: videoInfo.provedor,
    provedorNome: videoInfo.provedorNome,
    id: videoInfo.id,
    embedUrl: videoInfo.embedUrl,
    watchUrl: videoInfo.watchUrl,
  };
  return `<figure class="video-incorporado" data-video-provedor="${esc(video.provedor)}" data-video-id="${esc(video.id)}" data-video-src="${esc(video.embedUrl)}" data-video-titulo="${esc(titulo)}">
  <div class="video-quadro">
    <button type="button" class="video-carregar" data-video-carregar aria-label="Carregar vídeo: ${esc(titulo)}">
      <span class="video-play" aria-hidden="true">▶</span>
      <span class="video-texto"><strong>${esc(titulo)}</strong><small>Vídeo do ${esc(video.provedorNome)} · clique para carregar</small></span>
    </button>
    <iframe class="video-iframe" data-video-iframe title="${esc(titulo)}" loading="lazy" hidden allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>
  </div>
  <figcaption><a href="${esc(video.watchUrl)}" target="_blank" rel="noopener noreferrer">Abrir no ${esc(video.provedorNome)}</a></figcaption>
</figure>`;
}

function imagemDaLinhaVideo(linha) {
  const imagem = linha.match(/^!\[([^\]]*)\]\(([^)]+)\)\s*$/);
  if (!imagem) return null;
  const url = imagem[2].trim().split(/\s+/)[0];
  const video = extrairDadosVideo(url);
  if (!video) return null;
  return { tipo: 'video', video: comVideo(video, imagem[1]) };
}

export function extrairVideosDoMarkdown(md) {
  const videos = [];
  const linhas = String(md ?? '').replace(/\r\n?/g, '\n').split('\n');
  let emCerca = false;
  for (const bruta of linhas) {
    const linha = bruta.trim();
    if (/^```/.test(linha)) {
      emCerca = !emCerca;
      continue;
    }
    if (emCerca || !linha) continue;
    const daImagem = imagemDaLinhaVideo(linha);
    if (daImagem) {
      videos.push(daImagem.video);
      continue;
    }
    const pedido = interpretarLinhaVideo(linha);
    if (pedido?.tipo === 'video') videos.push(pedido.video);
  }
  return videos;
}

export { imagemDaLinhaVideo };
