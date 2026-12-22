import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { listarFaqPublico, listarFaqAdmin } from '../src/services/faq.js';
import {
  recuperarTrechosFaq, tokenizar, validarMensagemChat, RESPOSTA_SEM_BASE,
} from '../src/services/chat.js';
import { criarComentarioUsuario } from '../src/services/comentarios.js';

function extrairJsonLd(html) {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
}

async function iniciarGroqFalso() {
  const estado = {
    chamadas: [],
    modo: 'ok',
    resposta: 'O AideHandle é a plataforma que dá um contato próprio ao seu assistente.',
  };
  const servidor = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (parte) => { corpo += parte; });
    req.on('end', () => {
      let json = null;
      try { json = JSON.parse(corpo); } catch { json = null; }
      estado.chamadas.push({
        url: req.url,
        authorization: req.headers.authorization,
        contentType: req.headers['content-type'],
        body: json,
      });
      if (estado.modo === 'erro') {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'falha simulada' }));
        return;
      }
      if (estado.modo === 'vazio') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ choices: [{ message: { content: '' } }] }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: estado.resposta } }] }));
    });
  });
  await new Promise((resolve) => servidor.listen(0, '127.0.0.1', resolve));
  const porta = servidor.address().port;
  return {
    estado,
    url: `http://127.0.0.1:${porta}/openai/v1/chat/completions`,
    async fechar() {
      await new Promise((resolve) => servidor.close(resolve));
    },
  };
}

async function tokenChat(c, caminho = '/faq') {
  const r = await c.get(caminho);
  const m = r.texto.match(/name="_csrf" value="([a-f0-9]+)"/);
  if (!m) throw new Error('csrf do chat não encontrado');
  return m[1];
}

test('FAQ inicial vem do banco, aparece na página pública, no JSON-LD e na base do chat; migração marca uma vez', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const publicos = listarFaqPublico(amb.db);
    assert.equal(publicos.length, 6);
    assert.equal(publicos.reduce((n, g) => n + g.perguntas.length, 0), 26);
    assert.equal(amb.db.infoFaqInicial?.aplicada, true);

    const c = new Cliente(amb.baseUrl);
    const faq = await c.get('/faq');
    assert.equal(faq.status, 200);
    assert.match(faq.texto, /O blog/);
    assert.match(faq.texto, /O que é o AideHandle\?/);
    assert.match(faq.texto, /O AideHandle é a plataforma que dá um contato próprio ao seu assistente\./);
    const lds = extrairJsonLd(faq.texto);
    const faqLd = lds.find((b) => b['@type'] === 'FAQPage');
    assert.equal(faqLd.mainEntity.length, 26);

    // FAQ é a base da recuperação RAG
    const trechos = recuperarTrechosFaq(publicos, 'Como falo com a equipe?');
    assert.ok(trechos.length > 0);
    assert.equal(trechos[0].pergunta, 'Como falo com a equipe?');
    assert.match(trechos[0].resposta, /página de Contato/);
    assert.deepEqual(recuperarTrechosFaq(publicos, 'Qual o preço do bolo de morango?'), []);
    assert.deepEqual(tokenizar('O que é o AideHandle?'), ['aidehandle']);
    assert.equal(validarMensagemChat('').erros.mensagem, 'Escreva uma pergunta para o assistente.');
    assert.match(validarMensagemChat('a'.repeat(501)).erros.mensagem, /no máximo 500 caracteres/);
  } finally {
    await amb.fechar();
  }
});

