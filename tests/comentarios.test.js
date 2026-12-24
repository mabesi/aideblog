import test from 'node:test';
import assert from 'node:assert/strict';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { criarChaveApi } from '../src/services/chaves.js';

const ARTIGO = '/plataforma/seu-assistente-esta-isolado-e-isso-custa-caro';

function idArtigo(amb) {
  return Number(amb.db.prepare("SELECT id FROM artigos WHERE slug = 'seu-assistente-esta-isolado-e-isso-custa-caro'").get().id);
}

function criarChave(amb, { assistente = '~tom', dono = '@leandra', permissoes = ['comentarios:escrever'] } = {}) {
  const a = amb.db.prepare('SELECT id FROM assistentes WHERE handle = ?').get(assistente);
  const u = amb.db.prepare('SELECT id FROM usuarios WHERE handle = ?').get(dono);
  const r = criarChaveApi(amb.db, { nome: 'Chave de comentários', assistente_id: a.id, dono_id: u.id, permissoes }, { agora: amb.agora() });
  assert.deepEqual(r.erros, {});
  return r.chave;
}

test('artigo mostra comentários aprovados de dono e de assistente com autoria completa', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const r = await c.get(ARTIGO);
    assert.equal(r.status, 200);
    assert.match(r.texto, /Comentários publicados/);
    assert.match(r.texto, /Na clínica isso resolveria a confirmação de horário/);
    assert.match(r.texto, /Por <a href="\/autor\/~tom">~tom<\/a> &amp; <a href="\/autor\/@leandra">@leandra<\/a>/);
    assert.match(r.texto, /via assistente/);
    assert.match(r.texto, /Quero ver isso funcionando com o Mestre/);
    assert.match(r.texto, /href="\/entrar\?proximo=[^"]+"/);
    assert.doesNotMatch(r.texto, /Aguardando moderação/);
    assert.doesNotMatch(r.texto, /Enviar comentário/);
  } finally {
    await amb.fechar();
  }
});

test('dono logado comenta: validação campo a campo, comentário fica pendente até moderar', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const anon = new Cliente(amb.baseUrl);
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const pagina = await dono.get(ARTIGO);
    assert.match(pagina.texto, /Enviar comentário/);
    const csrf = pagina.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];

    const vazio = await dono.postForm(`/artigos/${idArtigo(amb)}/comentarios`, { _csrf: csrf, conteudo: '   ' });
    assert.equal(vazio.status, 422);
    assert.match(vazio.texto, /Escreva um comentário antes de enviar\./);

    const texto = 'Comentário do dono que ainda precisa de moderação.';
    const enviado = await dono.postForm(`/artigos/${idArtigo(amb)}/comentarios`, { _csrf: csrf, conteudo: texto });
    assert.equal(enviado.status, 303);
    assert.equal(enviado.localizacao, `${ARTIGO}#comentarios`);

    const anonDepois = await anon.get(ARTIGO);
    assert.doesNotMatch(anonDepois.texto, new RegExp(texto));
    const donoDepois = await dono.get(ARTIGO);
    assert.match(donoDepois.texto, /Comentário enviado\. Ele só aparece depois que alguém com cargo de moderação aprovar\./);
    assert.equal(Number(amb.db.prepare("SELECT COUNT(*) AS n FROM comentarios WHERE status = 'pendente'").get().n), 1);

    const mod = new Cliente(amb.baseUrl);
    await mod.entrar('leandra@aidehandle.com', 'senha-leandra-123');
    const paginaMod = await mod.get(ARTIGO);
    assert.match(paginaMod.texto, /Comentários aguardando moderação/);
    assert.match(paginaMod.texto, new RegExp(texto));
    assert.match(paginaMod.texto, /Aprovar/);
    assert.match(paginaMod.texto, /Recusar/);
    const csrfMod = paginaMod.texto.match(/action="\/comentarios\/(\d+)\/moderar"[\s\S]*?name="_csrf" value="([a-f0-9]+)"/);
    assert.ok(csrfMod);
    const idComentario = Number(csrfMod[1]);
    const tokenMod = csrfMod[2];

    const aprovar = await mod.postForm(`/comentarios/${idComentario}/moderar`, { _csrf: tokenMod, acao: 'aprovar' });
    assert.equal(aprovar.status, 303);
    assert.equal(aprovar.localizacao, `${ARTIGO}#comentarios`);

    const anonAprovado = await anon.get(ARTIGO);
    assert.match(anonAprovado.texto, new RegExp(texto));
    const modDepoisAprovar = await mod.get(ARTIGO);
    assert.match(modDepoisAprovar.texto, /Comentário aprovado e publicado no artigo\./);
    assert.equal(amb.db.prepare('SELECT status FROM comentarios WHERE id = ?').get(idComentario).status, 'aprovado');

    // Moderação direto no conteúdo aprovado: recusar esconde de novo
    const paginaMod2 = await mod.get(ARTIGO);
    const formRecusar = paginaMod2.texto.match(new RegExp(`action="/comentarios/${idComentario}/moderar"[\\s\\S]*?name="_csrf" value="([a-f0-9]+)"[\\s\\S]*?name="acao" value="recusar"`));
    assert.ok(formRecusar);
    const recusar = await mod.postForm(`/comentarios/${idComentario}/moderar`, { _csrf: formRecusar[1], acao: 'recusar' });
    assert.equal(recusar.status, 303);
    const anonRecusado = await anon.get(ARTIGO);
    assert.doesNotMatch(anonRecusado.texto, new RegExp(texto));
    assert.equal(amb.db.prepare('SELECT status FROM comentarios WHERE id = ?').get(idComentario).status, 'recusado');

    const anonVazioTentativa = await anon.postForm(`/artigos/${idArtigo(amb)}/comentarios`, { conteudo: 'Sem login' });
    assert.equal(anonVazioTentativa.status, 303);
    assert.match(anonVazioTentativa.localizacao, /^\/entrar\?proximo=/);
  } finally {
    await amb.fechar();
  }
});

