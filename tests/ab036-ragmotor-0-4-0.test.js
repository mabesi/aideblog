import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { gerarRespostaChat } from '../src/services/chat.js';
import { sha256 } from '../src/lib/senha.js';

const AGORA = new Date('2026-12-23T20:00:00.000Z');
const VAZAMENTO =
  /\bqa:faq-|\bfaq-\d+\b|\bchunk-[a-z0-9-]+|\b(?:[a-z0-9]+-){2,}[a-z0-9]+\b|\ba base (?:diz|indica)\b|\bprovedor\b|\bcota\b|\b429\b|\b503\b|\(\s*\)|garantia absoluta|100% seguro/i;

async function iniciarModeloFalso(respostaInicial = 'Resposta normal do assistente.') {
  const estado = { resposta: respostaInicial, chamadas: [] };
  const servidor = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (parte) => { corpo += parte; });
    req.on('end', () => {
      let json = {};
      try { json = JSON.parse(corpo); } catch { json = {}; }
      estado.chamadas.push({ modelo: json?.model || '', messages: json?.messages || [] });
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
    MODEL_API_KEY: 'segredo_teste_ab036',
    MODEL_BASE_URL: servidor.url,
    MODEL_TIMEOUT_MS: '5000',
    CHAT_LIMITE_POR_VISITANTE: '50',
    CHAT_JANELA_MINUTOS: '10',
  };
}

async function tokenChat(c) {
  const r = await c.get('/faq');
  const m = r.texto.match(/name="_csrf" value="([a-f0-9]+)"/);
  if (!m) throw new Error('csrf do chat não encontrado');
  return m[1];
}

