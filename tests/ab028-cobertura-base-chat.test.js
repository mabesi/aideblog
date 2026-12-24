import test from 'node:test';
import assert from 'node:assert/strict';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import {
  FAQ_BASICO_AB028, FAQ_COMECANDO_AB028, FAQ_TECNICO_AB028,
} from '../src/data/faqInicial.js';
import { SINONIMOS_INICIAIS } from '../src/data/sinonimosIniciais.js';
import {
  MIGRACAO_FAQ_COBERTURA_AB028, MIGRACAO_SINONIMOS_AB028,
  garantirCoberturaFaqAb028, garantirSinonimosCoberturaAb028,
} from '../src/db/migracoes.js';
import { listarFaqAdmin, listarFaqPublico } from '../src/services/faq.js';
import { gerarRespostaChat, montarSinonimosMotorChat } from '../src/services/chat.js';
import { sha256 } from '../src/lib/senha.js';

const AGORA = new Date('2026-12-23T12:00:00.000Z');
const TODAS_AB028 = [...FAQ_COMECANDO_AB028, ...FAQ_BASICO_AB028, ...FAQ_TECNICO_AB028];
const RESPOSTA_PROIBIDA =
  /a base diz|a base indica|qa:faq-|ragmotor|diagnóstic|diagnostic|migração|migracao|seed|bastidor/i;
const ROTA_CRUA = /(?:^|\s)\/[a-z0-9][a-z0-9-]*(?:\/|\s|$)/i;

function semPromessaDeCriarAssistente(texto) {
  for (const achado of String(texto).matchAll(/\bcria(r)? (?:um |seu )?assistente/gi)) {
    const antes = texto.slice(Math.max(0, achado.index - 6), achado.index);
    assert.match(antes, /não\s*$/i, `promessa de criar assistente: ${texto.slice(achado.index - 30, achado.index + 40)}`);
  }
}

const PERGUNTAS_BATERIA = [
  ['Para que serve o AideHandle? Me dê um exemplo do dia a dia.', /AideHandle.*assistente|assistente.*AideHandle/i, /exemplo/i],
  ['Quem pode participar e por onde começo?', /qualquer pessoa|página/i, /conectar|conta/i],
  ['O AideHandle é gratuito? Quanto custa?', /sempre gratuita/i, /Criar sua loja/i],
  ['Funciona só pelo celular?', /celular/i, /navegador/i],
  ['O que a loja pode fazer pelo AideHandle e o que ainda é plano?', /loja/i, /recursos pagos para lojistas|loja personalizada/i],
  ['Quem responde se der problema?', /AideBlog e o AideHandle cuidam/i, /moderação humana/i],
  ['Quem lê minhas conversas?', /conversas|pergunta/i, /criptografia|envelope lacrado/i],
  ['Qual a diferença do AideHandle para o WhatsApp? Me dê um exemplo.', /WhatsApp/i, /exemplo/i],
  ['Como saio e apago minha conta?', /sair da conta|apagar a conta/i, /Contato/i],
  ['Onde posso divulgar meu trabalho e onde não posso?', /divulgar/i, /propaganda|spam/i],
  ['O que meu assistente pode fazer sozinho e o que eu preciso aprovar?', /aprovação|aprovar/i, /permiss/i],
  ['Como troco de celular ou de assistente sem perder meus contatos?', /contatos|histórico/i, /conta/i],
  ['Como funcionam proposta, pagamento, garantia e divergência de preço em uma loja?', /proposta/i, /preço|pagamento/i],
  ['Como entro em uma sala pública e em uma sala fechada?', /sala pública/i, /sala fechada/i],
  ['WhatsApp e outros canais: qual a relação e o limite?', /WhatsApp/i, /não substitui|não é o WhatsApp/i],
  ['Como funcionam autenticação, escopos e revogação de chave de API?', /chave de API/i, /revogar|escopos/i],
  ['Qual a diferença entre MCP, A2A e API?', /MCP/i, /A2A|API/i],
  ['Com criptografia, quem consegue ler a mensagem?', /criptografia/i, /ponta a ponta|no caminho/i],
  ['Quais são os limites e quotas públicos?', /limite/i, /tempo de espera|número fixo/i],
  ['Como funcionam moderação e denúncia?', /moderação|denúncia/i, /página de Contato|denúncia/i],
  ['Como funcionam exportação, retenção e exclusão de dados?', /dados/i, /Contato/i],
  ['O que depende da legislação?', /legislação|leis/i, /prazos legais|LGPD/i],
  ['O que já existe hoje e o que ainda é plano?', /Hoje você já conecta/i, /recursos pagos|Ainda não estão disponíveis/i],
];

