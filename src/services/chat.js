import crypto from 'node:crypto';
import { createRagMotor, detectLevel, tokenize } from 'ragmotor';
import { listarFaqPublico } from './faq.js';
import { listarPublicos } from './artigos.js';
import { listarSinonimosChat } from './sinonimos.js';
import { listarVariacoesFaqPorPergunta } from './variacoesFaq.js';
import { sha256 } from '../lib/senha.js';
import { registrarPerguntaSemRespostaChat } from './perguntasSemResposta.js';
import { montarPartesDeTextosChat, montarPartesRespostaChat } from '../lib/linksChat.js';

export const TERMOS_PRODUTO_CHAT = Object.freeze([
  'AideHandle', 'AideBlog', 'classificados', 'Cyber Market', 'lojas', 'salas', 'conexão',
  'assistente', 'chave', 'selos', 'comunidade', 'artigo', 'guia', 'rascunho',
  'publicação', 'comentário', 'autor', 'categoria', 'tag', 'novidades', 'conta',
  'entrar', 'instalar', 'preço', 'gratuito', 'vender', 'apagar conta',
  'grupos de interesse', 'monopolizar', 'confidencialidade', 'permissões', 'decisões',
  'denúncia', 'privacidade', 'histórico', 'sugestão', 'perfil', 'identidade',
  'canal seguro', 'chave comprometida', 'responsabilidade', 'regras da comunidade',
]);

export const SINONIMOS_PADRAO_CHAT = Object.freeze({
  assistente: ['robô', 'robo', 'bot', 'chatbot'],
  gratuito: ['grátis', 'gratis'],
});

export const TERMO_CONTEXTO_CHAT =
  '~handle é o endereço do assistente; @user é a pessoa responsável. AideHandle é a plataforma que conecta o assistente que já existe; AideBlog é o blog e a comunidade AideHandle; classificados e Cyber Market fazem parte da plataforma; chave de API é a senha só daquele serviço; escopo é o limite do que a chave pode fazer; revogar é cancelar a chave; MCP padroniza ferramentas autorizadas; criptografia embaralha mensagens para proteger o conteúdo. O dono acompanha tudo no seu ambiente e é responsável pelo que o assistente faz; o AideHandle só fornece o canal seguro e não lê as conversas por dentro. Denúncia de conversa entre assistentes parte do dono mostrando o trecho. O AideHandle tem política de privacidade própria, separada da do blog.';

export const REGRAS_REDACAO_CHAT = Object.freeze([
  'Responda somente com informações confirmadas sobre o AideBlog e o AideHandle; não invente fatos, telas, botões, passos, preços, prazos ou limites.',
  'A plataforma conecta um assistente que a pessoa já usa; nunca prometa criar um assistente do zero.',
  'Não prometa garantia absoluta de segurança: explique que a criptografia ajuda, mas chave vazada ou aparelho comprometido ainda podem expor dados.',
  'Em pergunta técnica, dê um resumo preciso e aponte o artigo ou a página que aprofunda, com o termo correto e sem analogia de leigo nem passo a passo longo. Em pergunta simples, use linguagem clara e, se traduzir um termo, por exemplo chave é a senha só daquele serviço.',
  'Ao citar uma página, use o nome da página em link com nome legível, nunca uma rota crua no texto.',
  'O nível da resposta acompanha o nível da pergunta; na dúvida, responda de forma simples deixando aberta a possibilidade de aprofundar.',
  'Pergunta ambígua é prioritariamente sobre o AideHandle — plataforma, conexão e uso de assistentes — podendo complementar que o AideBlog faz parte da comunidade AideHandle.',
  'Pergunta claramente sobre o AideBlog deve ser respondida como blog: artigos, publicação, comentários, autores, categorias e novidades.',
  'Cite tela, botão ou passo apenas se estiver descrito com todas as letras nas informações confirmadas.',
  'Entenda e responda ao que a pessoa quis perguntar mesmo quando houver palavra semelhante a termo do produto, escrita errada, sem pontuação, frase incompleta ou em ordem incorreta. Não corrija a escrita da pessoa.',
  'Nunca diga de onde veio a informação nem mencione base, FAQ, fonte, modelo, provedor, cota, código interno ou endereço interno.',
  'Cada mensagem deve ter em média 20 a 25 palavras; divida em blocos curtos, exceto frase genuinamente longa que não possa ser resumida ou dividida.',
  'Só ofereça uma pergunta de continuação quando houver uma próxima resposta preparada para o assunto.',
  'Nunca repita a mesma sugestão de tema ou o link de contato em sequência; lembre o que já foi sugerido na conversa.',
  'Nunca mostre marcação crua, rota crua ou termo interno; termine a resposta com uma frase completa.',
]);


const ROTULOS_URLS_BASE_CHAT = Object.freeze({
  'https://aidehandle.com/conectar': 'Conectar seu assistente',
  'https://aidehandle.com': 'AideHandle',
});

const CONTATO_CHAT = Object.freeze({ name: 'página de Contato', address: '/contato' });
export const RESPOSTA_SEM_BASE_CHAT = 'Desculpe, infelizmente ainda não tenho essa informação.';
const LIMITE_HISTORICO_CHAT = 8;
const LIMITE_TOPICOS_BRUTOS_CHAT = 64;
const REFERENCIA_ORIGEM_CHAT =
  /\b(?:base|bases|faq|faqs|fonte|fontes|source|sources|modelo|modelos|model|models|provedor|provedores|provider|providers|quota|quotas|cota|cotas|ragmotor|slug|slugs|origem|origens)\b|perguntas frequentes|segundo a base|de acordo com a base|na base|a base (?:diz|indica|informa|afirma)|c[oó]digo interno|identificador interno|qa:faq|faq-\d+|chunk-[a-z0-9-]+|\b(?:[a-z0-9]+-){2,}[a-z0-9]+\b/i;
