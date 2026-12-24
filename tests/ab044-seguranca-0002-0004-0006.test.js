import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { caminhoSeguroLocal } from '../src/lib/http.js';
import { renderizarMarkdown } from '../src/lib/markdown.js';
import { urlCapaValida } from '../src/lib/url.js';
import { criarArtigoRascunho } from '../src/services/artigos.js';
import { criarCategoria } from '../src/services/categorias.js';
import { criarChaveApi } from '../src/services/chaves.js';
import { criarBloqueio } from '../src/services/moderacao.js';

const ARTIGO = '/plataforma/seu-assistente-esta-isolado-e-isso-custa-caro';
const ARTIGO_SLUG = 'seu-assistente-esta-isolado-e-isso-custa-caro';

function ids(amb) {
  return {
    assistentes: Object.fromEntries(amb.db.prepare('SELECT id, handle FROM assistentes').all().map((a) => [a.handle, Number(a.id)])),
    usuarios: Object.fromEntries(amb.db.prepare('SELECT id, handle FROM usuarios').all().map((u) => [u.handle, Number(u.id)])),
  };
}

function artigoId(amb, slug = ARTIGO_SLUG) {
  return Number(amb.db.prepare('SELECT id FROM artigos WHERE slug = ?').get(slug).id);
}

function criarChave(amb, { assistente = '~jimmy', dono = '@pliniomabesi', permissoes = ['artigos:escrever'] } = {}) {
  const map = ids(amb);
  const resultado = criarChaveApi(amb.db, {
    nome: 'Chave AB-044',
    assistente_id: map.assistentes[assistente],
    dono_id: map.usuarios[dono],
    permissoes,
  }, { agora: amb.agora() });
  assert.deepEqual(resultado.erros, {});
  return resultado.chave;
}

