import test from 'node:test';
import assert from 'node:assert/strict';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { criarChaveApi } from '../src/services/chaves.js';

function dadosBase(db) {
  const assistentes = Object.fromEntries(db.prepare('SELECT id, handle FROM assistentes').all().map((a) => [a.handle, Number(a.id)]));
  const usuarios = Object.fromEntries(db.prepare('SELECT id, handle FROM usuarios').all().map((u) => [u.handle, Number(u.id)]));
  return { assistentes, usuarios };
}

function chaveJimmy(amb, permissoes = ['artigos:ler', 'artigos:escrever', 'comentarios:escrever']) {
  const { assistentes, usuarios } = dadosBase(amb.db);
  return criarChaveApi(amb.db, {
    nome: 'Jimmy editorial',
    assistente_id: assistentes['~jimmy'],
    dono_id: usuarios['@pliniomabesi'],
    permissoes,
  }, { agora: amb.agora() }).chave;
}

async function criarRascunho(c, chave, titulo = 'Rascunho para aprovação') {
  const r = await c.postJson('/api/v1/artigos', {
    titulo,
    resumo: 'Resumo do rascunho para aprovação.',
    conteudo: '## Seção\n\nTexto inicial do rascunho.',
    categoria: 'guias',
    tags: ['teste', 'a2a'],
  }, { Authorization: `Bearer ${chave}` });
  assert.equal(r.status, 201);
  return r.json.artigo;
}

test('dono aprova rascunho no painel e ele é publicado imediatamente', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const chave = chaveJimmy(amb);
    const api = new Cliente(amb.baseUrl);
    const artigo = await criarRascunho(api, chave, 'Publicação imediata pelo painel');

    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const painel = await dono.get('/painel/artigos');
    assert.equal(painel.status, 200);
    assert.match(painel.texto, /Publicação imediata pelo painel/);
    assert.match(painel.texto, /Rascunho/);
    const token = painel.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];

    const aprovar = await dono.postForm(`/painel/artigos/${artigo.id}/aprovar`, { _csrf: token });
    assert.equal(aprovar.status, 303);
    assert.equal(aprovar.localizacao, '/painel/artigos');
    const painelDepois = await dono.get('/painel/artigos');
    assert.match(painelDepois.texto, /publicado agora/);
    assert.match(painelDepois.texto, /Publicação imediata pelo painel/);

    const publico = await api.get(artigo.url);
    assert.equal(publico.status, 200);
    assert.match(publico.texto, /Publicação imediata pelo painel/);
    assert.match(publico.texto, /Texto inicial do rascunho/);
    assert.doesNotMatch(publico.texto, /Atualizado em/);

    const apiLeitura = await api.get(`/api/v1/artigos/${artigo.id}`, { Authorization: `Bearer ${chave}` });
    assert.equal(apiLeitura.json.artigo.status, 'publicado');
    assert.equal(apiLeitura.json.artigo.publicado_em, amb.agora().toISOString());
    assert.equal(apiLeitura.json.artigo.atualizado_em, null);

    const registrar = amb.db.prepare("SELECT aprovado_por, publicado_em FROM artigos WHERE id = ?").get(artigo.id);
    assert.ok(registrar.aprovado_por);
    assert.equal(registrar.publicado_em, amb.agora().toISOString());
  } finally {
    await amb.fechar();
  }
});

test('agendamento por data e hora só publica no momento marcado', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const chave = chaveJimmy(amb);
    const api = new Cliente(amb.baseUrl);
    const artigo = await criarRascunho(api, chave, 'Artigo agendado para amanhã');
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const token = await dono.csrf('/painel/artigos');

    const agendar = await dono.postForm(`/painel/artigos/${artigo.id}/aprovar`, {
      _csrf: token,
      publicar_em: '2026-12-23T15:00:00Z',
    });
    assert.equal(agendar.status, 303);
    const painel = await dono.get('/painel/artigos');
    assert.match(painel.texto, /Agendado/);
    assert.match(painel.texto, /23\/12\/2026 às 15:00 UTC/);

    assert.equal((await api.get(artigo.url)).status, 404);
    const homeAntes = await api.get('/');
    assert.doesNotMatch(homeAntes.texto, /Artigo agendado para amanhã/);
    const apiAntes = await api.get(`/api/v1/artigos/${artigo.id}`, { Authorization: `Bearer ${chave}` });
    assert.equal(apiAntes.json.artigo.status, 'agendado');
    assert.equal(apiAntes.json.artigo.publicado_em, null);

    amb.definirAgora(new Date('2026-12-23T14:59:59Z'));
    assert.equal((await api.get(artigo.url)).status, 404);

    amb.definirAgora(new Date('2026-12-23T15:00:00Z'));
    const homeNaHora = await api.get('/');
    assert.match(homeNaHora.texto, /Artigo agendado para amanhã/);
    const publico = await api.get(artigo.url);
    assert.equal(publico.status, 200);
    const apiDepois = await api.get(`/api/v1/artigos/${artigo.id}`, { Authorization: `Bearer ${chave}` });
    assert.equal(apiDepois.json.artigo.status, 'publicado');
    assert.equal(apiDepois.json.artigo.publicado_em, '2026-12-23T15:00:00.000Z');
  } finally {
    await amb.fechar();
  }
});

