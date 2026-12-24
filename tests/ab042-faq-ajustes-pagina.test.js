import test from 'node:test';
import assert from 'node:assert/strict';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { listarFaqPublico } from '../src/services/faq.js';
import { selecionarMaisProcuradasFaq, PERGUNTA_FIXADA_FAQ } from '../src/services/faqBusca.js';
import { PERGUNTAS_MAIS_PROCURADAS_FAQ_AB039 } from '../src/data/faqCategoriasAb039.js';

function extrairMain(html) {
  const inicio = html.indexOf('<main');
  const fim = html.indexOf('</main>');
  assert.ok(inicio >= 0 && fim > inicio, 'main ausente');
  return html.slice(inicio, fim);
}

test('AB-042: FAQ tem um único título menor sem descrição, cards pequenos sem temas e ACESSO RÁPIDO sozinho', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const home = await c.get('/faq');
    assert.equal(home.status, 200);
    const main = extrairMain(home.texto);

    // Título único no cabeçalho, sem eyebrow nem descrição.
    const cabecalho = main.match(/<header class="faq-cabecalho">([\s\S]*?)<\/header>/);
    assert.ok(cabecalho);
    assert.equal(cabecalho[1].trim(), '<h1>Perguntas frequentes</h1>');
    assert.equal((main.match(/Perguntas frequentes/g) || []).length, 1);
    assert.doesNotMatch(main, /Explore por assunto|Escolha uma categoria para ver as perguntas|Respostas diretas para as dúvidas mais comuns/);

    // Categorias: sem título/descrição de seção, sem temas e sem link no card.
    assert.doesNotMatch(main, /<h2>Categorias<\/h2>/);
    assert.doesNotMatch(main, /faq-cat-subs|faq-cat-link|Ver perguntas de/);
    const cards = [...main.matchAll(/<article class="faq-cat-card"[\s\S]*?<\/article>/g)].map((m) => m[0]);
    assert.equal(cards.length, 6);
    for (const card of cards) {
      assert.match(card, /class="faq-cat-icone"/);
      assert.match(card, /<h3><a href="\/faq\?categoria=/);
      assert.match(card, /class="faq-cat-total">\d+ perguntas?</);
      assert.match(card, /class="faq-cat-descricao">[^<]+</);
      assert.doesNotMatch(card, /<ul|<li|faq-cat-subs|faq-cat-link/);
    }

    // Acesso rápido: apenas o título, sem os textos antigos.
    const acesso = main.match(/<div class="faq-secao-acesso" id="faq-mais-procuradas">([\s\S]*?)<\/div>/);
    assert.ok(acesso);
    assert.equal(acesso[1].trim(), '<h2>ACESSO RÁPIDO</h2>');
    assert.doesNotMatch(main, /Mais procuradas|Explore por assunto|As dúvidas que mais aparecem|Acesso rápido/);

    // "O que é o AideHandle?" fica fixa em primeiro lugar.
    const listaMais = main.slice(main.indexOf('<div class="faq-lista-mais">'));
    const primeira = listaMais.match(/class="faq-pergunta-texto">([^<]+)</);
    assert.ok(primeira);
    assert.equal(primeira[1], PERGUNTA_FIXADA_FAQ);
    for (const titulo of PERGUNTAS_MAIS_PROCURADAS_FAQ_AB039) {
      assert.ok(listaMais.includes(titulo), `pergunta ausente no acesso rápido: ${titulo}`);
    }

    // Busca, menu lateral e visualização por categoria continuam funcionando.
    assert.match(main, /class="faq-busca"[^>]*action="\/faq"/);
    assert.match(main, /class="faq-sidebar"/);
    assert.equal((main.match(/class="faq-side-categoria"/g) || []).length, 6);
    const busca = await c.get('/faq?q=seguransa');
    assert.equal(busca.status, 200);
    assert.match(busca.texto, /Resultados para “seguransa”/);
    assert.match(busca.texto, /O que é segurança por criptografia\?/);
    const categoria = await c.get('/faq?categoria=seguranca');
    assert.equal(categoria.status, 200);
    const mainCategoria = extrairMain(categoria.texto);
    assert.equal((mainCategoria.match(/<header class="faq-cabecalho">([\s\S]*?)<\/header>/) || [])[1]?.trim(), '<h1>Perguntas frequentes</h1>');
    assert.match(mainCategoria, /Criptografia/);
  } finally {
    await amb.fechar();
  }
});

test('AB-042: seleção do acesso rápido sempre coloca "O que é o AideHandle?" primeiro', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const perguntas = listarFaqPublico(amb.db, { destino: 'blog', site: 'blog' }).flatMap((g) => g.perguntas);
    const selecionadas = selecionarMaisProcuradasFaq(perguntas, [
      'O AideHandle é gratuito? Quanto custa?',
      'Quem lê minhas conversas?',
    ]);
    assert.equal(selecionadas[0].pergunta, PERGUNTA_FIXADA_FAQ);
    assert.equal(selecionadas.length, 3);
    const invertidas = selecionarMaisProcuradasFaq(perguntas, [...PERGUNTAS_MAIS_PROCURADAS_FAQ_AB039].reverse());
    assert.equal(invertidas[0].pergunta, PERGUNTA_FIXADA_FAQ);
    assert.equal(new Set(invertidas.map((p) => p.id)).size, invertidas.length);
  } finally {
    await amb.fechar();
  }
});