test('painel FAQ: dono gerencia grupos, perguntas, ordem e publicação; público e chat leem só o publicado', async () => {
  const amb = await criarAmbienteTeste();
  try {
    // Permissão: membro/moderador não editam FAQ
    const membro = new Cliente(amb.baseUrl);
    await membro.entrar('junho@aidehandle.com', 'senha-junho-123');
    assert.equal((await membro.get('/painel/faq')).status, 403);
    const moderador = new Cliente(amb.baseUrl);
    await moderador.entrar('leandra@aidehandle.com', 'senha-leandra-123');
    assert.equal((await moderador.get('/painel/faq')).status, 403);

    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const painel = await dono.get('/painel/faq');
    assert.equal(painel.status, 200);
    assert.match(painel.texto, /Gerencie grupos, perguntas, respostas, ordem e publicação/);
    assert.match(painel.texto, /Grupo #1/);
    assert.match(painel.texto, /O blog/);
    assert.match(painel.texto, /O que é o AideHandle\?/);
    assert.match(painel.texto, /href="\/painel\/faq"/);
    const csrf = painel.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];

    // Validação campo a campo: grupo
    const vazio = await dono.postForm('/painel/faq/grupos', { _csrf: csrf, nome: '', ordem: '' });
    assert.equal(vazio.status, 422);
    assert.match(vazio.texto, /Informe o nome do grupo\./);
    assert.match(vazio.texto, /Informe a ordem do grupo\./);
    const duplicado = await dono.postForm('/painel/faq/grupos', { _csrf: csrf, nome: 'O blog', ordem: '9', publicado: '1' });
    assert.equal(duplicado.status, 422);
    assert.match(duplicado.texto, /Já existe um grupo com este nome\./);
    const ordemInvalida = await dono.postForm('/painel/faq/grupos', { _csrf: csrf, nome: 'Novo', ordem: '-1' });
    assert.equal(ordemInvalida.status, 422);
    assert.match(ordemInvalida.texto, /A ordem do grupo precisa ser um número inteiro maior ou igual a zero\./);

    // Criar grupo com ordem 0 e pergunta publicada
    const grupoNovo = await dono.postForm('/painel/faq/grupos', { _csrf: csrf, nome: 'Comece por aqui', ordem: '0', publicado: '1' });
    assert.equal(grupoNovo.status, 303);
    const grupo = listarFaqAdmin(amb.db).find((g) => g.nome === 'Comece por aqui');
    assert.ok(grupo);
    assert.equal(grupo.ordem, 0);
    assert.equal(grupo.publicado, true);

    const perguntaInvalida = await dono.postForm('/painel/faq/perguntas', {
      _csrf: csrf, grupo_id: String(grupo.id), pergunta: '', resposta: '', ordem: 'x',
    });
    assert.equal(perguntaInvalida.status, 422);
    assert.match(perguntaInvalida.texto, /Informe a pergunta\./);
    assert.match(perguntaInvalida.texto, /Informe a resposta\./);
    assert.match(perguntaInvalida.texto, /A ordem da pergunta precisa ser um número inteiro maior ou igual a zero\./);
    const grupoInexistente = await dono.postForm('/painel/faq/perguntas', {
      _csrf: csrf, grupo_id: '99999', pergunta: 'Pergunta?', resposta: 'Resposta.', ordem: '1', publicado: '1',
    });
    assert.equal(grupoInexistente.status, 422);
    assert.match(grupoInexistente.texto, /O grupo escolhido não existe\./);

    const p1 = await dono.postForm('/painel/faq/perguntas', {
      _csrf: csrf,
      grupo_id: String(grupo.id),
      pergunta: 'Como começar pelo blog?',
      resposta: 'Leia a página inicial e use a busca para encontrar um assunto.',
      ordem: '2',
      publicado: '1',
    });
    assert.equal(p1.status, 303);
    const p2 = await dono.postForm('/painel/faq/perguntas', {
      _csrf: csrf,
      grupo_id: String(grupo.id),
      pergunta: 'Posso ler sem conta?',
      resposta: 'Sim, a leitura de todos os artigos é aberta.',
      ordem: '1',
      publicado: '1',
    });
    assert.equal(p2.status, 303);

    const publico = new Cliente(amb.baseUrl);
    let faq = await publico.get('/faq');
    assert.match(faq.texto, /Comece por aqui/);
    assert.ok(faq.texto.indexOf('Posso ler sem conta?') < faq.texto.indexOf('Como começar pelo blog?'), 'ordem das perguntas');
    assert.ok(faq.texto.indexOf('Comece por aqui') < faq.texto.indexOf('>O blog<'), 'ordem dos grupos');
    assert.ok(listarFaqPublico(amb.db).some((g) => g.nome === 'Comece por aqui'));

    // Editar grupo: renomear e mudar ordem mantendo publicado
    const grupoAtualizado = await dono.postForm(`/painel/faq/grupos/${grupo.id}`, {
      _csrf: csrf, nome: 'Primeiros passos', ordem: '99', publicado: '1',
    });
    assert.equal(grupoAtualizado.status, 303);
    faq = await publico.get('/faq');
    assert.match(faq.texto, /Primeiros passos/);
    assert.doesNotMatch(faq.texto, /Comece por aqui/);
    assert.ok(faq.texto.indexOf('Primeiros passos') > faq.texto.indexOf('>O blog<'));

    const perguntas = listarFaqAdmin(amb.db).find((g) => g.id === grupo.id).perguntas;
    const perguntaOrdem1 = perguntas.find((p) => p.pergunta === 'Posso ler sem conta?');
    assert.ok(perguntaOrdem1);

    // Editar pergunta: ocultar e mudar ordem; público e RAG deixam de vê-la
    const ocultar = await dono.postForm(`/painel/faq/perguntas/${perguntaOrdem1.id}`, {
      _csrf: csrf,
      grupo_id: String(grupo.id),
      pergunta: 'Posso ler sem conta?',
      resposta: 'Sim, a leitura de todos os artigos é aberta.',
      ordem: '1',
    });
    assert.equal(ocultar.status, 303);
    faq = await publico.get('/faq');
    assert.doesNotMatch(faq.texto, /Posso ler sem conta\?/);
    const publicos = listarFaqPublico(amb.db);
    assert.ok(!publicos.flatMap((g) => g.perguntas).some((p) => p.id === perguntaOrdem1.id));
    const trechosOcultos = recuperarTrechosFaq(publicos, 'Posso ler sem conta?');
    assert.ok(!trechosOcultos.some((t) => t.pergunta === 'Posso ler sem conta?'));
    assert.ok(!trechosOcultos.some((t) => t.resposta === 'Sim, a leitura de todos os artigos é aberta.'));
    const lds = extrairJsonLd(faq.texto).find((b) => b['@type'] === 'FAQPage');
    assert.ok(!lds.mainEntity.some((q) => q.name === 'Posso ler sem conta?'));

    // Ocultar grupo inteiro → some do público e do chat
    const ocultarGrupo = await dono.postForm(`/painel/faq/grupos/${grupo.id}`, {
      _csrf: csrf, nome: 'Primeiros passos', ordem: '99',
    });
    assert.equal(ocultarGrupo.status, 303);
    faq = await publico.get('/faq');
    assert.doesNotMatch(faq.texto, /Primeiros passos/);
    assert.ok(!listarFaqPublico(amb.db).some((g) => g.id === grupo.id));

    // Republicar pergunta/grupo e checar edição de conteúdo
    await dono.postForm(`/painel/faq/grupos/${grupo.id}`, {
      _csrf: csrf, nome: 'Primeiros passos', ordem: '0', publicado: '1',
    });
    const editarPergunta = await dono.postForm(`/painel/faq/perguntas/${perguntaOrdem1.id}`, {
      _csrf: csrf,
      grupo_id: String(grupo.id),
      pergunta: 'Preciso de conta para ler?',
      resposta: 'Não. A leitura é livre para qualquer visitante.',
      ordem: '1',
      publicado: '1',
    });
    assert.equal(editarPergunta.status, 303);
    faq = await publico.get('/faq');
    assert.match(faq.texto, /Preciso de conta para ler\?/);
    assert.match(faq.texto, /Não\. A leitura é livre para qualquer visitante\./);

    // Excluir pergunta e depois grupo (perguntas restantes em cascata)
    const excluirPergunta = await dono.postForm(`/painel/faq/perguntas/${perguntaOrdem1.id}/excluir`, { _csrf: csrf });
    assert.equal(excluirPergunta.status, 303);
    assert.ok(!listarFaqAdmin(amb.db).find((g) => g.id === grupo.id).perguntas.some((p) => p.id === perguntaOrdem1.id));
    const excluirGrupo = await dono.postForm(`/painel/faq/grupos/${grupo.id}/excluir`, { _csrf: csrf });
    assert.equal(excluirGrupo.status, 303);
    assert.ok(!listarFaqAdmin(amb.db).some((g) => g.id === grupo.id));
    assert.equal(Number(amb.db.prepare('SELECT COUNT(*) AS n FROM faq_perguntas WHERE grupo_id = ?').get(grupo.id).n), 0);
  } finally {
    await amb.fechar();
  }
});

