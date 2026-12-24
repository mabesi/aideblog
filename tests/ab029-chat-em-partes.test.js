import test from 'node:test';
import assert from 'node:assert/strict';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { gerarRespostaChat } from '../src/services/chat.js';
import { montarPartesRespostaChat } from '../src/lib/linksChat.js';
import { sha256 } from '../src/lib/senha.js';

const AGORA = new Date('2026-12-23T12:00:00.000Z');
const FRASE_SEM_RESPOSTA = 'Desculpe, infelizmente ainda não tenho essa informação.';

function configComModelo(extras = {}) {
  return {
    chatModelProvider: 'openai',
    chatModelName: 'modelo-teste',
    chatModelApiKey: 'segredo_ab029',
    chatModelBaseUrl: 'http://provedor.fake/v1',
    chatModelTimeoutMs: 5000,
    chatMaxPergunta: 500,
    chatLimitePorVisitante: 50,
    chatJanelaMinutos: 10,
    chatRetencaoPerguntasDias: 90,
    ...extras,
  };
}

function fetchSemResposta() {
  return async () => ({
    ok: true,
    status: 200,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => ({ choices: [{ message: { content: 'SEM_RESPOSTA' }, finish_reason: 'stop' }] }),
  });
}

function textoDaParte(parte) {
  return (parte || []).map((s) => (s && typeof s.texto === 'string' ? s.texto : '')).join('');
}

test('AB-029: sem resposta com sugestão e temas chega em partes separadas na ordem aprovada, com Contato por último', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const r = await gerarRespostaChat({
      db: amb.db,
      config: configComModelo(),
      mensagem: 'como conecta o asistente',
      visitanteHash: sha256('ab029-parte-1'),
      agora: AGORA,
      fetchImpl: fetchSemResposta(),
    });
    assert.equal(r.ok, true);
    assert.equal(r.semBase, true);
    assert.equal(r.semResposta, true);
    assert.ok(r.resposta.startsWith(FRASE_SEM_RESPOSTA));
    assert.ok(Array.isArray(r.partes));
    assert.ok(r.partes.length >= 3);
    assert.equal(textoDaParte(r.partes[0]), FRASE_SEM_RESPOSTA);
    assert.match(textoDaParte(r.partes[1]), /^Por acaso você não estava se referindo a .+\?$/);
    assert.match(textoDaParte(r.partes[2]), /^Posso ajudar com temas como: .+\.$/);
    const ultima = r.partes[r.partes.length - 1];
    assert.equal(textoDaParte(ultima), 'Se precisar, fale com a equipe pela página de Contato.');
    assert.ok(ultima.some((s) => s.tipo === 'link' && s.texto === 'página de Contato' && s.url === '/contato'));
    assert.equal(r.segmentos.some((s) => s.tipo === 'link' && s.texto === 'página de Contato'), true);
    assert.doesNotMatch(r.resposta, /Não sei essa informação|limite do provedor|provedor|modelo|qa:faq-|ragmotor/i);
    assert.doesNotMatch(JSON.stringify(r.partes), /Não sei essa informação|limite do provedor|provedor|modelo|qa:faq-|ragmotor/i);
    assert.ok(!JSON.stringify(r).includes('segredo_ab029'));
  } finally {
    await amb.fechar();
  }
});

test('AB-029: resposta direta curta fica em uma única parte e resposta com link mantém link no nome da página', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const r = await gerarRespostaChat({
      db: amb.db,
      config: configComModelo(),
      mensagem: 'O que é IA?',
      visitanteHash: sha256('ab029-curta'),
      agora: AGORA,
      fetchImpl: async () => {
        throw new Error('resposta direta não deveria chamar modelo');
      },
    });
    assert.equal(r.ok, true);
    assert.equal(r.fonte, 'direct');
    assert.ok(r.partes.length >= 1);
    assert.equal(
      r.partes.map((parte) => textoDaParte(parte)).join(' ').replace(/\s+/g, ' ').trim(),
      r.resposta.replace(/\s+/g, ' ').trim(),
    );
    assert.match(r.resposta, /^IA é a sigla de inteligência artificial/);

    const link = await gerarRespostaChat({
      db: amb.db,
      config: configComModelo(),
      mensagem: 'Por onde começo no AideBlog e no AideHandle?',
      visitanteHash: sha256('ab029-link'),
      agora: AGORA,
      fetchImpl: async () => {
        throw new Error('resposta direta não deveria chamar modelo');
      },
    });
    assert.equal(link.ok, true);
    assert.equal(link.fonte, 'direct');
    const todosSegmentos = link.partes.flat();
    assert.ok(
      todosSegmentos.some(
        (s) => s.tipo === 'link' && s.texto === 'Conectar seu assistente' && s.url === 'https://aidehandle.com/conectar',
      ),
    );
    assert.doesNotMatch(link.resposta, /https:\/\/aidehandle\.com\/conectar|\[Conectar seu assistente\]/);
  } finally {
    await amb.fechar();
  }
});

