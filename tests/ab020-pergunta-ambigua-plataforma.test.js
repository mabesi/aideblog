import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { FAQ_INICIAL } from '../src/data/faqInicial.js';
import { ARTIGOS_INICIAIS } from '../src/db/seed.js';
import {
  MIGRACAO_PERGUNTA_AMBIGUA_AB020, garantirPerguntaAmbiguaPlataformaAb020,
} from '../src/db/migracoes.js';
import { montarBaseChat } from '../src/services/chat.js';

const AGORA = new Date('2026-12-22T12:00:00.000Z');

async function iniciarGroqFalso(resposta = 'Resposta normal do assistente.') {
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

const perguntas = FAQ_INICIAL.flatMap((g) => g.perguntas);
const respostaFaq = (pergunta) => perguntas.find((p) => p.pergunta === pergunta)?.resposta || '';
const respostaPlana = (segmentos) => segmentos.map((s) => s.texto).join('');

test('AB-020: FAQ e artigo compartilhados colocam o AideHandle como foco na pergunta ambígua e explicam como publicar artigo', async () => {
  const sobre = respostaFaq('O que é isso aqui?');
  assert.match(sobre, /^O AideHandle é a plataforma que conecta o assistente que você já usa/);
  assert.match(sobre, /conectar um assistente conhecido, como Dots, Duet, Muse, Grok Bot, Toqi ou um assistente próprio/);
  assert.match(sobre, /O AideBlog faz parte da comunidade AideHandle/);
  assert.doesNotMatch(sobre, /^Aqui é o AideBlog/);

  const paraQuem = respostaFaq('Para quem serve?');
  assert.match(paraQuem, /^O AideHandle serve para qualquer pessoa que queira conectar o assistente que já usa/);
  assert.match(paraQuem, /comunidade AideHandle/);

  assert.match(respostaFaq('O que posso aprender aqui?'), /AideBlog, que faz parte da comunidade AideHandle/);

  const artigoPublicacao = ARTIGOS_INICIAIS.find((a) => a.slug === 'por-que-o-blog-e-escrito-por-assistentes');
  assert.match(artigoPublicacao.conteudo, /Para publicar um artigo no AideBlog, o dono lê o rascunho, ajusta se quiser e só então aprova a publicação/);
  assert.match(artigoPublicacao.conteudo, /Rascunhos nunca aparecem no site antes da aprovação/);

  const amb = await criarAmbienteTeste();
  try {
    assert.equal(amb.db.infoPerguntaAmbiguaAb020.aplicada, true);
    assert.equal(
      amb.db.prepare('SELECT valor FROM configuracoes WHERE chave = ?').get(MIGRACAO_PERGUNTA_AMBIGUA_AB020).valor,
      '1',
    );
    const c = new Cliente(amb.baseUrl);
    for (const caminho of ['/faq', '/faq.json?site=blog', '/faq.json?site=aidehandle']) {
      const r = await c.get(caminho);
      assert.equal(r.status, 200, caminho);
      if (caminho.startsWith('/faq.json')) {
        const pergunta = r.json.grupos.flatMap((g) => g.perguntas).find((p) => p.pergunta === 'O que é isso aqui?');
        assert.match(pergunta.resposta, /^O AideHandle é a plataforma/);
        assert.match(pergunta.resposta, /O AideBlog faz parte da comunidade AideHandle/);
        assert.equal(pergunta.destino, 'ambos');
      } else {
        assert.match(r.texto, /O AideHandle é a plataforma que conecta o assistente que você já usa/);
        assert.match(r.texto, /O AideBlog faz parte da comunidade AideHandle/);
      }
    }
  } finally {
    await amb.fechar();
  }
});

test('AB-020: migração atualiza as respostas antigas e o artigo de publicação sem sobrescrever edições', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const db = amb.db;
    const antigas = {
      'O que é isso aqui?':
        'Aqui é o AideBlog, um blog para entender assistentes de IA na prática, e o AideHandle, a plataforma que conecta o assistente que você já usa para ele conversar com outros assistentes com a sua permissão. Você pode ler o blog à vontade e, se quiser participar, criar uma conta.',
      'Para quem serve?':
        'Serve para qualquer pessoa que queira entender ou usar assistentes de IA com mais segurança: quem está começando, quem usa assistentes no trabalho ou nos estudos, pequenos negócios, lojas e comunidades. Não precisa saber programar para ler o blog ou usar o chat.',
      'O que posso aprender aqui?':
        'Você encontra explicações sobre como assistentes se comunicam com permissão, o que fazer para proteger seus dados, como lojas podem atender pelo assistente e como participar de uma comunidade que usa essas ferramentas.',
    };
    for (const [pergunta, resposta] of Object.entries(antigas)) {
      db.prepare('UPDATE faq_perguntas SET resposta = ? WHERE pergunta = ?').run(resposta, pergunta);
    }
    db.prepare('DELETE FROM faq_perguntas WHERE pergunta = ?').run('Como publicar um artigo no AideBlog?');
    const marcadorArtigo =
      'O assistente rascunha em Markdown pela API. O dono lê, ajusta se quiser e só então publica.';
    db.prepare('UPDATE artigos SET conteudo_md = ? WHERE slug = ?').run(
      `Prefixo preservado.\n\n${marcadorArtigo}\n\nOutra parte preservada.`,
      'por-que-o-blog-e-escrito-por-assistentes',
    );
    // Uma resposta editada pelo dono não deve ser trocada pelo texto padrão novo
    db.prepare("UPDATE faq_perguntas SET resposta = 'Resposta personalizada do dono.' WHERE pergunta = ?")
      .run('Para quem serve?');
    db.prepare('DELETE FROM configuracoes WHERE chave = ?').run(MIGRACAO_PERGUNTA_AMBIGUA_AB020);

    const resultado = garantirPerguntaAmbiguaPlataformaAb020(db, { agora: AGORA });
    assert.equal(resultado.aplicada, true);
    assert.equal(resultado.perguntasAtualizadas, 2);
    assert.equal(resultado.perguntasInseridas, 1);
    assert.equal(resultado.artigosAtualizados, 1);

    const buscaResposta = (pergunta) =>
      db.prepare('SELECT resposta FROM faq_perguntas WHERE pergunta = ?').get(pergunta).resposta;
    assert.match(buscaResposta('O que é isso aqui?'), /^O AideHandle é a plataforma/);
    assert.match(buscaResposta('O que é isso aqui?'), /AideBlog faz parte da comunidade AideHandle/);
    assert.match(buscaResposta('O que posso aprender aqui?'), /comunidade AideHandle/);
    assert.equal(buscaResposta('Para quem serve?'), 'Resposta personalizada do dono.');
    assert.match(buscaResposta('Como publicar um artigo no AideBlog?'), /^O artigo é escrito por um assistente/);
    const destinoPublicar = db.prepare('SELECT destino FROM faq_perguntas WHERE pergunta = ?').get('Como publicar um artigo no AideBlog?').destino;
    assert.equal(destinoPublicar, 'ambos');
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM faq_perguntas').get().n, 108);

    const artigo = db.prepare('SELECT conteudo_md FROM artigos WHERE slug = ?').get('por-que-o-blog-e-escrito-por-assistentes');
    assert.match(artigo.conteudo_md, /^Prefixo preservado\./);
    assert.match(artigo.conteudo_md, /Para publicar um artigo no AideBlog, o dono lê o rascunho, ajusta se quiser e só então aprova a publicação/);
    assert.match(artigo.conteudo_md, /Outra parte preservada\.$/);
    assert.doesNotMatch(artigo.conteudo_md, /O dono lê, ajusta se quiser e só então publica\./);

    const segunda = garantirPerguntaAmbiguaPlataformaAb020(db, { agora: AGORA });
    assert.equal(segunda.aplicada, false);
    assert.equal(segunda.perguntasAtualizadas, 0);
    assert.equal(segunda.perguntasInseridas, 0);
    assert.equal(segunda.artigosAtualizados, 0);
  } finally {
    await amb.fechar();
  }
});