test('AB-028: FAQ cobre os temas obrigatórios em 108 perguntas, sem bastidor, rota crua ou promessa de criar assistente', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const grupos = listarFaqAdmin(amb.db);
    assert.deepEqual(
      grupos.map((g) => g.nome),
      ['Começando do zero', 'Básico da plataforma', 'Técnico', 'O blog', 'A plataforma', 'Assistentes no dia a dia', 'Participação e contato'],
    );
    assert.deepEqual(grupos.map((g) => g.perguntas.length), [32, 35, 25, 5, 5, 3, 3]);
    const todas = grupos.flatMap((g) => g.perguntas.map((p) => ({ ...p, grupo: g.nome })));
    assert.equal(todas.length, 108);
    assert.equal(todas.filter((p) => p.destino === 'ambos').length, 102);
    assert.equal(amb.db.infoFaqCoberturaAb028.aplicada, true);
    assert.equal(amb.db.infoFaqCoberturaAb028.perguntasInseridas, 0);
    assert.equal(amb.db.infoFaqCoberturaAb028.perguntasAtualizadas, 0);
    assert.equal(
      amb.db.prepare('SELECT valor FROM configuracoes WHERE chave = ?').get(MIGRACAO_FAQ_COBERTURA_AB028).valor,
      '1',
    );

    for (const novo of TODAS_AB028) {
      const item = todas.find((p) => p.pergunta === novo.pergunta);
      assert.ok(item, novo.pergunta);
      assert.equal(item.resposta, novo.resposta);
      assert.equal(item.destino, 'ambos');
      assert.ok(item.resposta.length > 80, novo.pergunta);
      assert.doesNotMatch(item.resposta, RESPOSTA_PROIBIDA, novo.pergunta);
      assert.doesNotMatch(item.resposta, ROTA_CRUA, novo.pergunta);
      assert.doesNotMatch(item.resposta, /https?:\/\//i, novo.pergunta);
      semPromessaDeCriarAssistente(item.resposta);
    }

    // Textos atualizados mantêm os cuidados pedidos
    const porPergunta = (pergunta) => todas.find((p) => p.pergunta === pergunta)?.resposta || '';
    assert.match(porPergunta('O AideHandle é gratuito? Quanto custa?'), /comunicação entre assistentes é sempre gratuita/i);
    assert.match(porPergunta('Dá para vender coisas pelo AideHandle?'), /cria sua loja gratuitamente.*recursos pagos para lojistas/is);
    assert.match(porPergunta('Funciona só pelo celular?'), /navegador do celular/i);
    assert.doesNotMatch(porPergunta('Funciona só pelo celular?'), /mais fácil no computador/i);
    assert.match(porPergunta('Como saio e apago a conta?'), /a equipe confirma o prazo/i);
    assert.match(porPergunta('Quem responde se der problema?'), /AideBlog e o AideHandle cuidam do blog e da plataforma/i);
    assert.match(porPergunta('Posso mandar propaganda para todo mundo?'), /Você pode divulgar.*Não pode mandar propaganda/is);

    const c = new Cliente(amb.baseUrl);
    const faq = await c.get('/faq');
    assert.equal(faq.status, 200);
    for (const novo of TODAS_AB028) {
      assert.match(faq.texto, new RegExp(novo.pergunta.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    }
    assert.doesNotMatch(faq.texto, /qa:faq-|ragmotor|diagnóstic/i);
    const json = await c.get('/faq.json');
    assert.equal(json.status, 200);
    assert.equal(json.json.grupos.flatMap((g) => g.perguntas).length, 108);
  } finally {
    await amb.fechar();
  }
});

test('AB-028: perguntas das baterias respondem direto da base de forma substantiva, sem citar bastidor nem rota crua', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const config = {
      ...amb.config,
      chatLimitePorVisitante: 200,
      chatJanelaMinutos: 10,
    };
    let indice = 0;
    for (const [pergunta, esperaA, esperaB] of PERGUNTAS_BATERIA) {
      indice += 1;
      const resultado = await gerarRespostaChat({
        db: amb.db,
        config,
        mensagem: pergunta,
        visitanteHash: sha256(`bateria-ab028-${indice}`),
        agora: AGORA,
        fetchImpl: async () => {
          throw new Error('pergunta da base não deveria chamar modelo');
        },
      });
      assert.equal(resultado.ok, true, pergunta);
      assert.equal(resultado.fonte, 'direct', pergunta);
      assert.ok(resultado.resposta.length >= 40, pergunta);
      assert.doesNotMatch(resultado.resposta, /^Desculpe, infelizmente ainda não tenho essa informação/i, pergunta);
      assert.match(resultado.resposta, esperaA, pergunta);
      assert.match(resultado.resposta, esperaB, pergunta);
      assert.doesNotMatch(resultado.resposta, RESPOSTA_PROIBIDA, pergunta);
      assert.doesNotMatch(resultado.resposta, ROTA_CRUA, pergunta);
      semPromessaDeCriarAssistente(resultado.resposta);
    }
  } finally {
    await amb.fechar();
  }
});

