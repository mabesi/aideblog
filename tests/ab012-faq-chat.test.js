import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { listarFaqPublico, listarFaqAdmin } from '../src/services/faq.js';
import { montarBaseChat, validarMensagemChat } from '../src/services/chat.js';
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
    assert.equal(publicos.length, 7);
    assert.equal(publicos.reduce((n, g) => n + g.perguntas.length, 0), 108);
    assert.equal(amb.db.infoFaqInicial?.aplicada, true);

    const c = new Cliente(amb.baseUrl);
    const faq = await c.get('/faq');
    assert.equal(faq.status, 200);
    assert.match(faq.texto, /Plataforma/);
    assert.match(faq.texto, /Assistentes/);
    assert.match(faq.texto, /O que é o AideHandle\?/);
    assert.match(faq.texto, /O AideHandle é a plataforma que dá um contato próprio ao seu assistente\./);
    const lds = extrairJsonLd(faq.texto);
    const faqLd = lds.find((b) => b['@type'] === 'FAQPage');
    assert.equal(faqLd.mainEntity.length, 108);

    // FAQ publicado é a base do motor do chat
    const base = montarBaseChat(amb.db, { agora: amb.agora() });
    assert.ok(base.qa.some((item) => item.question === 'Como falo com a equipe?'));
    assert.ok(base.qa.every((item) => item.answer && item.topic));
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
    assert.match(painel.texto, /Perguntas do FAQ/);
    assert.match(painel.texto, /Grupos do FAQ/);
    assert.match(painel.texto, /O que é IA\?/);
    assert.match(painel.texto, /href="\/painel\/faq\/perguntas\/1">Editar/);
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
    let faq = await publico.get('/faq?categoria=plataforma');
    assert.match(faq.texto, /Plataforma/);
    assert.match(faq.texto, /Posso ler sem conta\?/);
    assert.match(faq.texto, /Como começar pelo blog\?/);
    assert.ok(faq.texto.indexOf('Posso ler sem conta?') < faq.texto.indexOf('Como começar pelo blog?'), 'ordem das perguntas');
    assert.ok(listarFaqPublico(amb.db).some((g) => g.nome === 'Comece por aqui'));

    // Editar grupo: renomear e mudar ordem mantendo publicado
    const grupoAtualizado = await dono.postForm(`/painel/faq/grupos/${grupo.id}`, {
      _csrf: csrf, nome: 'Primeiros passos', ordem: '99', publicado: '1',
    });
    assert.equal(grupoAtualizado.status, 303);
    faq = await publico.get('/faq?categoria=plataforma');
    assert.match(faq.texto, /Como começar pelo blog\?/);
    assert.ok(listarFaqPublico(amb.db).some((g) => g.nome === 'Primeiros passos'));
    assert.ok(!listarFaqPublico(amb.db).some((g) => g.nome === 'Comece por aqui'));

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
    faq = await publico.get('/faq?categoria=plataforma');
    assert.doesNotMatch(faq.texto, /Posso ler sem conta\?/);
    const publicos = listarFaqPublico(amb.db);
    assert.ok(!publicos.flatMap((g) => g.perguntas).some((p) => p.id === perguntaOrdem1.id));
    const baseDepois = montarBaseChat(amb.db, { agora: amb.agora() });
    assert.ok(!baseDepois.qa.some((t) => t.question === 'Posso ler sem conta?'));
    assert.ok(!baseDepois.qa.some((t) => t.answer === 'Sim, a leitura de todos os artigos é aberta.'));
    const lds = extrairJsonLd(faq.texto).find((b) => b['@type'] === 'FAQPage');
    assert.ok(!lds.mainEntity.some((q) => q.name === 'Posso ler sem conta?'));

    // Ocultar grupo inteiro → some do público e do chat
    const ocultarGrupo = await dono.postForm(`/painel/faq/grupos/${grupo.id}`, {
      _csrf: csrf, nome: 'Primeiros passos', ordem: '99',
    });
    assert.equal(ocultarGrupo.status, 303);
    faq = await publico.get('/faq?categoria=plataforma');
    assert.doesNotMatch(faq.texto, /Posso ler sem conta\?/);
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
    faq = await publico.get('/faq?categoria=plataforma');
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

