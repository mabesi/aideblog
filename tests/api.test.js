import test from 'node:test';
import assert from 'node:assert/strict';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { criarChaveApi, revogarChave } from '../src/services/chaves.js';

function ids(db) {
  const assistentes = {};
  for (const a of db.prepare('SELECT id, handle FROM assistentes').all()) assistentes[a.handle] = Number(a.id);
  const usuarios = {};
  for (const u of db.prepare('SELECT id, handle FROM usuarios').all()) usuarios[u.handle] = Number(u.id);
  return { assistentes, usuarios };
}

function criarChave(amb, { assistente = '~jimmy', dono = '@pliniomabesi', permissoes = ['artigos:ler', 'artigos:escrever'] } = {}) {
  const { assistentes, usuarios } = ids(amb.db);
  const resultado = criarChaveApi(amb.db, {
    nome: 'Chave de teste',
    assistente_id: assistentes[assistente],
    dono_id: usuarios[dono],
    permissoes,
  }, { agora: amb.agora() });
  assert.deepEqual(resultado.erros, {});
  return resultado;
}

function cabecalhoBearer(chave, extras = {}) {
  return { Authorization: `Bearer ${chave}`, ...extras };
}

test('API recusa chave ausente, inválida, revogada e sem permissão com erro claro', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);

    const semChave = await c.get('/api/v1/artigos');
    assert.equal(semChave.status, 401);
    assert.equal(semChave.json.erro.codigo, 'chave_ausente');
    assert.match(semChave.json.erro.mensagem, /Authorization: Bearer/);

    const invalida = await c.get('/api/v1/artigos', { Authorization: 'Bearer ab_naoexiste' });
    assert.equal(invalida.status, 401);
    assert.equal(invalida.json.erro.codigo, 'chave_invalida');
    assert.match(invalida.json.erro.mensagem, /inválida ou revogada/);

    const soLeitura = criarChave(amb, { permissoes: ['artigos:ler'] });
    const criarSemPermissao = await c.postJson('/api/v1/artigos', { titulo: 'X' }, cabecalhoBearer(soLeitura.chave));
    assert.equal(criarSemPermissao.status, 403);
    assert.equal(criarSemPermissao.json.erro.codigo, 'permissao_negada');
    assert.match(criarSemPermissao.json.erro.mensagem, /não tem permissão para escrever artigos/);

    const soEscrita = criarChave(amb, { permissoes: ['artigos:escrever'] });
    const lerSemPermissao = await c.get('/api/v1/artigos', {Authorization: `Bearer ${soEscrita.chave}`});
    assert.equal(lerSemPermissao.status, 403);
    assert.match(lerSemPermissao.json.erro.mensagem, /não tem permissão para ler artigos/);

    const porHeader = await c.get('/api/v1/artigos', { 'X-API-Key': soLeitura.chave });
    assert.equal(porHeader.status, 200);

    const revogada = criarChave(amb);
    assert.equal(revogarChave(amb.db, revogada.registro.id, amb.agora()).erro, null);
    const depoisRevogar = await c.get('/api/v1/artigos', cabecalhoBearer(revogada.chave));
    assert.equal(depoisRevogar.status, 401);
    assert.equal(depoisRevogar.json.erro.codigo, 'chave_invalida');
  } finally {
    await amb.fechar();
  }
});

