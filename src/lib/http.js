import net from 'node:net';
import { parseCookie } from './texto.js';
import { ORIGEM_PUBLICA_PADRAO, caminhoLocalSeguro } from './url.js';
import { gerarToken } from './senha.js';

export const COOKIE_CSRF = 'aideblog_csrf';
export const COOKIE_FLASH = 'aideblog_flash';
export const LIMITE_CORPO_PADRAO = 1024 * 1024;

export class ErroHttp extends Error {
  constructor(status, codigo, mensagem) {
    super(mensagem);
    this.status = status;
    this.codigo = codigo;
  }
}

export async function lerCorpo(req, limite = LIMITE_CORPO_PADRAO) {
  const partes = [];
  let total = 0;
  for await (const pedaco of req) {
    total += pedaco.length;
    if (total > limite) {
      throw new ErroHttp(413, 'corpo_grande', 'O conteúdo enviado passa do limite permitido.');
    }
    partes.push(pedaco);
  }
  return Buffer.concat(partes).toString('utf8');
}

export async function lerFormulario(req) {
  const texto = await lerCorpo(req);
  return new URLSearchParams(texto);
}


async function lerCorpoBuffer(req, limite = LIMITE_CORPO_PADRAO) {
  const partes = [];
  let total = 0;
  for await (const pedaco of req) {
    total += pedaco.length;
    if (total > limite) {
      throw new ErroHttp(413, 'corpo_grande', 'O conteúdo enviado passa do limite permitido.');
    }
    partes.push(Buffer.isBuffer(pedaco) ? pedaco : Buffer.from(pedaco));
  }
  return Buffer.concat(partes);
}

function decodificarNomeMultipart(valor) {
  return String(valor || '')
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\');
}

function analisarCabecalhoDisposicao(linha) {
  const atributos = {};
  const regex = /(\w+)="((?:[^"\\]|\\.)*)"/g;
  let match;
  while ((match = regex.exec(linha))) {
    atributos[match[1].toLowerCase()] = decodificarNomeMultipart(match[2]);
  }
  return atributos;
}

async function lerMultipart(req, { limite = 20 * 1024 * 1024 } = {}) {
  const tipoConteudo = String(req.headers['content-type'] || '');
  const match = tipoConteudo.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
  if (!match) throw new ErroHttp(400, 'multipart_invalido', 'O envio da imagem precisa usar multipart/form-data.');
  const boundary = (match[1] || match[2] || '').trim();
  if (!boundary) throw new ErroHttp(400, 'multipart_invalido', 'O envio da imagem precisa de um limite multipart válido.');
  const buffer = await lerCorpoBuffer(req, limite);
  const delim = Buffer.from(`--${boundary}`);
  const params = new URLSearchParams();
  const arquivos = {};
  let pos = buffer.indexOf(delim);
  if (pos < 0) throw new ErroHttp(400, 'multipart_invalido', 'O corpo multipart enviado não é válido.');
  while (pos >= 0 && pos < buffer.length) {
    pos += delim.length;
    if (buffer[pos] === 0x2d && buffer[pos + 1] === 0x2d) break;
    if (buffer[pos] === 0x0d && buffer[pos + 1] === 0x0a) pos += 2;
    const fimCabecalho = buffer.indexOf('\r\n\r\n', pos);
    if (fimCabecalho < 0) throw new ErroHttp(400, 'multipart_invalido', 'O corpo multipart enviado não é válido.');
    const cabecalhos = buffer.subarray(pos, fimCabecalho).toString('utf8').split('\r\n');
    const inicioDados = fimCabecalho + 4;
    const proximoDelim = buffer.indexOf(Buffer.concat([Buffer.from('\r\n'), delim]), inicioDados);
    const fimDados = proximoDelim >= 0 ? proximoDelim : buffer.length;
    const dados = buffer.subarray(inicioDados, fimDados);
    let disposicao = null;
    let mime = 'application/octet-stream';
    for (const cabecalho of cabecalhos) {
      const idx = cabecalho.indexOf(':');
      if (idx < 0) continue;
      const chave = cabecalho.slice(0, idx).trim().toLowerCase();
      const valor = cabecalho.slice(idx + 1).trim();
      if (chave === 'content-disposition') disposicao = analisarCabecalhoDisposicao(valor);
      if (chave === 'content-type') mime = valor;
    }
    if (disposicao?.name) {
      if (Object.prototype.hasOwnProperty.call(disposicao, 'filename')) {
        arquivos[disposicao.name] = {
          nome: disposicao.filename || '',
          mime,
          dados: Buffer.from(dados),
        };
      } else {
        params.append(disposicao.name, dados.toString('utf8'));
      }
    }
    if (proximoDelim < 0) break;
    pos = proximoDelim + 2;
  }
  return { params, arquivos };
}

export async function lerFormularioComArquivos(req, opcoes = {}) {
  const tipoConteudo = String(req.headers['content-type'] || '');
  if (/^multipart\/form-data/i.test(tipoConteudo)) {
    return lerMultipart(req, opcoes);
  }
  return { params: await lerFormulario(req), arquivos: {} };
}

export async function lerJson(req) {
  const texto = await lerCorpo(req);
  if (!texto.trim()) throw new ErroHttp(400, 'json_vazio', 'Envie um objeto JSON no corpo da requisição.');
  try {
    const dados = JSON.parse(texto);
    if (!dados || typeof dados !== 'object' || Array.isArray(dados)) {
      throw new ErroHttp(400, 'json_invalido', 'O corpo da requisição precisa ser um objeto JSON.');
    }
    return dados;
  } catch (erro) {
    if (erro instanceof ErroHttp) throw erro;
    throw new ErroHttp(400, 'json_invalido', 'O JSON enviado não é válido. Confira aspas, vírgulas e chaves.');
  }
}

