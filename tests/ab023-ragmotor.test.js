import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { listarFaqAdmin } from '../src/services/faq.js';
import { montarBaseChat } from '../src/services/chat.js';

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

function envModelo(modelo, extras = {}) {
  return {
    MODEL_PROVIDER: 'openai',
    MODEL_NAME: 'modelo-teste',
    MODEL_API_KEY: 'segredo_ab023',
    MODEL_BASE_URL: modelo.url,
    MODEL_TIMEOUT_MS: '5000',
    CHAT_LIMITE_POR_VISITANTE: '50',
    ...extras,
  };
}

test('AB-023: ragmotor é dependência de execução e o pacote publicado está declarado', () => {
  const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.ok(pkg.dependencies && pkg.dependencies.ragmotor);
  assert.equal(pkg.dependencies.ragmotor, '0.2.0');
  assert.equal(Object.keys(pkg.dependencies).length, 1);
  assert.ok(!JSON.stringify(pkg).includes('SubQ'));
});

test('AB-023: resposta direta da base não chama o modelo e a base é remontada após edição no painel', async () => {
  const modelo = await iniciarModeloFalso('Resposta que não deve ser usada.');
  const amb = await criarAmbienteTeste({ env: envModelo(modelo) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const antes = await c.postJson('/chat', { _csrf: token, mensagem: 'O que é o AideHandle?' });
    assert.equal(antes.status, 200);
    assert.equal(antes.json.fonte, 'direct');
    assert.equal(modelo.estado.chamadas.length, 0);
    assert.match(antes.json.resposta, /O AideHandle é a plataforma que dá um contato próprio ao seu assistente/);

    // Edita a resposta no painel; a próxima pergunta já usa a base nova, sem reiniciar
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const painel = await dono.get('/painel/faq');
    const csrf = painel.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
    const alvo = listarFaqAdmin(amb.db)
      .flatMap((g) => g.perguntas)
      .find((p) => p.pergunta === 'O que é o AideHandle?');
    const novaResposta = 'O AideHandle conecta o assistente que a pessoa já usa e foi atualizado agora pela base.';
    const editar = await dono.postForm(`/painel/faq/perguntas/${alvo.id}`, {
      _csrf: csrf,
      grupo_id: String(alvo.grupo_id),
      pergunta: alvo.pergunta,
      resposta: novaResposta,
      ordem: String(alvo.ordem),
      destino: alvo.destino,
      publicado: '1',
    });
    assert.equal(editar.status, 303);
    assert.ok(montarBaseChat(amb.db, { agora: amb.agora() }).qa.some((item) => item.answer === novaResposta));

    const depois = await c.postJson('/chat', { _csrf: token, mensagem: 'O que é o AideHandle?' });
    assert.equal(depois.status, 200);
    assert.equal(depois.json.fonte, 'direct');
    assert.equal(depois.json.resposta, novaResposta);
    assert.equal(modelo.estado.chamadas.length, 0);
  } finally {
    await amb.fechar();
    await modelo.fechar();
  }
});

test('AB-023: pergunta sem resposta guarda origem blog e oferece opções, temas, pergunta vizinha e Contato', async () => {
  const modelo = await iniciarModeloFalso('SEM_RESPOSTA');
  const amb = await criarAmbienteTeste({ env: envModelo(modelo) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const r = await c.postJson('/chat', { _csrf: token, mensagem: 'Qual o preço do bolo de morango?' });
    assert.equal(r.status, 200);
    assert.equal(r.json.sem_base, true);
    assert.equal(r.json.sem_resposta, true);
    assert.match(r.json.resposta, /^Desculpe, infelizmente ainda não tenho essa informação./);
    assert.match(r.json.resposta, /Por acaso você não estava se referindo a /);
    assert.match(r.json.resposta, /Posso ajudar com temas como:/);
    assert.match(r.json.resposta, /Se precisar, fale com a equipe pela página de Contato\.$/);
    assert.ok(!/^.*página de Contato\.$/.test(r.json.resposta.replace(/^.*?Posso ajudar com temas como:[^.]*\./, '')) || /Se precisar/.test(r.json.resposta));
    const links = r.json.segmentos.filter((s) => s.tipo === 'link');
    assert.ok(links.some((l) => l.texto === 'página de Contato' && l.url === '/contato'));
    const linha = amb.db.prepare('SELECT pergunta, origem FROM chat_perguntas_sem_resposta').get();
    assert.equal(linha.pergunta, 'Qual o preço do bolo de morango?');
    assert.equal(linha.origem, 'blog');
    assert.ok(modelo.estado.chamadas.length >= 1);
  } finally {
    await amb.fechar();
    await modelo.fechar();
  }
});

test('AB-023: aviso de termo inconsistente do motor fica no log do servidor e não aparece para o visitante', async () => {
  const modelo = await iniciarModeloFalso('SEM_RESPOSTA');
  const amb = await criarAmbienteTeste({ env: envModelo(modelo) });
  const avisos = [];
  const warnOriginal = console.warn;
  console.warn = (...args) => { avisos.push(args.map(String).join(' ')); };
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const r = await c.postJson('/chat', { _csrf: token, mensagem: 'O que é o AideHandle?' });
    assert.equal(r.status, 200);
    assert.ok(avisos.some((msg) => /termo-inconsistente/.test(msg)), 'aviso deve ser registrado no servidor');
    assert.doesNotMatch(JSON.stringify(r.json), /warnings|termo-inconsistente|Aviso do ragmotor/i);
  } finally {
    console.warn = warnOriginal;
    await amb.fechar();
    await modelo.fechar();
  }
});

test('AB-023: contexto anterior vai ao prompt do modelo sem ser guardado no servidor', async () => {
  const modelo = await iniciarModeloFalso('Resposta usando o contexto.');
  const amb = await criarAmbienteTeste({ env: envModelo(modelo) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const marcador = 'SEGREDO-CONTEXTO-ANTERIOR-023';
    const r = await c.postJson('/chat', {
      _csrf: token,
      mensagem: 'e agora sobre robótica espacial?',
      contexto: {
        historico: [
          { pergunta: marcador, resposta: 'Resposta anterior guardada só no navegador.' },
        ],
        resumo: { nivel: 'simples', tema: 'assistentes e IA' },
      },
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.fonte, 'model');
    const prompt = modelo.estado.chamadas[0].messages[0].content;
    assert.match(prompt, /Resumo (curto )?de n[ií]vel e tema/i);
    assert.match(prompt, /Visitante: SEGREDO-CONTEXTO-ANTERIOR-023/);
    assert.match(prompt, /nivel=simples/);
    assert.match(prompt, /tema=assistentes e IA/);
    const logs = JSON.stringify(amb.db.prepare('SELECT * FROM chat_logs').all());
    assert.doesNotMatch(logs, new RegExp(marcador));
    assert.doesNotMatch(JSON.stringify(amb.db.prepare('SELECT * FROM chat_perguntas_sem_resposta').all()), new RegExp(marcador));
    assert.doesNotMatch(JSON.stringify(r.json), new RegExp(marcador));
    const colunas = amb.db.prepare('PRAGMA table_info(chat_logs)').all().map((col) => col.name);
    assert.ok(!colunas.some((nome) => /contexto|histórico|historico|mensagem|resposta/i.test(nome)));
  } finally {
    await amb.fechar();
    await modelo.fechar();
  }
});
