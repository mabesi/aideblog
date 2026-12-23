import crypto from 'node:crypto';
import { createRagMotor, detectLevel, tokenize } from 'ragmotor';
import { listarFaqPublico } from './faq.js';
import { listarPublicos } from './artigos.js';
import { listarSinonimosChat } from './sinonimos.js';
import { registrarPerguntaSemRespostaChat } from './perguntasSemResposta.js';
import { montarPartesDeTextosChat, montarPartesRespostaChat } from '../lib/linksChat.js';

export const TERMOS_PRODUTO_CHAT = Object.freeze([
  'AideHandle', 'AideBlog', 'classificados', 'Cyber Market', 'lojas', 'salas', 'conexão',
  'assistente', 'chave', 'selos', 'comunidade', 'FAQ', 'artigo', 'guia', 'rascunho',
  'publicação', 'comentário', 'autor', 'categoria', 'tag', 'novidades', 'conta',
  'entrar', 'instalar', 'preço', 'gratuito', 'vender', 'apagar conta',
]);

export const SINONIMOS_PADRAO_CHAT = Object.freeze({
  assistente: ['robô', 'robo', 'bot', 'chatbot'],
  gratuito: ['grátis', 'gratis'],
});

export const TERMO_CONTEXTO_CHAT =
  '~handle é o endereço do assistente; @user é a pessoa responsável. AideHandle é a plataforma que conecta o assistente que já existe; AideBlog é o blog e a comunidade AideHandle; classificados e Cyber Market fazem parte da plataforma; chave de API é a senha só daquele serviço; escopo é o limite do que a chave pode fazer; revogar é cancelar a chave; MCP padroniza ferramentas autorizadas; criptografia embaralha mensagens para proteger o conteúdo.';

export const REGRAS_REDACAO_CHAT = Object.freeze([
  'Responda somente com o que está na base de conhecimento fornecida; não invente fatos, telas, botões, passos, preços, prazos ou limites.',
  'A plataforma conecta um assistente que a pessoa já usa; nunca prometa criar um assistente do zero.',
  'Não prometa garantia absoluta de segurança: explique que a criptografia ajuda, mas chave vazada ou aparelho comprometido ainda podem expor dados.',
  'Traduza todo termo técnico na hora com analogia simples; por exemplo, chave é a senha só daquele serviço.',
  'Ao citar uma página, use o nome da página em link com nome legível, nunca uma rota crua no texto.',
  'O nível da resposta acompanha o nível da pergunta; na dúvida, responda de forma simples deixando aberta a possibilidade de aprofundar.',
  'Pergunta ambígua é prioritariamente sobre o AideHandle — plataforma, conexão e uso de assistentes — podendo complementar que o AideBlog faz parte da comunidade AideHandle.',
  'Pergunta claramente sobre o AideBlog deve ser respondida como blog: artigos, publicação, comentários, autores, categorias e novidades.',
  'Cite tela, botão ou passo apenas se estiver literalmente na base.',
  'Entenda e responda ao que a pessoa quis perguntar mesmo quando houver palavra semelhante a termo do produto, escrita errada, sem pontuação, frase incompleta ou em ordem incorreta. Não corrija a escrita da pessoa.',
  'Nunca mostre marcação crua, código de bastidor ou rota crua; termine a resposta com uma frase completa.',
]);

const ROTULOS_URLS_BASE_CHAT = Object.freeze({
  'https://aidehandle.com/conectar': 'Conectar seu assistente',
  'https://aidehandle.com': 'AideHandle',
});

const CONTATO_CHAT = Object.freeze({ name: 'página de Contato', address: '/contato' });
const RETRIEVAL_CHAT = Object.freeze({ directMarginRatio: 1.02, directMarginDelta: 0.02, debug: true });
const NIVEIS_CONTEXTO = new Set(['simples', 'intermediario', 'avancado', 'tecnico']);
const cacheChatPorBanco = new WeakMap();

function iso(agora) {
  return (agora instanceof Date ? agora : new Date(agora)).toISOString();
}

export function invalidarCacheChat(db) {
  if (db) cacheChatPorBanco.delete(db);
}

export function validarMensagemChat(mensagem, maximo = 500) {
  const texto = String(mensagem ?? '').trim();
  const erros = {};
  if (!texto) erros.mensagem = 'Escreva uma pergunta para o assistente.';
  else if (texto.length > maximo) erros.mensagem = `A pergunta precisa ter no máximo ${maximo} caracteres.`;
  return { texto, erros };
}

export function formatarTempoEsperaChat(segundos) {
  const total = Math.max(1, Math.ceil(Number(segundos) || 0));
  const minutos = Math.floor(total / 60);
  const restantes = total % 60;
  if (minutos > 0 && restantes > 0) return `${minutos} min e ${restantes} s`;
  if (minutos > 0) return `${minutos} min`;
  return `${restantes} s`;
}

