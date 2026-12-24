import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { abrirBanco } from '../src/db/banco.js';
import { MIGRACAO_FAQ_DESTINO_AB015, garantirDestinosFaqAb015 } from '../src/db/migracoes.js';
import {
  listarFaqPublico, listarFaqAdmin, montarFaqPublicoJson, resolverRespostaFaq, normalizarDestinoFaq,
} from '../src/services/faq.js';
import { montarBaseChat, gerarRespostaChat } from '../src/services/chat.js';
import { sha256 } from '../src/lib/senha.js';

const AGORA = new Date('2026-12-22T12:00:00.000Z');
const OLD_CONTATO =
  'Use a página de Contato para enviar uma mensagem pelo formulário, por e-mail ou pelas redes sociais. Também é possível conversar com o assistente no chat do blog para dúvidas rápidas.';

function extrairJsonLd(html) {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
}

function perguntasAdmin(db) {
  return listarFaqAdmin(db).flatMap((g) => g.perguntas.map((p) => ({ ...p, grupo_nome: g.nome })));
}

function acharPerguntaAdmin(db, texto) {
  const item = perguntasAdmin(db).find((p) => p.pergunta === texto);
  assert.ok(item, `pergunta não encontrada: ${texto}`);
  return item;
}

test('classificação inicial do FAQ por destino e adaptação por site', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const db = amb.db;
    const todas = perguntasAdmin(db);
    assert.equal(todas.length, 108);
    assert.equal(todas.filter((p) => p.destino === 'blog').length, 6);
    assert.equal(todas.filter((p) => p.destino === 'ambos').length, 102);
    const destinos = Object.fromEntries(todas.map((p) => [p.pergunta, p.destino]));
    for (const pergunta of [
      'Quem escreve os artigos do AideBlog?',
      'Por que aparece “Por ~handle & @user” no autor?',
      'Posso comentar nos artigos?',
      'O que posso aprender aqui?',
      'Como acompanho as novidades do blog?',
    ]) {
      assert.equal(destinos[pergunta], 'blog', pergunta);
    }
    for (const pergunta of [
      'O que é o AideHandle?',
      'Quem decide o que meu assistente pode fazer?',
      'O que são os selos Founder, Pioneer e Backer?',
      'Como um assistente ajuda em uma loja?',
      'O AideBlog substitui o atendimento humano?',
      'Como falo com a equipe?',
      'Onde encontro as regras de privacidade e uso?',
      'Como publicar um artigo no AideBlog?',
    ]) {
      assert.equal(destinos[pergunta], 'ambos', pergunta);
    }
    assert.ok(!todas.some((p) => p.destino === 'aidehandle'), 'conteúdo inicial não tem pergunta exclusiva do AideHandle');
    assert.equal(db.infoFaqDestinos.aplicada, true);
    assert.equal(db.prepare('SELECT valor FROM configuracoes WHERE chave = ?').get(MIGRACAO_FAQ_DESTINO_AB015).valor, '1');

    assert.equal(resolverRespostaFaq('Use {site} e {{site}}.', 'blog'), 'Use AideBlog e AideBlog.');
    assert.equal(resolverRespostaFaq('Use {site}.', 'aidehandle'), 'Use AideHandle.');
    assert.equal(resolverRespostaFaq('Sem marca.', 'outro'), 'Sem marca.');
    assert.equal(normalizarDestinoFaq('AIDEHANDLE'), 'aidehandle');
    assert.equal(normalizarDestinoFaq('blog'), 'blog');
    assert.equal(normalizarDestinoFaq('ambos'), 'ambos');
    assert.equal(normalizarDestinoFaq('qualquer'), null);
    assert.equal(normalizarDestinoFaq(undefined), 'ambos');

    const publicosBlog = listarFaqPublico(db, { destino: 'blog', site: 'blog' });
    assert.equal(publicosBlog.flatMap((g) => g.perguntas).length, 108);
    assert.ok(publicosBlog.flatMap((g) => g.perguntas).every((p) => p.destino === 'blog' || p.destino === 'ambos'));
    const contato = publicosBlog.flatMap((g) => g.perguntas).find((p) => p.pergunta === 'Como falo com a equipe?');
    assert.match(contato.resposta, /página de Contato do AideBlog/);
    assert.match(contato.resposta, /No AideBlog, também é possível/);
    assert.doesNotMatch(contato.resposta, /\{site\}/);
    const regras = publicosBlog.flatMap((g) => g.perguntas).find((p) => p.pergunta === 'Onde encontro as regras de privacidade e uso?');
    assert.match(regras.resposta, /Termos de Uso do AideBlog/);
    assert.doesNotMatch(regras.resposta, /\{site\}/);

    const c = new Cliente(amb.baseUrl);
    const faq = await c.get('/faq');
    assert.equal(faq.status, 200);
    assert.match(faq.texto, /Use a página de Contato do AideBlog/);
    assert.match(faq.texto, /No AideBlog, também é possível conversar/);
    assert.match(faq.texto, /Termos de Uso do AideBlog/);
    assert.doesNotMatch(faq.texto, /\{site\}/);
    assert.doesNotMatch(faq.texto, /página de Contato do AideHandle/);
    const faqLd = extrairJsonLd(faq.texto).find((b) => b['@type'] === 'FAQPage');
    assert.equal(faqLd.mainEntity.length, 108);
    const contatoLd = faqLd.mainEntity.find((q) => q.name === 'Como falo com a equipe?');
    assert.match(contatoLd.acceptedAnswer.text, /página de Contato do AideBlog/);
    assert.doesNotMatch(contatoLd.acceptedAnswer.text, /\{site\}/);

    const jsonAideHandle = montarFaqPublicoJson(db, { site: 'aidehandle' });
    assert.equal(jsonAideHandle.site, 'aidehandle');
    assert.equal(jsonAideHandle.grupos.flatMap((g) => g.perguntas).length, 108);
    const contatoJson = jsonAideHandle.grupos.flatMap((g) => g.perguntas).find((p) => p.pergunta === 'Como falo com a equipe?');
    assert.match(contatoJson.resposta, /página de Contato do AideHandle/);
    assert.match(contatoJson.resposta, /No AideHandle, também é possível/);
    assert.doesNotMatch(contatoJson.resposta, /\{site\}/);
    const regrasJson = jsonAideHandle.grupos.flatMap((g) => g.perguntas).find((p) => p.pergunta === 'Onde encontro as regras de privacidade e uso?');
    assert.match(regrasJson.resposta, /Termos de Uso do AideHandle/);

    const baseChat = montarBaseChat(db, { agora: amb.agora() });
    const contatoBase = baseChat.qa.find((item) => item.question === 'Como falo com a equipe?');
    assert.ok(contatoBase);
    assert.match(contatoBase.answer, /página de Contato do AideBlog/);
  } finally {
    await amb.fechar();
  }
});

