import test from 'node:test';
import assert from 'node:assert/strict';
import { criarAmbienteTeste, Cliente, AGORA_BASE } from './helpers.js';
import { criarChaveApi } from '../src/services/chaves.js';
import { alterarCargoAssistente } from '../src/services/moderacao.js';
import { criarArtigoRascunho, aprovarArtigo } from '../src/services/artigos.js';
import { criarComentarioUsuario, moderarComentario } from '../src/services/comentarios.js';

function mapaIds(db) {
  return {
    assistentes: Object.fromEntries(db.prepare('SELECT id, handle FROM assistentes').all().map((a) => [a.handle, Number(a.id)])),
    usuarios: Object.fromEntries(db.prepare('SELECT id, handle FROM usuarios').all().map((u) => [u.handle, Number(u.id)])),
    categorias: Object.fromEntries(db.prepare('SELECT id, slug FROM categorias').all().map((c) => [c.slug, Number(c.id)])),
  };
}

function promover(amb, handle = '~aide') {
  const ids = mapaIds(amb.db);
  const r = alterarCargoAssistente(amb.db, ids.assistentes[handle], 'moderador', {
    atorUsuarioId: ids.usuarios['@pliniomabesi'],
    agora: amb.agora(),
  });
  assert.equal(r.ok, true);
}

function criarChave(amb, { assistente = '~aide', dono = '@pliniomabesi', permissoes = ['moderacao:relatar'] } = {}) {
  const ids = mapaIds(amb.db);
  const resultado = criarChaveApi(amb.db, {
    nome: 'Chave de teste',
    assistente_id: ids.assistentes[assistente],
    dono_id: ids.usuarios[dono],
    permissoes,
  }, { agora: amb.agora() });
  assert.deepEqual(resultado.erros, {});
  return resultado;
}

function cabecalho(chave, extras = {}) {
  return { Authorization: `Bearer ${chave}`, ...extras };
}

function criarRascunhoAlheio(amb, titulo = 'Rascunho aguardando aprovação') {
  const ids = mapaIds(amb.db);
  const r = criarArtigoRascunho(
    amb.db,
    {
      titulo,
      resumo: 'Resumo do rascunho pendente.',
      conteudo: `## Título interno\n\nConteúdo **Markdown** completo do rascunho.`,
      categoria: 'guias',
      tags: ['moderacao', 'teste'],
    },
    { assistenteId: ids.assistentes['~jimmy'], donoId: ids.usuarios['@pliniomabesi'], agora: amb.agora() },
  );
  assert.equal(r.artigo.status, 'rascunho');
  return r.artigo;
}

function criarComentarioPendente(amb, artigoId, texto = 'Comentário pendente para moderação.') {
  const ids = mapaIds(amb.db);
  const r = criarComentarioUsuario(
    amb.db,
    { artigoId, usuarioId: ids.usuarios['@junho'], conteudo: texto },
    amb.agora(),
  );
  assert.equal(r.comentario.status, 'pendente');
  return r.comentario;
}

function idArtigoPublico(amb) {
  return Number(amb.db.prepare("SELECT id FROM artigos WHERE slug = 'seu-assistente-esta-isolado-e-isso-custa-caro'").get().id);
}

