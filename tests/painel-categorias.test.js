import test from 'node:test';
import assert from 'node:assert/strict';
import { criarAmbienteTeste, Cliente } from './helpers.js';

test('login do dono cria sessão, mostra botão Painel e permite sair', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const homeAnon = await c.get('/');
    assert.match(homeAnon.texto, />Entrar</);
    assert.doesNotMatch(homeAnon.texto, /class="login painel-btn"/);

    const loginInvalido = await c.entrar('plinio@aidehandle.com', 'senha-errada');
    assert.equal(loginInvalido.status, 422);
    assert.match(loginInvalido.texto, /E-mail ou senha incorretos\./);

    const semCampos = await c.postForm('/entrar', { _csrf: await c.csrf('/entrar'), email: '', senha: '' });
    assert.equal(semCampos.status, 422);
    assert.match(semCampos.texto, /Informe o e-mail\./);
    assert.match(semCampos.texto, /Informe a senha\./);

    const login = await c.entrar('plinio@aidehandle.com', 'senha-teste-123');
    assert.equal(login.status, 303);
    assert.equal(login.localizacao, '/painel');
    const homeLogada = await c.get('/');
    assert.match(homeLogada.texto, /class="login painel-btn">Painel</);
    assert.match(homeLogada.texto, /action="\/sair"/);

    const painel = await c.get('/painel/categorias');
    assert.equal(painel.status, 200);
    assert.match(painel.texto, /Painel interno/);

    const sair = await c.postForm('/sair', { _csrf: await c.csrf('/painel/categorias') });
    assert.equal(sair.status, 303);
    assert.equal(sair.localizacao, '/');
    const depois = await c.get('/painel/categorias');
    assert.equal(depois.status, 303);
    assert.match(depois.localizacao, /^\/entrar\?proximo=/);
  } finally {
    await amb.fechar();
  }
});

test('painel de categorias: incluir, alterar, erro campo a campo, excluir e bloquear com artigos', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    await c.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const token = await c.csrf('/painel/categorias');

    const vazio = await c.postForm('/painel/categorias', { _csrf: token, nome: '', descricao: '', icone: '' });
    assert.equal(vazio.status, 422);
    assert.match(vazio.texto, /Informe o nome da categoria\./);

    const duplicada = await c.postForm('/painel/categorias', { _csrf: token, nome: 'Guias', descricao: '', icone: '' });
    assert.equal(duplicada.status, 422);
    assert.match(duplicada.texto, /Já existe uma categoria com este nome\./);

    const criada = await c.postForm('/painel/categorias', { _csrf: token, nome: 'Ferramentas', descricao: 'Dicas de ferramentas', icone: '⚙' });
    assert.equal(criada.status, 303);
    const lista = await c.get('/painel/categorias');
    assert.match(lista.texto, /Ferramentas/);
    assert.match(lista.texto, /\/categoria\/ferramentas/);
    const home = await c.get('/');
    assert.match(home.texto, /Ferramentas/);

    const idNova = Number(amb.db.prepare("SELECT id FROM categorias WHERE slug = 'ferramentas'").get().id);
    const editada = await c.postForm(`/painel/categorias/${idNova}`, { _csrf: token, nome: 'Ferramentas e Dicas', descricao: 'Outra descrição', icone: '🛠' });
    assert.equal(editada.status, 303);
    const aposEditar = await c.get('/painel/categorias');
    assert.match(aposEditar.texto, /Ferramentas e Dicas/);
    assert.match(aposEditar.texto, /\/categoria\/ferramentas-e-dicas/);

    const catGuia = amb.db.prepare("SELECT id FROM categorias WHERE slug = 'guias'").get();
    const bloquear = await c.postForm(`/painel/categorias/${catGuia.id}/excluir`, { _csrf: token });
    assert.equal(bloquear.status, 303);
    const feedback = await c.get('/painel/categorias');
    assert.match(feedback.texto, /tem \d+ artigos?\. Mova ou exclua esses artigos antes de excluir a categoria\./);

    const excluir = await c.postForm(`/painel/categorias/${idNova}/excluir`, { _csrf: token });
    assert.equal(excluir.status, 303);
    const final = await c.get('/painel/categorias');
    assert.match(final.texto, /Categoria “Ferramentas e Dicas” excluída\./);
    assert.doesNotMatch(final.texto, /\/categoria\/ferramentas-e-dicas/);
  } finally {
    await amb.fechar();
  }
});

test('cards da home podem ser desligados no painel e somem da home', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    await c.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const token = await c.csrf('/painel/cards');

    const resposta = await c.postForm('/painel/cards', [
      ['_csrf', token],
      ['cards', 'conectar'],
      ['cards', 'menu'],
      ['cards', 'recentes'],
      ['cards', 'populares'],
      ['cards', 'categorias'],
      ['cards', 'arquivo'],
    ]);
    assert.equal(resposta.status, 303);
    const home = await c.get('/');
    assert.match(home.texto, /data-card="conectar"/);
    assert.doesNotMatch(home.texto, /data-card="tags"/);
    assert.match(home.texto, /Cards da home atualizados/);

    const painel = await c.get('/painel/cards');
    assert.match(painel.texto, /name="cards" value="tags"/);
    assert.doesNotMatch(painel.texto, /name="cards" value="tags" checked/);
  } finally {
    await amb.fechar();
  }
});

test('painel exige login de dono e csrf', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const anon = new Cliente(amb.baseUrl);
    const r = await anon.get('/painel/categorias');
    assert.equal(r.status, 303);
    assert.match(r.localizacao, /^\/entrar/);

    const moderador = new Cliente(amb.baseUrl);
    const loginMod = await moderador.entrar('leandra@aidehandle.com', 'senha-leandra-123');
    assert.equal(loginMod.status, 303);
    const negado = await moderador.get('/painel/categorias');
    assert.equal(negado.status, 403);
    assert.match(negado.texto, /Sem permissão/);

    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const token = await dono.csrf('/painel/categorias');
    const semToken = await dono.postForm('/painel/categorias', { nome: 'Sem Csrf' });
    assert.equal(semToken.status, 403);
    const comToken = await dono.postForm('/painel/categorias', { _csrf: token, nome: 'Nova Categoria', descricao: 'ok' });
    assert.equal(comToken.status, 303);
  } finally {
    await amb.fechar();
  }
});