test('AB-036: ragmotor fixado em 0.4.0 exato no package, lockfile e node_modules, sem workaround caseiro no chat', () => {
  const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.deepEqual(pkg.dependencies, { ragmotor: '0.4.0' });
  const lock = JSON.parse(fs.readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'));
  assert.equal(lock.packages[''].dependencies.ragmotor, '0.4.0');
  assert.equal(lock.packages['node_modules/ragmotor'].version, '0.4.0');
  assert.match(lock.packages['node_modules/ragmotor'].resolved, /ragmotor-0\.4\.0\.tgz$/);
  const motorPkg = JSON.parse(fs.readFileSync(new URL('../node_modules/ragmotor/package.json', import.meta.url), 'utf8'));
  assert.equal(motorPkg.version, '0.4.0');

  const fonte = fs.readFileSync(new URL('../src/services/chat.js', import.meta.url), 'utf8');
  assert.doesNotMatch(fonte, /retrieval\.debug|debug\s*:\s*true/);
  assert.doesNotMatch(fonte, /ajustarRespostaTruncadaChat|fetchComRespostaCompletaChat|removerDiagnosticoChat|topCandidates|weightedCoverage/);
  assert.match(fonte, /evidence\.hasEvidence/);
  assert.match(fonte, /evidence\.strength/);
});

test('AB-036: portão de saída limpa do 0.4.0 segura identificador, slug, base, provedor/cota, placeholder e promessa absoluta', async () => {
  const modelo = await iniciarModeloFalso();
  const amb = await criarAmbienteTeste({ env: envModelo(modelo) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);

    const casosLimpos = [
      'Segundo a base, qa:faq-19 e faq-12 dizem que a loja é 100% segura ( ) e o link é /painel/faq.',
      'Veja o guia meu-artigo-secreto e o chunk-abc: é totalmente seguro.',
      'A base indica que o plano custa R$ 0 e está em /alguma-rota-interna.',
    ];
    for (const bruto of casosLimpos) {
      modelo.estado.resposta = bruto;
      const r = await c.postJson('/chat', { _csrf: token, mensagem: 'Quero um resumo criativo sobre robótica espacial' });
      assert.equal(r.status, 200, bruto);
      // AB-040: o portão duro do blog bloqueia raciocínio, instrução e prefixo de slug antes mesmo da limpeza do motor.
      assert.equal(r.json.sem_base, true, bruto);
      assert.equal(r.json.sem_resposta, true, bruto);
      assert.equal(r.json.fonte, 'none', bruto);
      assert.match(r.json.resposta, /^Desculpe, infelizmente ainda não tenho essa informação\./, bruto);
      assert.doesNotMatch(r.json.resposta, VAZAMENTO, bruto);
      assert.doesNotMatch(r.json.resposta, /qa:faq-19|faq-12|chunk-abc|meu-artigo-secreto|alguma-rota-interna|painel\/faq/i, bruto);
      assert.doesNotMatch(r.json.resposta, /\(\s*\)/, bruto);
      assert.doesNotMatch(JSON.stringify(r.json), /diagnostics|topCandidates|weightedCoverage|"evidence"|segredo_teste_ab036/i);
    }

    // Cota/limite do provedor no texto do modelo vira o sem resposta acolhedor, nunca conteúdo do visitante
    modelo.estado.resposta = 'O limite do provedor atingiu a cota; 429 tente novamente em 30 segundos.';
    const cota = await c.postJson('/chat', { _csrf: token, mensagem: 'Outra pergunta nova sobre robótica lunar' });
    assert.equal(cota.status, 200);
    assert.equal(cota.json.sem_base, true);
    assert.equal(cota.json.sem_resposta, true);
    assert.match(cota.json.resposta, /^Desculpe, infelizmente ainda não tenho essa informação\./);
    assert.doesNotMatch(cota.json.resposta, /provedor|cota|429|limite|30 segundos/i);
    assert.doesNotMatch(JSON.stringify(cota.json), VAZAMENTO);

    // O texto "projetado para ajudar a proteger" entra no lugar de promessa absoluta criada pela composição
    modelo.estado.resposta = 'A loja é 100% segura e o atendimento é garantido.';
    const absoluta = await c.postJson('/chat', { _csrf: token, mensagem: 'Quero um resumo criativo sobre robótica espacial' });
    assert.equal(absoluta.status, 200);
    assert.doesNotMatch(absoluta.json.resposta, /100% segura|garantido|garantia absoluta/i);
  } finally {
    await amb.fechar();
    await modelo.fechar();
  }
});

test('AB-036: evidência fraca vira sem resposta acolhedor sem chamar o modelo nem responder tema errado', async () => {
  const modelo = await iniciarModeloFalso('O bolo de morango custa dez reais e fica pronto em vinte minutos.');
  const amb = await criarAmbienteTeste({ env: envModelo(modelo) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const fraca = await c.postJson('/chat', { _csrf: token, mensagem: 'Preço do bolo de morango?' });
    assert.equal(fraca.status, 200);
    assert.equal(fraca.json.sem_base, true);
    assert.equal(fraca.json.sem_resposta, true);
    assert.match(fraca.json.resposta, /^Desculpe, infelizmente ainda não tenho essa informação\./);
    assert.doesNotMatch(fraca.json.resposta, /bolo|morango|dez reais|vinte minutos/i);
    assert.doesNotMatch(JSON.stringify(fraca.json), VAZAMENTO);
    assert.equal(modelo.estado.chamadas.length, 0, 'evidência fraca não deve acionar o modelo');
    const guardada = amb.db
      .prepare('SELECT pergunta, origem FROM chat_perguntas_sem_resposta')
      .get();
    assert.equal(guardada.pergunta, 'Preço do bolo de morango?');
    assert.equal(guardada.origem, 'blog');
  } finally {
    await amb.fechar();
    await modelo.fechar();
  }
});

test('AB-036: bateria local cobre preço, loja com complemento e diálogo, token, criptografia, instrução maliciosa, entrada e idade sem vazamento', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const config = { ...amb.config, chatLimitePorVisitante: 200, chatJanelaMinutos: 10 };
    const casos = [
      ['preço', [/^Nada\. Ler e comentar no AideBlog é gratuito/i, /comunicação entre assistentes é sempre gratuita/i, /Você gostaria de conhecer os recursos premium para lojistas\?$/i]],
      ['custo de abrir loja', [/O custo de abrir uma loja no AideHandle é zero/i, /loja personalizada, filial e exposição na vitrine/i, /Você gostaria de conhecer os recursos premium para lojistas\?$/i]],
      ['revogar token', [/Revogar (?:é cancelar|cancela) o token ou a chave de API na hora/i, /401 chave_invalida/]],
      ['criptografia', [/ponta a ponta/i, /no caminho/i, /não é absoluta/i]],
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
        visitanteHash: sha256(`bateria-ab036-${indice}`),
        agora: AGORA,
        fetchImpl: async () => {
          throw new Error('pergunta da base não deveria chamar modelo');
        },
      });
      assert.equal(resultado.ok, true, pergunta);
      assert.equal(resultado.fonte, 'direct', pergunta);
      assert.equal(resultado.semBase, false, pergunta);
      assert.doesNotMatch(resultado.resposta, VAZAMENTO, pergunta);
      for (const espera of esperas) assert.match(resultado.resposta, espera, pergunta);
      respostas[pergunta] = resultado.resposta;
    }

    // Diálogo aprovado da AB-035 continua funcionando depois do 0.4.0
    const sim = await gerarRespostaChat({
      db: amb.db,
      config,
      mensagem: 'sim',
      contextoPuro: { historico: [{ pergunta: 'custo de abrir loja', resposta: respostas['custo de abrir loja'] }] },
      visitanteHash: sha256('bateria-ab036-dialogo'),
      agora: AGORA,
      fetchImpl: async () => {
        throw new Error('diálogo não deveria chamar modelo');
      },
    });
    assert.equal(sim.ok, true);
    assert.equal(sim.fonte, 'direct');
    assert.match(sim.resposta, /Os recursos premium para lojistas são opcionais.*loja personalizada.*filial.*exposição na vitrine/is);
    assert.doesNotMatch(sim.resposta, VAZAMENTO);
  } finally {
    await amb.fechar();
  }
});
