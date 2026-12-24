import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import {
  registrarPerguntaSemRespostaChat, listarPerguntasSemRespostaChat,
  marcarPerguntasSemRespostaRevisadasChat, limparPerguntasSemRespostaChat,
  excluirPerguntasSemRespostaChat, parsearIdsPerguntasSemResposta,
} from '../src/services/perguntasSemResposta.js';
import { gerarRespostaChat } from '../src/services/chat.js';

const AGORA = new Date('2026-12-22T12:00:00.000Z');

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

test('pergunta sem resposta é guardada só pelo texto, com origem blog, sem visitante, e conta temas parecidos', async () => {
  const modelo = await iniciarModeloFalso();
  const amb = await criarAmbienteTeste({
    env: {
      MODEL_PROVIDER: 'openai',
      MODEL_NAME: 'modelo-teste',
      MODEL_API_KEY: 'segredo_teste',
      MODEL_BASE_URL: modelo.url,
      CHAT_LIMITE_POR_VISITANTE: '20',
      CHAT_RETENCAO_PERGUNTAS_DIAS: '30',
    },
  });
  try {
    const db = amb.db;
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);

    // Resposta direta do FAQ não guarda nada e nem chama o modelo
    const normal = await c.postJson('/chat', { _csrf: token, mensagem: 'O que é o AideHandle?' });
    assert.equal(normal.status, 200);
    assert.equal(normal.json.sem_base, false);
    assert.equal(modelo.estado.chamadas.length, 0);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM chat_perguntas_sem_resposta').get().n, 0);

    const semResposta = await c.postJson('/chat', { _csrf: token, mensagem: 'Qual o preço do bolo de morango?' });
    assert.equal(semResposta.status, 200);
    assert.equal(semResposta.json.sem_base, true);
    assert.equal(semResposta.json.sem_resposta, true);
    assert.match(semResposta.json.resposta, /^Desculpe, infelizmente ainda não tenho essa informação./);
    const colunas = db.prepare('PRAGMA table_info(chat_perguntas_sem_resposta)').all().map((col) => col.name);
    assert.deepEqual(colunas, ['id', 'pergunta', 'criado_em', 'revisado_em', 'origem']);
    const linha = db.prepare('SELECT * FROM chat_perguntas_sem_resposta').get();
    assert.equal(linha.pergunta, 'Qual o preço do bolo de morango?');
    assert.equal(linha.criado_em, AGORA.toISOString());
    assert.equal(linha.revisado_em, null);
    assert.equal(linha.origem, 'blog');
    const textoLinha = JSON.stringify(linha);
    assert.doesNotMatch(textoLinha, /visitante|hash|cookie|ip|127\.0\.0\.1/i);

    const parecida = await c.postJson('/chat', { _csrf: token, mensagem: 'Preço do bolo de morango?' });
    assert.equal(parecida.json.sem_base, true);

    const outra = await c.postJson('/chat', { _csrf: token, mensagem: 'Como faço um bolo de cenoura?' });
    assert.equal(outra.json.sem_base, true);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM chat_perguntas_sem_resposta').get().n, 3);
    // 0.4.0: evidência fraca já vira sem resposta acolhedor sem acionar o modelo
    assert.equal(modelo.estado.chamadas.length, 1);

    const grupos = listarPerguntasSemRespostaChat(db, { agora: new Date(AGORA), retencaoDias: 30 });
    const grupoBolo = grupos.find((g) => g.perguntas.includes('Qual o preço do bolo de morango?'));
    assert.ok(grupoBolo);
    assert.equal(grupoBolo.vezes, 2);
    assert.equal(grupoBolo.ids.length, 2);
    assert.equal(grupoBolo.ultima_em, AGORA.toISOString());
    assert.equal(grupoBolo.origem, 'blog');
    assert.ok(grupoBolo.perguntas.includes('Preço do bolo de morango?'));
    const grupoCenoura = grupos.find((g) => g.perguntas.includes('Como faço um bolo de cenoura?'));
    assert.ok(grupoCenoura);
    assert.equal(grupoCenoura.vezes, 1);
    assert.equal(grupoCenoura.origem, 'blog');
  } finally {
    await amb.fechar();
    await modelo.fechar();
  }
});

