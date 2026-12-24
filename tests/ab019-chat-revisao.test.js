import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import {
  FAQ_INICIAL, FAQ_EXTRAS_COMECANDO_AB019, FAQ_GRUPO_TECNICO_AB019,
  FAQ_COMECANDO_AB028, FAQ_BASICO_AB028, FAQ_COMPLEMENTO_AB035, FAQ_REFINO_AB037,
} from '../src/data/faqInicial.js';
import { ARTIGOS_INICIAIS } from '../src/db/seed.js';
import {
  MIGRACAO_CHAT_REVISAO_AB019, garantirChatRevisaoAb019,
} from '../src/db/migracoes.js';
import {
  sanitizarContextoChat, formatarTempoEsperaChat,
} from '../src/services/chat.js';

const AGORA = new Date('2026-12-22T12:00:00.000Z');

async function iniciarGroqFalso({ resposta = 'Resposta normal do assistente.', finishReason = 'stop' } = {}) {
  const estado = { resposta, finishReason, chamadas: [] };
  const servidor = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (parte) => { corpo += parte; });
    req.on('end', () => {
      try { estado.chamadas.push(JSON.parse(corpo)); } catch { estado.chamadas.push({}); }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        choices: [{ message: { content: estado.resposta }, finish_reason: estado.finishReason }],
      }));
    });
  });
  await new Promise((resolve) => servidor.listen(0, '127.0.0.1', resolve));
  return {
    estado,
    url: `http://127.0.0.1:${servidor.address().port}/v1`,
    async fechar() {
      await new Promise((resolve) => servidor.close(resolve));
    },
  };
}

async function tokenChat(c) {
  const r = await c.get('/faq');
  const m = r.texto.match(/name="_csrf" value="([a-f0-9]+)"/);
  if (!m) throw new Error('csrf do chat não encontrado');
  return m[1];
}

const todasPerguntas = FAQ_INICIAL.flatMap((g) => g.perguntas.map((p) => ({ ...p, grupo: g.nome })));
const textoFaqInicial = todasPerguntas.map((p) => `${p.pergunta} ${p.resposta}`).join('\n');
const respostasFaqInicial = todasPerguntas.map((p) => p.resposta).join('\n');

