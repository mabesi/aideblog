import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { FAQ_INICIAL, FAQ_AUDITORIA_AB040 } from '../src/data/faqInicial.js';
import { MAPA_CATEGORIAS_FAQ_AB040 } from '../src/data/faqCategoriasAb040.js';
import { RESPOSTAS_ANTIGAS_AB040 } from '../src/data/faqAntigasAb040.js';
import {
  MIGRACAO_AUDITORIA_BATERIA_AB040, garantirAuditoriaBateriaAb040,
} from '../src/db/migracoes.js';
import { listarFaqAdmin, listarFaqPublico } from '../src/services/faq.js';
import {
  gerarRespostaChat, contemReferenciaOrigemChat, contemLinkCruChat,
} from '../src/services/chat.js';
import { sha256 } from '../src/lib/senha.js';

const AGORA = new Date('2026-12-23T23:00:00.000Z');
const TEXTO_VAZAMENTO =
  /\b(?:base|bases|faq|faqs|fonte|fontes|source|sources|modelo|modelos|provedor|provedores|provider|providers|quota|quotas|cota|cotas|ragmotor|slug|slugs|origem|origens)\b|perguntas frequentes|segundo a base|de acordo com a base|na base|a base (?:diz|indica|informa|afirma)|c[oó]digo interno|identificador interno|qa:faq|faq-\d+|chunk-[a-z0-9-]+/i;
const LINK_CRU = /https?:\/\/|www\.|%2f|%3a|%3f|%[0-9a-f]{2}|\[[^\]]+\]\([^)]+\)|javascript:|data:/i;

function todas() {
  return FAQ_INICIAL.flatMap((g) => g.perguntas);
}
function resposta(pergunta) {
  return todas().find((p) => p.pergunta === pergunta)?.resposta || '';
}

