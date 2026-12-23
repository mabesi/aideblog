import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { gerarRespostaChat } from '../src/services/chat.js';
import { sha256 } from '../src/lib/senha.js';

const AGORA = new Date('2026-12-23T12:00:00.000Z');

async function iniciarProvedoresFalsos(roteiroInicial = {}) {
  const estado = { roteiro: { ...roteiroInicial }, chamadas: [] };
  const servidor = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (parte) => { corpo += parte; });
    req.on('end', () => {
      let json = {};
      try { json = JSON.parse(corpo); } catch { json = {}; }
      const caminho = String(req.url || '');
      const trecho = /\/g(\d+)\/v1\/chat\/completions$/.exec(caminho);
      const grupo = trecho ? Number(trecho[1]) : 1;
      const modelo = String(json?.model || '');
      estado.chamadas.push({ grupo, modelo });
      const regra = estado.roteiro[`g${grupo}:${modelo}`] || estado.roteiro[modelo] || { modo: 'ok' };
      if (regra.modo === 'quota') {
        res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': String(regra.retryAfter || 120) });
        res.end(JSON.stringify({ error: { message: 'rate limit reached for model' } }));
        return;
      }
      const conteudo = regra.modo === 'sem_resposta'
        ? 'SEM_RESPOSTA'
        : regra.resposta || 'Resposta do segundo candidato.';
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: conteudo }, finish_reason: 'stop' }] }));
    });
  });
  await new Promise((resolve) => servidor.listen(0, '127.0.0.1', resolve));
  const porta = servidor.address().port;
  return {
    estado,
    url: `http://127.0.0.1:${porta}`,
    async fechar() {
      await new Promise((resolve) => servidor.close(resolve));
    },
  };
}

function envDoisCandidatos(servidor, extras = {}) {
  return {
    MODEL_PROVIDER_1: 'openai',
    MODEL_BASE_URL_1: `${servidor.url}/g1/v1`,
    MODEL_API_KEY_1: 'segredo_teste_ab031_g1',
    MODEL_NAME_1_1: 'modelo-g1-1',
    MODEL_PROVIDER_2: 'groq',
    MODEL_BASE_URL_2: `${servidor.url}/g2/v1`,
    MODEL_API_KEY_2: 'segredo_teste_ab031_g2',
    MODEL_NAME_2_1: 'modelo-g2-1',
    MODEL_TIMEOUT_MS: '5000',
    CHAT_LIMITE_POR_VISITANTE: '50',
    ...extras,
  };
}

async function tokenChat(c) {
  const r = await c.get('/faq');
  const m = r.texto.match(/name="_csrf" value="([a-f0-9]+)"/);
  if (!m) throw new Error('csrf do chat não encontrado');
  return m[1];
}

function modelosDasChamadas(servidor) {
  return servidor.estado.chamadas.map((c) => `${c.grupo}:${c.modelo}`);
}