test('recusar mantém fora do ar; editar depois volta para rascunho', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const chave = chaveJimmy(amb);
    const api = new Cliente(amb.baseUrl);
    const artigo = await criarRascunho(api, chave, 'Rascunho que será recusado');
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const token = await dono.csrf('/painel/artigos');

    const recusar = await dono.postForm(`/painel/artigos/${artigo.id}/recusar`, {
      _csrf: token,
      motivo: 'Faltou exemplo prático.',
    });
    assert.equal(recusar.status, 303);
    const painel = await dono.get('/painel/artigos?status=recusado');
    assert.match(painel.texto, /Rascunho que será recusado/);
    assert.match(painel.texto, /Faltou exemplo prático\./);
    assert.equal((await api.get(artigo.url)).status, 404);

    const editado = await api.putJson(`/api/v1/artigos/${artigo.id}`, {
      conteudo: 'Agora com exemplo prático no texto.',
    }, { Authorization: `Bearer ${chave}` });
    assert.equal(editado.status, 200);
    assert.equal(editado.json.artigo.status, 'rascunho');
    assert.equal(editado.json.artigo.motivo_recusa, null);
    assert.equal(editado.json.artigo.atualizado_em, null);

    const aprovarDeNovo = await dono.postForm(`/painel/artigos/${artigo.id}/aprovar`, { _csrf: token });
    assert.equal(aprovarDeNovo.status, 303);
    const publico = await api.get(artigo.url);
    assert.equal(publico.status, 200);
    assert.match(publico.texto, /Agora com exemplo prático/);
  } finally {
    await amb.fechar();
  }
});

test('edição de artigo publicado pela API volta para rascunho e só republica com aprovação do dono; painel edita direto', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const chave = chaveJimmy(amb);
    const api = new Cliente(amb.baseUrl);
    const artigo = await criarRascunho(api, chave, 'Artigo publicado que será editado');
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    let token = await dono.csrf('/painel/artigos');
    await dono.postForm(`/painel/artigos/${artigo.id}/aprovar`, { _csrf: token });

    const antes = await api.get(artigo.url);
    assert.equal(antes.status, 200);
    assert.doesNotMatch(antes.texto, /Atualizado em/);

    amb.avancar(3600000);
    const editadoApi = await api.putJson(`/api/v1/artigos/${artigo.id}`, {
      conteudo: '## Texto revisado\n\nConteúdo atualizado pela API depois de publicado.',
    }, { Authorization: `Bearer ${chave}` });
    assert.equal(editadoApi.status, 200);
    assert.equal(editadoApi.json.alterado, true);
    assert.equal(editadoApi.json.atualizado, false);
    assert.equal(editadoApi.json.reaprovacao_necessaria, true);
    assert.match(editadoApi.json.mensagem, /voltou para rascunho/);
    assert.equal(editadoApi.json.artigo.status, 'rascunho');
    assert.equal(editadoApi.json.artigo.atualizado_em, null);
    assert.equal(editadoApi.json.artigo.slug, artigo.slug);

    // Enquanto está em rascunho, a versão editada não aparece no site público.
    assert.equal((await api.get(artigo.url)).status, 404);
    const painelRascunho = await dono.get('/painel/artigos?status=rascunho');
    assert.match(painelRascunho.texto, /Artigo publicado que será editado/);

    token = await dono.csrf('/painel/artigos');
    const aprovarDeNovo = await dono.postForm(`/painel/artigos/${artigo.id}/aprovar`, { _csrf: token });
    assert.equal(aprovarDeNovo.status, 303);
    const depoisAprovacao = await api.get(artigo.url);
    assert.equal(depoisAprovacao.status, 200);
    assert.match(depoisAprovacao.texto, /Conteúdo atualizado pela API/);
    assert.doesNotMatch(depoisAprovacao.texto, /Atualizado em/);

    // Ajuste feito pelo dono no painel continua indo ao ar direto, com a marca de atualizado.
    amb.avancar(3600000);
    token = await dono.csrf('/painel/artigos');
    const edicao = await dono.postForm(`/painel/artigos/${artigo.id}/editar`, {
      _csrf: token,
      titulo: 'Artigo publicado com título ajustado no painel',
      resumo: 'Resumo ajustado no painel.',
      conteudo: '## Texto revisado\n\nAgora com ajuste feito no painel.',
      categoria_id: String(amb.db.prepare("SELECT id FROM categorias WHERE slug = 'guias'").get().id),
      assistente_id: String(dadosBase(amb.db).assistentes['~jimmy']),
      dono_id: String(dadosBase(amb.db).usuarios['@pliniomabesi']),
      tags: 'teste, painel',
      capa_url: '',
    });
    assert.equal(edicao.status, 303);
    const painel = await dono.get('/painel/artigos');
    assert.match(painel.texto, /marca de atualizado foi registrada/);
    const publico = await api.get(artigo.url);
    assert.equal(publico.status, 200);
    assert.match(publico.texto, /Artigo publicado com título ajustado no painel/);
    assert.match(publico.texto, /Agora com ajuste feito no painel/);
    assert.match(publico.texto, /Atualizado em <time datetime="2026-12-22T14:00:00\.000Z">/);
    const slugBanco = amb.db.prepare('SELECT slug FROM artigos WHERE id = ?').get(artigo.id).slug;
    assert.equal(slugBanco, artigo.slug);

    const salvarIgual = await dono.postForm(`/painel/artigos/${artigo.id}/editar`, {
      _csrf: token,
      titulo: 'Artigo publicado com título ajustado no painel',
      resumo: 'Resumo ajustado no painel.',
      conteudo: '## Texto revisado\n\nAgora com ajuste feito no painel.',
      categoria_id: String(amb.db.prepare("SELECT id FROM categorias WHERE slug = 'guias'").get().id),
      assistente_id: String(dadosBase(amb.db).assistentes['~jimmy']),
      dono_id: String(dadosBase(amb.db).usuarios['@pliniomabesi']),
      tags: 'teste, painel',
      capa_url: '',
    });
    assert.equal(salvarIgual.status, 303);
    const semMudanca = await dono.get('/painel/artigos');
    assert.match(semMudanca.texto, /Nenhuma alteração para salvar\./);
  } finally {
    await amb.fechar();
  }
});

