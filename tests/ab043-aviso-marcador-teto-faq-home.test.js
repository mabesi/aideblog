import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { registrarPerguntaSemRespostaChat, redigirPerguntaSemRespostaChat } from '../src/services/perguntasSemResposta.js';
import { contarRespostasModeloDiaria } from '../src/services/chat.js';
import { listarFaqPublico } from '../src/services/faq.js';

const AGORA = new Date('2026-12-24T15:00:00.000Z');

async function iniciarModeloFalso(resposta = 'Resposta de teste do assistente.') {
  const estado = { resposta, chamadas: [] };
  const servidor = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (parte) => { corpo += parte; });
    req.on('end', () => {
      let json = {};
      try { json = JSON.parse(corpo); } catch { json = {}; }
      estado.chamadas.push(json);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: estado.resposta }, finish_reason: 'stop' }] }));
    });
  });
  await new Promise((resolve) => servidor.listen(0, '127.0.0.1', resolve));
  return {
    estado,
    url: `http://127.0.0.1:${servidor.address().port}/v1`,
    async fechar() { await new Promise((resolve) => servidor.close(resolve)); },
  };
}

function envModelo(modelo, extras = {}) {
  return {
    MODEL_PROVIDER: 'openai',
    MODEL_NAME: 'modelo-teste',
    MODEL_API_KEY: 'segredo_ab043_nao_vazar',
    MODEL_BASE_URL: modelo.url,
    MODEL_TIMEOUT_MS: '5000',
    CHAT_LIMITE_POR_VISITANTE: '50',
    CHAT_JANELA_MINUTOS: '10',
    ...extras,
  };
}

async function tokenChat(c, caminho = '/faq') {
  const r = await c.get(caminho);
  const m = r.texto.match(/name="_csrf" value="([a-f0-9]+)"/);
  if (!m) throw new Error('csrf do chat não encontrado');
  return m[1];
}

function extrairMain(html) {
  const inicio = html.indexOf('<main');
  const fim = html.indexOf('</main>');
  assert.ok(inicio >= 0 && fim > inicio);
  return html.slice(inicio, fim);
}

test('AB-043: aviso discreto do chat e redação de dados sensíveis antes de guardar pergunta sem resposta', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const pagina = await c.get('/faq');
    assert.equal(pagina.status, 200);
    const dica = pagina.texto.match(/<p class="chat-dica">([\s\S]*?)<\/p>/);
    assert.ok(dica);
    assert.match(dica[1], /inteligência artificial/i);
    assert.match(dica[1], /senhas/i);
    assert.match(dica[1], /chaves/i);
    assert.match(dica[1], /dados pessoais/i);
    assert.doesNotMatch(dica[1], /não guardamos o texto das mensagens/i);

    const original = 'Meu e-mail é ana@exemplo.com, minha senha é segredo123, chave sk-abcdef123456 e telefone (11) 99999-8888. O que faço?';
    const redigida = redigirPerguntaSemRespostaChat(original);
    assert.doesNotMatch(redigida, /ana@exemplo\.com|segredo123|sk-abcdef123456|99999-8888|999998888/);
    assert.match(redigida, /\[removido\]/);
    assert.match(redigida, /O que faço\?/);

    const guardada = registrarPerguntaSemRespostaChat(amb.db, { pergunta: original, agora: AGORA });
    assert.ok(guardada);
    assert.doesNotMatch(guardada.pergunta, /ana@exemplo\.com|segredo123|sk-abcdef123456|99999-8888|999998888/);
    assert.match(guardada.pergunta, /\[removido\]/);
    assert.match(guardada.pergunta, /O que faço\?/);
  } finally {
    await amb.fechar();
  }
});

test('AB-043: /faq.json ganha marcador de versão da base que muda quando a base muda', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const antes = await c.get('/faq.json');
    assert.equal(antes.status, 200);
    assert.equal(antes.json.site, 'aidehandle');
    assert.ok(Array.isArray(antes.json.categorias));
    assert.ok(Array.isArray(antes.json.grupos));
    assert.match(antes.json.versao, /^[a-f0-9]{64}$/);
    assert.equal(antes.json.grupos.flatMap((g) => g.perguntas).length, 108);

    const blog = await c.get('/faq.json?site=blog');
    assert.equal(blog.json.versao, antes.json.versao, 'marcador representa a base, não o site de exibição');

    const alvo = antes.json.grupos.flatMap((g) => g.perguntas).find((p) => p.pergunta === 'O que é IA?');
    amb.db.prepare('UPDATE faq_perguntas SET resposta = ? WHERE id = ?').run(
      `${alvo.resposta} Atualização da base para testar o marcador.`,
      alvo.id,
    );
    const depois = await c.get('/faq.json');
    assert.equal(depois.status, 200);
    assert.notEqual(depois.json.versao, antes.json.versao);
    assert.notEqual(depois.headers.get('etag'), antes.headers.get('etag'));
    assert.equal(depois.json.grupos.flatMap((g) => g.perguntas).length, 108);
  } finally {
    await amb.fechar();
  }
});