export function cookiesDaRequisicao(req) {
  return parseCookie(req.headers.cookie || '');
}

export function adicionarCookie(res, nome, valor, opcoes = {}) {
  const {
    maxAge,
    httpOnly = true,
    sameSite = 'Lax',
    path = '/',
    seguro = false,
  } = opcoes;
  const partes = [`${nome}=${encodeURIComponent(valor)}`, `Path=${path}`, `SameSite=${sameSite}`];
  if (httpOnly) partes.push('HttpOnly');
  if (seguro) partes.push('Secure');
  if (maxAge !== undefined) partes.push(`Max-Age=${Math.floor(maxAge)}`);
  const atuais = res.getHeader('Set-Cookie');
  const lista = Array.isArray(atuais) ? atuais : atuais ? [String(atuais)] : [];
  lista.push(partes.join('; '));
  res.setHeader('Set-Cookie', lista);
}

export function limparCookie(res, nome, { path = '/', seguro = false } = {}) {
  adicionarCookie(res, nome, '', { maxAge: 0, path, seguro });
}

export function definirFlash(res, tipo, mensagem, config) {
  adicionarCookie(
    res,
    COOKIE_FLASH,
    JSON.stringify({ tipo, mensagem }),
    { maxAge: 120, seguro: config?.cookieSeguro },
  );
}

export function lerFlash(req) {
  const cookies = parseCookie(req.headers.cookie || '');
  if (!cookies[COOKIE_FLASH]) return null;
  try {
    const valor = JSON.parse(cookies[COOKIE_FLASH]);
    if (valor && typeof valor.mensagem === 'string') return valor;
  } catch {
    // ignora cookie corrompido
  }
  return null;
}

export function garantirCsrf(req, res, config) {
  const cookies = parseCookie(req.headers.cookie || '');
  let token = cookies[COOKIE_CSRF];
  if (!token || !/^[a-f0-9]{32,}$/.test(token)) {
    token = gerarToken(24);
    adicionarCookie(res, COOKIE_CSRF, token, { maxAge: 7 * 86400, seguro: config?.cookieSeguro });
  }
  return token;
}

export function csrfValido(req, tokenEsperado, tokenRecebido) {
  if (!tokenEsperado || !tokenRecebido) return false;
  if (String(tokenEsperado).length !== String(tokenRecebido).length) return false;
  let diferenca = 0;
  for (let i = 0; i < tokenEsperado.length; i += 1) {
    diferenca |= tokenEsperado.charCodeAt(i) ^ tokenRecebido.charCodeAt(i);
  }
  return diferenca === 0;
}

export function cabecalhosSeguranca(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; script-src 'self'; object-src 'none'; font-src 'self' data:; connect-src 'self'; frame-src https://www.youtube-nocookie.com https://player.vimeo.com; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  );
}

export function enviarHtml(res, status, html, extras = {}) {
  cabecalhosSeguranca(res);
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extras,
  });
  res.end(html);
}

export function enviarJson(res, status, dados, extras = {}) {
  cabecalhosSeguranca(res);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extras,
  });
  res.end(JSON.stringify(dados));
}

export function enviarXml(res, status, xml) {
  cabecalhosSeguranca(res);
  res.writeHead(status, {
    'Content-Type': 'application/xml; charset=utf-8',
    'Cache-Control': 'public, max-age=300',
  });
  res.end(xml);
}

export function enviarTexto(res, status, texto, contentType = 'text/plain; charset=utf-8', extras = {}) {
  cabecalhosSeguranca(res);
  res.writeHead(status, { 'Content-Type': contentType, ...extras });
  res.end(texto);
}

export function enviarArquivo(res, status, buffer, contentType, extras = {}) {
  cabecalhosSeguranca(res);
  res.writeHead(status, {
    'Content-Type': contentType,
    'Content-Length': buffer.length,
    ...extras,
  });
  res.end(buffer);
}

export function redirecionar(res, destino, status = 303) {
  res.writeHead(status, { Location: destino, 'Cache-Control': 'no-store' });
  res.end();
}

export function urlBase(req, config = {}) {
  const configurada = String(config?.siteUrl || '').trim().replace(/\/+$/, '');
  return configurada || ORIGEM_PUBLICA_PADRAO;
}

function normalizarIp(valor) {
  const bruto = String(valor || '').trim();
  if (!bruto) return '';
  let texto = bruto;
  if (texto.startsWith('[')) {
    const m = texto.match(/^\[([^\]]+)\](?::\d+)?$/);
    if (m) texto = m[1];
  } else if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(texto)) {
    texto = texto.slice(0, texto.lastIndexOf(':'));
  }
  if (texto.toLowerCase().startsWith('::ffff:')) texto = texto.slice(7);
  return net.isIP(texto) ? texto : '';
}

export function ipDoCliente(req, config = {}) {
  const direto = normalizarIp(req?.socket?.remoteAddress || req?.connection?.remoteAddress || '');
  if (!config?.trustProxy) return direto || 'desconhecido';
  const encaminhado = String(req?.headers?.['x-forwarded-for'] || '').split(',')[0].trim();
  return normalizarIp(encaminhado) || direto || 'desconhecido';
}

export function urlAbsoluta(req, config, caminho) {
  if (/^https?:\/\//i.test(caminho)) return caminho;
  return `${urlBase(req, config)}${caminho.startsWith('/') ? '' : '/'}${caminho}`;
}

export function caminhoSeguroLocal(valor) {
  return caminhoLocalSeguro(valor);
}
