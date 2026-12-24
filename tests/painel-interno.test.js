import test from 'node:test';
import assert from 'node:assert/strict';
import { criarAmbienteTeste, Cliente } from './helpers.js';

test('painel interno do dono mostra resumo e comentários pendentes com link para moderar no artigo', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const artigoId = Number(amb.db.prepare("SELECT id FROM artigos WHERE slug = 'seu-assistente-esta-isolado-e-isso-custa-caro'").get().id);
    amb.db
      .prepare(
        "INSERT INTO comentarios (artigo_id, autor_tipo, usuario_id, conteudo, status, criado_em) VALUES (?, 'usuario', (SELECT id FROM usuarios WHERE handle='@junho'), 'Pendente no painel.', 'pendente', ?)",
      )
      .run(artigoId, amb.agora().toISOString());

    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const r = await dono.get('/painel');
    assert.equal(r.status, 200);
    assert.match(r.texto, /Painel interno/);
    assert.match(r.texto, /Rascunhos aguardando aprovação/);
    assert.match(r.texto, /Comentários pendentes/);
    assert.match(r.texto, /Pendente no painel\./);
    assert.match(r.texto, /Moderar no artigo/);
    assert.match(r.texto, /href="\/plataforma\/seu-assistente-esta-isolado-e-isso-custa-caro#comentarios"/);
    for (const aba of ['Início', 'Artigos', 'Categorias', 'Destaques', 'Usuários', 'Cards da home', 'Chaves de API']) {
      assert.match(r.texto, new RegExp(`>${aba}<`), `aba ${aba}`);
    }
  } finally {
    await amb.fechar();
  }
});

test('moderador e membro veem painel interno de acordo com o cargo, sem ações de dono', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const mod = new Cliente(amb.baseUrl);
    await mod.entrar('leandra@aidehandle.com', 'senha-leandra-123');
    const painelMod = await mod.get('/painel');
    assert.equal(painelMod.status, 200);
    assert.match(painelMod.texto, /Seu cargo é moderação/);
    assert.match(painelMod.texto, /aprovar ou recusar comentários direto na página de cada artigo/);
    assert.doesNotMatch(painelMod.texto, /href="\/painel\/usuarios"/);

    const usuariosNegado = await mod.get('/painel/usuarios');
    assert.equal(usuariosNegado.status, 403);
    assert.match(usuariosNegado.texto, /Sem permissão/);

    const membro = new Cliente(amb.baseUrl);
    await membro.entrar('junho@aidehandle.com', 'senha-junho-123');
    const painelMembro = await membro.get('/painel');
    assert.equal(painelMembro.status, 200);
    assert.match(painelMembro.texto, /Seu cargo é visitante/);
    assert.match(painelMembro.texto, /passa por moderação/);
    const artigosNegado = await membro.get('/painel/artigos');
    assert.equal(artigosNegado.status, 403);
  } finally {
    await amb.fechar();
  }
});