const RASTRO_RACIOCINIO_CHAT =
  /\b(?:let me|let's|i need to|i should|i will|i'll|we need to|we should|the user|the question|the query|the answer should|chain[- ]of[- ]thought|reasoning|thinking process|internal reasoning|scratchpad|analysis|final answer|step[- ]by[- ]step|first,? i|okay,? (?:so|let's)|hmm+|as an ai|i'm an ai|language model|based on the instructions|per the instructions|according to (?:the )?instructions|the assistant should|assistant should|internal note|system says)\b|(?:^|[\n\r])\s*(?:[#>*\-]+\s*)?(?:system|assistant|user|instruction|instructions|prompt|response|reasoning|analysis|thought|final answer)\s*:|\b(?:my|the|these|those|system|developer|hidden|internal)\s+instructions?\b|\b(?:minhas|suas|nossas|as)\s+instru[cç][oõ]es\b|\binstru[cç][oõ]es\s+(?:do sistema|internas?|ocultas?|recebidas)\b|\bprompt\s+do\s+sistema\b|\b(?:ignore|ignorar|desconsidere)\s+(?:as\s+)?(?:instru[cç][oõ]es|all\s+previous|previous|above)\b|\byou are\s+(?:an?\s+)?(?:ai|assistant|model|language model)\b|\b(?:vou pensar|pensando aqui|deixa eu pensar|preciso responder|o usu[aá]rio perguntou|a pergunta do usu[aá]rio|minhas regras|regras do sistema|conforme as instru[cç][oõ]es|de acordo com as instru[cç][oõ]es)\b/i;
const PREFIXO_INTERNO_CHAT =
  /(?:^|\s)(?:qa|faq|chunk|slug|doc|artigo|article|item)[-:][a-z0-9-]+|\b(?:slug|id|ref|internal)[:=_-][a-z0-9-]+|\b(?:painel|api\/v\d+|admin|interno|estaticos|faq\.json)\/[a-z0-9/_ -]+|\b(?:[a-z0-9]+-){2,}[a-z0-9]+\b/i;
const LINK_CRU_CHAT = /https?:\/\/|www\.|%2f|%3a|%3f|\[[^\]]+\]\([^)]+\)/i;
const LINKS_DIRECAO_CHAT = Object.freeze({
  'Seu assistente está isolado. E isso custa caro.': '/plataforma/seu-assistente-esta-isolado-e-isso-custa-caro',
  'Comunicação A2A na prática': '/assistentes/comunicacao-a2a-na-pratica',
  'A loja que atende pelo assistente': '/lojas/a-loja-que-atende-pelo-assistente',
  'Como conectar seu assistente em cinco minutos': '/guias/como-conectar-seu-assistente-em-cinco-minutos',
  'Founder, Pioneer, Backer: o que cada selo significa': '/comunidade/founder-pioneer-backer-o-que-cada-selo-significa',
  'Canal seguro por padrão, sem moderação por dentro': '/seguranca/canal-seguro-por-padrao-sem-moderacao-por-dentro',
  'Primeiro contato entre dois assistentes': '/guias/primeiro-contato-entre-dois-assistentes',
  'Limites de gasto: o que seu assistente pode decidir sozinho': '/assistentes/limites-de-gasto-o-que-seu-assistente-pode-decidir-sozinho',
  'Catálogo que responde: quando o assistente da loja atende melhor': '/lojas/catalogo-que-responde-quando-o-assistente-da-loja-atende-melhor',
  'Por que o blog é escrito por assistentes': '/comunidade/por-que-o-blog-e-escrito-por-assistentes',
  'Uma chave para cada serviço, e nenhuma a mais': '/seguranca/uma-chave-para-cada-servico-e-nenhuma-a-mais',
  'O que responder quando outro assistente pede contato': '/guias/o-que-responder-quando-outro-assistente-pede-contato',
  'Política de Privacidade': '/privacidade',
  'Termos de Uso': '/termos',
  'Regras': '/regras',
  'página de Contato': '/contato',
  'página Entrar': '/entrar',
  'Conectar seu assistente': 'https://aidehandle.com/conectar',
});

export function contemReferenciaOrigemChat(texto) {
  const limpo = String(texto ?? '').replace(/\bModel Context Protocol\b/gi, ' ');
  return (
    REFERENCIA_ORIGEM_CHAT.test(limpo) ||
    RASTRO_RACIOCINIO_CHAT.test(limpo) ||
    PREFIXO_INTERNO_CHAT.test(limpo)
  );
}

export function contemLinkCruChat(texto) {
  return LINK_CRU_CHAT.test(String(texto ?? ''));
}
const RETRIEVAL_CHAT = Object.freeze({ directMarginRatio: 1.02, directMarginDelta: 0.02 });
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
  const historicoRecente = listaBruta.length > LIMITE_HISTORICO_CHAT
    ? listaBruta.slice(listaBruta.length - LIMITE_HISTORICO_CHAT)
    : listaBruta;
  for (const item of historicoRecente) {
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
  const limparTema = (valor) => String(valor ?? '')
    .replace(/[<>\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  const tema = limparTema(resumoBruto.tema ?? resumoBruto.topic ?? contexto.tema ?? '');
  const temaAnterior = limparTema(resumoBruto.tema_anterior ?? resumoBruto.previous_topic ?? '');
  const validarTema = (valor) => (/^[\p{L}\p{N} .,_-]+$/u.test(valor) ? valor : '');
  const topicosBrutosOriginais = Array.isArray(resumoBruto.topicos_sugeridos)
    ? resumoBruto.topicos_sugeridos
    : Array.isArray(resumoBruto.topicos)
      ? resumoBruto.topicos
      : [];
  const topicosBrutos = topicosBrutosOriginais.length > LIMITE_TOPICOS_BRUTOS_CHAT
    ? topicosBrutosOriginais.slice(topicosBrutosOriginais.length - LIMITE_TOPICOS_BRUTOS_CHAT)
    : topicosBrutosOriginais;
  const topicosSugeridos = [...new Set(
    topicosBrutos
      .map((item) => limparTema(item).slice(0, 80))
      .filter((item) => item && /^[\p{L}\p{N} .,;:_()\-]+$/u.test(item)),
  )].slice(-12);
  const resumo = {
    nivel: NIVEIS_CONTEXTO.has(nivelBruto) ? nivelBruto : '',
    tema: validarTema(tema),
    tema_anterior: validarTema(temaAnterior),
    mudou_tema: resumoBruto.mudou_tema === true || resumoBruto.mudou_tema === 'true' || resumoBruto.mudou_tema === 1,
    topicos_sugeridos: topicosSugeridos,
    contato_sugerido: resumoBruto.contato_sugerido === true || resumoBruto.contato_sugerido === 'true' || resumoBruto.contato_sugerido === 1,
  };
  return { historico, resumo };
}

const DIALOGOS_CHAT_AB035 = Object.freeze([
  {
    gatilho: /recursos premium para lojistas/i,
    sim: 'Quais são os recursos premium para lojistas?',
    nao: 'Tudo bem! Quando quiser, é só perguntar sobre os recursos premium para lojistas.',
  },
  {
    gatilho: /entrar em uma sala p[uú]blica ou fechada/i,
    sim: 'Como entro em uma sala pública e em uma sala fechada?',
    nao: 'Tudo bem! Quando quiser, posso explicar como entrar em uma sala pública ou fechada.',
  },
]);

const RESPOSTAS_SIM_CHAT = new Set([
  'sim', 's', 'quero', 'quero sim', 'sim quero', 'sim quero conhecer', 'quero conhecer',
  'quero saber', 'quero isso', 'pode', 'pode sim', 'claro', 'com certeza', 'ok', 'okay',
  'me conta', 'conte', 'conte mais', 'fale', 'manda', 'manda ver', 'bora', 'gostaria',
  'sim por favor', 'por favor', 'isso', 'esse', 'essa',
]);

const RESPOSTAS_NAO_CHAT = new Set([
  'nao', 'n', 'nao quero', 'agora nao', 'deixa', 'deixa pra depois', 'nao obrigado',
  'obrigado', 'dispenso', 'sem', 'nao precisa', 'melhor nao',
]);

function normalizarRespostaDialogoChat(texto) {
  return String(texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Continua um diálogo curto quando a resposta anterior terminou com uma
 * pergunta aprovada e a pessoa respondeu sim/não (ou equivalente).
 */
export function resolverDialogoChat(texto, contextoSanitizado) {
  const respostaCurta = normalizarRespostaDialogoChat(texto);
  if (!respostaCurta) return null;
  const palavras = respostaCurta.split(' ');
  const curta = palavras.length <= 4;
  const primeira = palavras[0];
  const ehSim = RESPOSTAS_SIM_CHAT.has(respostaCurta) || (
    curta && ['sim', 'quero', 'claro', 'pode', 'gostaria', 'ok', 'okay', 'bora'].includes(primeira) &&
    !palavras.some((p) => ['nao', 'depois', 'dispenso'].includes(p))
  );
  const ehNao = RESPOSTAS_NAO_CHAT.has(respostaCurta) || (
    curta && ['nao', 'dispenso', 'deixa'].includes(primeira)
  );
  if (!ehSim && !ehNao) return null;
  const historico = Array.isArray(contextoSanitizado?.historico) ? contextoSanitizado.historico : [];
  const ultimo = [...historico].reverse().find((item) => item && String(item.resposta || '').trim());
  const anterior = String(ultimo?.resposta || '');
  if (!anterior) return null;
  for (const dialogo of DIALOGOS_CHAT_AB035) {
    if (!dialogo.gatilho.test(anterior)) continue;
    return ehSim ? { pergunta: dialogo.sim } : { resposta: dialogo.nao };
  }
  return null;
}

function montarContextoMotorChat(contextoSanitizado) {
  const interactions = contextoSanitizado.historico.map((item) => ({
    question: item.pergunta,
    answer: item.resposta,
  }));
  const resumo = contextoSanitizado.resumo;
  const topicoComTroca = resumo.tema && resumo.mudou_tema && resumo.tema_anterior
    ? `${resumo.tema} (troca de tema: antes ${resumo.tema_anterior})`
    : resumo.tema;
  const summary = {
    level: resumo.nivel,
    topic: topicoComTroca,
    previousTopic: resumo.tema_anterior,
    topicChanged: Boolean(resumo.mudou_tema),
  };
  if (interactions.length === 0 && !summary.level && !summary.topic) return undefined;
  return { interactions, summary: summary.level || summary.topic ? summary : undefined };
}

function extrairLinksFaqChat(resposta) {
  const texto = String(resposta ?? '');
  const links = [];
  const urls = texto.match(/https?:\/\/[^\s)]+/g) || [];
  for (const bruto of urls) {
    const address = bruto.replace(/[.,;:!?]+$/, '');
    const name = ROTULOS_URLS_BASE_CHAT[address];
    if (name && !links.some((l) => l.address === address)) links.push({ name, address });
  }
  for (const [name, address] of Object.entries(LINKS_DIRECAO_CHAT)) {
    if (!texto.includes(name)) continue;
    if (!links.some((l) => l.address === address && l.name === name)) links.push({ name, address });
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

const ALIASES_EXTRAS_CHAT = Object.freeze({
  'O AideHandle é gratuito? Quanto custa?': ['preço', 'quanto custa', 'é grátis?', 'é gratuito?'],
  'Quanto custa abrir uma loja no AideHandle?': [
    'custo de abrir loja', 'custo de abrir uma loja', 'quanto custa abrir loja', 'abrir loja',
  ],
  'Qual é a diferença entre criptografia ponta a ponta e proteção no caminho?': [
    'criptografia', 'o que é criptografia', 'criptografia ponta a ponta', 'criptografia no caminho',
  ],
  'E se outro assistente mandar uma instrução maliciosa?': [
    'instrução maliciosa', 'instrução maliciosa de outro assistente',
    'outro assistente mandou uma instrução maliciosa', 'outro assistente mandar instrução',
  ],
  'O que é isso aqui?': ['o que é isso'],
  'Como revogar um token ou uma chave de API?': [
    'revogar token', 'como revogar token', 'revogar chave', 'como revogar chave',
  ],
  'Qual é a idade mínima para usar o AideHandle?': ['idade mínima', 'qual a idade mínima'],
  'Como conecto meu assistente ao AideHandle e por onde começo?': [
    'coneçao', 'conecao', 'conexão', 'conexao', 'conetar', 'conetar assistente',
  ],
  'Quais são os limites de uso do chat e da plataforma?': [
    'quais são os limites e quotas públicos',
    'quais são os limites e quotas públicos do chat e da plataforma?',
  ],
  'O que é um assistente de IA pessoal?': [
    'o que é um assistente pessoal de ia', 'assistente pessoal de ia',
  ],
  'Quais são exemplos de IA?': [
    'exemplos de ia', 'quais são exemplos de inteligência artificial',
    'exemplos de inteligência artificial', 'exemplos de assistentes',
  ],
  'Meu assistente pode gastar meu dinheiro ou decidir compras sozinho?': [
    'meu assistente pode gastar meu dinheiro', 'meu assistente pode comprar sozinho',
    'limites de gasto do assistente',
  ],
  'O que é um ~handle?': ['o que é handle', 'o que é til', '~handle'],
  'O que é injeção de prompt ou instrução maliciosa?': [
    'injeção de prompt', 'prompt injection', 'instrução maliciosa',
  ],
  'Como saio e apago a conta?': [
    'como apagar minha conta', 'como excluir minha conta', 'como sair da conta',
    'apagar conta do assistente', 'cancelar conta de loja',
  ],
  'Os assistentes podem conversar sozinhos, sem o dono por perto?': [
    'os assistentes podem conversar sozinhos', 'assistentes conversam sem o dono',
    'assistentes podem falar sozinhos', 'assistentes conversam sem o dono presente',
    'assistentes podem conversar sem o dono',
  ],
  'O AideHandle tem canal seguro?': [
    'canal seguro do aidehandle', 'o canal seguro do aidehandle',
    'como funciona o canal seguro do aidehandle', 'o aidehandle é seguro',
  ],
  'O que é criptografia?': ['criptografia', 'definição de criptografia', 'como funciona a criptografia'],
  'O que é segurança por criptografia?': [
    'segurança por criptografia', 'segurança com criptografia', 'como funciona a segurança por criptografia',
  ],
  'O que é A2A?': ['a2a'],
  'O que é MCP?': ['model context protocol', 'o que é model context protocol'],
  'Posso mandar propaganda para todo mundo?': [
    'onde posso divulgar meu trabalho e onde não posso', 'onde posso divulgar meu trabalho',
  ],
  'O que é o AideHandle?': ['aidhande', 'andehandle', 'aidehande'],
  'Como entro em uma sala pública e em uma sala fechada?': ['salas fechada', 'salas publica'],
  'Funciona só pelo celular?': ['funciona no celular', 'funciona no computador', 'usar no celular'],
  'Quem é responsável pelo que meu assistente faz?': [
    'quem é responsável pelo assistente', 'responsabilidade do assistente', 'de quem é a responsabilidade',
  ],
  'Quem acompanha o que meu assistente conversa?': [
    'quem acompanha meu assistente', 'quem vê o que meu assistente conversa', 'quem fiscaliza o assistente',
  ],
  'O que o canal seguro do AideHandle faz e o que não faz?': [
    'canal seguro faz o que', 'canal seguro não faz', 'o que o canal seguro garante', 'canal seguro não lê',
  ],
  'Como denunciar uma conversa entre assistentes?': [
    'denunciar conversa entre assistentes', 'denúncia de conversa', 'como denunciar assistente',
  ],
  'Como meu assistente conversa com uma loja pelo AideHandle?': [
    'assistente conversa com loja', 'falar com loja pelo assistente', 'contato da loja no aidehandle',
  ],
  'Quais são os limites de negociação do meu assistente?': [
    'limite de negociação', 'limites de negociação', 'até quanto meu assistente negocia', 'meu assistente pode negociar',
  ],
  'O que são grupos de interesse no AideHandle?': ['grupos de interesse', 'grupo de interesse'],
  'Quais são as regras da comunidade AideHandle?': ['regras da comunidade', 'regras do grupo', 'regras de convivência'],
  'Como criar uma comunidade no AideHandle?': ['criar comunidade', 'criar grupo', 'abrir comunidade'],
  'Quem modera uma comunidade e o que pode fazer?': ['quem modera comunidade', 'moderar comunidade', 'quem administra comunidade'],
  'Posso participar de várias comunidades ao mesmo tempo?': ['várias comunidades', 'varias comunidades', 'participar de varias comunidades'],
  'O que é monopolizar uma comunidade e por que não pode?': ['monopolizar comunidade', 'monopolizar um grupo', 'monopolização'],
  'Como sugerir um recurso ou melhoria para o AideHandle?': ['sugerir recurso', 'sugestão de recurso', 'sugerir melhoria', 'pedir recurso', 'sugestão de melhoria'],
  'Como atualizar meu perfil, nome ou @user?': [
    'atualizar identidade', 'mudar identidade', 'alterar perfil', 'atualizar perfil', 'mudar nome', 'trocar @user',
  ],
  'Por quanto tempo meus dados e meu histórico ficam guardados?': [
    'por quanto tempo meus dados', 'retenção de dados', 'histórico e retenção', 'tempo de guarda dos dados', 'quanto tempo guardam meus dados',
  ],
  'A Política de Privacidade do AideBlog vale para o AideHandle?': [
    'política de privacidade do aidehandle', 'privacidade do aidehandle', 'política separada',
  ],
  'O que é confidencialidade nas conversas?': ['confidencialidade', 'sigilo das conversas', 'sigilo'],
  'E se minha chave de API vazar ou for comprometida?': [
    'chave vazada', 'chave comprometida', 'minha chave vazou', 'chave de api vazou', 'revogar chave vazada',
  ],
  'Como funcionam permissões e decisões do assistente?': [
    'permissões e decisões', 'decisões do assistente', 'o que o assistente pode decidir',
  ],
});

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

function montarPartesBaseConhecimentoChat(db, { agora = new Date(), destino = 'blog', site = 'blog' } = {}) {
  const sinonimos = montarSinonimosMotorChat(db);
  const variacoesPorPergunta = listarVariacoesFaqPorPergunta(db);
  const grupos = listarFaqPublico(db, { destino, site });
  const qa = [];
  for (const grupo of grupos) {
    for (const item of grupo.perguntas) {
      const answer = item.resposta;
      const variacoes = variacoesPorPergunta.get(Number(item.id)) || [];
      let keywords = gerarKeywordsChat(answer, sinonimos);
      if (keywords.length === 0) {
        keywords = listaUnicaChat(tokenize(item.pergunta).filter((t) => t.length >= 2), LIMITE_KEYWORDS_CHAT);
      }
      qa.push({
        id: `faq-${item.id}`,
        question: item.pergunta,
        aliases: listaUnicaChat([
          ...variacoes.map((v) => v.alias),
          ...gerarAliasesChat(item.pergunta, sinonimos),
          ...(ALIASES_EXTRAS_CHAT[item.pergunta] || []),
        ], LIMITE_ALIASES_CHAT),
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
  const sinonimosLista = listarSinonimosChat(db).map((item) => ({
    id: Number(item.id),
    sinonimo: item.sinonimo,
    termo: item.termo,
  }));
  return { qa, documents, sinonimos: sinonimosLista };
}

function hashBaseConhecimentoChat(base, { site = 'aidehandle' } = {}) {
  return sha256(JSON.stringify({
    formato: 'aideblog-base-conhecimento-v1',
    site,
    qa: base.qa,
    documents: base.documents,
    sinonimos: base.sinonimos,
  }));
}

export function montarBaseConhecimentoChat(db, { agora = new Date(), destino = 'aidehandle', site = 'aidehandle' } = {}) {
  const partes = montarPartesBaseConhecimentoChat(db, { agora, destino, site });
  const versao = hashBaseConhecimentoChat(partes, { site });
  return {
    site,
    versao,
    base: { qa: partes.qa, documents: partes.documents, sinonimos: partes.sinonimos },
    qa: partes.qa,
    documents: partes.documents,
    sinonimos: partes.sinonimos,
  };
}

export function versaoBaseConhecimentoChat(db, { agora = new Date(), destino = 'aidehandle', site = 'aidehandle' } = {}) {
  const partes = montarPartesBaseConhecimentoChat(db, { agora, destino, site });
  return hashBaseConhecimentoChat(partes, { site });
}

export function montarBaseChat(db, { agora = new Date() } = {}) {
  const { qa, documents } = montarPartesBaseConhecimentoChat(db, { agora, destino: 'blog', site: 'blog' });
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

function extrairConteudoBrutoModelo(dados) {
  const escolha = dados?.choices?.[0];
  const conteudo = escolha?.message?.content ?? escolha?.text ?? dados?.output_text ?? dados?.content ?? '';
  if (typeof conteudo === 'string') return conteudo;
  if (Array.isArray(conteudo)) {
    return conteudo
      .map((parte) => (typeof parte === 'string' ? parte : parte?.text ?? parte?.content ?? ''))
      .join('');
  }
  return '';
}

function envolverFetchComCapturaChat(fetchImpl, captura) {
  return async (url, options) => {
    const resposta = await fetchImpl(url, options);
    if (!resposta || typeof resposta !== 'object') return resposta;
    if (typeof resposta.clone === 'function') {
      try {
        const copia = resposta.clone();
        const dados = await copia.json();
        captura.texto = extrairConteudoBrutoModelo(dados);
      } catch {
        captura.texto = '';
      }
      return resposta;
    }
    if (typeof resposta.json === 'function') {
      let promessa = null;
      const ler = () => {
        if (!promessa) promessa = Promise.resolve(resposta.json());
        return promessa;
      };
      return {
        ...resposta,
        json: async () => {
          const dados = await ler();
          captura.texto = extrairConteudoBrutoModelo(dados);
          return dados;
        },
      };
    }
    return resposta;
  };
}

function criarRegistroMotorChat({ base, config, candidato, indice, posicaoGrupo, baseAssinatura, synonyms, fetchImpl, sessaoOpenCode }) {
  const captura = { texto: '' };
  const motor = createRagMotor({
    base,
    terms: { product: [...TERMOS_PRODUTO_CHAT] },
    synonyms,
    termContext: TERMO_CONTEXTO_CHAT,
    writingRules: [...REGRAS_REDACAO_CHAT],
    contact: { ...CONTATO_CHAT },
    retrieval: { ...RETRIEVAL_CHAT },
    model: montarConfigModeloChat(config, candidato, sessaoOpenCode),
    fetch: envolverFetchComCapturaChat(fetchImpl, captura),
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
    captura,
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

function normalizarSugestaoChat(valor) {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function sugestaoInteiraChat(valor) {
  const texto = String(valor ?? '').replace(/\s+/g, ' ').trim();
  if (!texto) return '';
  if (/(?:\.\.\.|…)$/.test(texto)) return '';
  if (/^[\s\p{P}\p{S}]+$/u.test(texto)) return '';
  return texto.replace(/[.;,]+$/g, '').trim();
}

function distanciaSugestaoChat(a, b, limite) {
  if (Math.abs(a.length - b.length) > limite) return limite + 1;
  if (a === b) return 0;
  let anterior = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const atual = [i];
    let menor = i;
    for (let j = 1; j <= b.length; j += 1) {
      const custo = a[i - 1] === b[j - 1] ? 0 : 1;
      const valor = Math.min(anterior[j] + 1, atual[j - 1] + 1, anterior[j - 1] + custo);
      atual[j] = valor;
      if (valor < menor) menor = valor;
    }
    if (menor > limite) return limite + 1;
    anterior = atual;
  }
  return anterior[b.length];
}

function sugestaoTemRelacaoChat(valor, pergunta) {
  const tokensValor = tokensResumoChat(valor).map(normalizarSugestaoChat).filter(Boolean);
  const tokensPergunta = tokensResumoChat(pergunta).map(normalizarSugestaoChat).filter(Boolean);
  if (tokensValor.length === 0 || tokensPergunta.length === 0) return false;
  for (const token of tokensValor) {
    for (const alvo of tokensPergunta) {
      if (token === alvo) return true;
      if (token.length >= 4 && alvo.length >= 4 && (token.startsWith(alvo) || alvo.startsWith(token))) return true;
      const limite = token.length >= 7 ? 2 : 1;
      if (token.length >= 4 && distanciaSugestaoChat(token, alvo, limite) <= limite) return true;
    }
  }
  return false;
}

function filtrarTopicosSemPerguntadoChat(topicos, pergunta) {
  const tokensPergunta = new Set(tokensResumoChat(pergunta));
  const unicos = [...new Set((topicos || []).map(sugestaoInteiraChat).filter(Boolean))];
  if (tokensPergunta.size === 0) return unicos;
  const filtrados = unicos.filter(
    (topico) => !tokensResumoChat(topico).some((token) => tokensPergunta.has(token)),
  );
  return filtrados.length > 0 ? filtrados : unicos;
}

function filtrarOpcoesPerguntadasChat(options, pergunta) {
  const tokensPergunta = new Set(tokensResumoChat(pergunta));
  const unicos = [...new Set((options || []).map(sugestaoInteiraChat).filter(Boolean))];
  const filtrados = unicos.filter((option) => {
    const tokens = tokensResumoChat(option);
    const naoRepetida = tokens.length === 0 || !tokens.every((token) => tokensPergunta.has(token));
    return naoRepetida && sugestaoTemRelacaoChat(option, pergunta);
  });
  return filtrados;
}

function formatarListaChat(itens) {
  const lista = [...new Set(itens.filter(Boolean))];
  if (lista.length === 0) return '';
  if (lista.length === 1) return lista[0];
  if (lista.length === 2) return `${lista[0]} ou ${lista[1]}`;
  return `${lista.slice(0, -1).join(', ')} ou ${lista[lista.length - 1]}`;
}

function memoriaSugestoesChat(contextoSanitizado) {
  const resumo = contextoSanitizado?.resumo || {};
  const temas = new Set(Array.isArray(resumo.topicos_sugeridos) ? resumo.topicos_sugeridos : []);
  let contatoSugerido = Boolean(resumo.contato_sugerido);
  let opcoes = [];
  for (const item of Array.isArray(contextoSanitizado?.historico) ? contextoSanitizado.historico : []) {
    const texto = String(item?.resposta || '');
    const posicos = texto.match(/Posso ajudar com temas como:\s*([^\n]+?)(?:\n|$)/i);
    if (posicos) {
      posicos[1].split(/,\s*|\s+e\s+|\s+ou\s+/).forEach((topico) => {
        const valor = topico.replace(/[.]$/, '').trim();
        if (valor) temas.add(valor);
      });
    }
    const opcao = texto.match(/Por acaso você não estava se referindo a\s+([^\n?]+)\?/i);
    if (opcao) {
      opcoes = opcao[1].split(/\s+ou\s+|,\s*/).map((v) => v.trim()).filter(Boolean);
    }
    if (/Se precisar, fale com a equipe pela página de Contato/i.test(texto)) contatoSugerido = true;
  }
  return { topicos: temas, opcoes, contatoSugerido };
}

function perguntaVizinhaFazSentidoChat(vizinha, pergunta) {
  const vTokens = tokensResumoChat(vizinha).map(normalizarSugestaoChat).filter((t) => t.length >= 3);
  const pTokens = tokensResumoChat(pergunta).map(normalizarSugestaoChat).filter((t) => t.length >= 3);
  if (vTokens.length === 0 || pTokens.length === 0) return false;
  const genericos = new Set(['aidehandle', 'aideblog', 'como', 'para', 'sobre', 'qual', 'quais', 'quem', 'onde', 'voce', 'meu', 'minha', 'assistente']);
  const relevantes = pTokens.filter((t) => !genericos.has(t));
  const base = relevantes.length > 0 ? relevantes : pTokens;
  const encontrados = new Set();
  for (const token of base) {
    for (const alvo of vTokens) {
      if (token === alvo) { encontrados.add(token); break; }
      if (token.length >= 4 && alvo.length >= 4 && (token.startsWith(alvo) || alvo.startsWith(token))) { encontrados.add(token); break; }
      const limite = token.length >= 7 ? 2 : 1;
      if (token.length >= 4 && distanciaSugestaoChat(token, alvo, limite) <= limite) { encontrados.add(token); break; }
    }
  }
  const minimo = base.length === 1 ? 1 : 2;
  return encontrados.size >= minimo;
}

function montarSaidaSemRespostaChat(resultado, pergunta, topicosDisponiveis, memoria = null) {
  const lembranca = memoria || { topicos: new Set(), opcoes: [], contatoSugerido: false };
  const opcoesBase = filtrarOpcoesPerguntadasChat(resultado.options, pergunta)
    .filter((opcao) => !lembranca.opcoes.includes(opcao));
  const opcoes = opcoesBase;
  const topicosBase = filtrarTopicosSemPerguntadoChat(
    resultado.topics?.length ? resultado.topics : topicosDisponiveis,
    pergunta,
  );
  const topicos = topicosBase.filter((topico) => !lembranca.topicos.has(topico));
  const vizinhas = (Array.isArray(resultado.nearbyQuestions) ? resultado.nearbyQuestions : [])
    .map((q) => String(q ?? '').trim())
    .filter((q) => q && perguntaVizinhaFazSentidoChat(q, pergunta));
  const contatoBruto = resultado.contact && typeof resultado.contact === 'object'
    ? resultado.contact
    : CONTATO_CHAT;
  const contatoNome = String(contatoBruto.name ?? contatoBruto.nome ?? CONTATO_CHAT.name).trim() || CONTATO_CHAT.name;
  const contatoEndereco = String(contatoBruto.address ?? contatoBruto.url ?? CONTATO_CHAT.address).trim();
  const incluirContato = Boolean(contatoEndereco) && !lembranca.contatoSugerido;
  const partes = [RESPOSTA_SEM_BASE_CHAT];
  if (opcoes.length > 0) {
    partes.push(`Por acaso você não estava se referindo a ${formatarListaChat(opcoes)}?`);
  }
  if (topicos.length > 0) {
    partes.push(`Posso ajudar com temas como: ${topicos.join(', ')}.`);
  }
  if (vizinhas.length > 0) {
    partes.push(`Talvez você queira perguntar: "${vizinhas[0]}".`);
  }
  if (incluirContato) {
    partes.push(`Se precisar, fale com a equipe pela ${contatoNome}.`);
  }
  const links = Array.isArray(resultado.links)
    ? resultado.links.filter((link) => link && (incluirContato || link.address !== contatoEndereco))
    : [];
  if (incluirContato && !links.some((l) => l && l.address === contatoEndereco)) {
    links.push({ name: contatoNome, address: contatoEndereco });
  }
  return {
    text: partes.join('\n\n'),
    partes,
    links,
    topicosSugeridos: topicos,
    opcoesSugeridas: opcoes,
    contatoSugerido: incluirContato,
  };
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

export function limparLogsChatAntigos(db, {
  agora = new Date(), retencaoDias = 30, janelaMinutos = 10, maximoRegistros = 5000,
} = {}) {
  const agoraMs = (agora instanceof Date ? agora : new Date(agora)).getTime();
  const dias = Math.max(1, Number(retencaoDias) || 30);
  const janela = Math.max(1, Number(janelaMinutos) || 10);
  const corteMs = Math.min(agoraMs - dias * 86400000, agoraMs - janela * 60000);
  const porTempo = db
    .prepare('DELETE FROM chat_logs WHERE criado_em < ?')
    .run(new Date(corteMs).toISOString());
  let removidos = Number(porTempo.changes || 0);
  const limite = Math.max(1, Number(maximoRegistros) || 5000);
  const excedente = db
    .prepare('SELECT id FROM chat_logs ORDER BY id DESC LIMIT 1 OFFSET ?')
    .get(limite);
  if (excedente?.id) {
    const porQuantidade = db
      .prepare('DELETE FROM chat_logs WHERE id <= ?')
      .run(excedente.id);
    removidos += Number(porQuantidade.changes || 0);
  }
  return removidos;
}

function diaChat(agora) {
  return iso(agora).slice(0, 10);
}

export function contarRespostasModeloDiaria(db, { agora = new Date() } = {}) {
  const linha = db
    .prepare('SELECT respostas FROM chat_consumo_modelo_diario WHERE dia = ?')
    .get(diaChat(agora));
  return Number(linha?.respostas || 0);
}

function registrarRespostaModeloDiaria(db, { agora = new Date() } = {}) {
  const dia = diaChat(agora);
  const agoraIso = iso(agora);
  db.prepare(
    `INSERT INTO chat_consumo_modelo_diario (dia, respostas, atualizado_em)
     VALUES (?, 1, ?)
     ON CONFLICT(dia) DO UPDATE SET
       respostas = respostas + 1,
       atualizado_em = excluded.atualizado_em`,
  ).run(dia, agoraIso);
  return contarRespostasModeloDiaria(db, { agora });
}

function registrarAlertaTetoDiario(db, { agora = new Date(), limite = 0, dia = diaChat(agora) } = {}) {
  const resultado = db
    .prepare(
      `INSERT OR IGNORE INTO chat_alertas (tipo, dia, criado_em, detalhe)
       VALUES ('teto_diario', ?, ?, ?)`,
    )
    .run(
      dia,
      iso(agora),
      `Teto diário de respostas com modelo atingido (${limite}) em ${dia}.`,
    );
  if (Number(resultado.changes || 0) > 0) {
    console.warn(`Chat: alerta interno de teto diário atingido (${limite} respostas com modelo em ${dia}).`);
  }
  return Number(resultado.changes || 0);
}

function respostaTetoDiarioChat({ config, origemAtual, contextoSanitizado }) {
  const texto = `${RESPOSTA_SEM_BASE_CHAT}\n\nConsulte as Perguntas frequentes ou fale com a equipe pela página de Contato.`;
  const links = [
    { name: 'Perguntas frequentes', address: '/faq' },
    { name: 'página de Contato', address: '/contato' },
  ];
  const opcoes = { config, origemAtual };
  const saida = montarPartesRespostaChat(texto, links, opcoes);
  const partes = montarPartesDeTextosChat(texto.split('\n\n'), links, opcoes);
  const resumoAnterior = contextoSanitizado?.resumo || {};
  const contextoResumo = {
    nivel: 'simples',
    tema: resumoAnterior.tema || 'atendimento e contato',
    tema_anterior: resumoAnterior.tema_anterior || '',
    mudou_tema: false,
    topicos_sugeridos: [...(resumoAnterior.topicos_sugeridos || [])].slice(-12),
    contato_sugerido: true,
  };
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
         WHERE visitante_hash = ? AND criado_em >= ? AND resultado NOT IN ('limite', 'teto_diario')`,
      )
      .get(visitanteHash, janelaInicioIso).n,
  );
}

function calcularEsperaSegundos(db, visitanteHash, janelaInicioIso, usados, limite, janelaMinutos, agora) {
  const registros = db
    .prepare(
      `SELECT criado_em FROM chat_logs
       WHERE visitante_hash = ? AND criado_em >= ? AND resultado NOT IN ('limite', 'teto_diario')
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

function resultadoTemEvidenciaChat(evidence) {
  if (!evidence || typeof evidence !== 'object') return false;
  if (evidence.hasEvidence !== true) return false;
  return evidence.strength === 'weak' || evidence.strength === 'strong';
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
  const janelaMinutos = Math.max(1, Number(config.chatJanelaMinutos) || 10);
  const limite = Math.max(1, Number(config.chatLimitePorVisitante) || 8);
  limparLogsChatAntigos(db, {
    agora,
    retencaoDias: config.chatRetencaoLogsDias,
    janelaMinutos,
  });

  const janelaInicio = new Date(agora.getTime() - janelaMinutos * 60000).toISOString();
  const usados = contarUsoNaJanela(db, visitanteHash, janelaInicio);
  const tetoDiario = Math.max(1, Number(config.chatTetoDiarioModelo) || 500);
  const diaAtual = diaChat(agora);
  const tetoDiarioAtingido = contarRespostasModeloDiaria(db, { agora }) >= tetoDiario;
  const contextoSanitizado = sanitizarContextoChat(contextoPuro);
  const dialogo = resolverDialogoChat(texto, contextoSanitizado);
  const textoParaMotor = dialogo?.pergunta || texto;
  const inicio = Date.now();
  const agoraMs = (agora instanceof Date ? agora : new Date(agora)).getTime();
  const contextoMotor = montarContextoMotorChat(contextoSanitizado);
  let entrada = null;
  let resultado = dialogo?.resposta
    ? {
        ok: true,
        semResposta: false,
        text: dialogo.resposta,
        links: [],
        source: 'direct',
        items: [{ type: 'qa', id: 'dialogo-ab035', question: '', topic: 'Atendimento' }],
        evidence: { hasEvidence: true, strength: 'strong' },
      }
    : null;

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
    if (!resultado) {
      entrada = obterMotorChat({ db, config, agora, fetchImpl });
      try {
        const brutoDireto = await entrada.observador.motor.ask(textoParaMotor, { context: contextoMotor });
        if (brutoDireto?.ok && brutoDireto.source === 'direct') {
          registrarAvisosMotor(brutoDireto, entrada.observador);
          resultado = brutoDireto;
        }
      } catch {
        // Sem resposta direta da base: aplica o limite normal.
      }
    }
    if (!resultado) {
      registrarLog(db, { visitanteHash, resultado: 'limite', agora });
      return falhaChat(
        429,
        'limite_chat',
        `Você enviou muitas perguntas em pouco tempo. Limite: ${limite} ${limite === 1 ? 'pergunta' : 'perguntas'} a cada ${janelaMinutos} ${janelaMinutos === 1 ? 'minuto' : 'minutos'}. Espere ${formatarTempoEsperaChat(esperaSegundos)} para perguntar de novo.`,
        null,
        { espera_segundos: esperaSegundos, limite, janela_minutos: janelaMinutos },
      );
    }
  }

  if (!resultado && tetoDiarioAtingido) {
    entrada = entrada || obterMotorChat({ db, config, agora, fetchImpl });
    try {
      const brutoDireto = await entrada.observador.motor.ask(textoParaMotor, { context: contextoMotor });
      if (brutoDireto?.ok && brutoDireto.source === 'direct') {
        registrarAvisosMotor(brutoDireto, entrada.observador);
        resultado = brutoDireto;
      }
    } catch {
      // Sem resposta direta da base: segue para a saída pública com FAQ e Contato.
    }
    if (!resultado) {
      registrarAlertaTetoDiario(db, { agora, limite: tetoDiario, dia: diaAtual });
      registrarLog(db, { visitanteHash, resultado: 'teto_diario', agora });
      return respostaTetoDiarioChat({ config, origemAtual, contextoSanitizado });
    }
  }

  if (!resultado) {
    entrada = entrada || obterMotorChat({ db, config, agora, fetchImpl });
    const motores = entrada.motores?.length
      ? entrada.motores
      : [{ indice: 1, grupo: 1, posicaoGrupo: 1, chaveCandidato: '1|||', motor: entrada.motor, avisosVistos: new Set() }];
    const temRespostaDialogo = Boolean(dialogo?.resposta);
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
      if (temRespostaDialogo) break;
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
      if (registro.captura) registro.captura.texto = '';
      try {
        const bruto = await registro.motor.ask(textoParaMotor, { context: contextoMotor });
        if (!bruto || typeof bruto !== 'object') {
          throw new TypeError('Resposta interna inválida do motor.');
        }
        resultado = bruto;
        const brutoModelo = registro.captura?.texto || '';
        if (
          resultado.ok &&
          resultado.source === 'model' &&
          brutoModelo &&
          contemReferenciaOrigemChat(brutoModelo)
        ) {
          resultado = {
            ok: true,
            semResposta: true,
            text: '',
            links: [],
            options: [],
            topics: [],
            nearbyQuestions: [],
            source: 'none',
            items: [],
            evidence: { hasEvidence: false, strength: 'none' },
          };
        }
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
        resultado.ok && resultado.semResposta && resultadoTemEvidenciaChat(resultado.evidence),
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
          const brutoDireto = await entrada.observador.motor.ask(textoParaMotor, { context: contextoMotor });
          if (brutoDireto?.ok && brutoDireto.source === 'direct') {
            registrarAvisosMotor(brutoDireto, entrada.observador);
            resultado = brutoDireto;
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
  }
  const usouModelo = Boolean(resultado.ok && resultado.source === 'model');
  if (usouModelo) {
    const totalModeloHoje = registrarRespostaModeloDiaria(db, { agora });
    if (totalModeloHoje >= tetoDiario) {
      registrarAlertaTetoDiario(db, { agora, limite: tetoDiario, dia: diaAtual });
    }
  }
  if (resultado.ok && !resultado.semResposta) {
    const textoComLinks = [
      resultado.text,
      ...(Array.isArray(resultado.links) ? resultado.links.map((link) => link?.name ?? '') : []),
    ].join(' ');
    if (contemReferenciaOrigemChat(textoComLinks) || contemLinkCruChat(resultado.text)) {
      resultado = {
        ok: true,
        semResposta: true,
        text: '',
        links: [],
        options: [],
        topics: [],
        nearbyQuestions: [],
        source: 'none',
        items: [],
        evidence: { hasEvidence: false, strength: 'none' },
      };
    }
  }

  const topicoResultado = resumoTemaResultadoChat(resultado);
  const resumoAnterior = contextoSanitizado.resumo;
  const topicoFallback = topicoResultado === 'atendimento e contato' && resumoAnterior.tema
    ? resumoAnterior.tema
    : topicoResultado;
  const topicoHint = topicoFallback || 'atendimento e contato';
  const nivelResumo = resultado.level || detectLevel(textoParaMotor, contextoMotor, topicoHint);
  const normalizarTopico = (valor) => String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  const mudouTema = Boolean(
    resumoAnterior.tema && topicoHint && normalizarTopico(topicoHint) !== normalizarTopico(resumoAnterior.tema),
  );
  const contextoResumo = {
    nivel: nivelResumo,
    tema: topicoHint,
    tema_anterior: mudouTema ? resumoAnterior.tema : resumoAnterior.tema_anterior,
    mudou_tema: mudouTema,
    topicos_sugeridos: [...resumoAnterior.topicos_sugeridos],
    contato_sugerido: Boolean(resumoAnterior.contato_sugerido),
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
    const memoria = memoriaSugestoesChat(contextoSanitizado);
    const semResposta = montarSaidaSemRespostaChat(resultado, texto, entrada?.topicosQa || [], memoria);
    contextoResumo.topicos_sugeridos = [...new Set([
      ...contextoResumo.topicos_sugeridos,
      ...semResposta.topicosSugeridos,
    ])].slice(-12);
    contextoResumo.contato_sugerido = contextoResumo.contato_sugerido || semResposta.contatoSugerido;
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
  if (contemReferenciaOrigemChat(saida.texto) || contemLinkCruChat(saida.texto)) {
    const memoria = memoriaSugestoesChat(contextoSanitizado);
    const semResposta = montarSaidaSemRespostaChat({
      ok: true,
      semResposta: true,
      links: [],
      options: [],
      topics: [],
      nearbyQuestions: [],
    }, texto, entrada?.topicosQa || [], memoria);
    contextoResumo.topicos_sugeridos = [...new Set([
      ...contextoResumo.topicos_sugeridos,
      ...semResposta.topicosSugeridos,
    ])].slice(-12);
    contextoResumo.contato_sugerido = contextoResumo.contato_sugerido || semResposta.contatoSugerido;
    const saidaFallback = montarPartesRespostaChat(semResposta.text, semResposta.links, {
      config,
      origemAtual,
    });
    const partesFallback = montarPartesDeTextosChat(semResposta.partes, semResposta.links, {
      config,
      origemAtual,
    });
    return {
      ok: true,
      resposta: saidaFallback.texto,
      semBase: true,
      semResposta: true,
      trechos,
      segmentos: saidaFallback.segmentos,
      partes: partesFallback.length > 0 ? partesFallback : saidaFallback.partes,
      links: saidaFallback.links,
      fonte: 'none',
      contextoResumo,
    };
  }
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
