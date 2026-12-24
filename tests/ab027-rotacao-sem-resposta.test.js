import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { criarAmbienteTeste, Cliente } from './helpers.js';

const CHAVE_G1 = 'segredo_teste_ab027_g1';
const CHAVE_G2 = 'segredo_teste_ab027_g2';
const PERGUNTA_EVIDENCIA = 'Quero um resumo criativo sobre robótica espacial';
const PERGUNTA_SEM_EVIDENCIA = 'qual a receita de lasanha da vovó?';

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
      estado.chamadas.push({ grupo, modelo, caminho, body: json });
      const regra = estado.roteiro[`g${grupo}:${modelo}`] || estado.roteiro[modelo] || { modo: 'ok' };
      if (regra.modo === 'quota') {
        const headers = { 'Content-Type': 'application/json' };
        if (regra.retryAfter !== undefined && regra.retryAfter !== null) {
          headers['Retry-After'] = String(regra.retryAfter);
        }
        res.writeHead(429, headers);
        res.end(JSON.stringify({
          error: { message: regra.mensagem || 'rate limit reached for model' },
        }));
        return;
      }
      if (regra.modo === 'temporary') {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'falha temporária simulada' } }));
        return;
      }
      const conteudo = regra.modo === 'sem_resposta'
        ? 'SEM_RESPOSTA'
        : regra.resposta || 'Resposta de teste do assistente.';
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        choices: [{ message: { content: conteudo }, finish_reason: 'stop' }],
      }));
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