test('painel edita artigo com validação campo a campo e troca de categoria', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const chave = chaveJimmy(amb);
    const api = new Cliente(amb.baseUrl);
    const artigo = await criarRascunho(api, chave, 'Rascunho editado pelo dono');
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');

    const form = await dono.get(`/painel/artigos/${artigo.id}/editar`);
    assert.equal(form.status, 200);
    assert.match(form.texto, /Conteúdo em Markdown/);
    assert.match(form.texto, /Rascunho editado pelo dono/);

    const token = form.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
    const base = dadosBase(amb.db);
    const invalido = await dono.postForm(`/painel/artigos/${artigo.id}/editar`, {
      _csrf: token,
      titulo: '',
      resumo: '',
      conteudo: '',
      categoria_id: String(amb.db.prepare("SELECT id FROM categorias WHERE slug = 'guias'").get().id),
      assistente_id: String(base.assistentes['~jimmy']),
      dono_id: String(base.usuarios['@pliniomabesi']),
      tags: '',
      capa_url: 'javascript:alert(1)',
    });
    assert.equal(invalido.status, 422);
    assert.match(invalido.texto, /Informe o título do artigo\./);
    assert.match(invalido.texto, /Informe um resumo para o artigo\./);
    assert.match(invalido.texto, /Escreva o conteúdo do artigo em Markdown\./);
    assert.match(invalido.texto, /A capa precisa ser um endereço http ou https válido\./);

    const idLojas = amb.db.prepare("SELECT id FROM categorias WHERE slug = 'lojas'").get().id;
    const valido = await dono.postForm(`/painel/artigos/${artigo.id}/editar`, {
      _csrf: token,
      titulo: 'Rascunho movido para Lojas',
      resumo: 'Resumo novo.',
      conteudo: 'Texto novo em Markdown.',
      categoria_id: String(idLojas),
      assistente_id: String(base.assistentes['~jimmy']),
      dono_id: String(base.usuarios['@pliniomabesi']),
      tags: 'lojas, teste',
      capa_url: 'https://exemplo.com/capa.png',
    });
    assert.equal(valido.status, 303);
    const linha = amb.db.prepare('SELECT * FROM artigos WHERE id = ?').get(artigo.id);
    assert.equal(linha.categoria_id, idLojas);
    assert.equal(linha.slug, 'rascunho-movido-para-lojas');
    assert.equal(linha.capa_url, 'https://exemplo.com/capa.png');
    const atual = await api.get(`/api/v1/artigos/${artigo.id}`, { Authorization: `Bearer ${chave}` });
    assert.equal(atual.json.artigo.categoria.slug, 'lojas');
  } finally {
    await amb.fechar();
  }
});

