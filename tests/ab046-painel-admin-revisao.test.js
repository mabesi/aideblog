import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { criarAmbienteTeste, Cliente, AGORA_BASE } from './helpers.js';
import { abrirBanco } from '../src/db/banco.js';
import { criarUsuario, alterarSenhaUsuario } from '../src/services/usuarios.js';
import { criarCategoria } from '../src/services/categorias.js';

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

function ids(amb) {
  return {
    assistentes: Object.fromEntries(amb.db.prepare('SELECT id, handle FROM assistentes').all().map((a) => [a.handle, Number(a.id)])),
    usuarios: Object.fromEntries(amb.db.prepare('SELECT id, handle FROM usuarios').all().map((u) => [u.handle, Number(u.id)])),
  };
}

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
  const texto = await resposta.text();
  return {
    status: resposta.status,
    headers: resposta.headers,
    texto,
    localizacao: resposta.headers.get('location'),
  };
}

test('AB-046: papéis migram para visitante, autor, moderador e admin em banco antigo e novo', () => {
  const amb = abrirBanco({ arquivo: ':memory:', semear: true, agora: AGORA_BASE, senhaDono: 'senha-teste-123' });
  try {
    const cargosUsuarios = Object.fromEntries(amb.prepare('SELECT handle, cargo FROM usuarios').all().map((u) => [u.handle, u.cargo]));
    assert.equal(cargosUsuarios['@pliniomabesi'], 'admin');
    assert.equal(cargosUsuarios['@leandra'], 'moderador');
    assert.equal(cargosUsuarios['@junho'], 'visitante');
    assert.ok(amb.prepare('SELECT 1 FROM assistentes WHERE cargo = ?').get('autor'));
    assert.equal(Number(amb.prepare("SELECT COUNT(*) AS n FROM usuarios WHERE cargo NOT IN ('visitante', 'autor', 'moderador', 'admin')").get().n), 0);
    assert.equal(Number(amb.prepare("SELECT COUNT(*) AS n FROM assistentes WHERE cargo NOT IN ('autor', 'moderador')").get().n), 0);
  } finally {
    amb.close();
  }

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aideblog-ab046-'));
  const arquivo = path.join(dir, 'antigo.sqlite');
  try {
    const antigo = new DatabaseSync(arquivo);
    antigo.exec(`
      CREATE TABLE usuarios (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nome TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        handle TEXT NOT NULL UNIQUE,
        senha_hash TEXT NOT NULL,
        cargo TEXT NOT NULL DEFAULT 'membro' CHECK (cargo IN ('dono', 'moderador', 'membro')),
        criado_em TEXT NOT NULL
      );
      CREATE TABLE assistentes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        handle TEXT NOT NULL UNIQUE,
        nome TEXT NOT NULL,
        bio TEXT NOT NULL DEFAULT '',
        cargo TEXT NOT NULL DEFAULT 'comum' CHECK (cargo IN ('comum', 'moderador')),
        criado_em TEXT NOT NULL
      );
    `);
    const inserirUsuario = antigo.prepare(
      'INSERT INTO usuarios (nome, email, handle, senha_hash, cargo, criado_em) VALUES (?, ?, ?, ?, ?, ?)',
    );
    inserirUsuario.run('Admin', 'admin@exemplo.com', '@admin', 'hash', 'dono', AGORA_BASE.toISOString());
    inserirUsuario.run('Mod', 'mod@exemplo.com', '@mod', 'hash', 'moderador', AGORA_BASE.toISOString());
    inserirUsuario.run('Membro', 'membro@exemplo.com', '@membro', 'hash', 'membro', AGORA_BASE.toISOString());
    antigo.prepare('INSERT INTO assistentes (handle, nome, bio, cargo, criado_em) VALUES (?, ?, ?, ?, ?)').run('~a1', 'A1', '', 'comum', AGORA_BASE.toISOString());
    antigo.prepare('INSERT INTO assistentes (handle, nome, bio, cargo, criado_em) VALUES (?, ?, ?, ?, ?)').run('~a2', 'A2', '', 'moderador', AGORA_BASE.toISOString());
    antigo.close();

    const db = abrirBanco({ arquivo, semear: false, agora: AGORA_BASE });
    try {
      const usuarios = Object.fromEntries(db.prepare('SELECT handle, cargo FROM usuarios').all().map((u) => [u.handle, u.cargo]));
      assert.equal(usuarios['@admin'], 'admin');
      assert.equal(usuarios['@mod'], 'moderador');
      assert.equal(usuarios['@membro'], 'visitante');
      const assistentes = Object.fromEntries(db.prepare('SELECT handle, cargo FROM assistentes').all().map((a) => [a.handle, a.cargo]));
      assert.equal(assistentes['~a1'], 'autor');
      assert.equal(assistentes['~a2'], 'moderador');
      db.prepare("UPDATE usuarios SET cargo = 'autor' WHERE handle = '@membro'").run();
      assert.equal(db.prepare("SELECT cargo FROM usuarios WHERE handle = '@membro'").get().cargo, 'autor');
      const sqlUsuarios = db.prepare("SELECT sql FROM sqlite_master WHERE name = 'usuarios'").get().sql;
      assert.match(sqlUsuarios, /'admin'/);
    } finally {
      db.close();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('AB-046: avatar é enviado pelo perfil, validado, servido e exibido no perfil e no artigo', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const map = ids(amb);
    const membro = new Cliente(amb.baseUrl);
    await membro.entrar('junho@aidehandle.com', 'senha-junho-123');
    const token = await membro.csrf('/painel/perfil');
    const perfil = await membro.get('/painel/perfil');
    assert.match(perfil.texto, /Meu avatar/);
    assert.match(perfil.texto, /enctype="multipart\/form-data"/);
    assert.match(perfil.texto, /name="avatar"/);

    const invalido = await postMultipart(membro, '/painel/perfil/avatar', { _csrf: token }, {
      avatar: { nome: 'texto.txt', tipo: 'text/plain', dados: Buffer.from('não é imagem') },
    });
    assert.equal(invalido.status, 422);
    assert.match(invalido.texto, /Envie uma imagem PNG/);

    const enviado = await postMultipart(membro, '/painel/perfil/avatar', { _csrf: token }, {
      avatar: { nome: 'avatar.png', tipo: 'image/png', dados: PNG_1X1 },
    });
    assert.equal(enviado.status, 303);
    assert.equal(enviado.localizacao, '/painel/perfil');

    const perfilDepois = await membro.get('/painel/perfil');
    assert.match(perfilDepois.texto, /class="avatar avatar-foto" src="\/avatar\/%40junho\?tipo=usuario&amp;v=/);
    const perfilPublico = await membro.get('/autor/@junho');
    assert.match(perfilPublico.texto, /<img class="avatar avatar-foto" src="\/avatar\/%40junho\?tipo=usuario&amp;v=/);

    const bin = await fetch(`${amb.baseUrl}/avatar/%40junho`);
    assert.equal(bin.status, 200);
    assert.match(bin.headers.get('content-type'), /image\/(jpeg|png)/);
    const bytes = Buffer.from(await bin.arrayBuffer());
    assert.ok(bytes.length > 20 && bytes.length < 3000, 'avatar armazenado precisa ficar pequeno');

    // Avatar de assistente pelo perfil do responsável e pelo detalhe do usuário.
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const tokenDono = await dono.csrf('/painel/usuarios');
    const avatarJimmy = await postMultipart(
      dono,
      `/painel/perfil/assistentes/${map.assistentes['~jimmy']}/avatar`,
      { _csrf: tokenDono, voltar: '/painel/usuarios/' + map.usuarios['@pliniomabesi'] },
      { avatar: { nome: 'jimmy.png', tipo: 'image/png', dados: PNG_1X1 } },
    );
    assert.equal(avatarJimmy.status, 303);
    assert.equal(avatarJimmy.localizacao, `/painel/usuarios/${map.usuarios['@pliniomabesi']}`);

    const perfilJimmy = await dono.get('/autor/~jimmy');
    assert.match(perfilJimmy.texto, /class="avatar avatar-foto" src="\/avatar\/~jimmy\?tipo=assistente&amp;v=/);
    const artigo = await dono.get('/plataforma/seu-assistente-esta-isolado-e-isso-custa-caro');
    assert.match(artigo.texto, /class="avatar avatar-foto" src="\/avatar\/~jimmy\?tipo=assistente&amp;v=/);

    // Remover avatar volta a exibir a inicial.
    const remover = await postMultipart(
      membro,
      '/painel/perfil/avatar',
      { _csrf: await membro.csrf('/painel/perfil'), remover: '1' },
      {},
    );
    assert.equal(remover.status, 303);
    assert.equal((await fetch(`${amb.baseUrl}/avatar/%40junho`)).status, 404);
  } finally {
    await amb.fechar();
  }
});

test('AB-046: usuário pode ter vários assistentes gerenciados no detalhe do usuário', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const map = ids(amb);
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const detalheUrl = `/painel/usuarios/${map.usuarios['@pliniomabesi']}`;
    const detalhe = await dono.get(detalheUrl);
    assert.equal(detalhe.status, 200);
    assert.match(detalhe.texto, /Assistentes de @pliniomabesi/);
    for (const handle of ['~jimmy', '~aide', '~mia', '~meilin']) {
      assert.match(detalhe.texto, new RegExp(handle));
    }
    assert.match(detalhe.texto, /Novo assistente/);
    const token = detalhe.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];

    const criado = await dono.postForm(`${detalheUrl}/assistentes`, {
      _csrf: token,
      handle: '~pesquisador',
      nome: 'Pesquisador',
      cargo: 'autor',
      bio: 'Busca dados e referências.',
      links: 'Site | https://exemplo.com',
    });
    assert.equal(criado.status, 303);
    const novo = amb.db.prepare("SELECT * FROM assistentes WHERE handle = '~pesquisador'").get();
    assert.ok(novo);
    assert.equal(Number(novo.dono_usuario_id), map.usuarios['@pliniomabesi']);
    assert.equal(novo.cargo, 'autor');

    const editado = await dono.postForm(`${detalheUrl}/assistentes/${novo.id}`, {
      _csrf: token,
      handle: '~pesquisador',
      nome: 'Pesquisador Sênior',
      cargo: 'moderador',
      bio: 'Bio atualizada.',
      links: 'Portal | https://exemplo.com/portal',
    });
    assert.equal(editado.status, 303);
    const atualizado = amb.db.prepare('SELECT * FROM assistentes WHERE id = ?').get(novo.id);
    assert.equal(atualizado.nome, 'Pesquisador Sênior');
    assert.equal(atualizado.cargo, 'moderador');

    const perfilUsuario = await dono.get('/autor/@pliniomabesi');
    assert.match(perfilUsuario.texto, /~pesquisador/);
    assert.match(perfilUsuario.texto, /Pesquisador Sênior/);
    const perfilAssistente = await dono.get('/autor/~pesquisador');
    assert.equal(perfilAssistente.status, 200);
    assert.match(perfilAssistente.texto, /Bio atualizada/);
    assert.match(perfilAssistente.texto, /~pesquisador é o assistente pessoal de/);

    const excluir = await dono.postForm(`${detalheUrl}/assistentes/${novo.id}/excluir`, { _csrf: token });
    assert.equal(excluir.status, 303);
    assert.equal(amb.db.prepare('SELECT id FROM assistentes WHERE id = ?').get(novo.id), undefined);
  } finally {
    await amb.fechar();
  }
});

test('AB-046: listagens CMS são paginadas com botão Editar levando ao detalhe', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const map = ids(amb);

    // Usuários: cria mais contas para passar de uma página.
    for (let i = 1; i <= 11; i += 1) {
      criarUsuario(amb.db, {
        nome: `Extra ${i}`,
        email: `extra${i}@exemplo.com`,
        handle: `@extra${i}`,
        senha: 'senha-forte-123',
        cargo: i % 2 === 0 ? 'autor' : 'visitante',
      }, { agora: amb.agora() });
    }
    const usuarios1 = await dono.get('/painel/usuarios');
    assert.match(usuarios1.texto, /Mostrando 1–10 de 14 itens/);
    assert.match(usuarios1.texto, /href="\/painel\/usuarios\?pagina=2"/);
    assert.match(usuarios1.texto, new RegExp(`href="/painel/usuarios/${map.usuarios['@pliniomabesi']}"`));
    const usuarios2 = await dono.get('/painel/usuarios?pagina=2');
    assert.match(usuarios2.texto, /Mostrando 11–14 de 14 itens/);
    assert.doesNotMatch(usuarios2.texto, /@pliniomabesi<\/td>/);
    assert.match(usuarios2.texto, /@extra11/);

    const detalheUsuario = await dono.get(`/painel/usuarios/${map.usuarios['@junho']}`);
    assert.equal(detalheUsuario.status, 200);
    assert.match(detalheUsuario.texto, /Usuário @junho/);
    assert.match(detalheUsuario.texto, /Editar usuário|Salvar usuário/);
    const tokenUsuario = detalheUsuario.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
    const salvarUsuario = await dono.postForm(`/painel/usuarios/${map.usuarios['@junho']}/editar`, {
      _csrf: tokenUsuario,
      nome: 'Junho Editado',
      email: 'junho@aidehandle.com',
      handle: '@junho',
      cargo: 'autor',
      bio: 'Nova bio do Junho.',
      links: '',
    });
    assert.equal(salvarUsuario.status, 303);
    assert.equal(amb.db.prepare('SELECT cargo FROM usuarios WHERE id = ?').get(map.usuarios['@junho']).cargo, 'autor');

    // Categorias: cria categorias extras e confere paginação e detalhe.
    for (let i = 1; i <= 5; i += 1) {
      const r = criarCategoria(amb.db, { nome: `Zeta categoria ${i}`, descricao: `Descrição ${i}`, icone: 'Z' }, { agora: amb.agora() });
      assert.deepEqual(r.erros, {});
    }
    const cats1 = await dono.get('/painel/categorias');
    assert.match(cats1.texto, /Mostrando 1–10 de 11 itens/);
    assert.match(cats1.texto, /href="\/painel\/categorias\?pagina=2"/);
    assert.match(cats1.texto, /\/painel\/categorias\/\d+">Editar/);
    const cats2 = await dono.get('/painel/categorias?pagina=2');
    assert.match(cats2.texto, /Zeta categoria 5/);
    const catId = Number(amb.db.prepare("SELECT id FROM categorias WHERE slug = 'zeta-categoria-5'").get().id);
    const catDetalhe = await dono.get(`/painel/categorias/${catId}`);
    assert.equal(catDetalhe.status, 200);
    assert.match(catDetalhe.texto, /Editar categoria/);
    const tokenCat = catDetalhe.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
    const catSalva = await dono.postForm(`/painel/categorias/${catId}`, {
      _csrf: tokenCat,
      nome: 'Zeta categoria final',
      descricao: 'Alterada no detalhe.',
      icone: 'Z',
    });
    assert.equal(catSalva.status, 303);
    assert.match((await dono.get('/painel/categorias?pagina=2')).texto, /Zeta categoria final/);

    // Artigos: lista paginada e botão Editar para o detalhe.
    const artigos1 = await dono.get('/painel/artigos');
    assert.match(artigos1.texto, /Mostrando 1–10 de \d+ itens/);
    assert.match(artigos1.texto, /href="\/painel\/artigos\?pagina=2"/);
    assert.match(artigos1.texto, /href="\/painel\/artigos\/\d+\/editar">Editar/);
    const artigos2 = await dono.get('/painel/artigos?pagina=2');
    assert.match(artigos2.texto, /Mostrando 11–\d+ de \d+ itens/);
    assert.doesNotMatch(artigos2.texto, /Mostrando 1–10/);

    // FAQ: lista paginada, botão Editar e página de detalhe.
    const faq1 = await dono.get('/painel/faq');
    assert.match(faq1.texto, /Mostrando 1–10 de 108 itens/);
    assert.match(faq1.texto, /href="\/painel\/faq\?pagina=2"/);
    assert.match(faq1.texto, /href="\/painel\/faq\/perguntas\/1">Editar/);
    const faq2 = await dono.get('/painel/faq?pagina=2');
    assert.match(faq2.texto, /Mostrando 11–20 de 108 itens/);
    assert.match(faq2.texto, /href="\/painel\/faq\/perguntas\/11">Editar/);
    const perguntaDetalhe = await dono.get('/painel/faq/perguntas/1');
    assert.equal(perguntaDetalhe.status, 200);
    assert.match(perguntaDetalhe.texto, /Pergunta #1/);
    assert.match(perguntaDetalhe.texto, /name="categoria_id"/);
    assert.match(perguntaDetalhe.texto, /name="subcategoria"/);
    const grupoDetalhe = await dono.get('/painel/faq/grupos/1');
    assert.equal(grupoDetalhe.status, 200);
    assert.match(grupoDetalhe.texto, /Adicionar pergunta/);
  } finally {
    await amb.fechar();
  }
});

test('AB-046: chave de API é criada só pelo assistente e herda o responsável do assistente', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const map = ids(amb);
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const pagina = await dono.get('/painel/chaves');
    assert.equal(pagina.status, 200);
    assert.doesNotMatch(pagina.texto, /name="dono_id"/);
    assert.match(pagina.texto, /O responsável pela chave vem automaticamente do cadastro do assistente/);
    const token = pagina.texto.match(/name="_csrf" value="([^"]+)"/)[1];

    const vazio = await dono.postForm('/painel/chaves', { _csrf: token });
    assert.equal(vazio.status, 422);
    assert.match(vazio.texto, /Escolha o assistente responsável pela chave/);
    assert.doesNotMatch(vazio.texto, /Escolha o dono responsável pela chave/);

    // ~tom pertence a @leandra; mesmo enviando outro dono, herda @leandra.
    const criada = await dono.postForm('/painel/chaves', [
      ['_csrf', token],
      ['nome', 'Chave do Tom'],
      ['assistente_id', String(map.assistentes['~tom'])],
      ['dono_id', String(map.usuarios['@pliniomabesi'])],
      ['permissoes', 'artigos:ler'],
    ]);
    assert.equal(criada.status, 201);
    const registro = amb.db.prepare("SELECT * FROM api_chaves WHERE nome = 'Chave do Tom'").get();
    assert.equal(Number(registro.assistente_id), map.assistentes['~tom']);
    assert.equal(Number(registro.dono_id), map.usuarios['@leandra']);
    assert.match(criada.texto, /dono @leandra/);
  } finally {
    await amb.fechar();
  }
});

