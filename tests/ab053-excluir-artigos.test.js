import test from 'node:test';
import assert from 'node:assert/strict';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { criarArtigoRascunho, aprovarArtigo, recusarArtigo, excluirArtigo } from '../src/services/artigos.js';
import { alterarCargoUsuario } from '../src/services/usuarios.js';
import { criarChaveApi } from '../src/services/chaves.js';
import { registrarPerguntaSemRespostaChat } from '../src/services/perguntasSemResposta.js';
import { listarFaqAdmin } from '../src/services/faq.js';
import { criarCategoria } from '../src/services/categorias.js';
import { montarBaseChat } from '../src/services/chat.js';

function mapa(amb) {
  return {
    assistentes: Object.fromEntries(amb.db.prepare('SELECT id, handle FROM assistentes').all().map((a) => [a.handle, Number(a.id)])),
    usuarios: Object.fromEntries(amb.db.prepare('SELECT id, handle FROM usuarios').all().map((u) => [u.handle, Number(u.id)])),
    categorias: Object.fromEntries(amb.db.prepare('SELECT id, slug, nome FROM categorias').all().map((c) => [c.slug, { id: Number(c.id), nome: c.nome }])),
  };
}

function criar(amb, map, titulo, extra = {}) {
  return criarArtigoRascunho(amb.db, {
    titulo,
    resumo: `Resumo de ${titulo}.`,
    conteudo: `## Seção\n\nConteúdo de ${titulo}.`,
    categoria: 'guias',
    tags: ['a2a', `tag-${titulo.length}`],
    ...extra,
  }, {
    assistenteId: map.assistentes['~jimmy'],
    donoId: map.usuarios['@pliniomabesi'],
    agora: amb.agora(),
  }).artigo;
}

async function obtenerCsrfDono(dono) {
  return dono.csrf('/painel/artigos');
}

