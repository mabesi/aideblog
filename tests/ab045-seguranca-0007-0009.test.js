import test from 'node:test';
import assert from 'node:assert/strict';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { criarChaveApi } from '../src/services/chaves.js';
import { criarArtigoRascunho, aprovarArtigo, obterArtigoPorId } from '../src/services/artigos.js';
import { criarBloqueio, obterBloqueioAtivo, listarPendenciasModeracao } from '../src/services/moderacao.js';
import { criarSessao } from '../src/services/sessoes.js';
import { executarRetencao, limparMensagensContatoAntigas } from '../src/services/retencao.js';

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

function criarChave(amb, { assistente = '~jimmy', dono = '@pliniomabesi', permissoes = ['artigos:ler', 'artigos:escrever'] } = {}) {
  const map = ids(amb);
  const resultado = criarChaveApi(amb.db, {
    nome: 'Chave AB-045',
    assistente_id: map.assistentes[assistente],
    dono_id: map.usuarios[dono],
    permissoes,
  }, { agora: amb.agora() });
  assert.deepEqual(resultado.erros, {});
  return resultado.chave;
}

test('AB-045/0007: editar artigo publicado pela API volta para rascunho e só republica com aprovação do dono', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const chave = criarChave(amb);
    const api = new Cliente(amb.baseUrl);
    const criado = await api.postJson('/api/v1/artigos', {
      titulo: 'Artigo para revisão pós-publicação',
      resumo: 'Resumo inicial.',
      conteudo: '## Texto\n\nConteúdo inicial.',
      categoria: 'guias',
    }, { Authorization: `Bearer ${chave}` });
    assert.equal(criado.status, 201);
    const id = criado.json.artigo.id;

    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    let token = await dono.csrf('/painel/artigos');
    assert.equal((await dono.postForm(`/painel/artigos/${id}/aprovar`, { _csrf: token })).status, 303);
    assert.equal((await api.get(criado.json.artigo.url)).status, 200);

    const editado = await api.putJson(`/api/v1/artigos/${id}`, {
      titulo: 'Título revisado pela API',
      conteudo: '## Texto\n\nConteúdo revisado depois de publicado.',
    }, { Authorization: `Bearer ${chave}` });
    assert.equal(editado.status, 200);
    assert.equal(editado.json.alterado, true);
    assert.equal(editado.json.atualizado, false);
    assert.equal(editado.json.reaprovacao_necessaria, true);
    assert.match(editado.json.mensagem, /voltou para rascunho/);
    assert.equal(editado.json.artigo.status, 'rascunho');
    assert.equal(editado.json.artigo.publicado_em, null);

    // O artigo editado não fica no ar antes de nova aprovação.
    assert.equal((await api.get(criado.json.artigo.url)).status, 404);
    const banco = amb.db.prepare('SELECT status, publicado_em, aprovado_em FROM artigos WHERE id = ?').get(id);
    assert.equal(banco.status, 'rascunho');
    assert.equal(banco.publicado_em, null);
    assert.equal(banco.aprovado_em, null);
    assert.ok(obterArtigoPorId(amb.db, id));
    assert.match((await dono.get('/painel/artigos?status=rascunho')).texto, /Título revisado pela API/);

    token = await dono.csrf('/painel/artigos');
    assert.equal((await dono.postForm(`/painel/artigos/${id}/aprovar`, { _csrf: token })).status, 303);
    const publico = await api.get(criado.json.artigo.url);
    assert.equal(publico.status, 200);
    assert.match(publico.texto, /Título revisado pela API/);
    assert.match(publico.texto, /Conteúdo revisado depois de publicado/);
    assert.equal(amb.db.prepare('SELECT status FROM artigos WHERE id = ?').get(id).status, 'publicado');
  } finally {
    await amb.fechar();
  }
});

