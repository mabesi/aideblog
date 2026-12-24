export const ORIGEM_PUBLICA_PADRAO = 'https://blog.aidehandle.com';
const ORIGEM_FICTICIA = 'https://aideblog.invalid';

function temCaracteresDeControle(texto) {
  return /[\u0000-\u001f\u007f]/.test(texto);
}

function temCodificacaoAmbígua(texto) {
  let atual = String(texto);
  for (let i = 0; i < 2; i += 1) {
    if (/%(?:2f|5c)/i.test(atual)) return true;
    let decodificado;
    try {
      decodificado = decodeURIComponent(atual);
    } catch {
      return true;
    }
    if (decodificado === atual) break;
    atual = decodificado;
  }
  return /%(?:2f|5c)/i.test(atual);
}

export function caminhoLocalSeguro(valor) {
  const texto = String(valor ?? '').trim();
  if (!texto || !texto.startsWith('/') || texto.startsWith('//')) return null;
  if (texto.includes('\\') || temCaracteresDeControle(texto) || temCodificacaoAmbígua(texto)) return null;
  let analisado;
  try {
    analisado = new URL(texto, ORIGEM_FICTICIA);
  } catch {
    return null;
  }
  if (analisado.origin !== ORIGEM_FICTICIA) return null;
  if (!analisado.pathname.startsWith('/')) return null;
  return `${analisado.pathname}${analisado.search}${analisado.hash}`;
}

export function analisarUrlConteudo(bruto, { imagem = false } = {}) {
  const texto = String(bruto ?? '').trim();
  if (!texto || temCaracteresDeControle(texto) || texto.includes('\\') || temCodificacaoAmbígua(texto)) {
    return null;
  }
  if (texto.startsWith('#')) {
    return imagem ? null : { url: texto, externo: false, tipo: 'ancora' };
  }
  if (texto.startsWith('/')) {
    const url = caminhoLocalSeguro(texto);
    return url ? { url, externo: false, tipo: 'local' } : null;
  }
  if (/^https?:\/\//i.test(texto)) {
    let analisado;
    try {
      analisado = new URL(texto);
    } catch {
      return null;
    }
    if (analisado.protocol !== 'http:' && analisado.protocol !== 'https:') return null;
    if (analisado.username || analisado.password) return null;
    if (!analisado.hostname) return null;
    return { url: texto, externo: true, tipo: 'externo' };
  }
  if (!imagem && /^mailto:/i.test(texto) && !/[\s]/.test(texto)) {
    return { url: texto, externo: false, tipo: 'mailto' };
  }
  return null;
}

export function urlCapaValida(valor) {
  const texto = String(valor ?? '').trim();
  if (!texto) return false;
  return Boolean(analisarUrlConteudo(texto, { imagem: true }));
}