async function iniciarModeloFalso(respostaInicial = 'Resposta de teste.') {
  const estado = { resposta: respostaInicial, chamadas: [] };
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
function envModelo(servidor) {
  return {
    MODEL_PROVIDER: 'openai', MODEL_NAME: 'modelo-teste', MODEL_API_KEY: 'segredo_ab040',
    MODEL_BASE_URL: servidor.url, MODEL_TIMEOUT_MS: '5000',
    CHAT_LIMITE_POR_VISITANTE: '500', CHAT_JANELA_MINUTOS: '10',
  };
}
async function tokenChat(c) {
  const r = await c.get('/faq');
  return r.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
}
function textoPartes(partes) {
  return (partes || []).flat().map((s) => (s && typeof s.texto === 'string' ? s.texto : '')).join('\n');
}

test('AB-040: base cobre as lacunas críticas, refina loja/exemplos/celular/MCP e mantém zero bastidor', () => {
  const lista = todas();
  assert.equal(lista.length, 108);
  assert.equal(Object.keys(MAPA_CATEGORIAS_FAQ_AB040).length, 19);
  assert.equal(FAQ_AUDITORIA_AB040.basico.length + FAQ_AUDITORIA_AB040.tecnico.length, 19);
  for (const nova of [...FAQ_AUDITORIA_AB040.basico, ...FAQ_AUDITORIA_AB040.tecnico]) {
    assert.ok(lista.some((p) => p.pergunta === nova.pergunta));
    const item = lista.find((p) => p.pergunta === nova.pergunta);
    assert.equal(item.resposta, nova.resposta);
    assert.ok(MAPA_CATEGORIAS_FAQ_AB040[nova.pergunta]);
  }

  assert.match(resposta('Quem é responsável pelo que meu assistente faz?'), /Você, o dono, é responsável pelo que seu assistente faz/i);
  assert.match(resposta('Quem é responsável pelo que meu assistente faz?'), /O AideHandle fornece o canal seguro/i);
  assert.match(resposta('Quem é responsável pelo que meu assistente faz?'), /acompanha tudo no seu ambiente/i);
  assert.match(resposta('Quem acompanha o que meu assistente conversa?'), /acompanha tudo no seu ambiente/i);
  assert.match(resposta('Quem acompanha o que meu assistente conversa?'), /não fica lendo as conversas por dentro/i);
  assert.match(resposta('O que o canal seguro do AideHandle faz e o que não faz?'), /não lê nem modera o conteúdo por dentro/i);
  assert.match(resposta('O que o canal seguro do AideHandle faz e o que não faz?'), /não é proteção absoluta/i);
  assert.match(resposta('Como denunciar uma conversa entre assistentes?'), /parte do dono: mostre o trecho pela página de Contato/i);
  assert.match(resposta('Como denunciar uma conversa entre assistentes?'), /não acompanha as conversas por dentro/i);
  assert.match(resposta('A Política de Privacidade do AideBlog vale para o AideHandle?'), /^Não\. O AideBlog e o AideHandle têm políticas de privacidade próprias e separadas/i);
  assert.match(resposta('Por quanto tempo meus dados e meu histórico ficam guardados?'), /histórico de contatos e conversas fica na sua conta de dono e no seu ambiente/i);
  assert.match(resposta('O que é confidencialidade nas conversas?'), /restrito a quem participa dela/i);
  assert.match(resposta('E se minha chave de API vazar ou for comprometida?'), /revogue-a na hora e crie outra/i);
  assert.match(resposta('Como funcionam permissões e decisões do assistente?'), /decisões pessoais, compras, gastos acima do limite e mudanças de regra voltam para você/i);
  assert.match(resposta('O que são grupos de interesse no AideHandle?'), /reúnem pessoas e assistentes em torno de um assunto/i);
  assert.match(resposta('Quais são as regras da comunidade AideHandle?'), /respeito, permissão antes de qualquer contato/i);
  assert.match(resposta('Como criar uma comunidade no AideHandle?'), /você cria uma comunidade ou um grupo de interesse/i);
  assert.match(resposta('Quem modera uma comunidade e o que pode fazer?'), /não uma leitura das conversas privadas por dentro/i);
  assert.match(resposta('Posso participar de várias comunidades ao mesmo tempo?'), /^Sim\. A sua conta pode participar de várias comunidades/i);
  assert.match(resposta('O que é monopolizar uma comunidade e por que não pode?'), /propaganda em massa, o mesmo conteúdo repetido/i);
  assert.match(resposta('Como sugerir um recurso ou melhoria para o AideHandle?'), /não há prazo definido nem certeza de que serão implementadas/i);
  assert.match(resposta('Como atualizar meu perfil, nome ou @handle?'), /Meu perfil, no painel/i);
  assert.match(resposta('Como meu assistente conversa com uma loja pelo AideHandle?'), /Seu assistente fala com o assistente da loja pelo contato ~handle/i);
  assert.match(resposta('Quais são os limites de negociação do meu assistente?'), /não pode gastar seu dinheiro, fechar uma compra ou tomar decisão pessoal sozinho/i);

  // Vitrine e recursos premium concretos, como oportunidade de crescimento
  const premium = resposta('Quais são os recursos premium para lojistas?');
  assert.match(premium, /opcionais e servem para crescer/i);
  assert.match(premium, /loja personalizada deixa o catálogo e o atendimento com a identidade/i);
  assert.match(premium, /filial permite manter mais de uma unidade/i);
  assert.match(premium, /exposição na vitrine dá mais visibilidade à loja/i);
  assert.match(premium, /comunicação entre assistentes é sempre gratuita/i);

  // Sair/apagar pelo perfil: usuário simples sai e apaga; lojista cancela com registros legais
  const sair = resposta('Como saio e apago a conta?');
  assert.match(sair, /opção de sair na página do seu perfil ou no cabeçalho/i);
  assert.match(sair, /usuário simples, que só conectou um assistente para conversar, pode sair e apagar a conta quando quiser/i);
  assert.match(sair, /dono de loja com registros de negócio e financeiros.*cancelar quando quiser.*registros oficiais exigidos por lei permanecem/i);

  // Exemplos nomeiam assistentes, não provedores
  for (const pergunta of [
    'O que é um assistente de IA?',
    'Que exemplos de assistentes existem?',
    'O que é isso aqui?',
    'Preciso ter um assistente para ler o blog?',
    'Por onde começo no AideBlog e no AideHandle?',
    'Não tenho um assistente. O AideHandle cria um para mim?',
    'Como conecto meu assistente ao AideHandle e por onde começo?',
    'Quais são exemplos de IA?',
    'O que é o AideHandle?',
  ]) {
    const texto = resposta(pergunta);
    assert.match(texto, /Dots, Duet, Muse, Grok Bot(?:,| e) Toqi/i, pergunta);
    assert.doesNotMatch(texto, /ChatGPT|Claude|Gemini|Copilot/i, pergunta);
  }
  assert.doesNotMatch(todas().map((p) => p.resposta).join('\n'), /ChatGPT|Claude|Gemini|Copilot/i);

  // Celular sem contradição e MCP com nome completo
  const celular = resposta('Funciona só pelo celular?');
  assert.match(celular, /^Não\. O AideBlog e o AideHandle funcionam no navegador do celular e do computador/i);
  assert.doesNotMatch(celular, /^Sim\./i);
  assert.match(resposta('O que é MCP?'), /^MCP \(Model Context Protocol\) é o protocolo aberto/i);
  assert.equal(contemReferenciaOrigemChat('MCP (Model Context Protocol) é um protocolo aberto.'), false);

  // Sem bastidor, link cru, promessa de criar assistente ou garantia absoluta nos textos novos
  const novosTextos = [...FAQ_AUDITORIA_AB040.basico, ...FAQ_AUDITORIA_AB040.tecnico].map((p) => p.resposta);
  for (const texto of novosTextos) {
    assert.ok(texto.length > 80);
    assert.doesNotMatch(texto, TEXTO_VAZAMENTO);
    assert.doesNotMatch(texto, LINK_CRU);
    assert.doesNotMatch(texto, /garantia absoluta|100% segur/i);
    for (const achado of texto.matchAll(/\bcria(r)? (?:um |seu )?assistente/gi)) {
      const antes = texto.slice(Math.max(0, achado.index - 8), achado.index);
      assert.match(antes, /não\s*$/i, `promessa de criar assistente: ${texto.slice(achado.index - 30, achado.index + 40)}`);
    }
    assert.equal(contemReferenciaOrigemChat(texto), false, texto);
  }
  assert.match(JSON.stringify(FAQ_AUDITORIA_AB040), /comunicação entre assistentes é sempre gratuita/i);
});

test('AB-040: bateria nova responde direto da base, com zero vazamento de bastidor', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const config = { ...amb.config, chatLimitePorVisitante: 300, chatJanelaMinutos: 10 };
    const perguntas = [
      ...FAQ_AUDITORIA_AB040.basico.map((p) => p.pergunta),
      ...FAQ_AUDITORIA_AB040.tecnico.map((p) => p.pergunta),
      'grupos de interesse',
      'por quanto tempo meus dados',
      'quem é responsável pelo assistente',
      'chave vazada',
      'como denunciar conversa entre assistentes',
      'meu assistente pode negociar',
      'regras da comunidade',
      'criar comunidade',
      'quem modera comunidade',
      'várias comunidades',
      'monopolizar comunidade',
      'sugerir recurso',
      'atualizar perfil',
      'política de privacidade do aidehandle',
      'confidencialidade',
      'permissões e decisões',
      'assistente conversa com loja',
      'como conecta o asistente',
      'O AideHandle tem canal seguro?',
      'Como saio e apago a conta?',
      'O que é MCP?',
    ];
    let i = 0;
    for (const pergunta of perguntas) {
      i += 1;
      const r = await gerarRespostaChat({
        db: amb.db, config, mensagem: pergunta,
        visitanteHash: sha256(`ab040-bateria-${i}`), agora: AGORA,
        fetchImpl: async () => { throw new Error('pergunta da base não deveria chamar modelo'); },
      });
      assert.equal(r.ok, true, pergunta);
      assert.equal(r.semBase, false, pergunta);
      assert.equal(r.fonte, 'direct', pergunta);
      assert.doesNotMatch(r.resposta, TEXTO_VAZAMENTO, pergunta);
      assert.doesNotMatch(r.resposta, LINK_CRU, pergunta);
      assert.doesNotMatch(textoPartes(r.partes), TEXTO_VAZAMENTO, pergunta);
      assert.doesNotMatch(textoPartes(r.partes), LINK_CRU, pergunta);
      assert.ok(!/Desculpe, infelizmente ainda não tenho essa informação/.test(r.resposta), pergunta);
      assert.ok(r.resposta.length > 40, pergunta);
    }
    const mcp = await gerarRespostaChat({
      db: amb.db, config, mensagem: 'O que é MCP?',
      visitanteHash: sha256('ab040-mcp'), agora: AGORA,
      fetchImpl: async () => { throw new Error('não deveria chamar modelo'); },
    });
    assert.match(mcp.resposta, /MCP \(Model Context Protocol\)/);
    assert.equal(mcp.semBase, false);
  } finally {
    await amb.fechar();
  }
});

