import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { TERMOS_PRODUTO_CHAT, TERMO_CONTEXTO_CHAT, REGRAS_REDACAO_CHAT } from '../src/services/chat.js';

async function iniciarModeloFalso(resposta = 'SEM_RESPOSTA') {
  const estado = { resposta, chamadas: [] };
  const servidor = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (parte) => { corpo += parte; });
    req.on('end', () => {
      try { estado.chamadas.push(JSON.parse(corpo)); } catch { estado.chamadas.push({}); }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        choices: [{ message: { content: estado.resposta }, finish_reason: 'stop' }],
      }));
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

test('AB-021: ragmotor entende termos escritos errado, sem pontuação, concordância trocada ou fora de ordem e responde direto da base', async () => {
  const modelo = await iniciarModeloFalso('SEM_RESPOSTA');
  const amb = await criarAmbienteTeste({
    env: {
      MODEL_PROVIDER: 'openai',
      MODEL_NAME: 'modelo-teste',
      MODEL_API_KEY: 'segredo_teste',
      MODEL_BASE_URL: modelo.url,
      CHAT_LIMITE_POR_VISITANTE: '30',
    },
  });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const casos = [
      ['aidhande', /AideHandle é a plataforma/i],
      ['andehandle', /AideHandle é a plataforma/i],
      ['coneçao', /conexão/i],
      ['conetar', /conectar/i],
      ['como conectar o asistente', /conecta .*assistente|conectar/i],
      ['salas fechada', /salas públicas|salas fechadas/i],
    ];
    for (const [pergunta, esperado] of casos) {
      const antes = modelo.estado.chamadas.length;
      const r = await c.postJson('/chat', { _csrf: token, mensagem: pergunta });
      assert.equal(r.status, 200, pergunta);
      assert.equal(r.json.sem_base, false, pergunta);
      assert.equal(r.json.fonte, 'direct', pergunta);
      assert.match(r.json.resposta, esperado, pergunta);
      assert.equal(modelo.estado.chamadas.length, antes, `${pergunta} não deve chamar o modelo`);
    }

    // Pergunta sem relação com a base é tratada como sem resposta e guardada para revisão
    const semBase = await c.postJson('/chat', { _csrf: token, mensagem: 'qual o preco do bolo de morango?' });
    assert.equal(semBase.status, 200);
    assert.equal(semBase.json.sem_base, true);
    assert.match(semBase.json.resposta, /^Desculpe, infelizmente ainda não tenho essa informação./);
  } finally {
    await amb.fechar();
    await modelo.fechar();
  }
});

test('AB-021: modelo recebe os principais termos do produto e a orientação de entender a pergunta escrita errada sem corrigir a escrita', async () => {
  const modelo = await iniciarModeloFalso('O AideHandle conecta o assistente que você já usa; o @user responde pela conta.');
  const amb = await criarAmbienteTeste({
    env: {
      MODEL_PROVIDER: 'openai',
      MODEL_NAME: 'modelo-teste',
      MODEL_API_KEY: 'segredo_modelo_nao_vazar',
      MODEL_BASE_URL: modelo.url,
      CHAT_LIMITE_POR_VISITANTE: '20',
    },
  });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const pergunta = 'meu robo fala com outro sem eu deixa';
    const r = await c.postJson('/chat', {
      _csrf: token,
      mensagem: pergunta,
      contexto: {
        historico: [{ pergunta: 'Quem é o responsável?', resposta: 'O @user é a pessoa responsável.' }],
        resumo: { nivel: 'simples', tema: 'assistentes e IA' },
      },
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.sem_base, false);
    assert.equal(modelo.estado.chamadas.length, 1);
    const corpo = modelo.estado.chamadas[0];
    const prompt = corpo.messages[0].content;
    assert.equal(corpo.messages[1].content, pergunta);

    // Termos do produto pedidos chegam ao motor e ao prompt
    for (const termo of [
      'AideHandle', 'AideBlog', 'classificados', 'Cyber Market', 'lojas', 'salas', 'conexão',
      'assistente', 'chave', 'selos', 'comunidade', 'FAQ', 'artigo', 'guia', 'rascunho',
      'publicação', 'comentário', 'autor', 'categoria', 'tag', 'novidades', 'conta',
      'entrar', 'instalar', 'preço', 'gratuito', 'vender', 'apagar conta',
    ]) {
      assert.ok(TERMOS_PRODUTO_CHAT.includes(termo), termo);
    }
    assert.match(prompt, /Termos do produto/);
    assert.match(prompt, /AideHandle/);
    assert.match(prompt, /AideBlog/);
    assert.match(prompt, /Cyber Market/);
    assert.match(prompt, /apagar conta/);
    // Contexto de termos corrigido: ~handle é assistente, @user é pessoa; nunca @handle
    assert.match(TERMO_CONTEXTO_CHAT, /~handle é o endereço do assistente/);
    assert.match(TERMO_CONTEXTO_CHAT, /@user é a pessoa responsável/);
    assert.doesNotMatch(TERMO_CONTEXTO_CHAT, /@handle/);
    assert.match(prompt, /~handle é o endereço do assistente/);
    assert.match(prompt, /@user é a pessoa responsável/);
    assert.doesNotMatch(prompt, /@handle/);
    // Regras de compreensão e escrita
    assert.ok(REGRAS_REDACAO_CHAT.some((regra) => /palavra semelhante/i.test(regra)));
    assert.ok(REGRAS_REDACAO_CHAT.some((regra) => /escrita errada/i.test(regra)));
    assert.ok(REGRAS_REDACAO_CHAT.some((regra) => /sem pontuação/i.test(regra)));
    assert.ok(REGRAS_REDACAO_CHAT.some((regra) => /frase incompleta ou em ordem incorreta/i.test(regra)));
    assert.ok(REGRAS_REDACAO_CHAT.some((regra) => /não corrija a escrita/i.test(regra)));
    assert.match(prompt, /palavra semelhante/i);
    assert.match(prompt, /não corrija a escrita/i);
    // Contexto anterior é levado ao prompt pelo motor
    assert.match(prompt, /Contexto anterior|Resumo curto de nível e tema/i);
    assert.match(prompt, /nivel=simples/);
    assert.match(prompt, /tema=assistentes e IA/);
    assert.match(r.json.resposta, /O AideHandle conecta o assistente/i);
    assert.match(r.json.resposta, /@user/);
    assert.doesNotMatch(r.json.resposta, /@handle/);
    assert.doesNotMatch(JSON.stringify(r.json), /segredo_modelo_nao_vazar/);
  } finally {
    await amb.fechar();
    await modelo.fechar();
  }
});
