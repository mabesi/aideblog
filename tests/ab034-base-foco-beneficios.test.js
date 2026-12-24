import test from 'node:test';
import assert from 'node:assert/strict';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { FAQ_INICIAL, FAQ_COMPLEMENTO_AB035, FAQ_REFINO_AB037 } from '../src/data/faqInicial.js';
import {
  PERGUNTA_PRECO_DUPLICADA_AB034, RESPOSTAS_ANTIGAS_AB034,
} from '../src/data/faqAntigasAb034.js';
import {
  MIGRACAO_FAQ_FOCO_BENEFICIOS_AB034, garantirFaqFocoBeneficiosAb034,
} from '../src/db/migracoes.js';
import { gerarRespostaChat } from '../src/services/chat.js';
import { sha256 } from '../src/lib/senha.js';

const AGORA = new Date('2026-12-23T15:00:00.000Z');

const RESPOSTA_BASTIDOR =
  /nesta base|base p[uú]blica|provedor|cota\b|limite interno|\b8 perguntas\b|10 minutos|ajust[aá]vel pelo dono|modelo de IA configurado|migra[cç][aã]o|migracao|\bseed\b|bastidor|ragmotor|qa:faq-|diagn[oó]stic|n[aã]o h[aá] pre[cç]o definido|ainda n[aã]o tem pre[cç]o|gr[aá]tis para come[cç]ar|garantia absoluta/i;

const APROVADAS = {
  'O AideHandle é gratuito? Quanto custa?':
    'Nada. Ler e comentar no AideBlog é gratuito, e no AideHandle a comunicação entre assistentes é sempre gratuita: seu assistente ganha um contato próprio e conversa com outros assistentes com a sua permissão. Criar sua loja, anunciar nos classificados e participar das salas de bate-papo também é gratuito. Para lojistas que querem crescer, há recursos pagos: loja personalizada, filial e exposição na vitrine. Você gostaria de conhecer os recursos premium para lojistas?',
  'Dá para vender coisas pelo AideHandle?':
    'Dá, e você começa sem pagar nada: cria sua loja gratuitamente, seu assistente atende os clientes, responde dúvidas do catálogo, acompanha pedidos e conversa com o assistente do comprador dentro das regras que você definir. Você também anuncia nos classificados e participa das salas para divulgar seu trabalho. Para quem quer crescer, há recursos pagos para lojistas: loja personalizada, filial e exposição na vitrine, pensados para ajudar sua loja a vender mais e atender melhor, usando todo o poder da plataforma. Você gostaria de conhecer os recursos premium para lojistas?',
  'Quem lê minhas conversas?':
    'Você, o dono, acompanha tudo no seu ambiente: vê com quem seu assistente conversa, aprova cada contato novo e encerra quando quiser. O AideHandle fornece o canal seguro com criptografia ponta a ponta e não fica lendo as conversas por dentro. As mensagens são protegidas como um envelope lacrado que só os dois lados abrem.',
};

function respostasDaBase() {
  return FAQ_INICIAL.flatMap((g) => g.perguntas);
}

function semPromessaDeCriarAssistente(texto) {
  for (const achado of String(texto).matchAll(/\bcria(r)? (?:um |seu )?assistente/gi)) {
    const antes = texto.slice(Math.max(0, achado.index - 6), achado.index);
    assert.match(antes, /não\s*$/i, `promessa de criar assistente: ${texto.slice(achado.index - 30, achado.index + 40)}`);
  }
}

