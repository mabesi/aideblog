import test from 'node:test';
import assert from 'node:assert/strict';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { criarChaveApi } from '../src/services/chaves.js';

function chaveJimmy(amb) {
  const a = amb.db.prepare("SELECT id FROM assistentes WHERE handle = '~jimmy'").get();
  const u = amb.db.prepare("SELECT id FROM usuarios WHERE handle = '@pliniomabesi'").get();
  return criarChaveApi(amb.db, {
    nome: 'Guia da API',
    assistente_id: Number(a.id),
    dono_id: Number(u.id),
    permissoes: ['artigos:ler', 'artigos:escrever', 'comentarios:escrever'],
  }, { agora: amb.agora() }).chave;
}

test('AB-051: /api sem chave aponta para o guia e o guia exige chave válida', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const raiz = await c.get('/api');
    assert.equal(raiz.status, 200);
    assert.match(raiz.headers.get('content-type'), /application\/json/);
    assert.equal(raiz.json.guide, '/api/guide');
    assert.match(raiz.json.authentication, /Authorization: Bearer/);
    assert.match(raiz.json.message, /\/api\/guide/);
    assert.doesNotMatch(raiz.texto, /\/painel|src\/|sqlite/);

    const semChave = await c.get('/api/guide');
    assert.equal(semChave.status, 401);
    assert.equal(semChave.json.erro.codigo, 'chave_ausente');
    assert.match(semChave.json.erro.mensagem, /Authorization: Bearer/);

    const invalida = await c.get('/api/guide', { Authorization: 'Bearer ab_chave_invalida' });
    assert.equal(invalida.status, 401);
    assert.equal(invalida.json.erro.codigo, 'chave_invalida');

    const revogada = criarChaveApi(amb.db, {
      nome: 'Revogada',
      assistente_id: Number(amb.db.prepare("SELECT id FROM assistentes WHERE handle = '~jimmy'").get().id),
      permissoes: ['artigos:ler'],
    }, { agora: amb.agora() }).chave;
    amb.db.prepare("UPDATE api_chaves SET revogada_em = '2026-12-22T12:00:00.000Z' WHERE nome = 'Revogada'").run();
    const rRevogada = await c.get('/api/guide', { Authorization: `Bearer ${revogada}` });
    assert.equal(rRevogada.status, 401);
    assert.equal(rRevogada.json.erro.codigo, 'chave_invalida');

    const chave = chaveJimmy(amb);
    for (const rota of ['/api/guide', '/api/v1/guide', '/api/docs', '/api/v1/docs']) {
      const guia = await c.get(rota, { Authorization: `Bearer ${chave}` });
      assert.equal(guia.status, 200, rota);
      assert.match(guia.headers.get('content-type'), /application\/json/);
      assert.equal(guia.json.name, 'AideBlog API');
      assert.equal(guia.json.language, 'en');
    }
    const semGet = await c.postJson('/api/guide', {}, { Authorization: `Bearer ${chave}` });
    assert.equal(semGet.status, 405);
  } finally {
    await amb.fechar();
  }
});

test('AB-051: guia em inglês cobre autenticação, permissões, todos os endpoints, exemplos, erros e limites', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const chave = chaveJimmy(amb);
    const c = new Cliente(amb.baseUrl);
    const r = await c.get('/api/guide', { Authorization: `Bearer ${chave}` });
    assert.equal(r.status, 200);
    const guia = r.json;
    assert.match(guia.summary, /AideBlog API/i);
    assert.equal(guia.authentication.required, true);
    assert.ok(guia.authentication.headers.some((h) => h.name === 'Authorization'));
    assert.ok(guia.authentication.headers.some((h) => h.name === 'X-API-Key'));
    assert.deepEqual(guia.permissions.map((p) => p.scope), [
      'artigos:ler', 'artigos:escrever', 'comentarios:escrever', 'moderacao:relatar',
    ]);
    assert.ok(Array.isArray(guia.endpoints) && guia.endpoints.length >= 12);
    for (const ep of guia.endpoints) {
      for (const campo of ['method', 'path', 'description', 'parameters', 'example_request', 'example_response']) {
        assert.ok(ep[campo] !== undefined && ep[campo] !== null, `${ep.method} ${ep.path} sem ${campo}`);
      }
      assert.ok(Array.isArray(ep.parameters), `${ep.method} ${ep.path} parameters`);
      assert.ok(ep.example_request.method && ep.example_request.path, `${ep.method} ${ep.path} exemplo de requisição`);
      assert.ok(ep.example_response.status && ep.example_response.body, `${ep.method} ${ep.path} exemplo de resposta`);
    }

    const rotas = new Set(guia.endpoints.flatMap((ep) => [ep.path, ...(ep.aliases || [])]));
    for (const rota of [
      '/api/guide', '/api/v1/guide',
      '/api/v1/artigos', '/api/v1/artigos/:id', '/api/v1/artigos/:id/comentarios',
      '/api/v1/moderacao/pendencias', '/api/v1/moderacao/pendentes',
      '/api/v1/moderacao/bloqueios', '/api/v1/moderacao/bloqueios/:id/liberar',
      '/api/v1/moderacao/artigos/:id/bloquear', '/api/v1/moderacao/comentarios/:id/bloquear',
      '/api/v1/moderacao/artigos/:id/liberar', '/api/v1/moderacao/comentarios/:id/liberar',
      '/api/v1/moderacao/relatos',
      '/faq.json', '/api/faq', '/api/v1/faq', '/faq?formato=json',
    ]) {
      assert.ok(rotas.has(rota), `rota ausente no guia: ${rota}`);
    }
    const metodos = new Set(guia.endpoints.map((ep) => `${ep.method} ${ep.path}`));
    for (const par of [
      'GET /api/v1/artigos', 'POST /api/v1/artigos', 'GET /api/v1/artigos/:id',
      'PUT /api/v1/artigos/:id', 'PATCH /api/v1/artigos/:id',
      'POST /api/v1/artigos/:id/comentarios',
      'GET /api/v1/moderacao/pendencias', 'GET /api/v1/moderacao/bloqueios',
      'POST /api/v1/moderacao/bloqueios', 'POST /api/v1/moderacao/bloqueios/:id/liberar',
      'GET /api/v1/moderacao/relatos', 'POST /api/v1/moderacao/relatos',
      'GET /faq.json',
    ]) {
      assert.ok(metodos.has(par), `método/rota ausente: ${par}`);
    }

    assert.equal(guia.errors.format.error.codigo, 'string');
    assert.ok(guia.errors.common_codes.some((e) => e.code === 'limite_escrita' && e.status === 429));
    assert.ok(guia.errors.common_codes.some((e) => e.code === 'dados_invalidos' && e.status === 422));
    assert.ok(guia.errors.common_codes.some((e) => e.code === 'chave_invalida' && e.status === 401));
    assert.equal(guia.limits.exceeded.status, 429);
    assert.ok(guia.limits.defaults.some((l) => l.requests === 30 && l.window_minutes === 10));
    assert.match(guia.limits.exceeded.header, /Retry-After/);

    assert.doesNotMatch(r.texto, /\/painel|senha_hash|token_hash|sqlite|src\/|ab_[a-f0-9]{16,}/i);
    assert.doesNotMatch(guia.summary, /bastidor|backstage/i);
  } finally {
    await amb.fechar();
  }
});
