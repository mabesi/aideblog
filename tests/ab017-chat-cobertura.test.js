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
  montarBaseChat, montarSinonimosMotorChat, gerarRespostaChat, formatarTempoEsperaChat,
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
    assert.equal(todas.length, 108);
    const grupoZero = grupos.find((g) => g.nome === 'Começando do zero');
    const grupoBasico = grupos.find((g) => g.nome === 'Básico da plataforma');
    assert.equal(grupoZero.perguntas.length, 32);
    assert.equal(grupoBasico.perguntas.length, 35);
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
    assert.equal(extrairJsonLd(faq.texto).find((b) => b['@type'] === 'FAQPage').mainEntity.length, 108);
    const json = await c.get('/faq.json');
    assert.equal(json.status, 200);
    assert.equal(json.json.grupos.length, 7);
    assert.deepEqual(json.json.grupos.slice(0, 2).map((g) => g.nome), ['Começando do zero', 'Básico da plataforma']);
    const perguntas = json.json.grupos.flatMap((g) => g.perguntas);
    assert.equal(perguntas.length, 108);
    assert.equal(perguntas.filter((p) => p.destino === 'blog').length, 6);
    assert.equal(perguntas.filter((p) => p.destino === 'ambos').length, 102);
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
      assert.equal(grupos.reduce((n, g) => n + g.perguntas.length, 0), 55);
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

test('sinônimos de usuário e artigos publicados entram na base do motor; artigo fora da base não entra', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const db = amb.db;
    const baseInicial = montarBaseChat(db, { agora: amb.agora() });
    assert.ok(baseInicial.qa.some((item) => item.question === 'O que é o AideHandle?'));
    const sinonimos = montarSinonimosMotorChat(db);
    assert.ok(sinonimos.assistente.includes('robô'));
    assert.ok(sinonimos.assistente.includes('bot'));
    assert.ok(sinonimos.assistente.includes('chatbot'));
    assert.ok(sinonimos.gratuito.includes('grátis'));
    assert.ok(sinonimos.assistente.includes('robo'));
    assert.deepEqual(baseInicial.documents.length, 12);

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

    const base = montarBaseChat(db, { agora: amb.agora() });
    const documentoVisivel = base.documents.find((doc) => doc.title === 'O segredo do xilofonecobalto');
    assert.ok(documentoVisivel);
    assert.match(documentoVisivel.text, /O xilofonecobalto é um material inventado/);
    assert.ok(!base.documents.some((doc) => /quartzoesmeralda/.test(doc.title + doc.text)));
    assert.ok(!base.documents.some((doc) => /opalaazul/.test(doc.title + doc.text)));
    assert.doesNotMatch(JSON.stringify(base), /@aidehandle\.com|senha_hash|api_chaves/);

    // Painel: checkbox própria do artigo liga/desliga a presença na base do motor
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
    assert.ok(!montarBaseChat(db, { agora: amb.agora() }).documents.some((doc) => /xilofonecobalto/.test(doc.title + doc.text)));

    const chamadas = [];
    const fetchFake = async (url, opcoes) => {
      chamadas.push(JSON.parse(opcoes.body));
      return {
        ok: true,
        json: async () => ({ choices: [{ message: { content: 'SEM_RESPOSTA' } }] }),
      };
    };
    const configChat = {
      chatModelProvider: 'openai',
      chatModelName: 'modelo-teste',
      chatModelApiKey: 'segredo_teste',
      chatModelBaseUrl: 'http://provedor.fake/v1',
      chatModelTimeoutMs: 5000,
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
    assert.equal(chamadas.length, 1);
    assert.doesNotMatch(chamadas[0].messages[0].content, /xilofonecobalto/);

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
    assert.match(comArtigo.resposta, /xilofonecobalto/i);
  } finally {
    await amb.fechar();
  }
});