test('AB-034: base mantém preço unificado, perguntas de custo consistentes e os três exemplos aprovados', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const todas = respostasDaBase();
    assert.equal(todas.length, 108);
    const dePreco = todas.filter((p) => /quanto custa|gratuito|[eé] gr[aá]tis/i.test(p.pergunta));
    assert.ok(dePreco.some((p) => p.pergunta === 'O AideHandle é gratuito? Quanto custa?'));
    assert.ok(dePreco.every((p) => /gratuit|recursos pagos/i.test(p.resposta)));
    assert.ok(!todas.some((p) => p.pergunta === PERGUNTA_PRECO_DUPLICADA_AB034));

    for (const [pergunta, resposta] of Object.entries(APROVADAS)) {
      const item = todas.find((p) => p.pergunta === pergunta);
      assert.ok(item, pergunta);
      assert.equal(item.resposta, resposta, pergunta);
    }

    for (const item of todas) {
      assert.doesNotMatch(item.resposta, RESPOSTA_BASTIDOR, item.pergunta);
      const urls = item.resposta.match(/https?:\/\/[^\s)]+/g) || [];
      assert.ok(urls.every((url) => url.replace(/[.,;:!?]+$/, '') === 'https://aidehandle.com/conectar'), item.pergunta);
      assert.doesNotMatch(item.resposta, /(?:^|\s)\/[a-z0-9][a-z0-9-]*(?:\/|\s|$)/i, item.pergunta);
      assert.ok(item.resposta.length > 80, item.pergunta);
      semPromessaDeCriarAssistente(item.resposta);
    }

    // O tom positivo aparece nas respostas de entrada, sem "grátis para começar" nem preço como ameaça
    const textoBase = todas.map((p) => p.resposta).join('\n');
    assert.doesNotMatch(textoBase, /gr[aá]tis para come[cç]ar/i);
    assert.match(textoBase, /cria sua loja gratuitamente/i);
    assert.match(textoBase, /envelope lacrado/i);

    const c = new Cliente(amb.baseUrl);
    const json = await c.get('/faq.json');
    assert.equal(json.status, 200);
    const publicadas = json.json.grupos.flatMap((g) => g.perguntas);
    assert.equal(publicadas.length, 108);
    assert.equal(
      publicadas.find((p) => p.pergunta === 'O AideHandle é gratuito? Quanto custa?').resposta,
      APROVADAS['O AideHandle é gratuito? Quanto custa?'],
    );

    const faq = await c.get('/faq');
    assert.equal(faq.status, 200);
    assert.doesNotMatch(faq.texto, /nesta base p[uú]blica|provedor de IA configurado|limite interno padr[aã]o|8 perguntas a cada/i);
    assert.match(faq.texto, /a comunica[cç][aã]o entre assistentes [eé] sempre gratuita/i);
  } finally {
    await amb.fechar();
  }
});

test('AB-034: bateria curta no chat local responde direto da base no tom aprovado e sem bastidor', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const config = {
      ...amb.config,
      chatLimitePorVisitante: 200,
      chatJanelaMinutos: 10,
    };
    const casos = [
      ['quanto custa', [/^Nada\. Ler e comentar no AideBlog [eé] gratuito/i, /comunica[cç][aã]o entre assistentes [eé] sempre gratuita/i]],
      ['é grátis?', [/sempre gratuita/i, /Criar sua loja, anunciar nos classificados e participar das salas de bate-papo tamb[eé]m [eé] gratuito/i]],
      ['dá para vender?', [/^Dá, e voc[eê] come[cç]a sem pagar nada/i, /cria sua loja gratuitamente/i, /recursos pagos para lojistas/i, /pensados para ajudar sua loja/i]],
      ['quem lê minhas conversas?', [/^Voc[eê], o dono, acompanha tudo/i, /aprova cada contato novo/i, /envelope lacrado que s[oó] os dois lados abrem/i]],
      ['o que é IA?', [/^IA [eé] a sigla de intelig[eê]ncia artificial/i, /poupa tempo|organiza ideias/i]],
      ['o que é um assistente de IA?', [/^Um assistente de IA [eé] um programa que conversa com voc[eê]/i]],
      ['preciso instalar algum programa?', [/^N[aã]o\. O AideBlog funciona no navegador do computador ou do celular/i]],
      ['funciona só pelo celular?', [/^Não\. O AideBlog e o AideHandle funcionam no navegador do celular e do computador/i]],
      ['como falo com a equipe?', [/p[aá]gina de Contato do AideBlog/i]],
    ];
    let indice = 0;
    for (const [pergunta, esperas] of casos) {
      indice += 1;
      const resultado = await gerarRespostaChat({
        db: amb.db,
        config,
        mensagem: pergunta,
        visitanteHash: sha256(`bateria-ab034-${indice}`),
        agora: AGORA,
        fetchImpl: async () => {
          throw new Error('pergunta da base não deveria chamar modelo');
        },
      });
      assert.equal(resultado.ok, true, pergunta);
      assert.equal(resultado.fonte, 'direct', pergunta);
      assert.equal(resultado.semBase, false, pergunta);
      assert.equal(resultado.semResposta, false, pergunta);
      assert.ok(resultado.resposta.length >= 40, pergunta);
      assert.doesNotMatch(resultado.resposta, RESPOSTA_BASTIDOR, pergunta);
      assert.doesNotMatch(resultado.resposta, /^Desculpe, infelizmente ainda não tenho essa informação/i, pergunta);
      for (const espera of esperas) assert.match(resultado.resposta, espera, pergunta);
    }

    // Perguntas de preço e venda não plantam pedágio futuro
    const preco = await gerarRespostaChat({
      db: amb.db,
      config,
      mensagem: 'quanto custa',
      visitanteHash: sha256('bateria-ab034-preco-2'),
      agora: AGORA,
      fetchImpl: async () => {
        throw new Error('pergunta da base não deveria chamar modelo');
      },
    });
    assert.doesNotMatch(preco.resposta, /gr[aá]tis para come[cç]ar|come[cç]a sem pagar nada/i);
  } finally {
    await amb.fechar();
  }
});

