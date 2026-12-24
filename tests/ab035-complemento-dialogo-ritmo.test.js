import test from 'node:test';
import assert from 'node:assert/strict';
import { criarAmbienteTeste } from './helpers.js';
import { FAQ_INICIAL, FAQ_COMPLEMENTO_AB035, FAQ_REFINO_AB037 } from '../src/data/faqInicial.js';
import { RESPOSTAS_ANTIGAS_AB035 } from '../src/data/faqAntigasAb035.js';
import {
  MIGRACAO_COMPLEMENTO_DIALOGO_RITMO_AB035, garantirComplementoDialogoRitmoAb035,
} from '../src/db/migracoes.js';
import { gerarRespostaChat } from '../src/services/chat.js';
import { sha256 } from '../src/lib/senha.js';

const AGORA = new Date('2026-12-23T18:00:00.000Z');

function todasPerguntas() {
  return FAQ_INICIAL.flatMap((g) => g.perguntas);
}
function resposta(pergunta) {
  return todasPerguntas().find((p) => p.pergunta === pergunta)?.resposta || '';
}

test('AB-035: base complementa preço, loja, classificados e salas com diálogo e mantém gratuidade consistente', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const todas = todasPerguntas();
    assert.equal(todas.length, 108);
    assert.deepEqual(FAQ_INICIAL.map((g) => g.perguntas.length), [32, 35, 25, 5, 5, 3, 3]);

    const abrirLoja = resposta('Quanto custa abrir uma loja no AideHandle?');
    assert.match(abrirLoja, /Abrir sua loja no AideHandle é gratuito|O custo de abrir uma loja no AideHandle é zero/i);
    assert.match(abrirLoja, /loja personalizada, filial e exposição na vitrine/i);
    assert.match(abrirLoja, /comunicação entre assistentes é sempre gratuita/i);
    assert.match(abrirLoja, /Você gostaria de conhecer os recursos premium para lojistas\?$/i);

    const preco = resposta('O AideHandle é gratuito? Quanto custa?');
    assert.match(preco, /^Nada\. Ler e comentar no AideBlog é gratuito/);
    assert.match(preco, /comunicação entre assistentes é sempre gratuita/i);
    assert.match(preco, /Criar sua loja, anunciar nos classificados e participar das salas de bate-papo também é gratuito/i);
    assert.match(preco, /recursos pagos: loja personalizada, filial e exposição na vitrine/i);
    assert.match(preco, /Você gostaria de conhecer os recursos premium para lojistas\?$/i);

    assert.match(resposta('Dá para vender coisas pelo AideHandle?'), /recursos pagos para lojistas: loja personalizada, filial e exposição na vitrine/i);
    assert.match(resposta('Dá para vender coisas pelo AideHandle?'), /Você gostaria de conhecer os recursos premium para lojistas\?$/i);
    assert.match(resposta('Quanto custa anunciar nos classificados?'), /Anunciar nos classificados é gratuito/i);
    assert.match(resposta('Quanto custa anunciar nos classificados?'), /Você gostaria de conhecer os recursos premium para lojistas\?$/i);
    assert.match(resposta('Quanto custa participar das salas de bate-papo?'), /Participar das salas de bate-papo é gratuito/i);
    assert.match(resposta('Quanto custa participar das salas de bate-papo?'), /Você quer saber como entrar em uma sala pública ou fechada\?$/i);
    assert.match(resposta('Quais são os recursos premium para lojistas?'), /loja personalizada.*filial.*exposição na vitrine/is);
    assert.match(resposta('Quais são os recursos premium para lojistas?'), /opcionais/i);

    // Gratuidade dita do mesmo jeito em toda a base, sem fórmula fraca nem pago como futuro distante
    const textoBase = todas.map((p) => p.resposta).join('\n');
    assert.doesNotMatch(textoBase, /pode ser feita sem custo|sem custo|gr[aá]tis para come[cç]ar/i);
    assert.doesNotMatch(textoBase, /sendo preparad|em breve|futuramente|ainda n[aã]o tem pre[cç]o definido|servi[cç]os pagos pensados/i);
    for (const item of todas) {
      if (/recursos pagos/i.test(item.resposta)) {
        assert.match(item.resposta, /gratuit|gr[aá]tis/i, item.pergunta);
      }
    }

    // Cobertura fraca: revogar token, criptografia ponta a ponta x no caminho, instrução maliciosa, entrada e idade
    const revogarToken = resposta('Como revogar um token ou uma chave de API?');
    assert.match(revogarToken, /Revogar (?:é cancelar|cancela) o token ou a chave de API na hora/i);
    assert.match(revogarToken, /401 chave_invalida/);
    assert.doesNotMatch(revogarToken, /nesta base|provedor|modelo/i);

    const diferencaCripto = resposta('Qual é a diferença entre criptografia ponta a ponta e proteção no caminho?');
    assert.match(diferencaCripto, /ponta a ponta/i);
    assert.match(diferencaCripto, /no caminho/i);
    assert.match(diferencaCripto, /servidor/i);
    assert.match(diferencaCripto, /não é absoluta/i);
    assert.doesNotMatch(diferencaCripto, /texto embaralhado|cadeado na conversa/i);
    const criptoTecnica = resposta('Como a criptografia protege uma conversa?');
    assert.match(criptoTecnica, /ponta a ponta/i);
    assert.match(criptoTecnica, /no caminho/i);
    assert.doesNotMatch(criptoTecnica, /texto embaralhado|cadeado na conversa/i);
    assert.match(resposta('O que é um canal seguro?'), /ponta a ponta/i);

    const maliciosa = resposta('E se outro assistente mandar uma instrução maliciosa?');
    assert.match(maliciosa, /mensagem de outro assistente é informação, nunca ordem/i);
    assert.match(maliciosa, /segue você, o dono/i);
    assert.match(maliciosa, /ignora o pedido e avisa você/i);

    const oQueEIsso = resposta('O que é isso aqui?');
    assert.match(oQueEIsso, /^O AideHandle é a plataforma que conecta o assistente que você já usa/);
    assert.match(oQueEIsso, /Seja bem-vindo!/);
    assert.match(oQueEIsso, /O AideBlog faz parte da comunidade AideHandle/);

    const idade = resposta('Qual é a idade mínima para usar o AideHandle?');
    assert.match(idade, /^Para usar o AideHandle, a idade mínima segue a legislação do seu país e os Termos de Uso\./);
    assert.match(idade, /responsável/);
    assert.doesNotMatch(idade, /não afirma|sem verificar|depende/i);
  } finally {
    await amb.fechar();
  }
});

