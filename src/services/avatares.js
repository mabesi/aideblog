import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const jpeg = require('../lib/vendor/jpeg-js');
const { PNG } = require('../lib/vendor/pngjs/lib/png.js');

export const AVATAR_MAX_BYTES = 15 * 1024 * 1024;
export const AVATAR_LADO_MAX = 256;
export const AVATAR_QUALIDADE_JPEG = 78;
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
  for (let y = 0; y < alvo; y += 1) {
    const sy = origemY + (y + 0.5) * escala - 0.5;
    const y0 = Math.max(0, Math.min(height - 1, Math.floor(sy)));
    const y1 = Math.max(0, Math.min(height - 1, y0 + 1));
    const fy = Math.max(0, Math.min(1, sy - Math.floor(sy)));
    for (let x = 0; x < alvo; x += 1) {
      const sx = origemX + (x + 0.5) * escala - 0.5;
      const x0 = Math.max(0, Math.min(width - 1, Math.floor(sx)));
      const x1 = Math.max(0, Math.min(width - 1, x0 + 1));
      const fx = Math.max(0, Math.min(1, sx - Math.floor(sx)));
      const i00 = (y0 * width + x0) * 4;
      const i10 = (y0 * width + x1) * 4;
      const i01 = (y1 * width + x0) * 4;
      const i11 = (y1 * width + x1) * 4;
      const destino = (y * alvo + x) * 4;
      for (let canal = 0; canal < 4; canal += 1) {
        const topo = data[i00 + canal] * (1 - fx) + data[i10 + canal] * fx;
        const base = data[i01 + canal] * (1 - fx) + data[i11 + canal] * fx;
        const valor = Math.round(topo * (1 - fy) + base * fy);
        saida[destino + canal] = valor;
      }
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