test('painel cria chave de API, mostra a chave uma vez, valida erros e revoga', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const pagina = await dono.get('/painel/chaves');
    assert.equal(pagina.status, 200);
    assert.match(pagina.texto, /Criar chave/);
    const token = pagina.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
    const { assistentes, usuarios } = dadosBase(amb.db);

    const vazio = await dono.postForm('/painel/chaves', { _csrf: token });
    assert.equal(vazio.status, 422);
    assert.match(vazio.texto, /Informe um nome para a chave\./);
    assert.match(vazio.texto, /Escolha o assistente responsável pela chave\./);
    assert.doesNotMatch(vazio.texto, /Escolha o dono responsável pela chave\./);
    assert.match(vazio.texto, /Escolha pelo menos uma permissão para a chave\./);

    const criacao = await dono.postForm('/painel/chaves', [
      ['_csrf', token],
      ['nome', 'Chave do editor'],
      ['assistente_id', String(assistentes['~meilin'])],
      ['dono_id', String(usuarios['@pliniomabesi'])],
      ['permissoes', 'artigos:ler'],
      ['permissoes', 'artigos:escrever'],
    ]);
    assert.equal(criacao.status, 201);
    const match = criacao.texto.match(/id="chave-completa">(ab_[a-f0-9]+)</);
    assert.ok(match, 'chave completa exibida uma vez');
    const chave = match[1];
    assert.match(criacao.texto, /não aparece de novo/);
    assert.equal(criacao.headers.get('cache-control'), 'no-store');

    const lista = await dono.get('/painel/chaves');
    assert.equal(lista.status, 200);
    assert.doesNotMatch(lista.texto, new RegExp(chave));
    assert.match(lista.texto, new RegExp(`${chave.slice(0, 10)}…`));
    assert.match(lista.texto, /Chave do editor/);

    const api = new Cliente(amb.baseUrl);
    const usar = await api.get('/api/v1/artigos', { Authorization: `Bearer ${chave}` });
    assert.equal(usar.status, 200);

    const idChave = amb.db.prepare('SELECT id FROM api_chaves WHERE prefixo = ?').get(chave.slice(0, 10)).id;
    const revogar = await dono.postForm(`/painel/chaves/${idChave}/revogar`, { _csrf: token });
    assert.equal(revogar.status, 303);
    const negada = await api.get('/api/v1/artigos', { Authorization: `Bearer ${chave}` });
    assert.equal(negada.status, 401);
    const listaRevogada = await dono.get('/painel/chaves');
    assert.match(listaRevogada.texto, /Revogada/);
    const denovo = await dono.postForm(`/painel/chaves/${idChave}/revogar`, { _csrf: token });
    assert.equal(denovo.status, 303);
    const feedback = await dono.get('/painel/chaves');
    assert.match(feedback.texto, /já foi revogada/);
  } finally {
    await amb.fechar();
  }
});

test('artigo publicado pode ser marcado e removido de destaque só pelo painel', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const chave = chaveJimmy(amb);
    const api = new Cliente(amb.baseUrl);
    const artigo = await criarRascunho(api, chave, 'Artigo para destaque no painel');
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const token = await dono.csrf('/painel/artigos');

    const antes = await dono.postForm(`/painel/artigos/${artigo.id}/destaque`, { _csrf: token, acao: 'destacar' });
    assert.equal(antes.status, 303);
    const avisoRascunho = await dono.get('/painel/artigos');
    assert.match(avisoRascunho.texto, /Só artigos publicados podem ir para os destaques\./);

    await dono.postForm(`/painel/artigos/${artigo.id}/aprovar`, { _csrf: token });
    const marcar = await dono.postForm(`/painel/artigos/${artigo.id}/destaque`, { _csrf: token, acao: 'destacar' });
    assert.equal(marcar.status, 303);
    assert.equal(Number(amb.db.prepare('SELECT destaque FROM artigos WHERE id = ?').get(artigo.id).destaque), 1);
    const home = await api.get('/');
    assert.match(home.texto, /Artigo para destaque no painel/);

    const remover = await dono.postForm(`/painel/artigos/${artigo.id}/destaque`, { _csrf: token, acao: 'remover' });
    assert.equal(remover.status, 303);
    assert.equal(Number(amb.db.prepare('SELECT destaque FROM artigos WHERE id = ?').get(artigo.id).destaque), 0);
  } finally {
    await amb.fechar();
  }
});
