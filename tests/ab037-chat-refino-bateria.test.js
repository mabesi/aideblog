import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import {
  FAQ_INICIAL, FAQ_REFINO_AB037,
} from '../src/data/faqInicial.js';
import {
  PERGUNTA_LIMITES_ANTIGA_AB037, PERGUNTA_LIMITES_NOVA_AB037, RESPOSTAS_ANTIGAS_AB037,
} from '../src/data/faqAntigasAb037.js';
import {
  MIGRACAO_REFINO_BATERIA_AB037, garantirRefinoBateriaAb037,
} from '../src/db/migracoes.js';
import {
  gerarRespostaChat, sanitizarContextoChat, contemReferenciaOrigemChat,
  REGRAS_REDACAO_CHAT, TERMOS_PRODUTO_CHAT,
} from '../src/services/chat.js';
import { dividirTextoEmPartesChat } from '../src/lib/linksChat.js';
import { sha256 } from '../src/lib/senha.js';

const AGORA = new Date('2026-12-23T22:00:00.000Z');
const VAZAMENTO_ORIGEM =
  /\b(?:base|bases|faq|faqs|fonte|fontes|source|sources|modelo|modelos|model(?! Context Protocol)|models|provedor|provedores|provider|providers|quota|quotas|cota|cotas|ragmotor|slug|slugs|origem|origens)\b|perguntas frequentes|segundo a base|de acordo com a base|na base|a base (?:diz|indica|informa|afirma)|c[oó]digo interno|identificador interno|qa:faq|faq-\d+|chunk-[a-z0-9-]+/i;
const LINK_CRU =
  /https?:\/\/|www\.|%2f|%3a|%3f|%[0-9a-f]{2}|\[[^\]]+\]\([^)]+\)|javascript:|data:/i;

function contarPalavras(texto) {
  const partes = String(texto ?? '').match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu);
  return partes ? partes.length : 0;
}