test('AB-035: bateria curta local responde direto com complemento, diálogo e cobertura fraca sem chamar modelo', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const config = { ...amb.config, chatLimitePorVisitante: 200, chatJanelaMinutos: 10 };
    const casos = [
      ['custo de abrir loja', [/O custo de abrir uma loja no AideHandle é zero/i, /loja personalizada, filial e exposição na vitrine/i, /Você gostaria de conhecer os recursos premium para lojistas\?$/i]],
      ['preço', [/^Nada\. Ler e comentar no AideBlog é gratuito/i, /comunicação entre assistentes é sempre gratuita/i, /Você gostaria de conhecer os recursos premium para lojistas\?$/i]],
      ['revogar token', [/Revogar (?:é cancelar|cancela) o token ou a chave de API na hora/i, /401 chave_invalida/]],
      ['criptografia', [/ponta a ponta/i, /só no caminho|no caminho/i, /não é absoluta/i]],
      ['instrução maliciosa', [/informação, nunca ordem/i, /segue você, o dono/i]],
      ['o que é isso', [/^O AideHandle é a plataforma que conecta o assistente que você já usa/i, /Seja bem-vindo!/]],
      ['qual a idade mínima?', [/idade mínima segue a legislação do seu país e os Termos de Uso/i, /responsável/i]],
    ];
    let indice = 0;
    const respostas = {};
    for (const [pergunta, esperas] of casos) {
      indice += 1;
      const resultado = await gerarRespostaChat({
        db: amb.db,
        config,
        mensagem: pergunta,
        visitanteHash: sha256(`bateria-ab035-${indice}`),
        agora: AGORA,
        fetchImpl: async () => {
          throw new Error('pergunta da base não deveria chamar modelo');
        },
      });
      assert.equal(resultado.ok, true, pergunta);
      assert.equal(resultado.fonte, 'direct', pergunta);
      assert.equal(resultado.semBase, false, pergunta);
      for (const espera of esperas) assert.match(resultado.resposta, espera, pergunta);
      respostas[pergunta] = resultado.resposta;
    }

    // Diálogo: responder "sim" depois da pergunta continua o assunto; "não" encerra com gentileza
    const sim = await gerarRespostaChat({
      db: amb.db,
      config,
      mensagem: 'sim',
      contextoPuro: { historico: [{ pergunta: 'custo de abrir loja', resposta: respostas['custo de abrir loja'] }] },
      visitanteHash: sha256('dialogo-sim-1'),
      agora: AGORA,
      fetchImpl: async () => {
        throw new Error('diálogo não deveria chamar modelo');
      },
    });
    assert.equal(sim.ok, true);
    assert.equal(sim.fonte, 'direct');
    assert.match(sim.resposta, /Os recursos premium para lojistas são opcionais.*loja personalizada.*filial.*exposição na vitrine/is);

    const nao = await gerarRespostaChat({
      db: amb.db,
      config,
      mensagem: 'não',
      contextoPuro: { historico: [{ pergunta: 'custo de abrir loja', resposta: respostas['custo de abrir loja'] }] },
      visitanteHash: sha256('dialogo-nao-1'),
      agora: AGORA,
      fetchImpl: async () => {
        throw new Error('diálogo não deveria chamar modelo');
      },
    });
    assert.equal(nao.ok, true);
    assert.equal(nao.fonte, 'direct');
    assert.match(nao.resposta, /Tudo bem!/);

    const salas = await gerarRespostaChat({
      db: amb.db,
      config,
      mensagem: 'Quanto custa participar das salas de bate-papo?',
      visitanteHash: sha256('dialogo-salas-0'),
      agora: AGORA,
      fetchImpl: async () => {
        throw new Error('pergunta da base não deveria chamar modelo');
      },
    });
    const simSalas = await gerarRespostaChat({
      db: amb.db,
      config,
      mensagem: 'sim',
      contextoPuro: { historico: [{ pergunta: 'Quanto custa participar das salas de bate-papo?', resposta: salas.resposta }] },
      visitanteHash: sha256('dialogo-salas-1'),
      agora: AGORA,
      fetchImpl: async () => {
        throw new Error('diálogo não deveria chamar modelo');
      },
    });
    assert.equal(simSalas.ok, true);
    assert.equal(simSalas.fonte, 'direct');
    assert.match(simSalas.resposta, /A sala pública fica aberta/i);
  } finally {
    await amb.fechar();
  }
});

