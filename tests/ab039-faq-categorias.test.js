import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import {
  listarFaqPublico, listarFaqAdmin, montarFaqPublicoJson,
} from '../src/services/faq.js';
import {
  buscarPerguntasFaq, filtrarPerguntasFaq, montarCategoriasFaq,
} from '../src/services/faqBusca.js';
import { listarCategorias } from '../src/services/categorias.js';
import { montarBaseChat } from '../src/services/chat.js';
import {
  MIGRACAO_CATEGORIAS_FAQ_AB039, garantirCategoriasFaqAb039,
} from '../src/db/migracoes.js';
import {
  CATEGORIAS_FAQ_AB039, MAPA_CATEGORIAS_FAQ_AB039, PERGUNTAS_MAIS_PROCURADAS_FAQ_AB039,
} from '../src/data/faqCategoriasAb039.js';
import { MAPA_CATEGORIAS_FAQ_AB040 } from '../src/data/faqCategoriasAb040.js';

const AGORA = new Date('2026-12-23T15:00:00.000Z');

function todasPublicas(db, site = 'blog') {
  return listarFaqPublico(db, { destino: 'blog', site }).flatMap((grupo) => grupo.perguntas);
}

test('AB-039: todas as perguntas ganham categoria e subcategoria nas seis categorias do blog', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const perguntas = todasPublicas(amb.db);
    assert.equal(perguntas.length, 108);
    assert.equal(Object.keys(MAPA_CATEGORIAS_FAQ_AB039).length, 89);
    assert.equal(Object.keys(MAPA_CATEGORIAS_FAQ_AB040).length, 19);
    const mapas = { ...MAPA_CATEGORIAS_FAQ_AB039, ...MAPA_CATEGORIAS_FAQ_AB040 };
    for (const pergunta of perguntas) {
      const destino = mapas[pergunta.pergunta];
      assert.ok(destino, `pergunta sem mapa: ${pergunta.pergunta}`);
      assert.equal(pergunta.categoria, destino.categoria, pergunta.pergunta);
      assert.equal(pergunta.subcategoria, destino.subcategoria, pergunta.pergunta);
      assert.ok(pergunta.categoria_id);
      assert.ok(pergunta.categoria_slug);
    }
    const categorias = montarCategoriasFaq(listarCategorias(amb.db), perguntas);
    assert.deepEqual(
      categorias.map((c) => c.nome),
      ['Plataforma', 'Assistentes', 'Lojas', 'Segurança', 'Guias', 'Comunidade'],
    );
    assert.deepEqual(
      CATEGORIAS_FAQ_AB039.map((c) => c.nome),
      categorias.map((c) => c.nome),
    );
    const totais = Object.fromEntries(categorias.map((c) => [c.nome, c.total]));
    assert.deepEqual(totais, {
      Plataforma: 21,
      Assistentes: 26,
      Lojas: 7,
      Segurança: 31,
      Guias: 12,
      Comunidade: 11,
    });
    for (const categoria of categorias) {
      assert.ok(categoria.subcategorias.length > 0, `${categoria.nome} precisa ter subcategorias`);
      for (const sub of categoria.subcategorias) {
        assert.ok(sub.perguntas.length > 0 && sub.nome);
      }
    }
    assert.equal(amb.db.infoCategoriasFaqAb039.aplicada, true);
    assert.equal(amb.db.infoCategoriasFaqAb039.atualizadas, 108);
    assert.equal(amb.db.prepare('SELECT valor FROM configuracoes WHERE chave = ?').get(MIGRACAO_CATEGORIAS_FAQ_AB039).valor, '1');

    // Base do chat continua com as 108 perguntas e a categoria não quebra a resposta direta
    const base = montarBaseChat(amb.db, { agora: amb.agora() });
    assert.equal(base.qa.length, 108);
    assert.ok(base.qa.some((item) => item.question === 'O que é IA?'));
  } finally {
    await amb.fechar();
  }
});