test('AB-029: divisão em partes mantém resposta curta junta e separa parágrafos longos', () => {
  const curta = montarPartesRespostaChat('Oi! Tudo certo por aqui.', []);
  assert.equal(curta.partes.length, 1);
  const longa = montarPartesRespostaChat(
    `${'Primeira frase curta para abrir o assunto e explicar com calma. '.repeat(3)}${'Segunda frase complementa o texto com um pouco mais de contexto e detalhe. '.repeat(3)}${'Terceira frase fecha o parágrafo inteiro sem pressa. '.repeat(2)}`,
    [],
  );
  assert.ok(longa.partes.length >= 2);
  assert.ok(longa.partes.every((p) => textoDaParte(p).length > 0));
});

test('AB-029: erro de cota usa mensagem acolhedora sem provedor, modelo ou contagem regressiva', async () => {
  const amb = await criarAmbienteTeste();
  const infoOriginal = console.info;
  console.info = () => {};
  try {
    const r = await gerarRespostaChat({
      db: amb.db,
      config: configComModelo(),
      mensagem: 'Quero um resumo criativo sobre robótica espacial',
      visitanteHash: sha256('ab029-erro'),
      agora: AGORA,
      fetchImpl: async () => ({
        ok: false,
        status: 429,
        headers: new Headers({ 'content-type': 'application/json', 'retry-after': '30' }),
        json: async () => ({ error: { message: 'rate limit reached for model' } }),
      }),
    });
    assert.equal(r.ok, false);
    assert.equal(r.status, 429);
    assert.equal(r.erro.codigo, 'limite_provedor');
    assert.equal(r.erro.tipo, 'quota');
    assert.match(r.erro.mensagem, /bastante procura agora/);
    assert.doesNotMatch(r.erro.mensagem, /provedor|modelo|limite do provedor|espere|tempo restante/i);
    assert.equal(r.erro.espera_segundos, 30);
  } finally {
    console.info = infoOriginal;
    await amb.fechar();
  }
});

test('AB-029: página pública do chat tem anúncio acessível separado e não expõe frases antigas', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const faq = await c.get('/faq');
    assert.equal(faq.status, 200);
    assert.match(faq.texto, /id="chat-anuncio" class="sr-only" role="status" aria-live="polite" aria-atomic="true"/);
    assert.match(faq.texto, /id="chat-mensagens"[^>]*role="log"[^>]*aria-live="polite"/);
    assert.doesNotMatch(faq.texto, /Não sei essa informação|limite do provedor/i);
  } finally {
    await amb.fechar();
  }
});

test('AB-029: segmento nunca corta palavra ou frase no meio e resposta truncada do modelo não chega cortada ao visitante', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const longa = [
      'Primeira frase completa para abrir a resposta e explicar o assunto com clareza para quem está lendo agora.',
      'Segunda frase completa para dar continuidade ao texto e manter cada parte inteira, sem cortar palavra ou ideia no meio.',
      'Terceira frase completa para detalhar o exemplo e mostrar que a revelação respeita o ritmo de quem lê com atenção.',
      'Quarta frase completa para fechar o parágrafo e confirmar que todo o conteúdo chegou ao visitante.',
    ].join(' ');
    const partes = montarPartesRespostaChat(longa, []);
    assert.ok(partes.partes.length >= 2);
    for (const parte of partes.partes) {
      const texto = textoDaParte(parte).trim();
      assert.ok(texto.length > 0);
      assert.match(texto, /[.!?]$/);
    }
    assert.equal(
      partes.partes.map((parte) => textoDaParte(parte)).join(' ').replace(/\s+/g, ' ').trim(),
      longa.replace(/\s+/g, ' ').trim(),
    );

    const truncada = await gerarRespostaChat({
      db: amb.db,
      config: configComModelo(),
      mensagem: 'Quero um resumo criativo sobre robótica espacial',
      visitanteHash: sha256('ab029-truncada'),
      agora: AGORA,
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          choices: [{
            message: { content: 'Primeira frase completa. Segunda frase ficou pela met' },
            finish_reason: 'length',
          }],
        }),
      }),
    });
    assert.equal(truncada.ok, true);
    assert.equal(truncada.resposta, 'Primeira frase completa.');
    assert.doesNotMatch(truncada.resposta, /met$/);
    assert.doesNotMatch(truncada.resposta, /\.\.\.|…/);

    const palavraCortada = await gerarRespostaChat({
      db: amb.db,
      config: configComModelo(),
      mensagem: 'Outra pergunta nova sobre robótica lunar',
      visitanteHash: sha256('ab029-truncada-2'),
      agora: AGORA,
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          choices: [{
            message: { content: 'A resposta começa bem mas a última palavra fica pela' },
            finish_reason: 'length',
          }],
        }),
      }),
    });
    assert.equal(palavraCortada.ok, false);
    assert.equal(palavraCortada.status, 502);
    assert.equal(palavraCortada.erro.tipo, 'temporary');
    assert.doesNotMatch(JSON.stringify(palavraCortada), /A resposta começa bem|última palavra fica/i);
  } finally {
    await amb.fechar();
  }
});