async function iniciarModeloFalso() {
  const estado = {
    chamadas: [],
    modo: 'ok',
    resposta: 'Resposta do assistente de teste.',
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
      if (estado.modo === 'temporario') {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'falha temporária simulada' } }));
        return;
      }
      if (estado.modo === 'cota') {
        res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': '30' });
        res.end(JSON.stringify({ error: { message: 'rate limit simulado' } }));
        return;
      }
      if (estado.modo === 'configuracao') {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'invalid api key simulado' } }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: estado.resposta }, finish_reason: 'stop' }] }));
    });
  });
  await new Promise((resolve) => servidor.listen(0, '127.0.0.1', resolve));
  const porta = servidor.address().port;
  return {
    estado,
    url: `http://127.0.0.1:${porta}/v1`,
    async fechar() {
      await new Promise((resolve) => servidor.close(resolve));
    },
  };
}

function envModelo(modelo, extras = {}) {
  return {
    MODEL_PROVIDER: 'openai',
    MODEL_NAME: 'modelo-teste',
    MODEL_API_KEY: 'segredo_modelo_nao_vazar',
    MODEL_BASE_URL: modelo.url,
    MODEL_TIMEOUT_MS: '5000',
    ...extras,
  };
}

test('chat sem modelo configurado responde direto da base, mostra erro de configuração educado e exige CSRF/validação', async () => {
  const amb = await criarAmbienteTeste({ env: {} });
  try {
    const c = new Cliente(amb.baseUrl);
    const faq = await c.get('/faq');
    assert.equal(faq.status, 200);
    assert.match(faq.texto, /id="chatbtn"/);
    assert.match(faq.texto, /id="chat-painel"/);
    assert.match(faq.texto, /data-chat-disponivel="true"/);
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

    // Resposta direta do FAQ publicado funciona mesmo sem modelo configurado
    const direta = await c.postJson('/chat', { _csrf: token, mensagem: 'O que é o AideHandle?' });
    assert.equal(direta.status, 200);
    assert.match(direta.json.resposta, /O AideHandle é a plataforma que dá um contato próprio ao seu assistente/);

    // Pergunta que exige o modelo mostra erro de configuração educado, sem detalhe interno
    const semModelo = await c.postJson('/chat', { _csrf: token, mensagem: 'Quero um resumo criativo sobre robótica espacial' });
    assert.equal(semModelo.status, 503);
    assert.equal(semModelo.json.erro.codigo, 'chat_indisponivel');
    assert.equal(semModelo.json.erro.tipo, 'configuration');
    assert.match(semModelo.json.erro.mensagem, /indisponível no momento/);
    assert.doesNotMatch(JSON.stringify(semModelo.json), /chave|modelo|api key|provider/i);

    const getChat = await c.get('/chat');
    assert.equal(getChat.status, 405);
    assert.equal(getChat.json.erro.codigo, 'metodo_nao_permitido');

    const logs = amb.db.prepare('SELECT * FROM chat_logs ORDER BY id ASC').all();
    assert.ok(logs.some((l) => l.resultado === 'respondido'));
    const colunas = amb.db.prepare('PRAGMA table_info(chat_logs)').all().map((c) => c.name);
    assert.deepEqual(colunas, ['id', 'visitante_hash', 'criado_em', 'resultado', 'trechos_usados', 'duracao_ms']);
  } finally {
    await amb.fechar();
  }
});