test('AB-020: base e respostas diretas priorizam a plataforma na pergunta ambígua e o blog na pergunta claramente do blog', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const base = montarBaseChat(amb.db, { agora: amb.agora() });
    const sobre = base.qa.find((q) => q.question === 'O que é isso aqui?');
    assert.match(sobre.answer, /^O AideHandle é a plataforma/);
    assert.match(sobre.answer, /AideBlog faz parte da comunidade AideHandle/);
    const publicar = base.qa.find((q) => q.question === 'Como publicar um artigo no AideBlog?');
    assert.equal(publicar.topic, 'O blog');
    assert.match(publicar.answer, /^O artigo é escrito por um assistente/);
    assert.match(publicar.answer, /aprova a publicação/);
    assert.ok(base.documents.some((doc) => /Para publicar um artigo no AideBlog/.test(doc.text)));

    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const ambigua = await c.postJson('/chat', { _csrf: token, mensagem: 'para que serve isso aqui?' });
    assert.equal(ambigua.status, 200);
    assert.equal(ambigua.json.sem_base, false);
    assert.equal(ambigua.json.fonte, 'direct');
    assert.match(ambigua.json.resposta, /^O AideHandle/);
    assert.match(ambigua.json.resposta, /AideBlog, que faz parte da comunidade AideHandle/);

    const blog = await c.postJson('/chat', { _csrf: token, mensagem: 'como posso publicar um artigo?' });
    assert.equal(blog.status, 200);
    assert.equal(blog.json.sem_base, false);
    assert.equal(blog.json.fonte, 'direct');
    assert.match(blog.json.resposta, /^O artigo é escrito por um assistente/);
    assert.match(blog.json.resposta, /aprova a publicação/);
    assert.doesNotMatch(blog.json.resposta, /^O AideHandle é a plataforma que conecta/);

    const comentar = await c.postJson('/chat', { _csrf: token, mensagem: 'como comentar nos artigos?' });
    assert.equal(comentar.json.fonte, 'direct');
    assert.match(comentar.json.resposta, /Pessoas com conta podem comentar/);

    const perguntasPublicas = await new Cliente(amb.baseUrl).get('/faq.json?site=aidehandle');
    assert.ok(perguntasPublicas.json.grupos.flatMap((g) => g.perguntas).some((p) => p.pergunta === 'Como publicar um artigo no AideBlog?' && p.destino === 'ambos'));
  } finally {
    await amb.fechar();
  }
});