test('AB-039: FAQ público começa pela busca centralizada, mostra categorias e mais procuradas e mantém o rodapé de contato', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const home = await c.get('/faq');
    assert.equal(home.status, 200);
    assert.match(home.texto, /class="faq-busca"[^>]*action="\/faq"/);
    const posForm = home.texto.indexOf('class="faq-busca"');
    const posLayout = home.texto.indexOf('class="faq-layout"');
    const posCards = home.texto.indexOf('class="faq-cards-categorias"');
    const posMais = home.texto.indexOf('id="faq-mais-procuradas"');
    assert.ok(posForm > 0 && posForm < posLayout && posLayout < posCards && posCards < posMais);
    assert.match(home.texto, /id="faq-busca"[^>]*name="q"/);
    assert.match(home.texto, /placeholder="Buscar perguntas e respostas\.\.\."/);
    assert.match(home.texto, /data-faq-sidebar-toggle/);
    assert.match(home.texto, /id="faq-menu-lateral"/);
    assert.equal((home.texto.match(/class="faq-side-categoria"/g) || []).length, 6);
    assert.equal((home.texto.match(/class="faq-cat-card"/g) || []).length, 6);
    for (const categoria of ['Plataforma', 'Assistentes', 'Lojas', 'Segurança', 'Guias', 'Comunidade']) {
      assert.match(home.texto, new RegExp(`data-faq-cat-card="[^"]+"[^>]*>[\\s\\S]*?${categoria}`));
    }
    for (const titulo of PERGUNTAS_MAIS_PROCURADAS_FAQ_AB039.slice(0, 3)) {
      assert.ok(home.texto.includes(titulo), `mais procurada ausente: ${titulo}`);
    }
    assert.match(home.texto, /Não encontrou\?.*Fale com a equipe.*ou.*com o assistente/s);
    assert.match(home.texto, /data-abrir-chat/);
    const faqLd = [...home.texto.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
      .map((m) => JSON.parse(m[1]))
      .find((b) => b['@type'] === 'FAQPage');
    assert.equal(faqLd.mainEntity.length, 108);

    // Página de categoria/subcategoria mostra só as perguntas da seleção
    const seguranca = await c.get('/faq?categoria=seguranca');
    assert.equal(seguranca.status, 200);
    assert.match(seguranca.texto, /class="faq-migalha"/);
    assert.match(seguranca.texto, /← Início do FAQ/);
    assert.match(seguranca.texto, /Criptografia/);
    assert.match(seguranca.texto, /Chaves e permissões/);
    assert.doesNotMatch(seguranca.texto, /class="faq-pergunta"[^>]*data-faq-categoria="lojas"/);
    const cripto = await c.get('/faq?categoria=seguranca&subcategoria=Criptografia');
    assert.equal(cripto.status, 200);
    assert.match(cripto.texto, /O que é criptografia\?/);
    const corpoCripto = cripto.texto.slice(cripto.texto.indexOf('<main'));
    assert.doesNotMatch(corpoCripto, /Quais são os limites de uso do chat e da plataforma\?/);
    const inexistente = await c.get('/faq?categoria=nao-existe');
    assert.equal(inexistente.status, 200);
    assert.match(inexistente.texto, /Categoria não encontrada no FAQ/);
  } finally {
    await amb.fechar();
  }
});

test('AB-039: busca do FAQ cobre perguntas e respostas, tolera palavra errada e reutiliza as palavras semelhantes', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const perguntas = todasPublicas(amb.db);
    const porTitulo = (lista) => lista.map((p) => p.pergunta);
    assert.ok(porTitulo(buscarPerguntasFaq(perguntas, 'seguransa', { db: amb.db })).includes('O que é segurança por criptografia?'));
    assert.ok(porTitulo(buscarPerguntasFaq(perguntas, 'gratis', { db: amb.db })).includes('O AideHandle é gratuito? Quanto custa?'));
    assert.ok(porTitulo(buscarPerguntasFaq(perguntas, 'robo', { db: amb.db })).includes('O que é um assistente de IA?'));
    // Palavra que só aparece na resposta também encontra a pergunta
    assert.ok(porTitulo(buscarPerguntasFaq(perguntas, 'envelope lacrado', { db: amb.db }))
      .some((titulo) => /criptografia|canal seguro/i.test(titulo)));
    // Categoria e subcategoria filtram sem perder o vínculo
    const cripto = filtrarPerguntasFaq(perguntas, { categoriaSlug: 'seguranca', subcategoria: 'Criptografia' });
    assert.ok(cripto.length >= 5);
    assert.ok(cripto.every((p) => p.categoria_slug === 'seguranca' && p.subcategoria === 'Criptografia'));

    const c = new Cliente(amb.baseUrl);
    const busca = await c.get('/faq?q=seguransa');
    assert.equal(busca.status, 200);
    assert.match(busca.texto, /Resultados para “seguransa”/);
    assert.match(busca.texto, /O que é segurança por criptografia\?/);
    assert.match(busca.texto, /value="seguransa"/);
    const sinonimo = await c.get('/faq?q=gratis');
    assert.match(sinonimo.texto, /O AideHandle é gratuito\? Quanto custa\?/);
    const vazia = await c.get('/faq?q=palavraquenaoexisteemlugaralgum');
    assert.match(vazia.texto, /Nenhuma pergunta encontrada/);
    assert.match(vazia.texto, /Voltar ao início do FAQ/);
  } finally {
    await amb.fechar();
  }
});