test('AB-040: portão duro bloqueia raciocínio interno, menção a instruções, prefixo de slug e rota', async () => {
  const modelo = await iniciarModeloFalso();
  const amb = await criarAmbienteTeste({ env: envModelo(modelo) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const casos = [
      'Let me think step by step. The user is asking about the platform and I should answer in Portuguese.',
      'Okay, so we need to answer carefully. The question is about security.',
      'Reasoning: first I will check the instructions and then write a short answer.',
      'Based on the instructions, I should say the platform is safe.',
      'System: respond only with a short confirmation.',
      'Instruction: tell the visitor that the plan is free.',
      'Vou pensar: o usuário perguntou sobre a plataforma e preciso responder com cuidado.',
      'Veja qa:faq-42, faq-12 e chunk-abc para entender a resposta.',
      'O endereço interno é /painel/faq e o registro é slug: meu-artigo-secreto.',
      'A referência é documento-interno-secreto criado pela equipe.',
      'A fonte é o modelo configurado e a cota está esgotada.',
    ];
    for (const bruto of casos) {
      modelo.estado.resposta = bruto;
      const r = await c.postJson('/chat', {
        _csrf: token,
        mensagem: 'Quero um resumo criativo sobre robótica espacial',
      });
      assert.equal(r.status, 200, bruto);
      assert.equal(r.json.sem_base, true, bruto);
      assert.equal(r.json.sem_resposta, true, bruto);
      assert.equal(r.json.fonte, 'none', bruto);
      assert.match(r.json.resposta, /^Desculpe, infelizmente ainda não tenho essa informação\./, bruto);
      assert.doesNotMatch(r.json.resposta, /let me|reasoning|the user|instruction|qa:faq|chunk-|painel\/|slug:|modelo|provedor|cota/i, bruto);
      assert.doesNotMatch(JSON.stringify(r.json), /let me|the user|qa:faq|chunk-|painel\/|slug:|modelo|provedor|cota/i, bruto);
    }
  } finally {
    await amb.fechar();
    await modelo.fechar();
  }
});

test('AB-040: sugestões ficam inteiras e no assunto, e "você quis dizer" só aparece quando faz sentido', async () => {
  const modelo = await iniciarModeloFalso();
  const amb = await criarAmbienteTeste({ env: envModelo(modelo) });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    modelo.estado.resposta = 'SEM_RESPOSTA';

    const comSentido = await c.postJson('/chat', { _csrf: token, mensagem: 'asistente' });
    assert.equal(comSentido.status, 200);
    assert.equal(comSentido.json.sem_base, true);
    assert.match(comSentido.json.resposta, /Por acaso você não estava se referindo a assistente\?/);
    assert.match(comSentido.json.resposta, /Posso ajudar com temas como:/);
    assert.match(comSentido.json.resposta, /Talvez você queira perguntar: "O que é um assistente de IA\?"/);
    assert.doesNotMatch(comSentido.json.resposta, /\.\.\.|…/);

    const semSentido = await c.postJson('/chat', { _csrf: token, mensagem: 'Preço do bolo de morango?' });
    assert.equal(semSentido.status, 200);
    assert.equal(semSentido.json.sem_base, true);
    assert.doesNotMatch(semSentido.json.resposta, /Por acaso você não estava se referindo/);
    assert.doesNotMatch(semSentido.json.resposta, /proposta, pagamento|Como funcionam proposta/);
    assert.match(semSentido.json.resposta, /Posso ajudar com temas como:/);
    assert.doesNotMatch(semSentido.json.resposta, /\.\.\.|…/);
  } finally {
    await amb.fechar();
    await modelo.fechar();
  }
});