test('palavras semelhantes são gerenciadas no painel e ligam o sinônimo ao termo da base na busca do motor', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const db = amb.db;
    const iniciais = db
      .prepare('SELECT sinonimo, termo FROM chat_sinonimos ORDER BY sinonimo ASC')
      .all()
      .map((linha) => ({ ...linha }));
    assert.deepEqual(iniciais, [
      { sinonimo: 'anuncio', termo: 'propaganda' },
      { sinonimo: 'app', termo: 'aplicativo' },
      { sinonimo: 'bagunca', termo: 'moderacao' },
      { sinonimo: 'custo', termo: 'preco' },
      { sinonimo: 'deletar', termo: 'apagar' },
      { sinonimo: 'divulgacao', termo: 'propaganda' },
      { sinonimo: 'excluir', termo: 'apagar' },
      { sinonimo: 'gratis', termo: 'gratuito' },
      { sinonimo: 'loja', termo: 'lojas' },
      { sinonimo: 'robo', termo: 'assistente' },
      { sinonimo: 'sala', termo: 'salas' },
      { sinonimo: 'smartphone', termo: 'celular' },
      { sinonimo: 'telefone', termo: 'celular' },
      { sinonimo: 'valor', termo: 'preco' },
      { sinonimo: 'venda', termo: 'vender' },
      { sinonimo: 'zap', termo: 'whatsapp' },
    ]);
    const config = {
      chatModelProvider: 'openai',
      chatModelName: 'modelo-teste',
      chatModelApiKey: 'segredo_teste',
      chatModelBaseUrl: 'http://provedor.fake/v1',
      chatModelTimeoutMs: 5000,
      chatMaxPergunta: 500,
      chatLimitePorVisitante: 50,
      chatJanelaMinutos: 10,
    };
    const fetchSemResposta = async () => ({
      ok: true,
      json: async () => ({ choices: [{ message: { content: 'SEM_RESPOSTA' } }] }),
    });
    let contador = 0;
    const perguntar = (mensagem) => gerarRespostaChat({
      db,
      config,
      mensagem,
      visitanteHash: sha256(`sinonimo-${contador += 1}`),
      agora: amb.agora(),
      fetchImpl: fetchSemResposta,
    });
    for (const [pergunta, esperado] of [
      ['o que é robo', /assistente|chatbot/i],
      ['o que é gratis', /gratuito/i],
      ['o que é bagunca', /moderação/i],
      ['diferença entre sala publica e fechada', /salas públicas/i],
    ]) {
      const r = await perguntar(pergunta);
      assert.equal(r.semBase, false, pergunta);
      assert.match(r.resposta, pergunta === 'o que é bagunca' ? /modera/i : esperado, pergunta);
    }
    assert.equal(await perguntar('o que é carango').then((r) => r.semBase), true);

    const membro = new Cliente(amb.baseUrl);
    await membro.entrar('junho@aidehandle.com', 'senha-junho-123');
    const negado = await membro.postForm('/painel/faq/sinonimos', { sinonimo: 'carango', termo: 'assistente' });
    assert.equal(negado.status, 403);

    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const painel = await dono.get('/painel/faq/sinonimos');
    assert.equal(painel.status, 200);
    assert.match(painel.texto, /Palavras semelhantes/);
    assert.match(painel.texto, /“robo” → “assistente”/);
    assert.match(painel.texto, /“gratis” → “gratuito”/);
    assert.match(painel.texto, /“bagunca” → “moderacao”/);
    const painelSinonimos2 = await dono.get('/painel/faq/sinonimos?pagina=2');
    assert.match(painelSinonimos2.texto, /“sala” → “salas”/);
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
    assert.match(criar.localizacao, /^\/painel\/faq\/sinonimos$/);
    const linha = db.prepare("SELECT * FROM chat_sinonimos WHERE sinonimo = 'carango'").get();
    assert.ok(linha);
    assert.equal(linha.termo, 'assistente');
    const rCarango = await perguntar('o que é um carango de ia');
    assert.equal(rCarango.semBase, false);
    assert.match(rCarango.resposta, /assistente/i);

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
    const rCarangoGratis = await perguntar('o aidehandle é carango quanto custa');
    assert.equal(rCarangoGratis.semBase, false);
    assert.match(rCarangoGratis.resposta, /gratuito/i);

    // Excluir um vínculo pelo painel faz a busca deixar de usar o sinônimo
    const bagunca = db.prepare("SELECT * FROM chat_sinonimos WHERE sinonimo = 'bagunca'").get();
    const excluirBagunca = await dono.postForm(`/painel/faq/sinonimos/${bagunca.id}/excluir`, { _csrf: csrf });
    assert.equal(excluirBagunca.status, 303);
    assert.equal(await perguntar('o que é bagunca').then((r) => r.semBase), true);

    const criarTrem = await dono.postForm('/painel/faq/sinonimos', {
      _csrf: csrf,
      sinonimo: 'trem',
      termo: 'assistente',
    });
    assert.equal(criarTrem.status, 303);
    const rTrem = await perguntar('o que é um trem de ia');
    assert.equal(rTrem.semBase, false);
    assert.match(rTrem.resposta, /assistente|chatbot/i);
  } finally {
    await amb.fechar();
  }
});

