import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { FAQ_INICIAL } from '../src/data/faqInicial.js';
import { ARTIGOS_INICIAIS } from '../src/db/seed.js';
import {
  MIGRACAO_PERGUNTA_AMBIGUA_AB020, garantirPerguntaAmbiguaPlataformaAb020,
} from '../src/db/migracoes.js';
import {
  montarBaseConhecimentoChat, recuperarTrechosFaq, montarContextoFaq,
  classificarPerguntaChat, classificarIntencaoPerguntaChat,
  ehPerguntaAmbiguaPlataformaChat,
} from '../src/services/chat.js';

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
    url: `http://127.0.0.1:${servidor.address().port}/openai/v1/chat/completions`,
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
  assert.match(sobre, /conectar um assistente conhecido, como ChatGPT, Claude, Gemini, Copilot ou um assistente próprio/);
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
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM faq_perguntas').get().n, 43);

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

test('AB-020: busca prioriza a plataforma na pergunta ambígua e o blog na pergunta claramente do blog', async () => {
  for (const pergunta of [
    'para que serve isso aqui?',
    'o que é isso aqui?',
    'como funciona isso aqui?',
    'o que é isso?',
    'o que posso fazer aqui?',
    'me explica isso aqui',
    'o que é este lugar?',
  ]) {
    assert.equal(ehPerguntaAmbiguaPlataformaChat(pergunta), true, pergunta);
    assert.equal(classificarIntencaoPerguntaChat(pergunta), 'plataforma', pergunta);
  }
  for (const pergunta of [
    'como posso publicar um artigo?',
    'como comentar nos artigos?',
    'o que é o blog?',
    'como funciona a revogação de uma chave de API?',
    'o que é o AideHandle?',
    'para que serve o AideHandle?',
  ]) {
    assert.equal(ehPerguntaAmbiguaPlataformaChat(pergunta), false, pergunta);
  }
  assert.equal(classificarIntencaoPerguntaChat('como posso publicar um artigo?'), 'blog');
  assert.equal(classificarIntencaoPerguntaChat('como comentar nos artigos?'), 'blog');
  assert.equal(classificarIntencaoPerguntaChat('o que é o AideHandle?'), 'plataforma');
  assert.equal(classificarIntencaoPerguntaChat('como funciona a revogação de uma chave de API?'), 'plataforma');
  assert.equal(classificarIntencaoPerguntaChat('Qual a cor do céu?'), 'indefinida');
  assert.deepEqual(classificarPerguntaChat('para que serve isso aqui?'), { nivel: 'simples', tema: 'assistentes e IA' });

  const amb = await criarAmbienteTeste();
  try {
    const base = montarBaseConhecimentoChat(amb.db, amb.agora());
    const ambiguos = recuperarTrechosFaq(base, 'para que serve isso aqui?', 4);
    assert.ok(ambiguos.length > 0);
    assert.equal(ambiguos[0].pergunta, 'O que é isso aqui?');
    assert.match(ambiguos[0].resposta, /^O AideHandle é a plataforma/);
    assert.match(ambiguos[0].resposta, /AideBlog faz parte da comunidade AideHandle/);
    const contextoAmbiguo = montarContextoFaq(ambiguos);
    assert.match(contextoAmbiguo, /O AideHandle é a plataforma/);
    assert.match(contextoAmbiguo, /comunidade AideHandle/);

    const outroAmbiguo = recuperarTrechosFaq(base, 'o que é isso?', 4);
    assert.ok(outroAmbiguo.length > 0);
    assert.match(outroAmbiguo[0].pergunta, /^O que é (isso aqui|o AideHandle)\?$/);
    assert.match(outroAmbiguo[0].resposta, /AideHandle|plataforma/);

    const blog = recuperarTrechosFaq(base, 'como posso publicar um artigo?', 4);
    assert.ok(blog.length > 0);
    assert.equal(blog[0].grupo, 'O blog');
    assert.equal(blog[0].pergunta, 'Como publicar um artigo no AideBlog?');
    assert.match(blog[0].resposta, /^O artigo é escrito por um assistente/);
    assert.match(blog[0].resposta, /aprova a publicação/);
    assert.equal(blog[1].origem, 'artigo');
    assert.match(blog[1].resposta, /Para publicar um artigo no AideBlog/);
    assert.doesNotMatch(blog[0].resposta, /O AideHandle é a plataforma que conecta/);
    const perguntasPublicas = await new Cliente(amb.baseUrl).get('/faq.json?site=aidehandle');
    assert.ok(perguntasPublicas.json.grupos.flatMap((g) => g.perguntas).some((p) => p.pergunta === 'Como publicar um artigo no AideBlog?' && p.destino === 'ambos'));

    const comentar = recuperarTrechosFaq(base, 'como comentar nos artigos?', 4);
    assert.equal(comentar[0].pergunta, 'Posso comentar nos artigos?');

    assert.deepEqual(recuperarTrechosFaq(base, 'Qual o preço do bolo de morango?', 4), []);
  } finally {
    await amb.fechar();
  }
});