test('GET /faq.json público com grupos, perguntas, respostas, ordem, destino, somente publicados e cache por ETag', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const resposta = await c.get('/faq.json');
    assert.equal(resposta.status, 200);
    assert.match(resposta.headers.get('content-type'), /application\/json/);
    const etag = resposta.headers.get('etag');
    assert.match(etag, /^"faq-[a-f0-9]{64}"$/);
    assert.match(resposta.headers.get('cache-control'), /public/);
    assert.match(resposta.headers.get('cache-control'), /max-age=\d+/);
    assert.equal(resposta.json.site, 'aidehandle');
    assert.deepEqual(Object.keys(resposta.json).sort(), ['categorias', 'grupos', 'site', 'versao']);
    assert.match(resposta.json.versao, /^[a-f0-9]{64}$/);
    assert.equal(resposta.json.categorias.length, 6);
    assert.deepEqual(resposta.json.categorias.map((c) => c.nome), ['Plataforma', 'Assistentes', 'Lojas', 'Segurança', 'Guias', 'Comunidade']);
    assert.equal(resposta.json.grupos.length, 7);
    assert.deepEqual(
      resposta.json.grupos.map((g) => g.nome),
      ['Começando do zero', 'Básico da plataforma', 'Técnico', 'O blog', 'A plataforma', 'Assistentes no dia a dia', 'Participação e contato'],
    );
    assert.deepEqual(resposta.json.grupos.map((g) => g.ordem), [1, 2, 3, 4, 5, 6, 7]);
    for (const grupo of resposta.json.grupos) {
      assert.deepEqual(Object.keys(grupo).sort(), ['id', 'nome', 'ordem', 'perguntas']);
      assert.ok(Number.isInteger(grupo.ordem));
      assert.ok(Array.isArray(grupo.perguntas));
      const ordens = grupo.perguntas.map((p) => p.ordem);
      assert.deepEqual(ordens, [...ordens].sort((a, b) => a - b));
      for (const pergunta of grupo.perguntas) {
        assert.deepEqual(Object.keys(pergunta).sort(), ['categoria', 'categoria_slug', 'destino', 'id', 'ordem', 'pergunta', 'resposta', 'subcategoria']);
        assert.ok(pergunta.categoria && pergunta.subcategoria);
        assert.ok(['blog', 'aidehandle', 'ambos'].includes(pergunta.destino));
        assert.ok(Number.isInteger(pergunta.ordem));
        assert.ok(pergunta.pergunta.length > 0 && pergunta.resposta.length > 0);
        assert.doesNotMatch(pergunta.resposta, /\{site\}/);
      }
    }
    const perguntasJson = resposta.json.grupos.flatMap((g) => g.perguntas);
    assert.equal(perguntasJson.length, 108);
    const contatoJson = perguntasJson.find((p) => p.pergunta === 'Como falo com a equipe?');
    assert.equal(contatoJson.destino, 'ambos');
    assert.match(contatoJson.resposta, /página de Contato do AideHandle/);
    const regrasJson = perguntasJson.find((p) => p.pergunta === 'Onde encontro as regras de privacidade e uso?');
    assert.match(regrasJson.resposta, /Termos de Uso do AideHandle/);
    // Sem dado de usuário nem metadados internos do painel
    const textoJson = JSON.stringify(resposta.json);
    assert.doesNotMatch(textoJson, /@aidehandle\.com|plinio|pliniomabesi|senha_hash|criado_em|atualizado_em|publicado\":|publicado_em/);

    // Revalidação: ETag igual devolve 304 sem corpo; diferente devolve 200 com o mesmo ETag
    const cache = await c.get('/faq.json', { 'If-None-Match': etag });
    assert.equal(cache.status, 304);
    assert.equal(cache.texto, '');
    assert.equal(cache.headers.get('etag'), etag);
    assert.match(cache.headers.get('cache-control'), /public/);
    const fraco = await c.get('/faq.json', { 'If-None-Match': `W/${etag}` });
    assert.equal(fraco.status, 304);
    const outroEtag = await c.get('/faq.json', { 'If-None-Match': '"faq-outro"' });
    assert.equal(outroEtag.status, 200);
    assert.equal(outroEtag.headers.get('etag'), etag);
    assert.deepEqual(outroEtag.json, resposta.json);

    // Adaptação por site via query e por negociação de conteúdo/alias
    const jsonBlog = await c.get('/faq.json?site=blog');
    assert.equal(jsonBlog.status, 200);
    assert.equal(jsonBlog.json.site, 'blog');
    assert.notEqual(jsonBlog.headers.get('etag'), etag);
    assert.match(
      jsonBlog.json.grupos.flatMap((g) => g.perguntas).find((p) => p.pergunta === 'Como falo com a equipe?').resposta,
      /página de Contato do AideBlog/,
    );
    const porFormato = await c.get('/faq?formato=json');
    assert.equal(porFormato.status, 200);
    assert.match(porFormato.headers.get('content-type'), /application\/json/);
    assert.equal(porFormato.json.site, 'blog');
    assert.match(porFormato.json.grupos.flatMap((g) => g.perguntas).find((p) => p.pergunta === 'Onde encontro as regras de privacidade e uso?').resposta, /do AideBlog/);
    assert.equal(porFormato.headers.get('etag'), jsonBlog.headers.get('etag'));
    const porAccept = await c.get('/faq', { Accept: 'application/json' });
    assert.equal(porAccept.status, 200);
    assert.equal(porAccept.json.site, 'blog');
    const alias = await c.get('/api/faq');
    assert.equal(alias.status, 200);
    assert.equal(alias.headers.get('etag'), etag);
    assert.deepEqual(alias.json, resposta.json);
    const aliasV1 = await c.get('/api/v1/faq');
    assert.equal(aliasV1.status, 200);
    assert.deepEqual(aliasV1.json, resposta.json);

    // Publicação/edição altera o ETag e o conteúdo lido
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const painel = await dono.get('/painel/faq');
    const csrf = painel.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
    const alvo = acharPerguntaAdmin(amb.db, 'Posso comentar nos artigos?');
    const despublicar = await dono.postForm(`/painel/faq/perguntas/${alvo.id}`, {
      _csrf: csrf,
      grupo_id: String(alvo.grupo_id),
      pergunta: alvo.pergunta,
      resposta: alvo.resposta,
      ordem: String(alvo.ordem),
      destino: alvo.destino,
    });
    assert.equal(despublicar.status, 303);
    const depois = await c.get('/faq.json');
    assert.equal(depois.status, 200);
    assert.notEqual(depois.headers.get('etag'), etag);
    assert.ok(!depois.json.grupos.flatMap((g) => g.perguntas).some((p) => p.pergunta === 'Posso comentar nos artigos?'));
    const comEtagAntigo = await c.get('/faq.json', { 'If-None-Match': etag });
    assert.equal(comEtagAntigo.status, 200);
    assert.equal(comEtagAntigo.headers.get('etag'), depois.headers.get('etag'));
    const faqHtml = await c.get('/faq');
    assert.doesNotMatch(faqHtml.texto, /Posso comentar nos artigos\?/);
    assert.equal(extrairJsonLd(faqHtml.texto).find((b) => b['@type'] === 'FAQPage').mainEntity.length, 107);
  } finally {
    await amb.fechar();
  }
});

