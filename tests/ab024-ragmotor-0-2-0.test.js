import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { montarBaseChat, obterMotorChat } from '../src/services/chat.js';
import { listarFaqAdmin } from '../src/services/faq.js';
import { atualizarArtigo } from '../src/services/artigos.js';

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
    MODEL_API_KEY: 'segredo_ab024',
    MODEL_BASE_URL: modelo.url,
    MODEL_TIMEOUT_MS: '5000',
    CHAT_LIMITE_POR_VISITANTE: '50',
    ...extras,
  };
}

function normalizarLista(valor) {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function checarLista(lista, limite, rotulo) {
  assert.ok(Array.isArray(lista), `${rotulo} deve ser lista`);
  assert.ok(lista.length <= limite, `${rotulo} acima do limite: ${lista.length}`);
  const vistos = new Set();
  for (const valor of lista) {
    assert.equal(typeof valor, 'string');
    assert.ok(valor.trim().length > 0, `${rotulo} com valor vazio`);
    const chave = normalizarLista(valor);
    assert.ok(chave.length > 0, `${rotulo} com valor normalizado vazio`);
    assert.ok(!vistos.has(chave), `${rotulo} duplicado: ${valor}`);
    vistos.add(chave);
  }
}

test('AB-024/AB-031/AB-036: ragmotor fixado em 0.4.0 exato e única dependência de execução', () => {
  const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.deepEqual(pkg.dependencies, { ragmotor: '0.4.0' });
  const lock = JSON.parse(fs.readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'));
  assert.equal(lock.packages[''].dependencies.ragmotor, '0.4.0');
  assert.equal(lock.packages['node_modules/ragmotor'].version, '0.4.0');
  const motorPkg = JSON.parse(fs.readFileSync(new URL('../node_modules/ragmotor/package.json', import.meta.url), 'utf8'));
  assert.equal(motorPkg.version, '0.4.0');
});

test('AB-024: base entrega aliases e keywords determinísticos, dentro dos limites, derivados de conteúdo e sinônimos', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const primeira = montarBaseChat(amb.db, { agora: amb.agora() });
    const segunda = montarBaseChat(amb.db, { agora: amb.agora() });
    assert.deepEqual(primeira, segunda);
    assert.ok(primeira.qa.length >= 43);
    assert.ok(primeira.documents.length >= 12);
    for (const item of primeira.qa) {
      checarLista(item.aliases, 20, `aliases de ${item.id}`);
      checarLista(item.keywords, 30, `keywords de ${item.id}`);
      assert.equal(typeof item.id, 'string');
      assert.ok(item.id.startsWith('faq-'));
      assert.ok(item.topic.length > 0);
      assert.ok(!item.keywords.some((k) => normalizarLista(k) === normalizarLista(item.answer)));
    }
    for (const doc of primeira.documents) {
      checarLista(doc.aliases, 20, `aliases de ${doc.id}`);
      checarLista(doc.keywords, 30, `keywords de ${doc.id}`);
      assert.ok(doc.title && doc.text);
    }
    const sobreAide = primeira.qa.find((q) => q.question === 'O que é o AideHandle?');
    assert.ok(sobreAide.aliases.some((a) => normalizarLista(a) === 'aidehandle'));
    assert.ok(sobreAide.keywords.some((k) => normalizarLista(k) === 'aidehandle'));
    const sobreAssistente = primeira.qa.find((q) => q.question === 'O que é um assistente de IA?');
    assert.ok(sobreAssistente.aliases.some((a) => normalizarLista(a) === 'o que e robo'));
    assert.ok(sobreAssistente.keywords.some((k) => normalizarLista(k) === 'assistente'));
    const guia = primeira.documents.find((d) => d.title === 'Como conectar seu assistente em cinco minutos');
    assert.ok(guia.aliases.length > 0);
    assert.ok(guia.keywords.includes('conectar'));
    assert.ok(guia.keywords.includes('assistente'));
    // Não expõe chave/modelo nem segredo nos metadados da base
    assert.doesNotMatch(JSON.stringify(primeira), /segredo_ab024|apiKey|api_key|MODEL_API_KEY/);
  } finally {
    await amb.fechar();
  }
});