test('AB-043: teto diário global limita respostas com modelo, preserva respostas diretas e registra alerta interno', async () => {
  const modelo = await iniciarModeloFalso();
  const amb = await criarAmbienteTeste({
    agoraInicial: AGORA,
    env: envModelo(modelo, { CHAT_TETO_DIARIO: '1' }),
  });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);

    // Resposta direta não chama o modelo nem conta no teto diário.
    const diretaAntes = await c.postJson('/chat', { _csrf: token, mensagem: 'O que é o AideHandle?' });
    assert.equal(diretaAntes.status, 200);
    assert.equal(diretaAntes.json.fonte, 'direct');
    assert.equal(modelo.estado.chamadas.length, 0);
    assert.equal(contarRespostasModeloDiaria(amb.db, { agora: amb.agora() }), 0);

    // Primeira resposta com modelo ocupa o teto e registra alerta interno.
    const comModelo = await c.postJson('/chat', { _csrf: token, mensagem: 'Quero um resumo criativo sobre robótica espacial' });
    assert.equal(comModelo.status, 200);
    assert.equal(comModelo.json.fonte, 'model');
    assert.equal(modelo.estado.chamadas.length, 1);
    assert.equal(contarRespostasModeloDiaria(amb.db, { agora: amb.agora() }), 1);
    const alerta = amb.db.prepare("SELECT * FROM chat_alertas WHERE tipo = 'teto_diario'").get();
    assert.ok(alerta);

    // No teto, pergunta que precisaria do modelo degrada sem chamar o provedor.
    const degradada = await c.postJson('/chat', {
      _csrf: token,
      mensagem: 'Outra pergunta nova sobre robótica lunar',
    });
    assert.equal(degradada.status, 200);
    assert.equal(degradada.json.sem_base, true);
    assert.equal(degradada.json.sem_resposta, true);
    assert.equal(degradada.json.fonte, 'none');
    assert.equal(modelo.estado.chamadas.length, 1);
    assert.match(degradada.json.resposta, /^Desculpe, infelizmente ainda não tenho essa informação\./);
    assert.match(degradada.json.resposta, /Perguntas frequentes|página de Contato/);
    assert.doesNotMatch(degradada.json.resposta, /limite|teto|modelo|provedor|cota|ragmotor|base|FAQ/i);
    for (const link of degradada.json.links) {
      assert.doesNotMatch(`${link.name} ${link.address}`, /limite|teto|modelo|provedor|cota|ragmotor/i);
    }
    const links = Object.fromEntries(degradada.json.links.map((l) => [l.address, l.name]));
    assert.ok(links['/faq']);
    assert.ok(links['/contato']);
    assert.ok(degradada.json.segmentos.some((s) => s.tipo === 'link' && s.url === '/faq'));
    assert.ok(degradada.json.segmentos.some((s) => s.tipo === 'link' && s.url === '/contato'));
    assert.equal(contarRespostasModeloDiaria(amb.db, { agora: amb.agora() }), 1);
    assert.equal(
      amb.db.prepare("SELECT COUNT(*) AS n FROM chat_logs WHERE resultado = 'teto_diario'").get().n,
      1,
    );

    // Resposta direta continua funcionando no teto e não consome o teto.
    const diretaNoTeto = await c.postJson('/chat', { _csrf: token, mensagem: 'O que é o AideHandle?' });
    assert.equal(diretaNoTeto.status, 200);
    assert.equal(diretaNoTeto.json.fonte, 'direct');
    assert.equal(diretaNoTeto.json.sem_base, false);
    assert.match(diretaNoTeto.json.resposta, /O AideHandle é a plataforma que dá um contato próprio ao seu assistente/);
    assert.equal(modelo.estado.chamadas.length, 1);
    assert.equal(contarRespostasModeloDiaria(amb.db, { agora: amb.agora() }), 1);

    // No dia seguinte o teto reinicia.
    amb.avancar(24 * 3600 * 1000);
    const outroDia = await c.postJson('/chat', { _csrf: token, mensagem: 'Quero um resumo criativo sobre robótica marciana' });
    assert.equal(outroDia.status, 200);
    assert.equal(outroDia.json.fonte, 'model');
    assert.equal(modelo.estado.chamadas.length, 2);
    assert.equal(contarRespostasModeloDiaria(amb.db, { agora: amb.agora() }), 1);
  } finally {
    await amb.fechar();
    await modelo.fechar();
  }
});