test('AB-053: admin exclui rascunho, publicado e recusado com confirmação, limpeza e filtros preservados', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const map = mapa(amb);
    const tituloRascunho = 'Rascunho para exclusão no painel AB053';
    const rascunho = criar(amb, map, tituloRascunho);
    const tituloPublicado = 'Publicado para exclusão no painel AB053';
    const publicado = criar(amb, map, tituloPublicado);
    const tituloRecusado = 'Recusado para exclusão no painel AB053';
    const recusado = criar(amb, map, tituloRecusado);

    aprovarArtigo(amb.db, publicado.id, { usuarioId: map.usuarios['@pliniomabesi'], agora: amb.agora() });
    recusarArtigo(amb.db, recusado.id, { motivo: 'Recusado para o teste de exclusão.', agora: amb.agora() });

    // Capa armazenada + comentário no rascunho; capa apontando para arquivo ausente no publicado.
    amb.db.prepare(
      'INSERT INTO capas_artigos (artigo_id, mime, dados, atualizado_em) VALUES (?, ?, ?, ?)',
    ).run(rascunho.id, 'image/jpeg', Buffer.from('capa-armazenada'), amb.agora().toISOString());
    amb.db.prepare('UPDATE artigos SET capa_url = ? WHERE id = ?').run(`/capas/artigos/${rascunho.id}?v=teste`, rascunho.id);
    amb.db.prepare('UPDATE artigos SET capa_url = ? WHERE id = ?').run(`/capas/artigos/${publicado.id}?v=sumiu`, publicado.id);
    amb.db.prepare(
      `INSERT INTO comentarios (artigo_id, autor_tipo, usuario_id, conteudo, status, criado_em)
       VALUES (?, 'usuario', ?, ?, 'pendente', ?)`,
    ).run(rascunho.id, map.usuarios['@junho'], 'Comentário que deve sair com o artigo.', amb.agora().toISOString());
    const tagAntes = amb.db.prepare('SELECT id, nome FROM tags ORDER BY id').all();
    const tagRascunho = amb.db.prepare(
      'SELECT t.id FROM tags t JOIN artigo_tags at ON at.tag_id = t.id WHERE at.artigo_id = ? ORDER BY t.id',
    ).all(rascunho.id);
    assert.ok(tagRascunho.length >= 2);

    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const csrf = await obtenerCsrfDono(dono);

    // Listagem e detalhe mostram a ação com confirmação nomeando o título.
    const lista = await dono.get('/painel/artigos?status=rascunho&q=Rascunho');
    assert.equal(lista.status, 200);
    assert.match(lista.texto, new RegExp(`action="/painel/artigos/${rascunho.id}/excluir"`));
    const confirmacaoLista = lista.texto.match(new RegExp(`<form method="post" action="/painel/artigos/${rascunho.id}/excluir"[^>]*data-confirm="([^"]+)"`));
    assert.ok(confirmacaoLista, 'formulário de exclusão na listagem');
    assert.match(confirmacaoLista[1], new RegExp(tituloRascunho));
    assert.match(confirmacaoLista[1], /não é possível desfazer/i);
    assert.match(lista.texto, new RegExp(`name="voltar" value="/painel/artigos\\?status=rascunho&amp;q=Rascunho"`));

    const detalhe = await dono.get(`/painel/artigos/${rascunho.id}/editar`);
    assert.equal(detalhe.status, 200);
    assert.match(detalhe.texto, new RegExp(`action="/painel/artigos/${rascunho.id}/excluir"`));
    const confirmacaoDetalhe = detalhe.texto.match(/data-confirm="(Excluir o artigo [^"]+)"/);
    assert.ok(confirmacaoDetalhe && confirmacaoDetalhe[1].includes(tituloRascunho), 'confirmação no detalhe nomeia o título');

    // Sem CSRF não exclui.
    const semCsrf = await dono.postForm(`/painel/artigos/${rascunho.id}/excluir`, {});
    assert.equal(semCsrf.status, 403);
    assert.ok(amb.db.prepare('SELECT id FROM artigos WHERE id = ?').get(rascunho.id));

    // Excluir pelo POST na listagem preservando filtros.
    const voltar = '/painel/artigos?status=rascunho&q=Rascunho';
    const excluiuRascunho = await dono.postForm(`/painel/artigos/${rascunho.id}/excluir`, { _csrf: csrf, voltar });
    assert.equal(excluiuRascunho.status, 303);
    assert.equal(excluiuRascunho.localizacao, voltar);
    assert.equal(amb.db.prepare('SELECT id FROM artigos WHERE id = ?').get(rascunho.id), undefined);
    assert.equal(Number(amb.db.prepare('SELECT COUNT(*) AS n FROM comentarios WHERE artigo_id = ?').get(rascunho.id).n), 0);
    assert.equal(Number(amb.db.prepare('SELECT COUNT(*) AS n FROM artigo_tags WHERE artigo_id = ?').get(rascunho.id).n), 0);
    assert.equal(Number(amb.db.prepare('SELECT COUNT(*) AS n FROM capas_artigos WHERE artigo_id = ?').get(rascunho.id).n), 0);
    assert.deepEqual(amb.db.prepare('SELECT id, nome FROM tags ORDER BY id').all(), tagAntes, 'tags continuam cadastradas');
    const depoisRascunho = await dono.get(voltar);
    assert.match(depoisRascunho.texto, new RegExp(`Artigo “${tituloRascunho}” \\(#${rascunho.id}\\) excluído com 1 comentário e ${tagRascunho.length} vínculos de tags\\. Capa armazenada removida\\.`));

    // Excluir publicado: some do site, da home, categoria, busca, sitemap e chat; capa ausente não bloqueia.
    const antesPublico = await fetch(`${amb.baseUrl}${publicado.url}`);
    assert.equal(antesPublico.status, 200);
    assert.ok(montarBaseChat(amb.db, { agora: amb.agora() }).documents.some((doc) => doc.title === tituloPublicado), 'artigo entra na base do chat antes de excluir');
    const excluiuPublicado = await dono.postForm(`/painel/artigos/${publicado.id}/excluir`, { _csrf: csrf, voltar: '/painel/artigos' });
    assert.equal(excluiuPublicado.status, 303);
    assert.equal(excluiuPublicado.localizacao, '/painel/artigos');
    assert.equal(amb.db.prepare('SELECT id FROM artigos WHERE id = ?').get(publicado.id), undefined);
    assert.equal((await fetch(`${amb.baseUrl}${publicado.url}`)).status, 404);
    assert.doesNotMatch(await (await fetch(`${amb.baseUrl}/`)).text(), new RegExp(tituloPublicado));
    assert.doesNotMatch(await (await fetch(`${amb.baseUrl}/categoria/guias`)).text(), new RegExp(tituloPublicado));
    assert.doesNotMatch(await (await fetch(`${amb.baseUrl}/busca?q=AB053`)).text(), new RegExp(tituloPublicado));
    assert.doesNotMatch(await (await fetch(`${amb.baseUrl}/sitemap.xml`)).text(), new RegExp(publicado.slug));
    assert.equal(montarBaseChat(amb.db, { agora: amb.agora() }).documents.some((doc) => doc.title === tituloPublicado), false, 'artigo excluído sai da base do chat');
    const listaDepoisPublicado = await dono.get('/painel/artigos');
    assert.match(listaDepoisPublicado.texto, new RegExp(`Artigo “${tituloPublicado}” \\(#${publicado.id}\\) excluído com nenhum comentário e 2 vínculos de tags`));
    assert.match(listaDepoisPublicado.texto, /A capa armazenada já não existia; nada foi removido nela\./);

    // Excluir recusado.
    const excluiuRecusado = await dono.postForm(`/painel/artigos/${recusado.id}/excluir`, { _csrf: csrf, voltar: '/painel/artigos?status=recusado' });
    assert.equal(excluiuRecusado.status, 303);
    assert.equal(excluiuRecusado.localizacao, '/painel/artigos?status=recusado');
    assert.equal(amb.db.prepare('SELECT id FROM artigos WHERE id = ?').get(recusado.id), undefined);
    const depoisRecusado = await dono.get('/painel/artigos?status=recusado');
    assert.match(depoisRecusado.texto, new RegExp(`Artigo “${tituloRecusado}” \\(#${recusado.id}\\) excluído`));

    // Voltar malicioso cai para a listagem padrão.
    const outro = criar(amb, map, 'Outro rascunho AB053');
    const voltarInseguro = await dono.postForm(`/painel/artigos/${outro.id}/excluir`, { _csrf: csrf, voltar: 'https://exemplo.com/fora' });
    assert.equal(voltarInseguro.status, 303);
    assert.equal(voltarInseguro.localizacao, '/painel/artigos');
  } finally {
    await amb.fechar();
  }
});

