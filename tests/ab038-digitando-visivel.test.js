import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync(new URL('../src/public/styles.css', import.meta.url), 'utf8');
const app = fs.readFileSync(new URL('../src/public/app.js', import.meta.url), 'utf8');

function extrairBlocoCss(seletor) {
  const indice = css.indexOf(seletor);
  assert.ok(indice >= 0, `regra CSS ausente: ${seletor}`);
  const inicio = css.indexOf('{', indice);
  const fim = css.indexOf('}', inicio);
  return css.slice(inicio + 1, fim);
}

function corHex(bloco, prop) {
  const m = bloco.match(new RegExp(`${prop}:(#[0-9a-fA-F]{6})`));
  assert.ok(m, `cor ausente: ${prop}`);
  return m[1];
}

function luminancia(hex) {
  const canais = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4),
  );
  return 0.2126 * canais[0] + 0.7152 * canais[1] + 0.0722 * canais[2];
}

function contraste(a, b) {
  const la = luminancia(a);
  const lb = luminancia(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

test('AB-038: pontos do digitando ficam maiores, só com pontos e contraste forte nos temas escuro e claro', () => {
  const escuro = extrairBlocoCss('.chat-digitando{');
  const claro = extrairBlocoCss('html[data-tema="claro"] .chat-digitando{');
  const dots = extrairBlocoCss('.chat-digitando-pontos span{');

  const tamanho = Number((escuro.match(/font-size:(\d+(?:\.\d+)?)px/) || [])[1]);
  assert.ok(tamanho >= 28, `pontos pequenos (${tamanho}px)`);
  const peso = Number((escuro.match(/font-weight:(\d+)/) || [])[1] || 400);
  assert.ok(peso >= 800, 'pontos precisam ser fortes');
  for (const [tema, bloco] of [['escuro', escuro], ['claro', claro]]) {
    const cor = corHex(bloco, 'color');
    const fundo = corHex(bloco, 'background');
    const razao = contraste(cor, fundo);
    assert.ok(razao >= 7, `${tema}: contraste dos pontos fraco (${razao.toFixed(2)})`);
    assert.match(bloco, /border:2px solid #|border-color:#/, `${tema}: borda visível`);
  }
  assert.match(escuro, /flex:0 0 auto/, 'indicador não pode encolher no fluxo');
  assert.match(dots, /display:inline-block/);
  assert.match(dots, /animation:chat-ponto/);
  assert.match(extrairBlocoCss('@keyframes chat-ponto{'), /translateY/);
  assert.match(extrairBlocoCss('.chat-digitando-texto{'), /display:none!important/);

  // JS cria apenas os três pontos, sem texto de digitação, e garante o indicador visível acima do campo
  assert.match(app, /function criarIndicadorDigitando/);
  assert.doesNotMatch(app, /Assistente de IA digitando/);
  assert.match(app, /function manterIndicadorVisivelChat/);
  assert.match(app, /mensagens\.scrollTop = mensagens\.scrollHeight/);
  assert.match(app, /elemento\.getBoundingClientRect\(\)/);
  assert.match(app, /manterIndicadorVisivelChat\(pensando, noFimEnvio\)/);
  assert.match(app, /mostrarDigitando\(ms, noFim\)/);
  assert.match(app, /manterIndicadorVisivelChat\(estado\.digitando, noFimAntesPrimeira\)/);
  // Sem rolagem suave concorrendo com a revelação: quem estava no fim acompanha; quem lê o histórico fica onde está
  assert.doesNotMatch(app, /scrollTo\(\{[^}]*behavior:\s*'smooth'/);
});