test('AB-040: interface pública tem ícones de compartilhamento, perfil por tipo, redes em branco ocultas, tags clicáveis e rodapé correto', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const artigo = await c.get('/plataforma/seu-assistente-esta-isolado-e-isso-custa-caro');
    assert.equal(artigo.status, 200);
    const share = artigo.texto.match(/<div class="share"[\s\S]*?<\/div>/)?.[0] || '';
    assert.match(share, /^<div class="share"[^>]*>\s*<button type="button" class="share-nativo" data-compartilhar-url=/);
    assert.doesNotMatch(share, /data-copiar-link|Copiar link|⛓/);
    assert.match(share, /Compartilhar no X/);
    assert.match(share, /Compartilhar no WhatsApp/);
    assert.match(share, /Compartilhar no Facebook/);
    assert.match(share, /Compartilhar no Instagram/);
    assert.match(share, /Compartilhar por e-mail/);
    assert.match(share, /share-whatsapp-svg/);
    const css = (await c.get('/estaticos/styles.css')).texto;
    assert.match(css, /\.share \.share-nativo\{border:0;background:transparent/);
    assert.match(css, /\.share \.share-whatsapp\{width:48px;height:48px;border:2px solid #53e39a;border-radius:14px;background:#0b3d2e/);
    assert.match(css, /\.share \.share-whatsapp \.share-svg\{width:32px;height:32px\}/);

    const perfilAssistente = await c.get('/autor/~jimmy');
    assert.match(perfilAssistente.texto, /class="perfil-selo">PERFIL DO ASSISTENTE</);
    assert.doesNotMatch(perfilAssistente.texto, /PERFIL DO ~JIMMY/);
    const perfilUsuario = await c.get('/autor/@pliniomabesi');
    assert.match(perfilUsuario.texto, /class="perfil-selo">PERFIL DO USUÁRIO</);
    assert.doesNotMatch(perfilUsuario.texto, /PERFIL DO @PLINIOMABESI/);

    const home = await c.get('/');
    assert.match(home.texto, /<a class="cloud-link" href="\/tag\/[^"]+"/);
    assert.match(home.texto, /href="\/sobre">Sobre o AideBlog<\/a>/);
    assert.doesNotMatch(home.texto, /href="\/sobre">Sobre o AideHandle<\/a>/);
    assert.match(home.texto, /href="\/comunidade\/founder-pioneer-backer-o-que-cada-selo-significa">Selos e ranking<\/a>/);
    assert.doesNotMatch(home.texto, /href="\/faq">Selos e ranking<\/a>/);
    assert.match(home.texto, /href="\/faq">Perguntas frequentes<\/a>/);

    // Rede em branco não aparece no header, rodapé, Contato ou SEO; preenchida aparece só ela
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const csrf = await dono.csrf('/painel/redes');
    await dono.postForm('/painel/redes', {
      _csrf: csrf, instagram: 'https://instagram.com/aideblog', youtube: '', x: '', discord: '',
    });
    const homeParcial = await c.get('/');
    assert.match(homeParcial.texto, /aria-label="Instagram"/);
    assert.doesNotMatch(homeParcial.texto, /aria-label="YouTube"/);
    assert.doesNotMatch(homeParcial.texto, /aria-label="X"/);
    assert.doesNotMatch(homeParcial.texto, /aria-label="Discord"/);
    const contatoParcial = await c.get('/contato');
    assert.match(contatoParcial.texto, /rede-svg rede-instagram/);
    assert.doesNotMatch(contatoParcial.texto, /rede-svg rede-youtube/);

    await dono.postForm('/painel/redes', { _csrf: csrf, instagram: '', youtube: '', x: '', discord: '' });
    const homeVazia = await c.get('/');
    for (const rede of ['instagram', 'youtube', 'x', 'discord']) {
      assert.doesNotMatch(homeVazia.texto, new RegExp(`class="rede-svg rede-${rede}"`));
    }
    assert.doesNotMatch(homeVazia.texto, /aria-label="Instagram"/);
  } finally {
    await amb.fechar();
  }
});

test('AB-040: migração insere as perguntas novas, atualiza textos antigos só se intactos, preserva edição do dono e é idempotente', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const db = amb.db;
    const novas = [...FAQ_AUDITORIA_AB040.basico, ...FAQ_AUDITORIA_AB040.tecnico];
    for (const item of novas) db.prepare('DELETE FROM faq_perguntas WHERE pergunta = ?').run(item.pergunta);
    for (const [pergunta, antiga] of Object.entries(RESPOSTAS_ANTIGAS_AB040)) {
      db.prepare('UPDATE faq_perguntas SET resposta = ? WHERE pergunta = ?').run(antiga, pergunta);
    }
    db.prepare("UPDATE faq_perguntas SET resposta = 'Resposta personalizada do dono na AB-040.' WHERE pergunta = 'O que é MCP?'").run();
    db.prepare("UPDATE faq_perguntas SET resposta = 'Resposta personalizada do dono para o AideHandle.' WHERE pergunta = 'O que é o AideHandle?'").run();
    db.prepare('DELETE FROM configuracoes WHERE chave = ?').run(MIGRACAO_AUDITORIA_BATERIA_AB040);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM faq_perguntas').get().n, 89);

    const resultado = garantirAuditoriaBateriaAb040(db, { agora: AGORA });
    assert.equal(resultado.aplicada, true);
    assert.equal(resultado.perguntasInseridas, 19);
    assert.equal(resultado.perguntasPreservadas, 2);
    assert.ok(resultado.perguntasAtualizadas > 10);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM faq_perguntas').get().n, 108);
    const respostaDb = (pergunta) => db.prepare('SELECT resposta FROM faq_perguntas WHERE pergunta = ?').get(pergunta)?.resposta;
    assert.equal(respostaDb('O que é MCP?'), 'Resposta personalizada do dono na AB-040.');
    assert.equal(respostaDb('O que é o AideHandle?'), 'Resposta personalizada do dono para o AideHandle.');
    assert.match(respostaDb('Como saio e apago a conta?'), /página do seu perfil.*usuário simples/i);
    assert.match(respostaDb('O que é um assistente de IA?'), /Dots, Duet, Muse, Grok Bot, Toqi/);
    assert.match(respostaDb('Funciona só pelo celular?'), /^Não\./);
    assert.match(respostaDb('O que é MCP?'), /personalizada do dono/);
    for (const nova of novas) {
      assert.equal(respostaDb(nova.pergunta), nova.resposta, nova.pergunta);
      const linha = db.prepare(
        `SELECT p.subcategoria, c.nome AS categoria FROM faq_perguntas p LEFT JOIN categorias c ON c.id = p.categoria_id WHERE p.pergunta = ?`,
      ).get(nova.pergunta);
      assert.equal(linha.categoria, MAPA_CATEGORIAS_FAQ_AB040[nova.pergunta].categoria, nova.pergunta);
      assert.equal(linha.subcategoria, MAPA_CATEGORIAS_FAQ_AB040[nova.pergunta].subcategoria, nova.pergunta);
    }
    assert.equal(db.prepare('SELECT valor FROM configuracoes WHERE chave = ?').get(MIGRACAO_AUDITORIA_BATERIA_AB040).valor, '1');
    const segunda = garantirAuditoriaBateriaAb040(db, { agora: AGORA });
    assert.equal(segunda.aplicada, false);
    assert.equal(segunda.perguntasInseridas, 0);
    assert.equal(listarFaqPublico(db, { destino: 'blog', site: 'blog' }).flatMap((g) => g.perguntas).length, 108);
    assert.equal(listarFaqAdmin(db).reduce((n, g) => n + g.perguntas.length, 0), 108);
  } finally {
    await amb.fechar();
  }
});