test('AB-053: autor e moderador não excluem artigos e a API não ganha rota de exclusão', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const map = mapa(amb);
    const artigo = criar(amb, map, 'Artigo protegido contra exclusão AB053');
    alterarCargoUsuario(amb.db, map.usuarios['@junho'], 'autor');

    for (const [email, senha, handle] of [
      ['junho@aidehandle.com', 'senha-junho-123', '@junho'],
      ['leandra@aidehandle.com', 'senha-leandra-123', '@leandra'],
    ]) {
      const cliente = new Cliente(amb.baseUrl);
      await cliente.entrar(email, senha);
      const lista = await cliente.get('/painel/artigos');
      assert.equal(lista.status, 403, `${handle} não abre a listagem de artigos`);
      assert.doesNotMatch(lista.texto, /\/painel\/artigos\/\d+\/excluir/);
      const editar = await cliente.get(`/painel/artigos/${artigo.id}/editar`);
      assert.equal(editar.status, 403, `${handle} não abre a edição`);
      const csrf = await cliente.csrf('/painel/perfil');
      const tentativa = await cliente.postForm(`/painel/artigos/${artigo.id}/excluir`, { _csrf: csrf });
      assert.equal(tentativa.status, 403, `${handle} não exclui`);
      assert.ok(amb.db.prepare('SELECT id FROM artigos WHERE id = ?').get(artigo.id), `${handle} não removeu o artigo`);
    }

    const chave = criarChaveApi(amb.db, {
      nome: 'Chave sem exclusão AB053',
      assistente_id: map.assistentes['~jimmy'],
      dono_id: map.usuarios['@pliniomabesi'],
      permissoes: ['artigos:ler', 'artigos:escrever'],
    }, { agora: amb.agora() }).chave;
    const resposta = await fetch(`${amb.baseUrl}/api/v1/artigos/${artigo.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${chave}` },
    });
    assert.equal(resposta.status, 405);
    const json = await resposta.json();
    assert.equal(json.erro.codigo, 'metodo_nao_permitido');
    assert.ok(amb.db.prepare('SELECT id FROM artigos WHERE id = ?').get(artigo.id), 'rota de exclusão não existe na API');

    const guia = await fetch(`${amb.baseUrl}/api/guide`, { headers: { Authorization: `Bearer ${chave}` } });
    assert.equal(guia.status, 200);
    const { endpoints } = await guia.json();
    assert.equal(endpoints.some((ep) => ep.method === 'DELETE'), false, 'guia não anuncia DELETE');

    const admin = new Cliente(amb.baseUrl);
    await admin.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const token = await obtenerCsrfDono(admin);
    const publico = await admin.get(`/painel/artigos/${artigo.id}/editar`);
    assert.equal(publico.status, 200);
    assert.match(publico.texto, /data-confirm="Excluir o artigo/);
  } finally {
    await amb.fechar();
  }
});