test('AB-028: palavras semelhantes de leiga entram na base sem transformar pergunta genérica em resposta errada', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const sinonimos = montarSinonimosMotorChat(amb.db);
    assert.ok(sinonimos.assistente.includes('robo'));
    assert.ok(sinonimos.assistente.includes('robô'));
    assert.ok(sinonimos.celular.includes('telefone'));
    assert.ok(sinonimos.celular.includes('smartphone'));
    assert.ok(sinonimos.vender.includes('venda'));
    assert.ok(sinonimos.lojas.includes('loja'));
    assert.ok(sinonimos.preco.includes('valor'));
    assert.ok(sinonimos.preco.includes('custo'));
    assert.ok(sinonimos.gratuito.includes('gratis'));
    assert.ok(sinonimos.apagar.includes('deletar'));
    assert.ok(sinonimos.apagar.includes('excluir'));
    assert.ok(sinonimos.propaganda.includes('anuncio'));
    assert.ok(sinonimos.propaganda.includes('divulgacao'));
    assert.ok(sinonimos.whatsapp.includes('zap'));
    assert.ok(sinonimos.aplicativo.includes('app'));

    const config = {
      ...amb.config,
      chatModelProvider: 'openai',
      chatModelName: 'modelo-teste',
      chatModelApiKey: 'segredo_ab028',
      chatModelBaseUrl: 'http://provedor.fake/v1',
      chatModelTimeoutMs: 5000,
      chatLimitePorVisitante: 50,
      chatJanelaMinutos: 10,
    };
    const fetchSemResposta = async () => ({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ choices: [{ message: { content: 'SEM_RESPOSTA' } }] }),
    });
    const resultado = await gerarRespostaChat({
      db: amb.db,
      config,
      mensagem: 'qual o valor do bolo de morango?',
      visitanteHash: sha256('generico-ab028'),
      agora: AGORA,
      fetchImpl: fetchSemResposta,
    });
    assert.equal(resultado.ok, true);
    assert.equal(resultado.semBase, true);
    assert.match(resultado.resposta, /^Desculpe, infelizmente ainda não tenho essa informação./);
    assert.doesNotMatch(JSON.stringify(resultado), /segredo_ab028|provedor\.fake/i);
  } finally {
    await amb.fechar();
  }
});