test('chat: resposta direta, prompt com regras de redação, saída limpa, fallback acolhedor e limite com espera exata', async () => {
  assert.equal(formatarTempoEsperaChat(600), '10 min');
  assert.equal(formatarTempoEsperaChat(480), '8 min');
  assert.equal(formatarTempoEsperaChat(75), '1 min e 15 s');
  assert.equal(formatarTempoEsperaChat(1), '1 s');

  const modelo = await iniciarGroqFalso({
    resposta: '**Importante:** use a [página de Contato](/contato) e pronto.',
  });
  const amb = await criarAmbienteTeste({
    env: {
      MODEL_PROVIDER: 'openai',
      MODEL_NAME: 'modelo-teste',
      MODEL_API_KEY: 'gsk_teste_segredo_nao_vazar',
      MODEL_BASE_URL: modelo.url,
      MODEL_TIMEOUT_MS: '5000',
      CHAT_LIMITE_POR_VISITANTE: '2',
      CHAT_JANELA_MINUTOS: '10',
    },
  });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const direta = await c.postJson('/chat', { _csrf: token, mensagem: 'O que é o AideHandle?' });
    assert.equal(direta.status, 200);
    assert.equal(direta.json.sem_base, false);
    assert.equal(direta.json.fonte, 'direct');
    assert.match(direta.json.resposta, /O AideHandle é a plataforma que dá um contato próprio ao seu assistente/);
    assert.equal(modelo.estado.chamadas.length, 0);

    // Segunda pergunta: nova, chama o modelo com as regras de redação e devolve saída limpa
    const criativa = await c.postJson('/chat', { _csrf: token, mensagem: 'Quero um resumo criativo sobre robótica espacial' });
    assert.equal(criativa.status, 200);
    assert.equal(criativa.json.sem_base, false);
    assert.equal(criativa.json.fonte, 'model');
    assert.equal(criativa.json.resposta, 'Importante: use a página de Contato e pronto.');
    assert.equal(modelo.estado.chamadas.length, 1);
    const corpoProvedor = modelo.estado.chamadas[0];
    assert.equal(corpoProvedor.model, 'modelo-teste');
    assert.ok(corpoProvedor.max_tokens >= 700);
    const prompt = corpoProvedor.messages[0].content;
    assert.match(prompt, /plataforma conecta um assistente que a pessoa já usa/);
    assert.match(prompt, /nunca prometa criar um assistente do zero/i);
    assert.match(prompt, /garantia absoluta de segurança/i);
    assert.match(prompt, /chave vazada ou aparelho comprometido/i);
    assert.match(prompt, /senha só daquele serviço/);
    assert.match(prompt, /nome da página em link com nome legível/);
    assert.match(prompt, /pergunta ambígua é prioritariamente sobre o AideHandle/i);
    assert.match(prompt, /descrito com todas as letras nas informações confirmadas/i);
    assert.match(prompt, /~handle é o endereço do assistente/);
    assert.match(prompt, /@user é a pessoa responsável/);
    assert.doesNotMatch(prompt, /@handle/);
    assert.doesNotMatch(JSON.stringify(criativa.json), /gsk_teste_segredo_nao_vazar/);

    // Terceira pergunta na janela: limite com contador e tempo exato
    const limite = await c.postJson('/chat', { _csrf: token, mensagem: 'Outra pergunta nova sobre robótica lunar' });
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
    const limite2 = await c.postJson('/chat', { _csrf: token, mensagem: 'Outra pergunta nova sobre robótica marciana' });
    assert.equal(limite2.status, 429);
    assert.equal(limite2.json.erro.espera_segundos, 480);
    assert.match(limite2.json.erro.mensagem, /Espere 8 min para perguntar de novo/);
    assert.equal(limite2.headers.get('retry-after'), '480');

    // Passada a janela, o visitante pode perguntar de novo; fallback acolhedor quando o modelo não sabe
    modelo.estado.resposta = 'SEM_RESPOSTA';
    amb.avancar(8 * 60000 + 1000);
    const fallback = await c.postJson('/chat', { _csrf: token, mensagem: 'Qual o preço do bolo de morango?' });
    assert.equal(fallback.status, 200);
    assert.equal(fallback.json.sem_base, true);
    assert.equal(fallback.json.sem_resposta, true);
    assert.match(fallback.json.resposta, /^Desculpe, infelizmente ainda não tenho essa informação./);
    assert.match(fallback.json.resposta, /Posso ajudar com temas como:/);
    assert.match(fallback.json.resposta, /página de Contato/);
    assert.deepEqual(
      fallback.json.links,
      [{ name: 'página de Contato', address: '/contato' }],
    );
    assert.ok(Array.isArray(fallback.json.segmentos));
    assert.ok(fallback.json.segmentos.some((s) => s.tipo === 'link' && s.texto === 'página de Contato'));
  } finally {
    await amb.fechar();
    await modelo.fechar();
  }
});
