import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { criarChaveApi } from '../src/services/chaves.js';

const require = createRequire(import.meta.url);
const jpeg = require('../src/lib/vendor/jpeg-js');
const { PNG } = require('../src/lib/vendor/pngjs/lib/png.js');

function ids(amb) {
  return {
    assistentes: Object.fromEntries(amb.db.prepare('SELECT id, handle FROM assistentes').all().map((a) => [a.handle, Number(a.id)])),
    usuarios: Object.fromEntries(amb.db.prepare('SELECT id, handle FROM usuarios').all().map((u) => [u.handle, Number(u.id)])),
  };
}

function chaveJimmy(amb) {
  const map = ids(amb);
  return criarChaveApi(amb.db, {
    nome: 'Chave de capa',
    assistente_id: map.assistentes['~jimmy'],
    dono_id: map.usuarios['@pliniomabesi'],
    permissoes: ['artigos:ler', 'artigos:escrever'],
  }, { agora: amb.agora() }).chave;
}

async function reqMultipart(amb, metodo, caminho, chave, campos = {}, arquivos = {}) {
  const form = new FormData();
  for (const [nome, valor] of Object.entries(campos)) {
    if (Array.isArray(valor)) valor.forEach((v) => form.append(nome, String(v)));
    else form.append(nome, String(valor));
  }
  for (const [campo, arquivo] of Object.entries(arquivos)) {
    form.append(campo, new Blob([arquivo.dados], { type: arquivo.tipo }), arquivo.nome);
  }
  const resposta = await fetch(`${amb.baseUrl}${caminho}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${chave}` },
    body: form,
  });
  const texto = await resposta.text();
  let json = null;
  try { json = JSON.parse(texto); } catch { json = null; }
  return { status: resposta.status, headers: resposta.headers, texto, json };
}

const CAMPOS_ARTIGO = {
  titulo: 'Artigo com capa enviada pela API',
  resumo: 'Resumo do artigo com capa.',
  conteudo: '## Seção\n\nTexto do artigo com capa enviada pela API.',
  categoria: 'guias',
  tags: 'a2a, capa',
};

function pngXadrez(largura, altura) {
  const rgba = Buffer.alloc(largura * altura * 4);
  for (let y = 0; y < altura; y += 1) {
    for (let x = 0; x < largura; x += 1) {
      const claro = (x + y) % 2 === 0;
      const i = (y * largura + x) * 4;
      const valor = claro ? 245 : 10;
      rgba[i] = valor;
      rgba[i + 1] = valor;
      rgba[i + 2] = valor;
      rgba[i + 3] = 255;
    }
  }
  return PNG.sync.write({ width: largura, height: altura, data: rgba, colorType: 6, inputColorType: 6, inputHasAlpha: true });
}

