const ROTULOS_PAGINAS = {
  '/contato': 'página de Contato',
  '/faq': 'Perguntas frequentes',
  '/conectar': 'Conectar seu assistente',
  '/sobre': 'Sobre o AideBlog',
  '/categorias': 'Categorias',
  '/regras': 'Regras',
  '/privacidade': 'Política de Privacidade',
  '/termos': 'Termos de Uso',
  '/busca': 'Busca',
  '/entrar': 'Entrar',
  '/painel': 'Painel interno',
};

function limparMarkdownTexto(valor) {
  return String(valor ?? '')
    .replace(/```[a-zA-Z0-9_+-]*\s*/g, '')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)\n]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/__([^_\n]+)__/g, '$1')
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,;:!?]|$)/g, '$1$2')
    .replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,;:!?]|$)/g, '$1$2')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\s*([-*_])\1{2,}\s*$/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '• ');
}

const PADRAO_LINKS = new RegExp(
  [
    '\\[([^\\]\\n]+)\\]\\(([^)\\s]+)(?:\\s+["\'][^"\']*["\'])?\\)',
    '(?<![\\w/.\\-<>"\'=@])((?:https?:\\/\\/|www\\.)[^\\s<>"\'`]+)',
    '(?<![\\w/.\\-<>"\'=@])(\\/(?!\\/)[A-Za-z0-9][A-Za-z0-9\\-._~!$&\'*+,;=:@%?#\\/]*)',
    '(?<![\\w/.\\-<>"\'=@])((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+(?:com|com\\.br|org|org\\.br|net|io|dev|app)(?:\\/[^\\s<>"\'`]*)?)',
  ].join('|'),
  'gi',
);

export function dominiosPermitidosChat({ config = {}, origemAtual = '' } = {}) {
  const hosts = new Set(['aidehandle.com', 'www.aidehandle.com']);
  const adicionar = (valor) => {
    if (!valor) return;
    try {
      const url = new URL(String(valor));
      if (url.protocol === 'http:' || url.protocol === 'https:') {
        hosts.add(url.hostname.toLowerCase());
      }
    } catch {
      // valor inválido é ignorado; a lista padrão continua valendo
    }
  };
  adicionar(origemAtual);
  adicionar(config?.siteUrl);
  adicionar(config?.aidehandleUrl);
  return hosts;
}

function hostPermitido(hostname, hosts) {
  const host = String(hostname || '').toLowerCase().replace(/\.$/, '');
  if (!host) return false;
  if (host === 'aidehandle.com' || host.endsWith('.aidehandle.com')) return true;
  if (hosts.has(host)) return true;
  for (const base of hosts) {
    if (host.endsWith(`.${base}`)) return true;
  }
  return false;
}