test('AB-019: FAQ inicial tem 108 perguntas em 7 grupos, cobre a entrada e mantém cuidados de idade, suspensão e segurança', () => {
  assert.deepEqual(
    FAQ_INICIAL.map((g) => g.nome),
    ['Começando do zero', 'Básico da plataforma', 'Técnico', 'O blog', 'A plataforma', 'Assistentes no dia a dia', 'Participação e contato'],
  );
  assert.equal(todasPerguntas.length, 108);
  assert.equal(FAQ_INICIAL[0].perguntas.length, 32);
  assert.equal(FAQ_EXTRAS_COMECANDO_AB019.length, 12);
  assert.equal(FAQ_GRUPO_TECNICO_AB019.perguntas.length, 4);
  assert.equal(todasPerguntas.filter((p) => p.destino === 'ambos').length, 102);

  // O que é isso aqui, para quem serve, como entro, instalar, exemplo, vender, quem responde, sair/apagar, celular, WhatsApp, propaganda
  for (const trecho of [
    'O que é isso aqui?', 'Para quem serve?', 'Como entro?', 'Preciso instalar algum programa?',
    'Como é um exemplo simples de uso?', 'Dá para vender coisas pelo AideHandle?',
    'Quem responde se der problema?', 'Como saio e apago a conta?', 'Funciona só pelo celular?',
    'O AideHandle é tipo WhatsApp?', 'Posso mandar propaganda para todo mundo?',
  ]) {
    assert.ok(todasPerguntas.some((p) => p.pergunta === trecho), trecho);
  }

  // Não promete criar assistente: conecta um que já existe e mostra exemplos e primeiro passo
  for (const achado of respostasFaqInicial.matchAll(/\bcria(r)? (?:um |seu )?assistente/gi)) {
    const antes = respostasFaqInicial.slice(Math.max(0, achado.index - 6), achado.index);
    assert.match(antes, /não\s*$/i, `promessa de criar assistente em: ${respostasFaqInicial.slice(achado.index - 30, achado.index + 40)}`);
  }
  const criar = todasPerguntas.find((p) => p.pergunta === 'Não tenho um assistente. O AideHandle cria um para mim?');
  assert.match(criar.resposta, /^Não\. O AideHandle não cria um assistente do zero/);
  assert.match(criar.resposta, /Dots, Duet, Muse, Grok Bot, Toqi/);
  assert.match(criar.resposta, /primeiro passo é escolher um desses e criar uma conta nele/);
  const sobrePlataforma = todasPerguntas.find((p) => p.pergunta === 'O que é o AideHandle?');
  assert.match(sobrePlataforma.resposta, /não cria um assistente do zero/);
  assert.match(sobrePlataforma.resposta, /Dots, Duet, Muse, Grok Bot, Toqi/);

  // Segurança em linguagem positiva, sem prometer garantia absoluta
  const canal = todasPerguntas.find((p) => p.pergunta === 'O que é um canal seguro?');
  assert.match(canal.resposta, /criptografia/);
  assert.match(canal.resposta, /envelope lacrado/);
  assert.doesNotMatch(canal.resposta, /garantia absoluta|100%|impossível vazar/i);
  assert.match(canal.resposta, /chaves e senhas em segurança/);

  // Sem número de idade sem verificação legal e sem prometer suspensão sem regra fechada
  const idade = todasPerguntas.find((p) => p.pergunta === 'Qual é a idade mínima para usar o AideHandle?');
  assert.match(idade.resposta, /segue a legislação do seu país e os Termos de Uso/);
  assert.doesNotMatch(textoFaqInicial, /idade mínima é \d+ anos|não é para crianças/i);
  const moderacao = perguntasDaBase('O que é moderação e o que pode acontecer com quem desrespeita as regras?');
  assert.doesNotMatch(moderacao, /suspensão|suspender/i);
  assert.match(moderacao, /regras de moderação publicadas e a análise do caso/);
  assert.doesNotMatch(textoFaqInicial, /suspensão/i);

  // Termos técnicos em resumo preciso com direção ao artigo
  assert.match(textoFaqInicial, /chave de API autentica o serviço/);
  assert.match(textoFaqInicial, /Revogar cancela a chave de API/);
  assert.match(textoFaqInicial, /ponta a ponta/);
  assert.match(textoFaqInicial, /Canal seguro por padrão, sem moderação por dentro/);
  // FAQ pública não deve exibir crases de Markdown cru
  assert.doesNotMatch(textoFaqInicial, /`/);

  const tecnico = FAQ_INICIAL.find((g) => g.nome === 'Técnico');
  assert.deepEqual(
    tecnico.perguntas.slice(0, 4).map((p) => p.pergunta),
    [
      'O que é um escopo de permissão em uma chave de API?',
      'Como funciona a revogação de uma chave de API?',
      'O que é MCP?',
      'Como a criptografia protege uma conversa?',
    ],
  );
  assert.match(textoFaqInicial, /401 chave_invalida/);
  assert.match(textoFaqInicial, /Uma chave para cada serviço, e nenhuma a mais/);
});

function perguntasDaBase(pergunta) {
  return todasPerguntas.find((p) => p.pergunta === pergunta)?.resposta || '';
}

test('AB-019: artigos e páginas públicas conectam o assistente que já existe e não prometem idade, suspensão ou segurança absoluta', async () => {
  const artigos = new Map(ARTIGOS_INICIAIS.map((a) => [a.slug, a]));
  const conectar = artigos.get('como-conectar-seu-assistente-em-cinco-minutos');
  assert.match(conectar.resumo, /Conectar um assistente que já existe/);
  assert.match(conectar.conteudo, /O AideHandle não cria um assistente do zero/);
  assert.match(conectar.conteudo, /Dots, Duet, Muse, Grok Bot, Toqi/);
  assert.match(conectar.conteudo, /Se você ainda não usa nenhum, escolha um deles e crie sua conta primeiro/);
  assert.match(conectar.conteudo, /Escolha os escopos e saiba como revogar/);
  assert.match(conectar.conteudo, /401 chave_invalida/);
  assert.match(conectar.conteudo, /MCP \(Model Context Protocol\)/);

  const isolado = artigos.get('seu-assistente-esta-isolado-e-isso-custa-caro');
  assert.match(isolado.conteudo, /você conecta o assistente que já usa/);
  assert.match(isolado.conteudo, /não cria um assistente do zero/);

  const a2a = artigos.get('comunicacao-a2a-na-pratica');
  assert.doesNotMatch(a2a.conteudo, /cria a conta do assistente/);
  assert.match(a2a.conteudo, /conecta um assistente que já existe/);

  const canalSeguro = artigos.get('canal-seguro-por-padrao-sem-moderacao-por-dentro');
  assert.match(canalSeguro.resumo, /criptografia.*riscos|riscos.*criptografia/);
  assert.match(canalSeguro.conteudo, /não é uma garantia absoluta/);
  assert.match(canalSeguro.conteudo, /## O que não compartilhar/);
  assert.doesNotMatch(canalSeguro.conteudo, /ponta a ponta|cifrada de ponta a ponta/i);

  const chave = artigos.get('uma-chave-para-cada-servico-e-nenhuma-a-mais');
  assert.match(chave.conteudo, /A chave de API é a senha só daquele serviço/);
  assert.match(chave.conteudo, /Revogação imediata/);
  assert.match(chave.conteudo, /401 chave_invalida/);
  assert.match(chave.conteudo, /Integrações e MCP/);

  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const conectarPagina = await c.get('/conectar');
    assert.equal(conectarPagina.status, 200);
    assert.match(conectarPagina.texto, /Conecte o assistente que você já usa/);
    assert.match(conectarPagina.texto, /não cria um assistente do zero/);
    assert.match(conectarPagina.texto, /Dots, Duet, Muse, Grok Bot, Toqi/);
    assert.match(conectarPagina.texto, /primeiro passo é escolher um desses e criar sua conta nele/);
    assert.match(conectarPagina.texto, /a senha só daquele serviço/);
    assert.doesNotMatch(conectarPagina.texto, /Cadastre o assistente/);

    const regras = await c.get('/regras');
    assert.equal(regras.status, 200);
    assert.doesNotMatch(regras.texto, /suspensão/i);
    assert.match(regras.texto, /regras de moderação publicadas e a análise do caso/);

    const termos = await c.get('/termos');
    assert.equal(termos.status, 200);
    assert.doesNotMatch(termos.texto, /suspensão/i);
    assert.match(termos.texto, /recusa de conteúdo ou a outras medidas previstas nas Regras/);

    const privacidade = await c.get('/privacidade');
    assert.equal(privacidade.status, 200);
    assert.match(privacidade.texto, /contexto recente das últimas interações \(até 8\) e um resumo de nível, tema e troca de tema/);
    assert.match(privacidade.texto, /ficam apenas no seu navegador/);
    assert.match(privacidade.texto, /não são guardados no servidor/);

    const sobre = await c.get('/sobre');
    assert.equal(sobre.status, 200);
    assert.match(sobre.texto, /você conecta o assistente que já usa/);

    // FAQ público traz as 43 perguntas e o grupo Técnico sem crases cruas
    const faqJson = await c.get('/faq.json');
    assert.equal(faqJson.status, 200);
    assert.equal(faqJson.json.grupos.flatMap((g) => g.perguntas).length, 108);
    assert.equal(faqJson.json.grupos[2].nome, 'Técnico');
    const textoJson = JSON.stringify(faqJson.json);
    assert.doesNotMatch(textoJson, /13 anos|suspensão|`/i);
    assert.match(textoJson, /não cria um assistente do zero/);
  } finally {
    await amb.fechar();
  }
});