test('chat sem chave Groq informa indisponibilidade sem quebrar a página e exige CSRF/validação', async () => {
  const amb = await criarAmbienteTeste({ env: {} });
  try {
    const c = new Cliente(amb.baseUrl);
    const faq = await c.get('/faq');
    assert.equal(faq.status, 200);
    assert.match(faq.texto, /id="chatbtn"/);
    assert.match(faq.texto, /id="chat-painel"/);
    assert.match(faq.texto, /data-chat-disponivel="false"/);
    assert.match(faq.texto, /O chat com o assistente está indisponível no momento\. Fale com a equipe pela página de Contato\./);
    assert.match(faq.texto, /id="chat-input"[^>]*disabled/);
    assert.doesNotMatch(faq.texto, /GROQ_API_KEY|gsk_/);
    const token = faq.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];

    const semCsrf = await c.postJson('/chat', { mensagem: 'Oi' });
    assert.equal(semCsrf.status, 403);
    assert.equal(semCsrf.json.erro.codigo, 'formulario_expirado');
    assert.match(semCsrf.json.erro.mensagem, /página expirou/);

    const vazio = await c.postJson('/chat', { _csrf: token, mensagem: '   ' });
    assert.equal(vazio.status, 422);
    assert.equal(vazio.json.erro.codigo, 'dados_invalidos');
    assert.equal(vazio.json.erro.campos.mensagem, 'Escreva uma pergunta para o assistente.');

    const longa = await c.postJson('/chat', { _csrf: token, mensagem: 'x'.repeat(501) });
    assert.equal(longa.status, 422);
    assert.match(longa.json.erro.campos.mensagem, /no máximo 500 caracteres/);

    const semChave = await c.postJson('/chat', { _csrf: token, mensagem: 'O que é o AideHandle?' });
    assert.equal(semChave.status, 503);
    assert.equal(semChave.json.erro.codigo, 'chat_indisponivel');
    assert.match(semChave.json.erro.mensagem, /indisponível no momento/);
    assert.ok(!JSON.stringify(semChave.json).includes('gsk_'));

    const getChat = await c.get('/chat');
    assert.equal(getChat.status, 405);
    assert.equal(getChat.json.erro.codigo, 'metodo_nao_permitido');

    const log = amb.db.prepare('SELECT * FROM chat_logs ORDER BY id DESC LIMIT 1').get();
    assert.equal(log.resultado, 'sem_chave');
    const colunas = amb.db.prepare('PRAGMA table_info(chat_logs)').all().map((c) => c.name);
    assert.deepEqual(colunas, ['id', 'visitante_hash', 'criado_em', 'resultado', 'trechos_usados', 'duracao_ms']);
  } finally {
    await amb.fechar();
  }
});