function envTresCandidatos(servidor, extras = {}) {
  return {
    MODEL_PROVIDER_1: 'openai',
    MODEL_BASE_URL_1: `${servidor.url}/g1/v1`,
    MODEL_API_KEY_1: CHAVE_G1,
    MODEL_NAME_1_1: 'modelo-g1-1',
    MODEL_NAME_1_2: 'modelo-g1-2',
    MODEL_PROVIDER_2: 'groq',
    MODEL_BASE_URL_2: `${servidor.url}/g2/v1`,
    MODEL_API_KEY_2: CHAVE_G2,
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

function semDiagnosticoPublico(valor) {
  const texto = typeof valor === 'string' ? valor : JSON.stringify(valor);
  assert.doesNotMatch(
    texto,
    /diagnostics|topCandidates|topCandidateIds|weightedCoverage|matchedTermKinds|directMargin|retrieval|diagnóstico/i,
  );
}

test('AB-027: primeiro candidato sem resposta com evidência sobe para o segundo e não entra em cooldown', async () => {
  const infos = [];
  const infoOriginal = console.info;
  console.info = (...args) => { infos.push(args.map(String).join(' ')); };
  const servidor = await iniciarProvedoresFalsos({
    'modelo-g1-1': { modo: 'sem_resposta' },
  });
  const amb = await criarAmbienteTeste({ env: envTresCandidatos(servidor) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const r = await c.postJson('/chat', { _csrf: token, mensagem: PERGUNTA_EVIDENCIA });
    assert.equal(r.status, 200);
    assert.equal(r.json.fonte, 'model');
    assert.equal(r.json.resposta, 'Resposta de teste do assistente.');
    assert.equal(r.json.sem_base, false);
    assert.deepEqual(modelosDasChamadas(servidor), ['1:modelo-g1-1', '1:modelo-g1-2']);
    assert.ok(infos.some((m) => /grupo 1 modelo 1 - sem_resposta_evidencia/.test(m)));
    assert.ok(infos.some((m) => /grupo 1 modelo 2 - respondido/.test(m)));
    assert.ok(infos.every((m) => !/modelo-g|segredo_teste|openai|groq/.test(m)));
    semDiagnosticoPublico(r.json);

    // Sem resposta com evidência não gera espera: o mesmo candidato é tentado de novo.
    servidor.estado.chamadas.length = 0;
    const r2 = await c.postJson('/chat', { _csrf: token, mensagem: PERGUNTA_EVIDENCIA });
    assert.equal(r2.status, 200);
    assert.equal(r2.json.fonte, 'model');
    assert.deepEqual(modelosDasChamadas(servidor), ['1:modelo-g1-1', '1:modelo-g1-2']);
  } finally {
    console.info = infoOriginal;
    await amb.fechar();
    await servidor.fechar();
  }
});

test('AB-027: primeiro candidato sem resposta sem evidência encerra nele sem chamar o segundo', async () => {
  const servidor = await iniciarProvedoresFalsos({
    'modelo-g1-1': { modo: 'sem_resposta' },
    'modelo-g1-2': { modo: 'ok', resposta: 'Não deveria ser chamado.' },
    'modelo-g2-1': { modo: 'ok', resposta: 'Também não deveria ser chamado.' },
  });
  const amb = await criarAmbienteTeste({ env: envTresCandidatos(servidor) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const r = await c.postJson('/chat', { _csrf: token, mensagem: PERGUNTA_SEM_EVIDENCIA });
    assert.equal(r.status, 200);
    assert.equal(r.json.sem_base, true);
    assert.equal(r.json.sem_resposta, true);
    assert.match(r.json.resposta, /^Desculpe, infelizmente ainda não tenho essa informação./);
    assert.deepEqual(modelosDasChamadas(servidor), ['1:modelo-g1-1']);
    semDiagnosticoPublico(r.json);
    const guardadas = amb.db.prepare('SELECT pergunta, origem FROM chat_perguntas_sem_resposta').all();
    assert.equal(guardadas.length, 1);
    assert.equal(guardadas[0].pergunta, PERGUNTA_SEM_EVIDENCIA);
    assert.equal(guardadas[0].origem, 'blog');
  } finally {
    await amb.fechar();
    await servidor.fechar();
  }
});

test('AB-027: todos os candidatos sem resposta com evidência são tentados na ordem e o sem resposta sai uma única vez', async () => {
  const infos = [];
  const infoOriginal = console.info;
  console.info = (...args) => { infos.push(args.map(String).join(' ')); };
  const servidor = await iniciarProvedoresFalsos({
    'modelo-g1-1': { modo: 'sem_resposta' },
    'modelo-g1-2': { modo: 'sem_resposta' },
    'modelo-g2-1': { modo: 'sem_resposta' },
  });
  const amb = await criarAmbienteTeste({ env: envTresCandidatos(servidor) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const r = await c.postJson('/chat', { _csrf: token, mensagem: PERGUNTA_EVIDENCIA });
    assert.equal(r.status, 200);
    assert.equal(r.json.sem_base, true);
    assert.equal(r.json.sem_resposta, true);
    assert.match(r.json.resposta, /^Desculpe, infelizmente ainda não tenho essa informação./);
    assert.match(r.json.resposta, /Posso ajudar com temas como:/);
    assert.match(r.json.resposta, /página de Contato/);
    assert.deepEqual(modelosDasChamadas(servidor), [
      '1:modelo-g1-1',
      '1:modelo-g1-2',
      '2:modelo-g2-1',
    ]);
    assert.doesNotMatch(JSON.stringify(r.json), /modelo-g|segredo_teste|openai|groq|rotação|evidência/i);
    semDiagnosticoPublico(r.json);
    semDiagnosticoPublico((await c.get('/faq')).texto);
    assert.ok(infos.filter((m) => /sem_resposta_evidencia/.test(m)).length === 3);
    assert.ok(infos.every((m) => !/modelo-g|segredo_teste|openai|groq/.test(m)));

    // Registro só no resultado final, uma vez, e um único log de uso.
    const guardadas = amb.db.prepare('SELECT pergunta, origem FROM chat_perguntas_sem_resposta').all();
    assert.equal(guardadas.length, 1);
    assert.equal(guardadas[0].pergunta, PERGUNTA_EVIDENCIA);
    assert.equal(guardadas[0].origem, 'blog');
    const logs = amb.db.prepare('SELECT resultado FROM chat_logs ORDER BY id ASC').all().map((l) => l.resultado);
    assert.deepEqual(logs, ['sem_base']);
  } finally {
    console.info = infoOriginal;
    await amb.fechar();
    await servidor.fechar();
  }
});

test('AB-027: sem resposta com evidência seguida de cota continua para o seguinte e respeita cooldown', async () => {
  const servidor = await iniciarProvedoresFalsos({
    'modelo-g1-1': { modo: 'sem_resposta' },
    'modelo-g1-2': { modo: 'quota', retryAfter: 30 },
    'modelo-g2-1': { modo: 'ok', resposta: 'Resposta do terceiro candidato.' },
  });
  const amb = await criarAmbienteTeste({ env: envTresCandidatos(servidor) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const r = await c.postJson('/chat', { _csrf: token, mensagem: PERGUNTA_EVIDENCIA });
    assert.equal(r.status, 200);
    assert.equal(r.json.fonte, 'model');
    assert.equal(r.json.resposta, 'Resposta do terceiro candidato.');
    assert.deepEqual(modelosDasChamadas(servidor), [
      '1:modelo-g1-1',
      '1:modelo-g1-2',
      '2:modelo-g2-1',
    ]);
    semDiagnosticoPublico(r.json);

    servidor.estado.chamadas.length = 0;
    const r2 = await c.postJson('/chat', { _csrf: token, mensagem: PERGUNTA_EVIDENCIA });
    assert.equal(r2.status, 200);
    assert.equal(r2.json.fonte, 'model');
    assert.deepEqual(modelosDasChamadas(servidor), ['1:modelo-g1-1', '2:modelo-g2-1']);
  } finally {
    await amb.fechar();
    await servidor.fechar();
  }
});

test('AB-027: resposta direta da base continua sem chamar modelo e sem diagnóstico público', async () => {
  const servidor = await iniciarProvedoresFalsos();
  const amb = await criarAmbienteTeste({ env: envTresCandidatos(servidor) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const r = await c.postJson('/chat', { _csrf: token, mensagem: 'O que é o AideHandle?' });
    assert.equal(r.status, 200);
    assert.equal(r.json.fonte, 'direct');
    assert.equal(r.json.sem_base, false);
    assert.match(r.json.resposta, /O AideHandle é a plataforma/);
    assert.equal(servidor.estado.chamadas.length, 0);
    semDiagnosticoPublico(r.json);
    semDiagnosticoPublico((await c.get('/faq')).texto);
  } finally {
    await amb.fechar();
    await servidor.fechar();
  }
});

test('AB-027 regressão AB-026: cota continua subindo para o próximo e respeitando cooldown', async () => {
  const servidor = await iniciarProvedoresFalsos({
    'modelo-g1-1': { modo: 'quota', retryAfter: 10 },
  });
  const amb = await criarAmbienteTeste({ env: envTresCandidatos(servidor) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const r = await c.postJson('/chat', { _csrf: token, mensagem: PERGUNTA_EVIDENCIA });
    assert.equal(r.status, 200);
    assert.equal(r.json.fonte, 'model');
    assert.deepEqual(modelosDasChamadas(servidor), ['1:modelo-g1-1', '1:modelo-g1-2']);
    semDiagnosticoPublico(r.json);

    servidor.estado.chamadas.length = 0;
    const durante = await c.postJson('/chat', { _csrf: token, mensagem: 'Outra pergunta nova sobre robótica lunar' });
    assert.equal(durante.status, 200);
    assert.deepEqual(modelosDasChamadas(servidor), ['1:modelo-g1-2']);

    amb.avancar(10000);
    servidor.estado.chamadas.length = 0;
    servidor.estado.roteiro['modelo-g1-1'] = { modo: 'ok', resposta: 'Resposta do primeiro de volta.' };
    const voltou = await c.postJson('/chat', { _csrf: token, mensagem: 'Mais uma pergunta nova sobre robótica solar' });
    assert.equal(voltou.status, 200);
    assert.equal(voltou.json.resposta, 'Resposta do primeiro de volta.');
    assert.deepEqual(modelosDasChamadas(servidor), ['1:modelo-g1-1']);
  } finally {
    await amb.fechar();
    await servidor.fechar();
  }
});