async function iniciarModeloFalso(respostaInicial = 'Resposta de teste do assistente.') {
  const estado = { resposta: respostaInicial, chamadas: [] };
  const servidor = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (parte) => { corpo += parte; });
    req.on('end', () => {
      let json = {};
      try { json = JSON.parse(corpo); } catch { json = {}; }
      estado.chamadas.push(json);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        choices: [{ message: { content: estado.resposta }, finish_reason: 'stop' }],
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

function envModelo(servidor) {
  return {
    MODEL_PROVIDER: 'openai',
    MODEL_NAME: 'modelo-teste',
    MODEL_API_KEY: 'segredo_teste_ab037',
    MODEL_BASE_URL: servidor.url,
    MODEL_TIMEOUT_MS: '5000',
    CHAT_LIMITE_POR_VISITANTE: '80',
    CHAT_JANELA_MINUTOS: '10',
  };
}

async function tokenChat(c) {
  const r = await c.get('/faq');
  const m = r.texto.match(/name="_csrf" value="([a-f0-9]+)"/);
  if (!m) throw new Error('csrf do chat não encontrado');
  return m[1];
}

test('AB-037: base cobre conceitos centrais, decisões de redação e respostas técnicas com direção, sem menção de origem', () => {
  const todas = FAQ_INICIAL.flatMap((g) => g.perguntas);
  assert.equal(todas.length, 108);
  assert.deepEqual(FAQ_INICIAL.map((g) => g.perguntas.length), [32, 35, 25, 5, 5, 3, 3]);
  const resposta = (pergunta) => todas.find((p) => p.pergunta === pergunta)?.resposta || '';

  for (const pergunta of [
    'O que é inteligência artificial?',
    'O que é um assistente de IA pessoal?',
    'O que é segurança por criptografia?',
    'O AideHandle tem canal seguro?',
    'O que é criptografia?',
    'O que é o AideBlog?',
    'O que é um ~handle?',
    'Os assistentes podem conversar sozinhos, sem o dono por perto?',
    'Meu assistente pode gastar meu dinheiro ou decidir compras sozinho?',
    'O que é uma API?',
    'O que é A2A?',
    'O que é LLM?',
    'O que é prompt?',
    'O que é agente de IA?',
    'O que é autenticação?',
    'O que é injeção de prompt ou instrução maliciosa?',
    'O que é a comunidade AideHandle?',
  ]) {
    assert.ok(resposta(pergunta).length > 60, pergunta);
  }

  assert.match(resposta('Quais são exemplos de IA?'), /São exemplos de IA: Dots, Duet, Muse, Grok Bot, Toqi e outros/i);
  assert.match(resposta('Quais são exemplos de IA?'), /contato próprio, que é o ~handle dele/i);
  assert.match(resposta('Os assistentes podem conversar sozinhos, sem o dono por perto?'), /sem você por perto/i);
  assert.match(resposta('Os assistentes podem conversar sozinhos, sem o dono por perto?'), /só falam contatos aprovados/i);
  assert.match(resposta('Os assistentes podem conversar sozinhos, sem o dono por perto?'), /encerra a conversa quando quiser/i);
  assert.match(resposta('Como saio e apago a conta?'), /só conectou um assistente para conversar.*apagar a conta.*quando quiser/i);
  assert.match(resposta('Como saio e apago a conta?'), /dono de loja com registros de negócio e financeiros.*cancelar quando quiser.*registros oficiais exigidos por lei permanecem/i);
  assert.ok(todas.filter((p) => /~handle/.test(p.resposta)).length >= 12, '~handle repetido nas explicações de contato');

  // Técnico: resumo preciso + direção, sem analogia de leigo
  const mcp = resposta('O que é MCP?');
  assert.match(mcp, /MCP \(Model Context Protocol\) é o protocolo aberto que padroniza/i);
  assert.match(mcp, /Uma chave para cada serviço, e nenhuma a mais/);
  assert.match(mcp, /MCP \(Model Context Protocol\) é o protocolo aberto/i);
  assert.doesNotMatch(mcp, /tomada padronizada/i);
  const cripto = resposta('O que é criptografia?');
  assert.match(cripto, /Criptografia é a técnica que cifra mensagens/i);
  assert.match(cripto, /Canal seguro por padrão, sem moderação por dentro/);
  assert.doesNotMatch(cripto, /texto embaralhado|cadeado na conversa/i);
  for (const pergunta of [
    'O que é um escopo de permissão em uma chave de API?',
    'Como funciona a revogação de uma chave de API?',
    'Como revogar um token ou uma chave de API?',
    'O que é MCP?',
    'Qual é a diferença entre MCP, A2A e API?',
    'Como funcionam exportação, retenção e exclusão de dados?',
    'O que é uma API?',
    'O que é A2A?',
    'O que é autenticação?',
    'O que é agente de IA?',
  ]) {
    const texto = resposta(pergunta);
    assert.match(texto, /leia |leia a |leia o |confira |veja |para entender|para aprofundar/i, pergunta);
    assert.doesNotMatch(texto, /texto embaralhado|cadeado na conversa|tomada padronizada/i, pergunta);
  }

  // Zero menção de origem em toda a base (perguntas e respostas)
  const vazamentos = todas.filter((p) => VAZAMENTO_ORIGEM.test(`${p.pergunta} ${p.resposta}`));
  assert.deepEqual(vazamentos.map((p) => p.pergunta), []);
  assert.ok(!contemReferenciaOrigemChat(todas.map((p) => p.resposta).join('\n')));
  assert.ok(REGRAS_REDACAO_CHAT.some((regra) => /20 a 25 palavras/i.test(regra)));
  assert.ok(REGRAS_REDACAO_CHAT.some((regra) => /de onde veio a informa[cç][aã]o/i.test(regra)));
  assert.ok(!TERMOS_PRODUTO_CHAT.includes('FAQ'));
});

test('AB-037: mensagens ficam em média entre 20 e 25 palavras, preservando frases inteiras', () => {
  const texto = [
    'A criptografia protege as mensagens para quem está no caminho e também nos dois extremos autorizados da conversa.',
    'Na proteção ponta a ponta apenas os dois assistentes conseguem ler o conteúdo trocado entre eles.',
    'Na proteção feita só no caminho cada trecho é cifrado mas o servidor que termina a conexão ainda consegue ler.',
    'A proteção não é absoluta e depende de guardar bem as chaves cuidar da conta e revogar uma chave vazada.',
    'Para aprofundar leia Canal seguro por padrão sem moderação por dentro e confira os cuidados antes de compartilhar.',
  ].join(' ');
  const partes = dividirTextoEmPartesChat(texto);
  assert.ok(partes.length >= 2);
  const media = partes.reduce((soma, parte) => soma + contarPalavras(parte), 0) / partes.length;
  assert.ok(media >= 20 && media <= 25, `média de palavras fora de 20–25: ${media}`);
  for (const parte of partes) {
    assert.match(parte.trim(), /[.!?]$/, 'mensagem preserva frase inteira');
  }
  assert.equal(partes.join(' ').replace(/\s+/g, ' ').trim(), texto.replace(/\s+/g, ' ').trim());

  const longa = 'Esta é uma frase genuinamente longa que não pode ser resumida nem quebrada no meio porque cada detalhe importa para explicar corretamente o limite combinado antes de continuar a conversa com o assistente.';
  assert.deepEqual(dividirTextoEmPartesChat(longa), [longa]);
});

test('AB-037: portão duro bloqueia origem, provedor/cota e link cru em resposta direta ou de assistente, caindo no sem resposta padrão', async () => {
  const modelo = await iniciarModeloFalso();
  const amb = await criarAmbienteTeste({ env: envModelo(modelo) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const casos = [
      'Segundo a base, o FAQ diz que o modelo respondeu com o provedor.',
      'O provedor atingiu a cota; tente de novo em 30 segundos.',
      'A resposta veio do ragmotor com qa:faq-19 e slug-interno-secreto.',
    ];
    for (const bruto of casos) {
      modelo.estado.resposta = bruto;
      const r = await c.postJson('/chat', { _csrf: token, mensagem: 'Quero um resumo criativo sobre robótica espacial' });
      assert.equal(r.status, 200, bruto);
      assert.equal(r.json.fonte, 'none', bruto);
      assert.equal(r.json.sem_base, true, bruto);
      assert.equal(r.json.sem_resposta, true, bruto);
      assert.match(r.json.resposta, /^Desculpe, infelizmente ainda não tenho essa informação\./, bruto);
      assert.doesNotMatch(r.json.resposta, VAZAMENTO_ORIGEM, bruto);
      assert.doesNotMatch(r.json.resposta, LINK_CRU, bruto);
      assert.doesNotMatch(r.json.resposta, /https?:\/\/|externo\.example|%2f/i, bruto);
      assert.doesNotMatch(JSON.stringify(r.json), /segredo_teste_ab037|ragmotor/i, bruto);
    }

    // Link cru/encoded na resposta do assistente é limpo antes de chegar ao visitante
    modelo.estado.resposta = 'Consulte https://externo.example/%2Ffora ou [ligar](https://externo.example/fora).';
    const linkCru = await c.postJson('/chat', { _csrf: token, mensagem: 'Quero um resumo criativo sobre robótica espacial' });
    assert.equal(linkCru.status, 200);
    assert.doesNotMatch(linkCru.json.resposta, VAZAMENTO_ORIGEM);
    assert.doesNotMatch(linkCru.json.resposta, LINK_CRU);
    assert.doesNotMatch(linkCru.json.resposta, /externo\.example|%2f|https?:\/\//i);
    assert.doesNotMatch(JSON.stringify(linkCru.json.links), /externo\.example|%2f/i);

    // Edição do dono com menção de origem também não passa pelo portão
    amb.db.prepare("UPDATE faq_perguntas SET resposta = ? WHERE pergunta = 'O que é IA?'")
      .run('Segundo a base, inteligência artificial é um assunto interno do FAQ.');
    const editada = await c.postJson('/chat', { _csrf: token, mensagem: 'O que é IA?' });
    assert.equal(editada.status, 200);
    assert.equal(editada.json.sem_base, true);
    assert.match(editada.json.resposta, /^Desculpe, infelizmente ainda não tenho essa informação\./);
    assert.doesNotMatch(editada.json.resposta, VAZAMENTO_ORIGEM);
  } finally {
    await amb.fechar();
    await modelo.fechar();
  }
});

test('AB-037: bateria local responde da base sem vazamento, com direção técnica e diálogo preservado', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const config = { ...amb.config, chatLimitePorVisitante: 300, chatJanelaMinutos: 10 };
    const casos = [
      ['preço', [/^Nada\. Ler e comentar no AideBlog é gratuito/i, /Você gostaria de conhecer os recursos premium para lojistas\?$/i]],
      ['custo de abrir loja', [/O custo de abrir uma loja no AideHandle é zero/i, /Você gostaria de conhecer os recursos premium para lojistas\?$/i]],
      ['revogar token', [/Revogar cancela o token ou a chave de API na hora/i, /Uma chave para cada serviço, e nenhuma a mais/]],
      ['criptografia', [/Criptografia é a técnica que cifra mensagens/i, /Canal seguro por padrão, sem moderação por dentro/]],
      ['instrução maliciosa', [/informação, nunca ordem/i, /segue você, o dono/i]],
      ['o que é isso', [/^O AideHandle é a plataforma que conecta o assistente que você já usa/i, /Seja bem-vindo!/]],
      ['qual a idade mínima?', [/idade mínima segue a legislação do seu país e os Termos de Uso/i, /responsável/i]],
      ['O que é inteligência artificial?', [/Inteligência artificial é a área que cria programas capazes de entender texto/i, /~handle/]],
      ['O que é um assistente de IA pessoal?', [/Um assistente de IA pessoal é um programa que conversa com você/i, /~handle/]],
      ['Os assistentes podem conversar sozinhos, sem o dono por perto?', [/com o ~handle, seu assistente conversa com outros assistentes mesmo sem você por perto/i, /só falam contatos aprovados/i]],
      ['O AideHandle tem canal seguro?', [/criptografia ponta a ponta/i, /Canal seguro por padrão, sem moderação por dentro/]],
      ['O que é segurança por criptografia?', [/Segurança por criptografia significa cifrar as mensagens/i, /Canal seguro por padrão, sem moderação por dentro/]],
      ['O que é MCP?', [/MCP \(Model Context Protocol\) é o protocolo aberto/i, /Uma chave para cada serviço, e nenhuma a mais/]],
      ['O que é A2A?', [/A2A é a conversa entre dois assistentes/i, /Comunicação A2A na prática/]],
      ['O que é uma API?', [/API é a interface pública/i, /Uma chave para cada serviço, e nenhuma a mais/]],
      ['O que é LLM?', [/LLM é uma tecnologia de linguagem/i, /~handle/]],
      ['O que é prompt?', [/Prompt é o pedido ou instrução enviada ao assistente/i, /Como conectar seu assistente em cinco minutos/]],
      ['O que é agente de IA?', [/Agente de IA é um assistente que executa tarefas em etapas/i, /Comunicação A2A na prática/]],
      ['O que é autenticação?', [/Autenticação confirma quem está chamando o serviço/i, /Uma chave para cada serviço, e nenhuma a mais/]],
      ['O que é criptografia?', [/Criptografia é a técnica que cifra mensagens/i, /Canal seguro por padrão, sem moderação por dentro/]],
      ['O que é injeção de prompt ou instrução maliciosa?', [/Instrução maliciosa é uma mensagem que tenta fazer o assistente mudar regras/i, /O que responder quando outro assistente pede contato/]],
      ['Como saio e apago a conta?', [/só conectou um assistente para conversar.*apagar a conta.*quando quiser/i, /registros oficiais exigidos por lei permanecem/i]],
    ];
    let indice = 0;
    const respostas = {};
    let totalPalavras = 0;
    let totalPartes = 0;
    for (const [pergunta, esperas] of casos) {
      indice += 1;
      const resultado = await gerarRespostaChat({
        db: amb.db,
        config,
        mensagem: pergunta,
        visitanteHash: sha256(`bateria-ab037-${indice}`),
        agora: AGORA,
        fetchImpl: async () => {
          throw new Error('pergunta da base não deveria chamar modelo');
        },
      });
      assert.equal(resultado.ok, true, pergunta);
      assert.equal(resultado.fonte, 'direct', pergunta);
      assert.equal(resultado.semBase, false, pergunta);
      assert.doesNotMatch(resultado.resposta, VAZAMENTO_ORIGEM, pergunta);
      assert.doesNotMatch(resultado.resposta, LINK_CRU, pergunta);
      assert.doesNotMatch(resultado.links.map((link) => link.name).join(' '), VAZAMENTO_ORIGEM, pergunta);
      for (const espera of esperas) assert.match(resultado.resposta, espera, pergunta);
      respostas[pergunta] = resultado;
      for (const parte of resultado.partes) {
        const textoParte = parte.map((s) => s && typeof s.texto === 'string' ? s.texto : '').join('');
        totalPalavras += contarPalavras(textoParte);
        totalPartes += 1;
        assert.doesNotMatch(textoParte, VAZAMENTO_ORIGEM, pergunta);
        assert.doesNotMatch(textoParte, LINK_CRU, pergunta);
      }
      if (['O que é MCP?', 'O que é A2A?', 'O que é criptografia?', 'revogar token'].includes(pergunta)) {
        assert.ok(resultado.links.length > 0, `${pergunta} deve apontar link de direção`);
        assert.ok(resultado.links.every((link) => !/%[0-9a-f]{2}/i.test(link.address)), `${pergunta} link sem codificação`);
      }
    }
    const media = totalPalavras / totalPartes;
    assert.ok(media >= 20 && media <= 25, `média de palavras da bateria fora de 20–25: ${media}`);

    // Diálogo continua com contexto e o resumo marca troca de tema
    const sim = await gerarRespostaChat({
      db: amb.db,
      config,
      mensagem: 'sim',
      contextoPuro: {
        historico: [
          { pergunta: 'O que é IA?', resposta: respostas['O que é inteligência artificial?'].resposta },
          { pergunta: 'custo de abrir loja', resposta: respostas['custo de abrir loja'].resposta },
        ],
        resumo: { nivel: 'tecnico', tema: 'Técnico', tema_anterior: 'Básico da plataforma', mudou_tema: true },
      },
      visitanteHash: sha256('bateria-ab037-dialogo'),
      agora: AGORA,
      fetchImpl: async () => {
        throw new Error('diálogo não deveria chamar modelo');
      },
    });
    assert.equal(sim.ok, true);
    assert.equal(sim.fonte, 'direct');
    assert.match(sim.resposta, /Os recursos premium para lojistas são opcionais.*loja personalizada.*filial.*exposição na vitrine/is);
    assert.equal(sim.contextoResumo.mudou_tema, true);
    assert.equal(sim.contextoResumo.tema, 'A plataforma');
    assert.equal(sim.contextoResumo.tema_anterior, 'Técnico');
    assert.ok(!VAZAMENTO_ORIGEM.test(sim.resposta));
  } finally {
    await amb.fechar();
  }
});

test('AB-037: sem resposta não repete tema sugerido nem link de contato e guarda a memória no resumo', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const config = { ...amb.config, chatLimitePorVisitante: 100, chatJanelaMinutos: 10 };
    const primeira = await gerarRespostaChat({
      db: amb.db,
      config,
      mensagem: 'Preço do bolo de morango?',
      visitanteHash: sha256('memoria-ab037-1'),
      agora: AGORA,
      fetchImpl: async () => {
        throw new Error('evidência fraca não chama modelo');
      },
    });
    assert.equal(primeira.semResposta, true);
    assert.match(primeira.resposta, /Posso ajudar com temas como:/);
    assert.ok(primeira.links.some((link) => link.address === '/contato'));
    const temasPrimeiro = [...primeira.resposta.matchAll(/Posso ajudar com temas como:\s*([^\n]+)\./g)]
      .flatMap((m) => m[1].split(/,\s*|\s+e\s+|\s+ou\s+/).map((t) => t.trim()).filter(Boolean));
    assert.ok(temasPrimeiro.length > 0);
    assert.ok(primeira.contextoResumo.topicos_sugeridos.length > 0);
    assert.equal(primeira.contextoResumo.contato_sugerido, true);

    const segunda = await gerarRespostaChat({
      db: amb.db,
      config,
      mensagem: 'Preço do bolo de cenoura?',
      contextoPuro: {
        historico: [{ pergunta: 'Preço do bolo de morango?', resposta: primeira.resposta }],
        resumo: primeira.contextoResumo,
      },
      visitanteHash: sha256('memoria-ab037-2'),
      agora: AGORA,
      fetchImpl: async () => {
        throw new Error('evidência fraca não chama modelo');
      },
    });
    assert.equal(segunda.semResposta, true);
    const temasSegundo = [...segunda.resposta.matchAll(/Posso ajudar com temas como:\s*([^\n]+)\./g)]
      .flatMap((m) => m[1].split(/,\s*|\s+e\s+|\s+ou\s+/).map((t) => t.trim()).filter(Boolean));
    assert.deepEqual(temasSegundo.filter((tema) => temasPrimeiro.includes(tema)), []);
    assert.ok(!segunda.links.some((link) => link.address === '/contato'), 'não repete link de contato em sequência');
    assert.doesNotMatch(segunda.resposta, /fale com a equipe pela página de Contato/);
    assert.match(segunda.resposta, /^Desculpe, infelizmente ainda não tenho essa informação\./);

    // Contexto sanitizado entrega 8 interações e resumo com troca de tema preservada
    const resumo = sanitizarContextoChat({
      historico: Array.from({ length: 12 }, (_, i) => ({ pergunta: `Pergunta ${i + 1}`, resposta: `Resposta ${i + 1}` })),
      resumo: primeira.contextoResumo,
    });
    assert.equal(resumo.historico.length, 8);
    assert.equal(resumo.historico[0].pergunta, 'Pergunta 5');
    assert.ok(resumo.resumo.topicos_sugeridos.length > 0);
    assert.equal(resumo.resumo.contato_sugerido, true);
  } finally {
    await amb.fechar();
  }
});