test('painel edita destino, blog e chat usam só blog/ambos e JSON entrega todos os publicados com destino', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const painel = await dono.get('/painel/faq');
    assert.equal(painel.status, 200);
    assert.match(painel.texto, /\/faq\.json/);
    assert.match(painel.texto, /\{site\}/);
    const csrf = painel.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
    const grupos = listarFaqAdmin(amb.db);
    const grupoDia = grupos.find((g) => g.nome === 'Assistentes no dia a dia');
    assert.ok(grupoDia);
    const detalheGrupoDia = await dono.get(`/painel/faq/grupos/${grupoDia.id}`);
    assert.equal(detalheGrupoDia.status, 200);
    assert.match(detalheGrupoDia.texto, new RegExp(`id="nova-pergunta-${grupoDia.id}-destino" name="destino"`));
    const detalhePerguntaDia = await dono.get(`/painel/faq/perguntas/${grupoDia.perguntas[0].id}`);
    assert.equal(detalhePerguntaDia.status, 200);
    assert.match(detalhePerguntaDia.texto, new RegExp(`id="faq-pergunta-${grupoDia.perguntas[0].id}-destino" name="destino"`));
    assert.match(detalheGrupoDia.texto, /<option value="blog"[^>]*>Só blog \(AideBlog\)<\/option>/);
    assert.match(detalheGrupoDia.texto, /<option value="aidehandle"[^>]*>Só AideHandle<\/option>/);
    assert.match(detalheGrupoDia.texto, /<option value="ambos"[^>]*>Blog e AideHandle \(ambos\)<\/option>/);

    const invalido = await dono.postForm('/painel/faq/perguntas', {
      _csrf: csrf,
      grupo_id: String(grupoDia.id),
      pergunta: 'Pergunta com destino inválido?',
      resposta: 'Não deve salvar.',
      ordem: '50',
      destino: 'invalido',
      publicado: '1',
    });
    assert.equal(invalido.status, 422);
    assert.match(invalido.texto, /Escolha um destino válido para a pergunta: blog, AideHandle ou ambos\./);
    assert.match(invalido.texto, /Pergunta com destino inválido\?/);
    assert.ok(!perguntasAdmin(amb.db).some((p) => p.pergunta === 'Pergunta com destino inválido?'));

    async function criarPergunta(dados) {
      const corpo = {
        _csrf: csrf,
        grupo_id: String(grupoDia.id),
        ...dados,
      };
      if (!('publicado' in dados)) corpo.publicado = '1';
      if (corpo.publicado === undefined || corpo.publicado === null || corpo.publicado === false) {
        delete corpo.publicado;
      }
      const r = await dono.postForm('/painel/faq/perguntas', corpo);
      assert.equal(r.status, 303, `criar pergunta: ${JSON.stringify(dados)}`);
    }
    await criarPergunta({
      pergunta: 'Pergunta só do AideHandle?',
      resposta: 'Resposta exclusiva xilofoneazul do AideHandle.',
      ordem: '10',
      destino: 'aidehandle',
    });
    await criarPergunta({
      pergunta: 'Pergunta só do blog?',
      resposta: 'Resposta exclusiva segredo verde do blog.',
      ordem: '11',
      destino: 'blog',
    });
    await criarPergunta({
      pergunta: 'Pergunta para os dois?',
      resposta: 'Resposta para {site} sobre segredo comum compartilhado.',
      ordem: '12',
      destino: 'ambos',
    });
    await criarPergunta({
      pergunta: 'Pergunta ainda oculta?',
      resposta: 'Resposta que só aparece depois de publicar.',
      ordem: '13',
      destino: 'ambos',
      publicado: undefined,
    });

    const blog = new Cliente(amb.baseUrl);
    let faqBlog = await blog.get('/faq');
    assert.match(faqBlog.texto, /Pergunta só do blog\?/);
    assert.match(faqBlog.texto, /Resposta exclusiva segredo verde do blog\./);
    assert.match(faqBlog.texto, /Pergunta para os dois\?/);
    assert.match(faqBlog.texto, /Resposta para AideBlog sobre segredo comum compartilhado\./);
    assert.doesNotMatch(faqBlog.texto, /Resposta para AideHandle sobre segredo comum/);
    assert.doesNotMatch(faqBlog.texto, /Pergunta só do AideHandle\?/);
    assert.doesNotMatch(faqBlog.texto, /xilofoneazul/);
    assert.doesNotMatch(faqBlog.texto, /Pergunta ainda oculta\?/);
    assert.doesNotMatch(faqBlog.texto, /\{site\}/);
    const faqLd = extrairJsonLd(faqBlog.texto).find((b) => b['@type'] === 'FAQPage');
    assert.ok(faqLd.mainEntity.some((q) => q.name === 'Pergunta para os dois?'));
    assert.match(faqLd.mainEntity.find((q) => q.name === 'Pergunta para os dois?').acceptedAnswer.text, /Resposta para AideBlog/);
    assert.ok(!faqLd.mainEntity.some((q) => q.name === 'Pergunta só do AideHandle?'));
    assert.ok(!faqLd.mainEntity.some((q) => q.name === 'Pergunta ainda oculta?'));

    const json = await blog.get('/faq.json');
    assert.equal(json.status, 200);
    const perguntasJson = json.json.grupos.flatMap((g) => g.perguntas);
    const jsonAide = perguntasJson.find((p) => p.pergunta === 'Pergunta só do AideHandle?');
    assert.equal(jsonAide.destino, 'aidehandle');
    const jsonBlog = perguntasJson.find((p) => p.pergunta === 'Pergunta só do blog?');
    assert.equal(jsonBlog.destino, 'blog');
    const jsonAmbos = perguntasJson.find((p) => p.pergunta === 'Pergunta para os dois?');
    assert.equal(jsonAmbos.destino, 'ambos');
    assert.equal(jsonAmbos.resposta, 'Resposta para AideHandle sobre segredo comum compartilhado.');
    assert.ok(!perguntasJson.some((p) => p.pergunta === 'Pergunta ainda oculta?'));
    assert.doesNotMatch(JSON.stringify(json.json), /\{site\}/);

    // Editar destino de uma pergunta existente reflete no blog, no JSON-LD e no JSON
    const comentar = acharPerguntaAdmin(amb.db, 'Posso comentar nos artigos?');
    const mover = await dono.postForm(`/painel/faq/perguntas/${comentar.id}`, {
      _csrf: csrf,
      grupo_id: String(comentar.grupo_id),
      pergunta: comentar.pergunta,
      resposta: comentar.resposta,
      ordem: String(comentar.ordem),
      destino: 'aidehandle',
      publicado: '1',
    });
    assert.equal(mover.status, 303);
    assert.equal(acharPerguntaAdmin(amb.db, 'Posso comentar nos artigos?').destino, 'aidehandle');
    faqBlog = await blog.get('/faq');
    assert.doesNotMatch(faqBlog.texto, /Posso comentar nos artigos\?/);
    assert.ok(!extrairJsonLd(faqBlog.texto).find((b) => b['@type'] === 'FAQPage').mainEntity.some((q) => q.name === 'Posso comentar nos artigos?'));
    const jsonDepoisMover = await blog.get('/faq.json');
    assert.equal(
      jsonDepoisMover.json.grupos.flatMap((g) => g.perguntas).find((p) => p.pergunta === 'Posso comentar nos artigos?').destino,
      'aidehandle',
    );

    // Publicar pergunta oculta muda o JSON e o ETag
    const etagAntes = jsonDepoisMover.headers.get('etag');
    const oculta = acharPerguntaAdmin(amb.db, 'Pergunta ainda oculta?');
    const publicar = await dono.postForm(`/painel/faq/perguntas/${oculta.id}`, {
      _csrf: csrf,
      grupo_id: String(oculta.grupo_id),
      pergunta: oculta.pergunta,
      resposta: oculta.resposta,
      ordem: String(oculta.ordem),
      destino: oculta.destino,
      publicado: '1',
    });
    assert.equal(publicar.status, 303);
    const jsonPublicado = await blog.get('/faq.json');
    assert.notEqual(jsonPublicado.headers.get('etag'), etagAntes);
    assert.ok(jsonPublicado.json.grupos.flatMap((g) => g.perguntas).some((p) => p.pergunta === 'Pergunta ainda oculta?'));
    assert.match((await blog.get('/faq')).texto, /Pergunta ainda oculta\?/);

    // Grupo oculto inteiro (com pergunta publicada) some do blog, do chat e do JSON; publicar traz de volta
    const grupoOculto = await dono.postForm('/painel/faq/grupos', {
      _csrf: csrf,
      nome: 'Grupo oculto do teste',
      ordem: '99',
    });
    assert.equal(grupoOculto.status, 303);
    const grupoOcultoDb = listarFaqAdmin(amb.db).find((g) => g.nome === 'Grupo oculto do teste');
    assert.equal(grupoOcultoDb.publicado, false);
    const perguntaGrupoOculto = await dono.postForm('/painel/faq/perguntas', {
      _csrf: csrf,
      grupo_id: String(grupoOcultoDb.id),
      pergunta: 'Pergunta de grupo oculto?',
      resposta: 'Não deve aparecer enquanto o grupo estiver oculto.',
      ordem: '1',
      destino: 'ambos',
      publicado: '1',
    });
    assert.equal(perguntaGrupoOculto.status, 303);
    const jsonComGrupoOculto = await blog.get('/faq.json');
    assert.ok(!jsonComGrupoOculto.json.grupos.some((g) => g.nome === 'Grupo oculto do teste'));
    assert.doesNotMatch((await blog.get('/faq')).texto, /Pergunta de grupo oculto\?/);
    const publicarGrupo = await dono.postForm(`/painel/faq/grupos/${grupoOcultoDb.id}`, {
      _csrf: csrf,
      nome: 'Grupo oculto do teste',
      ordem: '99',
      publicado: '1',
    });
    assert.equal(publicarGrupo.status, 303);
    const jsonComGrupoPublicado = await blog.get('/faq.json');
    assert.ok(jsonComGrupoPublicado.json.grupos.some((g) => g.nome === 'Grupo oculto do teste'));
    assert.notEqual(jsonComGrupoPublicado.headers.get('etag'), jsonComGrupoOculto.headers.get('etag'));

    // Chat do blog: só blog/ambos, com resposta adaptada ao AideBlog; item só do AideHandle fica fora da base
    const chamadas = [];
    const fetchFake = async (url, opcoes) => {
      chamadas.push({ url, corpo: JSON.parse(opcoes.body) });
      return {
        ok: true,
        json: async () => ({ choices: [{ message: { content: 'SEM_RESPOSTA' } }] }),
      };
    };
    const configChat = {
      chatModelProvider: 'openai',
      chatModelName: 'modelo-teste',
      chatModelApiKey: 'segredo_teste',
      chatModelBaseUrl: 'http://provedor.fake/v1',
      chatModelTimeoutMs: 5000,
      chatMaxPergunta: 500,
      chatLimitePorVisitante: 20,
      chatJanelaMinutos: 10,
    };
    const base = montarBaseChat(amb.db, { agora: amb.agora() });
    const respostasBase = base.qa.map((item) => item.answer).join('\n');
    assert.match(respostasBase, /Resposta exclusiva segredo verde do blog\./);
    assert.match(respostasBase, /Resposta para AideBlog sobre segredo comum compartilhado\./);
    assert.doesNotMatch(respostasBase, /xilofoneazul/);
    assert.doesNotMatch(respostasBase, /\{site\}/);

    const rBlog = await gerarRespostaChat({
      db: amb.db,
      config: configChat,
      mensagem: 'Pergunta só do blog?',
      visitanteHash: sha256('visitante-2'),
      agora: amb.agora(),
      fetchImpl: fetchFake,
    });
    assert.equal(rBlog.ok, true);
    assert.equal(rBlog.semBase, false);
    assert.equal(chamadas.length, 0, 'resposta direta do blog não chama o modelo');
    assert.match(rBlog.resposta, /Resposta exclusiva segredo verde do blog\./);

    const rAmbos = await gerarRespostaChat({
      db: amb.db,
      config: configChat,
      mensagem: 'Pergunta para os dois?',
      visitanteHash: sha256('visitante-3'),
      agora: amb.agora(),
      fetchImpl: fetchFake,
    });
    assert.equal(rAmbos.semBase, false);
    assert.equal(chamadas.length, 0, 'resposta direta de ambos não chama o modelo');
    assert.match(rAmbos.resposta, /Resposta para AideBlog sobre segredo comum compartilhado\./);

    const rSoAideHandle = await gerarRespostaChat({
      db: amb.db,
      config: configChat,
      mensagem: 'xilofoneazul',
      visitanteHash: sha256('visitante-1'),
      agora: amb.agora(),
      fetchImpl: fetchFake,
    });
    assert.equal(rSoAideHandle.ok, true);
    assert.equal(rSoAideHandle.semBase, true);
    assert.equal(chamadas.length, 1, 'item só do AideHandle não entra na base do chat do blog');
    assert.doesNotMatch(chamadas[0].corpo.messages[0].content, /xilofoneazul/);
    assert.doesNotMatch(chamadas[0].corpo.messages[0].content, /Resposta exclusiva xilofoneazul/);
  } finally {
    await amb.fechar();
  }
});