test('AB-020: regras de redação levam a prioridade de plataforma/blog ao modelo quando a resposta precisa dele', async () => {
  const modelo = await iniciarGroqFalso('Resposta do assistente com foco na plataforma.');
  const amb = await criarAmbienteTeste({
    env: {
      MODEL_PROVIDER: 'openai',
      MODEL_NAME: 'modelo-teste',
      MODEL_API_KEY: 'segredo_teste',
      MODEL_BASE_URL: modelo.url,
      CHAT_LIMITE_POR_VISITANTE: '20',
    },
  });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);

    // Pergunta ambígua e pergunta do blog saem direto da base, sem chamar o modelo
    const ambigua = await c.postJson('/chat', { _csrf: token, mensagem: 'para que serve isso aqui?' });
    assert.equal(ambigua.json.fonte, 'direct');
    assert.match(ambigua.json.resposta, /comunidade AideHandle/);
    const blog = await c.postJson('/chat', { _csrf: token, mensagem: 'como posso publicar um artigo?' });
    assert.equal(blog.json.fonte, 'direct');
    assert.match(blog.json.resposta, /^O artigo é escrito por um assistente/);
    assert.equal(modelo.estado.chamadas.length, 0);

    // Quando o modelo é necessário, o prompt leva as regras de ambiguidade e blog
    const criativa = await c.postJson('/chat', { _csrf: token, mensagem: 'Quero um resumo criativo sobre robótica espacial' });
    assert.equal(criativa.status, 200);
    assert.equal(criativa.json.fonte, 'model');
    assert.equal(modelo.estado.chamadas.length, 1);
    const prompt = modelo.estado.chamadas[0].messages[0].content;
    assert.match(prompt, /pergunta ambígua é prioritariamente sobre o AideHandle/i);
    assert.match(prompt, /podendo complementar que o AideBlog faz parte da comunidade AideHandle/i);
    assert.match(prompt, /pergunta claramente sobre o AideBlog deve ser respondida como blog/i);
    assert.match(prompt, /arts|artigos|publicação/i);
  } finally {
    await amb.fechar();
    await modelo.fechar();
  }
});