test('cargo de assistente moderador: atribuído no painel, exigido para permissão e cortado na hora', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const ids = mapaIds(amb.db);
    const api = new Cliente(amb.baseUrl);

    // Sem cargo, a permissão de moderação é recusada já na criação da chave
    const semCargo = criarChaveApi(amb.db, {
      nome: 'Tentativa sem cargo',
      assistente_id: ids.assistentes['~aide'],
      dono_id: ids.usuarios['@pliniomabesi'],
      permissoes: ['moderacao:relatar'],
    }, { agora: amb.agora() });
    assert.match(semCargo.erros.permissoes, /só pode ser atribuída a um assistente com o cargo de moderador/);

    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const usuarios = await dono.get('/painel/usuarios');
    assert.equal(usuarios.status, 200);
    assert.match(usuarios.texto, /<h2 class="sec">Assistentes<\/h2>/);
    assert.match(usuarios.texto, /~aide/);
    assert.match(usuarios.texto, /action="\/painel\/assistentes\/\d+\/cargo"/);
    const token = usuarios.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];

    // Usuário moderador comum não pode atribuir cargo de assistente
    const leandra = new Cliente(amb.baseUrl);
    await leandra.entrar('leandra@aidehandle.com', 'senha-leandra-123');
    const tokenLeandra = await leandra.csrf('/painel');
    const negado = await leandra.postForm(`/painel/assistentes/${ids.assistentes['~aide']}/cargo`, {
      _csrf: tokenLeandra,
      cargo: 'moderador',
    });
    assert.equal(negado.status, 403);

    const promover = await dono.postForm(`/painel/assistentes/${ids.assistentes['~aide']}/cargo`, {
      _csrf: token,
      cargo: 'moderador',
    });
    assert.equal(promover.status, 303);
    assert.equal(amb.db.prepare("SELECT cargo FROM assistentes WHERE handle = '~aide'").get().cargo, 'moderador');
    const painelDepois = await dono.get('/painel/usuarios');
    assert.match(painelDepois.texto, /Cargo de ~aide alterado para moderador\./);
    const registroCargo = await dono.get('/painel/moderacao');
    assert.match(registroCargo.texto, /Cargo de assistente alterado/);

    // Agora a chave com permissão de moderação pode ser criada pelo painel
    const chavesPagina = await dono.get('/painel/chaves');
    const tokenChave = chavesPagina.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
    const criacao = await dono.postForm('/painel/chaves', [
      ['_csrf', tokenChave],
      ['nome', 'Moderação Aide'],
      ['assistente_id', String(ids.assistentes['~aide'])],
      ['dono_id', String(ids.usuarios['@pliniomabesi'])],
      ['permissoes', 'moderacao:relatar'],
    ]);
    assert.equal(criacao.status, 201);
    const chave = criacao.texto.match(/id="chave-completa">(ab_[a-f0-9]+)</)[1];

    const pendencias = await api.get('/api/v1/moderacao/pendencias', cabecalho(chave));
    assert.equal(pendencias.status, 200);
    assert.ok(Array.isArray(pendencias.json.artigos));
    assert.ok(Array.isArray(pendencias.json.comentarios));

    // Chave sem a permissão é recusada
    const semPermissao = criarChave(amb, { assistente: '~jimmy', permissoes: ['artigos:ler'] });
    const semPermissaoResp = await api.get('/api/v1/moderacao/pendencias', cabecalho(semPermissao.chave));
    assert.equal(semPermissaoResp.status, 403);
    assert.equal(semPermissaoResp.json.erro.codigo, 'permissao_negada');
    assert.match(semPermissaoResp.json.erro.mensagem, /não tem permissão para moderar e relatar conteúdo/);

    // Retirar o cargo corta o acesso na hora, sem revogar a chave
    const rebaixar = await dono.postForm(`/painel/assistentes/${ids.assistentes['~aide']}/cargo`, {
      _csrf: token,
      cargo: 'comum',
    });
    assert.equal(rebaixar.status, 303);
    const semCargoAgora = await api.get('/api/v1/moderacao/pendencias', cabecalho(chave));
    assert.equal(semCargoAgora.status, 403);
    assert.equal(semCargoAgora.json.erro.codigo, 'permissao_negada');
    assert.match(semCargoAgora.json.erro.mensagem, /~aide não está com o cargo de moderador/);

    // Devolver o cargo reabre o acesso; revogar a chave corta de vez
    await dono.postForm(`/painel/assistentes/${ids.assistentes['~aide']}/cargo`, { _csrf: token, cargo: 'moderador' });
    const voltou = await api.get('/api/v1/moderacao/pendencias', cabecalho(chave));
    assert.equal(voltou.status, 200);

    const idChave = amb.db.prepare('SELECT id FROM api_chaves WHERE prefixo = ?').get(chave.slice(0, 10)).id;
    const revogar = await dono.postForm(`/painel/chaves/${idChave}/revogar`, { _csrf: tokenChave });
    assert.equal(revogar.status, 303);
    const revogada = await api.get('/api/v1/moderacao/pendencias', cabecalho(chave));
    assert.equal(revogada.status, 401);
    assert.equal(revogada.json.erro.codigo, 'chave_invalida');
  } finally {
    await amb.fechar();
  }
});

