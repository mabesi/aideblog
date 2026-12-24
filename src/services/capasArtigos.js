import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { detectarMimeAvatar } from './avatares.js';

const require = createRequire(import.meta.url);
const jpeg = require('../lib/vendor/jpeg-js');
const { PNG } = require('../lib/vendor/pngjs/lib/png.js');

export const CAPA_MAX_BYTES = 15 * 1024 * 1024;
export const CAPA_MAX_LARGURA = 1280;
export const CAPA_MAX_ALTURA = 720;
export const CAPA_QUALIDADE_JPEG = 84;

function decodificarImagem(dados, mime) {
  if (mime === 'image/jpeg') {
    const imagem = jpeg.decode(dados, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 160 });
    return { width: imagem.width, height: imagem.height, data: Buffer.from(imagem.data) };
  }
  const imagem = PNG.sync.read(dados, { skipRescale: false });
  return { width: imagem.width, height: imagem.height, data: Buffer.from(imagem.data) };
}

function redimensionarProporcional(imagem) {
  const { width, height, data } = imagem;
  if (!width || !height) throw new Error('Imagem vazia.');
  const fator = Math.min(1, CAPA_MAX_LARGURA / width, CAPA_MAX_ALTURA / height);
  const alvoW = Math.max(1, Math.round(width * fator));
  const alvoH = Math.max(1, Math.round(height * fator));
  const saida = Buffer.alloc(alvoW * alvoH * 4);
  let temTransparencia = false;
  const escalaX = width / alvoW;
  const escalaY = height / alvoH;
  for (let dy = 0; dy < alvoH; dy += 1) {
    const sy0 = dy * escalaY;
    const sy1 = (dy + 1) * escalaY;
    const yIni = Math.floor(sy0);
    const yFim = Math.min(height - 1, Math.ceil(sy1) - 1);
    for (let dx = 0; dx < alvoW; dx += 1) {
      const sx0 = dx * escalaX;
      const sx1 = (dx + 1) * escalaX;
      const xIni = Math.floor(sx0);
      const xFim = Math.min(width - 1, Math.ceil(sx1) - 1);
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let pesoTotal = 0;
      for (let oy = yIni; oy <= yFim; oy += 1) {
        const pesoY = Math.min(sy1, oy + 1) - Math.max(sy0, oy);
        if (pesoY <= 0) continue;
        for (let ox = xIni; ox <= xFim; ox += 1) {
          const pesoX = Math.min(sx1, ox + 1) - Math.max(sx0, ox);
          if (pesoX <= 0) continue;
          const peso = pesoX * pesoY;
          const idx = (oy * width + ox) * 4;
          r += data[idx] * peso;
          g += data[idx + 1] * peso;
          b += data[idx + 2] * peso;
          a += data[idx + 3] * peso;
          pesoTotal += peso;
        }
      }
      const destino = (dy * alvoW + dx) * 4;
      const divisor = pesoTotal || 1;
      saida[destino] = Math.round(r / divisor);
      saida[destino + 1] = Math.round(g / divisor);
      saida[destino + 2] = Math.round(b / divisor);
      saida[destino + 3] = Math.round(a / divisor);
      if (saida[destino + 3] < 250) temTransparencia = true;
    }
  }
  return { largura: alvoW, altura: alvoH, data: saida, temTransparencia };
}

function codificarCapa(reduzida) {
  if (reduzida.temTransparencia) {
    const png = PNG.sync.write({
      width: reduzida.largura,
      height: reduzida.altura,
      data: reduzida.data,
      colorType: 6,
      inputColorType: 6,
      inputHasAlpha: true,
    }, { deflateLevel: 9, colorType: 6, inputColorType: 6, inputHasAlpha: true });
    return { mime: 'image/png', dados: png };
  }
  const rgba = Buffer.from(reduzida.data);
  for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255;
  const jpg = jpeg.encode({ data: rgba, width: reduzida.largura, height: reduzida.altura }, CAPA_QUALIDADE_JPEG).data;
  return { mime: 'image/jpeg', dados: Buffer.from(jpg) };
}

export function prepararCapaArtigo(arquivo) {
  if (!arquivo || !arquivo.dados || arquivo.dados.length === 0) {
    return { ok: false, erros: { capa: 'Escolha uma imagem de capa para enviar.' } };
  }
  if (arquivo.dados.length > CAPA_MAX_BYTES) {
    return { ok: false, erros: { capa: 'A imagem de capa precisa ter no máximo 15 MB.' } };
  }
  const mime = detectarMimeAvatar(arquivo.dados);
  if (!mime) {
    return { ok: false, erros: { capa: 'Envie uma imagem de capa PNG ou JPEG.' } };
  }
  try {
    const imagem = decodificarImagem(arquivo.dados, mime);
    if (imagem.width * imagem.height > 64_000_000) throw new Error('Imagem muito grande.');
    const reduzida = redimensionarProporcional(imagem);
    const codificada = codificarCapa(reduzida);
    return {
      ok: true,
      erros: {},
      mime: codificada.mime,
      dados: codificada.dados,
      largura: reduzida.largura,
      altura: reduzida.altura,
      versao: `${crypto.createHash('sha256').update(codificada.dados).digest('hex').slice(0, 10)}-${crypto.randomBytes(3).toString('hex')}`,
    };
  } catch {
    return { ok: false, erros: { capa: 'Não foi possível processar a imagem de capa. Envie um PNG ou JPEG válido.' } };
  }
}

export function urlCapaArtigo(artigoId, versao = '') {
  const base = `/capas/artigos/${Number(artigoId)}`;
  const v = String(versao || '').trim();
  return v ? `${base}?v=${encodeURIComponent(v)}` : base;
}

export function gravarCapaArtigo(db, artigoId, preparada, { agora = new Date() } = {}) {
  if (!preparada?.ok) return { ok: false, erro: 'Imagem de capa inválida.' };
  const iso = (agora instanceof Date ? agora : new Date(agora)).toISOString();
  db.prepare(
    `INSERT INTO capas_artigos (artigo_id, mime, dados, atualizado_em)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(artigo_id) DO UPDATE SET
       mime = excluded.mime, dados = excluded.dados, atualizado_em = excluded.atualizado_em`,
  ).run(Number(artigoId), preparada.mime, preparada.dados, iso);
  return { ok: true, capaUrl: urlCapaArtigo(artigoId, preparada.versao), mime: preparada.mime, tamanho: preparada.dados.length };
}

export function salvarCapaArtigo(db, artigoId, arquivo, { agora = new Date() } = {}) {
  const artigo = db.prepare('SELECT id FROM artigos WHERE id = ?').get(Number(artigoId));
  if (!artigo) return { ok: false, erros: { capa: 'Artigo não encontrado.' } };
  const preparada = prepararCapaArtigo(arquivo);
  if (!preparada.ok) return preparada;
  const gravada = gravarCapaArtigo(db, artigoId, preparada, { agora });
  return { ok: true, erros: {}, ...gravada };
}

export function obterCapaArtigo(db, artigoId) {
  return db
    .prepare('SELECT artigo_id, mime, dados, atualizado_em FROM capas_artigos WHERE artigo_id = ?')
    .get(Number(artigoId)) || null;
}

export function removerCapaArtigo(db, artigoId) {
  const r = db.prepare('DELETE FROM capas_artigos WHERE artigo_id = ?').run(Number(artigoId));
  return Number(r.changes || 0) > 0;
}