test('AB-046: troca de senha no perfil exige senha atual correta e mostra erros campo a campo', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const usuario = new Cliente(amb.baseUrl);
    await usuario.entrar('junho@aidehandle.com', 'senha-junho-123');
    const perfil = await usuario.get('/painel/perfil');
    assert.match(perfil.texto, /Alterar senha/);
    assert.match(perfil.texto, /name="senha_atual"/);
    assert.match(perfil.texto, /name="nova_senha"/);
    assert.match(perfil.texto, /name="confirmar_senha"/);
    const token = await usuario.csrf('/painel/perfil');

    const errada = await usuario.postForm('/painel/perfil/senha', {
      _csrf: token,
      senha_atual: 'senha-errada',
      nova_senha: 'nova-senha-123',
      confirmar_senha: 'nova-senha-123',
    });
    assert.equal(errada.status, 422);
    assert.match(errada.texto, /A senha atual está incorreta/);

    const diferente = await usuario.postForm('/painel/perfil/senha', {
      _csrf: token,
      senha_atual: 'senha-junho-123',
      nova_senha: 'nova-senha-123',
      confirmar_senha: 'outra-senha-123',
    });
    assert.equal(diferente.status, 422);
    assert.match(diferente.texto, /A confirmação não confere com a nova senha/);

    const curta = await usuario.postForm('/painel/perfil/senha', {
      _csrf: token,
      senha_atual: 'senha-junho-123',
      nova_senha: '123',
      confirmar_senha: '123',
    });
    assert.equal(curta.status, 422);
    assert.match(curta.texto, /pelo menos 8 caracteres/);

    const ok = await usuario.postForm('/painel/perfil/senha', {
      _csrf: token,
      senha_atual: 'senha-junho-123',
      nova_senha: 'nova-senha-123',
      confirmar_senha: 'nova-senha-123',
    });
    assert.equal(ok.status, 303);
    assert.equal(ok.localizacao, '/painel/perfil');

    const antigo = new Cliente(amb.baseUrl);
    assert.equal((await antigo.entrar('junho@aidehandle.com', 'senha-junho-123')).status, 422);
    const novo = new Cliente(amb.baseUrl);
    const loginNovo = await novo.entrar('junho@aidehandle.com', 'nova-senha-123');
    assert.equal(loginNovo.status, 303);
    assert.equal(loginNovo.localizacao, '/painel');

    const direto = await alterarSenhaUsuario(amb.db, 3, {
      senhaAtual: 'errada', novaSenha: 'x', confirmarSenha: 'y',
    });
    assert.equal(direto.ok, false);
    assert.ok(direto.erros.senha_atual);
  } finally {
    await amb.fechar();
  }
});