test('chat responde direto da base sem chamar o modelo, chama quando precisa, trata cota/temporário/configuração e respeita o limite', async () => {
  const modelo = await iniciarModeloFalso();
  const amb = await criarAmbienteTeste({
    env: envModelo(modelo, {
      CHAT_LIMITE_POR_VISITANTE: '5',
      CHAT_JANELA_MINUTOS: '10',
    }),
  });
  try {
    const c = new Cliente(amb.baseUrl);
    const pagina = await c.get('/faq');
    assert.match(pagina.texto, /data-chat-disponivel="true"/);
    assert.doesNotMatch(pagina.texto, /segredo_modelo_nao_vazar/);
    const token = pagina.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];

    // Resposta direta: não chama o provedor e devolve o texto do FAQ
    const direta = await c.postJson('/chat', { _csrf: token, mensagem: 'O que é o AideHandle?' });
    assert.equal(direta.status, 200);
    assert.equal(direta.json.sem_base, false);
    assert.equal(direta.json.fonte, 'direct');
    assert.match(direta.json.resposta, /O AideHandle é a plataforma que dá um contato próprio ao seu assistente/);
    assert.equal(modelo.estado.chamadas.length, 0);
    assert.ok(Array.isArray(direta.json.links));
    assert.ok(!JSON.stringify(direta.json).includes('segredo_modelo_nao_vazar'));

    // Pergunta nova chama o modelo com as regras de redação e a base
    modelo.estado.resposta = 'Resposta nova do assistente de teste.';
    const modeloUsado = await c.postJson('/chat', { _csrf: token, mensagem: 'Quero um resumo criativo sobre robótica espacial' });
    assert.equal(modeloUsado.status, 200);
    assert.equal(modeloUsado.json.fonte, 'model');
    assert.equal(modeloUsado.json.resposta, 'Resposta nova do assistente de teste.');
    assert.equal(modelo.estado.chamadas.length, 1);
    const chamada = modelo.estado.chamadas[0];
    assert.equal(chamada.authorization, 'Bearer segredo_modelo_nao_vazar');
    assert.equal(chamada.body.model, 'modelo-teste');
    assert.equal(chamada.body.messages[0].role, 'system');
    assert.equal(chamada.body.messages[1].role, 'user');
    assert.equal(chamada.body.messages[1].content, 'Quero um resumo criativo sobre robótica espacial');
    assert.match(chamada.body.messages[0].content, /plataforma conecta um assistente que a pessoa já usa/);
    assert.match(chamada.body.messages[0].content, /nunca prometa criar um assistente do zero/i);
    assert.match(chamada.body.messages[0].content, /senha só daquele serviço/);
    assert.match(chamada.body.messages[0].content, /~handle é o endereço do assistente/);
    assert.match(chamada.body.messages[0].content, /@user é a pessoa responsável/);
    assert.doesNotMatch(chamada.body.messages[0].content, /@handle/);

    // Falha temporária do provedor
    modelo.estado.modo = 'temporario';
    const temporario = await c.postJson('/chat', { _csrf: token, mensagem: 'Outra pergunta nova sobre robótica lunar' });
    assert.equal(temporario.status, 502);
    assert.equal(temporario.json.erro.codigo, 'assistente_indisponivel');
    assert.equal(temporario.json.erro.tipo, 'temporary');
    assert.match(temporario.json.erro.mensagem, /não conseguiu responder agora/);
    assert.ok(!JSON.stringify(temporario.json).includes('segredo_modelo_nao_vazar'));

    // Cota do provedor com tempo exato de espera (após a espera curta da falha temporária)
    amb.avancar(61000);
    modelo.estado.modo = 'cota';
    const cota = await c.postJson('/chat', { _csrf: token, mensagem: 'Outra pergunta nova sobre robótica marciana' });
    assert.equal(cota.status, 429);
    assert.equal(cota.json.erro.codigo, 'limite_provedor');
    assert.equal(cota.json.erro.tipo, 'quota');
    assert.equal(cota.json.erro.espera_segundos, 30);
    assert.match(cota.json.erro.mensagem, /bastante procura agora/);
    assert.doesNotMatch(cota.json.erro.mensagem, /provedor|modelo|limite do provedor/i);
    assert.equal(cota.headers.get('retry-after'), '30');

    // Erro de configuração do provedor não vaza detalhe interno (após a espera da cota)
    amb.avancar(31000);
    modelo.estado.modo = 'configuracao';
    const configuracao = await c.postJson('/chat', { _csrf: token, mensagem: 'Outra pergunta nova sobre robótica solar' });
    assert.equal(configuracao.status, 503);
    assert.equal(configuracao.json.erro.codigo, 'chat_indisponivel');
    assert.equal(configuracao.json.erro.tipo, 'configuration');
    assert.match(configuracao.json.erro.mensagem, /indisponível no momento/);
    assert.doesNotMatch(JSON.stringify(configuracao.json), /invalid api key|simulado|modelo-teste/i);

    // Limite interno por visitante (5 válidas: 1 direta + 4 modelo)
    modelo.estado.modo = 'ok';
    const limite = await c.postJson('/chat', { _csrf: token, mensagem: 'Outra pergunta nova sobre robótica lunar' });
    assert.equal(limite.status, 429);
    assert.equal(limite.json.erro.codigo, 'limite_chat');
    assert.match(limite.json.erro.mensagem, /muitas perguntas em pouco tempo/);
    assert.match(limite.json.erro.mensagem, /Limite: 5 perguntas a cada 10 minutos/);

    // Cookie novo no mesmo IP não zera o limite; resposta direta da base continua funcionando
    const outro = new Cliente(amb.baseUrl);
    const tokenOutro = await tokenChat(outro);
    const respostaOutro = await outro.postJson('/chat', { _csrf: tokenOutro, mensagem: 'O que é o AideHandle?' });
    assert.equal(respostaOutro.status, 200);
    assert.equal(respostaOutro.json.fonte, 'direct');

    // Registros mínimos sem conteúdo nem segredo
    const logs = amb.db.prepare('SELECT * FROM chat_logs ORDER BY id ASC').all();
    const textoLogs = JSON.stringify(logs);
    assert.doesNotMatch(textoLogs, /AideHandle|robótica|segredo_modelo_nao_vazar|O que é/);
    assert.ok(logs.every((l) => /^[a-f0-9]{64}$/.test(l.visitante_hash)));
  } finally {
    await amb.fechar();
    await modelo.fechar();
  }
});

