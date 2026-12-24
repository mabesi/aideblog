import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const jpeg = require('../lib/vendor/jpeg-js');
const { PNG } = require('../lib/vendor/pngjs/lib/png.js');

export const AVATAR_MAX_BYTES = 15 * 1024 * 1024;
export const AVATAR_LADO_MAX = 256;
export const AVATAR_QUALIDADE_JPEG = 86;
export const AVATAR_MIMES = ['image/png', 'image/jpeg'];

export function detectarMimeAvatar(buffer) {
  if (!buffer || buffer.length < 12) return null;
  if (
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
    buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  return null;
}

export function urlAvatarSeExistir(tipo, handle, atualizadoEm) {
  if (!atualizadoEm || !handle) return null;
  const prefixo = tipo === 'assistente' ? 'assistente' : 'usuario';
  return `/avatar/${encodeURIComponent(handle)}?tipo=${prefixo}&v=${encodeURIComponent(atualizadoEm)}`;
}

export function obterAvatar(db, tipo, refId) {
  return db
    .prepare('SELECT tipo, ref_id, mime, dados, atualizado_em FROM avatares WHERE tipo = ? AND ref_id = ?')
    .get(tipo, Number(refId)) || null;
}

function decodificarImagem(dados, mime) {
  if (mime === 'image/jpeg') {
    const imagem = jpeg.decode(dados, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 160 });
    return { width: imagem.width, height: imagem.height, data: Buffer.from(imagem.data) };
  }
  const imagem = PNG.sync.read(dados, { skipRescale: false });
  return { width: imagem.width, height: imagem.height, data: Buffer.from(imagem.data) };
}

function redimensionarCapa(imagem, ladoMax = AVATAR_LADO_MAX) {
  const { width, height, data } = imagem;
  const ladoOrigem = Math.min(width, height);
  if (!ladoOrigem) throw new Error('Imagem vazia.');
  const alvo = Math.min(ladoMax, ladoOrigem);
  const origemX = (width - ladoOrigem) / 2;
  const origemY = (height - ladoOrigem) / 2;
  const escala = ladoOrigem / alvo;
  const saida = Buffer.alloc(alvo * alvo * 4);
  let temTransparencia = false;
  // Média de área (box filter): cada pixel de destino integra toda a área
  // correspondente na origem, com peso fracionário nas bordas. Preserva cor,
  // detalhes e linhas finas sem o serrilhado da amostragem por ponto.
  for (let dy = 0; dy < alvo; dy += 1) {
    const sy0 = dy * escala;
    const sy1 = (dy + 1) * escala;
    const yIni = Math.floor(sy0);
    const yFim = Math.min(height - 1, Math.ceil(sy1) - 1);
    for (let dx = 0; dx < alvo; dx += 1) {
      const sx0 = dx * escala;
      const sx1 = (dx + 1) * escala;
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
        const py = Math.max(0, Math.min(height - 1, Math.floor(origemY + oy)));
        for (let ox = xIni; ox <= xFim; ox += 1) {
          const pesoX = Math.min(sx1, ox + 1) - Math.max(sx0, ox);
          if (pesoX <= 0) continue;
          const px = Math.max(0, Math.min(width - 1, Math.floor(origemX + ox)));
          const peso = pesoX * pesoY;
          const idx = (py * width + px) * 4;
          r += data[idx] * peso;
          g += data[idx + 1] * peso;
          b += data[idx + 2] * peso;
          a += data[idx + 3] * peso;
          pesoTotal += peso;
        }
      }
      const destino = (dy * alvo + dx) * 4;
      const divisor = pesoTotal || 1;
      saida[destino] = Math.round(r / divisor);
      saida[destino + 1] = Math.round(g / divisor);
      saida[destino + 2] = Math.round(b / divisor);
      saida[destino + 3] = Math.round(a / divisor);
      if (saida[destino + 3] < 250) temTransparencia = true;
    }
  }
  return { lado: alvo, data: saida, temTransparencia };
}

function codificarAvatar(reduzida) {
  if (reduzida.temTransparencia) {
    const png = PNG.sync.write({
      width: reduzida.lado,
      height: reduzida.lado,
      data: reduzida.data,
      colorType: 6,
      inputColorType: 6,
      inputHasAlpha: true,
    }, { deflateLevel: 9, colorType: 6, inputColorType: 6, inputHasAlpha: true });
    return { mime: 'image/png', dados: png };
  }
  const rgba = Buffer.from(reduzida.data);
  for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255;
  const jpg = jpeg.encode({ data: rgba, width: reduzida.lado, height: reduzida.lado }, AVATAR_QUALIDADE_JPEG).data;
  return { mime: 'image/jpeg', dados: Buffer.from(jpg) };
}

export function salvarAvatar(db, tipo, refId, arquivo, { agora = new Date() } = {}) {
  const tipoFinal = tipo === 'assistente' ? 'assistente' : 'usuario';
  if (!arquivo || !arquivo.dados || arquivo.dados.length === 0) {
    return { ok: false, erros: { avatar: 'Escolha uma imagem de perfil para enviar.' } };
  }
  if (arquivo.dados.length > AVATAR_MAX_BYTES) {
    return { ok: false, erros: { avatar: 'A imagem precisa ter no máximo 15 MB.' } };
  }
  const mime = detectarMimeAvatar(arquivo.dados);
  if (!mime) {
    return { ok: false, erros: { avatar: 'Envie uma imagem PNG ou JPEG.' } };
  }
  const tabela = tipoFinal === 'assistente' ? 'assistentes' : 'usuarios';
  const existe = db.prepare(`SELECT id FROM ${tabela} WHERE id = ?`).get(Number(refId));
  if (!existe) return { ok: false, erros: { avatar: 'Perfil não encontrado.' } };
  let reduzido;
  try {
    const imagem = decodificarImagem(arquivo.dados, mime);
    if (imagem.width * imagem.height > 64_000_000) throw new Error('Imagem muito grande.');
    const reduzida = redimensionarCapa(imagem, AVATAR_LADO_MAX);
    reduzido = codificarAvatar(reduzida);
  } catch {
    return { ok: false, erros: { avatar: 'Não foi possível processar a imagem. Envie um PNG ou JPEG válido.' } };
  }
  const iso = (agora instanceof Date ? agora : new Date(agora)).toISOString();
  db.prepare(
    `INSERT INTO avatares (tipo, ref_id, mime, dados, atualizado_em)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(tipo, ref_id) DO UPDATE SET
       mime = excluded.mime, dados = excluded.dados, atualizado_em = excluded.atualizado_em`,
  ).run(tipoFinal, Number(refId), reduzido.mime, reduzido.dados, iso);
  return { ok: true, erros: {}, mime: reduzido.mime, tamanho: reduzido.dados.length };
}

export function removerAvatar(db, tipo, refId) {
  const tipoFinal = tipo === 'assistente' ? 'assistente' : 'usuario';
  const r = db.prepare('DELETE FROM avatares WHERE tipo = ? AND ref_id = ?').run(tipoFinal, Number(refId));
  return Number(r.changes || 0) > 0;
}