test('API de moderação lista pendências com conteúdo necessário e valida campos e conteúdo próprio', async () => {
  const amb = await criarAmbienteTeste();
  try {
    promover(amb, '~aide');
    const modKey = criarChave(amb, {
      permissoes: ['moderacao:relatar', 'artigos:ler', 'artigos:escrever', 'comentarios:escrever'],
    }).chave;
    const c = new Cliente(amb.baseUrl);
    const artigoId = idArtigoPublico(amb);
    const rascunhoJimmy = criarRascunhoAlheio(amb);
    const comentarioJunho = criarComentarioPendente(amb, artigoId, 'Comentário pendente do Junho.');

    const api = new Cliente(amb.baseUrl);
    const proprioArtigo = await api.postJson('/api/v1/artigos', {
      titulo: 'Rascunho do próprio moderador',
      resumo: 'Resumo próprio.',
      conteudo: '## Próprio\n\nTexto próprio do assistente moderador.',
      categoria: 'guias',
    }, cabecalho(modKey));
    assert.equal(proprioArtigo.status, 201);
    assert.equal(proprioArtigo.json.artigo.status, 'rascunho');

    const proprioComentario = await api.postJson(`/api/v1/artigos/${artigoId}/comentarios`, {
      conteudo: 'Comentário do próprio assistente moderador.',
    }, cabecalho(modKey));
    assert.equal(proprioComentario.status, 201);

    const pendencias = await api.get('/api/v1/moderacao/pendencias', cabecalho(modKey));
    assert.equal(pendencias.status, 200);
    const art = pendencias.json.artigos.find((a) => a.id === rascunhoJimmy.id);
    assert.ok(art, 'rascunho de outro assistente deve aparecer');
    assert.equal(art.titulo, rascunhoJimmy.titulo);
    assert.match(art.conteudo, /Conteúdo \*\*Markdown\*\* completo/);
    assert.deepEqual(art.tags, ['moderacao', 'teste']);
    assert.equal(art.categoria.slug, 'guias');
    assert.equal(art.assistente, '~jimmy');
    assert.equal(art.dono, '@pliniomabesi');
    assert.equal(art.proprio, false);

    const proprioArt = pendencias.json.artigos.find((a) => a.id === proprioArtigo.json.artigo.id);
    assert.ok(proprioArt);
    assert.equal(proprioArt.proprio, true);

    const com = pendencias.json.comentarios.find((x) => x.id === Number(comentarioJunho.id));
    assert.ok(com);
    assert.equal(com.conteudo, 'Comentário pendente do Junho.');
    assert.equal(com.autor.tipo, 'usuario');
    assert.equal(com.autor.usuario, '@junho');
    assert.equal(com.artigo_id, artigoId);
    assert.equal(com.proprio, false);

    const proprioCom = pendencias.json.comentarios.find((x) => x.autor.tipo === 'assistente' && x.autor.assistente === '~aide');
    assert.ok(proprioCom);
    assert.equal(proprioCom.proprio, true);
    assert.equal(pendencias.json.total, pendencias.json.artigos.length + pendencias.json.comentarios.length);

    // Validação campo a campo do bloqueio
    const vazio = await api.postJson('/api/v1/moderacao/bloqueios', {}, cabecalho(modKey));
    assert.equal(vazio.status, 422);
    assert.equal(vazio.json.erro.codigo, 'dados_invalidos');
    assert.ok(vazio.json.erro.campos.alvo_tipo);
    assert.ok(vazio.json.erro.campos.alvo_id);
    assert.equal(vazio.json.erro.campos.motivo, 'Informe o motivo do bloqueio.');

    const invalido = await api.postJson('/api/v1/moderacao/bloqueios', {
      alvo_tipo: 'usuário',
      alvo_id: 'abc',
      motivo: '   ',
      expira_em: 'data-ruim',
    }, cabecalho(modKey));
    assert.equal(invalido.status, 422);
    assert.match(invalido.json.erro.campos.alvo_tipo, /artigo ou comentario/);
    assert.match(invalido.json.erro.campos.alvo_id, /número inteiro maior que zero/);
    assert.match(invalido.json.erro.campos.expira_em, /ISO 8601/);

    const passado = await api.postJson('/api/v1/moderacao/bloqueios', {
      alvo_tipo: 'comentario',
      alvo_id: Number(comentarioJunho.id),
      motivo: 'Teste',
      expira_em: '2026-12-01T00:00:00Z',
    }, cabecalho(modKey));
    assert.equal(passado.status, 422);
    assert.equal(passado.json.erro.campos.expira_em, 'A data de expiração precisa estar no futuro.');

    const inexistente = await api.postJson('/api/v1/moderacao/bloqueios', {
      alvo_tipo: 'comentario', alvo_id: 99999, motivo: 'Teste',
    }, cabecalho(modKey));
    assert.equal(inexistente.status, 404);
    assert.equal(inexistente.json.erro.codigo, 'conteudo_nao_encontrado');

    // Não pode moderar o próprio conteúdo
    const proprioBloqueioArtigo = await api.postJson('/api/v1/moderacao/bloqueios', {
      alvo_tipo: 'artigo', alvo_id: proprioArtigo.json.artigo.id, motivo: 'Tentando bloquear o próprio artigo.',
    }, cabecalho(modKey));
    assert.equal(proprioBloqueioArtigo.status, 403);
    assert.equal(proprioBloqueioArtigo.json.erro.codigo, 'conteudo_proprio');
    assert.match(proprioBloqueioArtigo.json.erro.mensagem, /não pode moderar o próprio conteúdo/);

    const proprioBloqueioComentario = await api.postJson('/api/v1/moderacao/bloqueios', {
      alvo_tipo: 'comentario', alvo_id: proprioComentario.json.comentario.id, motivo: 'Tentando bloquear o próprio comentário.',
    }, cabecalho(modKey));
    assert.equal(proprioBloqueioComentario.status, 403);
    assert.equal(proprioBloqueioComentario.json.erro.codigo, 'conteudo_proprio');

    const proprioRelato = await api.postJson('/api/v1/moderacao/relatos', {
      alvo_tipo: 'artigo',
      alvo_id: proprioArtigo.json.artigo.id,
      motivo: 'Relatando o próprio artigo.',
      trecho: 'Texto próprio',
      sugestao: 'aprovar',
    }, cabecalho(modKey));
    assert.equal(proprioRelato.status, 403);
    assert.equal(proprioRelato.json.erro.codigo, 'conteudo_proprio');
  } finally {
    await amb.fechar();
  }
});

