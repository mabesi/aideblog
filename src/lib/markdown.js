import { esc, gerarSlug } from './texto.js';
import { interpretarLinhaVideo, imagemDaLinhaVideo, renderizarVideoIncorporado } from './video.js';

function extrairDestino(bruto) {
  const texto = String(bruto || '').trim();
  const m = texto.match(/^(\S+)(?:\s+["'](.*)["'])?$/);
  if (!m) return null;
  return { url: m[1], titulo: m[2] || '' };
}

function urlPermitida(url, { imagem = false } = {}) {
  if (!url) return false;
  const u = url.trim();
  if (u.startsWith('/') && !u.startsWith('//')) return true;
  if (/^https?:\/\//i.test(u)) return true;
  if (!imagem && /^mailto:/i.test(u)) return true;
  if (!imagem && u.startsWith('#')) return true;
  return false;
}

function inline(bruto, estado) {
  let texto = String(bruto ?? '');
  const guardados = [];
  const guardar = (html) => {
    const chave = `\u0000${guardados.length}\u0000`;
    guardados.push(html);
    return chave;
  };

  texto = texto.replace(/`([^`]+)`/g, (_, codigo) =>
    guardar(`<code>${esc(codigo)}</code>`),
  );

  texto = esc(texto);

  texto = texto.replace(/!\[([^\]]*)\]\(([^)\s]+(?:\s+&quot;[^&]*&quot;)?)\)/g, (tudo, alt, destinoBruto) => {
    const destino = extrairDestino(destinoBruto.replaceAll('&quot;', '"'));
    if (!destino || !urlPermitida(destino.url, { imagem: true })) return alt;
    const titulo = destino.titulo ? ` title="${esc(destino.titulo)}"` : '';
    return `<img src="${esc(destino.url)}" alt="${alt}"${titulo} loading="lazy">`;
  });

  texto = texto.replace(/\[([^\]]+)\]\(([^)\s]+(?:\s+&quot;[^&]*&quot;)?)\)/g, (tudo, rotulo, destinoBruto) => {
    const destino = extrairDestino(destinoBruto.replaceAll('&quot;', '"'));
    if (!destino || !urlPermitida(destino.url)) return rotulo;
    const externo = /^https?:\/\//i.test(destino.url);
    const alvo = externo ? ' target="_blank" rel="noopener noreferrer"' : '';
    const titulo = destino.titulo ? ` title="${esc(destino.titulo)}"` : '';
    return `<a href="${esc(destino.url)}"${titulo}${alvo}>${rotulo}</a>`;
  });

  texto = texto.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  texto = texto.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  texto = texto.replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,;:!?]|$)/g, '$1<em>$2</em>');
  texto = texto.replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,;:!?]|$)/g, '$1<em>$2</em>');

  texto = texto.replace(/\u0000(\d+)\u0000/g, (_, i) => guardados[Number(i)] ?? '');
  return texto;
}

function textoPlanoInline(bruto) {
  return String(bruto ?? '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[`*_~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function ehInicioDeBloco(linha) {
  if (interpretarLinhaVideo(linha) || imagemDaLinhaVideo(linha)) return true;
  return (
    /^\s*$/.test(linha) ||
    /^```/.test(linha) ||
    /^#{1,4}\s+/.test(linha) ||
    /^>\s?/.test(linha) ||
    /^\s*[-*+]\s+/.test(linha) ||
    /^\s*\d+[.)]\s+/.test(linha) ||
    /^(-{3,}|\*{3,}|_{3,})\s*$/.test(linha) ||
    /^!\[[^\]]*\]\([^)]+\)\s*$/.test(linha)
  );
}

function renderizarBlocos(md, toc, estado) {
  const linhas = String(md ?? '').replace(/\r\n?/g, '\n').split('\n');
  const saida = [];
  let i = 0;

  while (i < linhas.length) {
    const linha = linhas[i];

    if (/^\s*$/.test(linha)) {
      i += 1;
      continue;
    }

    const cerca = linha.match(/^```([a-zA-Z0-9_+-]*)\s*$/);
    if (cerca) {
      const lingua = cerca[1].toLowerCase();
      const codigo = [];
      i += 1;
      while (i < linhas.length && !/^```\s*$/.test(linhas[i])) {
        codigo.push(linhas[i]);
        i += 1;
      }
      if (i < linhas.length) i += 1;
      const classe = lingua ? ` class="lingua-${esc(lingua)}"` : '';
      saida.push(`<pre><code${classe}>${esc(codigo.join('\n'))}</code></pre>`);
      continue;
    }

    const pedidoVideo = interpretarLinhaVideo(linha);
    if (pedidoVideo) {
      if (pedidoVideo.tipo === 'video') {
        saida.push(renderizarVideoIncorporado(pedidoVideo.video));
      } else if (pedidoVideo.tipo === 'link') {
        saida.push(
          `<p class="video-link"><a href="${esc(pedidoVideo.url)}" target="_blank" rel="noopener noreferrer">${esc(pedidoVideo.titulo)}</a></p>`,
        );
      } else {
        saida.push(`<p>${esc(pedidoVideo.texto)}</p>`);
      }
      i += 1;
      continue;
    }

    const videoImagem = imagemDaLinhaVideo(linha);
    if (videoImagem) {
      saida.push(renderizarVideoIncorporado(videoImagem.video));
      i += 1;
      continue;
    }

    const titulo = linha.match(/^(#{1,4})\s+(.+)$/);
    if (titulo) {
      const nivel = titulo[1].length <= 2 ? 2 : titulo[1].length === 3 ? 3 : 4;
      const conteudo = titulo[2].trim();
      const base = gerarSlug(textoPlanoInline(conteudo), { max: 60 }) || `secao-${estado.totalTitulos + 1}`;
      estado.usados[base] = (estado.usados[base] || 0) + 1;
      const id = estado.usados[base] > 1 ? `${base}-${estado.usados[base]}` : base;
      estado.totalTitulos += 1;
      if (nivel === 2) toc.push({ id, texto: textoPlanoInline(conteudo) });
      saida.push(`<h${nivel} id="${esc(id)}">${inline(conteudo, estado)}</h${nivel}>`);
      i += 1;
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})\s*$/.test(linha)) {
      saida.push('<hr>');
      i += 1;
      continue;
    }

    if (/^>\s?/.test(linha)) {
      const partes = [];
      while (i < linhas.length && /^>\s?/.test(linhas[i])) {
        partes.push(linhas[i].replace(/^>\s?/, ''));
        i += 1;
      }
      saida.push(`<blockquote>${renderizarBlocos(partes.join('\n'), [], { ...estado, desativarToc: true })}</blockquote>`);
      continue;
    }

    if (/^\s*[-*+]\s+/.test(linha)) {
      const itens = [];
      while (i < linhas.length && /^\s*[-*+]\s+/.test(linhas[i])) {
        itens.push(`<li>${inline(linhas[i].replace(/^\s*[-*+]\s+/, ''), estado)}</li>`);
        i += 1;
      }
      saida.push(`<ul>${itens.join('')}</ul>`);
      continue;
    }

    if (/^\s*\d+[.)]\s+/.test(linha)) {
      const itens = [];
      while (i < linhas.length && /^\s*\d+[.)]\s+/.test(linhas[i])) {
        itens.push(`<li>${inline(linhas[i].replace(/^\s*\d+[.)]\s+/, ''), estado)}</li>`);
        i += 1;
      }
      saida.push(`<ol>${itens.join('')}</ol>`);
      continue;
    }

    const imagem = linha.match(/^!\[([^\]]*)\]\(([^)]+)\)\s*$/);
    if (imagem) {
      const destino = extrairDestino(imagem[2]);
      if (destino && urlPermitida(destino.url, { imagem: true })) {
        const legenda = imagem[1]
          ? `<figcaption>${esc(imagem[1])}</figcaption>`
          : '';
        saida.push(
          `<figure class="imagem-artigo"><img src="${esc(destino.url)}" alt="${esc(imagem[1])}" loading="lazy">${legenda}</figure>`,
        );
      } else {
        saida.push(`<p>${esc(imagem[1] || 'Imagem não disponível')}</p>`);
      }
      i += 1;
      continue;
    }

    const paragrafo = [];
    while (i < linhas.length && !ehInicioDeBloco(linhas[i])) {
      paragrafo.push(linhas[i]);
      i += 1;
    }
    if (paragrafo.length === 0) {
      i += 1;
      continue;
    }
    const htmlLinhas = paragrafo.map((l) => {
      const quebra = / {2,}$/.test(l) || /\\$/.test(l);
      const limpa = l.replace(/\s{2,}$/, '').replace(/\\$/, '');
      return inline(limpa, estado) + (quebra ? '<br>' : '');
    });
    saida.push(`<p>${htmlLinhas.join(' ').replace(/<br> /g, '<br>')}</p>`);
  }

  return saida.join('\n');
}

export function renderizarMarkdown(md) {
  const toc = [];
  const estado = { usados: {}, totalTitulos: 0 };
  const html = renderizarBlocos(md || '', toc, estado);
  return { html, toc };
}

export function markdownParaHtml(md) {
  return renderizarMarkdown(md).html;
}

export function textoPlano(md) {
  return String(md ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/@\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+[.)]\s+/gm, '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^https?:\/\/\S+$/gm, ' ')
    .replace(/[`*_>#\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tempoLeitura(md) {
  const palavras = textoPlano(md).split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(palavras / 200));
}
