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
  if (/%[0-9a-f]{2}/i.test(texto)) return null;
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
      // Endereço fora da lista de confiança nunca vira link nem aparece cru:
      // o nome legível pode ficar como texto, sem URL e sem Markdown visível.
      if (addressBruto && textoFinal.includes(addressBruto)) {
        textoFinal = textoFinal.replace(addressBruto, name || '').replace(/\s{2,}/g, ' ').trim();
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


export const PALAVRAS_POR_MENSAGEM_CHAT = Object.freeze({
  min: 20,
  alvo: 22.5,
  max: 25,
});

function contarPalavrasChat(texto) {
  const palavras = String(texto ?? '').match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu);
  return palavras ? palavras.length : 0;
}

function separarFrasesChat(texto) {
  const frases = String(texto ?? '').match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) || [String(texto ?? '')];
  return frases.map((frase) => frase.trim()).filter(Boolean);
}

function melhorParticaoFrasesChat(frases) {
  const n = frases.length;
  if (n <= 1) return [frases.join(' ')];
  const palavras = frases.map(contarPalavrasChat);
  const total = palavras.reduce((soma, valor) => soma + valor, 0);
  if (total <= PALAVRAS_POR_MENSAGEM_CHAT.max) return [frases.join(' ')];

  let melhorK = 1;
  let melhorPontuacao = Number.POSITIVE_INFINITY;
  for (let k = 1; k <= n; k += 1) {
    const media = total / k;
    const dentro = media >= PALAVRAS_POR_MENSAGEM_CHAT.min && media <= PALAVRAS_POR_MENSAGEM_CHAT.max;
    const distancia = dentro
      ? Math.abs(media - PALAVRAS_POR_MENSAGEM_CHAT.alvo)
      : Math.min(
        Math.abs(media - PALAVRAS_POR_MENSAGEM_CHAT.min),
        Math.abs(media - PALAVRAS_POR_MENSAGEM_CHAT.max),
      ) * 4 + 50;
    const pontuacao = distancia + Math.abs(k - Math.round(total / PALAVRAS_POR_MENSAGEM_CHAT.alvo)) * 0.01;
    if (pontuacao < melhorPontuacao) {
      melhorPontuacao = pontuacao;
      melhorK = k;
    }
  }

  const k = Math.max(1, Math.min(n, melhorK));
  if (k === 1) return [frases.join(' ')];
  const alvo = total / k;
  const prefixo = [0];
  for (let i = 0; i < n; i += 1) prefixo.push(prefixo[i] + palavras[i]);
  const dp = Array.from({ length: n + 1 }, () => Array(k + 1).fill(Number.POSITIVE_INFINITY));
  const pai = Array.from({ length: n + 1 }, () => Array(k + 1).fill(-1));
  dp[0][0] = 0;
  for (let i = 1; i <= n; i += 1) {
    for (let j = 1; j <= Math.min(i, k); j += 1) {
      for (let p = j - 1; p < i; p += 1) {
        if (!Number.isFinite(dp[p][j - 1])) continue;
        const quantidade = prefixo[i] - prefixo[p];
        const custo = (quantidade - alvo) ** 2;
        const valor = dp[p][j - 1] + custo;
        if (valor < dp[i][j]) {
          dp[i][j] = valor;
          pai[i][j] = p;
        }
      }
    }
  }
  if (!Number.isFinite(dp[n][k])) return [frases.join(' ')];
  const grupos = [];
  let i = n;
  let j = k;
  while (j > 0) {
    const p = pai[i][j];
    if (p < 0) return [frases.join(' ')];
    grupos.unshift(frases.slice(p, i).join(' '));
    i = p;
    j -= 1;
  }
  return grupos.filter(Boolean).length > 0 ? grupos.filter(Boolean) : [frases.join(' ')];
}

/**
 * Divide texto já limpo em mensagens lógicas de cerca de 20 a 25 palavras.
 * Preserva frases inteiras: uma frase genuinamente longa que não pode ser
 * resumida ou dividida permanece sozinha na sua mensagem.
 */
export function dividirTextoEmPartesChat(texto) {
  const bruto = String(texto ?? '').replace(/\r\n/g, '\n').trim();
  if (!bruto) return [];
  const blocos = bruto.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  const partes = [];
  for (const bloco of blocos) {
    const textoBloco = bloco.replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim();
    const frases = separarFrasesChat(textoBloco);
    if (frases.length <= 1) {
      partes.push(textoBloco);
      continue;
    }
    partes.push(...melhorParticaoFrasesChat(frases));
  }
  return partes.length > 0 ? partes : [bruto];
}

function segmentosDaParteComLinks(parte, links, opcoes) {
  const relevantes = (Array.isArray(links) ? links : []).filter(
    (link) => link && typeof link.name === 'string' && link.name && parte.includes(link.name),
  );
  return montarSegmentosRespostaChat(parte, relevantes, opcoes).segmentos;
}

export function montarPartesDeTextosChat(textos, links = [], opcoes = {}) {
  const partes = [];
  for (const texto of Array.isArray(textos) ? textos : []) {
    const bruto = String(texto ?? '').trim();
    if (!bruto) continue;
    for (const parte of dividirTextoEmPartesChat(bruto)) {
      const segmentos = segmentosDaParteComLinks(parte, links, opcoes);
      if (segmentos.length > 0) partes.push(segmentos);
    }
  }
  return partes;
}

export function montarPartesRespostaChat(texto, links = [], opcoes = {}) {
  const saida = montarSegmentosRespostaChat(texto, links, opcoes);
  const partes = [];
  for (const parte of dividirTextoEmPartesChat(saida.texto)) {
    const segmentos = segmentosDaParteComLinks(parte, saida.links, opcoes);
    if (segmentos.length > 0) partes.push(segmentos);
  }
  if (partes.length === 0 && saida.segmentos.length > 0) partes.push(saida.segmentos);
  return { ...saida, partes };
}
