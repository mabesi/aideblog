import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { linkificarRespostaChat, dominiosPermitidosChat } from '../src/lib/linksChat.js';
import { RESPOSTA_SEM_BASE } from '../src/services/chat.js';

async function iniciarGroqFalso() {
  const estado = {
    chamadas: [],
    resposta: 'Resposta de teste com [página de Contato](/contato).',
  };
  const servidor = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (parte) => { corpo += parte; });
    req.on('end', () => {
      let json = null;
      try { json = JSON.parse(corpo); } catch { json = null; }
      estado.chamadas.push(json);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: estado.resposta } }] }));
    });
  });
  await new Promise((resolve) => servidor.listen(0, '127.0.0.1', resolve));
  const porta = servidor.address().port;
  return {
    estado,
    url: `http://127.0.0.1:${porta}/openai/v1/chat/completions`,
    async fechar() {
      await new Promise((resolve) => servidor.close(resolve));
    },
  };
}

async function tokenChat(c) {
  const r = await c.get('/faq');
  const m = r.texto.match(/name="_csrf" value="([a-f0-9]+)"/);
  if (!m) throw new Error('csrf do chat não encontrado');
  return m[1];
}

test('links do chat: só caminhos internos e domínios conhecidos viram link, com rótulo claro e sem URL crua', () => {
  const hosts = dominiosPermitidosChat({
    config: { aidehandleUrl: 'https://aidehandle.com', siteUrl: 'https://blog.aidehandle.com' },
    origemAtual: 'http://127.0.0.1:4321/',
  });
  assert.ok(hosts.has('aidehandle.com'));
  assert.ok(hosts.has('www.aidehandle.com'));
  assert.ok(hosts.has('blog.aidehandle.com'));
  assert.ok(hosts.has('127.0.0.1'));

  const segmentos = linkificarRespostaChat(
    'Use a [página de Contato](/contato), veja https://aidehandle.com/conectar e aidehandle.com/faq. Também /sobre, /regras, /privacidade, /termos e http://127.0.0.1:4321/contato. Externo: https://externo.example/fora.',
    { origemAtual: 'http://127.0.0.1:4321/' },
  );
  const links = segmentos.filter((s) => s.tipo === 'link');
  assert.deepEqual(links, [
    { tipo: 'link', texto: 'página de Contato', url: '/contato' },
    { tipo: 'link', texto: 'Conectar seu assistente', url: 'https://aidehandle.com/conectar' },
    { tipo: 'link', texto: 'Perguntas frequentes', url: 'https://aidehandle.com/faq' },
    { tipo: 'link', texto: 'Sobre o AideBlog', url: '/sobre' },
    { tipo: 'link', texto: 'Regras', url: '/regras' },
    { tipo: 'link', texto: 'Política de Privacidade', url: '/privacidade' },
    { tipo: 'link', texto: 'Termos de Uso', url: '/termos' },
    { tipo: 'link', texto: 'página de Contato', url: 'http://127.0.0.1:4321/contato' },
  ]);
  const textoPlano = segmentos.filter((s) => s.tipo === 'texto').map((s) => s.texto).join('');
  assert.match(textoPlano, /https:\/\/externo\.example\/fora\./);
  assert.ok(!links.some((l) => l.url.includes('externo.example')));
  // Rótulos não mostram a URL crua quando há nome de página
  for (const link of links) {
    assert.doesNotMatch(link.texto, /^https?:\/\//);
    assert.doesNotMatch(link.texto, /^\/[a-z]/);
  }
  // Prefixo www, subdomínio e domínio configurado também são aceitos
  const outros = linkificarRespostaChat(
    'www.aidehandle.com/conectar, https://blog.aidehandle.com/faq, https://portal.exemplo.com/ajuda e http://127.0.0.1:4321/faq.',
    {
      config: { aidehandleUrl: 'https://portal.exemplo.com' },
      origemAtual: 'http://127.0.0.1:4321/',
    },
  ).filter((s) => s.tipo === 'link');
  assert.deepEqual(
    outros.map((l) => l.url),
    [
      'https://www.aidehandle.com/conectar',
      'https://blog.aidehandle.com/faq',
      'https://portal.exemplo.com/ajuda',
      'http://127.0.0.1:4321/faq',
    ],
  );
  assert.equal(outros[0].texto, 'Conectar seu assistente');
  assert.equal(outros[1].texto, 'Perguntas frequentes');
  assert.equal(outros[3].texto, 'Perguntas frequentes');

  // Pontuação final fica no texto, não no href
  const pontuacao = linkificarRespostaChat('Veja https://aidehandle.com/conectar.');
  assert.deepEqual(pontuacao.filter((s) => s.tipo === 'link')[0], {
    tipo: 'link',
    texto: 'Conectar seu assistente',
    url: 'https://aidehandle.com/conectar',
  });
  assert.equal(pontuacao[pontuacao.length - 1].texto.includes('.'), true);
  assert.ok(!pontuacao.filter((s) => s.tipo === 'link')[0].url.endsWith('.'));

  // Domínios desconhecidos, esquemas perigosos, protocolo relativo e credenciais continuam texto
  const bloqueados = [
    'https://externo.example/fora',
    'https://aidehandle.com.evil.example/conectar',
    'https://evil-aidehandle.com/conectar',
    'https://aidehandle.com@evil.example/conectar',
    'https://user:senha@aidehandle.com/conectar',
    '//evil.example/contato',
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    '[fora](https://externo.example/fora)',
    '[xss](javascript:alert)',
  ];
  for (const texto of bloqueados) {
    const segs = linkificarRespostaChat(texto);
    assert.equal(segs.filter((s) => s.tipo === 'link').length, 0, texto);
    const plano = segs.map((s) => s.texto).join('');
    if (texto.startsWith('[')) {
      assert.match(plano, /https?:\/\/|javascript:/, texto);
    } else {
      assert.equal(plano, texto, texto);
    }
  }
  const xss = linkificarRespostaChat('[<script>alert(1)</script>](https://aidehandle.com/conectar)').filter(
    (s) => s.tipo === 'link',
  )[0];
  assert.ok(xss);
  assert.doesNotMatch(xss.texto, /[<>]/);
  assert.equal(xss.url, 'https://aidehandle.com/conectar');
  const perigosoRotulo = linkificarRespostaChat('[](https://aidehandle.com/conectar)').filter((s) => s.tipo === 'link');
  assert.deepEqual(perigosoRotulo, [
    { tipo: 'link', texto: 'Conectar seu assistente', url: 'https://aidehandle.com/conectar' },
  ]);
  assert.deepEqual(linkificarRespostaChat(''), []);
});

test('chat HTTP devolve segmentos com links permitidos e o "não sei" aponta para a página de Contato', async () => {
  const groq = await iniciarGroqFalso();
  const amb = await criarAmbienteTeste({
    env: {
      GROQ_API_KEY: 'gsk_teste_segredo_nao_vazar',
      GROQ_API_URL: groq.url,
      GROQ_MODEL: 'modelo-teste',
      GROQ_TIMEOUT_MS: '5000',
    },
  });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    groq.estado.resposta =
      `Veja a [página de Contato](${amb.baseUrl}/contato) e o [AideHandle](https://aidehandle.com/conectar). ` +
      'Endereço fora da lista: https://externo.example/fora. Também /faq.';
    const resposta = await c.postJson('/chat', { _csrf: token, mensagem: 'O que é o AideHandle?' });
    assert.equal(resposta.status, 200);
    assert.equal(resposta.json.sem_base, false);
    assert.equal(resposta.json.resposta, 'Veja a página de Contato e o AideHandle. Endereço fora da lista: https://externo.example/fora. Também Perguntas frequentes.');
    assert.doesNotMatch(resposta.json.resposta, /\[|\]\(/);
    assert.ok(Array.isArray(resposta.json.segmentos));
    const links = resposta.json.segmentos.filter((s) => s.tipo === 'link');
    assert.deepEqual(links, [
      { tipo: 'link', texto: 'página de Contato', url: `${amb.baseUrl}/contato` },
      { tipo: 'link', texto: 'AideHandle', url: 'https://aidehandle.com/conectar' },
      { tipo: 'link', texto: 'Perguntas frequentes', url: '/faq' },
    ]);
    const texto = resposta.json.segmentos.filter((s) => s.tipo === 'texto').map((s) => s.texto).join('');
    assert.match(texto, /https:\/\/externo\.example\/fora\./);
    assert.doesNotMatch(JSON.stringify(resposta.json.segmentos), /<iframe|<script|javascript:/i);
    const prompt = groq.estado.chamadas[0].messages[0].content;
    assert.match(prompt, /link Markdown no formato \[nome claro da página\]\(URL\)/);
    assert.match(prompt, /sem inventar endereços/);

    // Resposta de "não sei": usa o fallback com link para /contato, sem acionar o provedor de novo
    const chamadasAntes = groq.estado.chamadas.length;
    const semBase = await c.postJson('/chat', { _csrf: token, mensagem: 'Qual o preço do bolo de morango?' });
    assert.equal(semBase.status, 200);
    assert.equal(semBase.json.sem_base, true);
    assert.equal(semBase.json.resposta, RESPOSTA_SEM_BASE);
    assert.equal(groq.estado.chamadas.length, chamadasAntes);
    const linksFallback = semBase.json.segmentos.filter((s) => s.tipo === 'link');
    assert.deepEqual(linksFallback, [
      { tipo: 'link', texto: 'Como conectar seu assistente em cinco minutos', url: '/guias/como-conectar-seu-assistente-em-cinco-minutos' },
      { tipo: 'link', texto: 'página de Contato', url: '/contato' },
    ]);
    const textoFallback = semBase.json.segmentos.filter((s) => s.tipo === 'texto').map((s) => s.texto).join('');
    assert.match(textoFallback, /Não sei essa informação, desculpa!/);
    assert.match(textoFallback, /o que é a IA e o AideHandle/);
    assert.match(textoFallback, /Para começar, veja o guia /);
    assert.match(textoFallback, /ou fale com a equipe pela /);
    assert.doesNotMatch(textoFallback, /\/contato|\[|\]|\(/);
    assert.doesNotMatch(JSON.stringify(semBase.json.segmentos), /gsk_teste_segredo_nao_vazar/);
    assert.ok(!JSON.stringify(semBase.json.segmentos).includes('a href'));
  } finally {
    await amb.fechar();
    await groq.fechar();
  }
});