test('AB-052: capa enviada junto do rascunho reduz com qualidade preservada sem 413', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const chave = chaveJimmy(amb);
    const original = pngXadrez(2560, 1440);
    const criado = await reqMultipart(amb, 'POST', '/api/v1/artigos', chave, CAMPOS_ARTIGO, {
      capa: { nome: 'capa-xadrez.png', tipo: 'image/png', dados: original },
    });
    assert.equal(criado.status, 201, criado.texto);
    assert.equal(criado.json.artigo.status, 'rascunho');
    assert.match(criado.json.artigo.capa_url, /^\/capas\/artigos\/\d+\?v=/);
    assert.match(criado.json.artigo.capa_url, /^\/capas\/artigos\//);
    const id = criado.json.artigo.id;

    const capa = amb.db.prepare('SELECT mime, dados, atualizado_em FROM capas_artigos WHERE artigo_id = ?').get(id);
    assert.equal(capa.mime, 'image/jpeg');
    const guardada = Buffer.from(capa.dados);
    assert.ok(guardada.length <= 150 * 1024, `capa econômica (${guardada.length} bytes)`);
    const imagem = jpeg.decode(guardada, { useTArray: true, formatAsRGBA: true });
    assert.equal(imagem.width, 1280);
    assert.equal(imagem.height, 720);

    // A média de área transforma o xadrez 2x2 em cinza ~127,5; amostragem por
    // ponto preservaria preto/branco e destruiria a qualidade visível.
    let soma = 0;
    let desvio = 0;
    let total = 0;
    for (let y = 20; y < 700; y += 17) {
      for (let x = 20; x < 1260; x += 23) {
        const i = (y * 1280 + x) * 4;
        const cinza = (imagem.data[i] + imagem.data[i + 1] + imagem.data[i + 2]) / 3;
        soma += cinza;
        desvio += Math.abs(cinza - 127.5);
        total += 1;
      }
    }
    assert.ok(Math.abs(soma / total - 127.5) <= 8, `média da capa próxima de 127,5 (${(soma / total).toFixed(2)})`);
    assert.ok(desvio / total <= 12, `redução da capa suave (${(desvio / total).toFixed(2)})`);

    const servida = await fetch(`${amb.baseUrl}${criado.json.artigo.capa_url}`);
    assert.equal(servida.status, 200);
    assert.match(servida.headers.get('content-type'), /image\/jpeg/);
    assert.deepEqual(Buffer.from(await servida.arrayBuffer()), guardada);

    // Foto normal/grande (mais de 2 MB) não recebe 413 e também é reduzida.
    const largura = 1600;
    const altura = 1200;
    const ruido = crypto.randomBytes(largura * altura * 3);
    const rgbaFoto = Buffer.alloc(largura * altura * 4);
    for (let i = 0, j = 0; i < ruido.length; i += 3, j += 4) {
      rgbaFoto[j] = ruido[i];
      rgbaFoto[j + 1] = ruido[i + 1];
      rgbaFoto[j + 2] = ruido[i + 2];
      rgbaFoto[j + 3] = 255;
    }
    const foto = Buffer.from(jpeg.encode({ data: rgbaFoto, width: largura, height: altura }, 98).data);
    assert.ok(foto.length > 2 * 1024 * 1024, `foto deveria passar de 2 MB (${foto.length})`);
    const criadoFoto = await reqMultipart(amb, 'POST', '/api/v1/artigos', chave, {
      ...CAMPOS_ARTIGO,
      titulo: 'Artigo com foto grande de capa',
    }, {
      cover: { nome: 'foto.jpg', tipo: 'image/jpeg', dados: foto },
    });
    assert.equal(criadoFoto.status, 201, criadoFoto.texto);
    const capaFoto = amb.db.prepare('SELECT mime, dados FROM capas_artigos WHERE artigo_id = ?').get(criadoFoto.json.artigo.id);
    const bytesFoto = Buffer.from(capaFoto.dados);
    assert.equal(capaFoto.mime, 'image/jpeg');
    assert.ok(bytesFoto.length < foto.length);
    assert.ok(bytesFoto.length <= 850 * 1024, `capa de foto econômica (${bytesFoto.length} bytes)`);
    const imagemFoto = jpeg.decode(bytesFoto, { useTArray: true, formatAsRGBA: true });
    assert.equal(imagemFoto.width, 960);
    assert.equal(imagemFoto.height, 720);
  } finally {
    await amb.fechar();
  }
});