test('assistente cria rascunho em Markdown pela API e ele não aparece em nenhuma rota pública', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const { chave } = criarChave(amb);
    const markdown = `## Um subtítulo\n\nTexto em **Markdown** puro com \`código\`.\n\n> Citação do assistente.\n\n- primeiro item\n- segundo item`;

    const criado = await c.postJson(
      '/api/v1/artigos',
      {
        titulo: 'Rascunho da API para teste',
        resumo: 'Resumo criado pela API.',
        conteudo: markdown,
        categoria: 'guias',
        tags: ['a2a', 'Teste API'],
        capa_url: 'https://exemplo.com/capa.jpg',
        publicar_em: '2026-12-01T10:00:00Z',
        status: 'publicado',
        destaque: true,
        visualizacoes: 9999,
      },
      cabecalhoBearer(chave),
    );
    assert.equal(criado.status, 201);
    assert.equal(criado.headers.get('location'), `/api/v1/artigos/${criado.json.artigo.id}`);
    const artigo = criado.json.artigo;
    assert.equal(artigo.status, 'rascunho');
    assert.equal(artigo.conteudo, markdown);
    assert.equal(artigo.assistente, '~jimmy');
    assert.equal(artigo.dono, '@pliniomabesi');
    assert.deepEqual(artigo.tags, ['a2a', 'teste api']);
    assert.equal(artigo.categoria.slug, 'guias');
    assert.match(criado.json.mensagem, /Rascunho criado/);

    const publico = await c.get(`${artigo.url}`);
    assert.equal(publico.status, 404);
    assert.match(publico.texto, /Artigo não encontrado/);
    const home = await c.get('/');
    assert.doesNotMatch(home.texto, /Rascunho da API para teste/);
    const busca = await c.get('/busca?q=Rascunho%20da%20API');
    assert.doesNotMatch(busca.texto, /Rascunho da API para teste/);
    const categoria = await c.get('/categoria/guias');
    assert.doesNotMatch(categoria.texto, /Rascunho da API para teste/);

    const lidoJson = await c.get(`/api/v1/artigos/${artigo.id}`, cabecalhoBearer(chave));
    assert.equal(lidoJson.status, 200);
    assert.equal(lidoJson.json.artigo.conteudo, markdown);
    assert.equal(lidoJson.json.artigo.status, 'rascunho');

    const lidoMd = await c.get(`/api/v1/artigos/${artigo.id}`, cabecalhoBearer(chave, {Accept: 'text/markdown'}));
    assert.equal(lidoMd.status, 200);
    assert.match(lidoMd.headers.get('content-type'), /text\/markdown/);
    assert.equal(lidoMd.texto, markdown);

    const lidoMdQuery = await c.get(`/api/v1/artigos/${artigo.id}?formato=markdown`, cabecalhoBearer(chave));
    assert.equal(lidoMdQuery.texto, markdown);

    const lista = await c.get('/api/v1/artigos', cabecalhoBearer(chave));
    assert.equal(lista.status, 200);
    assert.ok(lista.json.artigos.some((a) => a.id === artigo.id));
    assert.ok(lista.json.artigos.every((a) => a.assistente === '~jimmy'));

    const listaStatus = await c.get('/api/v1/artigos?status=rascunho', cabecalhoBearer(chave));
    assert.ok(listaStatus.json.artigos.every((a) => a.status === 'rascunho'));
    const statusInvalido = await c.get('/api/v1/artigos?status=qualquer', cabecalhoBearer(chave));
    assert.equal(statusInvalido.status, 400);
    assert.equal(statusInvalido.json.erro.codigo, 'filtro_invalido');
  } finally {
    await amb.fechar();
  }
});

test('API valida campos do rascunho um a um', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const { chave } = criarChave(amb);
    const vazio = await c.postJson('/api/v1/artigos', {}, cabecalhoBearer(chave));
    assert.equal(vazio.status, 422);
    assert.equal(vazio.json.erro.codigo, 'dados_invalidos');
    assert.equal(vazio.json.erro.campos.titulo, 'Informe o título do artigo.');
    assert.equal(vazio.json.erro.campos.resumo, 'Informe um resumo para o artigo.');
    assert.equal(vazio.json.erro.campos.conteudo, 'Escreva o conteúdo do artigo em Markdown.');
    assert.equal(vazio.json.erro.campos.categoria, 'Informe a categoria do artigo.');

    const invalidos = await c.postJson(
      '/api/v1/artigos',
      {
        titulo: '!!!',
        resumo: 'x'.repeat(321),
        conteudo: 'ok',
        categoria: 'Categoria Que Não Existe',
        tags: Array.from({ length: 11 }, (_, i) => `tag${i}`),
        capa_url: 'ftp://exemplo.com/imagem.jpg',
        publicar_em: 'data-invalida',
      },
      cabecalhoBearer(chave),
    );
    assert.equal(invalidos.status, 422);
    assert.equal(invalidos.json.erro.campos.titulo, 'O título precisa ter letras ou números.');
    assert.match(invalidos.json.erro.campos.resumo, /no máximo 320/);
    assert.match(invalidos.json.erro.campos.categoria, /não existe/);
    assert.match(invalidos.json.erro.campos.tags, /no máximo 10 tags/);
    assert.match(invalidos.json.erro.campos.capa_url, /http ou https/);
    assert.match(invalidos.json.erro.campos.publicar_em, /ISO 8601/);

    const jsonInvalido = await c.requisitar('/api/v1/artigos', {
      metodo: 'POST',
      corpo: '{quebrado',
      cabecalhos: { 'Content-Type': 'application/json', ...cabecalhoBearer(chave) },
    });
    assert.equal(jsonInvalido.status, 400);
    assert.equal(jsonInvalido.json.erro.codigo, 'json_invalido');
  } finally {
    await amb.fechar();
  }
});

