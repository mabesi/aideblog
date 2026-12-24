import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { carregarConfig } from '../src/config.js';
import { listarFaqAdmin, atualizarPerguntaFaq } from '../src/services/faq.js';
import { atualizarArtigo } from '../src/services/artigos.js';
import { obterMotorChat } from '../src/services/chat.js';

async function iniciarServidorModelos(roteiroInicial = {}) {
  const estado = { roteiro: { ...roteiroInicial }, chamadas: [] };
  const servidor = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (parte) => { corpo += parte; });
    req.on('end', () => {
      let json = {};
      try { json = JSON.parse(corpo); } catch { json = {}; }
      const modelo = String(json?.model || '');
      estado.chamadas.push({ modelo, body: json });
      const regra = estado.roteiro[modelo] || { modo: 'ok' };
      if (regra.modo === 'quota') {
        const headers = { 'Content-Type': 'application/json' };
        if (regra.retryAfter !== undefined && regra.retryAfter !== null) {
          headers['Retry-After'] = String(regra.retryAfter);
        }
        res.writeHead(429, headers);
        res.end(JSON.stringify({ error: { message: regra.mensagem || 'rate limit simulado' } }));
        return;
      }
      if (regra.modo === 'temporary') {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'falha temporária simulada' } }));
        return;
      }
      if (regra.modo === 'configuration') {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'invalid api key simulada' } }));
        return;
      }
      const conteudo = regra.modo === 'sem_resposta'
        ? 'SEM_RESPOSTA'
        : regra.resposta || 'Resposta de teste do assistente.';
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: conteudo }, finish_reason: 'stop' }] }));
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