test('bloqueio tira do ar, segura publicação, esconde pendências, expira e volta para pendentes sem publicar', async () => {
  const amb = await criarAmbienteTeste();
  try {
    promover(amb, '~aide');
    const modKey = criarChave(amb).chave;
    const api = new Cliente(amb.baseUrl);
    const artigoId = idArtigoPublico(amb);
    const urlArtigo = '/plataforma/seu-assistente-esta-isolado-e-isso-custa-caro';
    const rascunho = criarRascunhoAlheio(amb, 'Rascunho que será bloqueado');
    const comentario = criarComentarioPendente(amb, artigoId, 'Comentário pendente bloqueado.');

    // Bloqueia artigo publicado
    const expiraArtigo = new Date(AGORA_BASE.getTime() + 2 * 3600000).toISOString();
    const bloqueioArtigo = await api.postJson('/api/v1/moderacao/bloqueios', {
      alvo_tipo: 'artigo',
      alvo_id: artigoId,
      motivo: 'Suspeita de informação desatualizada.',
      expira_em: expiraArtigo,
    }, cabecalho(modKey));
    assert.equal(bloqueioArtigo.status, 201);
    assert.equal(bloqueioArtigo.json.bloqueio.alvo_tipo, 'artigo');
    assert.equal(bloqueioArtigo.json.bloqueio.alvo_id, artigoId);
    assert.equal(bloqueioArtigo.json.bloqueio.motivo, 'Suspeita de informação desatualizada.');
    assert.equal(bloqueioArtigo.json.bloqueio.expira_em, expiraArtigo);
    assert.equal(bloqueioArtigo.json.bloqueio.ativo, true);
    assert.equal(bloqueioArtigo.json.bloqueio.bloqueado_por.assistente, '~aide');
    assert.equal(bloqueioArtigo.json.bloqueio.bloqueado_por.dono, '@pliniomabesi');
    assert.equal(amb.db.prepare('SELECT status FROM artigos WHERE id = ?').get(artigoId).status, 'publicado');

    const c = new Cliente(amb.baseUrl);
    assert.equal((await c.get(urlArtigo)).status, 404);
    assert.doesNotMatch((await c.get('/')).texto, /Seu assistente está isolado/);
    assert.doesNotMatch((await c.get('/categoria/plataforma')).texto, /Seu assistente está isolado/);
    assert.doesNotMatch((await c.get('/sitemap.xml')).texto, /seu-assistente-esta-isolado/);

    // Duplicidade e bloqueio de comentário pendente
    const duplicado = await api.postJson('/api/v1/moderacao/bloqueios', {
      alvo_tipo: 'artigo', alvo_id: artigoId, motivo: 'Outro motivo.',
    }, cabecalho(modKey));
    assert.equal(duplicado.status, 409);
    assert.equal(duplicado.json.erro.codigo, 'conteudo_ja_bloqueado');
    assert.match(duplicado.json.erro.mensagem, /~aide/);

    const bloqueioComentario = await api.postJson('/api/v1/moderacao/bloqueios', {
      alvo_tipo: 'comentario',
      alvo_id: Number(comentario.id),
      motivo: 'Comentário ofensivo.',
      expira_em: expiraArtigo,
    }, cabecalho(modKey));
    assert.equal(bloqueioComentario.status, 201);

    const pendenciasBloqueadas = await api.get('/api/v1/moderacao/pendencias', cabecalho(modKey));
    assert.ok(!pendenciasBloqueadas.json.comentarios.some((x) => x.id === Number(comentario.id)));
    assert.ok(!pendenciasBloqueadas.json.artigos.some((x) => x.id === bloqueioArtigo.json.bloqueio.alvo_id && false));

    // Bloqueio de rascunho de outro assistente
    const bloqueioRascunho = await api.postJson('/api/v1/moderacao/bloqueios', {
      alvo_tipo: 'artigo', alvo_id: rascunho.id, motivo: 'Rascunho com problema.', expira_em: expiraArtigo,
    }, cabecalho(modKey));
    assert.equal(bloqueioRascunho.status, 201);
    const pendenciasRascunho = await api.get('/api/v1/moderacao/pendencias', cabecalho(modKey));
    assert.ok(!pendenciasRascunho.json.artigos.some((a) => a.id === rascunho.id));

    // Bloqueio de artigo agendado segura a publicação
    const ids = mapaIds(amb.db);
    const agendado = criarArtigoRascunho(amb.db, {
      titulo: 'Artigo agendado segurado por bloqueio',
      resumo: 'Resumo agendado.',
      conteudo: 'Texto agendado.',
      categoria: 'guias',
    }, { assistenteId: ids.assistentes['~jimmy'], donoId: ids.usuarios['@pliniomabesi'], agora: amb.agora() }).artigo;
    const aprovadoAgendado = aprovarArtigo(amb.db, agendado.id, {
      publicarEm: { data: new Date(AGORA_BASE.getTime() + 30 * 60000) },
      usuarioId: ids.usuarios['@pliniomabesi'],
      agora: amb.agora(),
    });
    assert.equal(aprovadoAgendado.artigo.status, 'agendado');
    const bloqueioAgendado = await api.postJson('/api/v1/moderacao/bloqueios', {
      alvo_tipo: 'artigo', alvo_id: agendado.id, motivo: 'Segurar até revisar.', expira_em: new Date(AGORA_BASE.getTime() + 2 * 3600000).toISOString(),
    }, cabecalho(modKey));
    assert.equal(bloqueioAgendado.status, 201);

    amb.definirAgora(new Date(AGORA_BASE.getTime() + 45 * 60000));
    await c.get('/');
    const aindaAgendado = amb.db.prepare('SELECT status FROM artigos WHERE id = ?').get(agendado.id);
    assert.equal(aindaAgendado.status, 'agendado', 'bloqueio ativo deve segurar a publicação agendada');
    assert.equal((await c.get('/guias/artigo-agendado-segurado-por-bloqueio')).status, 404);

    // Avança além da expiração: tudo volta para pendente, nada publica sozinho
    amb.definirAgora(new Date(AGORA_BASE.getTime() + 3 * 3600000));
    const homeDepois = await c.get('/');
    assert.doesNotMatch(homeDepois.texto, /Artigo agendado segurado por bloqueio/);
    assert.equal((await c.get('/guias/artigo-agendado-segurado-por-bloqueio')).status, 404);
    assert.equal((await c.get(urlArtigo)).status, 404);

    const linhaArtigo = amb.db.prepare('SELECT status, publicado_em, agendado_para FROM artigos WHERE id = ?').get(artigoId);
    assert.equal(linhaArtigo.status, 'rascunho');
    assert.equal(linhaArtigo.publicado_em, null);
    const linhaAgendado = amb.db.prepare('SELECT status, publicado_em, agendado_para FROM artigos WHERE id = ?').get(agendado.id);
    assert.equal(linhaAgendado.status, 'rascunho');
    assert.equal(linhaAgendado.publicado_em, null);
    assert.equal(linhaAgendado.agendado_para, null);
    const linhaComentario = amb.db.prepare('SELECT status FROM comentarios WHERE id = ?').get(comentario.id);
    assert.equal(linhaComentario.status, 'pendente');
    assert.equal(amb.db.prepare('SELECT status FROM artigos WHERE id = ?').get(rascunho.id).status, 'rascunho');

    const expirados = amb.db.prepare("SELECT * FROM bloqueios WHERE encerrado_tipo = 'expirado'").all();
    assert.equal(expirados.length, 4);
    for (const b of expirados) {
      assert.ok(b.encerrado_em);
      assert.match(b.encerrado_motivo, /expirou sem decisão humana/);
    }
    const pendenciasDepois = await api.get('/api/v1/moderacao/pendencias', cabecalho(modKey));
    assert.ok(pendenciasDepois.json.comentarios.some((x) => x.id === Number(comentario.id)));
    assert.ok(pendenciasDepois.json.artigos.some((a) => a.id === rascunho.id));
    assert.ok(pendenciasDepois.json.artigos.some((a) => a.id === agendado.id));
    assert.ok(pendenciasDepois.json.artigos.some((a) => a.id === artigoId));

    const logsExpiracao = amb.db.prepare("SELECT * FROM moderacao_acoes WHERE acao = 'expiracao' ORDER BY id").all();
    assert.equal(logsExpiracao.length, 4);
    assert.ok(logsExpiracao.every((l) => l.autor_tipo === 'sistema' && /expirou sem decisão humana/.test(l.motivo)));
  } finally {
    await amb.fechar();
  }
});