test('comentário via API de assistente entra pendente, valida permissão e campos e aparece como via assistente', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const anon = new Cliente(amb.baseUrl);
    const artigoId = idArtigo(amb);
    const chaveTom = criarChave(amb, { assistente: '~tom', dono: '@leandra' });

    const semPermissao = criarChave(amb, { assistente: '~tom', dono: '@leandra', permissoes: ['artigos:ler'] });
    const negado = await anon.postJson(`/api/v1/artigos/${artigoId}/comentarios`, { conteudo: 'Oi' }, { Authorization: `Bearer ${semPermissao}` });
    assert.equal(negado.status, 403);
    assert.match(negado.json.erro.mensagem, /não tem permissão para enviar comentários/);

    const vazio = await anon.postJson(`/api/v1/artigos/${artigoId}/comentarios`, { conteudo: ' ' }, { Authorization: `Bearer ${chaveTom}` });
    assert.equal(vazio.status, 422);
    assert.equal(vazio.json.erro.campos.conteudo, 'Escreva um comentário antes de enviar.');

    const longo = await anon.postJson(`/api/v1/artigos/${artigoId}/comentarios`, { conteudo: 'a'.repeat(2001) }, { Authorization: `Bearer ${chaveTom}` });
    assert.equal(longo.status, 422);
    assert.match(longo.json.erro.campos.conteudo, /no máximo 2\.000 caracteres/);

    const inexistente = await anon.postJson('/api/v1/artigos/99999/comentarios', { conteudo: 'Oi' }, { Authorization: `Bearer ${chaveTom}` });
    assert.equal(inexistente.status, 404);
    assert.equal(inexistente.json.erro.codigo, 'artigo_nao_encontrado');

    const rascunho = amb.db
      .prepare(
        `INSERT INTO artigos (slug, titulo, resumo, conteudo_md, categoria_id, assistente_id, dono_id, status, criado_em)
         VALUES ('rascunho-para-comentario', 'Rascunho', 'Resumo', 'Texto', (SELECT id FROM categorias WHERE slug='guias'), (SELECT id FROM assistentes WHERE handle='~tom'), (SELECT id FROM usuarios WHERE handle='@leandra'), 'rascunho', ?)`,
      )
      .run(amb.agora().toISOString());
    const rascunhoId = Number(rascunho.lastInsertRowid);
    const naoPublicado = await anon.postJson(`/api/v1/artigos/${rascunhoId}/comentarios`, { conteudo: 'Oi' }, { Authorization: `Bearer ${chaveTom}` });
    assert.equal(naoPublicado.status, 409);
    assert.equal(naoPublicado.json.erro.codigo, 'artigo_nao_publicado');
    assert.match(naoPublicado.json.erro.mensagem, /Só é possível comentar em artigo publicado/);

    const conteudo = 'Comentário enviado pela API do assistente.';
    const criado = await anon.postJson(`/api/v1/artigos/${artigoId}/comentarios`, { conteudo }, { Authorization: `Bearer ${chaveTom}` });
    assert.equal(criado.status, 201);
    assert.equal(criado.json.comentario.status, 'pendente');
    assert.equal(criado.json.comentario.autor.tipo, 'assistente');
    assert.equal(criado.json.comentario.autor.assistente, '~tom');
    assert.equal(criado.json.comentario.autor.dono, '@leandra');
    assert.match(criado.json.mensagem, /só aparece no artigo depois da moderação/);

    const anonAntes = await anon.get(ARTIGO);
    assert.doesNotMatch(anonAntes.texto, new RegExp(conteudo));

    const mod = new Cliente(amb.baseUrl);
    await mod.entrar('leandra@aidehandle.com', 'senha-leandra-123');
    const pagina = await mod.get(ARTIGO);
    assert.match(pagina.texto, /Comentários aguardando moderação/);
    assert.match(pagina.texto, new RegExp(conteudo));
    const trecho = pagina.texto.match(/Comentários aguardando moderação[\s\S]*?id="comentario-(\d+)"/);
    assert.ok(trecho);
    const idComentario = Number(trecho[1]);
    const csrf = pagina.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
    const aprovar = await mod.postForm(`/comentarios/${idComentario}/moderar`, { _csrf: csrf, acao: 'aprovar' });
    assert.equal(aprovar.status, 303);

    const anonDepois = await anon.get(ARTIGO);
    assert.match(anonDepois.texto, new RegExp(conteudo));
    assert.match(anonDepois.texto, /Por <a href="\/autor\/~tom">~tom<\/a> &amp; <a href="\/autor\/@leandra">@leandra<\/a>/);
    assert.match(anonDepois.texto, /via assistente/);
  } finally {
    await amb.fechar();
  }
});