test('FAQ publicado é a única base do chat: pergunta despublicada sai da base e o desconhecido vira sem resposta com origem blog', async () => {
  const modelo = await iniciarModeloFalso();
  const amb = await criarAmbienteTeste({ env: envModelo(modelo) });
  try {
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const painel = await dono.get('/painel/faq');
    const csrf = painel.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
    const alvo = listarFaqAdmin(amb.db)
      .flatMap((g) => g.perguntas)
      .find((p) => p.pergunta === 'Como funcionam exportação, retenção e exclusão de dados?');
    const despublicar = await dono.postForm(`/painel/faq/perguntas/${alvo.id}`, {
      _csrf: csrf,
      grupo_id: String(alvo.grupo_id),
      pergunta: alvo.pergunta,
      resposta: alvo.resposta,
      ordem: String(alvo.ordem),
    });
    assert.equal(despublicar.status, 303);
    assert.ok(!montarBaseChat(amb.db, { agora: amb.agora() }).qa.some((q) => q.id === `faq-${alvo.id}`));

    const visitante = new Cliente(amb.baseUrl);
    const token = await tokenChat(visitante);
    modelo.estado.resposta = 'Resposta sem usar o item despublicado.';
    const r = await visitante.postJson('/chat', { _csrf: token, mensagem: 'Como funcionam exportação, retenção e exclusão de dados?' });
    assert.equal(r.status, 200);
    assert.equal(r.json.sem_base, false);
    assert.equal(modelo.estado.chamadas.length, 1);
    const contexto = modelo.estado.chamadas[0].body.messages[0].content;
    assert.doesNotMatch(contexto, /Como funcionam exportação, retenção e exclusão de dados\?/);
    assert.doesNotMatch(contexto, /Não há exportação automática em botão/);

    modelo.estado.resposta = 'SEM_RESPOSTA';
    const semBase = await visitante.postJson('/chat', { _csrf: token, mensagem: 'Qual o preço do bolo de morango?' });
    assert.equal(semBase.status, 200);
    assert.equal(semBase.json.sem_base, true);
    assert.equal(semBase.json.sem_resposta, true);
    assert.match(semBase.json.resposta, /^Desculpe, infelizmente ainda não tenho essa informação./);
    const guardada = amb.db.prepare('SELECT pergunta, origem FROM chat_perguntas_sem_resposta').get();
    assert.equal(guardada.pergunta, 'Qual o preço do bolo de morango?');
    assert.equal(guardada.origem, 'blog');
  } finally {
    await amb.fechar();
    await modelo.fechar();
  }
});
