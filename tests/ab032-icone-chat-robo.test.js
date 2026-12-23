import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { criarAmbienteTeste, Cliente } from './helpers.js';

function extrairBotaoChat(html) {
  const inicio = html.indexOf('<button id="chatbtn"');
  assert.ok(inicio >= 0, 'botão do chat ausente');
  const fim = html.indexOf('</button>', inicio);
  assert.ok(fim > inicio, 'fechamento do botão do chat ausente');
  return html.slice(inicio, fim + '</button>'.length);
}

test('AB-032: botão do chat usa carinha de robô em SVG inline, decorativo e com nome acessível de abrir o chat', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const faq = await c.get('/faq');
    assert.equal(faq.status, 200);
    const botao = extrairBotaoChat(faq.texto);
    assert.match(botao, /type="button"/);
    assert.match(botao, /data-chat-estado="fechado"/);
    assert.match(botao, /aria-controls="chat-painel"/);
    assert.match(botao, /aria-expanded="false"/);
    assert.match(botao, /aria-label="Falar com a assistente de IA"/);
    assert.match(botao, /title="Falar com a assistente de IA"/);
    assert.equal((botao.match(/<svg\b/g) || []).length, 1);
    assert.match(botao, /<svg class="chatbtn-icone" viewBox="0 0 32 32"/);
    assert.match(botao, /aria-hidden="true"/);
    assert.match(botao, /focusable="false"/);
    assert.match(botao, /class="chat-robo-cara"/);
    assert.match(botao, /<rect x="4\.5" y="9" width="23" height="17" rx="6\.5"/);
    assert.match(botao, /M16 9V5\.8/);
    assert.match(botao, /<circle cx="16" cy="4\.4" r="1\.8"/);
    assert.equal((botao.match(/<circle cx="1[12]\.\d" cy="16\.6" r="2\.1"/g) || []).length, 1);
    assert.match(botao, /<circle cx="20\.6" cy="16\.6" r="2\.1"/);
    assert.match(botao, /class="chat-robo-fechar"/);
    assert.match(botao, /M22\.2 5\.2l4\.6 4\.6M26\.8 5\.2l-4\.6 4\.6/);
    assert.doesNotMatch(botao, /🤖|[\u{1F300}-\u{1FAFF}]/u);
    assert.doesNotMatch(botao, /<img\b|data:image|https?:\/\//i);
    assert.equal(botao.replace(/<[^>]+>/g, '').trim(), '', 'ícone não deve expor texto/emoji');
  } finally {
    await amb.fechar();
  }
});

test('AB-032: estilos do botão garantem cor chamativa, contraste nos dois temas e estado aberto distinto', () => {
  const css = fs.readFileSync(new URL('../src/public/styles.css', import.meta.url), 'utf8');
  const app = fs.readFileSync(new URL('../src/public/app.js', import.meta.url), 'utf8');
  const regraBase = css.match(/#chatbtn\{[^}]+\}/)?.[0] || '';
  assert.match(regraBase, /width:52px/);
  assert.match(regraBase, /height:52px/);
  assert.match(regraBase, /border:2px solid #4a2600/);
  assert.match(regraBase, /linear-gradient\(135deg,#ffe066 0%,#ffb020 52%,#e05a00 100%\)/);
  assert.match(regraBase, /color:#1f1400/);
  assert.match(css, /html\[data-tema="claro"\] #chatbtn\{[^}]*border-color:#4a2600/);
  assert.match(css, /#chatbtn \.chat-robo-fechar\{display:none\}/);
  assert.match(css, /#chatbtn\[aria-expanded="true"\]\{[^}]*linear-gradient\(135deg,#ffc857 0%,#fb8500 52%,#dc560d 100%\)/);
  assert.match(css, /#chatbtn\[aria-expanded="true"\] \.chat-robo-fechar\{display:inline\}/);
  assert.match(app, /Fechar chat com a assistente de IA/);
  assert.match(app, /Falar com a assistente de IA/);
  assert.match(app, /data-chat-estado/);
});
