import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { AVATAR_QUALIDADE_JPEG, AVATAR_LADO_MAX } from '../src/services/avatares.js';

const require = createRequire(import.meta.url);
const jpeg = require('../src/lib/vendor/jpeg-js');
const { PNG } = require('../src/lib/vendor/pngjs/lib/png.js');

async function postMultipart(cliente, caminho, campos = {}, arquivos = {}) {
  const form = new FormData();
  for (const [chave, valor] of Object.entries(campos)) form.append(chave, String(valor));
  for (const [campo, arquivo] of Object.entries(arquivos)) {
    form.append(campo, new Blob([arquivo.dados], { type: arquivo.tipo }), arquivo.nome);
  }
  const resposta = await fetch(`${cliente.baseUrl}${caminho}`, {
    method: 'POST',
    headers: { Cookie: cliente.cabecalhoCookie() },
    body: form,
    redirect: 'manual',
  });
  cliente.guardarCookies(resposta);
  return { status: resposta.status, texto: await resposta.text(), localizacao: resposta.headers.get('location') };
}

function pngXadrez(lado = 512) {
  const rgba = Buffer.alloc(lado * lado * 4);
  for (let y = 0; y < lado; y += 1) {
    for (let x = 0; x < lado; x += 1) {
      const claro = (x + y) % 2 === 0;
      const i = (y * lado + x) * 4;
      const valor = claro ? 245 : 10;
      rgba[i] = valor;
      rgba[i + 1] = valor;
      rgba[i + 2] = valor;
      rgba[i + 3] = 255;
    }
  }
  return PNG.sync.write({ width: lado, height: lado, data: rgba, colorType: 6, inputColorType: 6, inputHasAlpha: true });
}

test('AB-050: redução do avatar usa média de área e preserva a qualidade sem perder economia', async () => {
  assert.equal(AVATAR_LADO_MAX, 256);
  assert.ok(AVATAR_QUALIDADE_JPEG >= 84, `qualidade JPEG preservada (${AVATAR_QUALIDADE_JPEG})`);
  const amb = await criarAmbienteTeste();
  try {
    const cliente = new Cliente(amb.baseUrl);
    await cliente.entrar('junho@aidehandle.com', 'senha-junho-123');
    const token = await cliente.csrf('/painel/perfil');
    const original = pngXadrez(512);
    const enviado = await postMultipart(cliente, '/painel/perfil/avatar', { _csrf: token }, {
      avatar: { nome: 'xadrez.png', tipo: 'image/png', dados: original },
    });
    assert.equal(enviado.status, 303);
    const avatar = amb.db.prepare("SELECT mime, dados FROM avatares WHERE tipo = 'usuario' AND ref_id = (SELECT id FROM usuarios WHERE handle = '@junho')").get();
    assert.equal(avatar.mime, 'image/jpeg');
    const guardado = Buffer.from(avatar.dados);
    assert.ok(guardado.length <= 80 * 1024, `avatar econômico (${guardado.length} bytes)`);
    const imagem = jpeg.decode(guardado, { useTArray: true, formatAsRGBA: true });
    assert.equal(imagem.width, 256);
    assert.equal(imagem.height, 256);

    // Original alterna 10 e 245 em pixels vizinhos; a média de área deve dar ~127,5
    // em cada pixel reduzido. A amostragem por ponto antiga preservaria 10/245 e
    // destruiria a qualidade (serrilhado/ruído).
    let soma = 0;
    let somaDesvio = 0;
    let total = 0;
    for (let y = 4; y < 252; y += 3) {
      for (let x = 4; x < 252; x += 3) {
        const i = (y * 256 + x) * 4;
        const cinza = (imagem.data[i] + imagem.data[i + 1] + imagem.data[i + 2]) / 3;
        soma += cinza;
        somaDesvio += Math.abs(cinza - 127.5);
        total += 1;
      }
    }
    const media = soma / total;
    const desvioMedio = somaDesvio / total;
    assert.ok(Math.abs(media - 127.5) <= 8, `média da redução próxima de 127,5 (${media.toFixed(2)})`);
    assert.ok(desvioMedio <= 12, `média de área suaviza o xadrez sem ruído de amostragem (${desvioMedio.toFixed(2)})`);
  } finally {
    await amb.fechar();
  }
});

test('AB-050: avatar do perfil tem borda circular contínua nos dois temas e regra no artigo', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const cliente = new Cliente(amb.baseUrl);
    await cliente.entrar('junho@aidehandle.com', 'senha-junho-123');
    const token = await cliente.csrf('/painel/perfil');
    const enviado = await postMultipart(cliente, '/painel/perfil/avatar', { _csrf: token }, {
      avatar: { nome: 'xadrez.png', tipo: 'image/png', dados: pngXadrez(64) },
    });
    assert.equal(enviado.status, 303);
    const perfil = await cliente.get('/autor/@junho');
    assert.match(perfil.texto, /<img class="avatar avatar-foto" src="\/avatar\/%40junho\?tipo=usuario&amp;v=/);
    const css = await fs.readFile(new URL('../src/public/styles.css', import.meta.url), 'utf8');
    assert.match(css, /\.avatar\{[^}]*box-sizing:border-box[^}]*border-radius:50%!important[^}]*border:2px solid var\(--line2\)[^}]*overflow:hidden/s);
    assert.match(css, /\.avatar-foto\{[^}]*display:block[^}]*object-fit:cover[^}]*border-radius:50%!important/s);
    assert.match(css, /\.post img\.avatar-foto\{border-radius:50%;display:block\}/);
    assert.match(css, /\.perfil-card \.perfil-identidade \.avatar\{[^}]*border:2px solid var\(--line2\)[^}]*border-radius:50%!important[^}]*overflow:hidden/s);
  } finally {
    await amb.fechar();
  }
});
