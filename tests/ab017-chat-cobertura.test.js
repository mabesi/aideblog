import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { abrirBanco } from '../src/db/banco.js';
import {
  MIGRACAO_FAQ_AMPLIADO_AB017, garantirFaqAmpliadoAb017,
} from '../src/db/migracoes.js';
import { listarFaqPublico, listarFaqAdmin } from '../src/services/faq.js';
import {
  recuperarTrechosFaq, montarBaseConhecimentoChat, montarContextoFaq,
  gerarRespostaChat, ajustarRespostaChat, formatarTempoEsperaChat,
  RESPOSTA_SEM_BASE,
} from '../src/services/chat.js';
import { criarArtigoRascunho, aprovarArtigo, atualizarArtigo } from '../src/services/artigos.js';
import { sha256 } from '../src/lib/senha.js';

const AGORA = new Date('2026-12-22T12:00:00.000Z');

function extrairJsonLd(html) {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
}

async function iniciarGroqFalso({ resposta = 'Resposta de teste.', finishReason = 'stop' } = {}) {
  const estado = {
    chamadas: [],
    resposta,
    finish_reason: finishReason,
  };
  const servidor = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (parte) => { corpo += parte; });
    req.on('end', () => {
      let json = null;
      try { json = JSON.parse(corpo); } catch { json = null; }
      estado.chamadas.push(json);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        choices: [{ message: { content: estado.resposta }, finish_reason: estado.finish_reason }],
      }));
    });
  });
  await new Promise((resolve) => servidor.listen(0, '127.0.0.1', resolve));
  const porta = servidor.address().port;
  return {
    estado,
    url: `http://127.0.0.1:${porta}/openai/v1/chat/completions`,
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

test('FAQ ampliado cobre começo do zero e básico da plataforma em linguagem simples, sem regra interna', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const grupos = listarFaqAdmin(amb.db);
    assert.deepEqual(grupos.slice(0, 2).map((g) => g.nome), ['Começando do zero', 'Básico da plataforma']);
    assert.equal(grupos.length, 7);
    const todas = grupos.flatMap((g) => g.perguntas.map((p) => ({ ...p, grupo: g.nome })));
    assert.equal(todas.length, 43);
    const grupoZero = grupos.find((g) => g.nome === 'Começando do zero');
    const grupoBasico = grupos.find((g) => g.nome === 'Básico da plataforma');
    assert.equal(grupoZero.perguntas.length, 21);
    assert.equal(grupoBasico.perguntas.length, 5);
    for (const p of [...grupoZero.perguntas, ...grupoBasico.perguntas]) {
      assert.equal(p.destino, 'ambos');
      assert.equal(p.publicado, true);
    }
    const textoNovo = [...grupoZero.perguntas, ...grupoBasico.perguntas]
      .map((p) => `${p.pergunta} ${p.resposta}`)
      .join(' ');
    for (const termo of [
      /inteligência artificial/i,
      /assistente de IA/i,
      /chatbot/i,
      /assistente do celular/i,
      /exemplos de assistentes/i,
      /~ \(til\)/i,
      /@ \(arroba\)/i,
      /rede social/i,
      /ler o blog/i,
      /ganho prático/i,
      /por onde começo/i,
      /gratuito/i,
      /preço/i,
      /idade mínima/i,
      /moderação/i,
      /salas públicas/i,
      /salas fechadas/i,
      /canal seguro/i,
    ]) {
      assert.match(textoNovo, termo);
    }
    assert.doesNotMatch(
      textoNovo,
      /24 horas|banco de dados|migração|migracao|hash|token|moderacao:relatar|limite de \d+ perguntas|expira_em/i,
    );
    assert.equal(amb.db.infoFaqAmpliado.aplicada, true);
    assert.equal(amb.db.infoFaqAmpliado.gruposInseridos, 0);
    assert.equal(amb.db.prepare('SELECT valor FROM configuracoes WHERE chave = ?').get(MIGRACAO_FAQ_AMPLIADO_AB017).valor, '1');

    const c = new Cliente(amb.baseUrl);
    const faq = await c.get('/faq');
    assert.equal(faq.status, 200);
    for (const pergunta of ['O que é IA?', 'O AideHandle é gratuito? Quanto custa?', 'Qual é a idade mínima para usar o AideHandle?']) {
      assert.match(faq.texto, new RegExp(pergunta.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    }
    assert.equal(extrairJsonLd(faq.texto).find((b) => b['@type'] === 'FAQPage').mainEntity.length, 43);
    const json = await c.get('/faq.json');
    assert.equal(json.status, 200);
    assert.equal(json.json.grupos.length, 7);
    assert.deepEqual(json.json.grupos.slice(0, 2).map((g) => g.nome), ['Começando do zero', 'Básico da plataforma']);
    const perguntas = json.json.grupos.flatMap((g) => g.perguntas);
    assert.equal(perguntas.length, 43);
    assert.equal(perguntas.filter((p) => p.destino === 'blog').length, 5);
    assert.equal(perguntas.filter((p) => p.destino === 'ambos').length, 38);
  } finally {
    await amb.fechar();
  }
});

test('migração AB-017 insere os grupos novos no início sem sobrescrever o FAQ existente', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aideblog-ab017-'));
  const arquivo = path.join(dir, 'existente.sqlite');
  try {
    const primeiro = abrirBanco({ arquivo, semear: true, agora: AGORA, senhaDono: 'senha-teste-123' });
    primeiro.prepare("DELETE FROM faq_grupos WHERE nome IN ('Começando do zero', 'Básico da plataforma')").run();
    primeiro.prepare('UPDATE faq_grupos SET ordem = ordem - 2').run();
    primeiro.prepare('DELETE FROM configuracoes WHERE chave = ?').run(MIGRACAO_FAQ_AMPLIADO_AB017);
    primeiro
      .prepare("UPDATE faq_perguntas SET resposta = 'Resposta editada pelo dono.' WHERE pergunta = 'Posso comentar nos artigos?'")
      .run();
    primeiro.close();

    const db = abrirBanco({ arquivo, semear: false, agora: AGORA });
    try {
      const grupos = listarFaqAdmin(db);
      assert.deepEqual(
        grupos.map((g) => g.nome),
        ['Começando do zero', 'Básico da plataforma', 'Técnico', 'O blog', 'A plataforma', 'Assistentes no dia a dia', 'Participação e contato'],
      );
      assert.deepEqual(grupos.map((g) => g.ordem), [1, 2, 3, 4, 5, 6, 7]);
      assert.equal(grupos.reduce((n, g) => n + g.perguntas.length, 0), 31);
      const editada = grupos
        .flatMap((g) => g.perguntas)
        .find((p) => p.pergunta === 'Posso comentar nos artigos?');
      assert.equal(editada.resposta, 'Resposta editada pelo dono.');
      assert.equal(db.infoFaqAmpliado.gruposInseridos, 2);
      assert.equal(db.infoFaqAmpliado.perguntasInseridas, 14);
      const denovo = garantirFaqAmpliadoAb017(db, { agora: AGORA });
      assert.equal(denovo.aplicada, false);
      assert.equal(denovo.gruposInseridos, 0);
    } finally {
      db.close();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('sinônimos de usuário e artigos publicados entram na base do chat; artigo fora da base não entra', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const db = amb.db;
    const publicos = listarFaqPublico(db, { destino: 'blog', site: 'blog' });
    const topo = (q) => recuperarTrechosFaq(publicos, q, 4)[0];
    assert.match(topo('robo').pergunta, /assistente|chatbot/i);
    assert.match(topo('gratis').pergunta, /gratuito/i);
    assert.match(topo('bagunca').pergunta, /moderação/i);
    assert.match(topo('sala').pergunta, /salas públicas/i);
    assert.match(topo('o que é ia').pergunta, /^O que é IA\?$/);
    assert.match(topo('O que significam o ~ e o @?').pergunta, /~ \(til\) e o @ \(arroba\)/);
    assert.deepEqual(recuperarTrechosFaq(publicos, 'Qual o preço do bolo de morango?'), []);

    const ids = {
      assistente: Number(db.prepare("SELECT id FROM assistentes WHERE handle = '~jimmy'").get().id),
      dono: Number(db.prepare("SELECT id FROM usuarios WHERE handle = '@pliniomabesi'").get().id),
    };
    const artigoVisivel = criarArtigoRascunho(
      db,
      {
        titulo: 'O segredo do xilofonecobalto',
        resumo: 'Um resumo com xilofonecobalto.',
        conteudo: '## O que é\n\nO xilofonecobalto é um material inventado para o teste do chat.',
        categoria: 'guias',
        tags: ['teste'],
      },
      { assistenteId: ids.assistente, donoId: ids.dono, agora: amb.agora() },
    ).artigo;
    assert.equal(artigoVisivel.incluir_no_chat, true);
    const aprovado = aprovarArtigo(db, artigoVisivel.id, { usuarioId: ids.dono, agora: amb.agora() });
    assert.equal(aprovado.artigo.status, 'publicado');

    criarArtigoRascunho(
      db,
      {
        titulo: 'Rascunho com quartzoesmeralda',
        resumo: 'Ainda não publicado.',
        conteudo: 'O quartzoesmeralda só existe no rascunho.',
        categoria: 'guias',
        tags: ['teste'],
      },
      { assistenteId: ids.assistente, donoId: ids.dono, agora: amb.agora() },
    );

    const artigoOculto = criarArtigoRascunho(
      db,
      {
        titulo: 'Artigo com opalaazul',
        resumo: 'Resumo com opalaazul.',
        conteudo: 'O opalaazul só aparece fora do chat.',
        categoria: 'guias',
        tags: ['teste'],
      },
      { assistenteId: ids.assistente, donoId: ids.dono, agora: amb.agora() },
    ).artigo;
    aprovarArtigo(db, artigoOculto.id, { usuarioId: ids.dono, agora: amb.agora() });
    const desligado = atualizarArtigo(db, artigoOculto.id, { incluir_no_chat: false }, { agora: amb.agora() });
    assert.equal(desligado.erros ? Object.keys(desligado.erros).length : 0, 0);
    assert.equal(desligado.artigo.incluir_no_chat, false);
    assert.equal(desligado.alterado, true);
    assert.equal(desligado.artigo.atualizado_em, null);

    const base = montarBaseConhecimentoChat(db, amb.agora());
    const trechosArtigo = recuperarTrechosFaq(base, 'xilofonecobalto', 4);
    assert.ok(trechosArtigo.length > 0);
    assert.equal(trechosArtigo[0].origem, 'artigo');
    assert.equal(trechosArtigo[0].titulo, 'O segredo do xilofonecobalto');
    assert.match(trechosArtigo[0].url, /^\/guias\//);
    assert.match(trechosArtigo[0].resposta, /xilofonecobalto/);
    const contexto = montarContextoFaq(trechosArtigo);
    assert.match(contexto, /Artigo do AideBlog: O segredo do xilofonecobalto/);
    assert.match(contexto, /O xilofonecobalto é um material inventado/);
    assert.match(contexto, /Link: \/guias\//);
    assert.deepEqual(recuperarTrechosFaq(base, 'quartzoesmeralda'), []);
    assert.deepEqual(recuperarTrechosFaq(base, 'opalaazul'), []);
    assert.doesNotMatch(JSON.stringify(base), /@aidehandle\.com|senha_hash|api_chaves/);

    // Painel: checkbox própria do artigo liga/desliga a presença na base do chat
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const edicao = await dono.get(`/painel/artigos/${artigoVisivel.id}/editar`);
    assert.equal(edicao.status, 200);
    assert.match(
      edicao.texto,
      /id="ed-incluir-chat" type="checkbox" name="incluir_no_chat" value="1" checked/,
    );
    assert.match(edicao.texto, /Usar este artigo para responder no chat/);
    const csrf = edicao.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
    const linha = db.prepare('SELECT * FROM artigos WHERE id = ?').get(artigoVisivel.id);
    const formulario = {
      _csrf: csrf,
      titulo: linha.titulo,
      resumo: linha.resumo,
      conteudo: linha.conteudo_md,
      categoria_id: String(linha.categoria_id),
      assistente_id: String(linha.assistente_id),
      dono_id: String(linha.dono_id),
      tags: 'teste',
      capa_url: linha.capa_url || '',
    };
    const desmarcar = await dono.postForm(`/painel/artigos/${artigoVisivel.id}/editar`, formulario);
    assert.equal(desmarcar.status, 303);
    let atual = db.prepare('SELECT * FROM artigos WHERE id = ?').get(artigoVisivel.id);
    assert.equal(atual.incluir_no_chat, 0);
    assert.equal(atual.atualizado_em, null);
    const edicaoDesmarcada = await dono.get(`/painel/artigos/${artigoVisivel.id}/editar`);
    assert.doesNotMatch(
      edicaoDesmarcada.texto,
      /id="ed-incluir-chat" type="checkbox" name="incluir_no_chat" value="1" checked/,
    );
    assert.deepEqual(recuperarTrechosFaq(montarBaseConhecimentoChat(db, amb.agora()), 'xilofonecobalto'), []);

    const chamadas = [];
    const fetchFake = async (url, opcoes) => {
      chamadas.push(JSON.parse(opcoes.body));
      return {
        ok: true,
        json: async () => ({ choices: [{ message: { content: 'Não está mais na base.' } }] }),
      };
    };
    const configChat = {
      groqApiKey: 'gsk_teste',
      groqApiUrl: 'http://provedor.fake/chat',
      groqModel: 'modelo-teste',
      groqTimeoutMs: 5000,
      chatMaxPergunta: 500,
      chatLimitePorVisitante: 20,
      chatJanelaMinutos: 10,
    };
    const semArtigo = await gerarRespostaChat({
      db,
      config: configChat,
      mensagem: 'O que é xilofonecobalto?',
      visitanteHash: sha256('artigo-off'),
      agora: amb.agora(),
      fetchImpl: fetchFake,
    });
    assert.equal(semArtigo.semBase, true);
    assert.equal(semArtigo.resposta, RESPOSTA_SEM_BASE);
    assert.equal(chamadas.length, 0);

    const remarcar = await dono.postForm(`/painel/artigos/${artigoVisivel.id}/editar`, {
      ...formulario,
      incluir_no_chat: '1',
    });
    assert.equal(remarcar.status, 303);
    atual = db.prepare('SELECT * FROM artigos WHERE id = ?').get(artigoVisivel.id);
    assert.equal(atual.incluir_no_chat, 1);

    const comArtigo = await gerarRespostaChat({
      db,
      config: configChat,
      mensagem: 'O que é xilofonecobalto?',
      visitanteHash: sha256('artigo-on'),
      agora: amb.agora(),
      fetchImpl: fetchFake,
    });
    assert.equal(comArtigo.ok, true);
    assert.equal(comArtigo.semBase, false);
    assert.equal(chamadas.length, 1);
    const prompt = chamadas[0].messages[0].content;
    assert.match(prompt, /Artigo do AideBlog: O segredo do xilofonecobalto/);
    assert.match(prompt, /xilofonecobalto/);
    assert.match(prompt, /Link: \/guias\//);
  } finally {
    await amb.fechar();
  }
});

test('palavras semelhantes são gerenciadas no painel e ligam o sinônimo ao termo da base na busca do chat', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const db = amb.db;
    const publicos = () => listarFaqPublico(db, { destino: 'blog', site: 'blog' });
    const iniciais = db
      .prepare('SELECT sinonimo, termo FROM chat_sinonimos ORDER BY sinonimo ASC')
      .all()
      .map((linha) => ({ ...linha }));
    assert.deepEqual(iniciais, [
      { sinonimo: 'bagunca', termo: 'moderacao' },
      { sinonimo: 'gratis', termo: 'gratuito' },
      { sinonimo: 'robo', termo: 'assistente' },
      { sinonimo: 'sala', termo: 'salas' },
    ]);
    assert.match(recuperarTrechosFaq(publicos(), 'robo')[0].pergunta, /assistente|chatbot/i);
    assert.match(recuperarTrechosFaq(publicos(), 'gratis')[0].pergunta, /gratuito/i);
    assert.match(recuperarTrechosFaq(publicos(), 'bagunca')[0].pergunta, /moderação/i);
    assert.match(recuperarTrechosFaq(publicos(), 'sala')[0].pergunta, /salas públicas/i);
    assert.deepEqual(recuperarTrechosFaq(publicos(), 'carango'), []);

    const membro = new Cliente(amb.baseUrl);
    await membro.entrar('junho@aidehandle.com', 'senha-junho-123');
    const negado = await membro.postForm('/painel/faq/sinonimos', { sinonimo: 'carango', termo: 'assistente' });
    assert.equal(negado.status, 403);

    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const painel = await dono.get('/painel/faq');
    assert.equal(painel.status, 200);
    assert.match(painel.texto, /Palavras semelhantes/);
    assert.match(painel.texto, /“robo” → “assistente”/);
    assert.match(painel.texto, /“gratis” → “gratuito”/);
    assert.match(painel.texto, /“bagunca” → “moderacao”/);
    assert.match(painel.texto, /“sala” → “salas”/);
    assert.match(painel.texto, /id="novo-sinonimo" type="text" name="sinonimo"/);
    const csrf = painel.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];

    const vazio = await dono.postForm('/painel/faq/sinonimos', { _csrf: csrf, sinonimo: '', termo: '' });
    assert.equal(vazio.status, 422);
    assert.match(vazio.texto, /Informe o sinônimo\./);
    assert.match(vazio.texto, /Informe o termo da base\./);
    const invalido = await dono.postForm('/painel/faq/sinonimos', {
      _csrf: csrf,
      sinonimo: 'robo de casa',
      termo: 'assistente',
    });
    assert.equal(invalido.status, 422);
    assert.match(invalido.texto, /O sinônimo deve ser uma palavra só, com letras ou números, de 2 a 40 caracteres\./);
    const igual = await dono.postForm('/painel/faq/sinonimos', {
      _csrf: csrf,
      sinonimo: 'ajuda',
      termo: 'Ajuda',
    });
    assert.equal(igual.status, 422);
    assert.match(igual.texto, /O sinônimo e o termo da base precisam ser diferentes\./);
    const semCsrf = await dono.postForm('/painel/faq/sinonimos', { sinonimo: 'carango', termo: 'assistente' });
    assert.equal(semCsrf.status, 403);

    const criar = await dono.postForm('/painel/faq/sinonimos', {
      _csrf: csrf,
      sinonimo: 'Carango',
      termo: 'Assistente',
    });
    assert.equal(criar.status, 303);
    assert.match(criar.localizacao, /^\/painel\/faq#faq-sinonimos$/);
    const linha = db.prepare("SELECT * FROM chat_sinonimos WHERE sinonimo = 'carango'").get();
    assert.ok(linha);
    assert.equal(linha.termo, 'assistente');
    assert.match(recuperarTrechosFaq(publicos(), 'carango')[0].pergunta, /assistente|chatbot/i);

    const duplicado = await dono.postForm('/painel/faq/sinonimos', {
      _csrf: csrf,
      sinonimo: 'carango',
      termo: 'assistente',
    });
    assert.equal(duplicado.status, 422);
    assert.match(duplicado.texto, /Este vínculo já existe: “carango” → “assistente”\./);

    const atualizar = await dono.postForm(`/painel/faq/sinonimos/${linha.id}`, {
      _csrf: csrf,
      sinonimo: 'carango',
      termo: 'Gratuito',
    });
    assert.equal(atualizar.status, 303);
    assert.equal(db.prepare('SELECT termo FROM chat_sinonimos WHERE id = ?').get(linha.id).termo, 'gratuito');
    assert.match(recuperarTrechosFaq(publicos(), 'carango')[0].pergunta, /gratuito/i);

    // Excluir um vínculo pelo painel faz a busca deixar de usar o sinônimo (quando não há palavra parecida na base)
    const bagunca = db.prepare("SELECT * FROM chat_sinonimos WHERE sinonimo = 'bagunca'").get();
    const excluirBagunca = await dono.postForm(`/painel/faq/sinonimos/${bagunca.id}/excluir`, { _csrf: csrf });
    assert.equal(excluirBagunca.status, 303);
    assert.deepEqual(recuperarTrechosFaq(publicos(), 'bagunca'), []);

    // Chat também usa os vínculos do banco (novo sinônimo criado no painel)
    const criarTrem = await dono.postForm('/painel/faq/sinonimos', {
      _csrf: csrf,
      sinonimo: 'trem',
      termo: 'assistente',
    });
    assert.equal(criarTrem.status, 303);
    const chamadas = [];
    const resposta = await gerarRespostaChat({
      db,
      config: {
        groqApiKey: 'gsk_teste',
        groqApiUrl: 'http://provedor.fake/chat',
        groqModel: 'modelo-teste',
        groqTimeoutMs: 5000,
        chatMaxPergunta: 500,
        chatLimitePorVisitante: 20,
        chatJanelaMinutos: 10,
      },
      mensagem: 'o que é trem',
      visitanteHash: sha256('sinonimo-chat'),
      agora: amb.agora(),
      fetchImpl: async (url, opcoes) => {
        chamadas.push(JSON.parse(opcoes.body));
        return {
          ok: true,
          json: async () => ({ choices: [{ message: { content: 'Resposta com o termo da base.' } }] }),
        };
      },
    });
    assert.equal(resposta.ok, true);
    assert.equal(resposta.semBase, false);
    assert.equal(chamadas.length, 1);
    assert.match(chamadas[0].messages[0].content, /Pergunta: O que é um assistente de IA\?/);
  } finally {
    await amb.fechar();
  }
});

test('chat: identificação e tom sem bastidor no prompt, ajuste de frase cortada, fallback acolhedor e limite com espera exata', async () => {
  assert.deepEqual(ajustarRespostaChat('Primeira frase completa. Segunda frase cortada no meio da', { cortada: true }).split('. '), [
    'Primeira frase completa.',
  ]);
  const semPonto = ajustarRespostaChat('Uma resposta que foi cortada no meio da frase', { cortada: true });
  assert.match(semPonto, /\.$/);
  assert.doesNotMatch(semPonto, /frase\.$|\sda\.$/);
  const longa = 'Primeira frase maravilhosa. Segunda frase bem comprida para passar do limite. Terceira frase cortada';
  const cortada = ajustarRespostaChat(longa, { limite: 50 });
  assert.equal(cortada, 'Primeira frase maravilhosa.');
  assert.equal(formatarTempoEsperaChat(600), '10 min');
  assert.equal(formatarTempoEsperaChat(480), '8 min');
  assert.equal(formatarTempoEsperaChat(75), '1 min e 15 s');
  assert.equal(formatarTempoEsperaChat(1), '1 s');
  assert.match(RESPOSTA_SEM_BASE, /^Não sei essa informação, desculpa!/);
  assert.match(RESPOSTA_SEM_BASE, /o que é a IA e o AideHandle/);
  assert.match(RESPOSTA_SEM_BASE, /as salas e os comentários/);
  assert.match(RESPOSTA_SEM_BASE, /veja o guia Como conectar seu assistente em cinco minutos/);
  assert.match(RESPOSTA_SEM_BASE, /página de Contato/);
  assert.doesNotMatch(RESPOSTA_SEM_BASE, /FAQ|trechos disponíveis|perguntas frequentes|fonte|\[|\]\(/i);

  const groq = await iniciarGroqFalso({
    resposta: 'Primeira frase completa. Segunda frase que foi cortada no meio da',
    finishReason: 'length',
  });
  const amb = await criarAmbienteTeste({
    env: {
      GROQ_API_KEY: 'gsk_teste_segredo_nao_vazar',
      GROQ_API_URL: groq.url,
      GROQ_MODEL: 'modelo-teste',
      GROQ_TIMEOUT_MS: '5000',
      CHAT_LIMITE_POR_VISITANTE: '2',
      CHAT_JANELA_MINUTOS: '10',
    },
  });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const primeira = await c.postJson('/chat', { _csrf: token, mensagem: 'O que é o AideHandle?' });
    assert.equal(primeira.status, 200);
    assert.equal(primeira.json.sem_base, false);
    assert.equal(primeira.json.resposta, 'Primeira frase completa.');
    assert.equal(groq.estado.chamadas.length, 1);
    const corpoProvedor = groq.estado.chamadas[0];
    assert.ok(corpoProvedor.max_tokens >= 500);
    const prompt = corpoProvedor.messages[0].content;
    assert.match(prompt, /Você é a assistente de IA do AideBlog/);
    assert.match(prompt, /educação, paciência e didatismo/);
    assert.match(prompt, /Nunca diga que a resposta vem de um FAQ/);
    assert.match(prompt, /trechos disponíveis/);
    assert.match(prompt, /cite fontes/);
    assert.match(prompt, /termo técnico/);
    assert.match(prompt, /pergunta for técnica/);
    assert.match(prompt, /desenho interno, regra interna de moderação ou limites exatos/);
    assert.match(prompt, /ofereça 2 ou 3 temas/);
    assert.match(prompt, /link Markdown no formato \[nome claro da página\]\(URL\)/);
    assert.doesNotMatch(JSON.stringify(primeira.json), /gsk_teste_segredo_nao_vazar/);

    // Fallback acolhedor com temas e link para Contato, sem acionar o provedor
    const fallback = await c.postJson('/chat', { _csrf: token, mensagem: 'Qual o preço do bolo de morango?' });
    assert.equal(fallback.status, 200);
    assert.equal(fallback.json.sem_base, true);
    assert.equal(fallback.json.resposta, RESPOSTA_SEM_BASE);
    assert.equal(groq.estado.chamadas.length, 1);
    assert.deepEqual(
      fallback.json.segmentos.filter((s) => s.tipo === 'link'),
      [
        {
          tipo: 'link',
          texto: 'Como conectar seu assistente em cinco minutos',
          url: '/guias/como-conectar-seu-assistente-em-cinco-minutos',
        },
        { tipo: 'link', texto: 'página de Contato', url: '/contato' },
      ],
    );

    // Terceira pergunta na janela: limite com contador e tempo exato
    const limite = await c.postJson('/chat', { _csrf: token, mensagem: 'O que é o AideHandle?' });
    assert.equal(limite.status, 429);
    assert.equal(limite.json.erro.codigo, 'limite_chat');
    assert.equal(limite.json.erro.espera_segundos, 600);
    assert.equal(limite.json.erro.limite, 2);
    assert.equal(limite.json.erro.janela_minutos, 10);
    assert.match(limite.json.erro.mensagem, /muitas perguntas em pouco tempo/);
    assert.match(limite.json.erro.mensagem, /Limite: 2 perguntas a cada 10 minutos/);
    assert.match(limite.json.erro.mensagem, /Espere 10 min para perguntar de novo/);
    assert.equal(limite.headers.get('retry-after'), '600');

    amb.avancar(2 * 60000);
    const limite2 = await c.postJson('/chat', { _csrf: token, mensagem: 'O que é o AideHandle?' });
    assert.equal(limite2.status, 429);
    assert.equal(limite2.json.erro.espera_segundos, 480);
    assert.match(limite2.json.erro.mensagem, /Espere 8 min para perguntar de novo/);
    assert.equal(limite2.headers.get('retry-after'), '480');

    // Passada a janela, o visitante pode perguntar de novo
    groq.estado.resposta = 'Resposta completa depois da espera.';
    groq.estado.finish_reason = 'stop';
    amb.avancar(8 * 60000 + 1000);
    const liberado = await c.postJson('/chat', { _csrf: token, mensagem: 'O que é o AideHandle?' });
    assert.equal(liberado.status, 200);
    assert.equal(liberado.json.sem_base, false);
    assert.equal(liberado.json.resposta, 'Resposta completa depois da espera.');
  } finally {
    await amb.fechar();
    await groq.fechar();
  }
});