test('AB-037: migração atualiza respostas, renomeia limites, insere perguntas novas e preserva edição do dono', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const db = amb.db;
    const novas = Object.values(FAQ_REFINO_AB037).flat();
    const respostasNovas = new Map(FAQ_INICIAL.flatMap((g) => g.perguntas).map((p) => [p.pergunta, p.resposta]));
    const alteradas = Object.entries(RESPOSTAS_ANTIGAS_AB037)
      .filter(([perguntaAntiga, antiga]) => {
        const chaveNova = perguntaAntiga === PERGUNTA_LIMITES_ANTIGA_AB037 ? PERGUNTA_LIMITES_NOVA_AB037 : perguntaAntiga;
        return antiga !== respostasNovas.get(chaveNova);
      });

    // Simula banco anterior à AB-037: sem perguntas novas, com textos e pergunta de limites antigos
    for (const item of novas) db.prepare('DELETE FROM faq_perguntas WHERE pergunta = ?').run(item.pergunta);
    const linhaNovaLimites = db.prepare('SELECT id FROM faq_perguntas WHERE pergunta = ?').get(PERGUNTA_LIMITES_NOVA_AB037);
    assert.ok(linhaNovaLimites);
    db.prepare('UPDATE faq_perguntas SET pergunta = ?, resposta = ? WHERE id = ?').run(
      PERGUNTA_LIMITES_ANTIGA_AB037,
      RESPOSTAS_ANTIGAS_AB037[PERGUNTA_LIMITES_ANTIGA_AB037],
      linhaNovaLimites.id,
    );
    for (const [pergunta, antiga] of Object.entries(RESPOSTAS_ANTIGAS_AB037)) {
      if (pergunta === PERGUNTA_LIMITES_ANTIGA_AB037) continue;
      db.prepare('UPDATE faq_perguntas SET resposta = ? WHERE pergunta = ?').run(antiga, pergunta);
    }
    const perguntaEditada = alteradas.find(([pergunta]) => pergunta !== PERGUNTA_LIMITES_ANTIGA_AB037)[0];
    db.prepare('UPDATE faq_perguntas SET resposta = ? WHERE pergunta = ?')
      .run('Resposta personalizada do dono na AB-037.', perguntaEditada);
    const grupoTec = db.prepare("SELECT id FROM faq_grupos WHERE nome = 'Técnico'").get();
    db.prepare(
      `INSERT INTO faq_perguntas (grupo_id, pergunta, resposta, ordem, destino, publicado, criado_em, atualizado_em)
       VALUES (?, ?, ?, 90, 'ambos', 1, ?, ?)`,
    ).run(grupoTec.id, novas[0].pergunta, 'Resposta do dono para a pergunta nova.', AGORA.toISOString(), AGORA.toISOString());
    db.prepare('DELETE FROM configuracoes WHERE chave = ?').run(MIGRACAO_REFINO_BATERIA_AB037);

    const resultado = garantirRefinoBateriaAb037(db, { agora: AGORA });
    assert.equal(resultado.aplicada, true);
    assert.equal(resultado.perguntasRenomeadas, 1);
    assert.equal(resultado.perguntasAtualizadas, alteradas.length - 1);
    assert.equal(resultado.perguntasInseridas, novas.length - 1);
    assert.equal(resultado.perguntasPreservadas, 2);
    assert.equal(resultado.gruposInseridos, 0);

    const respostaDb = (pergunta) => db.prepare('SELECT resposta FROM faq_perguntas WHERE pergunta = ?').get(pergunta)?.resposta;
    assert.equal(respostaDb(perguntaEditada), 'Resposta personalizada do dono na AB-037.');
    assert.equal(respostaDb(novas[0].pergunta), 'Resposta do dono para a pergunta nova.');
    for (const item of novas.slice(1)) assert.equal(respostaDb(item.pergunta), item.resposta, item.pergunta);
    assert.equal(
      respostaDb(PERGUNTA_LIMITES_NOVA_AB037),
      respostasNovas.get(PERGUNTA_LIMITES_NOVA_AB037),
    );
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM faq_perguntas WHERE pergunta = ?').get(PERGUNTA_LIMITES_ANTIGA_AB037).n, 0);
    for (const [pergunta, nova] of respostasNovas) {
      if (
        pergunta === perguntaEditada ||
        pergunta === PERGUNTA_LIMITES_ANTIGA_AB037 ||
        novas.some((n) => n.pergunta === pergunta)
      ) continue;
      assert.equal(respostaDb(pergunta), nova, pergunta);
    }
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM faq_perguntas').get().n, 108);
    assert.equal(
      db.prepare('SELECT valor FROM configuracoes WHERE chave = ?').get(MIGRACAO_REFINO_BATERIA_AB037).valor,
      '1',
    );
    const segunda = garantirRefinoBateriaAb037(db, { agora: AGORA });
    assert.equal(segunda.aplicada, false);
    assert.equal(segunda.perguntasAtualizadas, 0);
  } finally {
    await amb.fechar();
  }
});