test('migração AB-015 classifica FAQ de banco antigo, adapta respostas iniciais, preserva edições e marca uma vez', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aideblog-ab015-'));
  const arquivo = path.join(dir, 'antigo.sqlite');
  try {
    const antigo = new DatabaseSync(arquivo);
    antigo.exec(`
      CREATE TABLE faq_grupos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nome TEXT NOT NULL UNIQUE COLLATE NOCASE,
        ordem INTEGER NOT NULL DEFAULT 0,
        publicado INTEGER NOT NULL DEFAULT 1,
        criado_em TEXT NOT NULL,
        atualizado_em TEXT NOT NULL
      );
      CREATE TABLE faq_perguntas (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        grupo_id INTEGER NOT NULL REFERENCES faq_grupos(id) ON DELETE CASCADE,
        pergunta TEXT NOT NULL,
        resposta TEXT NOT NULL,
        ordem INTEGER NOT NULL DEFAULT 0,
        publicado INTEGER NOT NULL DEFAULT 1,
        criado_em TEXT NOT NULL,
        atualizado_em TEXT NOT NULL
      );
    `);
    const inserirGrupo = antigo.prepare(
      'INSERT INTO faq_grupos (nome, ordem, publicado, criado_em, atualizado_em) VALUES (?, ?, 1, ?, ?)',
    );
    const inserirPergunta = antigo.prepare(
      'INSERT INTO faq_perguntas (grupo_id, pergunta, resposta, ordem, publicado, criado_em, atualizado_em) VALUES (?, ?, ?, ?, 1, ?, ?)',
    );
    const ts = AGORA.toISOString();
    const gBlog = Number(inserirGrupo.run('O blog', 1, ts, ts).lastInsertRowid);
    const gContato = Number(inserirGrupo.run('Participação e contato', 2, ts, ts).lastInsertRowid);
    const gPlataforma = Number(inserirGrupo.run('A plataforma', 3, ts, ts).lastInsertRowid);
    inserirPergunta.run(
      gBlog,
      'Posso comentar nos artigos?',
      'Sim. Pessoas com conta podem comentar quando estão conectadas.',
      1,
      ts,
      ts,
    );
    inserirPergunta.run(gContato, 'Como falo com a equipe?', OLD_CONTATO, 1, ts, ts);
    inserirPergunta.run(
      gContato,
      'Onde encontro as regras de privacidade e uso?',
      'Resposta personalizada do dono para regras.',
      2,
      ts,
      ts,
    );
    inserirPergunta.run(
      gContato,
      'Pergunta personalizada do dono?',
      'Resposta personalizada qualquer.',
      3,
      ts,
      ts,
    );
    inserirPergunta.run(gPlataforma, 'O que é o AideHandle?', 'O AideHandle é a plataforma.', 1, ts, ts);
    antigo.close();

    const db = abrirBanco({ arquivo, semear: false, agora: AGORA });
    try {
      const colunas = db.prepare('PRAGMA table_info(faq_perguntas)').all().map((c) => c.name);
      assert.ok(colunas.includes('destino'));
      const porPergunta = Object.fromEntries(
        db.prepare('SELECT pergunta, resposta, destino FROM faq_perguntas').all().map((p) => [p.pergunta, p]),
      );
      assert.equal(porPergunta['Posso comentar nos artigos?'].destino, 'blog');
      assert.equal(porPergunta['O que é o AideHandle?'].destino, 'ambos');
      assert.equal(porPergunta['Como falo com a equipe?'].destino, 'ambos');
      assert.match(porPergunta['Como falo com a equipe?'].resposta, /Use a página de Contato do \{site\}/);
      assert.match(porPergunta['Onde encontro as regras de privacidade e uso?'].resposta, /Resposta personalizada do dono para regras\./);
      assert.equal(porPergunta['Onde encontro as regras de privacidade e uso?'].destino, 'ambos');
      assert.equal(porPergunta['Pergunta personalizada do dono?'].destino, 'ambos');
      assert.equal(
        db.prepare('SELECT valor FROM configuracoes WHERE chave = ?').get(MIGRACAO_FAQ_DESTINO_AB015).valor,
        '1',
      );
      assert.equal(db.infoFaqDestinos.aplicada, true);
      assert.equal(db.infoFaqDestinos.perguntasAtualizadas, 2);
      const segunda = garantirDestinosFaqAb015(db);
      assert.equal(segunda.aplicada, false);
      assert.equal(segunda.perguntasAtualizadas, 0);
      // Resposta personalizada não ganhou placeholder e continua sendo exibida como foi escrita
      const html = resolverRespostaFaq(porPergunta['Onde encontro as regras de privacidade e uso?'].resposta, 'blog');
      assert.equal(html, 'Resposta personalizada do dono para regras.');
    } finally {
      db.close();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