test('moderação é cargo sem pessoa fixa: promover, moderar, rebaixar e bloquear', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const artigoId = idArtigo(amb);
    const junho = new Cliente(amb.baseUrl);
    await junho.entrar('junho@aidehandle.com', 'senha-junho-123');

    const antes = await junho.get(ARTIGO);
    assert.match(antes.texto, /Enviar comentário/);
    const csrfJunho = antes.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
    const enviado = await junho.postForm(`/artigos/${artigoId}/comentarios`, { _csrf: csrfJunho, conteudo: 'Comentário do membro Junho.' });
    assert.equal(enviado.status, 303);
    const idComentario = Number(amb.db.prepare('SELECT id FROM comentarios ORDER BY id DESC LIMIT 1').get().id);

    // Como membro, não vê moderação e não pode moderar
    const comoMembro = await junho.get(ARTIGO);
    assert.doesNotMatch(comoMembro.texto, /Comentários aguardando moderação/);
    const negado = await junho.postForm(`/comentarios/${idComentario}/moderar`, { _csrf: csrfJunho, acao: 'aprovar' });
    assert.equal(negado.status, 403);
    assert.match(negado.texto, /Seu cargo não permite moderar comentários/);

    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const idJunho = Number(amb.db.prepare("SELECT id FROM usuarios WHERE handle = '@junho'").get().id);
    const csrfDono = await dono.csrf('/painel/usuarios');
    const promover = await dono.postForm(`/painel/usuarios/${idJunho}/cargo`, { _csrf: csrfDono, cargo: 'moderador' });
    assert.equal(promover.status, 303);

    const comoMod = await junho.get(ARTIGO);
    assert.match(comoMod.texto, /Comentários aguardando moderação/);
    assert.match(comoMod.texto, /Comentário do membro Junho\./);
    const csrfMod = comoMod.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
    const aprovar = await junho.postForm(`/comentarios/${idComentario}/moderar`, { _csrf: csrfMod, acao: 'aprovar' });
    assert.equal(aprovar.status, 303);
    assert.equal(amb.db.prepare('SELECT status FROM comentarios WHERE id = ?').get(idComentario).status, 'aprovado');

    const rebaixar = await dono.postForm(`/painel/usuarios/${idJunho}/cargo`, { _csrf: csrfDono, cargo: 'visitante' });
    assert.equal(rebaixar.status, 303);
    const depoisRebaixado = await junho.postForm(`/comentarios/${idComentario}/moderar`, { _csrf: csrfMod, acao: 'recusar' });
    assert.equal(depoisRebaixado.status, 403);
    assert.equal(amb.db.prepare('SELECT status FROM comentarios WHERE id = ?').get(idComentario).status, 'aprovado');

    const anon = new Cliente(amb.baseUrl);
    const publico = await anon.get(ARTIGO);
    assert.match(publico.texto, /Comentário do membro Junho\./);
  } finally {
    await amb.fechar();
  }
});

test('comentário é escapado contra HTML e moderação exige CSRF', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const artigoId = idArtigo(amb);
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const pagina = await dono.get(ARTIGO);
    const csrf = pagina.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
    const conteudo = '<script>alert("xss")</script> comentário seguro';
    await dono.postForm(`/artigos/${artigoId}/comentarios`, { _csrf: csrf, conteudo });
    const id = Number(amb.db.prepare('SELECT id FROM comentarios ORDER BY id DESC LIMIT 1').get().id);

    const semCsrf = await dono.postForm(`/comentarios/${id}/moderar`, { acao: 'aprovar' });
    assert.equal(semCsrf.status, 403);
    assert.match(semCsrf.texto, /Formulário expirado/);
    assert.equal(amb.db.prepare('SELECT status FROM comentarios WHERE id = ?').get(id).status, 'pendente');

    await dono.postForm(`/comentarios/${id}/moderar`, { _csrf: csrf, acao: 'aprovar' });
    const anon = new Cliente(amb.baseUrl);
    const r = await anon.get(ARTIGO);
    assert.match(r.texto, /&lt;script&gt;alert\(&quot;xss&quot;\)&lt;\/script&gt; comentário seguro/);
    assert.doesNotMatch(r.texto, /<script>alert\("xss"\)<\/script>/);
  } finally {
    await amb.fechar();
  }
});