function envTresModelos(servidor, extras = {}) {
  return {
    MODEL_PROVIDER: 'openai',
    MODEL_API_KEY: 'segredo_ab025',
    MODEL_BASE_URL: servidor.url,
    MODEL_TIMEOUT_MS: '5000',
    MODEL_NAME_1: 'free-alfa',
    MODEL_NAME_2: 'free-beta',
    MODEL_NAME_3: 'pago-gama',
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

test('AB-025: MODEL_NAME_1..3 em ordem, ignorando vazios e duplicados, e compatibilidade com MODEL_NAME único', () => {
  const tres = carregarConfig({
    MODEL_NAME_1: 'free-a',
    MODEL_NAME_2: '  ',
    MODEL_NAME_3: 'pago-c',
    MODEL_NAME: 'legado',
  });
  assert.deepEqual(tres.chatModelNames, ['free-a', 'pago-c']);
  assert.equal(tres.chatModelName, 'free-a');

  const duplicados = carregarConfig({
    MODEL_NAME_1: 'free-a',
    MODEL_NAME_2: 'free-b',
    MODEL_NAME_3: 'FREE-A',
  });
  assert.deepEqual(duplicados.chatModelNames, ['free-a', 'free-b']);

  const soPosicionado = carregarConfig({
    MODEL_NAME: 'legado',
    MODEL_NAME_2: 'free-b',
  });
  assert.deepEqual(soPosicionado.chatModelNames, ['free-b']);

  const unico = carregarConfig({ MODEL_NAME: 'modelo-unico' });
  assert.deepEqual(unico.chatModelNames, ['modelo-unico']);
  assert.equal(unico.chatModelName, 'modelo-unico');

  const vazio = carregarConfig({ MODEL_NAME_1: ' ', MODEL_NAME_2: '', MODEL_NAME_3: '' });
  assert.deepEqual(vazio.chatModelNames, []);
});

test('AB-025: resposta direta não chama modelo; primeiro modelo responde sem chamar segundo/terceiro; SEM_RESPOSTA não cai para o próximo', async () => {
  const servidor = await iniciarServidorModelos();
  const amb = await criarAmbienteTeste({ env: envTresModelos(servidor) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);

    const direta = await c.postJson('/chat', { _csrf: token, mensagem: 'O que é o AideHandle?' });
    assert.equal(direta.status, 200);
    assert.equal(direta.json.fonte, 'direct');
    assert.equal(servidor.estado.chamadas.length, 0);

    const primeira = await c.postJson('/chat', { _csrf: token, mensagem: 'Quero um resumo criativo sobre robótica espacial' });
    assert.equal(primeira.status, 200);
    assert.equal(primeira.json.fonte, 'model');
    assert.equal(primeira.json.resposta, 'Resposta de teste do assistente.');
    assert.deepEqual(servidor.estado.chamadas.map((x) => x.modelo), ['free-alfa']);
    assert.doesNotMatch(JSON.stringify(primeira.json), /free-alfa|free-beta|pago-gama|segredo_ab025|openai/i);

    // SEM_RESPOSTA do primeiro é resposta válida do modelo: não chama o segundo
    servidor.estado.chamadas.length = 0;
    servidor.estado.roteiro['free-alfa'] = { modo: 'sem_resposta' };
    const semResposta = await c.postJson('/chat', { _csrf: token, mensagem: 'Qual a receita de bolo de cenoura galactica?' });
    assert.equal(semResposta.status, 200);
    assert.equal(semResposta.json.sem_base, true);
    assert.equal(semResposta.json.sem_resposta, true);
    assert.deepEqual(servidor.estado.chamadas.map((x) => x.modelo), ['free-alfa']);
  } finally {
    await amb.fechar();
    await servidor.fechar();
  }
});

test('AB-025: fallback por cota vai do primeiro ao segundo e só usa o terceiro pago se os dois primeiros bloquearem', async () => {
  const servidor = await iniciarServidorModelos({
    'free-alfa': { modo: 'quota', retryAfter: 40 },
  });
  const amb = await criarAmbienteTeste({ env: envTresModelos(servidor) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const segunda = await c.postJson('/chat', { _csrf: token, mensagem: 'Quero um resumo criativo sobre robótica espacial' });
    assert.equal(segunda.status, 200);
    assert.equal(segunda.json.fonte, 'model');
    assert.equal(segunda.json.resposta, 'Resposta de teste do assistente.');
    assert.deepEqual(servidor.estado.chamadas.map((x) => x.modelo), ['free-alfa', 'free-beta']);
    assert.doesNotMatch(JSON.stringify(segunda.json), /free-alfa|free-beta|pago-gama|segredo_ab025/i);

    amb.avancar(41000);
    servidor.estado.chamadas.length = 0;
    servidor.estado.roteiro['free-alfa'] = { modo: 'quota', retryAfter: 30 };
    servidor.estado.roteiro['free-beta'] = { modo: 'quota', retryAfter: 20 };
    const terceira = await c.postJson('/chat', { _csrf: token, mensagem: 'Outra pergunta nova sobre robótica lunar' });
    assert.equal(terceira.status, 200);
    assert.equal(terceira.json.fonte, 'model');
    assert.equal(terceira.json.resposta, 'Resposta de teste do assistente.');
    assert.deepEqual(servidor.estado.chamadas.map((x) => x.modelo), ['free-alfa', 'free-beta', 'pago-gama']);
    assert.doesNotMatch(JSON.stringify(terceira.json), /free-alfa|free-beta|pago-gama|segredo_ab025/i);
  } finally {
    await amb.fechar();
    await servidor.fechar();
  }
});

test('AB-025: três cotas devolvem erro padronizado com espera do último ou menor conhecida, sem revelar modelos', async () => {
  const infos = [];
  const infoOriginal = console.info;
  console.info = (...args) => { infos.push(args.map(String).join(' ')); };
  const servidor = await iniciarServidorModelos({
    'free-alfa': { modo: 'quota', retryAfter: 30 },
    'free-beta': { modo: 'quota' },
    'pago-gama': { modo: 'quota', retryAfter: 12 },
  });
  const amb = await criarAmbienteTeste({ env: envTresModelos(servidor) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const todas = await c.postJson('/chat', { _csrf: token, mensagem: 'Quero um resumo criativo sobre robótica espacial' });
    assert.equal(todas.status, 429);
    assert.equal(todas.json.erro.codigo, 'limite_provedor');
    assert.equal(todas.json.erro.tipo, 'quota');
    assert.equal(todas.json.erro.espera_segundos, 12);
    assert.match(todas.json.erro.mensagem, /bastante procura agora/);
    assert.doesNotMatch(todas.json.erro.mensagem, /provedor|modelo/i);
    assert.equal(todas.headers.get('retry-after'), '12');
    assert.deepEqual(servidor.estado.chamadas.map((x) => x.modelo), ['free-alfa', 'free-beta', 'pago-gama']);
    const json = JSON.stringify(todas.json);
    assert.doesNotMatch(json, /free-alfa|free-beta|pago-gama|segredo_ab025|openai/i);
    assert.ok(infos.some((m) => /modelo 1/.test(m) && /quota/.test(m)));
    assert.ok(infos.some((m) => /modelo 2/.test(m) && /quota/.test(m)));
    assert.ok(infos.some((m) => /modelo 3/.test(m) && /quota/.test(m)));
    assert.ok(infos.every((m) => !/free-alfa|free-beta|pago-gama|segredo_ab025/.test(m)));

    // Último sem espera: usa a menor espera conhecida entre os tentados
    amb.avancar(16 * 60 * 1000);
    servidor.estado.chamadas.length = 0;
    servidor.estado.roteiro['free-alfa'] = { modo: 'quota', retryAfter: 30 };
    servidor.estado.roteiro['free-beta'] = { modo: 'quota', retryAfter: 20 };
    servidor.estado.roteiro['pago-gama'] = { modo: 'quota' };
    const semUltima = await c.postJson('/chat', { _csrf: token, mensagem: 'Outra pergunta nova sobre robótica solar' });
    assert.equal(semUltima.status, 429);
    assert.equal(semUltima.json.erro.tipo, 'quota');
    assert.equal(semUltima.json.erro.espera_segundos, 20);
    assert.match(semUltima.json.erro.mensagem, /bastante procura agora/);
    assert.doesNotMatch(semUltima.json.erro.mensagem, /provedor|modelo/i);
    assert.doesNotMatch(JSON.stringify(semUltima.json), /free-alfa|free-beta|pago-gama|segredo_ab025/i);
  } finally {
    console.info = infoOriginal;
    await amb.fechar();
    await servidor.fechar();
  }
});

test('AB-025 (substituído por AB-026): configuração salta o grupo; temporário tenta os demais candidatos', async () => {
  const servidor = await iniciarServidorModelos({
    'free-alfa': { modo: 'configuration' },
  });
  const amb = await criarAmbienteTeste({ env: envTresModelos(servidor) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const configuracao = await c.postJson('/chat', { _csrf: token, mensagem: 'Quero um resumo criativo sobre robótica espacial' });
    assert.equal(configuracao.status, 503);
    assert.equal(configuracao.json.erro.tipo, 'configuration');
    assert.deepEqual(servidor.estado.chamadas.map((x) => x.modelo), ['free-alfa']);
    assert.doesNotMatch(JSON.stringify(configuracao.json), /free-alfa|free-beta|pago-gama|segredo_ab025|invalid api key/i);

    amb.avancar(16 * 60 * 1000);
    servidor.estado.chamadas.length = 0;
    servidor.estado.roteiro['free-alfa'] = { modo: 'temporary' };
    servidor.estado.roteiro['free-beta'] = { modo: 'temporary' };
    servidor.estado.roteiro['pago-gama'] = { modo: 'temporary' };
    const temporario = await c.postJson('/chat', { _csrf: token, mensagem: 'Outra pergunta nova sobre robótica lunar' });
    assert.equal(temporario.status, 502);
    assert.equal(temporario.json.erro.tipo, 'temporary');
    assert.deepEqual(servidor.estado.chamadas.map((x) => x.modelo), ['free-alfa', 'free-beta', 'pago-gama']);
    assert.doesNotMatch(JSON.stringify(temporario.json), /free-alfa|free-beta|pago-gama|segredo_ab025/i);
  } finally {
    await amb.fechar();
    await servidor.fechar();
  }
});

test('AB-025: pergunta com fallback conta uma vez no limite interno do visitante', async () => {
  const servidor = await iniciarServidorModelos({
    'free-alfa': { modo: 'quota', retryAfter: 15 },
  });
  const amb = await criarAmbienteTeste({
    env: envTresModelos(servidor, { CHAT_LIMITE_POR_VISITANTE: '1', CHAT_JANELA_MINUTOS: '10' }),
  });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const primeira = await c.postJson('/chat', { _csrf: token, mensagem: 'Quero um resumo criativo sobre robótica espacial' });
    assert.equal(primeira.status, 200);
    assert.equal(primeira.json.resposta, 'Resposta de teste do assistente.');
    const segunda = await c.postJson('/chat', { _csrf: token, mensagem: 'Outra pergunta nova sobre robótica lunar' });
    assert.equal(segunda.status, 429);
    assert.equal(segunda.json.erro.codigo, 'limite_chat');
    const logs = amb.db.prepare('SELECT resultado FROM chat_logs ORDER BY id ASC').all().map((l) => l.resultado);
    assert.deepEqual(logs, ['respondido', 'limite']);
    assert.equal(servidor.estado.chamadas.length, 2);
  } finally {
    await amb.fechar();
    await servidor.fechar();
  }
});

test('AB-025: edição de FAQ e artigo atualiza a base de todas as instâncias com updateBase, sem reiniciar o servidor', async () => {
  const servidor = await iniciarServidorModelos();
  const amb = await criarAmbienteTeste({ env: envTresModelos(servidor) });
  try {
    const entradaInicial = obterMotorChat({ db: amb.db, config: amb.config, agora: amb.agora() });
    assert.equal(entradaInicial.motores.length, 3);
    assert.equal(entradaInicial.motores[0].motor, entradaInicial.motor);
    const motoresOriginais = entradaInicial.motores.map((m) => m.motor);

    const alvo = listarFaqAdmin(amb.db).flatMap((g) => g.perguntas).find((p) => p.pergunta === 'O que é o AideHandle?');
    const novaResposta = 'O AideHandle conecta o assistente que você já usa; resposta atualizada para todos os canais.';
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
    assert.equal(entradaAposFaq.motores.length, 3);
    assert.deepEqual(entradaAposFaq.motores.map((m) => m.motor), motoresOriginais);
    for (const registro of entradaAposFaq.motores) {
      const direta = await registro.motor.ask('O que é o AideHandle?');
      assert.equal(direta.ok, true);
      assert.equal(direta.source, 'direct');
      assert.equal(direta.text, novaResposta);
    }

    const artigo = amb.db.prepare("SELECT id, conteudo_md FROM artigos WHERE slug = 'como-conectar-seu-assistente-em-cinco-minutos'").get();
    const novoConteudo = `${artigo.conteudo_md}\n\n## Xilofone violeta\n\nO xilofone violeta é um detalhe novo do artigo.`;
    const artigoAtualizado = atualizarArtigo(amb.db, artigo.id, { conteudo: novoConteudo }, { agora: amb.agora() });
    assert.equal(artigoAtualizado.erros ? Object.keys(artigoAtualizado.erros).length : 0, 0);
    const entradaAposArtigo = obterMotorChat({ db: amb.db, config: amb.config, agora: amb.agora() });
    assert.deepEqual(entradaAposArtigo.motores.map((m) => m.motor), motoresOriginais);
    assert.ok(entradaAposArtigo.base.documents.some((doc) => /xilofone violeta/i.test(doc.text)));
  } finally {
    await amb.fechar();
    await servidor.fechar();
  }
});

test('AB-025: nenhum nome de modelo real ou chave fixa está no código de configuração/chat', () => {
  const configFonte = fs.readFileSync(new URL('../src/config.js', import.meta.url), 'utf8');
  const chatFonte = fs.readFileSync(new URL('../src/services/chat.js', import.meta.url), 'utf8');
  assert.doesNotMatch(configFonte + chatFonte, /SubQ|Savant|MODEL_NAME_[123]\s*[:=]\s*['"][^'"]+['"]/i);
  assert.doesNotMatch(configFonte + chatFonte, /apiKey\s*[:=]\s*['"][a-zA-Z0-9_-]{12,}['"]/);
  assert.match(configFonte, /MODEL_NAME_\$\{posicao\}/);
  assert.match(configFonte, /MODEL_NAME_\(\\d\+\)_\(\\d\+\)/);
});