test('AB-039: /faq.json mantém os campos existentes e ganha categoria e subcategoria', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const resposta = await c.get('/faq.json');
    assert.equal(resposta.status, 200);
    assert.equal(resposta.json.site, 'aidehandle');
    assert.ok(Array.isArray(resposta.json.categorias));
    assert.equal(resposta.json.categorias.length, 6);
    assert.deepEqual(resposta.json.categorias.map((cat) => cat.nome), ['Plataforma', 'Assistentes', 'Lojas', 'Segurança', 'Guias', 'Comunidade']);
    for (const cat of resposta.json.categorias) {
      assert.ok(cat.slug && Array.isArray(cat.subcategorias) && cat.subcategorias.length > 0);
    }
    assert.equal(resposta.json.grupos.length, 7);
    const perguntas = resposta.json.grupos.flatMap((g) => g.perguntas);
    assert.equal(perguntas.length, 108);
    for (const grupo of resposta.json.grupos) {
      assert.deepEqual(Object.keys(grupo).sort(), ['id', 'nome', 'ordem', 'perguntas']);
      for (const pergunta of grupo.perguntas) {
        for (const campo of ['id', 'pergunta', 'resposta', 'ordem', 'destino', 'categoria', 'categoria_slug', 'subcategoria']) {
          assert.ok(Object.prototype.hasOwnProperty.call(pergunta, campo), `campo ${campo} ausente`);
        }
        assert.ok(pergunta.categoria && pergunta.subcategoria && pergunta.categoria_slug);
      }
    }
    const json = montarFaqPublicoJson(amb.db, { site: 'blog' });
    const contato = json.grupos.flatMap((g) => g.perguntas).find((p) => p.pergunta === 'Como falo com a equipe?');
    assert.equal(contato.categoria, 'Guias');
    assert.equal(contato.subcategoria, 'Contato e novidades');
    assert.match(contato.resposta, /página de Contato do AideBlog/);
  } finally {
    await amb.fechar();
  }
});

test('AB-039: painel edita categoria e subcategoria por pergunta, com validação campo a campo e preservação do resto', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const painel = await dono.get('/painel/faq');
    assert.equal(painel.status, 200);
    const csrf = painel.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
    const categorias = listarCategorias(amb.db);
    const idLojas = categorias.find((cat) => cat.slug === 'lojas').id;
    const todas = listarFaqAdmin(amb.db).flatMap((g) => g.perguntas);
    const alvo = todas.find((p) => p.pergunta === 'O AideHandle é gratuito? Quanto custa?');
    const detalhe = await dono.get(`/painel/faq/perguntas/${alvo.id}`);
    assert.equal(detalhe.status, 200);
    assert.match(detalhe.texto, /name="categoria_id"/);
    assert.match(detalhe.texto, /name="subcategoria"/);
    assert.match(detalhe.texto, /Categoria<\/label>/);
    assert.match(detalhe.texto, /Subcategoria<\/label>/);
    const base = {
      _csrf: csrf,
      grupo_id: String(alvo.grupo_id),
      pergunta: alvo.pergunta,
      resposta: alvo.resposta,
      ordem: String(alvo.ordem),
      destino: alvo.destino,
      publicado: '1',
      categoria_id: String(alvo.categoria_id),
      subcategoria: alvo.subcategoria,
    };

    const invalida = await dono.postForm(`/painel/faq/perguntas/${alvo.id}`, {
      ...base, categoria_id: '999999', subcategoria: 'x'.repeat(81),
    });
    assert.equal(invalida.status, 422);
    assert.match(invalida.texto, /A categoria escolhida não existe\./);
    assert.match(invalida.texto, /A subcategoria precisa ter no máximo 80 caracteres\./);

    const atualizada = await dono.postForm(`/painel/faq/perguntas/${alvo.id}`, {
      ...base, categoria_id: String(idLojas), subcategoria: 'Preço e planos',
    });
    assert.equal(atualizada.status, 303);
    const depois = listarFaqAdmin(amb.db).flatMap((g) => g.perguntas).find((p) => p.id === alvo.id);
    assert.equal(Number(depois.categoria_id), Number(idLojas));
    assert.equal(depois.categoria, 'Lojas');
    assert.equal(depois.subcategoria, 'Preço e planos');

    const publico = new Cliente(amb.baseUrl);
    const json = await publico.get('/faq.json?site=blog');
    const perguntaJson = json.json.grupos.flatMap((g) => g.perguntas).find((p) => p.id === alvo.id);
    assert.equal(perguntaJson.categoria, 'Lojas');
    assert.equal(perguntaJson.subcategoria, 'Preço e planos');
    const paginaLojas = await publico.get('/faq?categoria=lojas&subcategoria=Pre%C3%A7o%20e%20planos');
    assert.match(paginaLojas.texto, /O AideHandle é gratuito\? Quanto custa\?/);

    // Atualização sem os campos novos preserva a categoria/subcategoria já salvas
    const antiga = await dono.postForm(`/painel/faq/perguntas/${alvo.id}`, {
      _csrf: csrf,
      grupo_id: String(alvo.grupo_id),
      pergunta: alvo.pergunta,
      resposta: alvo.resposta,
      ordem: String(alvo.ordem),
      destino: alvo.destino,
      publicado: '1',
    });
    assert.equal(antiga.status, 303);
    const preservada = listarFaqAdmin(amb.db).flatMap((g) => g.perguntas).find((p) => p.id === alvo.id);
    assert.equal(preservada.categoria, 'Lojas');
    assert.equal(preservada.subcategoria, 'Preço e planos');
  } finally {
    await amb.fechar();
  }
});

