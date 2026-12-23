export const ROTULOS_PAGINAS_CHAT = Object.freeze({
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
});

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

export function classificarEnderecoLinkChat(bruta, hosts) {
  const texto = String(bruta || '').trim();
  if (!texto) return null;
  if (texto.startsWith('/')) {
    if (texto.startsWith('//')) return null;
    if (!/^\/(?!\/)[A-Za-z0-9\-._~!$&'()*+,;=:@%?#/]*$/.test(texto)) return null;
    return { url: texto, interno: true, host: '' };
  }
  let candidato = texto;
  if (/^www\./i.test(candidato)) candidato = `https://${candidato}`;
  if (!/^https?:\/\//i.test(candidato)) return null;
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

function limparNomeLink(valor) {
  return String(valor ?? '')
    .replace(/[<>\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

function rotuloPaginaLink(url) {
  if (!url) return '';
  if (ROTULOS_PAGINAS_CHAT[url]) return ROTULOS_PAGINAS_CHAT[url];
  const semBarra = url.length > 1 ? url.replace(/\/+$/, '') : url;
  if (ROTULOS_PAGINAS_CHAT[semBarra]) return ROTULOS_PAGINAS_CHAT[semBarra];
  return '';
}

/**
 * Monta a saída exibível a partir do texto já limpo pelo ragmotor e dos links
 * separados { name, address }. Só domínios conhecidos viram link clicável;
 * endereço fora da lista fica como texto.
 */
export function montarSegmentosRespostaChat(
  texto,
  links = [],
  { config = {}, origemAtual = '' } = {},
) {
  const hosts = dominiosPermitidosChat({ config, origemAtual });
  let textoFinal = String(texto ?? '');
  const permitidos = [];
  for (const link of Array.isArray(links) ? links : []) {
    if (!link || typeof link !== 'object') continue;
    const addressBruto = String(link.address ?? link.url ?? link.endereco ?? '').trim();
    const info = classificarEnderecoLinkChat(addressBruto, hosts);
    const name = limparNomeLink(link.name ?? link.nome ?? link.label ?? '') ||
      rotuloPaginaLink(addressBruto) || info?.url || addressBruto;
    if (!info) {
      if (addressBruto && !textoFinal.includes(addressBruto)) {
        if (name && textoFinal.includes(name)) textoFinal = textoFinal.replace(name, `${name} (${addressBruto})`);
        else textoFinal = `${textoFinal}${textoFinal && !/\s$/.test(textoFinal) ? ' ' : ''}${addressBruto}`;
      }
      continue;
    }
    const url = info.interno ? info.url : info.url;
    if (!permitidos.some((l) => l.address === url && l.name === name)) {
      permitidos.push({ name, address: url });
    }
  }
  const segmentos = [];
  const adicionarTexto = (valor) => {
    if (!valor) return;
    const ultimo = segmentos[segmentos.length - 1];
    if (ultimo && ultimo.tipo === 'texto') ultimo.texto += valor;
    else segmentos.push({ tipo: 'texto', texto: valor });
  };
  const ordenados = [...permitidos].sort((a, b) => b.name.length - a.name.length);
  let pos = 0;
  while (pos < textoFinal.length) {
    const resto = textoFinal.slice(pos).toLowerCase();
    let melhor = null;
    for (const link of ordenados) {
      if (!link.name) continue;
      const idx = resto.indexOf(link.name.toLowerCase());
      if (idx < 0) continue;
      if (!melhor || idx < melhor.idx || (idx === melhor.idx && link.name.length > melhor.link.name.length)) {
        melhor = { idx, link };
      }
    }
    if (!melhor) {
      adicionarTexto(textoFinal.slice(pos));
      break;
    }
    if (melhor.idx > 0) adicionarTexto(textoFinal.slice(pos, pos + melhor.idx));
    segmentos.push({ tipo: 'link', texto: melhor.link.name, url: melhor.link.address });
    pos += melhor.idx + melhor.link.name.length;
  }
  return { texto: textoFinal, segmentos, links: permitidos };
}