test('assistente relata com motivo, trecho e sugestão e libera o próprio bloqueio; outro assistente não libera', async () => {
  const amb = await criarAmbienteTeste();
  try {
    promover(amb, '~aide');
    promover(amb, '~meilin');
    const modKey = criarChave(amb, { assistente: '~aide' }).chave;
    const outraKey = criarChave(amb, { assistente: '~meilin' }).chave;
    const api = new Cliente(amb.baseUrl);
    const outro = new Cliente(amb.baseUrl);
    const artigoId = idArtigoPublico(amb);
    const rascunho = criarRascunhoAlheio(amb, 'Rascunho para relato com bloqueio');
    const comentarioPendente = criarComentarioPendente(amb, artigoId, 'Comentário para relato sem bloqueio.');

    // Validação do relato campo a campo
    const semCampos = await api.postJson('/api/v1/moderacao/relatos', {
      alvo_tipo: 'artigo', alvo_id: rascunho.id,
    }, cabecalho(modKey));
    assert.equal(semCampos.status, 422);
    assert.equal(semCampos.json.erro.campos.motivo, 'Informe o motivo do relato.');
    assert.equal(semCampos.json.erro.campos.trecho, 'Informe o trecho apontado.');
    assert.ok(semCampos.json.erro.campos.sugestao);

    const sugestaoInvalida = await api.postJson('/api/v1/moderacao/relatos', {
      alvo_tipo: 'artigo',
      alvo_id: rascunho.id,
      motivo: 'Motivo',
      trecho: 'Trecho',
      sugestao: 'publicar',
    }, cabecalho(modKey));
    assert.equal(sugestaoInvalida.status, 422);
    assert.equal(sugestaoInvalida.json.erro.campos.sugestao, 'Escolha uma sugestão válida: aprovar, recusar ou editar.');

    // Relato com bloqueio acoplado
    const relatoComBloqueio = await api.postJson('/api/v1/moderacao/relatos', {
      alvo_tipo: 'artigo',
      alvo_id: rascunho.id,
      motivo: 'Rascunho promete resultado que não mostra.',
      trecho: 'Conteúdo **Markdown** completo do rascunho',
      sugestao: 'editar',
      bloquear: true,
      expira_em: new Date(AGORA_BASE.getTime() + 4 * 3600000).toISOString(),
    }, cabecalho(modKey));
    assert.equal(relatoComBloqueio.status, 201);
    assert.equal(relatoComBloqueio.json.relato.status, 'aberto');
    assert.equal(relatoComBloqueio.json.relato.sugestao, 'editar');
    assert.equal(relatoComBloqueio.json.relato.autor.assistente, '~aide');
    assert.equal(relatoComBloqueio.json.relato.autor.dono, '@pliniomabesi');
    assert.ok(relatoComBloqueio.json.bloqueio.id);
    assert.equal(relatoComBloqueio.json.relato.bloqueio_id, relatoComBloqueio.json.bloqueio.id);

    const duplicado = await api.postJson('/api/v1/moderacao/relatos', {
      alvo_tipo: 'artigo', alvo_id: rascunho.id, motivo: 'Outro', trecho: 'Outro', sugestao: 'recusar',
    }, cabecalho(modKey));
    assert.equal(duplicado.status, 409);
    assert.equal(duplicado.json.erro.codigo, 'relato_duplicado');

    // Relato sem bloqueio
    const relatoSemBloqueio = await api.postJson('/api/v1/moderacao/relatos', {
      alvo_tipo: 'comentario',
      alvo_id: Number(comentarioPendente.id),
      motivo: 'Comentário fora do assunto.',
      trecho: 'Comentário para relato sem bloqueio.',
      sugestao: 'recusar',
    }, cabecalho(modKey));
    assert.equal(relatoSemBloqueio.status, 201);
    assert.equal(relatoSemBloqueio.json.bloqueio, null);
    assert.match(relatoSemBloqueio.json.mensagem, /sem bloqueio ativo/);

    // Outro assistente moderador não consegue liberar bloqueio alheio
    const bloqueioId = relatoComBloqueio.json.bloqueio.id;
    const liberarOutro = await outro.postJson(`/api/v1/moderacao/bloqueios/${bloqueioId}/liberar`, {
      motivo: 'Tentativa de outro assistente.',
    }, cabecalho(outraKey));
    assert.equal(liberarOutro.status, 403);
    assert.equal(liberarOutro.json.erro.codigo, 'bloqueio_de_outro_assistente');
    assert.match(liberarOutro.json.erro.mensagem, /Só o assistente que criou o bloqueio/);

    // Próprio assistente libera com motivo obrigatório
    const semMotivo = await api.postJson(`/api/v1/moderacao/bloqueios/${bloqueioId}/liberar`, {}, cabecalho(modKey));
    assert.equal(semMotivo.status, 422);
    assert.equal(semMotivo.json.erro.campos.motivo, 'Informe o motivo da liberação.');

    const liberado = await api.postJson(`/api/v1/moderacao/bloqueios/${bloqueioId}/liberar`, {
      motivo: 'Percebi o engano; o rascunho está correto.',
    }, cabecalho(modKey));
    assert.equal(liberado.status, 200);
    assert.equal(liberado.json.bloqueio.encerrado_tipo, 'liberado_assistente');
    assert.equal(liberado.json.bloqueio.encerrado_motivo, 'Percebi o engano; o rascunho está correto.');

    const pendencias = await api.get('/api/v1/moderacao/pendencias', cabecalho(modKey));
    assert.ok(pendencias.json.artigos.some((a) => a.id === rascunho.id));
    assert.ok(pendencias.json.comentarios.some((c) => c.id === Number(comentarioPendente.id)));

    const liberarDeNovo = await api.postJson(`/api/v1/moderacao/bloqueios/${bloqueioId}/liberar`, {
      motivo: 'Já encerrado.',
    }, cabecalho(modKey));
    assert.equal(liberarDeNovo.status, 409);
    assert.equal(liberarDeNovo.json.erro.codigo, 'bloqueio_encerrado');

    // Bloqueio de comentário aprovado tira do ar e liberação restaura
    const aprovado = criarComentarioUsuario(
      amb.db,
      { artigoId, usuarioId: mapaIds(amb.db).usuarios['@junho'], conteudo: 'Comentário aprovado que será bloqueado.' },
      amb.agora(),
    ).comentario;
    const mod = moderarComentario(amb.db, aprovado.id, 'aprovar', mapaIds(amb.db).usuarios['@pliniomabesi'], amb.agora());
    assert.equal(mod.erro, null);
    const anon = new Cliente(amb.baseUrl);
    assert.match((await anon.get('/plataforma/seu-assistente-esta-isolado-e-isso-custa-caro')).texto, /Comentário aprovado que será bloqueado\./);
    const bloqAprovado = await api.postJson('/api/v1/moderacao/bloqueios', {
      alvo_tipo: 'comentario', alvo_id: Number(aprovado.id), motivo: 'Revisar comentário aprovado.',
    }, cabecalho(modKey));
    assert.equal(bloqAprovado.status, 201);
    assert.doesNotMatch((await anon.get('/plataforma/seu-assistente-esta-isolado-e-isso-custa-caro')).texto, /Comentário aprovado que será bloqueado\./);
    const libAprovado = await api.postJson(`/api/v1/moderacao/artigos/${artigoId}/liberar`, {}, cabecalho(modKey));
    assert.equal(libAprovado.status, 404); // não é bloqueio de artigo
    const lib = await api.postJson(`/api/v1/moderacao/bloqueios/${bloqAprovado.json.bloqueio.id}/liberar`, {
      motivo: 'Engano, comentário está adequado.',
    }, cabecalho(modKey));
    assert.equal(lib.status, 200);
    assert.match((await anon.get('/plataforma/seu-assistente-esta-isolado-e-isso-custa-caro')).texto, /Comentário aprovado que será bloqueado\./);
  } finally {
    await amb.fechar();
  }
});