test('chat com Groq chama provedor com contexto do FAQ publicado, aplica limite por visitante, trata erros e não guarda conteúdo sensível', async () => {
  const groq = await iniciarGroqFalso();
  const amb = await criarAmbienteTeste({
    env: {
      GROQ_API_KEY: 'gsk_teste_segredo_nao_vazar',
      GROQ_API_URL: groq.url,
      GROQ_MODEL: 'modelo-teste',
      CHAT_LIMITE_POR_VISITANTE: '3',
      CHAT_JANELA_MINUTOS: '10',
      GROQ_TIMEOUT_MS: '5000',
    },
  });
  try {
    const c = new Cliente(amb.baseUrl);
    const pagina = await c.get('/faq');
    assert.match(pagina.texto, /data-chat-disponivel="true"/);
    assert.doesNotMatch(pagina.texto, /gsk_teste_segredo_nao_vazar/);
    const token = pagina.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];

    const resposta = await c.postJson('/chat', { _csrf: token, mensagem: 'O que é o AideHandle?' });
    assert.equal(resposta.status, 200);
    assert.equal(resposta.json.resposta, groq.estado.resposta);
    assert.equal(resposta.json.sem_base, false);
    assert.ok(!JSON.stringify(resposta.json).includes('gsk_teste_segredo_nao_vazar'));

    assert.equal(groq.estado.chamadas.length, 1);
    const chamada = groq.estado.chamadas[0];
    assert.equal(chamada.authorization, 'Bearer gsk_teste_segredo_nao_vazar');
    assert.equal(chamada.body.model, 'modelo-teste');
    assert.equal(chamada.body.messages[0].role, 'system');
    assert.equal(chamada.body.messages[1].role, 'user');
    assert.equal(chamada.body.messages[1].content, 'O que é o AideHandle?');
    assert.match(chamada.body.messages[0].content, /Use SOMENTE os trechos do FAQ/);
    assert.match(chamada.body.messages[0].content, /Pergunta: O que é o AideHandle\?/);
    assert.match(chamada.body.messages[0].content, /O AideHandle é a plataforma que dá um contato próprio ao seu assistente/);
    assert.match(chamada.body.messages[0].content, /Nunca invente recursos, preços/);

    // Sem base relevante: não chama o provedor e orienta falar com a equipe
    const semBase = await c.postJson('/chat', { _csrf: token, mensagem: 'Qual o preço do bolo de morango?' });
    assert.equal(semBase.status, 200);
    assert.equal(semBase.json.sem_base, true);
    assert.equal(semBase.json.resposta, RESPOSTA_SEM_BASE);
    assert.equal(groq.estado.chamadas.length, 1);

    // Erro/ausência de resposta do provedor → erro claro e log mínimo (não vaza segredo)
    groq.estado.modo = 'erro';
    const erroProvedor = await c.postJson('/chat', { _csrf: token, mensagem: 'Como falo com a equipe?' });
    assert.equal(erroProvedor.status, 502);
    assert.equal(erroProvedor.json.erro.codigo, 'assistente_indisponivel');
    assert.match(erroProvedor.json.erro.mensagem, /não conseguiu responder agora/);
    assert.ok(!JSON.stringify(erroProvedor.json).includes('gsk_teste_segredo_nao_vazar'));
    groq.estado.modo = 'ok';

    // Limite por visitante: 3 tentativas válidas já usadas (respondido, sem_base, erro_provedor)
    const limite = await c.postJson('/chat', { _csrf: token, mensagem: 'Quem escreve os artigos?' });
    assert.equal(limite.status, 429);
    assert.equal(limite.json.erro.codigo, 'limite_chat');
    assert.match(limite.json.erro.mensagem, /muitas perguntas em pouco tempo/);
    const limite2 = await c.postJson('/chat', { _csrf: token, mensagem: 'Quem escreve os artigos?' });
    assert.equal(limite2.status, 429);
    assert.equal(groq.estado.chamadas.length, 2); // +1 chamada do erro_provedor; limite não chama provedor

    // Outro visitante (novo cookie/CSRF) não herda o limite do primeiro
    const outro = new Cliente(amb.baseUrl);
    const tokenOutro = await tokenChat(outro);
    const respostaOutro = await outro.postJson('/chat', { _csrf: tokenOutro, mensagem: 'O que é o AideHandle?' });
    assert.equal(respostaOutro.status, 200);

    // Registros mínimos: sem conteúdo das mensagens/respostas, sem segredo e com hash de visitante
    const logs = amb.db.prepare('SELECT * FROM chat_logs ORDER BY id ASC').all();
    assert.ok(logs.length >= 5);
    const textoLogs = JSON.stringify(logs);
    assert.doesNotMatch(textoLogs, /AideHandle|bolo|morango|equipe|gsk_teste_segredo_nao_vazar|O que é/);
    assert.ok(logs.every((l) => /^[a-f0-9]{64}$/.test(l.visitante_hash)));
    const resultados = logs.map((l) => l.resultado);
    assert.ok(resultados.includes('respondido'));
    assert.ok(resultados.includes('sem_base'));
    assert.ok(resultados.includes('erro_provedor'));
    assert.ok(resultados.includes('limite'));
    assert.ok(!resultados.some((r) => /segredo|AideHandle/.test(r)));
  } finally {
    await amb.fechar();
    await groq.fechar();
  }
});

