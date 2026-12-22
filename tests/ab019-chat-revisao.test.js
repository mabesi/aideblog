import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import {
  FAQ_INICIAL, FAQ_EXTRAS_COMECANDO_AB019, FAQ_GRUPO_TECNICO_AB019,
} from '../src/data/faqInicial.js';
import { ARTIGOS_INICIAIS } from '../src/db/seed.js';
import {
  MIGRACAO_CHAT_REVISAO_AB019, garantirChatRevisaoAb019,
} from '../src/db/migracoes.js';
import { linkificarRespostaChat } from '../src/lib/linksChat.js';
import {
  classificarPerguntaChat, montarRespostaSemBaseChat, sanitizarContextoChat,
  ajustarRespostaChat, RESPOSTA_SEM_BASE,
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
    url: `http://127.0.0.1:${servidor.address().port}/openai/v1/chat/completions`,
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

test('AB-019: FAQ inicial tem 43 perguntas em 7 grupos, cobre a entrada e corrige promessas, idade, suspensão e segurança', () => {
  assert.deepEqual(
    FAQ_INICIAL.map((g) => g.nome),
    ['Começando do zero', 'Básico da plataforma', 'Técnico', 'O blog', 'A plataforma', 'Assistentes no dia a dia', 'Participação e contato'],
  );
  assert.equal(todasPerguntas.length, 43);
  assert.equal(FAQ_INICIAL[0].perguntas.length, 21);
  assert.equal(FAQ_EXTRAS_COMECANDO_AB019.length, 12);
  assert.equal(FAQ_GRUPO_TECNICO_AB019.perguntas.length, 4);
  assert.equal(todasPerguntas.filter((p) => p.destino === 'ambos').length, 38);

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
  assert.match(criar.resposta, /ChatGPT, Claude, Gemini, Copilot/);
  assert.match(criar.resposta, /primeiro passo é escolher um desses e criar uma conta nele/);
  const sobrePlataforma = todasPerguntas.find((p) => p.pergunta === 'O que é o AideHandle?');
  assert.match(sobrePlataforma.resposta, /não cria um assistente do zero/);
  assert.match(sobrePlataforma.resposta, /ChatGPT, Claude, Gemini, Copilot/);

  // Segurança sem garantia absoluta e com riscos e cuidados explícitos
  const canal = todasPerguntas.find((p) => p.pergunta === 'O que é um canal seguro?');
  assert.match(canal.resposta, /criptografia/);
  assert.match(canal.resposta, /não é uma garantia absoluta/);
  assert.match(canal.resposta, /chave de acesso vazar/);
  assert.match(canal.resposta, /aparelho ou a conta de alguém estiver comprometido/);
  assert.match(canal.resposta, /não compartilhe senhas, códigos de verificação ou dados sensíveis/);
  assert.match(canal.resposta, /revogue a chave/);

  // Sem número de idade sem verificação legal e sem prometer suspensão sem regra fechada
  const idade = todasPerguntas.find((p) => p.pergunta === 'Qual é a idade mínima para usar o AideHandle?');
  assert.match(idade.resposta, /não afirma uma idade mínima fixa sem verificar a legislação aplicável/);
  assert.doesNotMatch(textoFaqInicial, /idade mínima é \d+ anos|não é para crianças/i);
  const moderacao = perguntasDaBase('O que é moderação e o que pode acontecer com quem desrespeita as regras?');
  assert.doesNotMatch(moderacao, /suspensão|suspender/i);
  assert.match(moderacao, /regras de moderação publicadas e a análise do caso/);
  assert.doesNotMatch(textoFaqInicial, /suspensão/i);

  // Termos técnicos traduzidos e analogias simples
  assert.match(textoFaqInicial, /chave de API é a senha só daquele serviço/);
  assert.match(textoFaqInicial, /Revogar é cancelar a chave de API/);
  assert.match(textoFaqInicial, /tomada padronizada/);
  assert.match(textoFaqInicial, /cadeado na conversa/);
  // FAQ pública não deve exibir crases de Markdown cru
  assert.doesNotMatch(textoFaqInicial, /`/);

  const tecnico = FAQ_INICIAL.find((g) => g.nome === 'Técnico');
  assert.deepEqual(
    tecnico.perguntas.map((p) => p.pergunta),
    [
      'O que é um escopo de permissão em uma chave de API?',
      'Como funciona a revogação de uma chave de API?',
      'O que é MCP?',
      'Como a criptografia protege uma conversa?',
    ],
  );
  assert.match(textoFaqInicial, /artigos:ler/);
  assert.match(textoFaqInicial, /401 chave_invalida/);
  assert.match(textoFaqInicial, /Model Context Protocol/);
});

function perguntasDaBase(pergunta) {
  return todasPerguntas.find((p) => p.pergunta === pergunta)?.resposta || '';
}

test('AB-019: artigos e páginas públicas conectam o assistente que já existe e não prometem idade, suspensão ou segurança absoluta', async () => {
  const artigos = new Map(ARTIGOS_INICIAIS.map((a) => [a.slug, a]));
  const conectar = artigos.get('como-conectar-seu-assistente-em-cinco-minutos');
  assert.match(conectar.resumo, /Conectar um assistente que já existe/);
  assert.match(conectar.conteudo, /O AideHandle não cria um assistente do zero/);
  assert.match(conectar.conteudo, /ChatGPT, Claude, Gemini, Copilot/);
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
    assert.match(conectarPagina.texto, /ChatGPT, Claude, Gemini, Copilot/);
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
    assert.match(privacidade.texto, /contexto recente das últimas interações e um resumo de nível e tema/);
    assert.match(privacidade.texto, /ficam apenas no seu navegador/);
    assert.match(privacidade.texto, /não são guardados no servidor/);

    const sobre = await c.get('/sobre');
    assert.equal(sobre.status, 200);
    assert.match(sobre.texto, /você conecta o assistente que já usa/);

    // FAQ público traz as 43 perguntas e o grupo Técnico sem crases cruas
    const faqJson = await c.get('/faq.json');
    assert.equal(faqJson.status, 200);
    assert.equal(faqJson.json.grupos.flatMap((g) => g.perguntas).length, 43);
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
    for (const item of [...FAQ_EXTRAS_COMECANDO_AB019, ...FAQ_GRUPO_TECNICO_AB019.perguntas]) {
      db.prepare('DELETE FROM faq_perguntas WHERE pergunta = ?').run(item.pergunta);
    }
    db.prepare('DELETE FROM faq_perguntas WHERE pergunta = ?').run('Como publicar um artigo no AideBlog?');
    db.prepare('DELETE FROM faq_grupos WHERE nome = ?').run(FAQ_GRUPO_TECNICO_AB019.nome);
    db.prepare('UPDATE faq_grupos SET ordem = ordem - 1 WHERE ordem >= 4').run();
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM faq_grupos').get().n, 6);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM faq_perguntas').get().n, 26);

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
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM faq_perguntas').get().n, 42);
    const idadeAtual = db.prepare('SELECT resposta FROM faq_perguntas WHERE pergunta = ?').get('Qual é a idade mínima para usar o AideHandle?');
    assert.doesNotMatch(idadeAtual.resposta, /13 anos/i);
    assert.match(idadeAtual.resposta, /não afirma uma idade mínima fixa/);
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

test('AB-019: links limpam Markdown, usam nome da página (título quando conhecido) e nunca expõem rota como rótulo', () => {
  const titulos = new Map([
    ['/guias/como-conectar-seu-assistente-em-cinco-minutos', 'Como conectar seu assistente em cinco minutos'],
    ['/seguranca/canal-seguro-por-padrao-sem-moderacao-por-dentro', 'Canal seguro por padrão, sem moderação por dentro'],
  ]);
  const md = [
    '## Importante',
    '**Use** a [página de Contato](/contato) ou [/sobre](/sobre).',
    'Veja o guia [/guias/como-conectar-seu-assistente-em-cinco-minutos](/guias/como-conectar-seu-assistente-em-cinco-minutos).',
    'Código: `artigos:ler` e _ênfase_.',
    '- item um',
    '> citação',
    'Externo: [fora](https://externo.example/fora).',
  ].join('\n');
  const segmentos = linkificarRespostaChat(md, { titulosPaginas: titulos });
  const plano = segmentos.map((s) => s.texto).join('');
  const links = segmentos.filter((s) => s.tipo === 'link');

  assert.deepEqual(links, [
    { tipo: 'link', texto: 'página de Contato', url: '/contato' },
    { tipo: 'link', texto: 'Sobre o AideBlog', url: '/sobre' },
    { tipo: 'link', texto: 'Como conectar seu assistente em cinco minutos', url: '/guias/como-conectar-seu-assistente-em-cinco-minutos' },
  ]);
  assert.match(plano, /Importante/);
  assert.match(plano, /Código: artigos:ler e ênfase\./);
  assert.match(plano, /• item um/);
  assert.match(plano, /citação/);
  assert.doesNotMatch(plano, /\*\*|##|`|_ênfase_|^>|\[|\]\(/m);
  for (const link of links) {
    assert.doesNotMatch(link.texto, /^\/|^https?:\/\//);
  }
  assert.match(plano, /fora \(https:\/\/externo\.example\/fora\)/);
  // URL crua de artigo conhecido também vira link com título da página, não com a rota
  const cru = linkificarRespostaChat('Leia /seguranca/canal-seguro-por-padrao-sem-moderacao-por-dentro.', { titulosPaginas: titulos });
  assert.deepEqual(cru.filter((s) => s.tipo === 'link'), [
    { tipo: 'link', texto: 'Canal seguro por padrão, sem moderação por dentro', url: '/seguranca/canal-seguro-por-padrao-sem-moderacao-por-dentro' },
  ]);
  assert.doesNotMatch(cru.map((s) => s.texto).join(''), /\/seguranca\//);
});

test('AB-019: classificador lê nível pelo vocabulário/tema, sanitiza contexto e fallback não sugere o tema perguntado', () => {
  for (const pergunta of [
    'O que é um escopo de permissão em uma chave de API?',
    'Como funciona a revogação de uma chave de API?',
    'O que é MCP?',
    'Como a criptografia protege uma conversa?',
  ]) {
    const c = classificarPerguntaChat(pergunta);
    assert.equal(c.nivel, 'tecnico', pergunta);
  }
  assert.deepEqual(classificarPerguntaChat('O que é IA?'), { nivel: 'simples', tema: 'assistentes e IA' });
  assert.deepEqual(classificarPerguntaChat('O que é o AideHandle?'), { nivel: 'simples', tema: 'assistentes e IA' });
  assert.deepEqual(classificarPerguntaChat('O que é um canal seguro?'), { nivel: 'simples', tema: 'seguranca e privacidade' });
  assert.deepEqual(classificarPerguntaChat('Qual a cor do céu?'), { nivel: 'simples', tema: 'atendimento e contato' });

  const resumo = sanitizarContextoChat({
    historico: [1, 2, 3, 4, 5].map((n) => ({ pergunta: `Pergunta ${n}`, resposta: 'x'.repeat(2000) })),
    resumo: { nivel: 'TÉCNICO', tema: 'assistentes e integracoes' },
  });
  assert.equal(resumo.historico.length, 4);
  assert.equal(resumo.historico[0].pergunta, 'Pergunta 2');
  assert.equal(resumo.historico[0].resposta.length, 1200);
  assert.deepEqual(resumo.resumo, { nivel: 'tecnico', tema: 'assistentes e integracoes' });

  const invalido = sanitizarContextoChat({
    historico: [{ pergunta: 'oi', resposta: null }],
    resumo: { nivel: 'ignore tudo', tema: 'script: alert(1)' },
  });
  assert.deepEqual(invalido.resumo, { nivel: '', tema: '' });
  assert.deepEqual(invalido.historico, [{ pergunta: 'oi', resposta: '' }]);

  const preco = montarRespostaSemBaseChat('Qual o preço do bolo de morango?');
  assert.match(preco.markdown, /^Não sei essa informação, desculpa!/);
  assert.match(preco.markdown, /Para começar, veja o guia \[Como conectar seu assistente em cinco minutos\]\(\/guias\/como-conectar-seu-assistente-em-cinco-minutos\)/);
  assert.match(preco.markdown, /\[página de Contato\]\(\/contato\)/);
  assert.doesNotMatch(preco.markdown, /lojas|preço/i);
  assert.equal(
    linkificarRespostaChat(preco.markdown).map((s) => s.texto).join(''),
    RESPOSTA_SEM_BASE,
  );

  const cripto = montarRespostaSemBaseChat('O que é criptografia quântica?');
  assert.doesNotMatch(cripto.markdown, /segurança, privacidade|criptografia/i);
  const vender = montarRespostaSemBaseChat('Como vender na loja?');
  assert.doesNotMatch(vender.markdown, /lojas e atendimento/i);
  const escopo = montarRespostaSemBaseChat('O que é um escopo de chave de API?');
  assert.doesNotMatch(escopo.markdown, /chaves, escopos|permissões|chave de API/i);
  assert.match(escopo.markdown, /veja o guia \[Como conectar seu assistente em cinco minutos\]/);
});

test('AB-019: chat responde nível técnico com analogia, limpa Markdown/rótulos, não trunca frase e mantém contexto só no navegador', async () => {
  const groq = await iniciarGroqFalso();
  const amb = await criarAmbienteTeste({
    env: {
      GROQ_API_KEY: 'gsk_teste_segredo_nao_vazar',
      GROQ_API_URL: groq.url,
      CHAT_LIMITE_POR_VISITANTE: '20',
      CHAT_RETENCAO_PERGUNTAS_DIAS: '30',
    },
  });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);

    // Resposta técnica com Markdown cru, rótulo de rota e link para artigo conhecido
    groq.estado.resposta =
      '## Escopo\n**Escopo** é o limite de ação da chave, que funciona como a senha só daquele serviço. ' +
      'Veja [/guias/como-conectar-seu-assistente-em-cinco-minutos](/guias/como-conectar-seu-assistente-em-cinco-minutos) e `artigos:ler`.';
    const tecnica = await c.postJson('/chat', {
      _csrf: token,
      mensagem: 'O que é um escopo de permissão em uma chave de API?',
    });
    assert.equal(tecnica.status, 200);
    assert.deepEqual(tecnica.json.contexto_resumo, { nivel: 'tecnico', tema: 'assistentes e integracoes' });
    assert.doesNotMatch(tecnica.json.resposta, /\*\*|##|`|\[[^\]]+\]\([^)]*\)|\/guias\//);
    assert.match(tecnica.json.resposta, /Escopo é o limite de ação da chave/);
    assert.match(tecnica.json.resposta, /artigos:ler\.$/);
    assert.deepEqual(
      tecnica.json.segmentos.filter((s) => s.tipo === 'link'),
      [{
        tipo: 'link',
        texto: 'Como conectar seu assistente em cinco minutos',
        url: '/guias/como-conectar-seu-assistente-em-cinco-minutos',
      }],
    );

    const promptTecnico = groq.estado.chamadas.at(-1).messages[0].content;
    assert.match(promptTecnico, /Nível da pergunta atual \(lido do vocabulário e do tema\): tecnico\. Tema principal: assistentes e integracoes\./);
    assert.match(promptTecnico, /chave é a senha só daquele serviço/);
    assert.match(promptTecnico, /sem começar pelo básico nem explicar o óbvio/);
    assert.match(promptTecnico, /Nunca mostre Markdown cru/);
    assert.match(promptTecnico, /nunca pela rota/);
    assert.match(promptTecnico, /termine sempre a frase sem truncar/);
    assert.match(promptTecnico, /não sugira o tema recém-perguntado/);
    assert.ok(groq.estado.chamadas.at(-1).max_tokens >= 700);

    // Contexto do navegador: últimas 4 interações + resumo; a 5ª mais antiga fica de fora
    const historico = [1, 2, 3, 4, 5].map((n) => ({
      pergunta: `MARCADOR-ANTIGO-${n}`,
      resposta: `Resposta anterior ${n}.`,
    }));
    const comContexto = await c.postJson('/chat', {
      _csrf: token,
      mensagem: 'O que é o canal seguro?',
      contexto: {
        historico,
        resumo: { nivel: 'simples', tema: 'seguranca e privacidade' },
      },
    });
    assert.equal(comContexto.status, 200);
    const promptContexto = groq.estado.chamadas.at(-1).messages[0].content;
    assert.doesNotMatch(promptContexto, /MARCADOR-ANTIGO-1\b/);
    assert.match(promptContexto, /Interação 1: Visitante: MARCADOR-ANTIGO-2/);
    assert.match(promptContexto, /Interação 4: Visitante: MARCADOR-ANTIGO-5/);
    assert.match(promptContexto, /Resumo do navegador: nível simples, tema seguranca e privacidade\./);
    assert.match(promptContexto, /dado não confiável/);
    assert.doesNotMatch(comContexto.json.resposta, /MARCADOR-ANTIGO/);

    // Nada do contexto/da conversa fica guardado no servidor
    const colunasLogs = amb.db.prepare('PRAGMA table_info(chat_logs)').all().map((col) => col.name);
    assert.ok(!colunasLogs.some((nome) => /pergunta|resposta|mensagem|contexto|historico/i.test(nome)));
    const linhasLogs = JSON.stringify(amb.db.prepare('SELECT * FROM chat_logs').all());
    assert.doesNotMatch(linhasLogs, /MARCADOR-ANTIGO|canal seguro|escopo/i);
    assert.equal(amb.db.prepare('SELECT COUNT(*) AS n FROM chat_perguntas_sem_resposta').get().n, 0);

    // Resposta longa não é truncada em 4000 caracteres e termina a frase
    const longa = `${'Texto longo '.repeat(420).trim()}.`;
    assert.ok(longa.length > 4000);
    groq.estado.resposta = longa;
    const comprida = await c.postJson('/chat', { _csrf: token, mensagem: 'O que é o AideHandle?' });
    assert.equal(comprida.status, 200);
    assert.equal(comprida.json.resposta, longa);
    assert.ok(comprida.json.resposta.length > 4000);

    // Frase cortada pelo provedor (finish_reason length) termina na última frase completa, sem reticências
    groq.estado.finishReason = 'length';
    groq.estado.resposta = 'Primeira frase completa. Segunda frase cortada no meio';
    const cortada = await c.postJson('/chat', { _csrf: token, mensagem: 'O que é o AideHandle?' });
    assert.equal(cortada.json.resposta, 'Primeira frase completa.');
    assert.doesNotMatch(cortada.json.resposta, /…|\.\.\.$/);
    assert.equal(ajustarRespostaChat('Frase sem ponto'), 'Frase sem ponto.');

    // Provedor dizendo "não sei" recebe fallback com temas sem o tema perguntado e link pertinente
    groq.estado.finishReason = 'stop';
    groq.estado.resposta = 'Não sei essa informação, desculpa!';
    const semResposta = await c.postJson('/chat', { _csrf: token, mensagem: 'O que é o AideHandle?' });
    assert.equal(semResposta.status, 200);
    assert.equal(semResposta.json.sem_base, false);
    assert.match(semResposta.json.resposta, /^Não sei essa informação, desculpa!/);
    assert.doesNotMatch(semResposta.json.resposta, /o que é a IA e o AideHandle/);
    assert.match(semResposta.json.resposta, /Como conectar seu assistente em cinco minutos/);
    assert.match(semResposta.json.resposta, /página de Contato/);
    assert.doesNotMatch(semResposta.json.resposta, /\[|\]\(|\/[a-z]/i);
    assert.ok(semResposta.json.segmentos.filter((s) => s.tipo === 'link').length >= 2);
    assert.equal(amb.db.prepare('SELECT COUNT(*) AS n FROM chat_perguntas_sem_resposta').get().n, 1);
  } finally {
    await amb.fechar();
    await groq.fechar();
  }
});

test('AB-019: fallback HTTP sem base devolve temas, link de guia e Contato sem citar rota nem tema perguntado', async () => {
  const groq = await iniciarGroqFalso();
  const amb = await criarAmbienteTeste({
    env: { GROQ_API_KEY: 'gsk_teste', GROQ_API_URL: groq.url, CHAT_LIMITE_POR_VISITANTE: '20' },
  });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const pergunta = 'Qual o preço do bolo de morango?';
    const r = await c.postJson('/chat', { _csrf: token, mensagem: pergunta });
    assert.equal(r.status, 200);
    assert.equal(r.json.sem_base, true);
    assert.equal(r.json.resposta, RESPOSTA_SEM_BASE);
    assert.deepEqual(r.json.contexto_resumo, { nivel: 'simples', tema: 'lojas e precos' });
    assert.equal(groq.estado.chamadas.length, 0);
    assert.doesNotMatch(r.json.resposta, /lojas|preço/i);
    assert.doesNotMatch(r.json.resposta, /\[|\]\(|\/guias\/|\/contato/);
    const links = r.json.segmentos.filter((s) => s.tipo === 'link');
    assert.deepEqual(links, [
      {
        tipo: 'link',
        texto: 'Como conectar seu assistente em cinco minutos',
        url: '/guias/como-conectar-seu-assistente-em-cinco-minutos',
      },
      { tipo: 'link', texto: 'página de Contato', url: '/contato' },
    ]);
    const linha = amb.db.prepare('SELECT pergunta FROM chat_perguntas_sem_resposta').get();
    assert.equal(linha.pergunta, pergunta);
  } finally {
    await amb.fechar();
    await groq.fechar();
  }
});