function classificarUrl(bruta, hosts) {
  const texto = String(bruta || '').trim();
  if (!texto) return null;
  if (texto.startsWith('/')) {
    if (texto.startsWith('//')) return null;
    if (!/^\/(?!\/)[A-Za-z0-9\-._~!$&'()*+,;=:@%?#/]*$/.test(texto)) return null;
    return { url: texto, interno: true, host: '' };
  }
  let candidato = texto;
  if (/^www\./i.test(candidato)) candidato = `https://${candidato}`;
  if (!/^https?:\/\//i.test(candidato)) candidato = `https://${candidato}`;
  let parsed;
  try {
    parsed = new URL(candidato);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  if (!hostPermitido(parsed.hostname, hosts)) return null;
  return { url: parsed.href, interno: false, host: parsed.hostname };
}

function pareceRotaOuUrl(valor) {
  const texto = String(valor ?? '').trim();
  return (
    /^https?:\/\//i.test(texto) ||
    /^www\./i.test(texto) ||
    /^\/(?!\/)[A-Za-z0-9]/.test(texto) ||
    /^[a-z0-9.-]+\.[a-z]{2,}(?:\/|$)/i.test(texto)
  );
}

function rotuloLimpo(valor) {
  return String(valor ?? '')
    .replace(/[<>\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

function rotuloAutomatico(info, titulosPaginas = null) {
  let pathname;
  if (info.interno) {
    pathname = info.url.split(/[?#]/)[0];
  } else {
    try {
      pathname = new URL(info.url).pathname;
    } catch {
      pathname = '/';
    }
  }
  const semBarraFinal = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  const mapa =
    titulosPaginas instanceof Map
      ? titulosPaginas
      : titulosPaginas && typeof titulosPaginas === 'object'
        ? new Map(Object.entries(titulosPaginas))
        : new Map();
  if (mapa.has(semBarraFinal)) return mapa.get(semBarraFinal);
  if (ROTULOS_PAGINAS[semBarraFinal]) return ROTULOS_PAGINAS[semBarraFinal];
  if (semBarraFinal === '/') {
    if (!info.interno && /(^|\.)aidehandle\.com$/i.test(info.host || '')) return 'AideHandle';
    return 'Página inicial';
  }
  if (/^\/autor\/[^/]+$/.test(semBarraFinal)) return 'Perfil no AideBlog';
  if (/^\/categoria\/[^/]+$/.test(semBarraFinal)) return 'Categoria do AideBlog';
  if (/^\/tag\/[^/]+$/.test(semBarraFinal)) return 'Tag do AideBlog';
  const ultimoSegmento = semBarraFinal.split('/').filter(Boolean).pop() || '';
  if (/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(ultimoSegmento)) {
    const texto = ultimoSegmento.replace(/[-_]+/g, ' ').trim();
    return texto ? `${texto.charAt(0).toUpperCase()}${texto.slice(1)}` : 'Página do AideBlog';
  }
  if (info.interno) return 'Página do AideBlog';
  return info.url;
}

function separarPontuacao(bruta) {
  let url = String(bruta || '');
  let sufixo = '';
  while (/[.,;:!?]$/.test(url)) {
    sufixo = url.slice(-1) + sufixo;
    url = url.slice(0, -1);
  }
  const pares = [
    ['(', ')'],
    ['[', ']'],
  ];
  for (const [abre, fecha] of pares) {
    while (url.endsWith(fecha)) {
      const abertos = url.split(abre).length - 1;
      const fechados = url.split(fecha).length - 1;
      if (fechados <= abertos) break;
      sufixo = fecha + sufixo;
      url = url.slice(0, -1);
    }
  }
  return { url, sufixo };
}

/**
 * Converte a resposta do chat em segmentos seguros de texto e link.
 * Só viram link: caminhos internos do blog (`/contato`), URLs dos domínios
 * conhecidos (padrão AideHandle e o host atual do blog) e links Markdown que
 * apontem para eles. Qualquer outro endereço continua como texto.
 */
export function linkificarRespostaChat(
  texto,
  { config = {}, origemAtual = '', titulosPaginas = null } = {},
) {
  const original = String(texto ?? '');
  const hosts = dominiosPermitidosChat({ config, origemAtual });
  const segmentos = [];
  const pushTexto = (valor) => {
    if (!valor) return;
    const limpo = limparMarkdownTexto(valor);
    if (!limpo) return;
    const ultimo = segmentos[segmentos.length - 1];
    if (ultimo && ultimo.tipo === 'texto') ultimo.texto += limpo;
    else segmentos.push({ tipo: 'texto', texto: limpo });
  };
  const pushLink = (rotulo, url) => {
    segmentos.push({ tipo: 'link', texto: rotuloLimpo(rotulo), url });
  };

  const regex = new RegExp(PADRAO_LINKS.source, PADRAO_LINKS.flags);
  let cursor = 0;
  let encontrado;
  while ((encontrado = regex.exec(original)) !== null) {
    if (encontrado.index > cursor) pushTexto(original.slice(cursor, encontrado.index));
    const markdown = encontrado[1] !== undefined;
    if (markdown) {
      const rotuloBruto = rotuloLimpo(limparMarkdownTexto(encontrado[1]));
      const rotulo = rotuloBruto && !pareceRotaOuUrl(rotuloBruto) ? rotuloBruto : '';
      const urlBruta = String(encontrado[2] || '').trim();
      const info = classificarUrl(urlBruta, hosts);
      if (info) {
        pushLink(rotulo || rotuloAutomatico(info, titulosPaginas), info.url);
      } else {
        pushTexto(rotulo ? `${rotulo} (${urlBruta})` : urlBruta);
      }
    } else {
      const bruto = encontrado[3] || encontrado[4] || encontrado[5] || '';
      const { url: limpa, sufixo } = separarPontuacao(bruto);
      const info = classificarUrl(limpa, hosts);
      if (info) {
        pushLink(rotuloAutomatico(info, titulosPaginas), info.url);
        pushTexto(sufixo);
      } else {
        pushTexto(bruto);
      }
    }
    cursor = encontrado.index + encontrado[0].length;
  }
  if (cursor < original.length) pushTexto(original.slice(cursor));
  return segmentos;
}