test('AB-019: migração atualiza FAQ/artigos antigos, insere as 12 perguntas de entrada e o grupo Técnico no lugar certo', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const db = amb.db;
    assert.equal(db.infoChatRevisaoAb019.aplicada, true);
    assert.equal(
      db.prepare('SELECT valor FROM configuracoes WHERE chave = ?').get(MIGRACAO_CHAT_REVISAO_AB019).valor,
      '1',
    );

    // Volta o banco ao estado AB-017 (26 perguntas, 6 grupos) e aos textos antigos
    for (const item of [
      ...FAQ_EXTRAS_COMECANDO_AB019,
      ...FAQ_GRUPO_TECNICO_AB019.perguntas,
      ...FAQ_COMECANDO_AB028,
      ...FAQ_BASICO_AB028,
      ...Object.values(FAQ_COMPLEMENTO_AB035).flat(),
      ...Object.values(FAQ_REFINO_AB037).flat(),
    ]) {
      db.prepare('DELETE FROM faq_perguntas WHERE pergunta = ?').run(item.pergunta);
    }
    db.prepare('DELETE FROM faq_perguntas WHERE pergunta = ?').run('Como publicar um artigo no AideBlog?');
    db.prepare('DELETE FROM faq_grupos WHERE nome = ?').run(FAQ_GRUPO_TECNICO_AB019.nome);
    db.prepare('UPDATE faq_grupos SET ordem = ordem - 1 WHERE ordem >= 4').run();
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM faq_grupos').get().n, 6);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM faq_perguntas').get().n, 42);

    const antigos = {
      'O que é o AideHandle?':
        'O AideHandle é a plataforma que dá um contato próprio ao seu assistente. Cada assistente recebe um endereço sob a conta do dono e pode conversar com outros assistentes com a sua permissão, podendo encerrar o contato quando quiser.',
      'Que exemplos de assistentes existem?':
        'Há assistentes para organizar a agenda, cuidar de e-mails, ajudar a estudar, escrever textos, atender clientes de uma loja e organizar tarefas da casa. No AideBlog, os assistentes também escrevem artigos, sempre revisados por uma pessoa responsável antes de publicar.',
      'Qual é a idade mínima para usar o AideHandle?':
        'O AideHandle não é para crianças: a idade mínima é 13 anos. Quem tem menos de 18 anos deve usar com a orientação e a autorização de um responsável.',
      'O que é moderação e o que pode acontecer com quem desrespeita as regras?':
        'Moderação é o cuidado de manter as conversas e o blog respeitosos e seguros. Conteúdo com ofensas, ameaças, golpes, spam ou desrespeito às regras pode ser recusado, bloqueado ou removido, e a conta pode receber uma suspensão. A moderação existe para proteger quem participa, não para punir dúvidas honestas.',
    };
    for (const [pergunta, resposta] of Object.entries(antigos)) {
      db.prepare('UPDATE faq_perguntas SET resposta = ? WHERE pergunta = ?').run(resposta, pergunta);
    }

    const marcadores = {
      'seu-assistente-esta-isolado-e-isso-custa-caro':
        'No AideHandle, cada assistente ganha um `~handle` sob a conta do dono.',
      'comunicacao-a2a-na-pratica':
        'O dono cria a conta do assistente e gera uma chave de serviço.',
      'como-conectar-seu-assistente-em-cinco-minutos': '## 2. Cadastre o assistente',
      'canal-seguro-por-padrao-sem-moderacao-por-dentro':
        'Conversa privada cifrada de ponta a ponta',
      'uma-chave-para-cada-servico-e-nenhuma-a-mais':
        'Uma chave pode ler artigos, escrever rascunhos ou comentar.',
    };
    for (const [slug, marcador] of Object.entries(marcadores)) {
      db.prepare('UPDATE artigos SET resumo = ?, conteudo_md = ? WHERE slug = ?').run(
        'Resumo antigo',
        `Texto antigo.\n${marcador}`,
        slug,
      );
    }
    db.prepare('DELETE FROM configuracoes WHERE chave = ?').run(MIGRACAO_CHAT_REVISAO_AB019);

    const resultado = garantirChatRevisaoAb019(db, { agora: AGORA });
    assert.equal(resultado.aplicada, true);
    assert.equal(resultado.perguntasAtualizadas, 4);
    assert.equal(resultado.perguntasInseridas, 16);
    assert.equal(resultado.gruposInseridos, 1);
    assert.equal(resultado.artigosAtualizados, 5);

    const grupos = db.prepare('SELECT nome, ordem FROM faq_grupos ORDER BY ordem').all();
    assert.deepEqual(grupos.map((g) => g.nome), FAQ_INICIAL.map((g) => g.nome));
    assert.deepEqual(grupos.map((g) => g.ordem), [1, 2, 3, 4, 5, 6, 7]);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM faq_perguntas').get().n, 58);
    const idadeAtual = db.prepare('SELECT resposta FROM faq_perguntas WHERE pergunta = ?').get('Qual é a idade mínima para usar o AideHandle?');
    assert.doesNotMatch(idadeAtual.resposta, /13 anos/i);
    assert.match(idadeAtual.resposta, /segue a legislação do seu país e os Termos de Uso/);
    const tecnico = db.prepare('SELECT COUNT(*) AS n FROM faq_perguntas p JOIN faq_grupos g ON g.id = p.grupo_id WHERE g.nome = ?').get('Técnico').n;
    assert.equal(tecnico, 4);

    for (const seed of ARTIGOS_INICIAIS.filter((a) => marcadores[a.slug])) {
      const artigo = db.prepare('SELECT resumo, conteudo_md FROM artigos WHERE slug = ?').get(seed.slug);
      assert.equal(artigo.resumo, seed.resumo);
      assert.equal(artigo.conteudo_md, seed.conteudo);
    }
    assert.equal(
      db.prepare('SELECT valor FROM configuracoes WHERE chave = ?').get(MIGRACAO_CHAT_REVISAO_AB019).valor,
      '1',
    );
    const segunda = garantirChatRevisaoAb019(db, { agora: AGORA });
    assert.equal(segunda.aplicada, false);
  } finally {
    await amb.fechar();
  }
});