test('painel lista perguntas sem resposta com data, origem e contagem, revisa/limpa, exclui e respeita o prazo de guarda', async () => {
  const amb = await criarAmbienteTeste({ env: { CHAT_RETENCAO_PERGUNTAS_DIAS: '7' } });
  try {
    const db = amb.db;
    const tA1 = new Date(AGORA.getTime() - 2 * 3600000);
    const tA2 = new Date(AGORA.getTime() - 3600000);
    registrarPerguntaSemRespostaChat(db, { pergunta: 'Qual o preço do bolo de morango?', agora: tA1, retencaoDias: 30 });
    registrarPerguntaSemRespostaChat(db, { pergunta: 'Preço do bolo de morango?', agora: tA2, retencaoDias: 30 });
    registrarPerguntaSemRespostaChat(db, {
      pergunta: 'Como faço um bolo de cenoura?',
      agora: new Date(AGORA.getTime() - 30 * 60000),
      retencaoDias: 30,
    });
    db.prepare('INSERT INTO chat_perguntas_sem_resposta (pergunta, criado_em) VALUES (?, ?)').run(
      'Pergunta vencida que deve sair?',
      new Date(AGORA.getTime() - 8 * 86400000).toISOString(),
    );

    const grupos = listarPerguntasSemRespostaChat(db, { agora: AGORA, retencaoDias: 7 });
    assert.ok(!grupos.some((g) => g.pergunta === 'Pergunta vencida que deve sair?'));
    const grupoBolo = grupos.find((g) => g.perguntas.includes('Qual o preço do bolo de morango?'));
    assert.equal(grupoBolo.vezes, 2);
    assert.equal(
      db.prepare("SELECT COUNT(*) AS n FROM chat_perguntas_sem_resposta WHERE pergunta = 'Pergunta vencida que deve sair?'").get().n,
      0,
    );
    assert.deepEqual(parsearIdsPerguntasSemResposta(`${grupoBolo.ids.join(',')}, abc, 0`), grupoBolo.ids);

    const membro = new Cliente(amb.baseUrl);
    await membro.entrar('junho@aidehandle.com', 'senha-junho-123');
    const negado = await membro.postForm('/painel/faq/sem-resposta/revisar', { ids: grupoBolo.ids.join(',') });
    assert.equal(negado.status, 403);

    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const painel = await dono.get('/painel/faq/sem-resposta');
    assert.equal(painel.status, 200);
    assert.match(painel.texto, /Perguntas sem resposta/);
    assert.match(painel.texto, /sem identificar o visitante/);
    assert.match(painel.texto, /por até 7 dias/);
    assert.match(painel.texto, /Preço do bolo de morango\?/);
    assert.match(painel.texto, /Qual o preço do bolo de morango\?/);
    assert.match(painel.texto, /2 vezes \(tema parecido\)/);
    assert.match(painel.texto, /Variações \(2\)/);
    assert.match(painel.texto, /22\/12\/2026 às 11:00 UTC/);
    assert.match(painel.texto, /Como faço um bolo de cenoura\?/);
    assert.doesNotMatch(painel.texto, /Pergunta vencida que deve sair\?/);
    const csrf = painel.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];

    const semCsrf = await dono.postForm('/painel/faq/sem-resposta/revisar', { ids: grupoBolo.ids.join(',') });
    assert.equal(semCsrf.status, 403);

    const revisar = await dono.postForm('/painel/faq/sem-resposta/revisar', {
      _csrf: csrf,
      ids: grupoBolo.ids.join(','),
    });
    assert.equal(revisar.status, 303);
    assert.equal(revisar.localizacao, '/painel/faq/sem-resposta');
    assert.equal(
      db.prepare('SELECT COUNT(*) AS n FROM chat_perguntas_sem_resposta WHERE id IN (?, ?)').get(...grupoBolo.ids).n,
      0,
    );
    const depoisRevisar = await dono.get('/painel/faq/sem-resposta');
    assert.match(depoisRevisar.texto, /perguntas revisadas foram limpas/);
    assert.doesNotMatch(depoisRevisar.texto, /Preço do bolo de morango\?/);
    assert.match(depoisRevisar.texto, /Como faço um bolo de cenoura\?/);

    const restante = listarPerguntasSemRespostaChat(db, { agora: AGORA, retencaoDias: 7 });
    assert.equal(restante.length, 1);
    const excluir = await dono.postForm('/painel/faq/sem-resposta/excluir', {
      _csrf: csrf,
      ids: restante[0].ids.join(','),
    });
    assert.equal(excluir.status, 303);
    assert.equal(excluir.localizacao, '/painel/faq/sem-resposta');
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM chat_perguntas_sem_resposta').get().n, 0);
    const painelFinal = await dono.get('/painel/faq/sem-resposta');
    assert.match(painelFinal.texto, /Nenhuma pergunta sem resposta guardada\./);

    const marcada = registrarPerguntaSemRespostaChat(db, { pergunta: 'Pergunta revisada direto?', agora: AGORA, retencaoDias: 7 });
    assert.equal(marcada.origem, 'blog');
    assert.equal(marcarPerguntasSemRespostaRevisadasChat(db, [marcada.id], { agora: AGORA }), 1);
    assert.equal(
      db.prepare('SELECT revisado_em FROM chat_perguntas_sem_resposta WHERE id = ?').get(marcada.id).revisado_em,
      AGORA.toISOString(),
    );
    assert.ok(limparPerguntasSemRespostaChat(db, { agora: AGORA, retencaoDias: 7 }) >= 1);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM chat_perguntas_sem_resposta WHERE id = ?').get(marcada.id).n, 0);
    assert.equal(excluirPerguntasSemRespostaChat(db, [99999]), 0);
  } finally {
    await amb.fechar();
  }
});