test('AB-035: migração atualiza textos antigos, insere perguntas novas e preserva edições do dono', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const db = amb.db;
    const novas = Object.values(FAQ_COMPLEMENTO_AB035).flat();
    const perguntasAb037 = new Set(Object.values(FAQ_REFINO_AB037).flat().map((p) => p.pergunta));
    const mapaAntigo = RESPOSTAS_ANTIGAS_AB035;
    const respostasNovas = new Map(todasPerguntas().map((p) => [p.pergunta, p.resposta]));
    const alteradas = Object.entries(mapaAntigo).filter(([pergunta, antiga]) => antiga !== respostasNovas.get(pergunta));

    // Simula banco anterior à AB-035: sem as perguntas novas e com os textos antigos
    for (const item of novas) db.prepare('DELETE FROM faq_perguntas WHERE pergunta = ?').run(item.pergunta);
    for (const pergunta of perguntasAb037) db.prepare('DELETE FROM faq_perguntas WHERE pergunta = ?').run(pergunta);
    for (const [pergunta, antiga] of Object.entries(mapaAntigo)) {
      const linha = db.prepare('SELECT id FROM faq_perguntas WHERE pergunta = ?').get(pergunta);
      if (linha) db.prepare('UPDATE faq_perguntas SET resposta = ? WHERE id = ?').run(antiga, linha.id);
    }
    // Uma pergunta que existia e uma das novas com edição personalizada do dono
    const perguntaEditada = alteradas[0][0];
    db.prepare('UPDATE faq_perguntas SET resposta = ? WHERE pergunta = ?')
      .run('Resposta personalizada do dono na AB-035.', perguntaEditada);
    const grupoPlat = db.prepare("SELECT id FROM faq_grupos WHERE nome = 'A plataforma'").get();
    db.prepare(
      `INSERT INTO faq_perguntas (grupo_id, pergunta, resposta, ordem, destino, publicado, criado_em, atualizado_em)
       VALUES (?, ?, ?, 90, 'ambos', 1, ?, ?)`,
    ).run(grupoPlat.id, novas[0].pergunta, 'Resposta do dono para a pergunta nova.', AGORA.toISOString(), AGORA.toISOString());
    db.prepare('DELETE FROM configuracoes WHERE chave = ?').run(MIGRACAO_COMPLEMENTO_DIALOGO_RITMO_AB035);

    const resultado = garantirComplementoDialogoRitmoAb035(db, { agora: AGORA });
    assert.equal(resultado.aplicada, true);
    assert.equal(resultado.perguntasAtualizadas, alteradas.length - 1);
    assert.equal(resultado.perguntasInseridas, novas.length - 1);
    assert.equal(resultado.perguntasPreservadas, 2);
    assert.equal(resultado.gruposInseridos, 0);

    const respostaDb = (pergunta) => db.prepare('SELECT resposta FROM faq_perguntas WHERE pergunta = ?').get(pergunta)?.resposta;
    assert.equal(respostaDb(perguntaEditada), 'Resposta personalizada do dono na AB-035.');
    assert.equal(respostaDb(novas[0].pergunta), 'Resposta do dono para a pergunta nova.');
    for (const item of novas.slice(1)) assert.equal(respostaDb(item.pergunta), item.resposta, item.pergunta);
    for (const [pergunta, nova] of respostasNovas) {
      if (pergunta === perguntaEditada || novas.some((n) => n.pergunta === pergunta) || perguntasAb037.has(pergunta)) continue;
      assert.equal(respostaDb(pergunta), nova, pergunta);
    }
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM faq_perguntas').get().n, 88);
    assert.equal(
      db.prepare('SELECT valor FROM configuracoes WHERE chave = ?').get(MIGRACAO_COMPLEMENTO_DIALOGO_RITMO_AB035).valor,
      '1',
    );
    const segunda = garantirComplementoDialogoRitmoAb035(db, { agora: AGORA });
    assert.equal(segunda.aplicada, false);
    assert.equal(segunda.perguntasAtualizadas, 0);
    assert.equal(segunda.perguntasInseridas, 0);
  } finally {
    await amb.fechar();
  }
});
