import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { listarFaqAdmin, atualizarPerguntaFaq } from '../src/services/faq.js';
import { obterMotorChat, gerarRespostaChat } from '../src/services/chat.js';
import { sha256 } from '../src/lib/senha.js';

const PERGUNTA_MODELO = 'Quero um resumo criativo sobre robótica espacial';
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
      estado.chamadas.push({ grupo, modelo });
      const regra = estado.roteiro[`g${grupo}:${modelo}`] || estado.roteiro[modelo] || { modo: 'ok' };
      if (regra.modo === 'quota') {
        const headers = { 'Content-Type': 'application/json' };
        if (regra.retryAfter !== undefined && regra.retryAfter !== null) {
          headers['Retry-After'] = String(regra.retryAfter);
        }
        res.writeHead(429, headers);
        res.end(JSON.stringify({ error: { message: regra.mensagem || 'rate limit reached for model' } }));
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

function envDoisCandidatos(servidor, extras = {}) {
  return {
    MODEL_PROVIDER_1: 'openai',
    MODEL_BASE_URL_1: `${servidor.url}/g1/v1`,
    MODEL_API_KEY_1: 'segredo_teste_ab030_g1',
    MODEL_NAME_1_1: 'modelo-g1-1',
    MODEL_PROVIDER_2: 'groq',
    MODEL_BASE_URL_2: `${servidor.url}/g2/v1`,
    MODEL_API_KEY_2: 'segredo_teste_ab030_g2',
    MODEL_NAME_2_1: 'modelo-g2-1',
    MODEL_TIMEOUT_MS: '5000',
    CHAT_LIMITE_POR_VISITANTE: '50',
    ...extras,
  };
}

function envUmCandidato(servidor, extras = {}) {
  return {
    MODEL_PROVIDER_1: 'openai',
    MODEL_BASE_URL_1: `${servidor.url}/g1/v1`,
    MODEL_API_KEY_1: 'segredo_teste_ab030_g1',
    MODEL_NAME_1_1: 'modelo-g1-1',
    MODEL_TIMEOUT_MS: '5000',
    CHAT_LIMITE_POR_VISITANTE: '50',
    ...extras,
  };
}

function envTresCandidatos(servidor) {
  return {
    MODEL_PROVIDER_1: 'openai',
    MODEL_BASE_URL_1: `${servidor.url}/g1/v1`,
    MODEL_API_KEY_1: 'segredo_teste_ab030_g1',
    MODEL_NAME_1_1: 'modelo-g1-1',
    MODEL_NAME_1_2: 'modelo-g1-2',
    MODEL_PROVIDER_2: 'groq',
    MODEL_BASE_URL_2: `${servidor.url}/g2/v1`,
    MODEL_API_KEY_2: 'segredo_teste_ab030_g2',
    MODEL_NAME_2_1: 'modelo-g2-1',
    MODEL_TIMEOUT_MS: '5000',
    CHAT_LIMITE_POR_VISITANTE: '50',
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

test('AB-030: cooldown vencido é removido na leitura, rechecado e responde sem reiniciar o serviço', async () => {
  const infos = [];
  const infoOriginal = console.info;
  console.info = (...args) => { infos.push(args.map(String).join(' ')); };
  const servidor = await iniciarProvedoresFalsos({
    'modelo-g1-1': { modo: 'quota', retryAfter: 5 },
    'modelo-g2-1': { modo: 'quota', retryAfter: 120 },
  });
  const amb = await criarAmbienteTeste({ env: envDoisCandidatos(servidor) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const primeira = await c.postJson('/chat', { _csrf: token, mensagem: PERGUNTA_MODELO });
    assert.equal(primeira.status, 429);
    assert.deepEqual(modelosDasChamadas(servidor), ['1:modelo-g1-1', '2:modelo-g2-1']);

    amb.avancar(5000);
    servidor.estado.chamadas.length = 0;
    servidor.estado.roteiro['modelo-g1-1'] = { modo: 'ok', resposta: 'Resposta após espera vencida.' };
    const segunda = await c.postJson('/chat', { _csrf: token, mensagem: PERGUNTA_MODELO });
    assert.equal(segunda.status, 200);
    assert.equal(segunda.json.fonte, 'model');
    assert.equal(segunda.json.resposta, 'Resposta após espera vencida.');
    assert.deepEqual(modelosDasChamadas(servidor), ['1:modelo-g1-1']);
    assert.ok(infos.some((m) => /grupo 1 modelo 1/.test(m) && /espera_vencida_rechecada/.test(m)));
    assert.ok(infos.some((m) => /grupo 1 modelo 1/.test(m) && /sucesso_pos_rechecagem/.test(m)));
    assert.ok(infos.every((m) => !/modelo-g|segredo_teste|robótica|lasanha/.test(m)));
  } finally {
    console.info = infoOriginal;
    await amb.fechar();
    await servidor.fechar();
  }
});

test('AB-030: todos em espera ativa devolvem indisponibilidade acolhedora uma única vez, sem martelar candidatos', async () => {
  const infos = [];
  const infoOriginal = console.info;
  console.info = (...args) => { infos.push(args.map(String).join(' ')); };
  const servidor = await iniciarProvedoresFalsos({
    'modelo-g1-1': { modo: 'quota', retryAfter: 120 },
    'modelo-g2-1': { modo: 'quota', retryAfter: 180 },
  });
  const amb = await criarAmbienteTeste({ env: envDoisCandidatos(servidor) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const primeira = await c.postJson('/chat', { _csrf: token, mensagem: PERGUNTA_MODELO });
    assert.equal(primeira.status, 429);
    assert.equal(servidor.estado.chamadas.length, 2);
    infos.length = 0;

    const segunda = await c.postJson('/chat', { _csrf: token, mensagem: PERGUNTA_MODELO });
    assert.equal(segunda.status, 429);
    assert.equal(segunda.json.erro.tipo, 'quota');
    assert.match(segunda.json.erro.mensagem, /bastante procura agora/);
    assert.doesNotMatch(segunda.json.erro.mensagem, /provedor|modelo|limite do provedor|espere|tempo restante|00:/i);
    assert.equal(segunda.headers.get('retry-after'), '120');
    assert.equal(servidor.estado.chamadas.length, 2, 'esperas ativas não devem martelar o provedor');
    assert.ok(infos.some((m) => /grupo 1 modelo 1/.test(m) && /espera_ativa/.test(m)));
    assert.ok(infos.some((m) => /grupo 2 modelo 1/.test(m) && /espera_ativa/.test(m)));
    assert.ok(infos.every((m) => !/espera_vencida_rechecada|modelo-g|segredo_teste|robótica/.test(m)));
  } finally {
    console.info = infoOriginal;
    await amb.fechar();
    await servidor.fechar();
  }
});

test('AB-030: resposta direta da base funciona com todos os modelos em espera, sem erro de cota', async () => {
  const servidor = await iniciarProvedoresFalsos({
    'modelo-g1-1': { modo: 'quota', retryAfter: 120 },
    'modelo-g2-1': { modo: 'temporary' },
  });
  const amb = await criarAmbienteTeste({ env: envDoisCandidatos(servidor) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const primeira = await c.postJson('/chat', { _csrf: token, mensagem: PERGUNTA_MODELO });
    assert.equal(primeira.status, 429);
    assert.equal(servidor.estado.chamadas.length, 2);
    servidor.estado.chamadas.length = 0;

    const direta = await c.postJson('/chat', { _csrf: token, mensagem: 'O que é o AideHandle?' });
    assert.equal(direta.status, 200);
    assert.equal(direta.json.fonte, 'direct');
    assert.equal(direta.json.sem_base, false);
    assert.match(direta.json.resposta, /^O AideHandle é a plataforma/);
    assert.equal(servidor.estado.chamadas.length, 0);
    assert.equal(await c.postJson('/chat', { _csrf: token, mensagem: 'O que é o AideHandle?' }).then((r) => r.status), 200);
  } finally {
    await amb.fechar();
    await servidor.fechar();
  }
});

test('AB-030: erro temporário tem espera curta e sucesso após a espera vencida limpa a espera do candidato e do grupo', async () => {
  const infos = [];
  const infoOriginal = console.info;
  console.info = (...args) => { infos.push(args.map(String).join(' ')); };
  const servidor = await iniciarProvedoresFalsos({
    'modelo-g1-1': { modo: 'temporary' },
  });
  const amb = await criarAmbienteTeste({ env: envUmCandidato(servidor) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const primeira = await c.postJson('/chat', { _csrf: token, mensagem: PERGUNTA_MODELO });
    assert.equal(primeira.status, 502);
    assert.equal(primeira.json.erro.tipo, 'temporary');
    let entrada = obterMotorChat({ db: amb.db, config: amb.config, agora: amb.agora() });
    assert.ok(entrada.cooldowns.size >= 1);
    assert.equal(entrada.cooldowns.has('1|openai|' + servidor.url + '/g1/v1|modelo-g1-1'), true);

    // Com todos em espera e o candidato vencendo em até 30 s, ele é rechecado antes da indisponibilidade.
    amb.avancar(31000);
    servidor.estado.chamadas.length = 0;
    servidor.estado.roteiro['modelo-g1-1'] = { modo: 'ok', resposta: 'Resposta após espera curta.' };
    const segunda = await c.postJson('/chat', { _csrf: token, mensagem: PERGUNTA_MODELO });
    assert.equal(segunda.status, 200);
    assert.equal(segunda.json.resposta, 'Resposta após espera curta.');
    assert.deepEqual(modelosDasChamadas(servidor), ['1:modelo-g1-1']);
    entrada = obterMotorChat({ db: amb.db, config: amb.config, agora: amb.agora() });
    assert.equal(entrada.cooldowns.size, 0);
    assert.equal(entrada.grupoCooldowns.size, 0);
    assert.ok(infos.some((m) => /espera_vencida_rechecada/.test(m)));
    assert.ok(infos.some((m) => /sucesso_pos_rechecagem/.test(m)));

    // Sucesso também limpa espera de grupo ativa (rechecada perto de vencer).
    servidor.estado.chamadas.length = 0;
    servidor.estado.roteiro['modelo-g1-1'] = { modo: 'auth' };
    const terceira = await c.postJson('/chat', { _csrf: token, mensagem: PERGUNTA_MODELO });
    assert.equal(terceira.status, 503);
    entrada = obterMotorChat({ db: amb.db, config: amb.config, agora: amb.agora() });
    assert.equal(entrada.grupoCooldowns.size, 1);
    amb.avancar((15 * 60 - 29) * 1000);
    servidor.estado.chamadas.length = 0;
    servidor.estado.roteiro['modelo-g1-1'] = { modo: 'ok', resposta: 'Resposta após espera de grupo.' };
    const quarta = await c.postJson('/chat', { _csrf: token, mensagem: PERGUNTA_MODELO });
    assert.equal(quarta.status, 200);
    assert.equal(quarta.json.resposta, 'Resposta após espera de grupo.');
    entrada = obterMotorChat({ db: amb.db, config: amb.config, agora: amb.agora() });
    assert.equal(entrada.grupoCooldowns.size, 0);
    assert.equal(entrada.cooldowns.size, 0);
    assert.deepEqual(modelosDasChamadas(servidor), ['1:modelo-g1-1']);
  } finally {
    console.info = infoOriginal;
    await amb.fechar();
    await servidor.fechar();
  }
});

test('AB-030: troca de base ou de configuração não ressuscita espera vencida', async () => {
  const infos = [];
  const infoOriginal = console.info;
  console.info = (...args) => { infos.push(args.map(String).join(' ')); };
  const servidor = await iniciarProvedoresFalsos({
    'modelo-g1-1': { modo: 'temporary' },
  });
  const amb = await criarAmbienteTeste({ env: envUmCandidato(servidor) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const primeira = await c.postJson('/chat', { _csrf: token, mensagem: PERGUNTA_MODELO });
    assert.equal(primeira.status, 502);
    amb.avancar(61000);
    servidor.estado.roteiro['modelo-g1-1'] = { modo: 'ok', resposta: 'Resposta após troca de configuração.' };
    servidor.estado.chamadas.length = 0;
    const alvo = listarFaqAdmin(amb.db).flatMap((g) => g.perguntas).find((p) => p.pergunta === 'O que é IA?');
    const editado = atualizarPerguntaFaq(
      amb.db,
      alvo.id,
      {
        grupo_id: String(alvo.grupo_id),
        pergunta: alvo.pergunta,
        resposta: `${alvo.resposta} Base atualizada para o teste da espera vencida.`,
        ordem: String(alvo.ordem),
        destino: alvo.destino,
        publicado: true,
      },
      { agora: amb.agora() },
    );
    assert.equal(editado.erros ? Object.keys(editado.erros).length : 0, 0);
    const segunda = await c.postJson('/chat', { _csrf: token, mensagem: PERGUNTA_MODELO });
    assert.equal(segunda.status, 200);
    assert.equal(segunda.json.resposta, 'Resposta após troca de configuração.');
    assert.deepEqual(modelosDasChamadas(servidor), ['1:modelo-g1-1']);
    assert.ok(infos.some((m) => /espera_vencida_rechecada/.test(m)));

    // Nova configuração (nova entrada de cache) também não herda espera vencida.
    servidor.estado.roteiro['modelo-g1-1'] = { modo: 'temporary' };
    const terceira = await c.postJson('/chat', { _csrf: token, mensagem: PERGUNTA_MODELO });
    assert.equal(terceira.status, 502);
    amb.avancar(61000);
    servidor.estado.roteiro['modelo-g1-1'] = { modo: 'ok', resposta: 'Resposta após troca de configuração.' };
    servidor.estado.chamadas.length = 0;
    const direto = await gerarRespostaChat({
      db: amb.db,
      config: { ...amb.config, chatModelTimeoutMs: 6000 },
      mensagem: PERGUNTA_MODELO,
      visitanteHash: sha256('ab030-config'),
      agora: amb.agora(),
    });
    assert.equal(direto.ok, true);
    assert.equal(direto.resposta, 'Resposta após troca de configuração.');
    assert.deepEqual(modelosDasChamadas(servidor), ['1:modelo-g1-1']);
  } finally {
    console.info = infoOriginal;
    await amb.fechar();
    await servidor.fechar();
  }
});

test('AB-030 regressão AB-026/AB-027: cota sobe, sem resposta com evidência sobe e sem evidência para', async () => {
  const servidor = await iniciarProvedoresFalsos({
    'modelo-g1-1': { modo: 'quota', retryAfter: 10 },
    'modelo-g1-2': { modo: 'sem_resposta' },
    'modelo-g2-1': { modo: 'ok', resposta: 'Resposta do terceiro candidato.' },
  });
  const amb = await criarAmbienteTeste({ env: envTresCandidatos(servidor) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const evidencia = await c.postJson('/chat', { _csrf: token, mensagem: PERGUNTA_MODELO });
    assert.equal(evidencia.status, 200);
    assert.equal(evidencia.json.fonte, 'model');
    assert.equal(evidencia.json.resposta, 'Resposta do terceiro candidato.');
    assert.deepEqual(modelosDasChamadas(servidor), [
      '1:modelo-g1-1',
      '1:modelo-g1-2',
      '2:modelo-g2-1',
    ]);

    amb.avancar(11000);
    servidor.estado.chamadas.length = 0;
    servidor.estado.roteiro['modelo-g1-1'] = { modo: 'sem_resposta' };
    servidor.estado.roteiro['modelo-g1-2'] = { modo: 'ok', resposta: 'Não deveria ser chamado.' };
    const semEvidencia = await c.postJson('/chat', { _csrf: token, mensagem: PERGUNTA_SEM_EVIDENCIA });
    assert.equal(semEvidencia.status, 200);
    assert.equal(semEvidencia.json.sem_base, true);
    assert.equal(semEvidencia.json.sem_resposta, true);
    assert.match(semEvidencia.json.resposta, /^Desculpe, infelizmente ainda não tenho essa informação\./);
    assert.deepEqual(modelosDasChamadas(servidor), ['1:modelo-g1-1']);
  } finally {
    await amb.fechar();
    await servidor.fechar();
  }
});