test('AB-045/0007: bloqueio do moderador permanece ativo sem expiração automática até a decisão do dono', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const map = ids(amb);
    amb.db.prepare("UPDATE assistentes SET cargo = 'moderador' WHERE id = ?").run(map.assistentes['~aide']);
    const chaveMod = criarChave(amb, { assistente: '~aide', dono: '@pliniomabesi', permissoes: ['moderacao:relatar'] });
    const api = new Cliente(amb.baseUrl);
    const id = artigoId(amb);

    const bloqueio = await api.postJson('/api/v1/moderacao/bloqueios', {
      alvo_tipo: 'artigo',
      alvo_id: id,
      motivo: 'Aguardar revisão do dono.',
      expira_em: '2026-01-01T00:00:00Z',
    }, { Authorization: `Bearer ${chaveMod}` });
    assert.equal(bloqueio.status, 201);
    const bloqueioId = bloqueio.json.bloqueio.id;
    assert.equal(bloqueio.json.bloqueio.expira_em, null);
    assert.equal(bloqueio.json.bloqueio.ativo, true);
    assert.equal(Number(amb.db.prepare('SELECT COUNT(*) AS n FROM bloqueios WHERE alvo_tipo = ? AND alvo_id = ? AND encerrado_em IS NULL').get('artigo', id).n), 1);
    assert.ok(obterBloqueioAtivo(amb.db, 'artigo', id, amb.agora()));

    // Passa bem além de 24h e de qualquer expiração informada: o bloqueio continua segurando o artigo.
    amb.avancar(400 * 86400000);
    const publico = new Cliente(amb.baseUrl);
    assert.equal((await publico.get(ARTIGO)).status, 404);
    assert.ok(obterBloqueioAtivo(amb.db, 'artigo', id, amb.agora()));
    const ativos = await api.get('/api/v1/moderacao/bloqueios', { Authorization: `Bearer ${chaveMod}` });
    assert.equal(ativos.status, 200);
    assert.ok(ativos.json.bloqueios.some((b) => b.id === bloqueioId && b.ativo === true && b.expira_em === null));
    assert.equal(Number(amb.db.prepare("SELECT COUNT(*) AS n FROM bloqueios WHERE encerrado_tipo = 'expirado'").get().n), 0);
    assert.equal(listarPendenciasModeracao(amb.db, { assistenteId: map.assistentes['~aide'], agora: amb.agora() }).artigos.some((a) => a.id === id), false);

    // Só a decisão humana do dono encerra o bloqueio.
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const token = await dono.csrf('/painel/moderacao');
    const decisao = await dono.postForm('/painel/moderacao/decidir', {
      _csrf: token,
      alvo_tipo: 'artigo',
      alvo_id: String(id),
      decisao: 'aprovar',
      motivo: 'Revisado pelo dono; conteúdo pode voltar ao ar.',
    });
    assert.equal(decisao.status, 303);
    const encerrado = amb.db.prepare('SELECT encerrado_tipo, encerrado_em FROM bloqueios WHERE id = ?').get(bloqueioId);
    assert.equal(encerrado.encerrado_tipo, 'decisao_humana');
    assert.ok(encerrado.encerrado_em);
    assert.equal((await publico.get(ARTIGO)).status, 200);
  } finally {
    await amb.fechar();
  }
});

test('AB-045/0007: criarBloqueio define bloqueio sem prazo e a fila mostra decisão do dono', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const map = ids(amb);
    const id = artigoId(amb);
    const r = criarBloqueio(amb.db, {
      alvo_tipo: 'artigo', alvo_id: id, motivo: 'Segurar sem prazo.', expira_em: '2020-01-01T00:00:00Z',
    }, { assistenteId: map.assistentes['~aide'], donoId: map.usuarios['@pliniomabesi'], agora: amb.agora() });
    assert.equal(r.ok, true);
    assert.equal(r.bloqueio.expira_em, '9999-12-31T23:59:59.999Z');
    amb.avancar(800 * 86400000);
    assert.ok(obterBloqueioAtivo(amb.db, 'artigo', id, amb.agora()));
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const painel = await dono.get('/painel/moderacao');
    assert.equal(painel.status, 200);
    assert.match(painel.texto, /Bloqueio ativo aguardando decisão do dono\./);
    assert.doesNotMatch(painel.texto, /bloqueio expira e o conteúdo volta/);
  } finally {
    await amb.fechar();
  }
});