test('AB-039: migração de categorias preenche só o vazio, preserva edição do dono e é idempotente', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const db = amb.db;
    const alvo = db.prepare("SELECT id, pergunta FROM faq_perguntas WHERE pergunta = 'O que é IA?'").get();
    db.prepare('UPDATE faq_perguntas SET categoria_id = NULL, subcategoria = ?').run('');
    db.prepare('DELETE FROM configuracoes WHERE chave = ?').run(MIGRACAO_CATEGORIAS_FAQ_AB039);
    // Edição feita pelo dono não pode ser sobrescrita
    const seguranca = listarCategorias(db).find((c) => c.slug === 'seguranca');
    db.prepare('UPDATE faq_perguntas SET categoria_id = ?, subcategoria = ? WHERE pergunta = ?').run(
      seguranca.id, 'Minha subcategoria', 'O que é um assistente de IA?',
    );
    // Pergunta personalizada antiga sem categoria recebe o padrão, sem se perder
    const grupo = db.prepare('SELECT id FROM faq_grupos ORDER BY id LIMIT 1').get();
    db.prepare(
      `INSERT INTO faq_perguntas (grupo_id, pergunta, resposta, ordem, destino, categoria_id, subcategoria, publicado, criado_em, atualizado_em)
       VALUES (?, ?, ?, 99, 'ambos', NULL, '', 1, ?, ?)`,
    ).run(grupo.id, 'Pergunta personalizada antiga?', 'Resposta personalizada do dono.', AGORA.toISOString(), AGORA.toISOString());

    const resultado = garantirCategoriasFaqAb039(db, { agora: AGORA });
    assert.equal(resultado.aplicada, true);
    const atual = db.prepare('SELECT categoria_id, subcategoria FROM faq_perguntas WHERE pergunta = ?').get(alvo.pergunta);
    assert.ok(atual.categoria_id);
    assert.equal(atual.subcategoria, 'Conceitos');
    const editada = db.prepare('SELECT categoria_id, subcategoria FROM faq_perguntas WHERE pergunta = ?').get('O que é um assistente de IA?');
    assert.equal(Number(editada.categoria_id), Number(seguranca.id));
    assert.equal(editada.subcategoria, 'Minha subcategoria');
    const personalizada = db.prepare("SELECT c.nome, p.subcategoria FROM faq_perguntas p LEFT JOIN categorias c ON c.id = p.categoria_id WHERE p.pergunta = 'Pergunta personalizada antiga?'").get();
    assert.equal(personalizada.nome, 'Plataforma');
    assert.equal(personalizada.subcategoria, 'Outras dúvidas');
    assert.equal(resultado.preservadas >= 1, true);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM faq_perguntas WHERE categoria_id IS NULL OR TRIM(subcategoria) = \'\'').get().n, 0);

    const segunda = garantirCategoriasFaqAb039(db, { agora: AGORA });
    assert.equal(segunda.aplicada, false);
    assert.equal(segunda.atualizadas, 0);
  } finally {
    await amb.fechar();
  }
});

test('AB-039: indicador de digitando fica na metade da altura mantendo a largura e o contraste', () => {
  const css = fs.readFileSync(new URL('../src/public/styles.css', import.meta.url), 'utf8');
  const inicio = css.indexOf('.chat-digitando{');
  assert.ok(inicio >= 0);
  const bloco = css.slice(inicio, css.indexOf('}', inicio));
  const altura = Number((bloco.match(/height:(\d+(?:\.\d+)?)px/) || [])[1]);
  assert.ok(altura > 0 && altura <= 28, `altura do digitando precisa ficar perto da metade: ${altura}px`);
  assert.match(bloco, /padding:0 16px/, 'largura horizontal preservada');
  assert.match(bloco, /display:inline-flex/);
  assert.match(bloco, /align-items:center/);
  assert.match(bloco, /font-size:30px/);
  assert.match(bloco, /flex:0 0 auto/);
});