test('FAQ publicado é a única base do chat: pergunta despublicada não entra no contexto', async () => {
  const groq = await iniciarGroqFalso();
  const amb = await criarAmbienteTeste({
    env: { GROQ_API_KEY: 'gsk_teste', GROQ_API_URL: groq.url },
  });
  try {
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const painel = await dono.get('/painel/faq');
    const csrf = painel.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
    const alvo = listarFaqAdmin(amb.db)
      .flatMap((g) => g.perguntas)
      .find((p) => p.pergunta === 'O que é o AideHandle?');
    const despublicar = await dono.postForm(`/painel/faq/perguntas/${alvo.id}`, {
      _csrf: csrf,
      grupo_id: String(alvo.grupo_id),
      pergunta: alvo.pergunta,
      resposta: alvo.resposta,
      ordem: String(alvo.ordem),
    });
    assert.equal(despublicar.status, 303);

    const visitante = new Cliente(amb.baseUrl);
    const token = await tokenChat(visitante);
    const r = await visitante.postJson('/chat', { _csrf: token, mensagem: 'O que é o AideHandle?' });
    assert.equal(r.status, 200);
    assert.equal(r.json.sem_base, false);
    assert.equal(groq.estado.chamadas.length, 1);
    const contexto = groq.estado.chamadas[0].body.messages[0].content;
    assert.doesNotMatch(contexto, /Pergunta: O que é o AideHandle\?/);
    assert.doesNotMatch(contexto, /O AideHandle é a plataforma que dá um contato próprio ao seu assistente/);
    // Sem nenhum trecho relevante publicado, o provedor não é chamado
    const semBase = await visitante.postJson('/chat', { _csrf: token, mensagem: 'Qual o preço do bolo de morango?' });
    assert.equal(semBase.status, 200);
    assert.equal(semBase.json.sem_base, true);
    assert.equal(semBase.json.resposta, RESPOSTA_SEM_BASE);
    assert.equal(groq.estado.chamadas.length, 1);
    assert.ok(!listarFaqPublico(amb.db).flatMap((g) => g.perguntas).some((p) => p.id === alvo.id));
  } finally {
    await amb.fechar();
    await groq.fechar();
  }
});
