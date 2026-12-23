import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { dominiosPermitidosChat, montarSegmentosRespostaChat } from '../src/lib/linksChat.js';

async function iniciarModeloFalso(resposta) {
  const estado = { resposta, chamadas: [] };
  const servidor = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (parte) => { corpo += parte; });
    req.on('end', () => {
      try { estado.chamadas.push(JSON.parse(corpo)); } catch { estado.chamadas.push({}); }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: estado.resposta }, finish_reason: 'stop' }] }));
    });
  });
  await new Promise((resolve) => servidor.listen(0, '127.0.0.1', resolve));
  return {
    estado,
    url: `http://127.0.0.1:${servidor.address().port}/v1`,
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

test('links do chat: só domínios conhecidos viram link, com nome legível; endereço fora da lista fica como texto', () => {
  const hosts = dominiosPermitidosChat({
    config: { aidehandleUrl: 'https://aidehandle.com', siteUrl: 'https://blog.aidehandle.com' },
    origemAtual: 'http://127.0.0.1:4321/',
  });
  assert.ok(hosts.has('aidehandle.com'));
  assert.ok(hosts.has('www.aidehandle.com'));
  assert.ok(hosts.has('blog.aidehandle.com'));
  assert.ok(hosts.has('127.0.0.1'));

  const saida = montarSegmentosRespostaChat(
    'Fale pela página de Contato ou veja Conectar seu assistente. Também fora e perigoso.',
    [
      { name: 'página de Contato', address: '/contato' },
      { name: 'Conectar seu assistente', address: 'https://aidehandle.com/conectar' },
      { name: 'fora', address: 'https://externo.example/fora' },
      { name: 'perigoso', address: 'javascript:alert(1)' },
      { name: 'AideHandle', address: 'https://aidehandle.com' },
    ],
    { origemAtual: 'http://127.0.0.1:4321/' },
  );
  assert.deepEqual(saida.links, [
    { name: 'página de Contato', address: '/contato' },
    { name: 'Conectar seu assistente', address: 'https://aidehandle.com/conectar' },
    { name: 'AideHandle', address: 'https://aidehandle.com/' },
  ]);
  const links = saida.segmentos.filter((s) => s.tipo === 'link');
  assert.deepEqual(links, [
    { tipo: 'link', texto: 'página de Contato', url: '/contato' },
    { tipo: 'link', texto: 'Conectar seu assistente', url: 'https://aidehandle.com/conectar' },
  ]);
  assert.match(saida.texto, /fora \(https:\/\/externo\.example\/fora\)/);
  assert.match(saida.texto, /perigoso \(javascript:alert\(1\)\)/);
  assert.doesNotMatch(saida.texto, /\(\/contato\)|https:\/\/aidehandle\.com\/conectar\)/);

  // Endereços do host atual e domínios configurados também podem virar link
  const outro = montarSegmentosRespostaChat(
    'Veja Contato e FAQ.',
    [
      { name: 'Contato', address: 'http://127.0.0.1:4321/contato' },
      { name: 'FAQ', address: 'https://portal.exemplo.com/ajuda' },
    ],
    { config: { aidehandleUrl: 'https://portal.exemplo.com' }, origemAtual: 'http://127.0.0.1:4321/' },
  );
  assert.deepEqual(outro.links.map((l) => l.address), [
    'http://127.0.0.1:4321/contato',
    'https://portal.exemplo.com/ajuda',
  ]);
  assert.equal(outro.segmentos.filter((s) => s.tipo === 'link').length, 2);

  // Domínio parecido, credenciais e protocolo relativo continuam texto
  const bloqueados = [
    'https://externo.example/fora',
    'https://aidehandle.com.evil.example/conectar',
    'https://evil-aidehandle.com/conectar',
    'https://user:senha@aidehandle.com/conectar',
    '//evil.example/contato',
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
  ];
  for (const address of bloqueados) {
    const r = montarSegmentosRespostaChat('Endereço', [{ name: 'Endereço', address }]);
    assert.equal(r.links.length, 0, address);
    assert.equal(r.segmentos.filter((s) => s.tipo === 'link').length, 0, address);
    assert.ok(r.texto.includes(address), address);
  }
});

test('chat devolve links separados do texto: FAQ direta usa nome da página e modelo externo fica como texto', async () => {
  const modelo = await iniciarModeloFalso(
    'Veja [fora](https://externo.example/fora), [página de Contato](/contato) e [AideHandle](https://aidehandle.com/conectar).',
  );
  const amb = await criarAmbienteTeste({
    env: {
      MODEL_PROVIDER: 'openai',
      MODEL_NAME: 'modelo-teste',
      MODEL_API_KEY: 'segredo_links',
      MODEL_BASE_URL: modelo.url,
      MODEL_TIMEOUT_MS: '5000',
      CHAT_LIMITE_POR_VISITANTE: '20',
    },
  });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);

    // Resposta direta do FAQ com URL crua conhecida: vira link pelo nome da página
    const direta = await c.postJson('/chat', { _csrf: token, mensagem: 'Por onde começo no AideBlog e no AideHandle?' });
    assert.equal(direta.status, 200);
    assert.equal(direta.json.fonte, 'direct');
    assert.equal(modelo.estado.chamadas.length, 0);
    assert.deepEqual(direta.json.links, [
      { name: 'Conectar seu assistente', address: 'https://aidehandle.com/conectar' },
    ]);
    assert.ok(Array.isArray(direta.json.segmentos));
    assert.ok(direta.json.segmentos.some((s) => s.tipo === 'link' && s.texto === 'Conectar seu assistente' && s.url === 'https://aidehandle.com/conectar'));
    assert.doesNotMatch(direta.json.resposta, /https:\/\/aidehandle\.com\/conectar|\[|\]\(/);

    // Resposta do modelo com link externo: só destinos conhecidos viram link
    const doModelo = await c.postJson('/chat', { _csrf: token, mensagem: 'Quero um resumo criativo sobre robótica espacial' });
    assert.equal(doModelo.status, 200);
    assert.equal(doModelo.json.fonte, 'model');
    assert.equal(modelo.estado.chamadas.length, 1);
    assert.deepEqual(doModelo.json.links, [
      { name: 'página de Contato', address: '/contato' },
      { name: 'AideHandle', address: 'https://aidehandle.com/conectar' },
    ]);
    const links = doModelo.json.segmentos.filter((s) => s.tipo === 'link');
    assert.deepEqual(links, [
      { tipo: 'link', texto: 'página de Contato', url: '/contato' },
      { tipo: 'link', texto: 'AideHandle', url: 'https://aidehandle.com/conectar' },
    ]);
    assert.match(doModelo.json.resposta, /fora \(https:\/\/externo\.example\/fora\)/);
    assert.doesNotMatch(doModelo.json.resposta, /\[|\]\(|\*\*|`/);
    assert.ok(!JSON.stringify(doModelo.json).includes('segredo_links'));
  } finally {
    await amb.fechar();
    await modelo.fechar();
  }
});