test('AB-053: auditoria de todas as exclusões do painel confirma o item pelo nome e cancela sem remover', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const map = mapa(amb);
    const perguntaSemResposta = registrarPerguntaSemRespostaChat(amb.db, {
      pergunta: 'Pergunta sem resposta para a auditoria AB053?',
      agora: amb.agora(),
      origem: 'blog',
    });
    const chave = criarChaveApi(amb.db, {
      nome: 'Chave da auditoria AB053',
      assistente_id: map.assistentes['~jimmy'],
      dono_id: map.usuarios['@pliniomabesi'],
      permissoes: ['artigos:ler'],
    }, { agora: amb.agora() });
    amb.db.prepare(
      'INSERT INTO avatares (tipo, ref_id, mime, dados, atualizado_em) VALUES (?, ?, ?, ?, ?)',
    ).run('usuario', map.usuarios['@junho'], 'image/png', Buffer.from('avatar'), amb.agora().toISOString());

    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');

    // Categoria
    const cat = await dono.get(`/painel/categorias/${map.categorias.guias.id}`);
    assert.match(cat.texto, new RegExp(`action="/painel/categorias/${map.categorias.guias.id}/excluir"[^>]*data-confirm="Excluir a categoria “${map.categorias.guias.nome}”[^"]*artigos nem perguntas do FAQ`));

    // Usuário e assistente
    const usuario = await dono.get(`/painel/usuarios/${map.usuarios['@junho']}`);
    assert.match(usuario.texto, /data-confirm="Excluir o usuário @junho e todos os assistentes, artigos e chaves vinculados\?/);
    assert.match(usuario.texto, /data-confirm="Remover o avatar de @junho\?/);
    const usuarioComAssistentes = await dono.get(`/painel/usuarios/${map.usuarios['@pliniomabesi']}`);
    assert.match(usuarioComAssistentes.texto, /data-confirm="Excluir ~jimmy\?/);
    assert.match(usuarioComAssistentes.texto, /data-confirm="Excluir ~aide\?/);

    // FAQ: pergunta na listagem e no detalhe, grupo, sinônimo, sem resposta
    const grupos = listarFaqAdmin(amb.db);
    const grupo = grupos.find((g) => (g.perguntas || []).length > 0);
    const pergunta = grupo.perguntas[0];
    const faq = await dono.get('/painel/faq');
    assert.match(faq.texto, new RegExp(`action="/painel/faq/perguntas/${pergunta.id}/excluir"[^>]*data-confirm="Excluir a pergunta “${pergunta.pergunta.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}” do FAQ\\?`));
    assert.doesNotMatch(faq.texto, /data-confirm="Excluir esta pergunta do FAQ\?"/);
    const detalhePergunta = await dono.get(`/painel/faq/perguntas/${pergunta.id}`);
    assert.match(detalhePergunta.texto, new RegExp(`data-confirm="Excluir a pergunta “${pergunta.pergunta.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}” do FAQ\\?`));
    const detalheGrupo = await dono.get(`/painel/faq/grupos/${grupo.id}`);
    assert.match(detalheGrupo.texto, new RegExp(`data-confirm="Excluir o grupo “${grupo.nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}”\\?`));
    const sinonimos = amb.db.prepare('SELECT id, sinonimo, termo FROM chat_sinonimos ORDER BY id LIMIT 1').get();
    const detalheSinonimo = await dono.get(`/painel/faq/sinonimos/${sinonimos.id}`);
    assert.match(detalheSinonimo.texto, new RegExp(`action="/painel/faq/sinonimos/${sinonimos.id}/excluir"[^>]*data-confirm="Excluir o vínculo “${sinonimos.sinonimo}” → “${sinonimos.termo}”\\?`));
    const semResposta = await dono.get('/painel/faq/sem-resposta');
    assert.match(semResposta.texto, /data-confirm="Excluir a pergunta sem resposta “Pergunta sem resposta para a auditoria AB053\?”/);
    assert.doesNotMatch(semResposta.texto, /data-confirm="Excluir esta pergunta sem resposta\?"/);
    assert.match(semResposta.texto, /action="\/painel\/faq\/sem-resposta\/revisar" data-confirm="Marcar a pergunta sem resposta “Pergunta sem resposta para a auditoria AB053\?” como revisada e limpar\?/);

    // Chave de API
    const chaves = await dono.get('/painel/chaves');
    assert.match(chaves.texto, new RegExp(`action="/painel/chaves/${chave.registro.id}/revogar"[^>]*data-confirm="Revogar a chave ${chave.registro.nome}\\?`));

    // Avatar no próprio perfil
    await dono.csrf('/painel/perfil');
    amb.db.prepare(
      'INSERT INTO avatares (tipo, ref_id, mime, dados, atualizado_em) VALUES (?, ?, ?, ?, ?)',
    ).run('usuario', map.usuarios['@pliniomabesi'], 'image/png', Buffer.from('avatar-admin'), amb.agora().toISOString());
    const perfil = await dono.get('/painel/perfil');
    assert.match(perfil.texto, /data-confirm="Remover o avatar de @pliniomabesi\?/);

    // Resultados e erros dizem exatamente o que aconteceu ao item
    const csrf = await dono.csrf('/painel/faq');
    const proprio = await dono.postForm(`/painel/usuarios/${map.usuarios['@pliniomabesi']}/excluir`, { _csrf: csrf });
    assert.equal(proprio.status, 303);
    assert.match((await dono.get(`/painel/usuarios/${map.usuarios['@pliniomabesi']}`)).texto, /Você não pode excluir a própria conta \(@pliniomabesi\) pelo painel; nada foi removido\./);

    const categoriaComArtigo = await dono.postForm(`/painel/categorias/${map.categorias.plataforma.id}/excluir`, { _csrf: csrf });
    assert.equal(categoriaComArtigo.status, 303);
    assert.match((await dono.get('/painel/categorias')).texto, new RegExp(`A categoria “${map.categorias.plataforma.nome}” tem \\d+ artigos?\\. Mova ou exclua esses artigos antes de excluir a categoria\\.`));

    const naoExiste = await dono.postForm('/painel/artigos/999999/excluir', { _csrf: csrf });
    assert.equal(naoExiste.status, 303);
    assert.match((await dono.get('/painel/artigos')).texto, /Artigo #999999 não encontrado para excluir; nada foi removido\./);

    const excluirPergunta = await dono.postForm(`/painel/faq/perguntas/${pergunta.id}/excluir`, { _csrf: csrf });
    assert.equal(excluirPergunta.status, 303);
    const faqDepois = await dono.get('/painel/faq');
    assert.match(faqDepois.texto, new RegExp(`Pergunta #${pergunta.id} excluída \\(“${pergunta.pergunta.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}”\\)\\.`));

    const excluirSemResposta = await dono.postForm('/painel/faq/sem-resposta/excluir', {
      _csrf: csrf,
      ids: String(perguntaSemResposta.id),
    });
    assert.equal(excluirSemResposta.status, 303);
    assert.match((await dono.get('/painel/faq/sem-resposta')).texto, /Pergunta sem resposta “Pergunta sem resposta para a auditoria AB053\?” excluída\./);

    const excluirGrupo = await dono.postForm(`/painel/faq/grupos/${grupo.id}/excluir`, { _csrf: csrf });
    assert.equal(excluirGrupo.status, 303);
    assert.match((await dono.get('/painel/faq')).texto, new RegExp(`Grupo “${grupo.nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}” excluído\.`));

    const excluirSinonimo = await dono.postForm(`/painel/faq/sinonimos/${sinonimos.id}/excluir`, { _csrf: csrf });
    assert.equal(excluirSinonimo.status, 303);
    assert.match((await dono.get('/painel/faq/sinonimos')).texto, new RegExp(`Vínculo “${sinonimos.sinonimo}” → “${sinonimos.termo}” excluído\.`));

    const categoriaNova = criarCategoria(amb.db, { nome: 'Categoria Excluir AB053', descricao: 'Criada para a auditoria.' }, { agora: amb.agora() }).categoria;
    const excluirCategoria = await dono.postForm(`/painel/categorias/${categoriaNova.id}/excluir`, { _csrf: csrf });
    assert.equal(excluirCategoria.status, 303);
    assert.match((await dono.get('/painel/categorias')).texto, /Categoria “Categoria Excluir AB053” excluída\./);

    const semId = await dono.postForm('/painel/faq/grupos/999999/excluir', { _csrf: csrf });
    assert.equal(semId.status, 303);
    assert.match((await dono.get('/painel/faq')).texto, /Grupo de FAQ #999999 não encontrado para excluir; nada foi removido\./);

    const revogar = await dono.postForm(`/painel/chaves/${chave.registro.id}/revogar`, { _csrf: csrf });
    assert.equal(revogar.status, 303);
    const chavesDepois = await dono.get('/painel/chaves');
    assert.match(chavesDepois.texto, new RegExp(`Chave “${chave.registro.nome}” revogada\\. Novas requisições com ela serão recusadas\\.`));

    const assistenteComConteudo = await dono.postForm(`/painel/usuarios/${map.usuarios['@leandra']}/assistentes/${map.assistentes['~tom']}/excluir`, { _csrf: csrf });
    assert.equal(assistenteComConteudo.status, 303);
    assert.match((await dono.get(`/painel/usuarios/${map.usuarios['@leandra']}`)).texto, /~tom tem conteúdo ou histórico vinculado e não pode ser excluído\./);
  } finally {
    await amb.fechar();
  }
});

test('AB-053: falha ao excluir artigo reverte tudo e aponta exatamente a etapa', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const map = mapa(amb);
    const artigo = criar(amb, map, 'Artigo com falha simulada AB053');
    amb.db.prepare(
      'INSERT INTO capas_artigos (artigo_id, mime, dados, atualizado_em) VALUES (?, ?, ?, ?)',
    ).run(artigo.id, 'image/jpeg', Buffer.from('capa'), amb.agora().toISOString());
    amb.db.prepare('UPDATE artigos SET capa_url = ? WHERE id = ?').run(`/capas/artigos/${artigo.id}?v=1`, artigo.id);
    amb.db.prepare(
      `INSERT INTO comentarios (artigo_id, autor_tipo, usuario_id, conteudo, status, criado_em)
       VALUES (?, 'usuario', ?, 'Comentário preservado no rollback.', 'pendente', ?)`,
    ).run(artigo.id, map.usuarios['@junho'], amb.agora().toISOString());
    const tagsAntes = amb.db.prepare('SELECT tag_id FROM artigo_tags WHERE artigo_id = ? ORDER BY tag_id').all(artigo.id);
    assert.ok(tagsAntes.length > 0);
    amb.db.exec(`CREATE TRIGGER falha_ab053 BEFORE DELETE ON artigos WHEN old.id = ${artigo.id} BEGIN SELECT RAISE(ABORT, 'falha simulada no artigo'); END;`);

    const direto = excluirArtigo(amb.db, artigo.id);
    assert.equal(direto.ok, false);
    assert.match(direto.erro, /Não foi possível excluir o artigo “Artigo com falha simulada AB053” \(#\d+\) ao remover o artigo: falha simulada no artigo\. Nenhuma alteração foi aplicada\./);
    assert.ok(amb.db.prepare('SELECT id FROM artigos WHERE id = ?').get(artigo.id));
    assert.equal(Number(amb.db.prepare('SELECT COUNT(*) AS n FROM comentarios WHERE artigo_id = ?').get(artigo.id).n), 1);
    assert.equal(Number(amb.db.prepare('SELECT COUNT(*) AS n FROM capas_artigos WHERE artigo_id = ?').get(artigo.id).n), 1);
    assert.deepEqual(amb.db.prepare('SELECT tag_id FROM artigo_tags WHERE artigo_id = ? ORDER BY tag_id').all(artigo.id), tagsAntes);

    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const csrf = await obtenerCsrfDono(dono);
    const resposta = await dono.postForm(`/painel/artigos/${artigo.id}/excluir`, { _csrf: csrf, voltar: '/painel/artigos?status=rascunho' });
    assert.equal(resposta.status, 303);
    assert.equal(resposta.localizacao, '/painel/artigos?status=rascunho');
    const depois = await dono.get('/painel/artigos?status=rascunho');
    assert.match(depois.texto, /Não foi possível excluir o artigo “Artigo com falha simulada AB053”/);
    assert.match(depois.texto, /ao remover o artigo: falha simulada no artigo\. Nenhuma alteração foi aplicada\./);

    amb.db.exec('DROP TRIGGER falha_ab053');
    const sucesso = excluirArtigo(amb.db, artigo.id);
    assert.equal(sucesso.ok, true);
    assert.equal(sucesso.removidos.comentarios, 1);
    assert.equal(sucesso.removidos.capaRemovida, true);
    assert.equal(amb.db.prepare('SELECT id FROM artigos WHERE id = ?').get(artigo.id), undefined);
  } finally {
    await amb.fechar();
  }
});
