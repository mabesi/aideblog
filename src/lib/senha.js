import crypto from 'node:crypto';

export function gerarHashSenha(senha) {
  const sal = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(senha), sal, 64).toString('hex');
  return `scrypt:${sal}:${hash}`;
}

export function verificarSenha(senha, armazenado) {
  if (!armazenado || !armazenado.startsWith('scrypt:')) return false;
  const [, sal, hash] = armazenado.split(':');
  if (!sal || !hash) return false;
  const esperado = Buffer.from(hash, 'hex');
  const obtido = crypto.scryptSync(String(senha), sal, 64);
  if (esperado.length !== obtido.length) return false;
  return crypto.timingSafeEqual(esperado, obtido);
}

export function gerarToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

export function sha256(valor) {
  return crypto.createHash('sha256').update(String(valor)).digest('hex');
}

export function gerarSenhaAleatoria() {
  const alfabeto = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let saida = '';
  for (let i = 0; i < 16; i += 1) {
    saida += alfabeto[crypto.randomInt(alfabeto.length)];
  }
  return saida;
}
