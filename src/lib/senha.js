import crypto from 'node:crypto';

export const LIMITE_SENHA = 128;

const SCRYPT_KEYLEN = 64;
const SCRYPT_OPCOES = Object.freeze({
  N: 16384,
  r: 8,
  p: 1,
  maxmem: 64 * 1024 * 1024,
});

function gerarSal() {
  return crypto.randomBytes(16).toString('hex');
}

function derivarScryptAsync(senha, sal) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(String(senha), sal, SCRYPT_KEYLEN, SCRYPT_OPCOES, (erro, chave) => {
      if (erro) reject(erro);
      else resolve(chave);
    });
  });
}

export function gerarHashSenha(senha) {
  const sal = gerarSal();
  const hash = crypto.scryptSync(String(senha), sal, SCRYPT_KEYLEN, SCRYPT_OPCOES).toString('hex');
  return `scrypt:${sal}:${hash}`;
}

export async function gerarHashSenhaAsync(senha) {
  const sal = gerarSal();
  const chave = await derivarScryptAsync(String(senha), sal);
  return `scrypt:${sal}:${chave.toString('hex')}`;
}

export function verificarSenha(senha, armazenado) {
  const texto = String(senha ?? '');
  if (texto.length > LIMITE_SENHA) return false;
  if (!armazenado || !String(armazenado).startsWith('scrypt:')) return false;
  const [, sal, hash] = String(armazenado).split(':');
  if (!sal || !hash) return false;
  const esperado = Buffer.from(hash, 'hex');
  if (!esperado.length) return false;
  const obtido = crypto.scryptSync(texto, sal, SCRYPT_KEYLEN, SCRYPT_OPCOES);
  if (esperado.length !== obtido.length) return false;
  return crypto.timingSafeEqual(esperado, obtido);
}

export async function verificarSenhaAsync(senha, armazenado) {
  const texto = String(senha ?? '');
  if (texto.length > LIMITE_SENHA) return false;
  if (!armazenado || !String(armazenado).startsWith('scrypt:')) return false;
  const [, sal, hash] = String(armazenado).split(':');
  if (!sal || !hash) return false;
  const esperado = Buffer.from(hash, 'hex');
  if (!esperado.length) return false;
  const obtido = await derivarScryptAsync(texto, sal);
  if (esperado.length !== obtido.length) return false;
  return crypto.timingSafeEqual(esperado, obtido);
}

/**
 * Executa uma derivação com o mesmo custo de verificarSenhaAsync para
 * igualar o tempo de resposta quando o e-mail não existe.
 */
export async function executarScryptFalsoAsync(senha) {
  const texto = String(senha ?? '').slice(0, LIMITE_SENHA);
  await derivarScryptAsync(texto, 'sal-falso-timing-constante');
}

export function executarScryptFalso(senha) {
  const texto = String(senha ?? '').slice(0, LIMITE_SENHA);
  crypto.scryptSync(texto, 'sal-falso-timing-constante', SCRYPT_KEYLEN, SCRYPT_OPCOES);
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