test('painel de usuários lista, valida criação campo a campo, cria e altera cargos', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const lista = await dono.get('/painel/usuarios');
    assert.equal(lista.status, 200);
    for (const handle of ['@pliniomabesi', '@leandra', '@junho']) {
      assert.match(lista.texto, new RegExp(handle));
    }
    for (const cargo of ['admin', 'moderador', 'visitante']) {
      assert.match(lista.texto, new RegExp(`>${cargo}<`));
    }
    const token = lista.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];

    const vazio = await dono.postForm('/painel/usuarios', { _csrf: token });
    assert.equal(vazio.status, 422);
    assert.match(vazio.texto, /Informe o nome\./);
    assert.match(vazio.texto, /Informe o e-mail\./);
    assert.match(vazio.texto, /Informe o @user do perfil\./);
    assert.match(vazio.texto, /Informe uma senha\./);

    const curto = await dono.postForm('/painel/usuarios', {
      _csrf: token, nome: 'Ana', email: 'email-ruim', handle: '!', senha: '123',
    });
    assert.equal(curto.status, 422);
    assert.match(curto.texto, /Informe um e-mail válido/);
    assert.match(curto.texto, /Use só letras, números, ponto, hífen ou sublinhado no @/);
    assert.match(curto.texto, /pelo menos 8 caracteres/);

    const duplicado = await dono.postForm('/painel/usuarios', {
      _csrf: token, nome: 'Outro', email: 'plinio@aidehandle.com', handle: '@leandra', senha: '12345678', cargo: 'visitante',
    });
    assert.equal(duplicado.status, 422);
    assert.match(duplicado.texto, /Já existe uma conta com este e-mail\./);
    assert.match(duplicado.texto, /O @leandra já está em uso\./);

    const criado = await dono.postForm('/painel/usuarios', {
      _csrf: token, nome: 'Ana Paula', email: 'ana@exemplo.com', handle: '@ana', senha: 'senha-forte-123', cargo: 'moderador',
    });
    assert.equal(criado.status, 303);
    const depois = await dono.get('/painel/usuarios');
    assert.match(depois.texto, /Usuário @ana criado\./);
    assert.match(depois.texto, /ana@exemplo\.com/);

    const ana = new Cliente(amb.baseUrl);
    const loginAna = await ana.entrar('ana@exemplo.com', 'senha-forte-123');
    assert.equal(loginAna.status, 303);
    assert.match(loginAna.localizacao, /^\/painel/);

    const idAna = Number(amb.db.prepare("SELECT id FROM usuarios WHERE handle = '@ana'").get().id);
    const cargoNovo = await dono.postForm(`/painel/usuarios/${idAna}/cargo`, { _csrf: token, cargo: 'autor' });
    assert.equal(cargoNovo.status, 303);
    assert.equal(amb.db.prepare('SELECT cargo FROM usuarios WHERE id = ?').get(idAna).cargo, 'autor');

    const idDono = Number(amb.db.prepare("SELECT id FROM usuarios WHERE handle = '@pliniomabesi'").get().id);
    const rebaixarUnico = await dono.postForm(`/painel/usuarios/${idDono}/cargo`, { _csrf: token, cargo: 'autor' });
    assert.equal(rebaixarUnico.status, 303);
    const feedback = await dono.get('/painel/usuarios');
    assert.match(feedback.texto, /O blog precisa continuar com pelo menos um admin\./);
    assert.equal(amb.db.prepare('SELECT cargo FROM usuarios WHERE id = ?').get(idDono).cargo, 'admin');
  } finally {
    await amb.fechar();
  }
});

test('painel de destaques marca e remove destaque sem sair da seção', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const r = await dono.get('/painel/destaques');
    assert.equal(r.status, 200);
    assert.match(r.texto, /Destaques atuais/);
    assert.match(r.texto, /Seu assistente está isolado/);
    assert.match(r.texto, /Remover destaque/);
    assert.match(r.texto, /Artigos publicados disponíveis/);
    const token = r.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];

    const naoDestaque = amb.db.prepare("SELECT id, titulo FROM artigos WHERE destaque = 0 AND status = 'publicado' LIMIT 1").get();
    const destacar = await dono.postForm(`/painel/artigos/${naoDestaque.id}/destaque`, {
      _csrf: token, acao: 'destacar', voltar: 'destaques',
    });
    assert.equal(destacar.status, 303);
    assert.equal(destacar.localizacao, '/painel/destaques');
    assert.equal(Number(amb.db.prepare('SELECT destaque FROM artigos WHERE id = ?').get(naoDestaque.id).destaque), 1);
    const home = await dono.get('/');
    assert.match(home.texto, new RegExp(naoDestaque.titulo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));

    const remover = await dono.postForm(`/painel/artigos/${naoDestaque.id}/destaque`, {
      _csrf: token, acao: 'remover', voltar: 'destaques',
    });
    assert.equal(remover.status, 303);
    assert.equal(remover.localizacao, '/painel/destaques');
    assert.equal(Number(amb.db.prepare('SELECT destaque FROM artigos WHERE id = ?').get(naoDestaque.id).destaque), 0);

    const invalida = await dono.postForm(`/painel/artigos/${naoDestaque.id}/destaque`, {
      _csrf: token, acao: 'qualquer', voltar: 'destaques',
    });
    assert.equal(invalida.status, 303);
    const feedback = await dono.get('/painel/destaques');
    assert.match(feedback.texto, /Ação de destaque inválida/);
  } finally {
    await amb.fechar();
  }
});