test('AB-045/0009: retenção remove só registros vencidos (90 dias nas perguntas, 1 ano no contato e sessões expiradas)', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const agora = amb.agora();
    const dia = 86400000;
    const map = ids(amb);
    const inserirContato = amb.db.prepare(
      'INSERT INTO mensagens_contato (nome, email, assunto, mensagem, criado_em) VALUES (?, ?, ?, ?, ?)',
    );
    inserirContato.run('Antigo', 'antigo@exemplo.com', 'Antigo', 'Mensagem vencida.', new Date(agora.getTime() - 366 * dia).toISOString());
    inserirContato.run('Limite', 'limite@exemplo.com', 'Limite', 'Mensagem no limite.', new Date(agora.getTime() - 365 * dia).toISOString());
    inserirContato.run('Recente', 'recente@exemplo.com', 'Recente', 'Mensagem recente.', new Date(agora.getTime() - 10 * dia).toISOString());

    const inserirPergunta = amb.db.prepare(
      'INSERT INTO chat_perguntas_sem_resposta (pergunta, criado_em, origem) VALUES (?, ?, ?)',
    );
    inserirPergunta.run('Pergunta vencida sobre robótica', new Date(agora.getTime() - 91 * dia).toISOString(), 'blog');
    inserirPergunta.run('Pergunta no limite de 90 dias', new Date(agora.getTime() - 90 * dia).toISOString(), 'blog');
    inserirPergunta.run('Pergunta recente sobre robótica', new Date(agora.getTime() - 10 * dia).toISOString(), 'blog');

    const sessaoVencida = criarSessao(amb.db, map.usuarios['@pliniomabesi'], new Date(agora.getTime() - 8 * dia));
    const sessaoAtiva = criarSessao(amb.db, map.usuarios['@pliniomabesi'], agora);
    assert.ok(sessaoVencida.token);
    assert.ok(sessaoAtiva.token);

    const resultado = executarRetencao(amb.db, { agora });
    assert.equal(resultado.contato, 1);
    assert.equal(resultado.perguntas, 1);
    assert.equal(resultado.sessoes, 1);

    const contatos = amb.db.prepare('SELECT nome FROM mensagens_contato ORDER BY nome').all().map((r) => r.nome);
    assert.deepEqual(contatos, ['Limite', 'Recente']);
    const perguntas = amb.db.prepare('SELECT pergunta FROM chat_perguntas_sem_resposta ORDER BY id').all().map((r) => r.pergunta);
    assert.deepEqual(perguntas, ['Pergunta no limite de 90 dias', 'Pergunta recente sobre robótica']);
    assert.equal(amb.db.prepare('SELECT COUNT(*) AS n FROM sessoes').get().n, 1);
    assert.equal(amb.db.prepare('SELECT COUNT(*) AS n FROM sessoes WHERE token_hash = (SELECT token_hash FROM sessoes)').get().n, 1);

    // A limpeza também roda no servidor da aplicação: mensagem vencida some ao entrar uma requisição.
    inserirContato.run('Outra antiga', 'outra@exemplo.com', 'Antiga', 'Também vencida.', new Date(agora.getTime() - 400 * dia).toISOString());
    assert.equal(Number(amb.db.prepare('SELECT COUNT(*) AS n FROM mensagens_contato').get().n), 3);
    const c = new Cliente(amb.baseUrl);
    await c.get('/privacidade');
    assert.equal(Number(amb.db.prepare('SELECT COUNT(*) AS n FROM mensagens_contato').get().n), 2);

    // A função de contato é idempotente e aceita retenção configurável.
    assert.equal(limparMensagensContatoAntigas(amb.db, { agora }), 0);
    const outroPrazo = amb.db.prepare(
      'INSERT INTO mensagens_contato (nome, email, assunto, mensagem, criado_em) VALUES (?, ?, ?, ?, ?)',
    ).run('Curta', 'curta@exemplo.com', 'Curta', 'Prazo customizado.', new Date(agora.getTime() - 31 * dia).toISOString());
    assert.ok(Number(outroPrazo.changes) > 0);
    assert.equal(limparMensagensContatoAntigas(amb.db, { agora, retencaoDias: 30 }), 2);
    assert.deepEqual(amb.db.prepare('SELECT nome FROM mensagens_contato').all().map((r) => r.nome), ['Recente']);
  } finally {
    await amb.fechar();
  }
});

test('AB-045/0009: política de privacidade declara 90 dias para perguntas sem resposta e 1 ano para contato', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const privacidade = await c.get('/privacidade');
    assert.equal(privacidade.status, 200);
    assert.match(privacidade.texto, /mensagens ficam guardadas por até 1 ano \(365 dias\) e depois são apagadas/);
    assert.match(privacidade.texto, /por até 90 dias, para revisar o atendimento e melhorar a base de respostas/);
    assert.match(privacidade.texto, /Depois de 90 dias ou quando a pergunta for revisada, ela é apagada/);
  } finally {
    await amb.fechar();
  }
});