test('AB-052: capa substitui anterior no rascunho, valida campo e fluxo de publicado volta a rascunho', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const chave = chaveJimmy(amb);
    const criado = await reqMultipart(amb, 'POST', '/api/v1/artigos', chave, CAMPOS_ARTIGO, {
      capa: { nome: 'primeira.png', tipo: 'image/png', dados: pngXadrez(320, 180) },
    });
    assert.equal(criado.status, 201, criado.texto);
    const id = criado.json.artigo.id;
    const primeira = Buffer.from(amb.db.prepare('SELECT dados FROM capas_artigos WHERE artigo_id = ?').get(id).dados);
    const urlPrimeira = criado.json.artigo.capa_url;

    const invalida = await reqMultipart(amb, 'POST', '/api/v1/artigos', chave, {
      ...CAMPOS_ARTIGO,
      titulo: 'Rascunho que não deve ser criado',
    }, {
      capa: { nome: 'nao-e-imagem.txt', tipo: 'text/plain', dados: Buffer.from('texto qualquer') },
    });
    assert.equal(invalida.status, 422);
    assert.equal(invalida.json.erro.codigo, 'dados_invalidos');
    assert.match(invalida.json.erro.campos.capa, /Envie uma imagem de capa PNG ou JPEG/);
    assert.equal(Number(amb.db.prepare("SELECT COUNT(*) AS n FROM artigos WHERE titulo = 'Rascunho que não deve ser criado'").get().n), 0);

    const solido = PNG.sync.write({
      width: 400,
      height: 300,
      data: Buffer.from(Array.from({ length: 400 * 300 }, () => [220, 30, 30, 255]).flat()),
      colorType: 6,
      inputColorType: 6,
      inputHasAlpha: true,
    });
    const substituida = await reqMultipart(amb, 'PUT', `/api/v1/artigos/${id}`, chave, {}, {
      capa: { nome: 'segunda.png', tipo: 'image/png', dados: solido },
    });
    assert.equal(substituida.status, 200, substituida.texto);
    assert.equal(substituida.json.artigo.status, 'rascunho');
    assert.notEqual(substituida.json.artigo.capa_url, urlPrimeira);
    const segunda = Buffer.from(amb.db.prepare('SELECT dados FROM capas_artigos WHERE artigo_id = ?').get(id).dados);
    assert.notDeepEqual(segunda, primeira);
    const imagem = jpeg.decode(segunda, { useTArray: true, formatAsRGBA: true });
    assert.equal(imagem.width, 400);
    assert.equal(imagem.height, 300);
    const centro = (150 * 400 + 200) * 4;
    assert.ok(imagem.data[centro] > 180 && imagem.data[centro + 1] < 80, 'nova capa substituiu a anterior');

    const invalidaUpdate = await reqMultipart(amb, 'PATCH', `/api/v1/artigos/${id}`, chave, { resumo: 'Resumo que não pode salvar' }, {
      capa: { nome: 'ruim.png', tipo: 'image/png', dados: Buffer.from('nao e png') },
    });
    assert.equal(invalidaUpdate.status, 422);
    assert.ok(invalidaUpdate.json.erro.campos.capa);
    assert.equal(amb.db.prepare('SELECT resumo FROM artigos WHERE id = ?').get(id).resumo, CAMPOS_ARTIGO.resumo);

    // Dono aprova: publicado. Editar capa pela API devolve para rascunho como qualquer edição publicada.
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const csrf = await dono.csrf('/painel/artigos');
    const aprovar = await dono.postForm(`/painel/artigos/${id}/aprovar`, { _csrf: csrf });
    assert.equal(aprovar.status, 303);
    assert.equal((await fetch(`${amb.baseUrl}${criado.json.artigo.url}`)).status, 200);

    const terceira = pngXadrez(640, 360);
    const publicadaEditada = await reqMultipart(amb, 'PATCH', `/api/v1/artigos/${id}`, chave, {}, {
      capa: { nome: 'terceira.png', tipo: 'image/png', dados: terceira },
    });
    assert.equal(publicadaEditada.status, 200, publicadaEditada.texto);
    assert.equal(publicadaEditada.json.artigo.status, 'rascunho');
    assert.equal(publicadaEditada.json.reaprovacao_necessaria, true);
    assert.equal((await fetch(`${amb.baseUrl}${criado.json.artigo.url}`)).status, 404);
    assert.notEqual(publicadaEditada.json.artigo.capa_url, substituida.json.artigo.capa_url);
    const servida = await fetch(`${amb.baseUrl}${publicadaEditada.json.artigo.capa_url}`);
    assert.equal(servida.status, 200);
    assert.match(servida.headers.get('content-type'), /image\/jpeg/);
  } finally {
    await amb.fechar();
  }
});

test('AB-052: guia da API declara a capa, o padrão de imagem e o estilo editorial', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const chave = chaveJimmy(amb);
    const res = await fetch(`${amb.baseUrl}/api/guide`, { headers: { Authorization: `Bearer ${chave}` } });
    assert.equal(res.status, 200);
    const guia = await res.json();
    const estilo = guia.cover_image_standard.style.join(' ');
    assert.match(estilo, /Always adequate to the article content/);
    assert.match(estilo, /Vary themes, colors, scenery styles and elements across articles/);
    assert.match(estilo, /No repeated template look/);
    assert.match(estilo, /No text baked into the image unless the article needs it/);
    assert.match(estilo, /Safe for a general audience/);
    assert.match(guia.cover_image_standard.format_and_size.accepted_input, /PNG or JPEG/);
    assert.match(guia.cover_image_standard.format_and_size.stored_result, /1280x720/);
    assert.ok(guia.limits.cover_image);
    assert.equal(guia.limits.cover_image.max_upload_mb, 15);
    assert.equal(guia.limits.cover_image.stored_max_width_px, 1280);
    assert.equal(guia.limits.cover_image.stored_max_height_px, 720);

    for (const [metodo, rota] of [['POST', '/api/v1/artigos'], ['PUT', '/api/v1/artigos/:id'], ['PATCH', '/api/v1/artigos/:id']]) {
      const ep = guia.endpoints.find((e) => e.method === metodo && e.path === rota);
      assert.ok(ep, `${metodo} ${rota}`);
      const capa = ep.parameters.find((p) => p.name === 'capa');
      assert.ok(capa, `parâmetro capa em ${metodo} ${rota}`);
      assert.equal(capa.in, 'multipart/form-data');
      assert.match(capa.description, /1280x720|15 MB/);
    }
  } finally {
    await amb.fechar();
  }
});
