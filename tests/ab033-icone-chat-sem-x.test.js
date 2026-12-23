import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { versaoAssetEstatico } from '../src/lib/estaticos.js';

function hashCurto(conteudo) {
  return crypto.createHash('sha256').update(conteudo).digest('hex').slice(0, 12);
}

function extrairBotaoChat(html) {
  const inicio = html.indexOf('<button id="chatbtn"');
  assert.ok(inicio >= 0);
  const fim = html.indexOf('</button>', inicio);
  return html.slice(inicio, fim + '</button>'.length);
}

test('AB-033: botão do chat não desenha selo X nem caminho de X sobre o robô em nenhum estado', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    for (const caminho of ['/', '/faq', '/sobre', '/contato']) {
      const r = await c.get(caminho);
      assert.equal(r.status, 200, caminho);
      const botao = extrairBotaoChat(r.texto);
      assert.match(botao, /class="chat-robo-cara"/);
      assert.match(botao, /<rect x="4\.5" y="9" width="23" height="17" rx="6\.5"/);
      assert.match(botao, /<circle cx="11\.4" cy="16\.6" r="2\.1"/);
      assert.match(botao, /<circle cx="20\.6" cy="16\.6" r="2\.1"/);
      assert.doesNotMatch(botao, /chat-robo-fechar|cx="24\.5"|cy="7\.5"|<circle cx="24\.5"|M22\.2 5\.2|M26\.8 5\.2|>×<|✕|✖/);
      assert.equal((botao.match(/<svg\b/g) || []).length, 1);
      assert.equal((botao.match(/<path\b/g) || []).length, 4);
      assert.match(botao, /aria-label="Falar com a assistente de IA"/);
      assert.match(botao, /aria-expanded="false"/);
      assert.match(botao, /data-chat-estado="fechado"/);
    }
    const css = fs.readFileSync(new URL('../src/public/styles.css', import.meta.url), 'utf8');
    assert.doesNotMatch(css, /chat-robo-fechar/);
    assert.match(css, /#chatbtn\[aria-expanded="true"\]\{[^}]*linear-gradient\(/);
    assert.doesNotMatch(css, /#chatbtn\[aria-expanded="true"\][^{]*\{[^}]*(?:×|fechar)/i);
    const app = fs.readFileSync(new URL('../src/public/app.js', import.meta.url), 'utf8');
    assert.match(app, /Falar com a assistente de IA/);
    assert.match(app, /Fechar chat com a assistente de IA/);
    assert.match(app, /aria-expanded/);
    assert.match(app, /data-chat-estado/);
  } finally {
    await amb.fechar();
  }
});

test('AB-033: HTML referencia CSS e JS com versão por hash de conteúdo e as URLs versionadas respondem igual ao arquivo', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const home = await c.get('/');
    assert.equal(home.status, 200);
    const links = [
      ['styles.css', /<link rel="stylesheet" href="\/estaticos\/styles\.css\?v=([a-f0-9]{12})">/],
      ['tema.js', /<script src="\/estaticos\/tema\.js\?v=([a-f0-9]{12})"><\/script>/],
      ['app.js', /<script src="\/estaticos\/app\.js\?v=([a-f0-9]{12})" defer><\/script>/],
    ];
    for (const [arquivo, padrao] of links) {
      const m = home.texto.match(padrao);
      assert.ok(m, `${arquivo} deve ser referenciado com ?v=hash`);
      const conteudo = fs.readFileSync(new URL(`../src/public/${arquivo}`, import.meta.url));
      const esperado = hashCurto(conteudo);
      assert.equal(m[1], esperado, arquivo);
      assert.equal(versaoAssetEstatico(arquivo), esperado, arquivo);
      const publicado = await c.get(`/estaticos/${arquivo}?v=${m[1]}`);
      assert.equal(publicado.status, 200, arquivo);
      assert.equal(publicado.texto, conteudo.toString('utf8'), arquivo);
    }
    assert.doesNotMatch(home.texto, /href="\/estaticos\/styles\.css"/);
    assert.doesNotMatch(home.texto, /src="\/estaticos\/(?:app|tema)\.js"/);
    assert.notEqual(versaoAssetEstatico('styles.css'), hashCurto('conteúdo alterado em publicação futura'));
    assert.notEqual(versaoAssetEstatico('styles.css'), versaoAssetEstatico('app.js'));

    // A mesma versão aparece nas páginas públicas e não depende de sessão/consulta
    const faq = await c.get('/faq');
    const versoFaq = faq.texto.match(/\/estaticos\/styles\.css\?v=([a-f0-9]{12})/)?.[1];
    assert.equal(versoFaq, versaoAssetEstatico('styles.css'));
  } finally {
    await amb.fechar();
  }
});