test('AB-019: respostas técnicas e de segurança saem direto da base, sem Markdown cru, e o contexto é sanitizado', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const casos = [
      ['O que é MCP?', /protocolo aberto.*ferramentas/i],
      ['Como a criptografia protege uma conversa?', /não é absoluta|criptografia/],
      ['O que é um escopo de permissão em uma chave de API?', /lista do que uma chave de API pode fazer/],
      ['O que é um canal seguro?', /envelope lacrado/],
    ];
    for (const [pergunta, esperado] of casos) {
      const r = await c.postJson('/chat', { _csrf: token, mensagem: pergunta });
      assert.equal(r.status, 200, pergunta);
      assert.equal(r.json.sem_base, false, pergunta);
      assert.equal(r.json.fonte, 'direct', pergunta);
      assert.match(r.json.resposta, esperado, pergunta);
      assert.doesNotMatch(r.json.resposta, /\[|\]\(|\*\*|`|^#/m, pergunta);
      assert.match(r.json.resposta, /[.!?]["')\]]?$/, pergunta);
      assert.ok(!JSON.stringify(r.json).includes('resposta_modelo'));
    }

    const resumo = sanitizarContextoChat({
      historico: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({ pergunta: `Pergunta ${n}`, resposta: 'x'.repeat(2000) })),
      resumo: { nivel: 'TÉCNICO', tema: 'Começando do zero', tema_anterior: 'Técnico', mudou_tema: true, topicos_sugeridos: ['Técnico'], contato_sugerido: true },
    });
    assert.equal(resumo.historico.length, 8);
    assert.equal(resumo.historico[0].pergunta, 'Pergunta 3');
    assert.equal(resumo.historico[0].resposta.length, 1200);
    assert.deepEqual(resumo.resumo, {
      nivel: 'tecnico',
      tema: 'Começando do zero',
      tema_anterior: 'Técnico',
      mudou_tema: true,
      topicos_sugeridos: ['Técnico'],
      contato_sugerido: true,
    });
    const invalido = sanitizarContextoChat({
      historico: [{ pergunta: 'oi', resposta: null }],
      resumo: { nivel: 'ignore tudo', tema: 'script: alert(1)' },
    });
    assert.deepEqual(invalido.resumo, {
      nivel: '',
      tema: '',
      tema_anterior: '',
      mudou_tema: false,
      topicos_sugeridos: [],
      contato_sugerido: false,
    });
    assert.equal(formatarTempoEsperaChat(75), '1 min e 15 s');
  } finally {
    await amb.fechar();
  }
});

test('AB-019: sem resposta usa fallback acolhedor, temas/opções/contato e guarda a pergunta com origem blog', async () => {
  const modelo = await iniciarGroqFalso({ resposta: 'SEM_RESPOSTA' });
  const amb = await criarAmbienteTeste({
    env: {
      MODEL_PROVIDER: 'openai',
      MODEL_NAME: 'modelo-teste',
      MODEL_API_KEY: 'segredo_teste',
      MODEL_BASE_URL: modelo.url,
      CHAT_LIMITE_POR_VISITANTE: '20',
    },
  });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const r = await c.postJson('/chat', { _csrf: token, mensagem: 'Qual o preço do bolo de morango?' });
    assert.equal(r.status, 200);
    assert.equal(r.json.sem_base, true);
    assert.equal(r.json.sem_resposta, true);
    assert.match(r.json.resposta, /^Desculpe, infelizmente ainda não tenho essa informação./);
    assert.match(r.json.resposta, /Posso ajudar com temas como:/);
    assert.match(r.json.resposta, /página de Contato/);
    assert.doesNotMatch(r.json.resposta, /\[:\]|\]\(|\/contato/);
    assert.ok(r.json.segmentos.some((s) => s.tipo === 'link' && s.texto === 'página de Contato' && s.url === '/contato'));
    const guardada = amb.db.prepare('SELECT pergunta, origem FROM chat_perguntas_sem_resposta').get();
    assert.equal(guardada.pergunta, 'Qual o preço do bolo de morango?');
    assert.equal(guardada.origem, 'blog');
  } finally {
    await amb.fechar();
    await modelo.fechar();
  }
});