test('AB-031/AB-036: ragmotor instalado do npm é 0.4.0 exato e o chat usa evidence oficial sem retrieval.debug', () => {
  const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.deepEqual(pkg.dependencies, { ragmotor: '0.4.0' });
  const lock = JSON.parse(fs.readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'));
  assert.equal(lock.packages[''].dependencies.ragmotor, '0.4.0');
  assert.equal(lock.packages['node_modules/ragmotor'].version, '0.4.0');
  assert.match(lock.packages['node_modules/ragmotor'].resolved, /ragmotor-0\.4\.0\.tgz$/);
  const motorPkg = JSON.parse(fs.readFileSync(new URL('../node_modules/ragmotor/package.json', import.meta.url), 'utf8'));
  assert.equal(motorPkg.version, '0.4.0');

  const fonte = fs.readFileSync(new URL('../src/services/chat.js', import.meta.url), 'utf8');
  assert.doesNotMatch(fonte, /retrieval\.debug|debug\s*:\s*true/);
  assert.doesNotMatch(fonte, /topCandidates|weightedCoverage|diagnostico\s*=\s*bruto\.diagnostics/);
  assert.match(fonte, /evidence\.hasEvidence/);
  assert.match(fonte, /evidence\.strength/);
});

test('AB-031: sem resposta com evidence oficial sobe para o próximo candidato; sem evidence para no atual', async () => {
  const servidor = await iniciarProvedoresFalsos({
    'modelo-g1-1': { modo: 'sem_resposta' },
  });
  const amb = await criarAmbienteTeste({ env: envDoisCandidatos(servidor) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const comEvidencia = await c.postJson('/chat', {
      _csrf: token,
      mensagem: 'Quero um resumo criativo sobre robótica espacial',
    });
    assert.equal(comEvidencia.status, 200);
    assert.equal(comEvidencia.json.fonte, 'model');
    assert.equal(comEvidencia.json.resposta, 'Resposta do segundo candidato.');
    assert.deepEqual(modelosDasChamadas(servidor), ['1:modelo-g1-1', '2:modelo-g2-1']);
    assert.doesNotMatch(
      JSON.stringify(comEvidencia.json),
      /diagnostics|topCandidates|topCandidateIds|weightedCoverage|"evidence"|ragmotor|segredo_teste/i,
    );

    servidor.estado.chamadas.length = 0;
    const semEvidencia = await c.postJson('/chat', {
      _csrf: token,
      mensagem: 'qual a receita de lasanha da vovó?',
    });
    assert.equal(semEvidencia.status, 200);
    assert.equal(semEvidencia.json.sem_base, true);
    assert.equal(semEvidencia.json.sem_resposta, true);
    assert.match(semEvidencia.json.resposta, /^Desculpe, infelizmente ainda não tenho essa informação\./);
    assert.deepEqual(modelosDasChamadas(servidor), ['1:modelo-g1-1']);
    assert.doesNotMatch(
      JSON.stringify(semEvidencia.json),
      /diagnostics|topCandidates|weightedCoverage|"evidence"|ragmotor|segredo_teste/i,
    );
  } finally {
    await amb.fechar();
    await servidor.fechar();
  }
});

test('AB-031: resposta direta continua direta mesmo com todos os modelos em espera', async () => {
  const servidor = await iniciarProvedoresFalsos({
    'modelo-g1-1': { modo: 'quota', retryAfter: 120 },
    'modelo-g2-1': { modo: 'quota', retryAfter: 120 },
  });
  const amb = await criarAmbienteTeste({ env: envDoisCandidatos(servidor) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const cota = await c.postJson('/chat', {
      _csrf: token,
      mensagem: 'Quero um resumo criativo sobre robótica espacial',
    });
    assert.equal(cota.status, 429);
    assert.equal(servidor.estado.chamadas.length, 2);
    servidor.estado.chamadas.length = 0;

    const direta = await c.postJson('/chat', { _csrf: token, mensagem: 'O que é IA?' });
    assert.equal(direta.status, 200);
    assert.equal(direta.json.fonte, 'direct');
    assert.match(direta.json.resposta, /^IA é a sigla de inteligência artificial/);
    assert.equal(servidor.estado.chamadas.length, 0);
  } finally {
    await amb.fechar();
    await servidor.fechar();
  }
});

test('AB-031: sem resposta acolhedor em partes continua na ordem aprovada, sem diagnóstico interno', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const r = await gerarRespostaChat({
      db: amb.db,
      config: {
        ...amb.config,
        chatModelProvider: 'openai',
        chatModelName: 'modelo-teste',
        chatModelApiKey: 'segredo_ab031',
        chatModelBaseUrl: 'http://provedor.fake/v1',
        chatModelTimeoutMs: 5000,
        chatLimitePorVisitante: 50,
        chatJanelaMinutos: 10,
      },
      mensagem: 'como conecta o asistente',
      visitanteHash: sha256('ab031-partes'),
      agora: AGORA,
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ choices: [{ message: { content: 'SEM_RESPOSTA' }, finish_reason: 'stop' }] }),
      }),
    });
    const textoParte = (parte) => parte.map((s) => (s && typeof s.texto === 'string' ? s.texto : '')).join('');
    assert.equal(r.ok, true);
    assert.equal(r.semResposta, true);
    assert.equal(textoParte(r.partes[0]), 'Desculpe, infelizmente ainda não tenho essa informação.');
    assert.match(textoParte(r.partes[1]), /^Por acaso você não estava se referindo a .+\?$/);
    assert.match(textoParte(r.partes[2]), /^Posso ajudar com temas como: /);
    const ultima = r.partes[r.partes.length - 1];
    assert.equal(textoParte(ultima), 'Se precisar, fale com a equipe pela página de Contato.');
    assert.ok(ultima.some((s) => s.tipo === 'link' && s.texto === 'página de Contato' && s.url === '/contato'));
    assert.doesNotMatch(
      JSON.stringify(r),
      /diagnostics|topCandidates|weightedCoverage|"evidence"|segredo_ab031|provedor\.fake/i,
    );
  } finally {
    await amb.fechar();
  }
});

test('AB-031: proteção oficial contra resposta cortada impede texto parcial de chegar ao visitante', async () => {
  const amb = await criarAmbienteTeste();
  const config = {
    ...amb.config,
    chatModelProvider: 'openai',
    chatModelName: 'modelo-teste',
    chatModelApiKey: 'segredo_ab031',
    chatModelBaseUrl: 'http://provedor.fake/v1',
    chatModelTimeoutMs: 5000,
    chatLimitePorVisitante: 50,
    chatJanelaMinutos: 10,
  };
  try {
    const reparavel = await gerarRespostaChat({
      db: amb.db,
      config,
      mensagem: 'Quero um resumo criativo sobre robótica espacial',
      visitanteHash: sha256('ab031-corte-1'),
      agora: AGORA,
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          choices: [{ message: { content: 'Primeira frase completa. Segunda ficou pela met' }, finish_reason: 'length' }],
        }),
      }),
    });
    assert.equal(reparavel.ok, true);
    assert.equal(reparavel.resposta, 'Primeira frase completa.');
    assert.doesNotMatch(reparavel.resposta, /met$/);

    const irrecuperavel = await gerarRespostaChat({
      db: amb.db,
      config,
      mensagem: 'Outra pergunta nova sobre robótica lunar',
      visitanteHash: sha256('ab031-corte-2'),
      agora: AGORA,
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          choices: [{ message: { content: 'A resposta começa bem mas a última palavra fica pela' }, finish_reason: 'length' }],
        }),
      }),
    });
    assert.equal(irrecuperavel.ok, false);
    assert.equal(irrecuperavel.status, 502);
    assert.equal(irrecuperavel.erro.tipo, 'temporary');
    assert.doesNotMatch(JSON.stringify(irrecuperavel), /A resposta começa bem|última palavra fica/i);
  } finally {
    await amb.fechar();
  }
});