test('erro de configuração ou do provedor não guarda pergunta; política de privacidade avisa sobre a guarda', async () => {
  const amb = await criarAmbienteTeste({ env: {} });
  try {
    const c = new Cliente(amb.baseUrl);
    const privacidade = await c.get('/privacidade');
    assert.equal(privacidade.status, 200);
    assert.match(privacidade.texto, /Quando o chat responde que não sabe/);
    assert.match(privacidade.texto, /apenas o texto da pergunta, sem identificar o visitante/);
    assert.match(privacidade.texto, /por até 90 dias/);
    assert.match(privacidade.texto, /Depois de 90 dias ou quando a pergunta for revisada, ela é apagada/);
    const token = await tokenChat(c);
    const semModelo = await c.postJson('/chat', { _csrf: token, mensagem: 'Como faço um bolo de cenoura?' });
    assert.equal(semModelo.status, 503);
    assert.equal(semModelo.json.erro.tipo, 'configuration');
    assert.equal(amb.db.prepare('SELECT COUNT(*) AS n FROM chat_perguntas_sem_resposta').get().n, 0);

    const erroProvedor = await gerarRespostaChat({
      db: amb.db,
      config: {
        chatModelProvider: 'provedor-inexistente',
        chatModelName: 'modelo-teste',
        chatModelApiKey: 'segredo_teste',
        chatModelBaseUrl: 'http://provedor.fake/v1',
        chatModelTimeoutMs: 5000,
        chatMaxPergunta: 500,
        chatLimitePorVisitante: 20,
        chatJanelaMinutos: 10,
        chatRetencaoPerguntasDias: 30,
      },
      mensagem: 'Como faço um bolo de cenoura?',
      visitanteHash: 'hash-teste',
      agora: AGORA,
    });
    assert.equal(erroProvedor.ok, false);
    assert.equal(erroProvedor.status, 503);
    assert.equal(amb.db.prepare('SELECT COUNT(*) AS n FROM chat_perguntas_sem_resposta').get().n, 0);
  } finally {
    await amb.fechar();
  }
});