test('AB-024: aidhande, andehandle, coneçao, conetar e sinônimo do painel respondem direto sem chamar o modelo', async () => {
  const modelo = await iniciarModeloFalso('SEM_RESPOSTA');
  const amb = await criarAmbienteTeste({ env: envModelo(modelo) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    for (const [pergunta, esperado] of [
      ['aidhande', /AideHandle é a plataforma/i],
      ['andehandle', /AideHandle é a plataforma/i],
      ['coneçao', /conexão/i],
      ['conetar', /conectar/i],
      ['o que é robo', /assistente/i],
      ['o que é grátis', /gratuito/i],
    ]) {
      const antes = modelo.estado.chamadas.length;
      const r = await c.postJson('/chat', { _csrf: token, mensagem: pergunta });
      assert.equal(r.status, 200, pergunta);
      assert.equal(r.json.sem_base, false, pergunta);
      assert.equal(r.json.fonte, 'direct', pergunta);
      assert.match(r.json.resposta, esperado, pergunta);
      assert.equal(modelo.estado.chamadas.length, antes, `${pergunta} não pode chamar o modelo`);
    }

    // Sinônimo cadastrado no painel atualiza a base e passa a responder direto
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const painel = await dono.get('/painel/faq');
    const csrf = painel.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
    const criar = await dono.postForm('/painel/faq/sinonimos', {
      _csrf: csrf,
      sinonimo: 'trem',
      termo: 'assistente',
    });
    assert.equal(criar.status, 303);
    const antes = modelo.estado.chamadas.length;
    const comSinonimo = await c.postJson('/chat', { _csrf: token, mensagem: 'o que é um trem de ia' });
    assert.equal(comSinonimo.status, 200);
    assert.equal(comSinonimo.json.sem_base, false);
    assert.equal(comSinonimo.json.fonte, 'direct');
    assert.match(comSinonimo.json.resposta, /assistente/i);
    assert.equal(modelo.estado.chamadas.length, antes, 'sinônimo do painel deve responder direto');
  } finally {
    await amb.fechar();
    await modelo.fechar();
  }
});

test('AB-024: edição de FAQ/artigo usa updateBase no mesmo motor; sinônimo reconfigura; falha mantém base anterior; sem relação guarda origem blog; ambígua/blog preservados', async () => {
  const modelo = await iniciarModeloFalso('SEM_RESPOSTA');
  const amb = await criarAmbienteTeste({ env: envModelo(modelo) });
  const avisos = [];
  const warnOriginal = console.warn;
  console.warn = (...args) => { avisos.push(args.map(String).join(' ')); };
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const entradaInicial = obterMotorChat({ db: amb.db, config: amb.config, agora: amb.agora() });
    assert.equal(typeof entradaInicial.motor.updateBase, 'function');

    // Edição de FAQ: updateBase no mesmo motor (sem recriar) e resposta direta nova
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const painel = await dono.get('/painel/faq');
    const csrf = painel.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
    const alvo = listarFaqAdmin(amb.db).flatMap((g) => g.perguntas).find((p) => p.pergunta === 'O que é o AideHandle?');
    const novaResposta = 'O AideHandle conecta o assistente que você já usa; resposta atualizada no painel.';
    const editarFaq = await dono.postForm(`/painel/faq/perguntas/${alvo.id}`, {
      _csrf: csrf,
      grupo_id: String(alvo.grupo_id),
      pergunta: alvo.pergunta,
      resposta: novaResposta,
      ordem: String(alvo.ordem),
      destino: alvo.destino,
      publicado: '1',
    });
    assert.equal(editarFaq.status, 303);
    const diretaFaq = await c.postJson('/chat', { _csrf: token, mensagem: 'O que é o AideHandle?' });
    assert.equal(diretaFaq.status, 200);
    assert.equal(diretaFaq.json.fonte, 'direct');
    assert.equal(diretaFaq.json.resposta, novaResposta);
    const entradaAposFaq = obterMotorChat({ db: amb.db, config: amb.config, agora: amb.agora() });
    assert.equal(entradaAposFaq.motor, entradaInicial.motor, 'edição de FAQ deve usar updateBase no mesmo motor');
    assert.equal(modelo.estado.chamadas.length, 0);

    // Edição de artigo: base de documentos atualizada e mesmo motor
    const artigo = amb.db.prepare("SELECT id, resumo, conteudo_md FROM artigos WHERE slug = 'como-conectar-seu-assistente-em-cinco-minutos'").get();
    const novoConteudo = `${artigo.conteudo_md}\n\n## Xilofone azul\n\nO xilofone azul é um detalhe novo do artigo para o teste.`;
    const atualizado = atualizarArtigo(amb.db, artigo.id, { conteudo: novoConteudo }, { agora: amb.agora() });
    assert.equal(atualizado.erros ? Object.keys(atualizado.erros).length : 0, 0);
    const entradaAposArtigo = obterMotorChat({ db: amb.db, config: amb.config, agora: amb.agora() });
    assert.equal(entradaAposArtigo.motor, entradaInicial.motor, 'edição de artigo deve usar updateBase no mesmo motor');
    assert.ok(entradaAposArtigo.base.documents.some((doc) => /O xilofone azul é um detalhe novo/.test(doc.text)));

    // Sinônimo do painel: configuração do motor muda e a base é remontada com aliases novos
    const criarSinonimo = await dono.postForm('/painel/faq/sinonimos', {
      _csrf: csrf,
      sinonimo: 'trem',
      termo: 'assistente',
    });
    assert.equal(criarSinonimo.status, 303);
    const entradaAposSinonimo = obterMotorChat({ db: amb.db, config: amb.config, agora: amb.agora() });
    assert.notEqual(entradaAposSinonimo.motor, entradaInicial.motor);
    assert.ok(entradaAposSinonimo.base.qa.find((q) => q.question === 'O que é um assistente de IA?').aliases.some((a) => /trem/i.test(a)));

    // Falha ao preparar a nova base mantém a base anterior ativa
    const updateOriginal = entradaAposSinonimo.motor.updateBase;
    entradaAposSinonimo.motor.updateBase = () => { throw new Error('falha simulada ao preparar base'); };
    const alvo2 = listarFaqAdmin(amb.db).flatMap((g) => g.perguntas).find((p) => p.pergunta === 'O que é o AideHandle?');
    const editarFaq2 = await dono.postForm(`/painel/faq/perguntas/${alvo2.id}`, {
      _csrf: csrf,
      grupo_id: String(alvo2.grupo_id),
      pergunta: alvo2.pergunta,
      resposta: 'Resposta que não deve entrar enquanto a base falha.',
      ordem: String(alvo2.ordem),
      destino: alvo2.destino,
      publicado: '1',
    });
    assert.equal(editarFaq2.status, 303);
    const respostaComFalha = await c.postJson('/chat', { _csrf: token, mensagem: 'O que é o AideHandle?' });
    assert.equal(respostaComFalha.status, 200);
    assert.equal(respostaComFalha.json.resposta, novaResposta);
    assert.ok(avisos.some((msg) => /mantendo a base anterior/.test(msg)));
    entradaAposSinonimo.motor.updateBase = updateOriginal;

    // Pergunta sem relação continua sem resposta, oferece temas e guarda origem blog
    const semRelacao = await c.postJson('/chat', { _csrf: token, mensagem: 'qual a receita de lasanha da vovó?' });
    assert.equal(semRelacao.status, 200);
    assert.equal(semRelacao.json.sem_base, true);
    assert.match(semRelacao.json.resposta, /^Desculpe, infelizmente ainda não tenho essa informação./);
    assert.match(semRelacao.json.resposta, /Posso ajudar com temas como:/);
    assert.match(semRelacao.json.resposta, /página de Contato/);
    const guardada = amb.db.prepare('SELECT pergunta, origem FROM chat_perguntas_sem_resposta ORDER BY id DESC LIMIT 1').get();
    assert.equal(guardada.pergunta, 'qual a receita de lasanha da vovó?');
    assert.equal(guardada.origem, 'blog');

    // Ambígua continua priorizando AideHandle; pergunta claramente do blog responde como blog
    const ambigua = await c.postJson('/chat', { _csrf: token, mensagem: 'para que serve isso aqui?' });
    assert.equal(ambigua.json.fonte, 'direct');
    assert.match(ambigua.json.resposta, /^O AideHandle/);
    assert.match(ambigua.json.resposta, /comunidade AideHandle/);
    const blog = await c.postJson('/chat', { _csrf: token, mensagem: 'como posso publicar um artigo?' });
    assert.equal(blog.json.fonte, 'direct');
    assert.match(blog.json.resposta, /^O artigo é escrito por um assistente/);
  } finally {
    console.warn = warnOriginal;
    await amb.fechar();
    await modelo.fechar();
  }
});