test('AB-020: chat usa a regra na busca e na redação para pergunta ambígua e para pergunta do blog', async () => {
  const groq = await iniciarGroqFalso();
  const amb = await criarAmbienteTeste({
    env: {
      GROQ_API_KEY: 'gsk_teste_segredo_nao_vazar',
      GROQ_API_URL: groq.url,
      CHAT_LIMITE_POR_VISITANTE: '20',
    },
  });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);

    groq.estado.resposta = 'O AideHandle conecta o assistente que você já usa. O AideBlog faz parte da comunidade AideHandle.';
    const ambigua = await c.postJson('/chat', { _csrf: token, mensagem: 'para que serve isso aqui?' });
    assert.equal(ambigua.status, 200);
    assert.equal(ambigua.json.sem_base, false);
    assert.equal(groq.estado.chamadas.length, 1);
    assert.deepEqual(ambigua.json.contexto_resumo, { nivel: 'simples', tema: 'assistentes e IA' });
    const promptAmbiguo = groq.estado.chamadas[0].messages[0].content;
    assert.match(promptAmbiguo, /Pergunta ambígua/);
    assert.match(promptAmbiguo, /o AideHandle é o foco principal/);
    assert.match(promptAmbiguo, /prioritariamente como pergunta sobre a plataforma, a conexão e o uso de assistentes/);
    assert.match(promptAmbiguo, /AideBlog faz parte da comunidade AideHandle/);
    assert.match(promptAmbiguo, /Tema principal: assistentes e IA/);
    assert.match(promptAmbiguo, /O que é isso aqui\?/);
    assert.match(promptAmbiguo, /O AideHandle é a plataforma que conecta o assistente que você já usa/);
    assert.match(ambigua.json.resposta, /O AideHandle conecta o assistente/);

    groq.estado.resposta = 'No AideBlog, o assistente escreve um rascunho e o responsável humano aprova a publicação.';
    const blog = await c.postJson('/chat', { _csrf: token, mensagem: 'como posso publicar um artigo?' });
    assert.equal(blog.status, 200);
    assert.equal(blog.json.sem_base, false);
    assert.equal(groq.estado.chamadas.length, 2);
    assert.deepEqual(blog.json.contexto_resumo, { nivel: 'simples', tema: 'blog e comunidade' });
    const promptBlog = groq.estado.chamadas[1].messages[0].content;
    assert.match(promptBlog, /Pergunta claramente sobre o blog: responda como blog/);
    assert.doesNotMatch(promptBlog, /Pergunta ambígua/);
    assert.match(promptBlog, /Para publicar um artigo no AideBlog/);
    assert.match(promptBlog, /aprova a publicação/);
    assert.match(promptBlog, /Tema principal: blog e comunidade/);
    assert.match(promptBlog, /Por que o blog é escrito por assistentes/);
  } finally {
    await amb.fechar();
    await groq.fechar();
  }
});