test('AB-043: página de tema do FAQ fica só com breadcrumb maior, sem cabeçalho e textos extras', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const r = await c.get('/faq?categoria=seguranca');
    assert.equal(r.status, 200);
    const main = extrairMain(r.texto);
    assert.match(main, /<nav class="faq-migalha"[^>]*>[\s\S]*?← Início do FAQ[\s\S]*?Segurança/);
    assert.doesNotMatch(main, /faq-categoria-cabecalho|perguntas no total/);
    assert.doesNotMatch(main, /<h2>Segurança<\/h2>/);
    assert.doesNotMatch(main, /Canal seguro, permissões, privacidade e confiança\./);
    assert.match(main, /Criptografia/);
    assert.match(main, /Chaves e permissões/);
    assert.equal((main.match(/class="faq-grupo"/g) || []).length >= 1, true);

    const sub = await c.get('/faq?categoria=seguranca&subcategoria=Criptografia');
    assert.equal(sub.status, 200);
    const mainSub = extrairMain(sub.texto);
    assert.match(mainSub, /<nav class="faq-migalha"[^>]*>[\s\S]*?Criptografia/);
    assert.doesNotMatch(mainSub, /faq-categoria-cabecalho|perguntas no total/);
    assert.match(mainSub, /O que é criptografia\?/);

    const css = fs.readFileSync(new URL('../src/public/styles.css', import.meta.url), 'utf8');
    const bloco = css.match(/\.faq-migalha\{[^}]*\}/);
    assert.ok(bloco);
    const tamanho = Number((bloco[0].match(/font-size:(\d+(?:\.\d+)?)px/) || [])[1]);
    assert.ok(tamanho >= 15 && tamanho <= 18, `breadcrumb com fonte um pouco maior: ${tamanho}px`);
  } finally {
    await amb.fechar();
  }
});

test('AB-043: destaque da home não se repete nas publicações recentes nem no card de recentes', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const r = await c.get('/');
    assert.equal(r.status, 200);
    const destaques = amb.db
      .prepare("SELECT titulo FROM artigos WHERE status = 'publicado' AND destaque = 1 ORDER BY publicado_em DESC")
      .all()
      .map((a) => a.titulo);
    assert.ok(destaques.length >= 1);
    const titulosRecentes = amb.db
      .prepare("SELECT titulo FROM artigos WHERE status = 'publicado' AND destaque = 0 ORDER BY publicado_em DESC")
      .all()
      .map((a) => a.titulo);
    assert.ok(titulosRecentes.length >= 1);

    const html = r.texto;
    const iPrincipal = html.indexOf('<h2 class="sec titulo-secao">Publicações Recentes</h2>');
    const iAside = html.indexOf('<aside class="side"', iPrincipal);
    assert.ok(iPrincipal > 0 && iAside > iPrincipal);
    const blocoRecentes = html.slice(iPrincipal, iAside);
    for (const titulo of destaques) {
      assert.ok(!blocoRecentes.includes(titulo), `destaque repetido nas publicações recentes: ${titulo}`);
    }
    assert.ok(blocoRecentes.includes(titulosRecentes[0]));

    const iCard = html.indexOf('data-card="recentes"');
    const iProximoCard = html.indexOf('class="sidecard"', iCard + 1);
    assert.ok(iCard > 0 && iProximoCard > iCard);
    const blocoSidebarRecentes = html.slice(iCard, iProximoCard);
    for (const titulo of destaques) {
      assert.ok(!blocoSidebarRecentes.includes(titulo), `destaque repetido no card de recentes: ${titulo}`);
    }
    assert.ok(blocoSidebarRecentes.includes(titulosRecentes[0]));
  } finally {
    await amb.fechar();
  }
});

test('AB-043: seleção de perguntas do FAQ continua estável com a versão da base', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const grupos = listarFaqPublico(amb.db, { destino: 'blog', site: 'blog' });
    assert.equal(grupos.flatMap((g) => g.perguntas).length, 108);
  } finally {
    await amb.fechar();
  }
});