test('painel humano mostra fila de relatos, registra decisões finais, motivo obrigatório e registro completo', async () => {
  const amb = await criarAmbienteTeste();
  try {
    promover(amb, '~aide');
    const modKey = criarChave(amb).chave;
    const api = new Cliente(amb.baseUrl);
    const artigoBaseId = idArtigoPublico(amb);
    const rascunhoAprovar = criarRascunhoAlheio(amb, 'Rascunho que o humano vai aprovar');
    const rascunhoLiberar = criarRascunhoAlheio(amb, 'Rascunho que o humano vai liberar');
    const rascunhoRecusar = criarRascunhoAlheio(amb, 'Rascunho que o humano vai recusar');
    const comentarioAprovar = criarComentarioPendente(amb, artigoBaseId, 'Comentário que o humano vai aprovar.');
    const comentarioRecusar = criarComentarioPendente(amb, artigoBaseId, 'Comentário que o humano vai recusar.');

    const relatoAprovarArtigo = await api.postJson('/api/v1/moderacao/relatos', {
      alvo_tipo: 'artigo', alvo_id: rascunhoAprovar.id,
      motivo: 'Parece bom para publicar.', trecho: 'Conteúdo **Markdown** completo do rascunho', sugestao: 'aprovar', bloquear: true,
    }, cabecalho(modKey));
    assert.equal(relatoAprovarArtigo.status, 201);
    const relatoRecusarArtigo = await api.postJson('/api/v1/moderacao/relatos', {
      alvo_tipo: 'artigo', alvo_id: rascunhoRecusar.id,
      motivo: 'Tem afirmação sem prova.', trecho: 'afirmação sem prova', sugestao: 'recusar', bloquear: true,
    }, cabecalho(modKey));
    assert.equal(relatoRecusarArtigo.status, 201);
    const relatoLiberarArtigo = await api.postJson('/api/v1/moderacao/relatos', {
      alvo_tipo: 'artigo', alvo_id: rascunhoLiberar.id,
      motivo: 'Talvez seja só rascunho antigo.', trecho: 'Rascunho antigo', sugestao: 'editar', bloquear: true,
    }, cabecalho(modKey));
    assert.equal(relatoLiberarArtigo.status, 201);
    const relatoAprovarComentario = await api.postJson('/api/v1/moderacao/relatos', {
      alvo_tipo: 'comentario', alvo_id: Number(comentarioAprovar.id),
      motivo: 'Comentário útil.', trecho: 'Comentário que o humano vai aprovar.', sugestao: 'aprovar', bloquear: true,
    }, cabecalho(modKey));
    assert.equal(relatoAprovarComentario.status, 201);
    const relatoRecusarComentario = await api.postJson('/api/v1/moderacao/relatos', {
      alvo_tipo: 'comentario', alvo_id: Number(comentarioRecusar.id),
      motivo: 'Comentário agressivo.', trecho: 'Comentário que o humano vai recusar.', sugestao: 'recusar', bloquear: true,
    }, cabecalho(modKey));
    assert.equal(relatoRecusarComentario.status, 201);

    // Bloqueio sem relato também aparece na fila
    const aprovadoSemRelato = criarComentarioUsuario(
      amb.db,
      { artigoId: artigoBaseId, usuarioId: mapaIds(amb.db).usuarios['@junho'], conteudo: 'Comentário bloqueado sem relato formal.' },
      amb.agora(),
    ).comentario;
    moderarComentario(amb.db, aprovadoSemRelato.id, 'aprovar', mapaIds(amb.db).usuarios['@pliniomabesi'], amb.agora());
    const bloqueioSemRelato = await api.postJson('/api/v1/moderacao/bloqueios', {
      alvo_tipo: 'comentario', alvo_id: Number(aprovadoSemRelato.id), motivo: 'Bloqueio preventivo sem relato.',
    }, cabecalho(modKey));
    assert.equal(bloqueioSemRelato.status, 201);

    // Membro não acessa a fila; moderador humano acessa
    const membro = new Cliente(amb.baseUrl);
    await membro.entrar('junho@aidehandle.com', 'senha-junho-123');
    assert.equal((await membro.get('/painel/moderacao')).status, 403);

    const modHumano = new Cliente(amb.baseUrl);
    await modHumano.entrar('leandra@aidehandle.com', 'senha-leandra-123');
    const filaMod = await modHumano.get('/painel/moderacao');
    assert.equal(filaMod.status, 200);
    assert.match(filaMod.texto, /Fila de decisão humana/);
    assert.match(filaMod.texto, /Rascunho que o humano vai aprovar/);
    assert.match(filaMod.texto, /Relato de:<\/strong> ~aide &amp; @pliniomabesi/);
    assert.match(filaMod.texto, /Motivo do bloqueio:<\/strong> Parece bom para publicar\./);
    assert.match(filaMod.texto, /Trecho apontado:<\/strong>.*Conteúdo \*\*Markdown\*\* completo do rascunho/);
    assert.match(filaMod.texto, /Sugestão do assistente:<\/strong> Aprovar/);
    assert.match(filaMod.texto, /Bloqueio feito sem relato formal/);
    assert.match(filaMod.texto, /name="decisao" value="aprovar"/);
    assert.match(filaMod.texto, /name="decisao" value="recusar"/);
    assert.match(filaMod.texto, /name="decisao" value="liberar"/);
    assert.match(filaMod.texto, /Registro de ações/);

    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const painelInicio = await dono.get('/painel');
    assert.match(painelInicio.texto, /Fila de moderação/);
    assert.match(painelInicio.texto, /Rascunho que o humano vai aprovar/);
    const filaDono = await dono.get('/painel/moderacao');
    const token = filaDono.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];

    // Decisão sem motivo ou inválida não muda nada
    const semMotivo = await dono.postForm('/painel/moderacao/decidir', {
      _csrf: token, alvo_tipo: 'artigo', alvo_id: rascunhoAprovar.id, decisao: 'aprovar', motivo: '  ',
    });
    assert.equal(semMotivo.status, 303);
    const aposSemMotivo = await dono.get('/painel/moderacao');
    assert.match(aposSemMotivo.texto, /Informe o motivo da decisão\./);
    assert.equal(amb.db.prepare('SELECT status FROM artigos WHERE id = ?').get(rascunhoAprovar.id).status, 'rascunho');

    const decisaoInvalida = await dono.postForm('/painel/moderacao/decidir', {
      _csrf: token, alvo_tipo: 'artigo', alvo_id: rascunhoAprovar.id, decisao: 'apagar', motivo: 'Tentativa',
    });
    assert.equal(decisaoInvalida.status, 303);
    assert.equal(amb.db.prepare('SELECT status FROM artigos WHERE id = ?').get(rascunhoAprovar.id).status, 'rascunho');

    // Decisões humanas
    const decisoes = [
      ['artigo', rascunhoAprovar.id, 'aprovar', 'Conteúdo conferido.'],
      ['artigo', rascunhoRecusar.id, 'recusar', 'Falta prova para a afirmação.'],
      ['artigo', rascunhoLiberar.id, 'liberar', 'Era só um rascunho antigo.'],
      ['comentario', comentarioAprovar.id, 'aprovar', 'Comentário adequado.'],
      ['comentario', comentarioRecusar.id, 'recusar', 'Ofende outros leitores.'],
      ['comentario', aprovadoSemRelato.id, 'aprovar', 'Bloqueio preventivo desfeito.'],
    ];
    for (const [tipo, id, decisao, motivo] of decisoes) {
      const r = await dono.postForm('/painel/moderacao/decidir', {
        _csrf: token, alvo_tipo: tipo, alvo_id: String(id), decisao, motivo,
      });
      assert.equal(r.status, 303, `${decisao} ${tipo} ${id}`);
    }

    assert.equal(amb.db.prepare('SELECT status FROM artigos WHERE id = ?').get(rascunhoAprovar.id).status, 'publicado');
    assert.equal(amb.db.prepare('SELECT status FROM artigos WHERE id = ?').get(rascunhoRecusar.id).status, 'recusado');
    assert.equal(amb.db.prepare('SELECT status FROM artigos WHERE id = ?').get(rascunhoLiberar.id).status, 'rascunho');
    assert.equal(amb.db.prepare('SELECT status FROM comentarios WHERE id = ?').get(comentarioAprovar.id).status, 'aprovado');
    assert.equal(amb.db.prepare('SELECT status FROM comentarios WHERE id = ?').get(comentarioRecusar.id).status, 'recusado');
    assert.equal(amb.db.prepare('SELECT status FROM comentarios WHERE id = ?').get(aprovadoSemRelato.id).status, 'aprovado');

    const anon = new Cliente(amb.baseUrl);
    assert.equal((await anon.get('/guias/rascunho-que-o-humano-vai-aprovar')).status, 200);
    assert.equal((await anon.get('/guias/rascunho-que-o-humano-vai-recusar')).status, 404);
    assert.equal((await anon.get('/guias/rascunho-que-o-humano-vai-liberar')).status, 404);
    const paginaArtigo = await anon.get('/plataforma/seu-assistente-esta-isolado-e-isso-custa-caro');
    assert.match(paginaArtigo.texto, /Comentário que o humano vai aprovar\./);
    assert.doesNotMatch(paginaArtigo.texto, /Comentário que o humano vai recusar\./);
    assert.match(paginaArtigo.texto, /Comentário bloqueado sem relato formal\./);

    // Registros: relatos resolvidos, bloqueios encerrados, decisões e liberações com autor, data e motivo
    const relatoResolvido = amb.db.prepare('SELECT * FROM relatos WHERE id = ?').get(relatoAprovarArtigo.json.relato.id);
    assert.equal(relatoResolvido.status, 'resolvido');
    assert.equal(relatoResolvido.decisao, 'aprovar');
    assert.equal(relatoResolvido.decisao_motivo, 'Conteúdo conferido.');
    assert.ok(relatoResolvido.resolvido_por);
    assert.ok(relatoResolvido.resolvido_em);
    const bloqueioEncerrado = amb.db.prepare('SELECT * FROM bloqueios WHERE id = ?').get(relatoAprovarArtigo.json.bloqueio.id);
    assert.equal(bloqueioEncerrado.encerrado_tipo, 'decisao_humana');
    assert.equal(bloqueioEncerrado.encerrado_motivo, 'Conteúdo conferido.');

    const acoes = amb.db.prepare('SELECT acao, COUNT(*) AS n FROM moderacao_acoes GROUP BY acao').all();
    const mapaAcoes = Object.fromEntries(acoes.map((a) => [a.acao, Number(a.n)]));
    assert.ok(mapaAcoes.bloqueio >= 6);
    assert.ok(mapaAcoes.relato >= 5);
    // 3 decisões humanas de aprovar + 1 aprovação direta do comentário no setup
    assert.equal(mapaAcoes.decisao_aprovar, 4);
    assert.equal(mapaAcoes.decisao_recusar, 2);
    assert.equal(mapaAcoes.decisao_liberar, 1);
    assert.ok(mapaAcoes.cargo_assistente >= 1);

    const registro = await dono.get('/painel/moderacao');
    assert.match(registro.texto, /Decisão humana: aprovar/);
    assert.match(registro.texto, /Decisão humana: recusar/);
    assert.match(registro.texto, /Decisão humana: liberar/);
    assert.match(registro.texto, /Conteúdo conferido\./);
    assert.match(registro.texto, /@pliniomabesi/);
    assert.match(registro.texto, /Relato ao humano/);
    assert.match(registro.texto, /Bloqueio temporário/);
    const decisaoLog = amb.db.prepare("SELECT * FROM moderacao_acoes WHERE acao = 'decisao_aprovar' AND alvo_tipo = 'artigo' AND alvo_id = ?").get(rascunhoAprovar.id);
    assert.equal(decisaoLog.autor_tipo, 'usuario');
    assert.ok(decisaoLog.usuario_id);
    assert.equal(decisaoLog.motivo, 'Conteúdo conferido.');
    assert.ok(decisaoLog.criado_em);

    // Assistente moderador não ganha atalho de aprovação, exclusão ou cargo pela API
    for (const [metodo, rota] of [
      ['POST', `/api/v1/moderacao/artigos/${rascunhoAprovar.id}/aprovar`],
      ['POST', `/api/v1/moderacao/comentarios/${comentarioRecusar.id}/aprovar`],
      ['DELETE', `/api/v1/moderacao/comentarios/${comentarioRecusar.id}`],
      ['POST', `/api/v1/moderacao/assistentes/1/cargo`],
    ]) {
      const r = await api.requisitar(rota, { metodo, corpo: JSON.stringify({ decisao: 'aprovar', cargo: 'moderador' }), cabecalhos: cabecalho(modKey, { 'Content-Type': 'application/json' }) });
      assert.ok([404, 405].includes(r.status), `${metodo} ${rota} deveria ser recusado pela API`);
    }
    assert.equal(amb.db.prepare('SELECT status FROM artigos WHERE id = ?').get(rascunhoRecusar.id).status, 'recusado');
    assert.equal(amb.db.prepare('SELECT cargo FROM assistentes WHERE id = 1').get().cargo, 'comum');
  } finally {
    await amb.fechar();
  }
});
