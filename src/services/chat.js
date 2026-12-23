import crypto from 'node:crypto';
import { createRagMotor, detectLevel, tokenize } from 'ragmotor';
import { listarFaqPublico } from './faq.js';
import { listarPublicos } from './artigos.js';
import { listarSinonimosChat } from './sinonimos.js';
import { registrarPerguntaSemRespostaChat } from './perguntasSemResposta.js';
import { montarSegmentosRespostaChat } from '../lib/linksChat.js';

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

function nomesModelosChat(config) {
  const lista = Array.isArray(config.chatModelNames)
    ? config.chatModelNames.map((valor) => String(valor ?? '').trim()).filter(Boolean)
    : [];
  if (lista.length > 0) {
    const vistos = new Set();
    const modelos = [];
    for (const nome of lista) {
      const chave = nome.toLowerCase();
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      modelos.push(nome);
    }
    return modelos;
  }
  const unico = String(config.chatModelName ?? '').trim();
  return unico ? [unico] : [''];
}

function montarConfigModeloChat(config, modelName) {
  return {
    provider: config.chatModelProvider || undefined,
    model: modelName || '',
    apiKey: config.chatModelApiKey || '',
    baseUrl: config.chatModelBaseUrl || undefined,
    timeoutMs: Math.max(1000, Number(config.chatModelTimeoutMs) || 30000),
    maxTokens: 700,
    temperature: 0.1,
  };
}

function assinaturaConfiguracaoChat(config, models, synonyms) {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify({
      synonyms,
      termos: TERMOS_PRODUTO_CHAT,
      termContext: TERMO_CONTEXTO_CHAT,
      writingRules: REGRAS_REDACAO_CHAT,
      contato: CONTATO_CHAT,
      retrieval: { directMarginRatio: 1.02, directMarginDelta: 0.02 },
      provider: config.chatModelProvider || '',
      baseUrl: config.chatModelBaseUrl || '',
      timeoutMs: Math.max(1000, Number(config.chatModelTimeoutMs) || 30000),
      modelos: models,
      apiKeyHash: crypto
        .createHash('sha256')
        .update(String(config.chatModelApiKey || ''))
        .digest('hex'),
    }))
    .digest('hex');
}

function assinaturaBaseChat(base) {
  return crypto.createHash('sha256').update(JSON.stringify(base)).digest('hex');
}

function criarRegistroMotorChat({ base, config, modelName, indice, baseAssinatura, synonyms, fetchImpl }) {
  const motor = createRagMotor({
    base,
    terms: { product: [...TERMOS_PRODUTO_CHAT] },
    synonyms,
    termContext: TERMO_CONTEXTO_CHAT,
    writingRules: [...REGRAS_REDACAO_CHAT],
    contact: { ...CONTATO_CHAT },
    retrieval: { directMarginRatio: 1.02, directMarginDelta: 0.02 },
    model: montarConfigModeloChat(config, modelName),
    fetch: fetchImpl,
  });
  return {
    indice,
    nome: modelName,
    motor,
    baseAssinatura,
    avisosVistos: new Set(),
  };
}

function montarEntradaChat({ base, topicosQa, motores, configAssinatura, baseAssinatura, fetchImpl }) {
  return {
    motor: motores[0]?.motor || null,
    motores,
    configAssinatura,
    baseAssinatura,
    fetchImpl,
    topicosQa,
    base,
  };
}

export function obterMotorChat({ db, config, agora = new Date(), fetchImpl = fetch }) {
  const base = montarBaseChat(db, { agora });
  const synonyms = montarSinonimosMotorChat(db);
  const models = nomesModelosChat(config);
  const configAssinatura = assinaturaConfiguracaoChat(config, models, synonyms);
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
          `Falha ao preparar a nova base do ragmotor (modelo ${registro.indice}); mantendo a base anterior:`,
          erro?.name || 'erro',
        );
        return registro;
      }
    });
    const atualizada = montarEntradaChat({
      base: algumFalhou ? atual.base : base,
      topicosQa: algumFalhou ? atual.topicosQa : topicosQa,
      motores: motoresAtualizados,
      configAssinatura,
      baseAssinatura: algumFalhou ? atual.baseAssinatura : baseAssinatura,
      fetchImpl,
    });
    cacheChatPorBanco.set(db, atualizada);
    return atualizada;
  }
  const motores = models.map((modelName, index) =>
    criarRegistroMotorChat({
      base,
      config,
      modelName,
      indice: index + 1,
      baseAssinatura,
      synonyms,
      fetchImpl,
    }),
  );
  const entrada = montarEntradaChat({
    base,
    topicosQa,
    motores,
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
  const partes = ['Não sei essa informação, desculpa!'];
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
  return { text: partes.join(' '), links };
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
    const mensagem = espera !== null
      ? `O assistente atingiu o limite de uso do provedor agora. Espere ${formatarTempoEsperaChat(espera)} para perguntar de novo.`
      : 'O assistente atingiu o limite de uso do provedor agora. Tente novamente em instantes.';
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
  const entrada = obterMotorChat({ db, config, agora, fetchImpl });
  const contextoMotor = montarContextoMotorChat(contextoSanitizado);
  const motores = entrada.motores?.length
    ? entrada.motores
    : [{ indice: 1, motor: entrada.motor, avisosVistos: new Set() }];
  let resultado = null;
  let menorEsperaQuota = null;
  for (const registro of motores) {
    resultado = await registro.motor.ask(texto, { context: contextoMotor });
    registrarAvisosMotor(resultado, registro);
    if (motores.length > 1) {
      const situacao = !resultado.ok
        ? `erro ${resultado.error?.type || 'temporary'}`
        : resultado.semResposta
          ? 'sem_resposta'
          : resultado.source === 'direct'
            ? 'direto'
            : 'respondido';
      console.info(`Chat: modelo ${registro.indice} - ${situacao}.`);
    }
    if (resultado.ok) break;
    if (resultado.error?.type !== 'quota') break;
    const bruto = resultado.error?.retryAfterSeconds;
    const espera = bruto !== undefined && bruto !== null && Number.isFinite(Number(bruto))
      ? Math.max(0, Math.ceil(Number(bruto)))
      : null;
    if (espera !== null) {
      menorEsperaQuota = menorEsperaQuota === null ? espera : Math.min(menorEsperaQuota, espera);
    }
  }
  if (!resultado.ok && resultado.error?.type === 'quota') {
    const bruto = resultado.error?.retryAfterSeconds;
    const esperaUltimo = bruto !== undefined && bruto !== null && Number.isFinite(Number(bruto))
      ? Math.max(0, Math.ceil(Number(bruto)))
      : null;
    const esperaFinal = esperaUltimo !== null ? esperaUltimo : menorEsperaQuota;
    resultado = {
      ...resultado,
      error: {
        ...resultado.error,
        ...(esperaFinal !== null ? { retryAfterSeconds: esperaFinal } : {}),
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
    const saida = montarSegmentosRespostaChat(semResposta.text, semResposta.links, {
      config,
      origemAtual,
    });
    return {
      ok: true,
      resposta: saida.texto,
      semBase: true,
      semResposta: true,
      trechos: 0,
      segmentos: saida.segmentos,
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
  const saida = montarSegmentosRespostaChat(resultado.text, resultado.links, {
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
    links: saida.links,
    fonte: resultado.source || 'direct',
    contextoResumo,
  };
}
