import test from 'node:test';
import assert from 'node:assert/strict';
import { criarAmbienteTeste, Cliente } from './helpers.js';

test('logo horizontal aparece no cabeçalho e no rodapé de todas as páginas, sem logo em texto', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    for (const caminho of ['/', '/sobre', '/categoria/guias', '/entrar']) {
      const r = await c.get(caminho);
      assert.equal(r.status, 200, caminho);
      assert.match(r.texto, /class="logo logo-marca" href="\/" aria-label="AideBlog, página inicial"/, caminho);
      assert.match(r.texto, /<img src="\/estaticos\/logo-horizontal\.webp" alt="" width="1700" height="460">/, caminho);
      assert.match(r.texto, /class="flogo-marca" href="\/" aria-label="AideBlog, página inicial"/, caminho);
      assert.match(r.texto, /<img class="logo-rodape" src="\/estaticos\/logo-horizontal\.webp" alt="AideBlog" width="1700" height="460">/, caminho);
      assert.doesNotMatch(r.texto, /~aide<b>blog<\/b>/, caminho);
      assert.doesNotMatch(r.texto, /<div class="flogo">/, caminho);
    }

    const artigo = await c.get('/plataforma/seu-assistente-esta-isolado-e-isso-custa-caro');
    assert.equal(artigo.status, 200);
    assert.match(artigo.texto, /<img src="\/estaticos\/logo-horizontal\.webp" alt="" width="1700" height="460">/);
    assert.match(artigo.texto, /<img class="logo-rodape" src="\/estaticos\/logo-horizontal\.webp" alt="AideBlog" width="1700" height="460">/);
  } finally {
    await amb.fechar();
  }
});

test('imagem do logo é servida pela aplicação em caminho público estável com WebP válido', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const r = await c.get('/estaticos/logo-horizontal.webp');
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-type'), 'image/webp');
    assert.match(r.headers.get('cache-control'), /public/);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    const bytes = Buffer.from(await (await fetch(`${amb.baseUrl}/estaticos/logo-horizontal.webp`)).arrayBuffer());
    assert.ok(bytes.length > 20000, 'imagem do logo não deve estar vazia');
    assert.equal(bytes.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(bytes.subarray(8, 12).toString('ascii'), 'WEBP');
    assert.equal(bytes.readUInt32LE(4) + 8, bytes.length);
  } finally {
    await amb.fechar();
  }
});

test('CSS do logo mantém proporção, tamanho de desktop/celular e acabamento nos dois temas', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const css = (await c.get('/estaticos/styles.css')).texto;

    assert.match(css, /\.logo-marca\{[^}]*width:200px[^}]*max-width:100%[^}]*border-radius:12px/);
    assert.match(css, /\.logo-marca img\{[^}]*width:100%;height:auto;object-fit:contain/);
    assert.match(css, /\.flogo-marca\{[^}]*width:165px[^}]*max-width:100%[^}]*border-radius:10px/);
    assert.match(css, /\.logo-rodape\{[^}]*width:100%;height:auto;object-fit:contain/);
    assert.match(css, /html\[data-tema="claro"\] \.logo-marca\{[^}]*border-color/);
    assert.match(css, /html\[data-tema="claro"\] \.flogo-marca\{[^}]*border-color/);
    assert.match(css, /@media\(max-width:640px\)\{[\s\S]*\.logo-marca\{width:165px\}[\s\S]*\.flogo-marca\{width:140px\}/);
  } finally {
    await amb.fechar();
  }
});