export function sanitizarContextoChat(contextoPuro) {
  const contexto = contextoPuro && typeof contextoPuro === 'object' && !Array.isArray(contextoPuro)
    ? contextoPuro
    : {};
  const listaBruta = Array.isArray(contexto.historico)
    ? contexto.historico
    : Array.isArray(contexto.interacoes)
      ? contexto.interacoes
      : Array.isArray(contextoPuro)
        ? contextoPuro
        : [];
  const historico = [];
  for (const item of listaBruta.slice(-4)) {
    if (!item || typeof item !== 'object') continue;
    const pergunta = String(item.pergunta ?? item.question ?? item.mensagem ?? '').trim().slice(0, 500);
    const resposta = String(item.resposta ?? item.answer ?? item.resposta_assistente ?? '').trim().slice(0, 1200);
    if (pergunta || resposta) historico.push({ pergunta, resposta });
  }
  const resumoBruto = contexto.resumo && typeof contexto.resumo === 'object' ? contexto.resumo : {};
  const nivelBruto = String(resumoBruto.nivel ?? resumoBruto.level ?? contexto.nivel ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  const temaBruto = String(resumoBruto.tema ?? resumoBruto.topic ?? contexto.tema ?? '')
    .replace(/[<>\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  const resumo = {
    nivel: NIVEIS_CONTEXTO.has(nivelBruto) ? nivelBruto : '',
    tema: /^[\p{L}\p{N} ._-]+$/u.test(temaBruto) ? temaBruto : '',
  };
  return { historico, resumo };
}

function montarContextoMotorChat(contextoSanitizado) {
  const interactions = contextoSanitizado.historico.map((item) => ({
    question: item.pergunta,
    answer: item.resposta,
  }));
  const summary = {
    level: contextoSanitizado.resumo.nivel,
    topic: contextoSanitizado.resumo.tema,
  };
  if (interactions.length === 0 && !summary.level && !summary.topic) return undefined;
  return { interactions, summary: summary.level || summary.topic ? summary : undefined };
}

function extrairLinksFaqChat(resposta) {
  const links = [];
  const urls = String(resposta ?? '').match(/https?:\/\/[^\s)]+/g) || [];
  for (const bruto of urls) {
    const address = bruto.replace(/[.,;:!?]+$/, '');
    const name = ROTULOS_URLS_BASE_CHAT[address];
    if (name && !links.some((l) => l.address === address)) links.push({ name, address });
  }
  return links;
}

export function montarSinonimosMotorChat(db) {
  const mapa = new Map();
  const adicionar = (termo, sinonimo) => {
    const chave = String(termo ?? '').trim();
    const valor = String(sinonimo ?? '').trim();
    if (!chave || !valor) return;
    if (!mapa.has(chave)) mapa.set(chave, []);
    const lista = mapa.get(chave);
    const normalizado = valor.trim().toLowerCase();
    if (!lista.some((x) => x.trim().toLowerCase() === normalizado)) {
      lista.push(valor);
    }
  };
  for (const [termo, lista] of Object.entries(SINONIMOS_PADRAO_CHAT)) {
    for (const sinonimo of lista) adicionar(termo, sinonimo);
  }
  for (const vinculo of listarSinonimosChat(db)) adicionar(vinculo.termo, vinculo.sinonimo);
  return Object.fromEntries(mapa.entries());
}

const LIMITE_ALIASES_CHAT = 20;
const LIMITE_KEYWORDS_CHAT = 30;

function normalizarListaChat(valor) {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function tokensComPosicaoChat(texto) {
  return [...String(texto ?? '').matchAll(/[\p{L}\p{N}]+/gu)].map((m) => ({
    raw: m[0],
    inicio: m.index,
    fim: m.index + m[0].length,
    norm: normalizarListaChat(m[0]),
  }));
}

function localizarSequenciaChat(texto, sequencia) {
  if (!sequencia.length) return [];
  const tokens = tokensComPosicaoChat(texto);
  const achados = [];
  for (let i = 0; i <= tokens.length - sequencia.length; i += 1) {
    let ok = true;
    for (let j = 0; j < sequencia.length; j += 1) {
      if (tokens[i + j].norm !== sequencia[j]) {
        ok = false;
        break;
      }
    }
    if (ok) {
      achados.push({ inicio: tokens[i].inicio, fim: tokens[i + sequencia.length - 1].fim });
      i += sequencia.length - 1;
    }
  }
  return achados;
}

function contemTermoChat(texto, termo) {
  const seq = normalizarListaChat(termo).split(' ').filter(Boolean);
  return localizarSequenciaChat(texto, seq).length > 0;
}

function substituirTermoChat(texto, termo, substituto) {
  const seq = normalizarListaChat(termo).split(' ').filter(Boolean);
  const achados = localizarSequenciaChat(texto, seq);
  if (achados.length === 0) return null;
  let resultado = '';
  let cursor = 0;
  for (const achado of achados) {
    resultado += texto.slice(cursor, achado.inicio) + substituto;
    cursor = achado.fim;
  }
  return resultado + texto.slice(cursor);
}

function listaUnicaChat(valores, limite) {
  const vistos = new Set();
  const saida = [];
  for (const valor of valores) {
    const texto = String(valor ?? '').trim().replace(/\s+/g, ' ');
    if (!texto) continue;
    const chave = normalizarListaChat(texto);
    if (!chave || vistos.has(chave)) continue;
    vistos.add(chave);
    saida.push(texto);
    if (saida.length >= limite) break;
  }
  return saida;
}

function gerarAliasesChat(texto, sinonimos) {
  const base = String(texto ?? '').trim();
  if (!base) return [];
  const out = [];
  const normalizado = normalizarListaChat(base);
  const definicao = /^(o que e|o que sao|o que significa|quem e|como funciona|para que serve)\b/.test(normalizado);
  if (definicao) {
    const assunto = normalizado
      .replace(/^(o que e|o que sao|o que significa|quem e|como funciona|para que serve)\s+/, '')
      .replace(/^(o|a|os|as|um|uma)\s+/, '')
      .trim();
    if (assunto) {
      out.push(assunto);
      out.push(`O que é ${assunto}`);
    }
  }
  for (const [termo, lista] of Object.entries(sinonimos)) {
    const termoNorm = normalizarListaChat(termo);
    if (!termoNorm || !contemTermoChat(base, termoNorm)) continue;
    for (const sinonimo of lista || []) {
      const variante = substituirTermoChat(base, termoNorm, sinonimo);
      if (variante && variante !== base) out.push(variante);
      if (definicao) out.push(`O que é ${sinonimo}`);
    }
  }
  return listaUnicaChat(out, LIMITE_ALIASES_CHAT);
}

function gerarKeywordsChat(texto, sinonimos, extras = []) {
  const candidatos = [
    ...TERMOS_PRODUTO_CHAT,
    ...Object.keys(sinonimos),
    ...Object.values(sinonimos).flat(),
    ...extras,
  ];
  const encontrados = [];
  for (const termo of candidatos) {
    if (contemTermoChat(texto, termo)) encontrados.push(termo);
  }
  return listaUnicaChat(encontrados, LIMITE_KEYWORDS_CHAT);
}

export function montarBaseChat(db, { agora = new Date() } = {}) {
  const sinonimos = montarSinonimosMotorChat(db);
  const grupos = listarFaqPublico(db, { destino: 'blog', site: 'blog' });
  const qa = [];
  for (const grupo of grupos) {
    for (const item of grupo.perguntas) {
      const answer = item.resposta;
      let keywords = gerarKeywordsChat(answer, sinonimos);
      if (keywords.length === 0) {
        keywords = listaUnicaChat(tokenize(item.pergunta).filter((t) => t.length >= 2), LIMITE_KEYWORDS_CHAT);
      }
      qa.push({
        id: `faq-${item.id}`,
        question: item.pergunta,
        aliases: gerarAliasesChat(item.pergunta, sinonimos),
        keywords,
        answer,
        topic: grupo.nome,
        links: extrairLinksFaqChat(answer),
      });
    }
  }
  const artigos = listarPublicos(db, {}, agora).filter(
    (artigo) => artigo.incluir_no_chat !== false && Number(artigo.incluir_no_chat) !== 0,
  );
  const documents = artigos
    .map((artigo) => {
      const title = String(artigo.titulo ?? '').trim();
      const text = String(artigo.conteudo_md ?? artigo.conteudo ?? '').trim();
      let keywords = gerarKeywordsChat(`${title} ${text}`, sinonimos, tokenize(title).filter((t) => t.length >= 3));
      if (keywords.length === 0) keywords = listaUnicaChat(tokenize(title).filter((t) => t.length >= 3), LIMITE_KEYWORDS_CHAT);
      return {
        id: `artigo-${artigo.id ?? title}`,
        title,
        aliases: gerarAliasesChat(title, sinonimos),
        keywords,
        text,
      };
    })
    .filter((doc) => doc.title && doc.text);
  return { qa, documents };
}

const COOLDOWN_CHAT = Object.freeze({
  quotaSemEsperaMs: 15 * 60 * 1000,
  modeloIndisponivelMs: 24 * 60 * 60 * 1000,
  grupoMs: 15 * 60 * 1000,
  temporarioMs: 60 * 1000,
});

function candidatosChat(config) {
  const lista = Array.isArray(config.chatModelCandidates) ? config.chatModelCandidates : [];
  const candidatos = [];
  const vistos = new Set();
  for (const bruto of lista) {
    if (!bruto || typeof bruto !== 'object') continue;
    const modelo = String(bruto.modelo ?? bruto.model ?? '').trim();
    if (!modelo) continue;
    const grupoNumero = Number(bruto.grupo);
    const grupo = Number.isInteger(grupoNumero) && grupoNumero > 0 ? grupoNumero : 1;
    const provedor = String(bruto.provedor ?? bruto.provider ?? '').trim();
    const baseUrl = String(bruto.baseUrl ?? '').trim();
    const apiKey = String(bruto.apiKey ?? bruto.key ?? '');
    const chave = `${provedor.toLowerCase()}|${baseUrl}|${modelo.toLowerCase()}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    candidatos.push({ grupo, provedor, baseUrl, modelo, apiKey });
  }
  if (candidatos.length > 0) return candidatos;

  const nomes = Array.isArray(config.chatModelNames) && config.chatModelNames.length > 0
    ? config.chatModelNames.map((valor) => String(valor ?? '').trim()).filter(Boolean)
    : (String(config.chatModelName ?? '').trim() ? [String(config.chatModelName).trim()] : []);
  const legado = {
    grupo: 1,
    provedor: String(config.chatModelProvider ?? '').trim(),
    baseUrl: String(config.chatModelBaseUrl ?? '').trim(),
    apiKey: String(config.chatModelApiKey ?? ''),
  };
  if (nomes.length > 0) {
    const saida = [];
    for (const modelo of nomes) {
      const chave = `${legado.provedor.toLowerCase()}|${legado.baseUrl}|${modelo.toLowerCase()}`;
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      saida.push({ ...legado, modelo });
    }
    if (saida.length > 0) return saida;
  }
  return [{ ...legado, modelo: '' }];
}

function provedorEhOpenCodeChat(provedor) {
  return ['opencode-go', 'opencodego', 'opencode'].includes(String(provedor ?? '').toLowerCase());
}

function sessaoOpenCodeChat(config) {
  const configurada = String(config.chatOpenCodeSession ?? '').trim();
  if (configurada) return configurada;
  return crypto
    .createHash('sha256')
    .update(`aideblog-chat:${String(config.siteUrl || 'aideblog')}`)
    .digest('hex')
    .slice(0, 32);
}

function montarConfigModeloChat(config, candidato, sessaoOpenCode) {
  const headers = {};
  if (provedorEhOpenCodeChat(candidato.provedor)) {
    headers['x-opencode-session'] = sessaoOpenCode;
  }
  return {
    provider: candidato.provedor || undefined,
    model: candidato.modelo || '',
    apiKey: candidato.apiKey || '',
    baseUrl: candidato.baseUrl || undefined,
    timeoutMs: Math.max(1000, Number(config.chatModelTimeoutMs) || 30000),
    maxTokens: 700,
    temperature: 0.1,
    ...(Object.keys(headers).length > 0 ? { headers } : {}),
  };
}

function assinaturaConfiguracaoChat(config, candidatos, synonyms, sessaoOpenCode) {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify({
      synonyms,
      termos: TERMOS_PRODUTO_CHAT,
      termContext: TERMO_CONTEXTO_CHAT,
      writingRules: REGRAS_REDACAO_CHAT,
      contato: CONTATO_CHAT,
      retrieval: { ...RETRIEVAL_CHAT },
      timeoutMs: Math.max(1000, Number(config.chatModelTimeoutMs) || 30000),
      openCodeSession: sessaoOpenCode,
      candidatos: candidatos.map((c) => ({
        grupo: c.grupo,
        provedor: c.provedor,
        baseUrl: c.baseUrl,
        modelo: c.modelo,
        apiKeyHash: crypto.createHash('sha256').update(String(c.apiKey || '')).digest('hex'),
      })),
    }))
    .digest('hex');
}

function assinaturaBaseChat(base) {
  return crypto.createHash('sha256').update(JSON.stringify(base)).digest('hex');
}

function ajustarRespostaTruncadaChat(texto) {
  let valor = String(texto ?? '').trim();
  if (!valor) return valor;
  const fimValido = /[.!?…]["')\]]?$/;
  const ultimaFrase = (trecho) => {
    const fins = [...trecho.matchAll(/[.!?](?=\s|$)/g)];
    if (fins.length === 0) return '';
    const ultimo = fins[fins.length - 1];
    return trecho.slice(0, ultimo.index + 1).trim();
  };
  if (!fimValido.test(valor)) {
    const completa = ultimaFrase(valor);
    if (completa) {
      valor = completa;
    } else {
      let semUltimaPalavra = valor.replace(/\s+\S*$/, '').trim();
      const paradasFim = /\s+(de|da|do|das|dos|e|ou|para|com|sem|em|no|na|que|um|uma|o|a)$/i;
      if (paradasFim.test(semUltimaPalavra)) {
        semUltimaPalavra = semUltimaPalavra.replace(paradasFim, '').trim();
      }
      valor = `${semUltimaPalavra || valor}.`;
    }
  }
  return valor;
}

function respostaComJsonChat(resposta, dados) {
  return {
    ...resposta,
    ok: resposta.ok,
    status: resposta.status,
    headers: resposta.headers,
    json: async () => dados,
    text: async () => JSON.stringify(dados),
  };
}

function fetchComRespostaCompletaChat(fetchImpl) {
  return async function fetchAjustado(url, options) {
    const resposta = await fetchImpl(url, options);
    if (!resposta || typeof resposta !== 'object' || typeof resposta.json !== 'function') {
      return resposta;
    }
    let dados = null;
    let reconstruir = false;
    try {
      if (typeof resposta.clone === 'function') {
        dados = await resposta.clone().json();
      } else {
        dados = await resposta.json();
        reconstruir = true;
      }
    } catch {
      return resposta;
    }
    const escolha = dados && Array.isArray(dados.choices) ? dados.choices[0] : null;
    const conteudo = escolha?.message?.content;
    if (typeof conteudo !== 'string') {
      return reconstruir ? respostaComJsonChat(resposta, dados) : resposta;
    }
    const ajustado = escolha.finish_reason === 'length'
      ? ajustarRespostaTruncadaChat(conteudo)
      : conteudo;
    if (ajustado === conteudo) {
      return reconstruir ? respostaComJsonChat(resposta, dados) : resposta;
    }
    escolha.message.content = ajustado;
    if (reconstruir || typeof Response !== 'function') {
      return respostaComJsonChat(resposta, dados);
    }
    return new Response(JSON.stringify(dados), {
      status: resposta.status,
      statusText: resposta.statusText,
      headers: resposta.headers,
    });
  };
}

function criarRegistroMotorChat({ base, config, candidato, indice, posicaoGrupo, baseAssinatura, synonyms, fetchImpl, sessaoOpenCode }) {
  const motor = createRagMotor({
    base,
    terms: { product: [...TERMOS_PRODUTO_CHAT] },
    synonyms,
    termContext: TERMO_CONTEXTO_CHAT,
    writingRules: [...REGRAS_REDACAO_CHAT],
    contact: { ...CONTATO_CHAT },
    retrieval: { ...RETRIEVAL_CHAT },
    model: montarConfigModeloChat(config, candidato, sessaoOpenCode),
    fetch: fetchComRespostaCompletaChat(fetchImpl),
  });
  return {
    indice,
    grupo: candidato.grupo,
    posicaoGrupo,
    chaveCandidato: `${candidato.grupo}|${candidato.provedor.toLowerCase()}|${candidato.baseUrl}|${candidato.modelo.toLowerCase()}`,
    provedor: candidato.provedor,
    baseUrl: candidato.baseUrl,
    modelo: candidato.modelo,
    motor,
    baseAssinatura,
    avisosVistos: new Set(),
  };
}

function criarObservadorDiretoChat({ base, synonyms, fetchImpl }) {
  return {
    motor: createRagMotor({
      base,
      terms: { product: [...TERMOS_PRODUTO_CHAT] },
      synonyms,
      termContext: TERMO_CONTEXTO_CHAT,
      writingRules: [...REGRAS_REDACAO_CHAT],
      contact: { ...CONTATO_CHAT },
      retrieval: { ...RETRIEVAL_CHAT },
      fetch: fetchImpl,
    }),
    baseAssinatura: assinaturaBaseChat(base),
    avisosVistos: new Set(),
  };
}

function montarEntradaChat({
  base,
  topicosQa,
  motores,
  observador,
  configAssinatura,
  baseAssinatura,
  fetchImpl,
  cooldowns = new Map(),
  grupoCooldowns = new Map(),
}) {
  return {
    motor: motores[0]?.motor || null,
    motores,
    observador,
    configAssinatura,
    baseAssinatura,
    fetchImpl,
    topicosQa,
    base,
    cooldowns,
    grupoCooldowns,
  };
}

export function obterMotorChat({ db, config, agora = new Date(), fetchImpl = fetch }) {
  const base = montarBaseChat(db, { agora });
  const synonyms = montarSinonimosMotorChat(db);
  const candidatos = candidatosChat(config);
  const sessaoOpenCode = sessaoOpenCodeChat(config);
  const configAssinatura = assinaturaConfiguracaoChat(config, candidatos, synonyms, sessaoOpenCode);
  const baseAssinatura = assinaturaBaseChat(base);
  const topicosQa = [...new Set(base.qa.map((item) => item.topic).filter(Boolean))];
  const atual = cacheChatPorBanco.get(db);
  if (atual && atual.fetchImpl === fetchImpl && atual.configAssinatura === configAssinatura) {
    if (atual.baseAssinatura === baseAssinatura) return atual;
    let algumFalhou = false;
    const motoresAtualizados = atual.motores.map((registro) => {
      if (registro.baseAssinatura === baseAssinatura) return registro;
      try {
        registro.motor.updateBase(base);
        return { ...registro, baseAssinatura, avisosVistos: new Set() };
      } catch (erro) {
        algumFalhou = true;
        console.warn(
          `Falha ao preparar a nova base do ragmotor (grupo ${registro.grupo} modelo ${registro.posicaoGrupo}); mantendo a base anterior:`,
          erro?.name || 'erro',
        );
        return registro;
      }
    });
    let observadorAtualizado = atual.observador;
    if (!algumFalhou && observadorAtualizado && observadorAtualizado.baseAssinatura !== baseAssinatura) {
      try {
        observadorAtualizado.motor.updateBase(base);
        observadorAtualizado = {
          ...observadorAtualizado,
          baseAssinatura,
          avisosVistos: new Set(),
        };
      } catch (erro) {
        algumFalhou = true;
        console.warn(
          'Falha ao preparar a nova base do observador direto do ragmotor; mantendo a base anterior:',
          erro?.name || 'erro',
        );
      }
    }
    const atualizada = montarEntradaChat({
      base: algumFalhou ? atual.base : base,
      topicosQa: algumFalhou ? atual.topicosQa : topicosQa,
      motores: motoresAtualizados,
      observador: observadorAtualizado,
      configAssinatura,
      baseAssinatura: algumFalhou ? atual.baseAssinatura : baseAssinatura,
      fetchImpl,
      cooldowns: atual.cooldowns,
      grupoCooldowns: atual.grupoCooldowns,
    });
    cacheChatPorBanco.set(db, atualizada);
    return atualizada;
  }
  const contagemGrupo = new Map();
  const motores = candidatos.map((candidato, index) => {
    const posicaoGrupo = (contagemGrupo.get(candidato.grupo) || 0) + 1;
    contagemGrupo.set(candidato.grupo, posicaoGrupo);
    return criarRegistroMotorChat({
      base,
      config,
      candidato,
      indice: index + 1,
      posicaoGrupo,
      baseAssinatura,
      synonyms,
      fetchImpl,
      sessaoOpenCode,
    });
  });
  const observador = criarObservadorDiretoChat({ base, synonyms, fetchImpl });
  const entrada = montarEntradaChat({
    base,
    topicosQa,
    motores,
    observador,
    configAssinatura,
    baseAssinatura,
    fetchImpl,
  });
  cacheChatPorBanco.set(db, entrada);
  return entrada;
}

function registrarAvisosMotor(resultado, entrada) {
  for (const aviso of resultado?.warnings ?? []) {
    const chave = JSON.stringify(aviso);
    if (entrada?.avisosVistos?.has(chave)) continue;
    entrada?.avisosVistos?.add(chave);
    console.warn(
      'Aviso do ragmotor no chat:',
      aviso?.type || 'aviso',
      aviso?.term || '',
      aviso?.message || '',
    );
  }
}

function tokensResumoChat(texto) {
  return tokenize(String(texto ?? '')).filter((token) => token.length >= 3);
}

function filtrarTopicosSemPerguntadoChat(topicos, pergunta) {
  const tokensPergunta = new Set(tokensResumoChat(pergunta));
  const unicos = [...new Set((topicos || []).map((t) => String(t ?? '').trim()).filter(Boolean))];
  if (tokensPergunta.size === 0) return unicos.slice(0, 3);
  const filtrados = unicos.filter(
    (topico) => !tokensResumoChat(topico).some((token) => tokensPergunta.has(token)),
  );
  return (filtrados.length > 0 ? filtrados : unicos).slice(0, 3);
}

function filtrarOpcoesPerguntadasChat(options, pergunta) {
  const tokensPergunta = new Set(tokensResumoChat(pergunta));
  const unicos = [...new Set((options || []).map((o) => String(o ?? '').trim()).filter(Boolean))];
  const filtrados = unicos.filter((option) => {
    const tokens = tokensResumoChat(option);
    return tokens.length === 0 || !tokens.every((token) => tokensPergunta.has(token));
  });
  return (filtrados.length > 0 ? filtrados : unicos).slice(0, 3);
}

function formatarListaChat(itens) {
  const lista = [...new Set(itens.filter(Boolean))];
  if (lista.length === 0) return '';
  if (lista.length === 1) return lista[0];
  if (lista.length === 2) return `${lista[0]} ou ${lista[1]}`;
  return `${lista.slice(0, -1).join(', ')} ou ${lista[lista.length - 1]}`;
}

function montarSaidaSemRespostaChat(resultado, pergunta, topicosDisponiveis) {
  const opcoes = filtrarOpcoesPerguntadasChat(resultado.options, pergunta);
  const topicos = filtrarTopicosSemPerguntadoChat(
    resultado.topics?.length ? resultado.topics : topicosDisponiveis,
    pergunta,
  );
  const vizinhas = Array.isArray(resultado.nearbyQuestions)
    ? resultado.nearbyQuestions.map((q) => String(q ?? '').trim()).filter(Boolean)
    : [];
  const contatoBruto = resultado.contact && typeof resultado.contact === 'object'
    ? resultado.contact
    : CONTATO_CHAT;
  const contatoNome = String(contatoBruto.name ?? contatoBruto.nome ?? CONTATO_CHAT.name).trim() || CONTATO_CHAT.name;
  const contatoEndereco = String(contatoBruto.address ?? contatoBruto.url ?? CONTATO_CHAT.address).trim();
  const partes = ['Desculpe, infelizmente ainda não tenho essa informação.'];
  if (opcoes.length > 0) {
    partes.push(`Por acaso você não estava se referindo a ${formatarListaChat(opcoes)}?`);
  }
  if (topicos.length > 0) {
    partes.push(`Posso ajudar com temas como: ${topicos.join(', ')}.`);
  }
  if (vizinhas.length > 0) {
    partes.push(`Talvez você queira perguntar: "${vizinhas[0]}".`);
  }
  if (contatoEndereco) {
    partes.push(`Se precisar, fale com a equipe pela ${contatoNome}.`);
  }
  const links = Array.isArray(resultado.links) ? [...resultado.links] : [];
  if (contatoEndereco && !links.some((l) => l && l.address === contatoEndereco)) {
    links.push({ name: contatoNome, address: contatoEndereco });
  }
  return { text: partes.join('\n\n'), partes, links };
}

function resumoTemaResultadoChat(resultado) {
  const item = Array.isArray(resultado.items) ? resultado.items[0] : null;
  return String(item?.topic ?? item?.title ?? item?.label ?? '').trim() || 'atendimento e contato';
}

function falhaChat(status, codigo, mensagem, campos = null, extras = null) {
  const erro = { codigo, mensagem };
  if (campos && Object.keys(campos).length > 0) erro.campos = campos;
  if (extras) Object.assign(erro, extras);
  return { ok: false, status, erro };
}

function erroMotorParaFalhaChat(erro) {
  const tipo = erro?.type || 'temporary';
  if (tipo === 'quota') {
    const bruto = erro?.retryAfterSeconds;
    const espera = bruto !== undefined && bruto !== null && Number.isFinite(Number(bruto))
      ? Math.max(1, Math.ceil(Number(bruto)))
      : null;
    const mensagem = 'O assistente está com bastante procura agora. Tente novamente em instantes ou pergunte algo que já está na base.';
    const extras = { tipo: 'quota', retryable: true };
    if (espera !== null) {
      extras.espera_segundos = espera;
      extras.retry_after_segundos = espera;
    }
    return falhaChat(429, 'limite_provedor', mensagem, null, extras);
  }
  if (tipo === 'configuration') {
    return falhaChat(
      503,
      'chat_indisponivel',
      'O chat com o assistente está indisponível no momento. Fale com a equipe pela página de Contato.',
      null,
      { tipo: 'configuration', retryable: false },
    );
  }
  return falhaChat(
    502,
    'assistente_indisponivel',
    'O assistente não conseguiu responder agora. Tente novamente em instantes ou fale com a equipe pela página de Contato.',
    null,
    { tipo: 'temporary', retryable: true },
  );
}

function registrarLog(db, { visitanteHash, resultado, trechos = 0, duracaoMs = 0, agora = new Date() }) {
  db.prepare(
    `INSERT INTO chat_logs (visitante_hash, criado_em, resultado, trechos_usados, duracao_ms)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(
    visitanteHash,
    iso(agora),
    resultado,
    Number(trechos) || 0,
    Math.max(0, Math.round(Number(duracaoMs) || 0)),
  );
}

function contarUsoNaJanela(db, visitanteHash, janelaInicioIso) {
  return Number(
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM chat_logs
         WHERE visitante_hash = ? AND criado_em >= ? AND resultado <> 'limite'`,
      )
      .get(visitanteHash, janelaInicioIso).n,
  );
}

function calcularEsperaSegundos(db, visitanteHash, janelaInicioIso, usados, limite, janelaMinutos, agora) {
  const registros = db
    .prepare(
      `SELECT criado_em FROM chat_logs
       WHERE visitante_hash = ? AND criado_em >= ? AND resultado <> 'limite'
       ORDER BY criado_em ASC, id ASC`,
    )
    .all(visitanteHash, janelaInicioIso);
  const indice = Math.max(0, usados - limite);
  const referencia = registros[indice]?.criado_em;
  if (!referencia) return Math.max(1, Math.round(janelaMinutos * 60));
  const agoraMs = (agora instanceof Date ? agora : new Date(agora)).getTime();
  const expiraEm = new Date(referencia).getTime() + janelaMinutos * 60000;
  return Math.max(1, Math.ceil((expiraEm - agoraMs) / 1000));
}


const PADROES_MODELO_INDISPONIVEL = [
  /model[_ -]?(?:not[_ -]?found|not[_ -]?available|not[_ -]?supported|deprecated|removed|retired|decommissioned|disabled|not[_ -]?included|no[_ -]?access)/i,
  /(?:unknown|invalid|unsupported|deprecated|removed|retired|decommissioned)[ _-]+model/i,
  /no such model/i,
  /modelo[^.;\n]{0,80}(?:n[aã]o encontrado|n[aã]o existe|n[aã]o (?:est[aá] )?inclu[ií]do|n[aã]o suportado|removido|descontinuado|desativado|sem acesso)/i,
  /(?:descontinuado|removido)[^.;\n]{0,80}modelo/i,
  /(?:model|modelo)[^.;\n]{0,80}(?:does not exist|deprecated|removed|retired|not included|not allowed|no access|does not have access|fora do cliente|only available|client only|dentro do cliente|exclusiv[oa].{0,30}cliente|only.{0,60}(?:client|cliente)|through.{0,60}(?:client|cliente))/i,
  /(?:fora do cliente|(?:s[oó]|somente|apenas)[^.;\n]{0,60}(?:cliente|client)|exclusiv[oa][^.;\n]{0,30}(?:cliente|client)|client only|only available.{0,30}client|(?:through|within|inside|dentro)[^.;\n]{0,60}(?:client|cliente))/i,
];

const PADROES_QUOTA_CONTA = [
  /(?:account|conta|billing|faturamento|cobran[cç]a|credit|cr[eé]dito|saldo|subscription|assinatura|organization|organiza[cç][aã]o|workspace)[^.;\n]{0,80}(?:quota|limit|limite|cota|exceed|excedeu|esgotad|insufficient|acabou|hard limit)/i,
  /(?:quota|limit|limite|cota)[^.;\n]{0,80}(?:account|conta|billing|faturamento|credit|cr[eé]dito|organization|organiza[cç][aã]o|workspace)/i,
  /insufficient[_ ]quota/i,
  /(?:limite|cota)[^.;\n]{0,60}(?:da conta|do provedor|provider|account)/i,
  /(?:provider|provedor)[ _-]+(?:quota|limit|limite|cota)/i,
  /(?:quota|limit|limite|cota)[ _-]+(?:da|do|of|from|for)[ _-]+(?:provider|provedor)/i,
];

function retryAfterSegundosErro(erro) {
  const bruto = erro?.retryAfterSeconds;
  if (bruto === undefined || bruto === null) return null;
  const numero = Number(bruto);
  if (!Number.isFinite(numero)) return null;
  return Math.max(0, Math.ceil(numero));
}

function erroEhQuotaDeContaOuProvedor(mensagem) {
  const texto = String(mensagem || '');
  return PADROES_QUOTA_CONTA.some((padrao) => padrao.test(texto));
}

function erroEhModeloIndisponivel(mensagem) {
  const texto = String(mensagem || '');
  if (/(?:provedor|provider)[^.;\n]{0,50}(?:desconhecid|unknown)/i.test(texto)) return false;
  return PADROES_MODELO_INDISPONIVEL.some((padrao) => padrao.test(texto));
}

function removerDiagnosticoChat(resultado) {
  if (!resultado || typeof resultado !== 'object' || !('diagnostics' in resultado)) return resultado;
  const { diagnostics, ...limpo } = resultado;
  void diagnostics;
  return limpo;
}

function bancoTemEvidenciaChat(diagnostics) {
  if (!diagnostics || typeof diagnostics !== 'object') return false;
  const candidatos = Array.isArray(diagnostics.topCandidates) ? diagnostics.topCandidates : [];
  const cobertura = Number(diagnostics.weightedCoverage);
  return candidatos.length > 0 && Number.isFinite(cobertura) && cobertura > 0;
}

function registrarTentativaChat(registro, resultado, { semRespostaComEvidencia = false } = {}) {
  const situacao = !resultado.ok
    ? `erro ${resultado.error?.type || 'temporary'}`
    : resultado.semResposta
      ? semRespostaComEvidencia
        ? 'sem_resposta_evidencia'
        : 'sem_resposta'
      : resultado.source === 'direct'
        ? 'direto'
        : 'respondido';
  console.info(`Chat: grupo ${registro.grupo} modelo ${registro.posicaoGrupo} - ${situacao}.`);
}

function cooldownAtivo(cooldown, agoraMs) {
  return Boolean(cooldown && cooldown.bloqueadoAte > agoraMs);
}

function detalheCooldownAtivo(cooldown, agoraMs) {
  const restanteSegundos = Math.max(1, Math.ceil((cooldown.bloqueadoAte - agoraMs) / 1000));
  return {
    tipo: cooldown.tipo,
    retryAfterSegundos: cooldown.retryAfterSegundos === null ? null : restanteSegundos,
  };
}

export async function gerarRespostaChat({
  db,
  config,
  mensagem,
  visitanteHash,
  agora = new Date(),
  fetchImpl = fetch,
  origemAtual = '',
  contextoPuro = null,
}) {
  const { texto, erros } = validarMensagemChat(mensagem, config.chatMaxPergunta || 500);
  if (Object.keys(erros).length > 0) {
    return falhaChat(422, 'dados_invalidos', 'Não foi possível enviar a pergunta. Corrija os campos indicados.', erros);
  }
  const contextoSanitizado = sanitizarContextoChat(contextoPuro);

  const janelaMinutos = Math.max(1, Number(config.chatJanelaMinutos) || 10);
  const janelaInicio = new Date(agora.getTime() - janelaMinutos * 60000).toISOString();
  const usados = contarUsoNaJanela(db, visitanteHash, janelaInicio);
  const limite = Math.max(1, Number(config.chatLimitePorVisitante) || 8);
  if (usados >= limite) {
    const esperaSegundos = calcularEsperaSegundos(
      db,
      visitanteHash,
      janelaInicio,
      usados,
      limite,
      janelaMinutos,
      agora,
    );
    registrarLog(db, { visitanteHash, resultado: 'limite', agora });
    return falhaChat(
      429,
      'limite_chat',
      `Você enviou muitas perguntas em pouco tempo. Limite: ${limite} ${limite === 1 ? 'pergunta' : 'perguntas'} a cada ${janelaMinutos} ${janelaMinutos === 1 ? 'minuto' : 'minutos'}. Espere ${formatarTempoEsperaChat(esperaSegundos)} para perguntar de novo.`,
      null,
      { espera_segundos: esperaSegundos, limite, janela_minutos: janelaMinutos },
    );
  }

  const inicio = Date.now();
  const agoraMs = (agora instanceof Date ? agora : new Date(agora)).getTime();
  const entrada = obterMotorChat({ db, config, agora, fetchImpl });
  const contextoMotor = montarContextoMotorChat(contextoSanitizado);
  const motores = entrada.motores?.length
    ? entrada.motores
    : [{ indice: 1, grupo: 1, posicaoGrupo: 1, chaveCandidato: '1|||', motor: entrada.motor, avisosVistos: new Set() }];
  let resultado = null;
  let menorEsperaQuota = null;
  let teveQuota = false;
  let erroInterno = false;
  const cooldownsAtivos = [];

  // Cooldown vencido é removido já na leitura, sem depender de reinício.
  const gruposComEsperaVencida = new Set();
  for (const [grupo, cooldown] of [...entrada.grupoCooldowns.entries()]) {
    if (!cooldownAtivo(cooldown, agoraMs)) {
      entrada.grupoCooldowns.delete(grupo);
      gruposComEsperaVencida.add(grupo);
    }
  }
  const planos = motores.map((registro) => {
    const cooldownCandidato = entrada.cooldowns.get(registro.chaveCandidato) || null;
    let candidatoVencido = false;
    if (cooldownCandidato && !cooldownAtivo(cooldownCandidato, agoraMs)) {
      entrada.cooldowns.delete(registro.chaveCandidato);
      candidatoVencido = true;
    }
    const candidatoRestante = cooldownAtivo(cooldownCandidato, agoraMs) ? cooldownCandidato : null;
    const grupoRestante = cooldownAtivo(entrada.grupoCooldowns.get(registro.grupo), agoraMs)
      ? entrada.grupoCooldowns.get(registro.grupo)
      : null;
    const detalhesAtivos = [grupoRestante, candidatoRestante].filter(Boolean);
    const bloqueadoAte = detalhesAtivos.length > 0
      ? Math.max(...detalhesAtivos.map((item) => item.bloqueadoAte))
      : 0;
    const ativo = bloqueadoAte > agoraMs;
    return {
      registro,
      ativo,
      bloqueadoAte,
      detalhesAtivos,
      vencidoNaLeitura: gruposComEsperaVencida.has(registro.grupo) || candidatoVencido,
      rechecavel: false,
    };
  });
  const temCandidatoDisponivel = planos.some((plano) => !plano.ativo);
  if (!temCandidatoDisponivel) {
    for (const plano of planos) {
      if (plano.ativo && plano.bloqueadoAte - agoraMs <= 30000) {
        plano.rechecavel = true;
      }
    }
  }

  const gruposBloqueadosNestaExecucao = new Set();
  for (const plano of planos) {
    const registro = plano.registro;
    if (gruposBloqueadosNestaExecucao.has(registro.grupo)) {
      console.info(
        `Chat: grupo ${registro.grupo} modelo ${registro.posicaoGrupo} - espera_ativa.`,
      );
      const cooldownGrupo = entrada.grupoCooldowns.get(registro.grupo);
      if (cooldownGrupo) cooldownsAtivos.push(detalheCooldownAtivo(cooldownGrupo, agoraMs));
      continue;
    }
    if (plano.ativo && !plano.rechecavel) {
      console.info(
        `Chat: grupo ${registro.grupo} modelo ${registro.posicaoGrupo} - espera_ativa.`,
      );
      const maisLongo = plano.detalhesAtivos.reduce((a, b) =>
        !a || (b && b.bloqueadoAte >= a.bloqueadoAte) ? b : a,
      null);
      if (maisLongo) cooldownsAtivos.push(detalheCooldownAtivo(maisLongo, agoraMs));
      continue;
    }
    const tentativaRechecada = plano.vencidoNaLeitura || plano.rechecavel;
    if (tentativaRechecada) {
      console.info(
        `Chat: grupo ${registro.grupo} modelo ${registro.posicaoGrupo} - espera_vencida_rechecada.`,
      );
    }
    let diagnostico = null;
    try {
      const bruto = await registro.motor.ask(texto, { context: contextoMotor });
      if (!bruto || typeof bruto !== 'object') {
        throw new TypeError('Resposta interna inválida do motor.');
      }
      diagnostico = bruto.diagnostics;
      resultado = removerDiagnosticoChat(bruto);
    } catch (erro) {
      erroInterno = true;
      console.error(
        `Chat: erro interno no grupo ${registro.grupo} modelo ${registro.posicaoGrupo}:`,
        erro?.name || 'erro',
      );
      resultado = { ok: false, error: { type: 'temporary' } };
      break;
    }
    registrarAvisosMotor(resultado, registro);
    const semRespostaComEvidencia = Boolean(
      resultado.ok && resultado.semResposta && bancoTemEvidenciaChat(diagnostico),
    );
    registrarTentativaChat(registro, resultado, { semRespostaComEvidencia });
    if (resultado.ok) {
      entrada.cooldowns.delete(registro.chaveCandidato);
      entrada.grupoCooldowns.delete(registro.grupo);
      if (tentativaRechecada) {
        console.info(
          `Chat: grupo ${registro.grupo} modelo ${registro.posicaoGrupo} - sucesso_pos_rechecagem.`,
        );
      }
      if (!semRespostaComEvidencia) break;
      continue;
    }
    const erro = resultado.error || { type: 'temporary' };
    const tipo = erro.type || 'temporary';
    const retryAfter = retryAfterSegundosErro(erro);
    if (tipo === 'quota') {
      teveQuota = true;
      if (retryAfter !== null) {
        menorEsperaQuota = menorEsperaQuota === null ? retryAfter : Math.min(menorEsperaQuota, retryAfter);
      }
      const cooldownMs = retryAfter !== null
        ? retryAfter * 1000
        : COOLDOWN_CHAT.quotaSemEsperaMs;
      const dadosCooldown = {
        bloqueadoAte: agoraMs + cooldownMs,
        tipo: 'quota',
        retryAfterSegundos: retryAfter,
      };
      if (erroEhQuotaDeContaOuProvedor(erro.message)) {
        entrada.grupoCooldowns.set(registro.grupo, dadosCooldown);
        gruposBloqueadosNestaExecucao.add(registro.grupo);
      } else {
        entrada.cooldowns.set(registro.chaveCandidato, dadosCooldown);
      }
      continue;
    }
    if (erroEhModeloIndisponivel(erro.message)) {
      entrada.cooldowns.set(registro.chaveCandidato, {
        bloqueadoAte: agoraMs + COOLDOWN_CHAT.modeloIndisponivelMs,
        tipo: tipo === 'configuration' ? 'configuration' : 'temporary',
        retryAfterSegundos: null,
      });
      continue;
    }
    if (tipo === 'configuration') {
      entrada.grupoCooldowns.set(registro.grupo, {
        bloqueadoAte: agoraMs + COOLDOWN_CHAT.grupoMs,
        tipo: 'configuration',
        retryAfterSegundos: null,
      });
      gruposBloqueadosNestaExecucao.add(registro.grupo);
      continue;
    }
    entrada.cooldowns.set(registro.chaveCandidato, {
      bloqueadoAte: agoraMs + COOLDOWN_CHAT.temporarioMs,
      tipo: 'temporary',
      retryAfterSegundos: null,
    });
  }
  if (erroInterno) {
    resultado = { ok: false, error: { type: 'temporary' } };
  } else if (!resultado) {
    if (entrada.observador?.motor) {
      try {
        const brutoDireto = await entrada.observador.motor.ask(texto, { context: contextoMotor });
        if (brutoDireto?.ok && brutoDireto.source === 'direct') {
          const direto = removerDiagnosticoChat(brutoDireto);
          registrarAvisosMotor(direto, entrada.observador);
          resultado = direto;
        }
      } catch {
        // Sem candidato disponível: o erro padronizado de indisponibilidade assume.
      }
    }
  }
  if (erroInterno) {
    resultado = { ok: false, error: { type: 'temporary' } };
  } else if (!resultado) {
    const ativosQuota = cooldownsAtivos.filter((item) => item.tipo === 'quota');
    if (ativosQuota.length > 0) {
      const esperas = ativosQuota
        .map((item) => item.retryAfterSegundos)
        .filter((valor) => valor !== null && Number.isFinite(Number(valor)))
        .map((valor) => Math.max(1, Math.ceil(Number(valor))));
      const espera = esperas.length > 0 ? Math.min(...esperas) : null;
      resultado = {
        ok: false,
        error: {
          type: 'quota',
          ...(espera !== null ? { retryAfterSeconds: espera } : {}),
        },
      };
    } else if (cooldownsAtivos.some((item) => item.tipo === 'configuration')) {
      resultado = { ok: false, error: { type: 'configuration' } };
    } else {
      resultado = { ok: false, error: { type: 'temporary' } };
    }
  } else if (!resultado.ok && teveQuota) {
    resultado = {
      ...resultado,
      error: {
        type: 'quota',
        ...(menorEsperaQuota !== null ? { retryAfterSeconds: menorEsperaQuota } : {}),
      },
    };
  }
  const topicoHint = resumoTemaResultadoChat(resultado);
  const nivelResumo = resultado.level || detectLevel(texto, contextoMotor, topicoHint);
  const contextoResumo = {
    nivel: nivelResumo,
    tema: topicoHint,
  };

  if (!resultado.ok) {
    registrarLog(db, {
      visitanteHash,
      resultado: 'erro_provedor',
      duracaoMs: Date.now() - inicio,
      agora,
    });
    return erroMotorParaFalhaChat(resultado.error);
  }

  if (resultado.semResposta) {
    registrarPerguntaSemRespostaChat(db, {
      pergunta: texto,
      agora,
      retencaoDias: config.chatRetencaoPerguntasDias,
      origem: 'blog',
    });
    registrarLog(db, {
      visitanteHash,
      resultado: 'sem_base',
      trechos: 0,
      duracaoMs: Date.now() - inicio,
      agora,
    });
    const semResposta = montarSaidaSemRespostaChat(resultado, texto, entrada.topicosQa);
    const opcoesSaida = { config, origemAtual };
    const saida = montarPartesRespostaChat(semResposta.text, semResposta.links, opcoesSaida);
    const partes = montarPartesDeTextosChat(semResposta.partes, semResposta.links, opcoesSaida);
    return {
      ok: true,
      resposta: saida.texto,
      semBase: true,
      semResposta: true,
      trechos: 0,
      segmentos: saida.segmentos,
      partes: partes.length > 0 ? partes : saida.partes,
      links: saida.links,
      fonte: 'none',
      contextoResumo,
    };
  }

  const itens = Array.isArray(resultado.items) ? resultado.items.length : 0;
  const trechos = itens || (resultado.source === 'model' ? 1 : 0);
  registrarLog(db, {
    visitanteHash,
    resultado: 'respondido',
    trechos,
    duracaoMs: Date.now() - inicio,
    agora,
  });
  const saida = montarPartesRespostaChat(resultado.text, resultado.links, {
    config,
    origemAtual,
  });
  return {
    ok: true,
    resposta: saida.texto,
    semBase: false,
    semResposta: false,
    trechos,
    segmentos: saida.segmentos,
    partes: saida.partes,
    links: saida.links,
    fonte: resultado.source || 'direct',
    contextoResumo,
  };
}
