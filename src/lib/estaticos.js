import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR_PUBLIC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const cacheVersoes = new Map();

/**
 * Devolve um parâmetro curto derivado do conteúdo do arquivo estático.
 * Quando o CSS/JS muda em uma publicação, o hash muda e invalida o cache do navegador.
 */
export function versaoAssetEstatico(nome) {
  const arquivo = path.join(DIR_PUBLIC, String(nome));
  const info = fs.statSync(arquivo);
  const chave = `${info.mtimeMs}:${info.size}`;
  const emCache = cacheVersoes.get(nome);
  if (emCache && emCache.chave === chave) return emCache.versao;
  const conteudo = fs.readFileSync(arquivo);
  const versao = crypto.createHash('sha256').update(conteudo).digest('hex').slice(0, 12);
  cacheVersoes.set(nome, { chave, versao });
  return versao;
}

export function urlAssetEstatico(nome) {
  return `/estaticos/${nome}?v=${versaoAssetEstatico(nome)}`;
}