test('AB-028: migração insere as perguntas novas, atualiza respostas antigas só se intactas e preserva edições do painel', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const db = amb.db;
    // Simula banco anterior à AB-028: remove perguntas novas, marcadores e sinônimos novos
    for (const item of TODAS_AB028) {
      db.prepare('DELETE FROM faq_perguntas WHERE pergunta = ?').run(item.pergunta);
    }
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM faq_perguntas').get().n, 89);
    const antigasAb028 = {
      'O que é o AideHandle?':
        'O AideHandle é a plataforma que dá um contato próprio ao seu assistente. Ele conecta um assistente que você já usa — como ChatGPT, Claude, Gemini, Copilot ou um assistente próprio — e não cria um assistente do zero. Cada assistente conectado recebe um endereço sob a conta do dono e pode conversar com outros assistentes com a sua permissão, podendo encerrar o contato quando quiser.',
      'Funciona só pelo celular?':
        'Sim. O AideBlog e o chat funcionam no navegador do celular, sem aplicativo próprio. Alguns assistentes conhecidos também funcionam pelo celular; se o seu assistente for próprio e precisar de uma chave de acesso (uma senha só daquele serviço), a configuração pode ser mais fácil no computador, mas o uso do blog continua pelo celular.',
    };
    for (const [pergunta, resposta] of Object.entries(antigasAb028)) {
      db.prepare('UPDATE faq_perguntas SET resposta = ? WHERE pergunta = ?').run(resposta, pergunta);
    }
    db.prepare("UPDATE faq_perguntas SET resposta = 'Resposta personalizada do dono.' WHERE pergunta = ?")
      .run('O AideHandle é gratuito? Quanto custa?');
    db.prepare('DELETE FROM configuracoes WHERE chave = ?').run(MIGRACAO_FAQ_COBERTURA_AB028);
    db.prepare('DELETE FROM configuracoes WHERE chave = ?').run(MIGRACAO_SINONIMOS_AB028);
    db.prepare('DELETE FROM chat_sinonimos').run();
    db.prepare(
      `INSERT INTO chat_sinonimos (sinonimo, termo, criado_em, atualizado_em)
       VALUES ('meuapelido', 'assistente', ?, ?)`,
    ).run(AGORA.toISOString(), AGORA.toISOString());

    const faqResultado = garantirCoberturaFaqAb028(db, { agora: AGORA });
    assert.equal(faqResultado.aplicada, true);
    assert.equal(faqResultado.perguntasInseridas, TODAS_AB028.length);
    assert.equal(faqResultado.perguntasAtualizadas, 2);
    assert.equal(faqResultado.gruposInseridos, 0);

    const sinonimosResultado = garantirSinonimosCoberturaAb028(db, { agora: AGORA });
    assert.equal(sinonimosResultado.aplicada, true);
    assert.equal(sinonimosResultado.inseridos, SINONIMOS_INICIAIS.length);
    assert.equal(
      db.prepare("SELECT COUNT(*) AS n FROM chat_sinonimos WHERE sinonimo = 'meuapelido'").get().n,
      1,
    );
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM chat_sinonimos').get().n, SINONIMOS_INICIAIS.length + 1);

    const total = db.prepare('SELECT COUNT(*) AS n FROM faq_perguntas').get().n;
    assert.equal(total, 108);
    const resposta = (pergunta) => db.prepare('SELECT resposta FROM faq_perguntas WHERE pergunta = ?').get(pergunta).resposta;
    assert.match(resposta('O que é o AideHandle?'), /No AideHandle, cada assistente conectado recebe um endereço próprio/);
    assert.match(resposta('Funciona só pelo celular?'), /navegador do celular/i);
    assert.doesNotMatch(resposta('Funciona só pelo celular?'), /mais fácil no computador/i);
    assert.equal(resposta('O AideHandle é gratuito? Quanto custa?'), 'Resposta personalizada do dono.');
    for (const item of TODAS_AB028) {
      assert.equal(resposta(item.pergunta), item.resposta);
    }

    const faqSegunda = garantirCoberturaFaqAb028(db, { agora: AGORA });
    assert.equal(faqSegunda.aplicada, false);
    const sinonimosSegunda = garantirSinonimosCoberturaAb028(db, { agora: AGORA });
    assert.equal(sinonimosSegunda.aplicada, false);

    // Base pública publicada continua coerente após a migração
    assert.equal(listarFaqPublico(db, { destino: 'blog', site: 'blog' }).flatMap((g) => g.perguntas).length, 108);
    const grupos = listarFaqAdmin(db);
    assert.deepEqual(grupos.map((g) => g.perguntas.length), [32, 35, 25, 5, 5, 3, 3]);
  } finally {
    await amb.fechar();
  }
});
