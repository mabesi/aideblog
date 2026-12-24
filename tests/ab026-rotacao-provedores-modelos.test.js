import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { carregarConfig } from '../src/config.js';
import { listarFaqAdmin, atualizarPerguntaFaq } from '../src/services/faq.js';
import { atualizarArtigo } from '../src/services/artigos.js';
import { obterMotorChat } from '../src/services/chat.js';

const CHAVE_G1 = 'segredo_teste_g1_ab026';
const CHAVE_G2 = 'segredo_teste_g2_ab026';
const CHAVE_G3 = 'segredo_teste_g3_ab026';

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
      estado.chamadas.push({
        grupo,
        modelo,
        caminho,
        headers: req.headers,
        body: json,
      });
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
      if (regra.modo === 'auth') {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'invalid api key' } }));
        return;
      }
      if (regra.modo === 'model_deprecated') {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'model is deprecated' } }));
        return;
      }
      if (regra.modo === 'model_not_included') {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'modelo não incluído na rota deste provedor' } }));
        return;
      }
      if (regra.modo === 'model_outside_client') {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          error: { message: 'this model is only available through the official client' },
        }));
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

function envDoisGrupos(servidor, extras = {}) {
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
    MODEL_NAME_2_2: 'modelo-g2-2',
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

test('AB-026: lê grupos/modelos numerados na ordem, com buraco, grupo incompleto ignorado e duplicado deduplicado', () => {
  const avisos = [];
  const warnOriginal = console.warn;
  console.warn = (...args) => { avisos.push(args.map(String).join(' ')); };
  try {
    const cfg = carregarConfig({
      MODEL_PROVIDER_2: 'openai',
      MODEL_BASE_URL_2: 'http://fake.exemplo/g2/v1/',
      MODEL_API_KEY_2: CHAVE_G2,
      MODEL_NAME_2_10: 'modelo-b',
      MODEL_NAME_2_2: 'modelo-a',
      MODEL_NAME_2_5: '   ',
      MODEL_PROVIDER_4: 'groq',
      MODEL_API_KEY_4: CHAVE_G3,
      MODEL_NAME_4_1: 'modelo-c',
      MODEL_NAME_4_3: 'modelo-a',
      MODEL_PROVIDER_1: 'openai',
      MODEL_API_KEY_1: CHAVE_G1,
      MODEL_NAME_1_1: 'modelo-a',
      MODEL_PROVIDER_3: 'anthropic',
      MODEL_PROVIDER_5: 'openai',
      MODEL_API_KEY_5: CHAVE_G1,
      MODEL_PROVIDER_6: 'openai',
      MODEL_API_KEY_6: CHAVE_G1,
      MODEL_NAME_6_1: 'modelo-a',
    });
    assert.deepEqual(
      cfg.chatModelCandidates.map((c) => ({
        grupo: c.grupo,
        provedor: c.provedor,
        baseUrl: c.baseUrl,
        modelo: c.modelo,
      })),
      [
        { grupo: 1, provedor: 'openai', baseUrl: '', modelo: 'modelo-a' },
        { grupo: 2, provedor: 'openai', baseUrl: 'http://fake.exemplo/g2/v1', modelo: 'modelo-a' },
        { grupo: 2, provedor: 'openai', baseUrl: 'http://fake.exemplo/g2/v1', modelo: 'modelo-b' },
        { grupo: 4, provedor: 'groq', baseUrl: '', modelo: 'modelo-c' },
        { grupo: 4, provedor: 'groq', baseUrl: '', modelo: 'modelo-a' },
      ],
    );
    assert.equal(cfg.chatModelCandidates[0].apiKey, CHAVE_G1);
    assert.equal(cfg.chatModelCandidates[1].apiKey, CHAVE_G2);
    assert.equal(JSON.stringify(cfg.chatModelCandidates).includes('segredo_teste'), false);
    assert.ok(avisos.some((m) => /grupo 3/.test(m) && /chave/.test(m) && /modelo/.test(m)));
    assert.ok(avisos.some((m) => /grupo 5/.test(m) && /modelo/.test(m)));
    assert.ok(avisos.every((m) => !m.includes('segredo_teste')));
  } finally {
    console.warn = warnOriginal;
  }
});

test('AB-026: precedência — grupo numerado válido vence; senão MODEL_NAME_1..3; senão MODEL_NAME único', () => {
  const warnOriginal = console.warn;
  console.warn = () => {};
  try {
    const comGrupo = carregarConfig({
      MODEL_NAME: 'legado-unico',
      MODEL_NAME_1: 'legado-1',
      MODEL_PROVIDER: 'openai',
      MODEL_API_KEY: 'segredo_legado',
      MODEL_BASE_URL: 'http://legado/v1',
      MODEL_PROVIDER_2: 'groq',
      MODEL_BASE_URL_2: 'http://fake/g2/v1',
      MODEL_API_KEY_2: CHAVE_G2,
      MODEL_NAME_2_1: 'numerado-a',
      MODEL_NAME_2_2: 'numerado-b',
    });
    assert.deepEqual(comGrupo.chatModelCandidates.map((c) => [c.grupo, c.modelo]), [
      [2, 'numerado-a'],
      [2, 'numerado-b'],
    ]);
    assert.equal(comGrupo.chatModelCandidates[0].apiKey, CHAVE_G2);

    const comLegadoTres = carregarConfig({
      MODEL_PROVIDER: 'openai',
      MODEL_API_KEY: 'segredo_legado',
      MODEL_BASE_URL: 'http://legado/v1',
      MODEL_NAME: 'legado-unico',
      MODEL_NAME_1: 'legado-1',
      MODEL_NAME_2: 'legado-2',
      MODEL_NAME_3: 'legado-3',
      MODEL_PROVIDER_9: 'groq',
    });
    assert.deepEqual(comLegadoTres.chatModelCandidates.map((c) => [c.grupo, c.modelo]), [
      [1, 'legado-1'],
      [1, 'legado-2'],
      [1, 'legado-3'],
    ]);

    const unico = carregarConfig({
      MODEL_PROVIDER: 'openai',
      MODEL_API_KEY: 'segredo_legado',
      MODEL_NAME: 'modelo-unico',
    });
    assert.deepEqual(unico.chatModelCandidates.map((c) => [c.grupo, c.modelo]), [
      [1, 'modelo-unico'],
    ]);
  } finally {
    console.warn = warnOriginal;
  }
});

test('AB-026: resposta direta não chama modelo; primeiro candidato responde e nenhum outro é chamado', async () => {
  const servidor = await iniciarProvedoresFalsos();
  const amb = await criarAmbienteTeste({ env: envDoisGrupos(servidor) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);

    const direta = await c.postJson('/chat', { _csrf: token, mensagem: 'O que é o AideHandle?' });
    assert.equal(direta.status, 200);
    assert.equal(direta.json.fonte, 'direct');
    assert.equal(servidor.estado.chamadas.length, 0);

    const criativa = await c.postJson('/chat', { _csrf: token, mensagem: 'Quero um resumo criativo sobre robótica espacial' });
    assert.equal(criativa.status, 200);
    assert.equal(criativa.json.fonte, 'model');
    assert.equal(criativa.json.resposta, 'Resposta de teste do assistente.');
    assert.deepEqual(modelosDasChamadas(servidor), ['1:modelo-g1-1']);
    assert.equal(servidor.estado.chamadas[0].headers.authorization, `Bearer ${CHAVE_G1}`);
    assert.doesNotMatch(
      JSON.stringify(criativa.json),
      /modelo-g[12]-|segredo_teste|openai|groq|\/g[12]\/v1/i,
    );
  } finally {
    await amb.fechar();
    await servidor.fechar();
  }
});

test('AB-026: cota do modelo 1 sobe para o modelo 2 do mesmo grupo; próximo provedor não é chamado', async () => {
  const servidor = await iniciarProvedoresFalsos({
    'modelo-g1-1': { modo: 'quota', retryAfter: 20 },
  });
  const amb = await criarAmbienteTeste({ env: envDoisGrupos(servidor) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const r = await c.postJson('/chat', { _csrf: token, mensagem: 'Quero um resumo criativo sobre robótica espacial' });
    assert.equal(r.status, 200);
    assert.equal(r.json.fonte, 'model');
    assert.deepEqual(modelosDasChamadas(servidor), ['1:modelo-g1-1', '1:modelo-g1-2']);
    assert.doesNotMatch(JSON.stringify(r.json), /modelo-g[12]-|segredo_teste|openai|groq/i);
  } finally {
    await amb.fechar();
    await servidor.fechar();
  }
});

test('AB-026: modelo depreciado, não incluído ou fora do cliente sobe para o próximo modelo', async () => {
  const servidor = await iniciarProvedoresFalsos({
    'modelo-g1-1': { modo: 'model_deprecated' },
    'modelo-g1-2': { modo: 'model_not_included' },
    'modelo-g1-3': { modo: 'model_outside_client' },
  });
  const env = {
    MODEL_PROVIDER_1: 'openai',
    MODEL_BASE_URL_1: `${servidor.url}/g1/v1`,
    MODEL_API_KEY_1: CHAVE_G1,
    MODEL_NAME_1_1: 'modelo-g1-1',
    MODEL_NAME_1_2: 'modelo-g1-2',
    MODEL_NAME_1_3: 'modelo-g1-3',
    MODEL_PROVIDER_2: 'groq',
    MODEL_BASE_URL_2: `${servidor.url}/g2/v1`,
    MODEL_API_KEY_2: CHAVE_G2,
    MODEL_NAME_2_1: 'modelo-g2-1',
    MODEL_TIMEOUT_MS: '5000',
    CHAT_LIMITE_POR_VISITANTE: '50',
  };
  const amb = await criarAmbienteTeste({ env });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const r = await c.postJson('/chat', { _csrf: token, mensagem: 'Quero um resumo criativo sobre robótica espacial' });
    assert.equal(r.status, 200);
    assert.equal(r.json.fonte, 'model');
    assert.deepEqual(modelosDasChamadas(servidor), [
      '1:modelo-g1-1',
      '1:modelo-g1-2',
      '1:modelo-g1-3',
      '2:modelo-g2-1',
    ]);
    assert.doesNotMatch(JSON.stringify(r.json), /modelo-g|segredo_teste|openai|groq/i);
  } finally {
    await amb.fechar();
    await servidor.fechar();
  }
});

test('AB-026: cota de conta e chave inválida pulam o grupo inteiro e sobem para o próximo provedor', async () => {
  const servidor = await iniciarProvedoresFalsos({
    'modelo-g1-1': { modo: 'auth' },
  });
  const amb = await criarAmbienteTeste({ env: envDoisGrupos(servidor) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const primeira = await c.postJson('/chat', { _csrf: token, mensagem: 'Quero um resumo criativo sobre robótica espacial' });
    assert.equal(primeira.status, 200);
    assert.equal(primeira.json.fonte, 'model');
    assert.deepEqual(modelosDasChamadas(servidor), ['1:modelo-g1-1', '2:modelo-g2-1']);
    assert.equal(servidor.estado.chamadas[1].headers.authorization, `Bearer ${CHAVE_G2}`);
    assert.doesNotMatch(JSON.stringify(primeira.json), /modelo-g|segredo_teste|openai|groq|invalid api key/i);

    amb.avancar(16 * 60 * 1000);
    servidor.estado.chamadas.length = 0;
    servidor.estado.roteiro['modelo-g1-1'] = {
      modo: 'quota',
      retryAfter: 25,
      mensagem: 'insufficient_quota: account billing limit',
    };
    const segunda = await c.postJson('/chat', { _csrf: token, mensagem: 'Outra pergunta nova sobre robótica lunar' });
    assert.equal(segunda.status, 200);
    assert.equal(segunda.json.fonte, 'model');
    assert.deepEqual(modelosDasChamadas(servidor), ['1:modelo-g1-1', '2:modelo-g2-1']);
    assert.doesNotMatch(JSON.stringify(segunda.json), /modelo-g|segredo_teste|openai|groq|insufficient_quota/i);
  } finally {
    await amb.fechar();
    await servidor.fechar();
  }
});

test('AB-026: falha temporária sobe para o próximo candidato sem repetir o mesmo na pergunta e respeita espera de 1 minuto', async () => {
  const servidor = await iniciarProvedoresFalsos({
    'modelo-g1-1': { modo: 'temporary' },
    'modelo-g1-2': { modo: 'temporary' },
  });
  const amb = await criarAmbienteTeste({ env: envDoisGrupos(servidor) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const primeira = await c.postJson('/chat', { _csrf: token, mensagem: 'Quero um resumo criativo sobre robótica espacial' });
    assert.equal(primeira.status, 200);
    assert.equal(primeira.json.fonte, 'model');
    assert.deepEqual(modelosDasChamadas(servidor), [
      '1:modelo-g1-1',
      '1:modelo-g1-2',
      '2:modelo-g2-1',
    ]);

    servidor.estado.chamadas.length = 0;
    const duranteEspera = await c.postJson('/chat', { _csrf: token, mensagem: 'Outra pergunta nova sobre robótica lunar' });
    assert.equal(duranteEspera.status, 200);
    assert.deepEqual(modelosDasChamadas(servidor), ['2:modelo-g2-1']);

    amb.avancar(60000);
    servidor.estado.chamadas.length = 0;
    const aposEspera = await c.postJson('/chat', { _csrf: token, mensagem: 'Mais uma pergunta nova sobre robótica solar' });
    assert.equal(aposEspera.status, 200);
    assert.deepEqual(modelosDasChamadas(servidor), [
      '1:modelo-g1-1',
      '1:modelo-g1-2',
      '2:modelo-g2-1',
    ]);
  } finally {
    await amb.fechar();
    await servidor.fechar();
  }
});

test('AB-026: todos bloqueados devolvem erro padronizado com menor espera conhecida, sem vazar provedor/modelo/rota', async () => {
  const infos = [];
  const infoOriginal = console.info;
  console.info = (...args) => { infos.push(args.map(String).join(' ')); };
  const servidor = await iniciarProvedoresFalsos({
    'modelo-g1-1': { modo: 'quota', retryAfter: 30 },
    'modelo-g1-2': { modo: 'quota' },
    'modelo-g2-1': { modo: 'quota', retryAfter: 12 },
    'modelo-g2-2': { modo: 'quota' },
  });
  const amb = await criarAmbienteTeste({ env: envDoisGrupos(servidor) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const r = await c.postJson('/chat', { _csrf: token, mensagem: 'Quero um resumo criativo sobre robótica espacial' });
    assert.equal(r.status, 429);
    assert.equal(r.json.erro.codigo, 'limite_provedor');
    assert.equal(r.json.erro.tipo, 'quota');
    assert.equal(r.json.erro.espera_segundos, 12);
    assert.match(r.json.erro.mensagem, /bastante procura agora/);
    assert.doesNotMatch(r.json.erro.mensagem, /provedor|modelo/i);
    assert.equal(r.headers.get('retry-after'), '12');
    assert.deepEqual(modelosDasChamadas(servidor), [
      '1:modelo-g1-1',
      '1:modelo-g1-2',
      '2:modelo-g2-1',
      '2:modelo-g2-2',
    ]);
    assert.doesNotMatch(
      JSON.stringify(r.json),
      /modelo-g|segredo_teste|openai|groq|\/g[12]\/v1|rate limit/i,
    );
    assert.ok(infos.some((m) => /grupo 1 modelo 1/.test(m) && /erro quota/.test(m)));
    assert.ok(infos.some((m) => /grupo 2 modelo 2/.test(m) && /erro quota/.test(m)));
    assert.ok(infos.every((m) => !/modelo-g|segredo_teste|openai|groq/.test(m)));

    // Enquanto todos esperam, resposta direta da base continua sem chamar modelo.
    servidor.estado.chamadas.length = 0;
    const direta = await c.postJson('/chat', { _csrf: token, mensagem: 'O que é o AideHandle?' });
    assert.equal(direta.status, 200);
    assert.equal(direta.json.fonte, 'direct');
    assert.equal(servidor.estado.chamadas.length, 0);
  } finally {
    console.info = infoOriginal;
    await amb.fechar();
    await servidor.fechar();
  }
});

test('AB-026: candidato em espera é pulado na pergunta seguinte e volta à posição após a espera (relógio falso)', async () => {
  const servidor = await iniciarProvedoresFalsos({
    'modelo-g1-1': { modo: 'quota', retryAfter: 10 },
  });
  const amb = await criarAmbienteTeste({ env: envDoisGrupos(servidor) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const primeira = await c.postJson('/chat', { _csrf: token, mensagem: 'Quero um resumo criativo sobre robótica espacial' });
    assert.equal(primeira.status, 200);
    assert.deepEqual(modelosDasChamadas(servidor), ['1:modelo-g1-1', '1:modelo-g1-2']);

    servidor.estado.chamadas.length = 0;
    const pulado = await c.postJson('/chat', { _csrf: token, mensagem: 'Outra pergunta nova sobre robótica lunar' });
    assert.equal(pulado.status, 200);
    assert.deepEqual(modelosDasChamadas(servidor), ['1:modelo-g1-2']);

    amb.avancar(9000);
    servidor.estado.chamadas.length = 0;
    servidor.estado.roteiro['modelo-g1-1'] = { modo: 'ok', resposta: 'Resposta do assistente 1 de volta.' };
    const aindaEspera = await c.postJson('/chat', { _csrf: token, mensagem: 'Mais uma pergunta nova sobre robótica solar' });
    assert.equal(aindaEspera.status, 200);
    assert.deepEqual(modelosDasChamadas(servidor), ['1:modelo-g1-2']);

    amb.avancar(1000);
    servidor.estado.chamadas.length = 0;
    const voltou = await c.postJson('/chat', { _csrf: token, mensagem: 'Pergunta nova sobre robótica marciana' });
    assert.equal(voltou.status, 200);
    assert.equal(voltou.json.resposta, 'Resposta do assistente 1 de volta.');
    assert.deepEqual(modelosDasChamadas(servidor), ['1:modelo-g1-1']);
  } finally {
    await amb.fechar();
    await servidor.fechar();
  }
});

test('AB-026 (ajustado pela AB-027): sem resposta da base, sem resposta sem evidência e limite interno não chamam outro candidato', async () => {
  const servidor = await iniciarProvedoresFalsos({
    'modelo-g1-1': { modo: 'sem_resposta' },
  });
  const amb = await criarAmbienteTeste({
    env: envDoisGrupos(servidor, { CHAT_LIMITE_POR_VISITANTE: '1' }),
  });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);

    // Sem resposta da base (antes do modelo): não chama nenhum candidato.
    const baseSemResposta = await c.postJson('/chat', { _csrf: token, mensagem: 'Olá' });
    assert.equal(baseSemResposta.status, 200);
    assert.equal(baseSemResposta.json.sem_base, true);
    assert.equal(baseSemResposta.json.sem_resposta, true);
    assert.equal(servidor.estado.chamadas.length, 0);
  } finally {
    await amb.fechar();
    await servidor.fechar();
  }

  const servidor2 = await iniciarProvedoresFalsos({
    'modelo-g1-1': { modo: 'sem_resposta' },
  });
  const amb2 = await criarAmbienteTeste({
    env: envDoisGrupos(servidor2, { CHAT_LIMITE_POR_VISITANTE: '2' }),
  });
  try {
    const c = new Cliente(amb2.baseUrl);
    const token = await tokenChat(c);
    const semRespostaModelo = await c.postJson('/chat', {
      _csrf: token,
      mensagem: 'qual a receita de lasanha da vovó?',
    });
    assert.equal(semRespostaModelo.status, 200);
    assert.equal(semRespostaModelo.json.sem_base, true);
    assert.equal(semRespostaModelo.json.sem_resposta, true);
    assert.deepEqual(modelosDasChamadas(servidor2), ['1:modelo-g1-1']);
  } finally {
    await amb2.fechar();
    await servidor2.fechar();
  }

  const servidor3 = await iniciarProvedoresFalsos({
    'modelo-g1-1': { modo: 'quota', retryAfter: 15 },
  });
  const amb3 = await criarAmbienteTeste({
    env: envDoisGrupos(servidor3, { CHAT_LIMITE_POR_VISITANTE: '1' }),
  });
  try {
    const c = new Cliente(amb3.baseUrl);
    const token = await tokenChat(c);
    const primeira = await c.postJson('/chat', {
      _csrf: token,
      mensagem: 'Quero um resumo criativo sobre robótica espacial',
    });
    assert.equal(primeira.status, 200);
    assert.deepEqual(modelosDasChamadas(servidor3), ['1:modelo-g1-1', '1:modelo-g1-2']);
    const segunda = await c.postJson('/chat', {
      _csrf: token,
      mensagem: 'Outra pergunta nova sobre robótica lunar',
    });
    assert.equal(segunda.status, 429);
    assert.equal(segunda.json.erro.codigo, 'limite_chat');
    assert.deepEqual(modelosDasChamadas(servidor3), ['1:modelo-g1-1', '1:modelo-g1-2']);
    const logs = amb3.db.prepare('SELECT resultado FROM chat_logs ORDER BY id ASC').all().map((l) => l.resultado);
    assert.deepEqual(logs, ['respondido', 'limite']);
  } finally {
    await amb3.fechar();
    await servidor3.fechar();
  }
});

test('AB-026: edição de FAQ e artigo atualiza a base de todas as instâncias dos grupos', async () => {
  const servidor = await iniciarProvedoresFalsos();
  const amb = await criarAmbienteTeste({ env: envDoisGrupos(servidor) });
  try {
    const entradaInicial = obterMotorChat({ db: amb.db, config: amb.config, agora: amb.agora() });
    assert.equal(entradaInicial.motores.length, 4);
    const motoresOriginais = entradaInicial.motores.map((m) => m.motor);

    const alvo = listarFaqAdmin(amb.db)
      .flatMap((g) => g.perguntas)
      .find((p) => p.pergunta === 'O que é o AideHandle?');
    const novaResposta = 'O AideHandle conecta o assistente que você já usa; base atualizada nos quatro candidatos.';
    const editado = atualizarPerguntaFaq(
      amb.db,
      alvo.id,
      {
        grupo_id: String(alvo.grupo_id),
        pergunta: alvo.pergunta,
        resposta: novaResposta,
        ordem: String(alvo.ordem),
        destino: alvo.destino,
        publicado: true,
      },
      { agora: amb.agora() },
    );
    assert.equal(editado.erros ? Object.keys(editado.erros).length : 0, 0);
    const entradaAposFaq = obterMotorChat({ db: amb.db, config: amb.config, agora: amb.agora() });
    assert.deepEqual(entradaAposFaq.motores.map((m) => m.motor), motoresOriginais);
    for (const registro of entradaAposFaq.motores) {
      const direta = await registro.motor.ask('O que é o AideHandle?');
      assert.equal(direta.ok, true);
      assert.equal(direta.source, 'direct');
      assert.equal(direta.text, novaResposta);
    }

    const artigo = amb.db
      .prepare("SELECT id, conteudo_md FROM artigos WHERE slug = 'como-conectar-seu-assistente-em-cinco-minutos'")
      .get();
    const novoConteudo = `${artigo.conteudo_md}\n\n## Xilofone violeta\n\nO xilofone violeta é um detalhe novo do artigo dos grupos.`;
    const artigoAtualizado = atualizarArtigo(amb.db, artigo.id, { conteudo: novoConteudo }, { agora: amb.agora() });
    assert.equal(artigoAtualizado.erros ? Object.keys(artigoAtualizado.erros).length : 0, 0);
    const entradaAposArtigo = obterMotorChat({ db: amb.db, config: amb.config, agora: amb.agora() });
    assert.deepEqual(entradaAposArtigo.motores.map((m) => m.motor), motoresOriginais);
    for (const registro of entradaAposArtigo.motores) {
      assert.ok(registro.motor.getStats().chunkCount >= 1);
    }
    assert.ok(entradaAposArtigo.base.documents.some((doc) => /xilofone violeta/i.test(doc.text || doc.title || '')));
  } finally {
    await amb.fechar();
    await servidor.fechar();
  }
});

test('AB-026: rota OpenCode Go envia x-opencode-session estável do serviço, sem dado do visitante', async () => {
  const servidor = await iniciarProvedoresFalsos();
  const env = {
    MODEL_PROVIDER_1: 'opencode-go',
    MODEL_BASE_URL_1: `${servidor.url}/g1/v1`,
    MODEL_API_KEY_1: CHAVE_G1,
    MODEL_NAME_1_1: 'modelo-opencode-1',
    MODEL_PROVIDER_2: 'openai',
    MODEL_BASE_URL_2: `${servidor.url}/g2/v1`,
    MODEL_API_KEY_2: CHAVE_G2,
    MODEL_NAME_2_1: 'modelo-g2-1',
    MODEL_TIMEOUT_MS: '5000',
    CHAT_LIMITE_POR_VISITANTE: '50',
  };
  const amb = await criarAmbienteTeste({ env });
  try {
    const c1 = new Cliente(amb.baseUrl);
    const token1 = await tokenChat(c1);
    const r1 = await c1.postJson('/chat', { _csrf: token1, mensagem: 'Quero um resumo criativo sobre robótica espacial' });
    assert.equal(r1.status, 200);
    const c2 = new Cliente(amb.baseUrl);
    const token2 = await tokenChat(c2);
    const r2 = await c2.postJson('/chat', { _csrf: token2, mensagem: 'Outra pergunta nova sobre robótica lunar' });
    assert.equal(r2.status, 200);
    assert.equal(servidor.estado.chamadas.length, 2);
    const sessao1 = servidor.estado.chamadas[0].headers['x-opencode-session'];
    const sessao2 = servidor.estado.chamadas[1].headers['x-opencode-session'];
    assert.ok(typeof sessao1 === 'string' && sessao1.length >= 16);
    assert.equal(sessao1, sessao2);
    assert.notEqual(sessao1, token1);
    assert.notEqual(sessao1, token2);
    assert.doesNotMatch(sessao1, new RegExp(`${token1}|${token2}|${CHAVE_G1}`, 'i'));
  } finally {
    await amb.fechar();
    await servidor.fechar();
  }
});

test('AB-026: sem chave ou nome de modelo fixo no código de configuração/chat e sem chaves no repositório de testes', () => {
  const configFonte = fs.readFileSync(new URL('../src/config.js', import.meta.url), 'utf8');
  const chatFonte = fs.readFileSync(new URL('../src/services/chat.js', import.meta.url), 'utf8');
  const fontes = configFonte + chatFonte;
  assert.doesNotMatch(fontes, /MODEL_NAME_\d+_\d+\s*[:=]\s*['"][^'"]+['"]/);
  assert.doesNotMatch(fontes, /apiKey\s*[:=]\s*['"][a-zA-Z0-9_-]{12,}['"]/);
  assert.doesNotMatch(fontes, /segredo_teste_|modelo-g[123]-/);
  assert.match(configFonte, /MODEL_PROVIDER_/);
  assert.match(configFonte, /MODEL_NAME_/);
  assert.match(configFonte, /MODEL_API_KEY_/);
  assert.doesNotMatch(fontes, /sk-[a-zA-Z0-9]{16,}|gsk_[a-zA-Z0-9]{16,}/);
});