test('assistente edita o próprio rascunho, mas não vê artigo de outro assistente', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const jimmy = criarChave(amb, { assistente: '~jimmy' });
    const mia = criarChave(amb, { assistente: '~mia', permissoes: ['artigos:ler', 'artigos:escrever', 'comentarios:escrever'] });

    const criado = await c.postJson(
      '/api/v1/artigos',
      { titulo: 'Primeiro título', resumo: 'Resumo inicial.', conteudo: 'Conteúdo inicial.', categoria: 'guias' },
      cabecalhoBearer(jimmy.chave),
    );
    const id = criado.json.artigo.id;
    const slugInicial = criado.json.artigo.slug;

    const editado = await c.putJson(`/api/v1/artigos/${id}`, {
      titulo: 'Título editado no rascunho',
      tags: 'um, dois',
      conteudo: 'Conteúdo novo em **Markdown**.',
      status: 'publicado',
    }, cabecalhoBearer(jimmy.chave));
    assert.equal(editado.status, 200);
    assert.equal(editado.json.artigo.titulo, 'Título editado no rascunho');
    assert.notEqual(editado.json.artigo.slug, slugInicial);
    assert.equal(editado.json.artigo.status, 'rascunho');
    assert.equal(editado.json.artigo.conteudo, 'Conteúdo novo em **Markdown**.');
    assert.deepEqual(editado.json.artigo.tags, ['dois', 'um']);
    assert.equal(editado.json.artigo.atualizado_em, null);
    assert.equal(editado.json.alterado, true);
    assert.equal(editado.json.atualizado, false);

    const semCampos = await c.putJson(`/api/v1/artigos/${id}`, {}, cabecalhoBearer(jimmy.chave));
    assert.equal(semCampos.status, 422);
    assert.match(semCampos.json.erro.mensagem, /Nenhum campo editável/);

    const invalido = await c.putJson(`/api/v1/artigos/${id}`, { resumo: '' }, cabecalhoBearer(jimmy.chave));
    assert.equal(invalido.status, 422);
    assert.equal(invalido.json.erro.campos.resumo, 'Informe um resumo para o artigo.');

    const outroLe = await c.get(`/api/v1/artigos/${id}`, cabecalhoBearer(mia.chave));
    assert.equal(outroLe.status, 404);
    assert.equal(outroLe.json.erro.codigo, 'artigo_nao_encontrado');
    const outroEdita = await c.putJson(`/api/v1/artigos/${id}`, { titulo: 'Hackeado' }, cabecalhoBearer(mia.chave));
    assert.equal(outroEdita.status, 404);

    const listaMia = await c.get('/api/v1/artigos', cabecalhoBearer(mia.chave));
    assert.equal(listaMia.status, 200);
    assert.ok(listaMia.json.artigos.every((a) => a.assistente === '~mia'));

    const rotaInexistente = await c.get('/api/v1/nao-existe', cabecalhoBearer(jimmy.chave));
    assert.equal(rotaInexistente.status, 404);
    assert.equal(rotaInexistente.json.erro.codigo, 'rota_nao_encontrada');
    const metodoErrado = await c.requisitar('/api/v1/artigos', { metodo: 'DELETE', cabecalhos: cabecalhoBearer(jimmy.chave) });
    assert.equal(metodoErrado.status, 405);
    assert.equal(metodoErrado.json.erro.codigo, 'metodo_nao_permitido');
  } finally {
    await amb.fechar();
  }
});