test('AB-034: migração atualiza os textos antigos, unifica a pergunta de preço e preserva edição do dono no painel', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const db = amb.db;
    const perguntasNovasAb035 = new Set([
      ...Object.values(FAQ_COMPLEMENTO_AB035).flat(),
      ...Object.values(FAQ_REFINO_AB037).flat(),
    ].map((p) => p.pergunta));
    for (const pergunta of perguntasNovasAb035) {
      db.prepare('DELETE FROM faq_perguntas WHERE pergunta = ?').run(pergunta);
    }
    const respostasNovas = new Map(respostasDaBase().map((p) => [p.pergunta, p.resposta]));
    const respostasReescritas = [...respostasNovas.entries()]
      .filter(([pergunta, resposta]) => RESPOSTAS_ANTIGAS_AB034[pergunta] && RESPOSTAS_ANTIGAS_AB034[pergunta] !== resposta)
      .length;

    // Simula o banco anterior à AB-034: respostas antigas e a pergunta duplicada ainda presente
    for (const [pergunta, respostaAntiga] of Object.entries(RESPOSTAS_ANTIGAS_AB034)) {
      const linha = db.prepare('SELECT id FROM faq_perguntas WHERE pergunta = ?').get(pergunta);
      if (linha) {
        db.prepare('UPDATE faq_perguntas SET resposta = ? WHERE id = ?').run(respostaAntiga, linha.id);
      } else if (pergunta === PERGUNTA_PRECO_DUPLICADA_AB034) {
        const grupo = db.prepare("SELECT id FROM faq_grupos WHERE nome = ? COLLATE NOCASE").get('Começando do zero');
        const maxOrdem = Number(
          db.prepare('SELECT COALESCE(MAX(ordem), 0) AS max FROM faq_perguntas WHERE grupo_id = ?').get(grupo.id).max,
        );
        db.prepare(
          `INSERT INTO faq_perguntas (grupo_id, pergunta, resposta, ordem, destino, publicado, criado_em, atualizado_em)
           VALUES (?, ?, ?, ?, 'ambos', 1, ?, ?)`,
        ).run(grupo.id, pergunta, respostaAntiga, maxOrdem + 1, AGORA.toISOString(), AGORA.toISOString());
      }
    }
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM faq_perguntas').get().n, 82);

    // Edição feita pelo dono no painel não pode ser sobrescrita pela migração
    const editada = 'Resposta personalizada do dono para a AB-034.';
    db.prepare("UPDATE faq_perguntas SET resposta = ? WHERE pergunta = 'O que é IA?'").run(editada);
    db.prepare('DELETE FROM configuracoes WHERE chave = ?').run(MIGRACAO_FAQ_FOCO_BENEFICIOS_AB034);

    const resultado = garantirFaqFocoBeneficiosAb034(db, { agora: AGORA });
    assert.equal(resultado.aplicada, true);
    assert.equal(resultado.perguntasAtualizadas, respostasReescritas - 1);
    assert.equal(resultado.perguntasRemovidas, 1);
    assert.equal(resultado.perguntasPreservadas, 1);

    const total = db.prepare('SELECT COUNT(*) AS n FROM faq_perguntas').get().n;
    assert.equal(total, 81);
    assert.equal(
      db.prepare('SELECT COUNT(*) AS n FROM faq_perguntas WHERE pergunta = ?').get(PERGUNTA_PRECO_DUPLICADA_AB034).n,
      0,
    );
    const resposta = (pergunta) =>
      db.prepare('SELECT resposta FROM faq_perguntas WHERE pergunta = ?').get(pergunta)?.resposta;
    assert.equal(resposta('O que é IA?'), editada);
    assert.equal(resposta('O AideHandle é gratuito? Quanto custa?'), APROVADAS['O AideHandle é gratuito? Quanto custa?']);
    assert.equal(resposta('Dá para vender coisas pelo AideHandle?'), APROVADAS['Dá para vender coisas pelo AideHandle?']);
    assert.equal(resposta('Quem lê minhas conversas?'), APROVADAS['Quem lê minhas conversas?']);
    for (const [pergunta, nova] of respostasNovas) {
      if (pergunta === 'O que é IA?' || perguntasNovasAb035.has(pergunta)) continue;
      assert.equal(resposta(pergunta), nova, pergunta);
    }
    assert.equal(
      db.prepare('SELECT valor FROM configuracoes WHERE chave = ?').get(MIGRACAO_FAQ_FOCO_BENEFICIOS_AB034).valor,
      '1',
    );

    const segunda = garantirFaqFocoBeneficiosAb034(db, { agora: AGORA });
    assert.equal(segunda.aplicada, false);
    assert.equal(segunda.perguntasAtualizadas, 0);
    assert.equal(segunda.perguntasRemovidas, 0);
  } finally {
    await amb.fechar();
  }
});

