import test from 'node:test';
import assert from 'node:assert/strict';
import { criarAmbienteTeste, Cliente } from './helpers.js';

test('home chama a lista de "Publicações Recentes" com moldura e mantém o restante', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const r = await c.get('/');
    assert.equal(r.status, 200);
    assert.match(r.texto, /<h2 class="sec titulo-secao">Publicações Recentes<\/h2>/);
    assert.doesNotMatch(r.texto, /Últimas notícias/);
    assert.match(r.texto, /class="sec titulo-secao"/);
  } finally {
    await amb.fechar();
  }
});

test('home é dividida em três faixas: destaques com imagem, conteúdo próprio e rodapé', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const r = await c.get('/');
    const html = r.texto;

    assert.match(html, /<body class="pagina-home">/);
    const iFaixaDestaques = html.indexOf('<div class="faixa faixa-destaques">');
    const iHeader = html.indexOf('<header class="site">');
    const iFirst = html.indexOf('<section class="first"');
    const iFaixaConteudo = html.indexOf('<div class="faixa faixa-conteudo">');
    const iCols = html.indexOf('<div class="cols');
    const iFooter = html.indexOf('<footer>');
    assert.ok(iFaixaDestaques >= 0);
    assert.ok(iHeader > iFaixaDestaques);
    assert.ok(iFirst > iHeader);
    assert.ok(iFaixaConteudo > iFirst);
    assert.ok(iCols > iFaixaConteudo);
    assert.ok(iFooter > iCols);
    assert.equal((html.match(/class="faixa faixa-/g) || []).length, 2);
    assert.equal((html.match(/<footer>/g) || []).length, 1);

    // A faixa 1 contém cabeçalho/menu e destaques; a faixa 2 contém artigos e menu lateral
    const trechoFaixa1 = html.slice(iFaixaDestaques, iFaixaConteudo);
    assert.match(trechoFaixa1, /<header class="site">/);
    assert.match(trechoFaixa1, /<nav aria-label="Menu principal">/);
    assert.match(trechoFaixa1, /<section class="first"/);
    const trechoFaixa2 = html.slice(iFaixaConteudo, iFooter);
    assert.match(trechoFaixa2, /Publicações Recentes/);
    assert.match(trechoFaixa2, /<div class="cols"/);
    assert.match(trechoFaixa2, /<aside class="side"/);

    // Outras páginas não recebem as faixas da home
    const sobre = await c.get('/sobre');
    assert.doesNotMatch(sobre.texto, /pagina-home/);
    assert.doesNotMatch(sobre.texto, /faixa-destaques/);
  } finally {
    await amb.fechar();
  }
});

test('CSS define os três fundos, a moldura do título e alturas fixas dos cards de destaque', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const css = await c.get('/estaticos/styles.css');
    assert.equal(css.status, 200);
    const texto = css.texto;

    assert.match(texto, /--bg-conteudo:#11161f/);
    assert.match(texto, /html\[data-tema="claro"\]\{[^}]*--bg-conteudo:#f8f5ef/);
    assert.match(texto, /--foot:#080a0f/);
    assert.match(texto, /--foot:#ece7db/);

    assert.match(texto, /\.faixa-destaques\{[^}]*url\('\/estaticos\/fundo-destaques-escuro\.svg'\)/);
    assert.match(texto, /html\[data-tema="claro"\] \.faixa-destaques\{[^}]*url\('\/estaticos\/fundo-destaques-claro\.svg'\)/);
    assert.match(texto, /\.faixa-conteudo\{[^}]*background:var\(--bg-conteudo\)/);
    assert.match(texto, /\.faixa-conteudo \.cols\{margin:0\}/);

    assert.match(texto, /\.titulo-secao\{[^}]*border:1px solid var\(--line2\)/);
    assert.match(texto, /\.titulo-secao:before\{/);
    assert.match(texto, /\.titulo-secao:after\{/);

    assert.match(texto, /\.first\{--altura-destaques:588px/);
    assert.match(texto, /\.card\.big\{height:var\(--altura-destaques\)/);
    assert.match(texto, /-webkit-line-clamp:2/);
    assert.match(texto, /\.card\.mid \.body\{[^}]*overflow:hidden/);
    assert.match(texto, /\.card\.full\{[^}]*overflow:hidden/);
    assert.match(texto, /@media\(max-width:980px\)\{[\s\S]*\.card\.big\{height:552px\}/);
    assert.match(texto, /@media\(max-width:640px\)\{[\s\S]*\.card\.big\{height:532px\}/);

    for (const arquivo of ['fundo-destaques-escuro.svg', 'fundo-destaques-claro.svg']) {
      const asset = await c.get(`/estaticos/${arquivo}`);
      assert.equal(asset.status, 200, arquivo);
      assert.match(asset.headers.get('content-type'), /image\/svg\+xml/);
      assert.match(asset.texto, /<svg/);
      assert.match(asset.texto, /linearGradient/);
    }
  } finally {
    await amb.fechar();
  }
});