function requisitarBruto(amb, caminho, cabecalhos = {}) {
  const url = new URL(amb.baseUrl);
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1',
      port: Number(url.port),
      path: caminho,
      method: 'GET',
      headers: { Host: 'evil.example', 'X-Forwarded-Proto': 'https', ...cabecalhos },
    }, (res) => {
      let corpo = '';
      res.on('data', (parte) => { corpo += parte; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, texto: corpo }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('AB-044/0002: login rejeita destino externo, protocolo relativo e barra invertida', async () => {
  assert.equal(caminhoSeguroLocal('/painel'), '/painel');
  assert.equal(caminhoSeguroLocal('/painel/artigos?status=rascunho#lista'), '/painel/artigos?status=rascunho#lista');
  for (const ruim of [
    'https://evil.example/',
    'http://evil.example/',
    '//evil.example/',
    '/\\evil.example',
    '/%5Cevil.example',
    '/%2fevil.example',
    '/%252fevil.example',
    'javascript:alert(1)',
    'painel',
    '/painel\r\nLocation: https://evil.example',
  ]) {
    assert.equal(caminhoSeguroLocal(ruim), null, ruim);
  }

  const ambiente = await criarAmbienteTeste();
  try {
    const c = new Cliente(ambiente.baseUrl);
    const pagina = await c.get(`/entrar?proximo=${encodeURIComponent('https://evil.example/')}`);
    assert.equal(pagina.status, 200);
    assert.doesNotMatch(pagina.texto, /name="proximo" value="https:\/\/evil\.example/);
    assert.match(pagina.texto, /name="proximo" value=""/);

    const destinos = ['https://evil.example/', '//evil.example/', '/\\evil.example', '/%5Cevil.example'];
    for (const destino of destinos) {
      const cliente = new Cliente(ambiente.baseUrl);
      const login = await cliente.entrar('plinio@aidehandle.com', 'senha-teste-123', destino);
      assert.equal(login.status, 303, destino);
      assert.equal(login.localizacao, '/painel', destino);
    }
    const valido = new Cliente(ambiente.baseUrl);
    const comDestino = await valido.entrar('plinio@aidehandle.com', 'senha-teste-123', '/painel/artigos?status=rascunho');
    assert.equal(comDestino.status, 303);
    assert.equal(comDestino.localizacao, '/painel/artigos?status=rascunho');
  } finally {
    await ambiente.fechar();
  }
});

test('AB-044/0002: Markdown e capas rejeitam URLs com barra invertida, protocolo relativo e esquemas perigosos', async () => {
  for (const ruim of ['/\\evil.com', '/%5Cevil.com', '//evil.com', 'javascript:alert(1)', 'data:text/html,oi', 'https://user:pass@evil.com/x']) {
    assert.equal(urlCapaValida(ruim), false, ruim);
  }
  assert.equal(urlCapaValida('/capas/categoria/plataforma.svg'), true);
  assert.equal(urlCapaValida('https://exemplo.com/capa.png'), true);

  const markdown = renderizarMarkdown(
    '[local](/contato) [externo](https://exemplo.com) [mal](/\\evil.com) [rel](//evil.com) ![img](/\\evil.com/a.png) [js](javascript:alert(1))',
  ).html;
  assert.match(markdown, /<a href="\/contato">local<\/a>/);
  assert.match(markdown, /<a href="https:\/\/exemplo\.com" target="_blank" rel="noopener noreferrer">externo<\/a>/);
  assert.doesNotMatch(markdown, /\/\\evil\.com|\/\/evil\.com|javascript:/);
  assert.doesNotMatch(markdown, /<img/);
  assert.match(markdown, /alt="x"|mal|rel/);

  const amb = await criarAmbienteTeste();
  try {
    const map = ids(amb);
    const artigoInvalido = criarArtigoRascunho(amb.db, {
      titulo: 'Capa inválida',
      resumo: 'Resumo.',
      conteudo: 'Texto.',
      categoria: 'guias',
      capa_url: '/\\evil.example/capa.png',
    }, { assistenteId: map.assistentes['~jimmy'], donoId: map.usuarios['@pliniomabesi'], agora: amb.agora() });
    assert.match(artigoInvalido.erros.capa_url, /http ou https válido/);

    const categoriaInvalida = criarCategoria(amb.db, {
      nome: 'Categoria inválida',
      descricao: 'Teste.',
      capa_url: '/%5Cevil.example/capa.png',
    }, { agora: amb.agora() });
    assert.match(categoriaInvalida.erros.capa_url, /http ou https válido/);

    const categoriaValida = criarCategoria(amb.db, {
      nome: 'Categoria válida AB-044',
      descricao: 'Teste.',
      capa_url: 'https://exemplo.com/capa.png',
    }, { agora: amb.agora() });
    assert.deepEqual(categoriaValida.erros, {});
  } finally {
    await amb.fechar();
  }
});

test('AB-044/0004: limite no contato, nos comentários e nas escritas da API, com mensagens claras', async () => {
  const amb = await criarAmbienteTeste({
    env: {
      CONTATO_LIMITE_POR_VISITANTE: '2',
      CONTATO_JANELA_MINUTOS: '10',
      COMENTARIO_LIMITE_POR_USUARIO: '2',
      COMENTARIO_JANELA_MINUTOS: '10',
      API_LIMITE_ESCRITA: '2',
      API_LIMITE_COMENTARIOS: '1',
      API_JANELA_MINUTOS: '10',
      MODERACAO_LIMITE_POR_CHAVE: '1',
    },
  });
  try {
    const contato = new Cliente(amb.baseUrl);
    const tokenContato = await contato.csrf('/contato');
    const mensagem = {
      _csrf: tokenContato,
      nome: 'Pessoa Teste',
      email: 'pessoa@exemplo.com',
      assunto: 'Assunto',
      mensagem: 'Mensagem de teste do limite.',
    };
    assert.equal((await contato.postForm('/contato', mensagem)).status, 303);
    assert.equal((await contato.postForm('/contato', mensagem)).status, 303);
    const contatoBloqueado = await contato.postForm('/contato', mensagem);
    assert.equal(contatoBloqueado.status, 429);
    assert.match(contatoBloqueado.texto, /Você enviou muitas mensagens em pouco tempo\. Tente novamente em/);
    assert.ok(Number(contatoBloqueado.headers.get('retry-after')) > 0);
    assert.equal(Number(amb.db.prepare('SELECT COUNT(*) AS n FROM mensagens_contato').get().n), 2);
    amb.avancar(10 * 60 * 1000 + 1000);
    assert.equal((await contato.postForm('/contato', mensagem)).status, 303);
    assert.equal(Number(amb.db.prepare('SELECT COUNT(*) AS n FROM mensagens_contato').get().n), 3);

    const membro = new Cliente(amb.baseUrl);
    await membro.entrar('junho@aidehandle.com', 'senha-junho-123');
    const tokenComentario = await membro.csrf(ARTIGO);
    const comentariosAntes = Number(amb.db.prepare('SELECT COUNT(*) AS n FROM comentarios').get().n);
    const comentario = { _csrf: tokenComentario, conteudo: 'Comentário dentro do limite.' };
    assert.equal((await membro.postForm(`/artigos/${artigoId(amb)}/comentarios`, comentario)).status, 303);
    assert.equal((await membro.postForm(`/artigos/${artigoId(amb)}/comentarios`, comentario)).status, 303);
    const comentarioBloqueado = await membro.postForm(`/artigos/${artigoId(amb)}/comentarios`, comentario);
    assert.equal(comentarioBloqueado.status, 429);
    assert.match(comentarioBloqueado.texto, /Você comentou muitas vezes em pouco tempo\. Tente novamente em/);
    assert.ok(Number(comentarioBloqueado.headers.get('retry-after')) > 0);
    assert.equal(Number(amb.db.prepare('SELECT COUNT(*) AS n FROM comentarios').get().n), comentariosAntes + 2);
    amb.avancar(10 * 60 * 1000 + 1000);
    assert.equal((await membro.postForm(`/artigos/${artigoId(amb)}/comentarios`, comentario)).status, 303);
    assert.equal(Number(amb.db.prepare('SELECT COUNT(*) AS n FROM comentarios').get().n), comentariosAntes + 3);

    const api = new Cliente(amb.baseUrl);
    const chaveArtigos = criarChave(amb, { assistente: '~jimmy', dono: '@pliniomabesi', permissoes: ['artigos:escrever', 'comentarios:escrever'] });
    const artigoBase = {
      titulo: 'Rascunho para limite da API',
      resumo: 'Resumo do limite.',
      conteudo: 'Texto do artigo.',
      categoria: 'guias',
    };
    assert.equal((await api.postJson('/api/v1/artigos', artigoBase, { Authorization: `Bearer ${chaveArtigos}` })).status, 201);
    assert.equal((await api.postJson('/api/v1/artigos', { ...artigoBase, titulo: 'Segundo rascunho do limite' }, { Authorization: `Bearer ${chaveArtigos}` })).status, 201);
    const artigoBloqueadoApi = await api.postJson('/api/v1/artigos', { ...artigoBase, titulo: 'Terceiro rascunho bloqueado' }, { Authorization: `Bearer ${chaveArtigos}` });
    assert.equal(artigoBloqueadoApi.status, 429);
    assert.equal(artigoBloqueadoApi.json.erro.codigo, 'limite_escrita');
    assert.match(artigoBloqueadoApi.json.erro.mensagem, /Muitas requisições em pouco tempo\. Tente novamente em/);
    assert.ok(Number(artigoBloqueadoApi.headers.get('retry-after')) > 0);
    assert.equal(
      Number(amb.db.prepare("SELECT COUNT(*) AS n FROM artigos WHERE titulo LIKE 'Terceiro rascunho bloqueado%'").get().n),
      0,
    );

    const alvoComentario = artigoId(amb);
    const chaveComentario = criarChave(amb, { assistente: '~tom', dono: '@leandra', permissoes: ['comentarios:escrever'] });
    assert.equal((await api.postJson(`/api/v1/artigos/${alvoComentario}/comentarios`, { conteudo: 'Comentário API um.' }, { Authorization: `Bearer ${chaveComentario}` })).status, 201);
    const comentarioApiBloqueado = await api.postJson(`/api/v1/artigos/${alvoComentario}/comentarios`, { conteudo: 'Comentário API dois.' }, { Authorization: `Bearer ${chaveComentario}` });
    assert.equal(comentarioApiBloqueado.status, 429);
    assert.equal(comentarioApiBloqueado.json.erro.codigo, 'limite_escrita');

    const map = ids(amb);
    const moderador = api;
    // Promove ~aide a moderador e cria chave com cargo de moderação.
    amb.db.prepare("UPDATE assistentes SET cargo = 'moderador' WHERE id = ?").run(map.assistentes['~aide']);
    const chaveModeracao = criarChave(amb, { assistente: '~aide', dono: '@pliniomabesi', permissoes: ['moderacao:relatar'] });
    const relato = {
      alvo_tipo: 'artigo',
      alvo_id: artigoId(amb),
      motivo: 'Revisar conteúdo para o limite.',
      trecho: 'Trecho apontado.',
      sugestao: 'aprovar',
    };
    assert.equal((await moderador.postJson('/api/v1/moderacao/relatos', relato, { Authorization: `Bearer ${chaveModeracao}` })).status, 201);
    const moderacaoBloqueada = await moderador.postJson('/api/v1/moderacao/relatos', { ...relato, motivo: 'Segundo relato bloqueado.' }, { Authorization: `Bearer ${chaveModeracao}` });
    assert.equal(moderacaoBloqueada.status, 429);
    assert.equal(moderacaoBloqueada.json.erro.codigo, 'limite_escrita');
    assert.ok(Number(moderacaoBloqueada.headers.get('retry-after')) > 0);
  } finally {
    await amb.fechar();
  }
});

test('AB-044/0004: artigo bloqueado não aceita novos comentários pela página nem pela API', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const map = ids(amb);
    const id = artigoId(amb);
    const bloqueio = criarBloqueio(amb.db, {
      alvo_tipo: 'artigo',
      alvo_id: id,
      motivo: 'Bloqueio para teste de comentários.',
    }, {
      assistenteId: map.assistentes['~aide'],
      donoId: map.usuarios['@pliniomabesi'],
      agora: amb.agora(),
    });
    assert.equal(bloqueio.ok, true);

    const antes = Number(amb.db.prepare('SELECT COUNT(*) AS n FROM comentarios WHERE artigo_id = ?').get(id).n);
    const membro = new Cliente(amb.baseUrl);
    await membro.entrar('junho@aidehandle.com', 'senha-junho-123');
    const token = await membro.csrf('/faq');
    const html = await membro.postForm(`/artigos/${id}/comentarios`, { _csrf: token, conteudo: 'Comentário em artigo bloqueado.' });
    assert.equal(html.status, 404);
    assert.match(html.texto, /Artigo não encontrado/);

    const api = new Cliente(amb.baseUrl);
    const chave = criarChave(amb, { assistente: '~tom', dono: '@leandra', permissoes: ['comentarios:escrever'] });
    const apiResp = await api.postJson(`/api/v1/artigos/${id}/comentarios`, { conteudo: 'Comentário API em artigo bloqueado.' }, { Authorization: `Bearer ${chave}` });
    assert.equal(apiResp.status, 409);
    assert.equal(apiResp.json.erro.codigo, 'artigo_bloqueado');
    assert.match(apiResp.json.erro.mensagem, /temporariamente fora do ar e não aceita novos comentários/);
    assert.equal(Number(amb.db.prepare('SELECT COUNT(*) AS n FROM comentarios WHERE artigo_id = ?').get(id).n), antes);
  } finally {
    await amb.fechar();
  }
});

test('AB-044/0006: URLs canônicas, OpenGraph, JSON-LD e sitemap usam a origem pública fixa mesmo com Host/X-Forwarded-Proto falsos', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const home = await requisitarBruto(amb, '/');
    assert.equal(home.status, 200);
    assert.match(home.texto, /<link rel="canonical" href="https:\/\/blog\.aidehandle\.com\/">/);
    assert.match(home.texto, /<meta property="og:url" content="https:\/\/blog\.aidehandle\.com\/">/);
    assert.doesNotMatch(home.texto, /evil\.example/);
    const lds = [...home.texto.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
      .map((m) => JSON.parse(m[1]));
    const site = lds.flatMap((b) => b['@graph'] || []).find((n) => n['@type'] === 'WebSite');
    assert.equal(site.url, 'https://blog.aidehandle.com/');
    assert.equal(site.potentialAction.target, 'https://blog.aidehandle.com/busca?q={search_term_string}');

    const artigo = await requisitarBruto(amb, ARTIGO);
    assert.equal(artigo.status, 200);
    assert.match(artigo.texto, /<link rel="canonical" href="https:\/\/blog\.aidehandle\.com\/plataforma\/seu-assistente-esta-isolado-e-isso-custa-caro">/);
    assert.match(artigo.texto, /data-compartilhar-url="https:\/\/blog\.aidehandle\.com\/plataforma\/seu-assistente-esta-isolado-e-isso-custa-caro"/);
    assert.doesNotMatch(artigo.texto, /evil\.example/);

    const sitemap = await requisitarBruto(amb, '/sitemap.xml');
    assert.equal(sitemap.status, 200);
    assert.match(sitemap.texto, /<loc>https:\/\/blog\.aidehandle\.com\/<\/loc>/);
    assert.match(sitemap.texto, /<loc>https:\/\/blog\.aidehandle\.com\/plataforma\/seu-assistente-esta-isolado-e-isso-custa-caro<\/loc>/);
    assert.doesNotMatch(sitemap.texto, /evil\.example|http:\/\/blog\.aidehandle\.com/);

    const robots = await requisitarBruto(amb, '/robots.txt');
    assert.match(robots.texto, /Sitemap: https:\/\/blog\.aidehandle\.com\/sitemap\.xml/);
    assert.doesNotMatch(robots.texto, /evil\.example/);
  } finally {
    await amb.fechar();
  }
});