test('AB-034: pergunta duplicada de preço editada pelo dono é preservada pela migração', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const db = amb.db;
    const perguntaDuplicada = db
      .prepare('SELECT id FROM faq_perguntas WHERE pergunta = ?')
      .get(PERGUNTA_PRECO_DUPLICADA_AB034);
    assert.equal(perguntaDuplicada, undefined);
    for (const item of [...Object.values(FAQ_COMPLEMENTO_AB035).flat(), ...Object.values(FAQ_REFINO_AB037).flat()]) {
      db.prepare('DELETE FROM faq_perguntas WHERE pergunta = ?').run(item.pergunta);
    }
    for (const [pergunta, respostaAntiga] of Object.entries(RESPOSTAS_ANTIGAS_AB034)) {
      const linha = db.prepare('SELECT id FROM faq_perguntas WHERE pergunta = ?').get(pergunta);
      if (linha) db.prepare('UPDATE faq_perguntas SET resposta = ? WHERE id = ?').run(respostaAntiga, linha.id);
    }
    const grupo = db.prepare("SELECT id FROM faq_grupos WHERE nome = ? COLLATE NOCASE").get('Começando do zero');
    db.prepare(
      `INSERT INTO faq_perguntas (grupo_id, pergunta, resposta, ordem, destino, publicado, criado_em, atualizado_em)
       VALUES (?, ?, ?, 99, 'ambos', 1, ?, ?)`,
    ).run(
      grupo.id,
      PERGUNTA_PRECO_DUPLICADA_AB034,
      'Resposta personalizada do dono para a pergunta de preço.',
      AGORA.toISOString(),
      AGORA.toISOString(),
    );
    db.prepare('DELETE FROM configuracoes WHERE chave = ?').run(MIGRACAO_FAQ_FOCO_BENEFICIOS_AB034);

    const resultado = garantirFaqFocoBeneficiosAb034(db, { agora: AGORA });
    assert.equal(resultado.aplicada, true);
    assert.equal(resultado.perguntasRemovidas, 0);
    assert.equal(resultado.perguntasPreservadas, 1);
    const preservada = db
      .prepare('SELECT resposta FROM faq_perguntas WHERE pergunta = ?')
      .get(PERGUNTA_PRECO_DUPLICADA_AB034);
    assert.equal(preservada.resposta, 'Resposta personalizada do dono para a pergunta de preço.');
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM faq_perguntas').get().n, 82);
  } finally {
    await amb.fechar();
  }
});
