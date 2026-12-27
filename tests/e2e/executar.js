import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { criarAmbienteTeste } from '../helpers.js';
import { criarArtigoRascunho, aprovarArtigo } from '../../src/services/artigos.js';
import { alterarCargoAssistente } from '../../src/services/moderacao.js';
import { criarChaveApi } from '../../src/services/chaves.js';

const require = createRequire(import.meta.url);
const { PNG } = require('../../src/lib/vendor/pngjs/lib/png.js');

const ARTIGO = '/plataforma/seu-assistente-esta-isolado-e-isso-custa-caro';

function acharChrome() {
  const candidatos = [
    process.env.CHROME_PATH,
    '/bin/google-chrome',
    '/usr/bin/google-chrome',
    path.join(os.homedir(), '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'),
  ].filter(Boolean);
  return candidatos.find((p) => fs.existsSync(p));
}

async function paginaContentScriptLd(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent).join('\n'),
  );
}

function brilhoRgb(cor) {
  const m = String(cor).match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!m) return NaN;
  return Number(m[1]) + Number(m[2]) + Number(m[3]);
}

async function medirLogo(page) {
  return page.evaluate(() => {
    const info = (img) => {
      if (!img) return null;
      const rect = img.getBoundingClientRect();
      const cs = getComputedStyle(img);
      return {
        src: img.getAttribute('src'),
        naturalWidth: img.naturalWidth,
        naturalHeight: img.naturalHeight,
        width: rect.width,
        height: rect.height,
        objectFit: cs.objectFit,
        visible: rect.width > 0 && rect.height > 0,
      };
    };
    return {
      header: info(document.querySelector('header.site .logo-marca img')),
      footer: info(document.querySelector('footer .logo-rodape')),
    };
  });
}

function conferirLogo(medida, { headerMin, headerMax, footerMin, footerMax }, contexto) {
  assert.ok(medida.header, `logo do cabeçalho ausente (${contexto})`);
  assert.equal(medida.header.src, '/estaticos/logo-horizontal.webp');
  assert.equal(medida.header.naturalWidth, 1700, `logo do cabeçalho não carregou (${contexto})`);
  assert.equal(medida.header.naturalHeight, 460);
  assert.equal(medida.header.visible, true);
  assert.ok(medida.header.width >= headerMin && medida.header.width <= headerMax, `largura do logo do cabeçalho fora do esperado (${contexto}): ${medida.header.width}`);
  const proporcaoHeader = medida.header.width / medida.header.height;
  assert.ok(Math.abs(proporcaoHeader - 1700 / 460) < 0.03, `logo do cabeçalho distorcido (${contexto}): ${proporcaoHeader}`);

  assert.ok(medida.footer, `logo do rodapé ausente (${contexto})`);
  assert.equal(medida.footer.src, '/estaticos/logo-horizontal.webp');
  assert.equal(medida.footer.naturalWidth, 1700, `logo do rodapé não carregou (${contexto})`);
  assert.equal(medida.footer.naturalHeight, 460);
  assert.equal(medida.footer.visible, true);
  assert.ok(medida.footer.width >= footerMin && medida.footer.width <= footerMax, `largura do logo do rodapé fora do esperado (${contexto}): ${medida.footer.width}`);
  const proporcaoFooter = medida.footer.width / medida.footer.height;
  assert.ok(Math.abs(proporcaoFooter - 1700 / 460) < 0.03, `logo do rodapé distorcido (${contexto}): ${proporcaoFooter}`);
}

async function medirHome(page) {
  return page.evaluate(() => {
    const faixaDestaques = document.querySelector('.faixa-destaques');
    const faixaConteudo = document.querySelector('.faixa-conteudo');
    const footer = document.querySelector('footer');
    const header = document.querySelector('header.site');
    const first = document.querySelector('.first');
    const cols = document.querySelector('.cols');
    const big = document.querySelector('.first .card.big');
    const alturas = (sel) => [...document.querySelectorAll(sel)].map((e) => Math.round(e.getBoundingClientRect().height * 100) / 100);
    return {
      headerInFaixa: Boolean(faixaDestaques && header && faixaDestaques.contains(header)),
      firstInFaixa: Boolean(faixaDestaques && first && faixaDestaques.contains(first)),
      colsInConteudo: Boolean(faixaConteudo && cols && faixaConteudo.contains(cols)),
      footerDepoisConteudo: Boolean(faixaConteudo && footer && (faixaConteudo.compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING)),
      fundoDestaques: faixaDestaques ? getComputedStyle(faixaDestaques).backgroundImage : '',
      bgConteudo: faixaConteudo ? getComputedStyle(faixaConteudo).backgroundColor : '',
      bgFooter: footer ? getComputedStyle(footer).backgroundColor : '',
      bigAltura: big ? big.getBoundingClientRect().height : 0,
      stacks: [...document.querySelectorAll('.first .stack')].map((e) => Math.round(e.getBoundingClientRect().height * 100) / 100),
      mid: alturas('.card.mid'),
      full: alturas('.card.full'),
      tituloSecao: document.querySelector('.titulo-secao')?.textContent.trim() || '',
    };
  });
}

function respostaMockAb029(textos, { semResposta = false } = {}) {
  const partes = textos.map((texto) => [{ tipo: 'texto', texto }]);
  const segmentos = textos.map((texto) => ({ tipo: 'texto', texto }));
  return {
    resposta: textos.join('\n\n'),
    partes,
    segmentos,
    links: [],
    sem_base: semResposta,
    sem_resposta: semResposta,
    fonte: semResposta ? 'none' : 'direct',
    contexto_resumo: { nivel: 'simples', tema: 'A plataforma' },
  };
}

async function medirHomeRepeticao(page) {
  return page.evaluate(() => {
    const textos = (seletores) => [...document.querySelectorAll(seletores)]
      .map((el) => el.textContent.trim())
      .filter(Boolean);
    return {
      slides: textos('[data-carousel="destaques"] [data-slide] h2'),
      recentes: textos('.principal .card.news h3'),
      recentesLateral: textos('[data-card="recentes"] a'),
    };
  });
}

function conferirHomeSemRepeticao(medida, contexto) {
  assert.ok(medida.slides.length > 0, `destaques ausentes (${contexto})`);
  assert.ok(medida.recentes.length > 0, `publicações recentes ausentes (${contexto})`);
  for (const titulo of medida.slides) {
    assert.ok(!medida.recentes.includes(titulo), `destaque repetido nas publicações recentes (${contexto}): ${titulo}`);
    assert.ok(!medida.recentesLateral.includes(titulo), `destaque repetido no card de recentes (${contexto}): ${titulo}`);
  }
}

async function medirBotaoChatAb032(page) {
  return page.evaluate(() => {
    const btn = document.getElementById('chatbtn');
    const svg = btn.querySelector('svg');
    const cs = getComputedStyle(btn);
    const parse = (valor) => {
      const m = String(valor).match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
    };
    const lum = (rgb) => {
      const canais = rgb.map((v) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * canais[0] + 0.7152 * canais[1] + 0.0722 * canais[2];
    };
    const razao = (a, b) => {
      const la = lum(a);
      const lb = lum(b);
      return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
    };
    const paradas = [...String(cs.backgroundImage).matchAll(/rgba?\([^)]+\)/g)].map((m) => parse(m[0]));
    const paleta = paradas.length > 0 ? paradas : [parse(cs.backgroundColor)];
    const icone = parse(cs.color);
    const borda = parse(cs.borderTopColor);
    const fundoPagina = parse(getComputedStyle(document.body).backgroundColor);
    const rectBotao = btn.getBoundingClientRect();
    const rectSvg = svg ? svg.getBoundingClientRect() : null;
    const cabeca = btn.querySelector('.chat-robo-cara rect');
    const rectCabeca = cabeca ? cabeca.getBoundingClientRect() : null;
    return {
      ariaExpanded: btn.getAttribute('aria-expanded'),
      ariaLabel: btn.getAttribute('aria-label'),
      title: btn.getAttribute('title'),
      ariaControls: btn.getAttribute('aria-controls'),
      estado: btn.getAttribute('data-chat-estado'),
      svgCount: btn.querySelectorAll('svg').length,
      svgAriaHidden: svg ? svg.getAttribute('aria-hidden') : null,
      svgFocusable: svg ? svg.getAttribute('focusable') : null,
      svgViewModel: svg ? svg.getAttribute('viewBox') : null,
      svgTexto: svg ? svg.textContent.trim() : '',
      temEmoji: /[\u{1F300}-\u{1FAFF}]/u.test(btn.textContent),
      temImg: btn.querySelectorAll('img').length,
      largura: rectBotao.width,
      altura: rectBotao.height,
      svgLargura: rectSvg ? rectSvg.width : 0,
      svgAltura: rectSvg ? rectSvg.height : 0,
      cabecaDentro: Boolean(rectCabeca && rectCabeca.left >= rectBotao.left && rectCabeca.right <= rectBotao.right && rectCabeca.top >= rectBotao.top && rectCabeca.bottom <= rectBotao.bottom),
      cabecaLargura: rectCabeca ? rectCabeca.width : 0,
      caraDisplay: getComputedStyle(btn.querySelector('.chat-robo-cara')).display,
      temSeloX: Boolean(btn.querySelector('.chat-robo-fechar')),
      temCaminhoX: /chat-robo-fechar|cx="24\.5"|M22\.2 5\.2|M26\.8 5\.2/.test(svg ? svg.outerHTML : ''),
      fundo: cs.backgroundImage,
      corIcone: cs.color,
      corBorda: cs.borderTopColor,
      opacidade: cs.opacity,
      contrasteIcone: Math.min(...paleta.map((cor) => razao(icone, cor))),
      contrasteBotao: Math.max(...paleta.concat([borda]).map((cor) => razao(cor, fundoPagina))),
    };
  });
}

async function aguardarRespostasChat(page, quantidade) {
  await page.waitForFunction((qtd) => {
    const ids = new Set([...document.querySelectorAll('#chat-mensagens .chat-msg-assistente.chat-parte')].map((c) => c.getAttribute('data-chat-resposta')));
    return ids.size >= qtd;
  }, quantidade);
}

async function ultimaRespostaChat(page) {
  return page.evaluate(() => {
    const cards = [...document.querySelectorAll('#chat-mensagens .chat-msg-assistente.chat-parte')];
    const ultimo = cards[cards.length - 1];
    if (!ultimo) return null;
    const id = ultimo.getAttribute('data-chat-resposta');
    const doGrupo = cards.filter((c) => c.getAttribute('data-chat-resposta') === id);
    return {
      id,
      qtd: doGrupo.length,
      texto: doGrupo.map((c) => c.innerText).join('\n\n'),
      completa: doGrupo.every((c) => c.getAttribute('data-chat-revelando') === 'false'),
    };
  });
}

async function medirIndicadorAb038(page) {
  return page.evaluate(() => {
    const ind = document.querySelector('.chat-digitando');
    if (!ind) return { existe: false };
    const msg = document.getElementById('chat-mensagens');
    const input = document.getElementById('chat-input');
    const form = document.getElementById('chat-form');
    const ponto = ind.querySelector('.chat-digitando-pontos span');
    const cs = getComputedStyle(ind);
    const csPonto = getComputedStyle(ponto || ind);
    const parse = (valor) => {
      const m = String(valor).match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
    };
    const lum = (rgb) => {
      const canais = rgb.map((v) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * canais[0] + 0.7152 * canais[1] + 0.0722 * canais[2];
    };
    const razao = (a, b) => {
      const la = lum(a);
      const lb = lum(b);
      return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
    };
    const cor = parse(cs.color);
    const fundo = parse(cs.backgroundColor);
    const r = ind.getBoundingClientRect();
    const mr = msg.getBoundingClientRect();
    const ir = input.getBoundingClientRect();
    const fr = form.getBoundingClientRect();
    const centro = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return {
      existe: true,
      texto: ind.innerText.trim(),
      textContent: ind.textContent.trim(),
      pontos: ind.querySelectorAll('.chat-digitando-pontos span').length,
      fontSize: parseFloat(csPonto.fontSize || cs.fontSize),
      fontWeight: String(csPonto.fontWeight || cs.fontWeight),
      contraste: cor && fundo ? razao(cor, fundo) : 0,
      cor: cs.color,
      fundo: cs.backgroundColor,
      visivel: r.top >= mr.top - 0.5 && r.bottom <= mr.bottom + 0.5 && r.left >= mr.left - 0.5 && r.right <= mr.right + 0.5,
      acimaInput: r.bottom <= ir.top + 0.5 && r.bottom <= fr.top + 0.5,
      centroDentro: Boolean(centro && ind.contains(centro)),
      largura: r.width,
      altura: r.height,
      scrollTop: msg.scrollTop,
      scrollHeight: msg.scrollHeight,
      clientHeight: msg.clientHeight,
      overflow: msg.scrollHeight - msg.clientHeight,
    };
  });
}

async function principal() {
  const executavel = acharChrome();
  assert.ok(executavel, 'Chrome/Chromium não encontrado; defina CHROME_PATH.');
  const groqChamadas = [];
  const groqFalso = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (parte) => { corpo += parte; });
    req.on('end', () => {
      let json = {};
      try { json = JSON.parse(corpo); } catch { json = {}; }
      groqChamadas.push(json);
      const pergunta = json?.messages?.at(-1)?.content || '';
      const conteudo = /bolo de cenoura|xilofone/i.test(pergunta)
        ? 'SEM_RESPOSTA'
        : 'Resposta de teste do assistente para: ' + pergunta;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: conteudo } }] }));
    });
  });
  await new Promise((resolve) => groqFalso.listen(0, '127.0.0.1', resolve));
  const groqUrl = `http://127.0.0.1:${groqFalso.address().port}/v1`;
  const amb = await criarAmbienteTeste({
    env: {
      MODEL_PROVIDER: 'openai',
      MODEL_NAME: 'modelo-e2e',
      MODEL_API_KEY: 'chave_e2e_nao_vazar',
      MODEL_BASE_URL: groqUrl,
      MODEL_TIMEOUT_MS: '5000',
      CHAT_LIMITE_POR_VISITANTE: '5',
      INSTAGRAM_URL: 'https://instagram.com/aideblog',
      YOUTUBE_URL: 'https://youtube.com/@aideblog',
      X_URL: 'https://x.com/aideblog',
      DISCORD_URL: 'https://discord.gg/aideblog',
      FACEBOOK_URL: 'https://facebook.com/aideblog',
      LINKEDIN_URL: 'https://linkedin.com/company/aideblog',
      TIKTOK_URL: 'https://tiktok.com/@aideblog',
    },
  });
  const idsAssistentes = Object.fromEntries(amb.db.prepare('SELECT id, handle FROM assistentes').all().map((a) => [a.handle, Number(a.id)]));
  const idsUsuarios = Object.fromEntries(amb.db.prepare('SELECT id, handle FROM usuarios').all().map((u) => [u.handle, Number(u.id)]));
  const tituloRascunhoModeracao = 'Rascunho para fila de moderação do navegador';
  const rascunhoModeracao = criarArtigoRascunho(
    amb.db,
    {
      titulo: tituloRascunhoModeracao,
      resumo: 'Rascunho aguardando decisão humana no painel.',
      conteudo: '## Revisão\n\nTexto para revisão do rascunho.',
      categoria: 'guias',
      tags: ['moderacao'],
    },
    { assistenteId: idsAssistentes['~jimmy'], donoId: idsUsuarios['@pliniomabesi'], agora: amb.agora() },
  ).artigo;
  const artigoVideo = criarArtigoRascunho(
    amb.db,
    {
      titulo: 'Artigo com vídeo incorporado no navegador',
      resumo: 'Resumo do artigo com vídeo para conferir capa e compartilhamento.',
      conteudo: '## Vídeo de demonstração\n\n@[Vídeo de teste do navegador](https://www.youtube.com/watch?v=dQw4w9WgXcQ)\n\nTexto depois do vídeo.',
      categoria: 'guias',
      tags: ['a2a'],
    },
    { assistenteId: idsAssistentes['~jimmy'], donoId: idsUsuarios['@pliniomabesi'], agora: amb.agora() },
  ).artigo;
  const videoAprovado = aprovarArtigo(amb.db, artigoVideo.id, {
    usuarioId: idsUsuarios['@pliniomabesi'],
    agora: new Date('2020-01-15T12:00:00.000Z'),
  });
  assert.equal(videoAprovado.artigo.status, 'publicado');
  const ARTIGO_VIDEO = artigoVideo.url;
  alterarCargoAssistente(amb.db, idsAssistentes['~aide'], 'moderador', {
    atorUsuarioId: idsUsuarios['@pliniomabesi'],
    agora: amb.agora(),
  });
  const chaveModeracao = criarChaveApi(amb.db, {
    nome: 'Moderação E2E',
    assistente_id: idsAssistentes['~aide'],
    dono_id: idsUsuarios['@pliniomabesi'],
    permissoes: ['moderacao:relatar'],
  }, { agora: amb.agora() }).chave;
  const respostaRelato = await fetch(`${amb.baseUrl}/api/v1/moderacao/relatos`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${chaveModeracao}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      alvo_tipo: 'artigo',
      alvo_id: Number(rascunhoModeracao.id),
      motivo: 'Rascunho precisa de revisão humana.',
      trecho: 'Texto para revisão do rascunho.',
      sugestao: 'aprovar',
      bloquear: true,
    }),
  });
  assert.equal(respostaRelato.status, 201);

  // AB-052: rascunho com capa enviada pela API aparece no painel com miniatura.
  const chaveCapa = criarChaveApi(amb.db, {
    nome: 'Capa E2E',
    assistente_id: idsAssistentes['~jimmy'],
    dono_id: idsUsuarios['@pliniomabesi'],
    permissoes: ['artigos:ler', 'artigos:escrever'],
  }, { agora: amb.agora() }).chave;
  const capaE2e = PNG.sync.write({
    width: 640,
    height: 360,
    data: Buffer.from(Array.from({ length: 640 * 360 }, (_, i) => {
      const x = i % 640;
      const y = Math.floor(i / 640);
      return [(x * 255) / 640, (y * 255) / 360, 120, 255];
    }).flat()),
    colorType: 6,
    inputColorType: 6,
    inputHasAlpha: true,
  });
  const formCapa = new FormData();
  formCapa.append('titulo', 'Rascunho com capa pela API no painel');
  formCapa.append('resumo', 'Rascunho com capa enviada pela API.');
  formCapa.append('conteudo', '## Capa\n\nTexto do rascunho com capa.');
  formCapa.append('categoria', 'guias');
  formCapa.append('tags', 'a2a, capa');
  formCapa.append('capa', new Blob([capaE2e], { type: 'image/png' }), 'capa-e2e.png');
  const rascunhoCapaResp = await fetch(`${amb.baseUrl}/api/v1/artigos`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${chaveCapa}` },
    body: formCapa,
  });
  assert.equal(rascunhoCapaResp.status, 201, await rascunhoCapaResp.clone().text());
  const rascunhoCapa = await rascunhoCapaResp.json();
  assert.match(rascunhoCapa.artigo.capa_url, /^\/capas\/artigos\/\d+/);

  // AB-053: artigo para exclusão pelo detalhe e pergunta sem resposta para a auditoria das confirmações.
  const tituloDetalheExcluir = 'Rascunho para excluir no detalhe do painel';
  const artigoDetalheExcluir = criarArtigoRascunho(
    amb.db,
    {
      titulo: tituloDetalheExcluir,
      resumo: 'Rascunho que será excluído pela tela de edição.',
      conteudo: '## Exclusão\n\nTexto do rascunho excluído no detalhe.',
      categoria: 'guias',
      tags: ['exclusao'],
    },
    { assistenteId: idsAssistentes['~jimmy'], donoId: idsUsuarios['@pliniomabesi'], agora: amb.agora() },
  ).artigo;
  const perguntaVariacaoE2e = amb.db.prepare("SELECT id, pergunta FROM faq_perguntas WHERE pergunta = 'O que é IA?'").get();
  const redacaoVariacaoE2e = 'Dá para explicar a inteligência artificial de outro jeito no navegador?';
  const navegador = await chromium.launch({ headless: true, executablePath: executavel, args: ['--no-sandbox'] });
  const errosConsole = [];
  const errosPagina = [];
  const capturas = path.join(amb.config.raiz, 'docs', 'changes', 'capturas');
  fs.mkdirSync(capturas, { recursive: true });

  try {
    const contexto = await navegador.newContext({ viewport: { width: 1366, height: 900 }, locale: 'pt-BR' });
    const page = await contexto.newPage();
    const cancelarConfirmacao = async (form, esperado) => {
      let mensagem = null;
      page.once('dialog', async (dialog) => {
        mensagem = dialog.message();
        await dialog.dismiss();
      });
      await form.locator('button[type="submit"]').click();
      await page.waitForTimeout(120);
      assert.ok(mensagem, `confirmação exibida para ${esperado}`);
      if (esperado instanceof RegExp) assert.match(mensagem, esperado);
      else assert.ok(mensagem.includes(esperado), `confirmação “${mensagem}” deveria nomear ${esperado}`);
      return mensagem;
    };
    const requisicoesVideo = [];
    await contexto.route('https://www.youtube-nocookie.com/**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: '<!doctype html><html lang="pt-BR"><head><title>Vídeo de teste</title></head><body>Embed de teste</body></html>',
      }),
    );
    page.on('request', (req) => {
      if (/youtube-nocookie\.com/.test(req.url())) requisicoesVideo.push(req.url());
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') errosConsole.push(`${page.url()} :: ${msg.text()}`);
    });
    page.on('pageerror', (erro) => errosPagina.push(`${page.url()} :: ${erro.message}`));

    /* Home desktop */
    await page.goto(`${amb.baseUrl}/`, { waitUntil: 'networkidle' });
    await page.screenshot({ path: path.join(capturas, 'home-desktop.jpg'), fullPage: true, type: 'jpeg', quality: 72 });
    assert.equal(await page.locator('header.site').count(), 1);
    assert.equal(await page.locator('h1.sr-only').innerText(), 'AideBlog — artigos escritos por assistentes, aprovados pelos donos');
    conferirLogo(await medirLogo(page), { headerMin: 235, headerMax: 245, footerMin: 195, footerMax: 205 }, 'desktop escuro');
    conferirHomeSemRepeticao(await medirHomeRepeticao(page), 'desktop');
    const tagsCard = page.locator('[data-card="tags"]');
    assert.equal(await tagsCard.evaluate((el) => el.classList.contains('sidecard-tags')), true);
    assert.match(await tagsCard.evaluate((el) => getComputedStyle(el).backgroundImage), /linear-gradient/);
    assert.equal(await page.locator('header.site .social svg.rede-instagram').count(), 1);
    assert.equal(await page.locator('header.site .social svg.rede-youtube').count(), 1);
    assert.equal(await page.locator('header.site .social svg.rede-facebook').count(), 1);
    assert.equal(await page.locator('header.site .social svg.rede-linkedin').count(), 1);
    assert.equal(await page.locator('header.site .social svg.rede-tiktok').count(), 1);
    assert.equal(await page.locator('footer .fsocial svg.rede-instagram').count(), 1);
    assert.equal(await page.locator('footer .fsocial svg.rede-discord').count(), 1);
    for (const rede of ['Facebook', 'LinkedIn', 'TikTok']) {
      assert.equal(await page.locator(`header.site .social a[aria-label="${rede}"]`).count(), 1, `rede ${rede} no cabeçalho`);
    }

    // AB-005: três faixas com fundos próprios, título com moldura e cards de destaque do mesmo tamanho
    const medidasEscuro = await medirHome(page);
    assert.equal(medidasEscuro.tituloSecao, 'Publicações Recentes');
    assert.equal(await page.locator('.titulo-secao').count(), 1);
    assert.equal(medidasEscuro.headerInFaixa, true);
    assert.equal(medidasEscuro.firstInFaixa, true);
    assert.equal(medidasEscuro.colsInConteudo, true);
    assert.equal(medidasEscuro.footerDepoisConteudo, true);
    assert.match(medidasEscuro.fundoDestaques, /fundo-destaques-escuro\.svg/);
    assert.ok(brilhoRgb(medidasEscuro.bgConteudo) > brilhoRgb(medidasEscuro.bgFooter), 'faixa de conteúdo deve ser mais clara que o rodapé no escuro');
    assert.ok(Math.abs(Math.round(medidasEscuro.bigAltura) - 588) <= 1, `altura do card grande: ${medidasEscuro.bigAltura}`);
    assert.equal(medidasEscuro.stacks.length, 2);
    assert.ok(Math.abs(medidasEscuro.stacks[0] - medidasEscuro.bigAltura) <= 1);
    assert.ok(Math.abs(medidasEscuro.stacks[1] - medidasEscuro.bigAltura) <= 1);
    assert.equal(medidasEscuro.mid.length, 2);
    assert.ok(Math.abs(medidasEscuro.mid[0] - medidasEscuro.mid[1]) <= 0.5, `cards do meio com alturas diferentes: ${medidasEscuro.mid}`);
    assert.equal(medidasEscuro.full.length, 3);
    assert.ok(Math.abs(medidasEscuro.full[0] - medidasEscuro.full[1]) <= 0.5 && Math.abs(medidasEscuro.full[1] - medidasEscuro.full[2]) <= 0.5, `cards da direita com alturas diferentes: ${medidasEscuro.full}`);

    const navItens = await page.locator('nav[aria-label="Menu principal"] a').allInnerTexts();
    assert.deepEqual(navItens.map((t) => t.trim()), ['Home', 'Sobre', 'Categorias', 'Conectar', 'FAQ', 'Contato']);
    const overflowDesktop = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflowDesktop <= 2, `overflow horizontal desktop: ${overflowDesktop}px`);

    // Tema: botão sem borda e longe das redes, alterna claro/escuro e persiste
    const estiloTema = await page.evaluate(() => {
      const btn = document.getElementById('themebtn');
      const cs = getComputedStyle(btn);
      const prox = btn.nextElementSibling;
      return { borda: cs.borderTopWidth, margemDireita: parseFloat(cs.marginRight), proxTag: prox?.tagName, proxTitulo: prox?.getAttribute('title') };
    });
    assert.equal(estiloTema.borda, '0px');
    assert.ok(estiloTema.margemDireita >= 10);
    assert.equal(estiloTema.proxTag, 'A');
    assert.equal(estiloTema.proxTitulo, 'Instagram');
    const fundoAntes = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await page.click('#themebtn');
    await page.waitForTimeout(100);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.tema), 'claro');
    assert.equal(await page.locator('#themebtn').innerText(), '☾');
    const fundoClaro = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    assert.notEqual(fundoClaro, fundoAntes);
    await page.reload({ waitUntil: 'networkidle' });
    assert.equal(await page.evaluate(() => document.documentElement.dataset.tema), 'claro');
    await page.screenshot({ path: path.join(capturas, 'home-desktop-claro.jpg'), fullPage: true, type: 'jpeg', quality: 72 });
    conferirLogo(await medirLogo(page), { headerMin: 235, headerMax: 245, footerMin: 195, footerMax: 205 }, 'desktop claro');
    assert.match(await page.locator('[data-card="tags"]').evaluate((el) => getComputedStyle(el).backgroundImage), /linear-gradient/);
    const medidasClaro = await medirHome(page);
    assert.match(medidasClaro.fundoDestaques, /fundo-destaques-claro\.svg/);
    assert.ok(brilhoRgb(medidasClaro.bgConteudo) > brilhoRgb(medidasClaro.bgFooter), 'faixa de conteúdo deve ser mais clara que o rodapé no tema claro');
    assert.ok(Math.abs(medidasClaro.bigAltura - medidasEscuro.bigAltura) <= 0.5);
    await page.click('#themebtn');
    assert.notEqual(await page.evaluate(() => document.documentElement.dataset.tema), 'claro');
    assert.equal(await page.locator('#themebtn').innerText(), '☀');

    // Carrossel de destaques: capa e título, avança com seta e ponto
    assert.equal(await page.locator('[data-carousel="destaques"] [data-slide]:visible').count(), 1);
    const tituloPrimeiro = (await page.locator('[data-carousel="destaques"] [data-slide]:visible h2').innerText()).trim();
    assert.match(tituloPrimeiro, /Seu assistente está isolado/);
    await page.click('[data-carousel-next]');
    const tituloSegundo = (await page.locator('[data-carousel="destaques"] [data-slide]:visible h2').innerText()).trim();
    assert.notEqual(tituloSegundo, tituloPrimeiro);
    assert.equal(await page.locator('[data-carousel="destaques"] [data-slide]:visible img').count(), 1);
    await page.click('[data-carousel-prev]');
    assert.equal((await page.locator('[data-carousel=destaques] [data-slide]:visible h2').innerText()).trim(), tituloPrimeiro);
    const alturaAntesDoConteudoLongo = (await page.locator('.first .card.big').boundingBox()).height;
    await page.evaluate(() => {
      const slide = document.querySelector('.first .card.big .slide:not([hidden])');
      slide.querySelector('h2').textContent = 'Título muito longo para testar o limite de duas linhas no card de destaque '.repeat(4);
      slide.querySelector('p').textContent = 'Resumo muito longo para testar que o card não cresce e o texto é contido com reticências '.repeat(6);
    });
    const alturaDepoisDoConteudoLongo = (await page.locator('.first .card.big').boundingBox()).height;
    assert.ok(Math.abs(alturaDepoisDoConteudoLongo - alturaAntesDoConteudoLongo) < 0.5, 'título/resumo longo não pode mudar a altura do card grande');
    assert.equal(await page.locator('.first .card.big .slide:not([hidden]) h2').evaluate((el) => getComputedStyle(el).webkitLineClamp), '2');
    assert.equal(await page.locator('.first .card.big .slide:not([hidden]) p').evaluate((el) => getComputedStyle(el).webkitLineClamp), '2');

    // Primeira linha: card grande, 2 no meio e 3 à direita com imagem de fundo
    assert.equal(await page.locator('.first .card.big').count(), 1);
    assert.equal(await page.locator('.first .stack').nth(0).locator('.card.mid').count(), 2);
    assert.equal(await page.locator('.first .stack').nth(1).locator('.card.full').count(), 3);
    assert.equal(await page.locator('.first .card.full .cover-img').count(), 3);
    assert.ok(await page.locator('.news').count() >= 4);
    assert.equal(await page.locator('.news .cover-wrap img').count() > 0, true);

    // Nuvem de tags: bolha redonda, grade em canvas, dourado no hover sem mudar o tamanho, arrastar gira
    const nuvem = page.locator('[data-tagcloud]');
    await nuvem.scrollIntoViewIfNeeded();
    assert.equal(await nuvem.locator('canvas').count(), 1);
    const estiloBolha = await nuvem.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { raio: cs.borderRadius, borda: cs.borderTopWidth, largura: el.clientWidth, altura: el.clientHeight };
    });
    assert.equal(estiloBolha.raio, '50%');
    assert.notEqual(estiloBolha.borda, '0px');
    assert.equal(estiloBolha.largura, estiloBolha.altura);
    const linkTag = nuvem.locator('.cloud-link').first();
    await nuvem.dispatchEvent('pointerenter');
    await page.waitForTimeout(80);
    const alvo = await nuvem.evaluate((el) => {
      const links = [...el.querySelectorAll('.cloud-link')];
      const ordenados = [...links].sort((a, b) => Number(b.style.zIndex) - Number(a.style.zIndex));
      const topo = ordenados[0];
      const r = topo.getBoundingClientRect();
      return {
        x: r.left + r.width / 2,
        y: r.top + r.height / 2,
        texto: topo.textContent,
        tamanho: getComputedStyle(topo).fontSize,
      };
    });
    await page.mouse.move(alvo.x, alvo.y);
    await page.waitForTimeout(300);
    const depoisHover = await page.evaluate(({ x, y }) => {
      const el = document.elementFromPoint(x, y);
      const cs = getComputedStyle(el);
      return { classe: el.className, texto: el.textContent, tamanho: cs.fontSize, cor: cs.color };
    }, alvo);
    assert.match(depoisHover.classe, /cloud-link/);
    assert.equal(depoisHover.texto, alvo.texto);
    assert.equal(depoisHover.tamanho, alvo.tamanho, 'hover não pode mudar o tamanho da tag');
    assert.equal(depoisHover.cor, 'rgb(245, 197, 66)');
    await page.mouse.move(10, 10);
    await page.waitForTimeout(80);
    const caixaNuvem = await nuvem.boundingBox();
    const antesArrasto = await nuvem.locator('.cloud-link').nth(2).evaluate((el) => el.style.transform);
    await page.mouse.move(caixaNuvem.x + caixaNuvem.width / 2, caixaNuvem.y + caixaNuvem.height / 2);
    await page.mouse.down();
    await page.mouse.move(caixaNuvem.x + caixaNuvem.width / 2 + 60, caixaNuvem.y + caixaNuvem.height / 2 + 25, { steps: 6 });
    await page.mouse.up();
    const depoisArrasto = await nuvem.locator('.cloud-link').nth(2).evaluate((el) => el.style.transform);
    assert.notEqual(depoisArrasto, antesArrasto, 'arrastar deve girar a nuvem');

    // Voltar ao topo
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(100);
    assert.ok((await page.evaluate(() => window.scrollY)) > 500);
    await page.click('#topbtn');
    await page.waitForFunction(() => window.scrollY < 5, null, { timeout: 4000 });

    // Busca na home
    await page.fill('#busca-topo', 'comunicação');
    await Promise.all([page.waitForURL(/\/busca\?q=/), page.press('#busca-topo', 'Enter')]);
    assert.match(decodeURIComponent(page.url()), /\/busca\?q=comunicação/);
    assert.match(await page.locator('.lista-resultados').innerText(), /Comunicação A2A na prática/);

    // Página do artigo, progresso de leitura, comentários e login
    await page.goto(`${amb.baseUrl}${ARTIGO}`, { waitUntil: 'networkidle' });
    await page.screenshot({ path: path.join(capturas, 'artigo-desktop.jpg'), fullPage: true, type: 'jpeg', quality: 72 });
    assert.ok((await page.locator('article.post h1').innerText()).includes('Seu assistente está isolado'));
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight * 0.7));
    await page.waitForTimeout(150);
    const progresso = await page.locator('#progress').evaluate((el) => parseFloat(el.style.width));
    assert.ok(progresso > 5, `barra de progresso deveria avançar (${progresso}%)`);
    assert.match(await page.locator('.comments').innerText(), /Na clínica isso resolveria/);
    assert.doesNotMatch(await page.locator('.comments').innerText(), /Enviar comentário/);

    // Login pelo cabeçalho
    await page.goto(`${amb.baseUrl}/entrar`, { waitUntil: 'networkidle' });
    assert.match(await page.locator('.entrar-caixa .cat').innerText(), /ÁREA DO @USER/);
    await page.fill('#entrar-email', 'plinio@aidehandle.com');
    await page.fill('#entrar-senha', 'senha-teste-123');
    await Promise.all([page.waitForURL(/\/painel$/), page.click('.entrar-caixa button[type="submit"]')]);
    assert.equal(await page.locator('.login.painel-btn').innerText(), 'Painel');
    assert.match(await page.locator('.paineis').innerText(), /Rascunhos aguardando aprovação/);

    // Painel: abas e seções sem erro
    for (const caminho of ['/painel/artigos', '/painel/moderacao', '/painel/faq', '/painel/categorias', '/painel/destaques', '/painel/usuarios', '/painel/redes', '/painel/cards', '/painel/chaves', '/painel/perfil']) {
      const resposta = await page.goto(`${amb.baseUrl}${caminho}`, { waitUntil: 'networkidle' });
      assert.equal(resposta.status(), 200, caminho);
      if (caminho === '/painel/faq') {
        // AB-046: listagem CMS paginada com botão Editar para o detalhe
        assert.match(await page.locator('main').innerText(), /Perguntas do FAQ/);
        assert.match(await page.locator('main').innerText(), /Mostrando 1–10 de \d+ itens/);
        assert.ok((await page.locator('.paginacao a').count()) >= 1, 'paginação do FAQ visível');
        assert.ok((await page.locator('a[href^="/painel/faq/perguntas/"]', { hasText: 'Editar' }).count()) >= 1);
        assert.match(await page.locator('main').innerText(), /\/faq\.json/);
        assert.match(await page.locator('main').innerText(), /\{site\}/);
        assert.match(await page.locator('main').innerText(), /Palavras semelhantes/);
        assert.equal(await page.locator('#faq-filtro-categoria').count(), 1, 'filtro de categoria no FAQ');
        assert.equal(await page.locator('#faq-filtro-grupo').count(), 1, 'filtro de grupo no FAQ');
        assert.ok((await page.locator('form[action^="/painel/faq/perguntas/"][action$="/excluir"]').count()) >= 1, 'excluir na listagem do FAQ');
        // AB-048/AB-049: categoria e grupo em cascata; excluir na listagem
        const gruposAntes = await page.locator('#faq-filtro-grupo option').count();
        await page.selectOption('#faq-filtro-categoria', { label: 'Lojas' });
        const gruposDepois = await page.locator('#faq-filtro-grupo option').count();
        assert.ok(gruposDepois < gruposAntes && gruposDepois >= 2, `grupos em cascata: ${gruposAntes} -> ${gruposDepois}`);
        await Promise.all([
          page.waitForURL(/\/painel\/faq\?.*categoria_id=\d+/),
          page.locator('form[action="/painel/faq"] button[type="submit"]').click(),
        ]);
        assert.match(await page.locator('main').innerText(), /Dá para vender coisas pelo AideHandle\?/);
        assert.doesNotMatch(await page.locator('main').innerText(), /O que é IA\?/);
        await page.goto(`${amb.baseUrl}/painel/faq`, { waitUntil: 'networkidle' });
        await page.screenshot({ path: path.join(capturas, 'painel-faq.jpg'), fullPage: true, type: 'jpeg', quality: 72 });
      }
    }

    // AB-048: listagens CMS paginadas de palavras semelhantes e perguntas sem resposta
    const sinonimosPainel = await page.goto(`${amb.baseUrl}/painel/faq/sinonimos`, { waitUntil: 'networkidle' });
    assert.equal(sinonimosPainel.status(), 200);
    assert.match(await page.locator('main').innerText(), /Mostrando 1–10 de 16 itens/);
    assert.ok((await page.locator('.paginacao a').count()) >= 1);
    assert.ok((await page.locator('a[href^="/painel/faq/sinonimos/"]', { hasText: 'Editar' }).count()) >= 1);
    await Promise.all([
      page.waitForURL(/\/painel\/faq\/sinonimos\/\d+$/),
      page.locator('a[href^="/painel/faq/sinonimos/"]', { hasText: 'Editar' }).first().click(),
    ]);
    assert.match(await page.locator('main').innerText(), /Palavra semelhante #/);
    const semRespostaPainel = await page.goto(`${amb.baseUrl}/painel/faq/sem-resposta`, { waitUntil: 'networkidle' });
    assert.equal(semRespostaPainel.status(), 200);
    assert.match(await page.locator('main').innerText(), /Perguntas sem resposta/);

    // AB-046: lista paginada, detalhe do usuário com assistentes, chaves só pelo assistente e perfil
    await page.goto(`${amb.baseUrl}/painel/artigos`, { waitUntil: 'networkidle' });
    assert.ok((await page.locator('.paginacao a').count()) >= 1, 'paginação de artigos visível');
    // AB-052: rascunho com capa enviada pela API aparece no painel com miniatura carregada
    assert.match(await page.locator('main').innerText(), /Rascunho com capa pela API no painel/);
    const miniCapa = page.locator(`.capa-mini[src^="/capas/artigos/${rascunhoCapa.artigo.id}"]`);
    assert.equal(await miniCapa.count(), 1, 'miniatura da capa no painel');
    const miniInfo = await miniCapa.evaluate((img) => ({
      completa: img.complete,
      largura: img.naturalWidth,
      altura: img.naturalHeight,
    }));
    assert.ok(miniInfo.completa && miniInfo.largura > 0 && miniInfo.altura > 0, `miniatura carregada: ${JSON.stringify(miniInfo)}`);
    await page.screenshot({ path: path.join(capturas, 'painel-artigos-capa.jpg'), fullPage: true, type: 'jpeg', quality: 72 });

    // AB-053: excluir rascunho com capa na listagem, cancelando antes e preservando filtros
    await page.selectOption('#filtro-artigo-status', 'rascunho');
    await page.fill('#filtro-artigo-q', 'capa pela API');
    await Promise.all([
      page.waitForURL(/\/painel\/artigos\?.*status=rascunho.*q=capa\+pela\+API|\/painel\/artigos\?.*q=capa\+pela\+API.*status=rascunho/),
      page.locator('form.filtros-artigos button[type="submit"]').click(),
    ]);
    const formExcluirCapa = page.locator(`form[action="/painel/artigos/${rascunhoCapa.artigo.id}/excluir"]`);
    assert.equal(await formExcluirCapa.count(), 1, 'excluir artigo na listagem');
    const confirmListaCapa = await formExcluirCapa.getAttribute('data-confirm');
    assert.match(confirmListaCapa, /Excluir o artigo “Rascunho com capa pela API no painel”/);
    const voltarCapa = await formExcluirCapa.locator('input[name="voltar"]').inputValue();
    assert.match(voltarCapa, /^\/painel\/artigos\?/);
    await cancelarConfirmacao(formExcluirCapa, 'Rascunho com capa pela API no painel');
    assert.ok(amb.db.prepare('SELECT id FROM artigos WHERE id = ?').get(rascunhoCapa.artigo.id), 'cancelar mantém o artigo');
    assert.match(await page.locator('main').innerText(), /Rascunho com capa pela API no painel/);
    let mensagemExclusaoLista = null;
    page.once('dialog', async (dialog) => {
      mensagemExclusaoLista = dialog.message();
      await dialog.accept();
    });
    await Promise.all([
      page.waitForURL((url) => url.pathname === '/painel/artigos' && url.searchParams.get('status') === 'rascunho' && url.searchParams.get('q') === 'capa pela API'),
      formExcluirCapa.locator('button[type="submit"]').click(),
    ]);
    assert.match(mensagemExclusaoLista, /Excluir o artigo “Rascunho com capa pela API no painel”/);
    assert.equal(await page.locator(`form[action="/painel/artigos/${rascunhoCapa.artigo.id}/excluir"]`).count(), 0);
    assert.match(await page.locator('.aviso-ok').innerText(), /Artigo “Rascunho com capa pela API no painel”/);
    assert.match(await page.locator('.aviso-ok').innerText(), /Capa armazenada removida/);
    assert.equal(amb.db.prepare('SELECT id FROM artigos WHERE id = ?').get(rascunhoCapa.artigo.id), undefined);
    assert.equal(amb.db.prepare('SELECT artigo_id FROM capas_artigos WHERE artigo_id = ?').get(rascunhoCapa.artigo.id), undefined);
    await page.goto(`${amb.baseUrl}/painel/artigos`, { waitUntil: 'networkidle' });

    // AB-049: todos os filtros de artigos numa linha e combináveis
    const caixasFiltros = await page.locator('.filtros-artigos .filtro-campo').evaluateAll((els) => els.map((el) => {
      const r = el.getBoundingClientRect();
      return { top: Math.round(r.top), left: r.left, right: r.right };
    }));
    assert.equal(caixasFiltros.length, 6, 'seis filtros de artigos');
    assert.ok(Math.max(...caixasFiltros.map((c) => c.top)) - Math.min(...caixasFiltros.map((c) => c.top)) <= 2, 'filtros de artigos na mesma linha');
    const larguraFiltros = await page.locator('.filtros-artigos').evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
    assert.ok(larguraFiltros.scroll <= larguraFiltros.client + 1, 'filtros de artigos cabem na linha no desktop');
    await page.selectOption('#filtro-artigo-status', 'publicado');
    await page.selectOption('#filtro-artigo-categoria', { label: 'Plataforma' });
    await page.selectOption('#filtro-artigo-tag', 'a2a');
    await page.fill('#filtro-artigo-q', 'isolado');
    await page.selectOption('#filtro-artigo-assistente', { label: '~jimmy · Jimmy' });
    await page.selectOption('#filtro-artigo-dono', { label: '@pliniomabesi · Plínio Mabesi' });
    await Promise.all([
      page.waitForURL(/\/painel\/artigos\?.*status=publicado.*categoria_id=/),
      page.locator('form.filtros-artigos button[type="submit"]').click(),
    ]);
    assert.match(await page.locator('main').innerText(), /Seu assistente está isolado\. E isso custa caro\./);
    assert.doesNotMatch(await page.locator('main').innerText(), /Comunicação A2A na prática/);

    // AB-053: excluir rascunho pelo detalhe/edição, com cancelamento e confirmação nomeando o título
    await page.goto(`${amb.baseUrl}/painel/artigos/${artigoDetalheExcluir.id}/editar`, { waitUntil: 'networkidle' });
    const formExcluirDetalhe = page.locator(`form[action="/painel/artigos/${artigoDetalheExcluir.id}/excluir"]`);
    assert.equal(await formExcluirDetalhe.count(), 1, 'excluir artigo no detalhe');
    assert.match(await formExcluirDetalhe.getAttribute('data-confirm'), new RegExp(tituloDetalheExcluir));
    await cancelarConfirmacao(formExcluirDetalhe, tituloDetalheExcluir);
    assert.ok(amb.db.prepare('SELECT id FROM artigos WHERE id = ?').get(artigoDetalheExcluir.id), 'cancelar no detalhe mantém o artigo');
    let mensagemExclusaoDetalhe = null;
    page.once('dialog', async (dialog) => {
      mensagemExclusaoDetalhe = dialog.message();
      await dialog.accept();
    });
    await Promise.all([
      page.waitForURL(`${amb.baseUrl}/painel/artigos`),
      formExcluirDetalhe.locator('button[type="submit"]').click(),
    ]);
    assert.match(mensagemExclusaoDetalhe, new RegExp(tituloDetalheExcluir));
    assert.ok((await page.locator('.aviso-ok').innerText()).includes(`Artigo “${tituloDetalheExcluir}” (#${artigoDetalheExcluir.id}) excluído`));
    assert.equal(amb.db.prepare('SELECT id FROM artigos WHERE id = ?').get(artigoDetalheExcluir.id), undefined);
    assert.equal((await fetch(`${amb.baseUrl}${artigoDetalheExcluir.url}`)).status, 404);
    await page.goto(`${amb.baseUrl}/painel/usuarios`, { waitUntil: 'networkidle' });
    assert.ok((await page.locator('a[href^="/painel/usuarios/"]', { hasText: 'Editar' }).count()) >= 1);
    await page.goto(`${amb.baseUrl}/painel/usuarios/${idsUsuarios['@pliniomabesi']}`, { waitUntil: 'networkidle' });
    assert.match(await page.locator('main').innerText(), /Assistentes de @pliniomabesi/);
    assert.match(await page.locator('main').innerText(), /~jimmy/);
    assert.match(await page.locator('main').innerText(), /Novo assistente/);
    await page.goto(`${amb.baseUrl}/painel/usuarios/${idsUsuarios['@junho']}`, { waitUntil: 'networkidle' });
    assert.match(await page.locator('main').innerText(), /Excluir usuário/);
    assert.ok((await page.locator(`form[action="/painel/usuarios/${idsUsuarios['@junho']}/excluir"][data-confirm]`).count()) === 1, 'exclusão de usuário com confirmação');
    await page.goto(`${amb.baseUrl}/painel/faq`, { waitUntil: 'networkidle' });
    await Promise.all([
      page.waitForURL(/\/painel\/faq\/perguntas\/\d+$/),
      page.locator('a[href^="/painel/faq/perguntas/"]', { hasText: 'Editar' }).first().click(),
    ]);
    assert.deepEqual(
      (await page.locator('select[name="destino"]').first().locator('option').allInnerTexts()).map((t) => t.trim()),
      ['Só blog (AideBlog)', 'Só AideHandle', 'Blog e AideHandle (ambos)'],
    );
    await page.goto(`${amb.baseUrl}/painel/chaves`, { waitUntil: 'networkidle' });
    assert.equal(await page.locator('select[name="dono_id"]').count(), 0, 'chave não tem seletor de dono');
    assert.equal(await page.locator('select[name="assistente_id"]').count(), 1);
    assert.match(await page.locator('main').innerText(), /responsável pela chave vem automaticamente/);
    assert.match(await page.locator('main').innerText(), /Chaves de serviço \(AideHandle\)/);

    // AB-054: chave de serviço no painel, fila única com origem aidehandle e fluxo “É variação de…” no desktop
    await page.fill('#chave-servico-nome', 'AideHandle E2E variação');
    await Promise.all([
      page.waitForSelector('#chave-servico-completa'),
      page.locator('form[action="/painel/chaves/servico"] button[type="submit"]').click(),
    ]);
    const chaveServicoE2e = (await page.locator('#chave-servico-completa').innerText()).trim();
    assert.match(chaveServicoE2e, /^as_[a-f0-9]+$/);
    const ingestaoE2e = await fetch(`${amb.baseUrl}/api/v1/perguntas-sem-resposta`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${chaveServicoE2e}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ pergunta: redacaoVariacaoE2e, origem: 'aidehandle' }),
    });
    assert.equal(ingestaoE2e.status, 201, await ingestaoE2e.clone().text());
    await page.goto(`${amb.baseUrl}/painel/faq/sem-resposta`, { waitUntil: 'networkidle' });
    const itemVariacaoFila = page.locator('.faq-admin-pergunta', { hasText: redacaoVariacaoE2e });
    assert.equal(await itemVariacaoFila.count(), 1, 'pergunta da ingestão na fila do painel');
    assert.match(await itemVariacaoFila.innerText(), /Origem: aidehandle/);
    assert.match(await itemVariacaoFila.innerText(), /É variação de…/);
    await itemVariacaoFila.locator('select[name="pergunta_id"]').selectOption(String(perguntaVariacaoE2e.id));
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      itemVariacaoFila.locator('form[action="/painel/faq/sem-resposta/variacao"] button[type="submit"]').click(),
    ]);
    assert.match(await page.locator('.aviso-ok').innerText(), new RegExp(`1 variação vinculada à pergunta #${perguntaVariacaoE2e.id}`));
    assert.equal(await page.locator('.faq-admin-pergunta', { hasText: redacaoVariacaoE2e }).count(), 0, 'item sai da fila');
    await page.goto(`${amb.baseUrl}/painel/faq/perguntas/${perguntaVariacaoE2e.id}`, { waitUntil: 'networkidle' });
    assert.match(await page.locator('main').innerText(), /Variações da pergunta \(1\)/);
    assert.ok((await page.locator('main').innerText()).includes(redacaoVariacaoE2e));
    const formRemoverVariacao = page.locator(`form[action^="/painel/faq/perguntas/${perguntaVariacaoE2e.id}/variacoes/"][action$="/excluir"]`).first();
    assert.equal(await formRemoverVariacao.count(), 1);
    await cancelarConfirmacao(formRemoverVariacao, redacaoVariacaoE2e);
    assert.ok((await page.locator('main').innerText()).includes(redacaoVariacaoE2e), 'cancelar mantém a variação');
    assert.equal(Number(amb.db.prepare('SELECT COUNT(*) AS n FROM faq_pergunta_aliases WHERE pergunta_id = ?').get(perguntaVariacaoE2e.id).n), 1);

    // AB-053: auditoria das demais exclusões do painel — toda confirmação nomeia o item e cancelar não remove
    const categoriaAuditoria = amb.db.prepare("SELECT id, nome FROM categorias WHERE slug = 'plataforma'").get();
    await page.goto(`${amb.baseUrl}/painel/categorias/${categoriaAuditoria.id}`, { waitUntil: 'networkidle' });
    await cancelarConfirmacao(page.locator(`form[action="/painel/categorias/${categoriaAuditoria.id}/excluir"]`), categoriaAuditoria.nome);
    assert.ok(amb.db.prepare('SELECT id FROM categorias WHERE id = ?').get(categoriaAuditoria.id), 'cancelar mantém a categoria');

    await page.goto(`${amb.baseUrl}/painel/faq`, { waitUntil: 'networkidle' });
    const formPerguntaLista = page.locator('form[action^="/painel/faq/perguntas/"][action$="/excluir"]').first();
    const perguntaListaTexto = (await formPerguntaLista.locator('xpath=ancestor::tr').locator('b').first().innerText()).trim();
    await cancelarConfirmacao(formPerguntaLista, perguntaListaTexto);
    assert.ok(amb.db.prepare('SELECT id FROM faq_perguntas WHERE pergunta = ?').get(perguntaListaTexto), 'cancelar mantém a pergunta');

    const perguntaAuditoria = amb.db.prepare('SELECT id, pergunta FROM faq_perguntas ORDER BY id LIMIT 1').get();
    await page.goto(`${amb.baseUrl}/painel/faq/perguntas/${perguntaAuditoria.id}`, { waitUntil: 'networkidle' });
    await cancelarConfirmacao(page.locator(`form[action="/painel/faq/perguntas/${perguntaAuditoria.id}/excluir"]`), perguntaAuditoria.pergunta);
    assert.ok(amb.db.prepare('SELECT id FROM faq_perguntas WHERE id = ?').get(perguntaAuditoria.id), 'cancelar mantém a pergunta no detalhe');

    const grupoAuditoria = amb.db.prepare('SELECT id, nome FROM faq_grupos ORDER BY id LIMIT 1').get();
    await page.goto(`${amb.baseUrl}/painel/faq/grupos/${grupoAuditoria.id}`, { waitUntil: 'networkidle' });
    await cancelarConfirmacao(page.locator(`form[action="/painel/faq/grupos/${grupoAuditoria.id}/excluir"]`), grupoAuditoria.nome);
    assert.ok(amb.db.prepare('SELECT id FROM faq_grupos WHERE id = ?').get(grupoAuditoria.id), 'cancelar mantém o grupo');

    const sinonimoAuditoria = amb.db.prepare('SELECT id, sinonimo, termo FROM chat_sinonimos ORDER BY id LIMIT 1').get();
    await page.goto(`${amb.baseUrl}/painel/faq/sinonimos/${sinonimoAuditoria.id}`, { waitUntil: 'networkidle' });
    await cancelarConfirmacao(
      page.locator(`form[action="/painel/faq/sinonimos/${sinonimoAuditoria.id}/excluir"]`),
      new RegExp(`${sinonimoAuditoria.sinonimo}.*${sinonimoAuditoria.termo}`),
    );
    assert.ok(amb.db.prepare('SELECT id FROM chat_sinonimos WHERE id = ?').get(sinonimoAuditoria.id), 'cancelar mantém o vínculo');

    await page.goto(`${amb.baseUrl}/painel/usuarios/${idsUsuarios['@junho']}`, { waitUntil: 'networkidle' });
    await cancelarConfirmacao(page.locator(`form[action="/painel/usuarios/${idsUsuarios['@junho']}/excluir"]`), '@junho');
    assert.ok(amb.db.prepare('SELECT id FROM usuarios WHERE id = ?').get(idsUsuarios['@junho']), 'cancelar mantém o usuário');

    await page.goto(`${amb.baseUrl}/painel/usuarios/${idsUsuarios['@pliniomabesi']}`, { waitUntil: 'networkidle' });
    const formAssistenteExcluir = page.locator('form[action^="/painel/usuarios/"][action*="/assistentes/"][action$="/excluir"]').first();
    await cancelarConfirmacao(formAssistenteExcluir, /Excluir ~[a-z0-9]/);
    assert.ok(amb.db.prepare('SELECT id FROM assistentes WHERE id = ?').get(idsAssistentes['~jimmy']), 'cancelar mantém o assistente');

    const chaveAuditoria = amb.db.prepare('SELECT id, nome FROM api_chaves WHERE revogada_em IS NULL ORDER BY id LIMIT 1').get();
    await page.goto(`${amb.baseUrl}/painel/chaves`, { waitUntil: 'networkidle' });
    await cancelarConfirmacao(page.locator(`form[action="/painel/chaves/${chaveAuditoria.id}/revogar"]`), chaveAuditoria.nome);
    assert.equal(amb.db.prepare('SELECT revogada_em FROM api_chaves WHERE id = ?').get(chaveAuditoria.id).revogada_em, null, 'cancelar não revoga a chave');

    // Painel no celular: listas, detalhe do usuário, chaves e perfil sem overflow
    await page.setViewportSize({ width: 390, height: 844 });
    for (const caminho of [`/painel/usuarios`, `/painel/usuarios/${idsUsuarios['@pliniomabesi']}`, '/painel/chaves', '/painel/perfil', '/painel/redes', '/painel/artigos', '/painel/faq', '/painel/faq/sinonimos', '/painel/faq/sem-resposta']) {
      const resposta = await page.goto(`${amb.baseUrl}${caminho}`, { waitUntil: 'networkidle' });
      assert.equal(resposta.status(), 200, `mobile ${caminho}`);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(overflow <= 2, `overflow horizontal mobile em ${caminho}: ${overflow}px`);
    }
    // AB-054: no celular a variação aparece sem overflow e a remoção pede confirmação nomeando a redação
    await page.goto(`${amb.baseUrl}/painel/faq/perguntas/${perguntaVariacaoE2e.id}`, { waitUntil: 'networkidle' });
    assert.ok((await page.locator('main').innerText()).includes(redacaoVariacaoE2e), 'variação visível no celular');
    const overflowDetalheVariacao = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflowDetalheVariacao <= 2, `overflow horizontal no detalhe com variação: ${overflowDetalheVariacao}px`);
    const formRemoverVariacaoMobile = page.locator(`form[action^="/painel/faq/perguntas/${perguntaVariacaoE2e.id}/variacoes/"][action$="/excluir"]`).first();
    let mensagemRemoverVariacao = null;
    page.once('dialog', async (dialog) => {
      mensagemRemoverVariacao = dialog.message();
      await dialog.accept();
    });
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      formRemoverVariacaoMobile.locator('button[type="submit"]').click(),
    ]);
    assert.ok(mensagemRemoverVariacao && mensagemRemoverVariacao.includes(redacaoVariacaoE2e), 'confirmação nomeia a variação');
    assert.match(await page.locator('.aviso-ok').innerText(), /Variação #\d+ removida da pergunta/);
    assert.equal((await page.locator('main').innerText()).includes(redacaoVariacaoE2e), false, 'variação removida sai da página');
    assert.equal(Number(amb.db.prepare('SELECT COUNT(*) AS n FROM faq_pergunta_aliases WHERE pergunta_id = ?').get(perguntaVariacaoE2e.id).n), 0);

    await page.goto(`${amb.baseUrl}/painel/perfil`, { waitUntil: 'networkidle' });
    assert.equal(await page.locator('form[action="/painel/perfil/senha"] input[name="senha_atual"]').count(), 1);
    assert.equal(await page.locator('form[action="/painel/perfil/avatar"] input[type="file"][name="avatar"]').count(), 1);
    await page.goto(`${amb.baseUrl}/painel/redes`, { waitUntil: 'networkidle' });
    for (const rede of ['facebook', 'linkedin', 'tiktok']) {
      assert.equal(await page.locator(`#rede-${rede}`).count(), 1, `rede ${rede} no painel mobile`);
    }
    await page.goto(`${amb.baseUrl}/painel/faq`, { waitUntil: 'networkidle' });
    assert.equal(await page.locator('#faq-filtro-categoria').count(), 1);
    await page.goto(`${amb.baseUrl}/painel/artigos`, { waitUntil: 'networkidle' });
    assert.equal(await page.locator('.filtros-artigos .filtro-campo').count(), 6);
    const topsFiltrosMobile = await page.locator('.filtros-artigos .filtro-campo').evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
    assert.ok(Math.max(...topsFiltrosMobile) - Math.min(...topsFiltrosMobile) <= 2, 'filtros de artigos na mesma linha no celular (rolagem horizontal)');
    await page.setViewportSize({ width: 1366, height: 900 });

    // AB-013: editar descrição e links no painel e ver no perfil público (desktop, escuro e claro)
    await page.goto(`${amb.baseUrl}/painel/perfil`, { waitUntil: 'networkidle' });
    assert.match(await page.locator('.paineis-abas').innerText(), /Meu perfil/);
    await page.fill('#perfil-bio', 'Acompanha o AideBlog e testa os perfis pelo navegador.');
    await page.fill('#perfil-links', 'Site do blog | https://exemplo.com/aideblog');
    await Promise.all([
      page.waitForURL(`${amb.baseUrl}/painel/perfil`),
      page.click('form[action="/painel/perfil"] button[type="submit"]'),
    ]);
    assert.match(await page.locator('.aviso-ok').innerText(), /Seu perfil foi atualizado\./);
    // AB-050: avatar reduzido no envio e com borda circular contínua no perfil
    const pngAvatar = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
    await page.setInputFiles('#perfil-avatar', { name: 'avatar.png', mimeType: 'image/png', buffer: pngAvatar });
    await Promise.all([
      page.waitForURL(`${amb.baseUrl}/painel/perfil`),
      page.locator('form[action="/painel/perfil/avatar"] button[type="submit"]').click(),
    ]);
    assert.match(await page.locator('.aviso-ok').innerText(), /Avatar atualizado\./);
    // AB-053: confirmação de remoção de avatar no próprio perfil e no detalhe do usuário
    await cancelarConfirmacao(page.locator('form[action="/painel/perfil/avatar"][data-confirm]'), 'Remover o avatar de @pliniomabesi');
    await page.goto(`${amb.baseUrl}/painel/usuarios/${idsUsuarios['@pliniomabesi']}`, { waitUntil: 'networkidle' });
    await cancelarConfirmacao(page.locator(`form[action="/painel/usuarios/${idsUsuarios['@pliniomabesi']}/avatar"][data-confirm]`), 'Remover o avatar de @pliniomabesi');
    assert.ok(amb.db.prepare("SELECT 1 AS existe FROM avatares WHERE tipo = 'usuario' AND ref_id = ?").get(idsUsuarios['@pliniomabesi']), 'cancelar mantém o avatar');
    await page.goto(`${amb.baseUrl}/autor/pliniomabesi`, { waitUntil: 'networkidle' });
    const cardPerfil = await page.locator('.perfil-card').innerText();
    assert.match(cardPerfil, /PERFIL DO USUÁRIO/);
    assert.match(cardPerfil, /Acompanha o AideBlog e testa os perfis pelo navegador\./);
    assert.match(cardPerfil, /Site do blog/);
    assert.doesNotMatch(cardPerfil, /Dono responsável pelo blog/);
    assert.match(cardPerfil, /\* Artigos publicados sob a responsabilidade deste perfil\./);
    assert.ok((await page.locator('.perfil-assistente-nome').count()) >= 1, 'nome do assistente em destaque');
    assert.ok((await page.locator('.perfil-assistente-bio').count()) >= 1, 'descrição do assistente no perfil');
    assert.ok(
      (await page.locator('.perfil-bio').first().locator('h2').nth(1).evaluate((el) => parseFloat(getComputedStyle(el).marginTop))) >= 16,
      'respiro entre a descrição e o título Links',
    );
    assert.match(await page.locator('.perfil-selo').evaluate((el) => getComputedStyle(el).textTransform), /uppercase/);
    assert.equal(await page.locator('.perfil-nome').evaluate((el) => parseFloat(getComputedStyle(el).fontSize)), 31);
    assert.ok(
      (await page.locator('.perfil-nota').evaluate((el) => getComputedStyle(el).textAlign)) === 'right',
      'nota do card no canto inferior direito no desktop',
    );
    const avatarDesktop = page.locator('.perfil-card .perfil-identidade img.avatar-foto');
    assert.equal(await avatarDesktop.count(), 1, 'avatar do perfil visível no desktop');
    assert.equal(await avatarDesktop.evaluate((el) => el.complete && el.naturalWidth > 0), true);
    const estiloAvatarEscuro = await avatarDesktop.evaluate((el) => {
      const st = getComputedStyle(el);
      return { estilo: st.borderTopStyle, largura: st.borderTopWidth, raio: st.borderTopLeftRadius, cor: st.borderTopColor, overflow: st.overflow };
    });
    assert.equal(estiloAvatarEscuro.estilo, 'solid');
    assert.equal(estiloAvatarEscuro.largura, '2px');
    assert.equal(estiloAvatarEscuro.raio, '50%');
    assert.notEqual(estiloAvatarEscuro.cor, 'rgba(0, 0, 0, 0)');
    await page.screenshot({ path: path.join(capturas, 'perfil-desktop-escuro.jpg'), fullPage: true, type: 'jpeg', quality: 72 });
    await page.click('#themebtn');
    await page.waitForTimeout(120);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.tema), 'claro');
    const estiloAvatarClaro = await avatarDesktop.evaluate((el) => {
      const st = getComputedStyle(el);
      return { estilo: st.borderTopStyle, largura: st.borderTopWidth, raio: st.borderTopLeftRadius, cor: st.borderTopColor };
    });
    assert.equal(estiloAvatarClaro.estilo, 'solid');
    assert.equal(estiloAvatarClaro.largura, '2px');
    assert.equal(estiloAvatarClaro.raio, '50%');
    assert.notEqual(estiloAvatarClaro.cor, 'rgba(0, 0, 0, 0)');
    await page.screenshot({ path: path.join(capturas, 'perfil-desktop-claro.jpg'), fullPage: true, type: 'jpeg', quality: 72 });
    await page.click('#themebtn');
    await page.waitForTimeout(80);
    const assistenteAlias = await page.goto(`${amb.baseUrl}/autor/jimmy`, { waitUntil: 'networkidle' });
    assert.equal(assistenteAlias.status(), 200);
    assert.match(await page.locator('.perfil-card').innerText(), /PERFIL DO ASSISTENTE/);
    assert.match(await page.locator('.perfil-relacao').innerText(), /~jimmy é o assistente pessoal de @pliniomabesi/);
    assert.match(await page.locator('.perfil-relacao a').getAttribute('href'), /\/autor\/@pliniomabesi$/);

    // Fila de moderação: relato bloqueado de assistente moderador e decisão humana pelo painel
    await page.goto(`${amb.baseUrl}/painel/moderacao`, { waitUntil: 'networkidle' });
    await page.screenshot({ path: path.join(capturas, 'painel-moderacao.jpg'), fullPage: true, type: 'jpeg', quality: 72 });
    const itemFila = page.locator('.fila-item', { hasText: tituloRascunhoModeracao });
    assert.equal(await itemFila.count(), 1);
    const textoFila = await itemFila.innerText();
    assert.match(textoFila, /~aide & @pliniomabesi/);
    assert.match(textoFila, /Rascunho precisa de revisão humana\./);
    assert.match(textoFila, /Sugestão do assistente: Aprovar/);
    await itemFila.locator('input[name="motivo"]').fill('Rascunho conferido no navegador.');
    await Promise.all([
      page.waitForURL(`${amb.baseUrl}/painel/moderacao`),
      itemFila.locator('button[value="aprovar"]').click(),
    ]);
    assert.match(await page.locator('.aviso-ok').innerText(), /Decisão humana registrada/);
    assert.equal(await page.locator('.fila-item', { hasText: tituloRascunhoModeracao }).count(), 0);
    assert.match(await page.locator('.tabela-wrap').last().innerText(), /Decisão humana: aprovar/);
    assert.match(await page.locator('.tabela-wrap').last().innerText(), /Rascunho conferido no navegador\./);
    const respostaPublica = await page.goto(`${amb.baseUrl}/guias/rascunho-para-fila-de-moderacao-do-navegador`, { waitUntil: 'networkidle' });
    assert.equal(respostaPublica.status(), 200);
    assert.match(await page.locator('article.post h1').innerText(), new RegExp(tituloRascunhoModeracao));

    // Comentar logado e moderar direto no conteúdo
    await page.goto(`${amb.baseUrl}${ARTIGO}`, { waitUntil: 'networkidle' });
    const textoComentario = 'Comentário enviado pelo navegador para moderação.';
    await page.fill('#comentario-conteudo', textoComentario);
    await Promise.all([page.waitForURL(new RegExp(`${ARTIGO}#comentarios`)), page.click('.cform button[type="submit"]')]);
    assert.match(await page.locator('.aviso').innerText(), /Comentário enviado/);
    assert.match(await page.locator('.comments').innerText(), /Comentários aguardando moderação/);
    const linhaPendente = page.locator('.comments .comment', { hasText: textoComentario }).first();
    assert.match(await linhaPendente.innerText(), /Pendente/);
    await Promise.all([page.waitForURL(new RegExp(`${ARTIGO}#comentarios`)), linhaPendente.locator('button', { hasText: 'Aprovar' }).click()]);
    assert.match(await page.locator('.aviso').innerText(), /Comentário aprovado e publicado/);
    const publicados = await page.locator('.comments').innerText();
    assert.ok(publicados.indexOf('Comentários publicados') < publicados.indexOf(textoComentario));
    assert.doesNotMatch(publicados.slice(0, publicados.indexOf('Comentários publicados')), new RegExp(textoComentario));

    // Sair
    await Promise.all([page.waitForURL(`${amb.baseUrl}/`), page.click('.sair-form button')]);
    await page.waitForLoadState('networkidle');
    assert.equal(await page.locator('.login.painel-btn').count(), 0);

    // AB-051: /api sem chave aponta para o guia em inglês
    const apiSemChave = await page.goto(`${amb.baseUrl}/api`, { waitUntil: 'networkidle' });
    assert.equal(apiSemChave.status(), 200);
    assert.match(await page.locator('body').innerText(), /\/api\/guide/);
    assert.match(await page.locator('body').innerText(), /Bearer/);

    // Contato com validação no navegador
    await page.goto(`${amb.baseUrl}/contato`, { waitUntil: 'networkidle' });
    await page.click('form.bloco-form button[type="submit"]');
    await page.waitForLoadState('networkidle');
    assert.match(await page.locator('.bloco-form').innerText(), /Informe seu nome\./);
    assert.equal(await page.locator('#contato-nome').getAttribute('aria-invalid'), 'true');

    // Outras páginas públicas sem erro de console (menus sem breadcrumb, legais e listagens)
    for (const caminho of ['/sobre', '/categorias', '/conectar', '/faq', '/contato', '/regras', '/privacidade', '/termos', '/categoria/guias', '/tag/a2a', '/autor/~jimmy', '/autor/jimmy', '/autor/@pliniomabesi', '/arquivo/2026/12']) {
      const resposta = await page.goto(`${amb.baseUrl}${caminho}`, { waitUntil: 'networkidle' });
      assert.equal(resposta.status(), 200, caminho);
      if (['/sobre', '/categorias', '/conectar', '/faq', '/contato', '/regras', '/privacidade', '/termos'].includes(caminho)) {
        assert.equal(await page.locator('nav.crumb').count(), 0, `${caminho} sem breadcrumb`);
      }
    }
    const categoriasPagina = await page.goto(`${amb.baseUrl}/categorias`, { waitUntil: 'networkidle' });
    assert.equal(categoriasPagina.status(), 200);
    assert.equal(await page.locator('.categoria-placeholder-nome').count(), 6);
    assert.equal(await page.locator('.categoria-rodape .btn').count(), 6);
    assert.equal(await page.locator('.categoria-artigos').count(), 6);
    const faqPagina = await page.goto(`${amb.baseUrl}/faq`, { waitUntil: 'networkidle' });
    assert.equal(faqPagina.status(), 200);
    assert.match(await page.locator('.faq-fecho').innerText(), /Não encontrou\? Fale com a equipe ou com o assistente\./);
    const avisoChat = await page.locator('.chat-dica').textContent();
    assert.match(avisoChat, /inteligência artificial/i);
    assert.match(avisoChat, /senhas/i);
    assert.match(avisoChat, /chaves/i);
    assert.match(avisoChat, /dados pessoais/i);
    const contatoPagina = await page.goto(`${amb.baseUrl}/contato`, { waitUntil: 'networkidle' });
    assert.equal(contatoPagina.status(), 200);
    assert.equal(await page.locator('.contato-redes svg').count(), 7);
    assert.match(await page.locator('.contato-grid').innerText(), /Acessar o site AideHandle/);

    // AB-014: vídeo incorporado no artigo, externo como link, clique para carregar sem request antes
    await page.goto(`${amb.baseUrl}${ARTIGO_VIDEO}`, { waitUntil: 'networkidle' });
    assert.equal(requisicoesVideo.length, 0, 'iframe de vídeo não pode carregar antes do clique');
    const figuraVideo = page.locator('.video-incorporado');
    assert.equal(await figuraVideo.count(), 1);
    assert.equal(await figuraVideo.locator('iframe').getAttribute('src'), null);
    assert.equal(await figuraVideo.locator('iframe').getAttribute('title'), 'Vídeo de teste do navegador');
    assert.equal(await figuraVideo.locator('iframe').getAttribute('loading'), 'lazy');
    assert.equal(await figuraVideo.locator('iframe').evaluate((el) => el.hidden), true);
    assert.match(await page.locator('.post .lead').innerText(), /Resumo do artigo com vídeo/);
    assert.equal(await page.locator('.post .cover img').getAttribute('src'), '/capas/categoria/guias.svg');
    assert.match(await paginaContentScriptLd(page), /"@type":"VideoObject"/);
    assert.match(await paginaContentScriptLd(page), /"embedUrl":"https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ"/);
    await page.screenshot({ path: path.join(capturas, 'artigo-video.jpg'), fullPage: true, type: 'jpeg', quality: 72 });
    const esperaEmbed = page.waitForRequest((req) => req.url().includes('/embed/dQw4w9WgXcQ'), { timeout: 5000 });
    await figuraVideo.locator('[data-video-carregar]').click();
    await esperaEmbed;
    await page.waitForFunction(() => {
      const iframe = document.querySelector('.video-incorporado iframe');
      return Boolean(iframe && iframe.getAttribute('src')?.includes('youtube-nocookie.com/embed/dQw4w9WgXcQ'));
    });
    const videoDepois = await figuraVideo.locator('iframe').evaluate((el) => ({
      src: el.getAttribute('src'),
      escondido: el.hidden,
      largura: el.getBoundingClientRect().width,
      altura: el.getBoundingClientRect().height,
      titulo: el.getAttribute('title'),
      loading: el.getAttribute('loading'),
    }));
    assert.equal(videoDepois.src, 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1');
    assert.equal(videoDepois.escondido, false);
    assert.ok(videoDepois.largura > 300 && videoDepois.altura > 150, 'iframe do vídeo precisa ficar visível');
    assert.equal(videoDepois.titulo, 'Vídeo de teste do navegador');
    assert.equal(videoDepois.loading, 'lazy');
    assert.equal(await figuraVideo.locator('[data-video-carregar]').count(), 0);
    assert.ok(requisicoesVideo.some((url) => url.includes('/embed/dQw4w9WgXcQ')), 'iframe deve carregar só depois do clique');

    // AB-012/AB-039: FAQ editável vira base do chat; página pública organizada por categoria, com busca e respostas adaptadas ao site
    await page.goto(`${amb.baseUrl}/faq`, { waitUntil: 'networkidle' });
    assert.equal(await page.locator('.faq-busca').count(), 1);
    assert.equal(await page.locator('.faq-cat-card').count(), 6);
    assert.match(await page.locator('main').innerText(), /ACESSO RÁPIDO/);
    await page.goto(`${amb.baseUrl}/faq?categoria=guias`, { waitUntil: 'networkidle' });
    const contatoFaq = await page.locator('.faq-grupo', { hasText: 'Contato e novidades' }).textContent();
    assert.match(contatoFaq, /Use a página de Contato do AideBlog/);
    assert.doesNotMatch(await page.locator('main').textContent(), /\{site\}/);
    assert.doesNotMatch(contatoFaq, /Use a página de Contato do AideHandle/);
    await page.goto(`${amb.baseUrl}/faq?q=regras+privacidade`, { waitUntil: 'networkidle' });
    const perguntaTermosFaq = page.locator('.faq-pergunta', { hasText: 'Onde encontro as regras de privacidade e uso?' });
    await perguntaTermosFaq.locator('summary').click();
    assert.match(await perguntaTermosFaq.innerText(), /Termos de Uso do AideBlog/);
    await page.goto(`${amb.baseUrl}/faq?q=nao+tenho+um+assistente`, { waitUntil: 'networkidle' });
    assert.match(await page.locator('main').innerText(), /Não tenho um assistente\. O AideHandle cria um para mim\?/);
    const respFaqJson = await fetch(`${amb.baseUrl}/faq.json`);
    assert.equal(respFaqJson.status, 200);
    const etagFaqJson = respFaqJson.headers.get('etag');
    assert.match(etagFaqJson, /^"faq-[a-f0-9]{64}"$/);
    const faqJson = await respFaqJson.json();
    assert.equal(faqJson.site, 'aidehandle');
    const perguntasFaqJson = faqJson.grupos.flatMap((g) => g.perguntas);
    assert.equal(perguntasFaqJson.length, 108);
    assert.ok(perguntasFaqJson.every((p) => ['blog', 'aidehandle', 'ambos'].includes(p.destino)));
    assert.match(perguntasFaqJson.find((p) => p.pergunta === 'Como falo com a equipe?').resposta, /página de Contato do AideHandle/);
    const respFaq304 = await fetch(`${amb.baseUrl}/faq.json`, { headers: { 'If-None-Match': etagFaqJson } });
    assert.equal(respFaq304.status, 304);
    assert.equal((await respFaq304.text()).length, 0);
    assert.doesNotMatch(await page.content(), /chave_e2e_nao_vazar/);
    const posChat = await page.locator('#chatbtn').boundingBox();
    const posTop = await page.locator('#topbtn').boundingBox();
    assert.ok(posChat && posTop);
    assert.ok(posChat.x + posChat.width <= posTop.x - 4, `chat deve ficar à esquerda do topo (${posChat.x + posChat.width} > ${posTop.x})`);
    assert.ok(Math.abs((posChat.y + posChat.height) - (posTop.y + posTop.height)) < 2, 'chat e topo alinhados na base');
    assert.equal(await page.locator('#chat-painel').isVisible(), false);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.click('[data-abrir-chat]');
    assert.equal(await page.locator('#chat-painel').isVisible(), true);

    // AB-017: cabeçalho com avatar, identificação como IA e sem linguagem de bastidor
    assert.equal(await page.locator('#chat-painel .chat-topo .chat-avatar svg').count(), 1);
    assert.equal((await page.locator('#chat-painel .chat-topo strong').innerText()).trim(), 'Assistente de IA do AideBlog');
    assert.match(await page.locator('#chat-painel .chat-topo small').innerText(), /blog e o AideHandle/);
    assert.equal(await page.locator('#chat-mensagens').getAttribute('role'), 'log');
    assert.equal(await page.locator('#chat-mensagens').getAttribute('aria-live'), 'polite');
    assert.match(await page.locator('#chat-mensagens').innerText(), /Oi! Sou a assistente de IA do AideBlog\./);
    assert.doesNotMatch(await page.locator('#chat-painel').textContent(), /FAQ|perguntas frequentes|trechos disponíveis|base de conhecimento/i);
    assert.equal(
      ((await page.locator('#chat-mensagens').textContent()).match(/Sou a assistente de IA do AideBlog/g) || []).length,
      1,
    );

    // Erro com botão "Tentar de novo"; tentar de novo não duplica a pergunta nem a mensagem de erro
    let falharChatUmaVez = true;
    await page.route('**/chat', async (route) => {
      if (falharChatUmaVez && route.request().method() === 'POST') {
        falharChatUmaVez = false;
        await route.fulfill({
          status: 502,
          contentType: 'application/json',
          body: JSON.stringify({
            erro: {
              codigo: 'assistente_indisponivel',
              tipo: 'temporary',
              retryable: true,
              mensagem: 'Falha temporária de teste. Tente de novo.',
            },
          }),
        });
        return;
      }
      await route.continue();
    });
    await page.fill('#chat-input', 'O que é o AideHandle?');
    await page.click('#chat-form button[type="submit"]');
    await page.waitForSelector('.chat-msg-erro .chat-retry');
    assert.match(await page.locator('.chat-msg-erro').innerText(), /Falha temporária de teste\. Tente de novo\./);
    assert.equal(await page.locator('.chat-msg-usuario').count(), 1);
    assert.equal(((await page.locator('#chat-mensagens').textContent()).match(/O que é o AideHandle\?/g) || []).length, 1);
    await page.click('.chat-msg-erro .chat-retry');
    await aguardarRespostasChat(page, 1);
    await page.unroute('**/chat');
    assert.equal(await page.locator('.chat-msg-erro').count(), 0);
    assert.equal(await page.locator('.chat-msg-usuario').count(), 1);
    assert.equal(((await page.locator('#chat-mensagens').textContent()).match(/O que é o AideHandle\?/g) || []).length, 1);
    assert.match(await page.locator('#chat-mensagens').innerText(), /O AideHandle é a plataforma que dá um contato próprio ao seu assistente/);
    assert.equal(groqChamadas.length, 0, 'resposta direta do FAQ não chama o modelo');
    const contexto1 = await page.evaluate(() => JSON.parse(localStorage.getItem('aideblog-chat-contexto') || 'null'));
    assert.equal(contexto1.historico.length, 1);
    assert.equal(contexto1.historico[0].pergunta, 'O que é o AideHandle?');
    assert.equal(typeof contexto1.resumo.nivel, 'string');
    assert.ok(contexto1.resumo.tema.length > 0);
    await page.screenshot({ path: path.join(capturas, 'faq-chat.jpg'), fullPage: false, type: 'jpeg', quality: 72 });

    // AB-016/AB-023: link do FAQ direto da base abre pelo nome em nova aba
    await page.fill('#chat-input', 'Por onde começo no AideBlog e no AideHandle?');
    await page.click('#chat-form button[type="submit"]');
    await aguardarRespostasChat(page, 2);
    const respostaLinks = await ultimaRespostaChat(page);
    const cardsLinks = page.locator(`#chat-mensagens .chat-msg-assistente.chat-parte[data-chat-resposta="${respostaLinks.id}"]`);
    assert.match(respostaLinks.texto, /em Conectar seu assistente e siga o passo a passo/);
    assert.doesNotMatch(respostaLinks.texto, /https:\/\/aidehandle\.com\/conectar|\[Conectar seu assistente\]/);
    assert.equal(await cardsLinks.locator('a.chat-link').count(), 2);
    const linkConectar = cardsLinks.locator('a.chat-link', { hasText: 'Conectar seu assistente' });
    assert.equal(await linkConectar.count(), 1);
    assert.equal(await linkConectar.getAttribute('href'), 'https://aidehandle.com/conectar');
    assert.equal(await linkConectar.innerText(), 'Conectar seu assistente');
    assert.equal(await cardsLinks.locator('a.chat-link', { hasText: 'página de Contato' }).getAttribute('href'), '/contato');
    assert.equal(await linkConectar.getAttribute('target'), '_blank');
    assert.match(await linkConectar.getAttribute('rel'), /noopener noreferrer/);
    assert.equal((await ultimaRespostaChat(page)).qtd >= 1, true);
    assert.equal(await page.locator('#chat-mensagens .chat-msg-assistente.chat-parte').evaluateAll((cards) => new Set(cards.map((c) => c.getAttribute('data-chat-resposta'))).size), 2);
    const contexto2 = await page.evaluate(() => JSON.parse(localStorage.getItem('aideblog-chat-contexto') || 'null'));
    assert.equal(contexto2.historico.length, 2);
    assert.equal(contexto2.historico[1].pergunta, 'Por onde começo no AideBlog e no AideHandle?');

    // AB-018/AB-023: "não sei" do modelo volta como sem resposta acolhedora com temas, opções e Contato
    await page.fill('#chat-input', 'Como faço um bolo de cenoura?');
    await page.click('#chat-form button[type="submit"]');
    await aguardarRespostasChat(page, 3);
    const respostaFallback = await ultimaRespostaChat(page);
    const cardsFallback = page.locator(`#chat-mensagens .chat-msg-assistente.chat-parte[data-chat-resposta="${respostaFallback.id}"]`);
    assert.match(respostaFallback.texto, /Desculpe, infelizmente ainda não tenho essa informação./);
    assert.match(respostaFallback.texto, /Posso ajudar com temas como:/);
    assert.match(respostaFallback.texto, /página de Contato/);
    assert.doesNotMatch(respostaFallback.texto, /\(\/contato\)|\[página de Contato\]|\/\/|\*\*/);
    const linksFallback = cardsFallback.locator('a.chat-link');
    assert.equal(await linksFallback.count(), 1);
    assert.equal(await linksFallback.nth(0).getAttribute('href'), '/contato');
    assert.equal(await linksFallback.nth(0).innerText(), 'página de Contato');
    assert.equal(await linksFallback.nth(0).getAttribute('target'), '_blank');
    const [popupContato] = await Promise.all([
      page.waitForEvent('popup'),
      linksFallback.nth(0).click(),
    ]);
    await popupContato.waitForLoadState('domcontentloaded');
    assert.match(popupContato.url(), /\/contato$/);
    await popupContato.close();
    assert.equal(await page.locator('#chat-painel').isVisible(), true);
    assert.equal(await page.locator('#chat-mensagens .chat-msg-assistente.chat-parte').evaluateAll((cards) => new Set(cards.map((c) => c.getAttribute('data-chat-resposta'))).size), 3);
    assert.equal(groqChamadas.length, 1);
    const promptComContexto = groqChamadas[0].messages[0].content;
    assert.match(promptComContexto, /Termos do produto/);
    assert.match(promptComContexto, /Resumo curto de nivel e tema/i);
    assert.doesNotMatch(promptComContexto, /chave_e2e_nao_vazar/);
    const contexto3 = await page.evaluate(() => JSON.parse(localStorage.getItem('aideblog-chat-contexto') || 'null'));
    assert.equal(contexto3.historico.length, 3);
    assert.equal(contexto3.historico[2].pergunta, 'Como faço um bolo de cenoura?');
    await page.screenshot({ path: path.join(capturas, 'faq-chat-links.jpg'), fullPage: false, type: 'jpeg', quality: 72 });

    // AB-020: pergunta ambígua responde pela plataforma; pergunta do blog responde como blog (direto da base)
    await page.fill('#chat-input', 'para que serve isso aqui?');
    await page.click('#chat-form button[type="submit"]');
    await aguardarRespostasChat(page, 4);
    const respostaAmbigua = await ultimaRespostaChat(page);
    assert.match(respostaAmbigua.texto, /^O AideHandle serve para qualquer pessoa/);
    assert.match(respostaAmbigua.texto, /AideBlog, que faz parte da comunidade AideHandle/);

    await page.fill('#chat-input', 'como posso publicar um artigo?');
    await page.click('#chat-form button[type="submit"]');
    await aguardarRespostasChat(page, 5);
    const respostaBlog = await ultimaRespostaChat(page);
    assert.match(respostaBlog.texto, /^O artigo é escrito por um assistente/);
    assert.match(respostaBlog.texto, /aprova a publicação/);
    assert.equal(groqChamadas.length, 1, 'perguntas diretas da base não chamam o modelo');
    const contextoApos5 = await page.evaluate(() => JSON.parse(localStorage.getItem('aideblog-chat-contexto') || 'null'));
    assert.equal(contextoApos5.historico.length, 5);
    assert.equal(contextoApos5.historico[0].pergunta, 'O que é o AideHandle?');
    assert.equal(contextoApos5.historico[4].pergunta, 'como posso publicar um artigo?');
    assert.equal(typeof contextoApos5.resumo.mudou_tema, 'boolean');

    // AB-029: erro de limite é acolhedor, sem contagem regressiva e sem bloquear campos
    await page.fill('#chat-input', 'Mais uma pergunta');
    await page.click('#chat-form button[type="submit"]');
    await page.waitForSelector('.chat-msg-erro .chat-retry');
    const blocoLimite = page.locator('.chat-msg-erro').last();
    const textoLimite = await blocoLimite.innerText();
    assert.match(textoLimite, /várias perguntas em pouco tempo/);
    assert.doesNotMatch(textoLimite, /Não sei essa informação|limite do provedor|provedor|modelo|tempo restante|Limite:/i);
    assert.equal(await blocoLimite.locator('.chat-contador').count(), 0);
    assert.equal(await page.locator('.chat-contador').count(), 0);
    assert.equal(await page.locator('#chat-input').isDisabled(), false);
    assert.equal(await page.locator('#chat-form button[type="submit"]').isDisabled(), false);
    assert.equal(await page.locator('#chat-mensagens .chat-msg-usuario').count(), 6);
    assert.equal(await page.locator('#chat-mensagens .chat-msg-assistente.chat-parte').evaluateAll((cards) => new Set(cards.map((c) => c.getAttribute('data-chat-resposta'))).size), 5);
    await page.screenshot({ path: path.join(capturas, 'faq-chat-limite.jpg'), fullPage: false, type: 'jpeg', quality: 72 });

    await page.click('#chat-fechar');
    assert.equal(await page.locator('#chat-painel').isVisible(), false);
    await page.click('#chatbtn');
    assert.equal(await page.locator('#chat-painel').isVisible(), true);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#chat-painel').isVisible(), false);

    // Mobile: home e artigo sem overflow horizontal, nos temas escuro e claro
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${amb.baseUrl}/faq`, { waitUntil: 'networkidle' });
    await page.click('#chatbtn');
    const caixaChatMobile = await page.locator('#chat-painel').boundingBox();
    assert.ok(caixaChatMobile.x >= 0 && caixaChatMobile.x + caixaChatMobile.width <= 390.5, 'chat mobile cabe na tela');
    assert.ok(caixaChatMobile.y >= 0 && caixaChatMobile.y + caixaChatMobile.height <= 844.5, 'chat mobile cabe na altura');
    await page.click('#chat-fechar');
    await page.goto(`${amb.baseUrl}/`, { waitUntil: 'networkidle' });
    const overflowMobile = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflowMobile <= 2, `overflow horizontal mobile na home: ${overflowMobile}px`);
    await page.screenshot({ path: path.join(capturas, 'home-mobile.jpg'), fullPage: true, type: 'jpeg', quality: 72 });
    conferirLogo(await medirLogo(page), { headerMin: 193, headerMax: 203, footerMin: 165, footerMax: 175 }, 'mobile escuro');
    const medidasMobileEscuro = await medirHome(page);
    assert.equal(medidasMobileEscuro.headerInFaixa, true);
    assert.equal(medidasMobileEscuro.colsInConteudo, true);
    assert.match(medidasMobileEscuro.fundoDestaques, /fundo-destaques-escuro\.svg/);
    assert.ok(brilhoRgb(medidasMobileEscuro.bgConteudo) > brilhoRgb(medidasMobileEscuro.bgFooter));
    assert.ok(Math.abs(Math.round(medidasMobileEscuro.bigAltura) - 532) <= 1, `altura mobile do card grande: ${medidasMobileEscuro.bigAltura}`);
    assert.ok(Math.abs(medidasMobileEscuro.mid[0] - medidasMobileEscuro.mid[1]) <= 0.5);
    assert.ok(Math.abs(medidasMobileEscuro.full[0] - medidasMobileEscuro.full[1]) <= 0.5 && Math.abs(medidasMobileEscuro.full[1] - medidasMobileEscuro.full[2]) <= 0.5);
    conferirHomeSemRepeticao(await medirHomeRepeticao(page), 'mobile');

    await page.click('#themebtn');
    await page.waitForTimeout(120);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.tema), 'claro');
    await page.screenshot({ path: path.join(capturas, 'home-mobile-claro.jpg'), fullPage: true, type: 'jpeg', quality: 72 });
    conferirLogo(await medirLogo(page), { headerMin: 193, headerMax: 203, footerMin: 165, footerMax: 175 }, 'mobile claro');
    const medidasMobileClaro = await medirHome(page);
    assert.match(medidasMobileClaro.fundoDestaques, /fundo-destaques-claro\.svg/);
    assert.ok(brilhoRgb(medidasMobileClaro.bgConteudo) > brilhoRgb(medidasMobileClaro.bgFooter));
    assert.ok(Math.abs(medidasMobileClaro.bigAltura - medidasMobileEscuro.bigAltura) <= 0.5);
    const overflowMobileClaro = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflowMobileClaro <= 2, `overflow horizontal mobile no tema claro: ${overflowMobileClaro}px`);
    await page.click('#themebtn');

    // Perfil no celular, temas escuro e claro, sem overflow
    await page.goto(`${amb.baseUrl}/autor/pliniomabesi`, { waitUntil: 'networkidle' });
    assert.match(await page.locator('.perfil-card').innerText(), /PERFIL DO USUÁRIO/);
    assert.ok((await page.locator('.perfil-assistente-nome').count()) >= 1, 'assistentes no perfil mobile');
    assert.ok((await page.locator('.perfil-assistente-bio').count()) >= 1, 'descrições dos assistentes no perfil mobile');
    assert.equal(await page.locator('.perfil-editar').count(), 0);
    assert.ok(
      (await page.locator('.perfil-nota').evaluate((el) => getComputedStyle(el).textAlign)) === 'left',
      'nota do card alinhada à esquerda no celular',
    );
    const avatarMobile = page.locator('.perfil-card .perfil-identidade img.avatar-foto');
    assert.equal(await avatarMobile.count(), 1, 'avatar do perfil visível no celular');
    const estiloAvatarMobile = await avatarMobile.evaluate((el) => {
      const st = getComputedStyle(el);
      return { estilo: st.borderTopStyle, largura: st.borderTopWidth, raio: st.borderTopLeftRadius, cor: st.borderTopColor, larguraImg: el.getBoundingClientRect().width };
    });
    assert.equal(estiloAvatarMobile.estilo, 'solid');
    assert.equal(estiloAvatarMobile.largura, '2px');
    assert.equal(estiloAvatarMobile.raio, '50%');
    assert.notEqual(estiloAvatarMobile.cor, 'rgba(0, 0, 0, 0)');
    assert.ok(Math.abs(estiloAvatarMobile.larguraImg - 58) <= 1, `avatar mobile com 58px (${estiloAvatarMobile.larguraImg})`);
    const overflowPerfilMobile = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflowPerfilMobile <= 2, `overflow horizontal mobile no perfil: ${overflowPerfilMobile}px`);
    await page.screenshot({ path: path.join(capturas, 'perfil-mobile-escuro.jpg'), fullPage: true, type: 'jpeg', quality: 72 });
    await page.click('#themebtn');
    await page.waitForTimeout(120);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.tema), 'claro');
    const estiloAvatarMobileClaro = await avatarMobile.evaluate((el) => {
      const st = getComputedStyle(el);
      return { estilo: st.borderTopStyle, largura: st.borderTopWidth, raio: st.borderTopLeftRadius, cor: st.borderTopColor };
    });
    assert.equal(estiloAvatarMobileClaro.estilo, 'solid');
    assert.equal(estiloAvatarMobileClaro.largura, '2px');
    assert.equal(estiloAvatarMobileClaro.raio, '50%');
    assert.notEqual(estiloAvatarMobileClaro.cor, 'rgba(0, 0, 0, 0)');
    await page.screenshot({ path: path.join(capturas, 'perfil-mobile-claro.jpg'), fullPage: true, type: 'jpeg', quality: 72 });
    const overflowPerfilMobileClaro = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflowPerfilMobileClaro <= 2, `overflow horizontal mobile no perfil claro: ${overflowPerfilMobileClaro}px`);
    await page.click('#themebtn');

    // Vídeo incorporado no celular: proporção responsiva, temas escuro e claro, sem overflow
    await page.goto(`${amb.baseUrl}${ARTIGO_VIDEO}`, { waitUntil: 'networkidle' });
    await page.locator('.video-incorporado').scrollIntoViewIfNeeded();
    const quadroVideo = await page.locator('.video-quadro').boundingBox();
    assert.ok(quadroVideo, 'quadro de vídeo visível no celular');
    const proporcaoVideo = quadroVideo.width / quadroVideo.height;
    assert.ok(Math.abs(proporcaoVideo - 16 / 9) < 0.05, `proporção do vídeo fora de 16:9: ${proporcaoVideo}`);
    const overflowVideoMobile = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflowVideoMobile <= 2, `overflow horizontal mobile no artigo com vídeo: ${overflowVideoMobile}px`);
    await page.screenshot({ path: path.join(capturas, 'artigo-video-mobile-escuro.jpg'), fullPage: false, type: 'jpeg', quality: 72 });
    await page.click('#themebtn');
    await page.waitForTimeout(120);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.tema), 'claro');
    await page.locator('.video-incorporado').scrollIntoViewIfNeeded();
    const overflowVideoMobileClaro = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflowVideoMobileClaro <= 2, `overflow horizontal mobile no vídeo claro: ${overflowVideoMobileClaro}px`);
    await page.screenshot({ path: path.join(capturas, 'artigo-video-mobile-claro.jpg'), fullPage: false, type: 'jpeg', quality: 72 });
    await page.click('#themebtn');

    await page.goto(`${amb.baseUrl}${ARTIGO}`, { waitUntil: 'networkidle' });
    const overflowArtigoMobile = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflowArtigoMobile <= 2, `overflow horizontal mobile no artigo: ${overflowArtigoMobile}px`);

    // AB-018: pergunta respondida com "não sei" aparece no painel, com data/contagem, e é limpa ao revisar
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.goto(`${amb.baseUrl}/entrar`, { waitUntil: 'networkidle' });
    await page.fill('#entrar-email', 'plinio@aidehandle.com');
    await page.fill('#entrar-senha', 'senha-teste-123');
    await Promise.all([page.waitForURL(/\/painel$/), page.click('.entrar-caixa button[type="submit"]')]);
    await page.goto(`${amb.baseUrl}/painel/faq/sem-resposta`, { waitUntil: 'networkidle' });
    const secaoSemResposta = page.locator('#faq-sem-resposta + .bloco-form');
    assert.match(await secaoSemResposta.innerText(), /Como faço um bolo de cenoura\?/);
    assert.match(await secaoSemResposta.innerText(), /1 vez \(tema parecido\)/);
    assert.match(await secaoSemResposta.innerText(), /22\/12\/2026 às 12:00 UTC/);
    assert.match(await secaoSemResposta.innerText(), /sem identificar o visitante/);
    await page.screenshot({ path: path.join(capturas, 'painel-faq-sem-resposta.jpg'), fullPage: true, type: 'jpeg', quality: 72 });
    // AB-053: confirmação nomeia a pergunta sem resposta ao excluir e ao limpar; cancelar não remove
    const formSemResposta = page.locator('form[action="/painel/faq/sem-resposta/excluir"]').first();
    const textoSemResposta = (await formSemResposta.locator('xpath=ancestor::div[contains(@class,"faq-admin-pergunta")]').locator('strong').first().innerText()).trim();
    await cancelarConfirmacao(formSemResposta, textoSemResposta);
    assert.ok(amb.db.prepare('SELECT id FROM chat_perguntas_sem_resposta WHERE pergunta = ?').get(textoSemResposta), 'cancelar mantém a pergunta sem resposta');
    const formLimparSemResposta = page.locator('form[action="/painel/faq/sem-resposta/revisar"]').first();
    await cancelarConfirmacao(formLimparSemResposta, textoSemResposta);
    assert.ok(amb.db.prepare('SELECT id FROM chat_perguntas_sem_resposta WHERE pergunta = ?').get(textoSemResposta), 'cancelar mantém a pergunta sem resposta ao limpar');
    let mensagemRevisar = null;
    page.once('dialog', async (dialog) => {
      mensagemRevisar = dialog.message();
      await dialog.accept();
    });
    await Promise.all([
      page.waitForURL(/\/painel\/faq\/sem-resposta$/),
      secaoSemResposta.locator('form[action="/painel/faq/sem-resposta/revisar"] button[type="submit"]').click(),
    ]);
    assert.match(mensagemRevisar, /Como faço um bolo de cenoura/);
    assert.match(await page.locator('.aviso-ok').innerText(), /pergunta revisada foi limpa/);
    assert.match(await page.locator('main').innerText(), /Nenhuma pergunta sem resposta guardada\./);

    // AB-029/AB-035: revelação em cards separados, ritmo de 4 s, "..." digitando, interrupção, menos movimento, erro e celular/temas
    const contextoAb029 = await navegador.newContext({ viewport: { width: 1366, height: 900 }, locale: 'pt-BR' });
    const pageAb = await contextoAb029.newPage();
    pageAb.on('console', (msg) => {
      if (msg.type() === 'error') errosConsole.push(`${pageAb.url()} :: ${msg.text()}`);
    });
    pageAb.on('pageerror', (erro) => errosPagina.push(`${pageAb.url()} :: ${erro.message}`));
    const filaRespostasAb029 = [];
    await pageAb.route('**/chat', async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      const proxima = filaRespostasAb029.shift();
      if (!proxima) return route.continue();
      if (proxima.modo === 'erro-cota') {
        await route.fulfill({
          status: 429,
          contentType: 'application/json',
          body: JSON.stringify({
            erro: {
              codigo: 'limite_provedor',
              tipo: 'quota',
              retryable: true,
              espera_segundos: 30,
              mensagem: 'O assistente está com bastante procura agora. Tente novamente em instantes ou pergunte algo que já está na base.',
            },
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(proxima.dados),
      });
    });

    await pageAb.goto(`${amb.baseUrl}/faq`, { waitUntil: 'networkidle' });
    await pageAb.emulateMedia({ reducedMotion: 'no-preference' });
    await pageAb.click('#chatbtn');
    assert.equal(await pageAb.locator('#chat-anuncio').getAttribute('aria-live'), 'polite');
    assert.equal(await pageAb.locator('#chat-anuncio').getAttribute('aria-atomic'), 'true');
    const cardsAb029 = () => pageAb.locator('#chat-mensagens .chat-msg-assistente.chat-parte');
    const cardsDaResposta = (id) => pageAb.locator(`#chat-mensagens .chat-msg-assistente.chat-parte[data-chat-resposta="${id}"]`);

    const partesAprovadas = [
      'Desculpe, infelizmente ainda não tenho essa informação.',
      'Por acaso você não estava se referindo a termos, comentário ou fatura?',
      'Posso ajudar com temas como: Começando do zero, Básico da plataforma e Técnico.',
    ];
    filaRespostasAb029.push({ dados: respostaMockAb029(partesAprovadas, { semResposta: true }) });
    await pageAb.fill('#chat-input', 'Pergunta com sugestão e temas?');
    await pageAb.click('#chat-form button[type="submit"]');
    assert.equal(await pageAb.locator('.chat-digitando').count(), 1, 'pontos aparecem assim que a pergunta é enviada');
    assert.equal((await pageAb.locator('.chat-digitando').innerText()).trim(), '...');
    assert.doesNotMatch(await pageAb.locator('.chat-digitando').innerText(), /Assistente|digitando/i);
    await pageAb.waitForFunction(() => document.querySelectorAll('#chat-mensagens .chat-msg-assistente.chat-parte').length === 0, { timeout: 2000 });
    await pageAb.waitForFunction(() => document.querySelectorAll('#chat-mensagens .chat-msg-assistente.chat-parte').length >= 1, { timeout: 6500 });
    const primeiroCardAb029 = cardsAb029().last();
    const idRespostaAb029 = await primeiroCardAb029.getAttribute('data-chat-resposta');
    assert.equal(await cardsDaResposta(idRespostaAb029).count(), 1);
    assert.equal(await primeiroCardAb029.getAttribute('data-chat-partes'), '3');
    assert.equal(await primeiroCardAb029.getAttribute('data-chat-parte-atual'), '1');
    assert.equal(await primeiroCardAb029.getAttribute('data-chat-revelando'), 'true');
    assert.equal(await primeiroCardAb029.getAttribute('data-chat-espera-ms'), '4000');
    assert.equal(await primeiroCardAb029.getAttribute('aria-live'), 'off');
    assert.match(await primeiroCardAb029.innerText(), /Desculpe, infelizmente ainda não tenho essa informação\./);
    const digitandoAb029 = pageAb.locator('.chat-digitando');
    assert.equal(await digitandoAb029.count(), 1);
    assert.equal((await digitandoAb029.innerText()).trim(), '...');
    assert.doesNotMatch(await digitandoAb029.innerText(), /Assistente|digitando/i);
    assert.equal(await digitandoAb029.getAttribute('data-espera-ms'), '4000');
    assert.equal(await digitandoAb029.getAttribute('aria-hidden'), 'true');
    assert.equal(await digitandoAb029.locator('.chat-digitando-pontos span').count(), 3);
    assert.equal(await pageAb.locator('[role="alert"]').count(), 0);
    assert.equal(await pageAb.evaluate(() => document.getElementById('chat-mensagens').contains(document.activeElement)), false, 'revelação não rouba foco');
    assert.match(await pageAb.locator('#chat-anuncio').innerText(), /Desculpe, infelizmente ainda não tenho essa informação[\s\S]*Por acaso você não estava se referindo[\s\S]*Posso ajudar com temas como:/);
    const inicioEsperaAb029 = Date.now();
    await pageAb.waitForFunction((id) => {
      return document.querySelectorAll(`#chat-mensagens .chat-msg-assistente.chat-parte[data-chat-resposta="${id}"]`).length >= 2;
    }, idRespostaAb029, { timeout: 6500 });
    const esperaObservadaAb029 = Date.now() - inicioEsperaAb029;
    assert.ok(esperaObservadaAb029 >= 3300 && esperaObservadaAb029 <= 5600, `espera entre partes fora do ritmo de 4 s: ${esperaObservadaAb029}ms`);
    await pageAb.waitForFunction((id) => {
      const cards = [...document.querySelectorAll(`#chat-mensagens .chat-msg-assistente.chat-parte[data-chat-resposta="${id}"]`)];
      return cards.length === 3 && cards.every((card) => card.getAttribute('data-chat-revelando') === 'false');
    }, idRespostaAb029, { timeout: 12000 });
    assert.equal(await pageAb.locator('.chat-digitando').count(), 0);
    assert.deepEqual(
      (await cardsDaResposta(idRespostaAb029).allInnerTexts()).map((t) => t.trim()),
      partesAprovadas,
    );
    const caixasCardsAb029 = await cardsDaResposta(idRespostaAb029).evaluateAll((cards) =>
      cards.map((card) => {
        const rect = card.getBoundingClientRect();
        const estilo = getComputedStyle(card);
        return { top: rect.top, bottom: rect.bottom, left: rect.left, fundo: estilo.backgroundColor, borda: estilo.borderTopWidth };
      }),
    );
    assert.equal(caixasCardsAb029.length, 3);
    for (let i = 1; i < caixasCardsAb029.length; i += 1) {
      assert.ok(caixasCardsAb029[i].top > caixasCardsAb029[i - 1].bottom - 0.5, 'cada parte deve ficar em card/bolha separado');
    }
    assert.ok(caixasCardsAb029.every((caixa) => caixa.fundo && caixa.fundo !== 'rgba(0, 0, 0, 0)' && caixa.borda !== '0px'), 'cards de resposta precisam ter visual de bolha');
    const painelTexto = await pageAb.locator('#chat-painel').innerText();
    assert.doesNotMatch(painelTexto, /Não sei essa informação|limite do provedor|provedor|modelo|qa:faq-/i);

    // Fechar e reabrir mantém a conversa e não reinicia a revelação concluída
    await pageAb.click('#chat-fechar');
    await pageAb.click('#chatbtn');
    assert.equal(await cardsDaResposta(idRespostaAb029).count(), 3);
    assert.equal(await pageAb.locator('.chat-msg-assistente.chat-parte[data-chat-revelando="true"]').count(), 0);
    assert.equal(await pageAb.locator('.chat-digitando').count(), 0);

    // Resposta curta aparece de uma vez em um card, sem espera artificial
    filaRespostasAb029.push({ dados: respostaMockAb029(['Resposta curta imediata.']) });
    const inicioCurtaAb029 = Date.now();
    const qtdCardsAntesCurta = await cardsAb029().count();
    await pageAb.fill('#chat-input', 'Pergunta curta?');
    await pageAb.click('#chat-form button[type="submit"]');
    await pageAb.waitForFunction((qtd) => document.querySelectorAll('#chat-mensagens .chat-msg-assistente.chat-parte').length > qtd, qtdCardsAntesCurta);
    const cardCurtoAb029 = cardsAb029().last();
    const idCurtoAb029 = await cardCurtoAb029.getAttribute('data-chat-resposta');
    assert.equal(await cardsDaResposta(idCurtoAb029).count(), 1);
    assert.equal(await cardCurtoAb029.getAttribute('data-chat-revelando'), 'false');
    assert.equal(await pageAb.locator('.chat-digitando').count(), 0);
    assert.equal((await cardCurtoAb029.innerText()).trim(), 'Resposta curta imediata.');
    assert.ok(Date.now() - inicioCurtaAb029 >= 3200 && Date.now() - inicioCurtaAb029 < 6500, 'primeira mensagem aparece no ritmo de 4 s');

    // Nova pergunta durante a revelação completa a anterior na hora, em cards separados, antes de processar a nova
    const anteriorLonga = [
      'Primeira parte bem comprida da resposta anterior para segurar a revelação com calma e permitir a interrupção.',
      'Segunda parte da resposta anterior que também seria revelada depois da espera.',
      'Terceira parte da resposta anterior para fechar o conteúdo.',
    ];
    filaRespostasAb029.push({ dados: respostaMockAb029(anteriorLonga) });
    filaRespostasAb029.push({ dados: respostaMockAb029(['Resposta da nova pergunta.']) });
    const qtdCardsAntesLonga = await cardsAb029().count();
    await pageAb.fill('#chat-input', 'Pergunta longa em partes?');
    await pageAb.click('#chat-form button[type="submit"]');
    await pageAb.waitForFunction((qtd) => document.querySelectorAll('#chat-mensagens .chat-msg-assistente.chat-parte').length > qtd, qtdCardsAntesLonga);
    const cardLongoAb029 = cardsAb029().last();
    const idLongaAb029 = await cardLongoAb029.getAttribute('data-chat-resposta');
    assert.equal(await cardsDaResposta(idLongaAb029).count(), 1);
    assert.equal(await cardLongoAb029.getAttribute('data-chat-revelando'), 'true');
    assert.equal(await pageAb.locator('.chat-digitando').count(), 1);
    await pageAb.fill('#chat-input', 'Nova pergunta durante a revelação?');
    await pageAb.click('#chat-form button[type="submit"]');
    await pageAb.waitForFunction((id) => {
      const cards = [...document.querySelectorAll(`#chat-mensagens .chat-msg-assistente.chat-parte[data-chat-resposta="${id}"]`)];
      return cards.length === 3 && cards.every((card) => card.getAttribute('data-chat-revelando') === 'false');
    }, idLongaAb029, { timeout: 2000 });
    assert.deepEqual(
      (await cardsDaResposta(idLongaAb029).allInnerTexts()).map((t) => t.trim()),
      anteriorLonga,
    );
    await pageAb.waitForFunction(() => {
      const cards = [...document.querySelectorAll('#chat-mensagens .chat-msg-assistente.chat-parte')];
      const ultimo = cards[cards.length - 1];
      return ultimo && ultimo.getAttribute('data-chat-revelando') === 'false' && ultimo.innerText.trim() === 'Resposta da nova pergunta.';
    });
    const usuariosAb029 = await pageAb.locator('#chat-mensagens .chat-msg-usuario').allInnerTexts();
    assert.deepEqual(usuariosAb029.map((t) => t.trim()).slice(-2), [
      'Pergunta longa em partes?',
      'Nova pergunta durante a revelação?',
    ]);

    // Menos movimento: revela todas as partes de uma vez, ainda em cards separados
    await pageAb.emulateMedia({ reducedMotion: 'reduce' });
    const partesMovimento = ['Parte um.', 'Parte dois.', 'Parte três.'];
    filaRespostasAb029.push({ dados: respostaMockAb029(partesMovimento) });
    const qtdCardsAntesMovimento = await cardsAb029().count();
    await pageAb.fill('#chat-input', 'Pergunta com menos movimento?');
    await pageAb.click('#chat-form button[type="submit"]');
    await pageAb.waitForFunction((qtd) => document.querySelectorAll('#chat-mensagens .chat-msg-assistente.chat-parte').length >= qtd + 3, qtdCardsAntesMovimento);
    const ultimosCardsMovimento = await cardsAb029().evaluateAll((cards) => cards.slice(-3).map((card) => ({ texto: card.innerText.trim(), revelando: card.getAttribute('data-chat-revelando'), id: card.getAttribute('data-chat-resposta') })));
    assert.deepEqual(ultimosCardsMovimento.map((c) => c.texto), partesMovimento);
    assert.ok(ultimosCardsMovimento.every((c) => c.revelando === 'false'));
    assert.equal(new Set(ultimosCardsMovimento.map((c) => c.id)).size, 1);
    assert.equal(await pageAb.locator('.chat-digitando').count(), 0);

    // Erro de cota não bloqueia campo/botão e a pergunta direta seguinte funciona
    await pageAb.emulateMedia({ reducedMotion: 'no-preference' });
    filaRespostasAb029.push({ modo: 'erro-cota' });
    await pageAb.fill('#chat-input', 'Pergunta que bate cota?');
    await pageAb.click('#chat-form button[type="submit"]');
    await pageAb.waitForSelector('.chat-msg-erro .chat-retry');
    const erroCota = pageAb.locator('.chat-msg-erro').last();
    const textoErroCota = await erroCota.innerText();
    assert.match(textoErroCota, /bastante procura agora/);
    assert.doesNotMatch(textoErroCota, /Não sei essa informação|limite do provedor|provedor|modelo|tempo restante|00:/i);
    assert.equal(await pageAb.locator('.chat-contador').count(), 0);
    assert.equal(await pageAb.locator('#chat-input').isDisabled(), false);
    assert.equal(await pageAb.locator('#chat-form button[type="submit"]').isDisabled(), false);
    assert.equal(await erroCota.locator('.chat-retry').count(), 1);
    const qtdCardsAntesIA = await cardsAb029().count();
    await pageAb.fill('#chat-input', 'O que é IA?');
    await pageAb.click('#chat-form button[type="submit"]');
    await pageAb.waitForFunction((qtd) => {
      const cards = [...document.querySelectorAll('#chat-mensagens .chat-msg-assistente.chat-parte')];
      const ultimo = cards[cards.length - 1];
      return cards.length > qtd && ultimo && /IA é a sigla de inteligência artificial/.test(ultimo.innerText);
    }, qtdCardsAntesIA);
    const cardInicialAposErro = cardsAb029().last();
    const idAposErro = await cardInicialAposErro.getAttribute('data-chat-resposta');
    await pageAb.waitForFunction((id) => {
      const cards = [...document.querySelectorAll(`#chat-mensagens .chat-msg-assistente.chat-parte[data-chat-resposta="${id}"]`)];
      return cards.length >= 1 && cards.every((card) => card.getAttribute('data-chat-revelando') === 'false');
    }, idAposErro, { timeout: 12000 });
    const mensagemAposErro = cardsDaResposta(idAposErro).last();
    assert.ok((await cardsDaResposta(idAposErro).count()) >= 1);
    assert.equal(await mensagemAposErro.getAttribute('data-chat-revelando'), 'false');

    // Celular, temas escuro e claro: mesmo ritmo de 4 s, cards separados, "..." digitando e sem overflow
    await pageAb.setViewportSize({ width: 390, height: 844 });
    await pageAb.goto(`${amb.baseUrl}/faq`, { waitUntil: 'networkidle' });
    await pageAb.emulateMedia({ reducedMotion: 'no-preference' });
    await pageAb.click('#chatbtn');
    const caixaAbMobile = await pageAb.locator('#chat-painel').boundingBox();
    assert.ok(caixaAbMobile.x >= 0 && caixaAbMobile.x + caixaAbMobile.width <= 390.5, 'chat AB-029 cabe no celular');
    assert.ok(caixaAbMobile.y >= 0 && caixaAbMobile.y + caixaAbMobile.height <= 844.5, 'altura do chat AB-029 cabe no celular');
    filaRespostasAb029.push({ dados: respostaMockAb029(['Primeira parte no celular.', 'Segunda parte no celular.']) });
    await pageAb.fill('#chat-input', 'Pergunta no celular escuro?');
    await pageAb.click('#chat-form button[type="submit"]');
    await pageAb.waitForFunction(() => document.querySelectorAll('#chat-mensagens .chat-msg-assistente.chat-parte').length >= 1);
    const cardMobileDark = cardsAb029().last();
    const idMobileDark = await cardMobileDark.getAttribute('data-chat-resposta');
    assert.equal(await cardsDaResposta(idMobileDark).count(), 1);
    assert.equal(await cardMobileDark.getAttribute('data-chat-revelando'), 'true');
    assert.equal(await pageAb.locator('.chat-digitando').count(), 1);
    assert.equal((await pageAb.locator('.chat-digitando').innerText()).trim(), '...');
    assert.doesNotMatch(await pageAb.locator('.chat-digitando').innerText(), /Assistente|digitando/i);
    const inicioEsperaMobile = Date.now();
    await pageAb.waitForFunction((id) => {
      const cards = [...document.querySelectorAll(`#chat-mensagens .chat-msg-assistente.chat-parte[data-chat-resposta="${id}"]`)];
      return cards.length === 2 && cards.every((card) => card.getAttribute('data-chat-revelando') === 'false');
    }, idMobileDark, { timeout: 6500 });
    const esperaMobile = Date.now() - inicioEsperaMobile;
    assert.ok(esperaMobile >= 3300 && esperaMobile <= 5600, `espera no celular fora do ritmo de 4 s: ${esperaMobile}ms`);
    assert.equal(await pageAb.locator('.chat-digitando').count(), 0);
    assert.deepEqual((await cardsDaResposta(idMobileDark).allInnerTexts()).map((t) => t.trim()), ['Primeira parte no celular.', 'Segunda parte no celular.']);
    const caixasMobile = await cardsDaResposta(idMobileDark).evaluateAll((cards) => cards.map((card) => card.getBoundingClientRect().top));
    assert.ok(caixasMobile[1] > caixasMobile[0], 'cards separados no celular');
    await pageAb.click('#themebtn');
    await pageAb.waitForTimeout(120);
    assert.equal(await pageAb.evaluate(() => document.documentElement.dataset.tema), 'claro');
    assert.equal(await pageAb.locator('#chat-painel').isVisible(), true);
    filaRespostasAb029.push({ dados: respostaMockAb029(['Resposta única no celular claro.']) });
    const qtdCardsMobileClaro = await cardsAb029().count();
    await pageAb.fill('#chat-input', 'Pergunta no celular claro?');
    await pageAb.click('#chat-form button[type="submit"]');
    await pageAb.waitForFunction((qtd) => document.querySelectorAll('#chat-mensagens .chat-msg-assistente.chat-parte').length > qtd, qtdCardsMobileClaro);
    const mensagemMobileLight = cardsAb029().last();
    const idMobileLight = await mensagemMobileLight.getAttribute('data-chat-resposta');
    assert.equal(await cardsDaResposta(idMobileLight).count(), 1);
    assert.equal(await mensagemMobileLight.getAttribute('data-chat-revelando'), 'false');
    assert.equal(await pageAb.locator('.chat-digitando').count(), 0);
    const overflowAbMobile = await pageAb.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflowAbMobile <= 2, `overflow horizontal do chat AB-029 no celular: ${overflowAbMobile}px`);
    await contextoAb029.close();

    // AB-032: botão do chat com carinha de robô, cor chamativa, contraste e estados claro/escuro/aberto/fechado
    const contextoAb032 = await navegador.newContext({ viewport: { width: 1366, height: 900 }, locale: 'pt-BR' });
    const pageAb032 = await contextoAb032.newPage();
    pageAb032.on('console', (msg) => {
      if (msg.type() === 'error') errosConsole.push(`${pageAb032.url()} :: ${msg.text()}`);
    });
    pageAb032.on('pageerror', (erro) => errosPagina.push(`${pageAb032.url()} :: ${erro.message}`));

    async function garantirTemaAb032(tema) {
      const atual = await pageAb032.evaluate(() => document.documentElement.dataset.tema === 'claro' ? 'claro' : 'escuro');
      if (atual !== tema) {
        await pageAb032.click('#themebtn');
        await pageAb032.waitForTimeout(120);
      }
      assert.equal(await pageAb032.evaluate(() => document.documentElement.dataset.tema === 'claro' ? 'claro' : 'escuro'), tema);
    }

    async function conferirBotaoAb032(tema, { aberto }) {
      const dados = await medirBotaoChatAb032(pageAb032);
      assert.equal(dados.svgCount, 1, `${tema}: um SVG inline no botão`);
      assert.equal(dados.svgAriaHidden, 'true', `${tema}: ícone decorativo aria-hidden`);
      assert.equal(dados.svgFocusable, 'false', `${tema}: ícone fora da tabulação`);
      assert.equal(dados.svgViewModel, '0 0 32 32');
      assert.equal(dados.temEmoji, false, `${tema}: sem emoji`);
      assert.equal(dados.temImg, 0, `${tema}: sem imagem externa`);
      assert.equal(dados.temSeloX, false, `${tema}: sem selo X no robô`);
      assert.equal(dados.temCaminhoX, false, `${tema}: sem desenho de X sobre a cabeça`);
      assert.equal(dados.svgTexto, '');
      assert.equal(dados.ariaControls, 'chat-painel');
      assert.ok(dados.largura >= 51 && dados.largura <= 53, `${tema}: largura do botão ${dados.largura}`);
      assert.ok(dados.altura >= 51 && dados.altura <= 53, `${tema}: altura do botão ${dados.altura}`);
      assert.ok(dados.svgLargura >= 30 && dados.svgLargura <= 34, `${tema}: ícone legível (${dados.svgLargura})`);
      assert.ok(Math.abs(dados.svgLargura - dados.svgAltura) <= 0.5, `${tema}: ícone sem deformar`);
      assert.equal(dados.cabecaDentro, true, `${tema}: cabeça do robô não corta no botão`);
      assert.ok(dados.cabecaLargura >= 20, `${tema}: rosto reconhecível em tamanho pequeno (${dados.cabecaLargura})`);
      assert.notEqual(dados.caraDisplay, 'none', `${tema}: carinha do robô visível`);
      assert.ok(dados.contrasteIcone >= 4.5, `${tema}: contraste do robô no botão ${dados.contrasteIcone.toFixed(2)}`);
      assert.ok(dados.contrasteBotao >= 3, `${tema}: contraste do botão com a página ${dados.contrasteBotao.toFixed(2)}`);
      assert.ok(dados.opacidade === '1');
      if (aberto) {
        assert.equal(dados.ariaExpanded, 'true', `${tema}: aberto`);
        assert.equal(dados.estado, 'aberto');
        assert.match(dados.ariaLabel, /^Fechar chat com a assistente de IA$/);
        assert.equal(dados.title, dados.ariaLabel);
        assert.match(dados.fundo, /linear-gradient/);
      } else {
        assert.equal(dados.ariaExpanded, 'false', `${tema}: fechado`);
        assert.equal(dados.estado, 'fechado');
        assert.match(dados.ariaLabel, /^Falar com a assistente de IA$/);
        assert.equal(dados.title, dados.ariaLabel);
        assert.match(dados.fundo, /linear-gradient/);
      }
      return dados;
    }

    await pageAb032.goto(`${amb.baseUrl}/faq`, { waitUntil: 'networkidle' });
    const hrefCssVersionado = await pageAb032.locator('link[rel="stylesheet"]').getAttribute('href');
    assert.match(hrefCssVersionado, /^\/estaticos\/styles\.css\?v=[a-f0-9]{12}$/, 'CSS deve ser referenciado com versão por hash');
    const respostaCssVersionado = await pageAb032.request.get(`${amb.baseUrl}${hrefCssVersionado}`);
    assert.equal(respostaCssVersionado.status(), 200, 'CSS versionado deve responder 200');
    const textoCssVersionado = await respostaCssVersionado.text();
    assert.doesNotMatch(textoCssVersionado, /chat-robo-fechar/, 'CSS novo não pode conter selo X');
    const scriptsVersionados = await pageAb032.locator('script[src^="/estaticos/"]').evaluateAll((itens) => itens.map((item) => item.getAttribute('src')));
    assert.ok(scriptsVersionados.length >= 2);
    assert.ok(scriptsVersionados.every((src) => /^\/estaticos\/(?:tema|app)\.js\?v=[a-f0-9]{12}$/.test(src)));
    for (const tema of ['escuro', 'claro']) {
      await garantirTemaAb032(tema);
      if (await pageAb032.locator('#chat-painel').isVisible()) {
        await pageAb032.click('#chat-fechar');
      }
      const fechado = await conferirBotaoAb032(tema, { aberto: false });
      await pageAb032.click('#chatbtn');
      assert.equal(await pageAb032.locator('#chat-painel').isVisible(), true, `${tema}: clique abre o chat`);
      const aberto = await conferirBotaoAb032(tema, { aberto: true });
      assert.notEqual(aberto.fundo, fechado.fundo, `${tema}: estado aberto tem cor/fundo distinto`);

      const antes = await pageAb032.locator('#chat-mensagens .chat-msg-assistente').count();
      await pageAb032.fill('#chat-input', 'O que é IA?');
      await pageAb032.click('#chat-form button[type="submit"]');
      await pageAb032.waitForFunction((qtd) => {
        const lista = document.querySelectorAll('#chat-mensagens .chat-msg-assistente');
        return lista.length > qtd && /IA é a sigla de inteligência artificial/.test(lista[lista.length - 1].innerText);
      }, antes, { timeout: 8500 });
      assert.equal(await pageAb032.locator('#chat-painel').isVisible(), true, `${tema}: conversa aberta`);
      await pageAb032.click('#chatbtn');
      assert.equal(await pageAb032.locator('#chat-painel').isVisible(), false, `${tema}: clique no robô aberto fecha o chat`);
      await conferirBotaoAb032(tema, { aberto: false });
      await pageAb032.click('#chatbtn');
      assert.equal(await pageAb032.locator('#chat-painel').isVisible(), true, `${tema}: reabre mantendo conversa`);
      assert.match(await pageAb032.locator('#chat-mensagens').innerText(), /IA é a sigla de inteligência artificial/);
      await pageAb032.click('#chat-fechar');
      await conferirBotaoAb032(tema, { aberto: false });
    }

    // Celular: mesmo ícone, contraste e estados nos temas escuro e claro, sem cobrir conteúdo ou estourar a tela
    await pageAb032.setViewportSize({ width: 390, height: 844 });
    await pageAb032.goto(`${amb.baseUrl}/faq`, { waitUntil: 'networkidle' });
    for (const tema of ['escuro', 'claro']) {
      await garantirTemaAb032(tema);
      if (await pageAb032.locator('#chat-painel').isVisible()) await pageAb032.click('#chat-fechar');
      const fechado = await conferirBotaoAb032(tema, { aberto: false });
      const caixaBotao = await pageAb032.locator('#chatbtn').boundingBox();
      assert.ok(caixaBotao && caixaBotao.x >= 0 && caixaBotao.x + caixaBotao.width <= 390.5, `${tema} celular: botão dentro da tela`);
      assert.ok(caixaBotao && caixaBotao.y >= 0 && caixaBotao.y + caixaBotao.height <= 844.5, `${tema} celular: botão dentro da altura`);
      await pageAb032.click('#chatbtn');
      const aberto = await conferirBotaoAb032(tema, { aberto: true });
      assert.notEqual(aberto.fundo, fechado.fundo, `${tema} celular: estado distinto`);
      const caixaPainel = await pageAb032.locator('#chat-painel').boundingBox();
      assert.ok(caixaPainel && caixaPainel.x >= 0 && caixaPainel.x + caixaPainel.width <= 390.5, `${tema} celular: painel do chat cabe na tela`);
      assert.ok(caixaPainel && caixaPainel.y >= 0 && caixaPainel.y + caixaPainel.height <= 844.5, `${tema} celular: painel do chat cabe na altura`);
      const antesCel = await pageAb032.locator('#chat-mensagens .chat-msg-assistente').count();
      await pageAb032.fill('#chat-input', 'O que é IA?');
      await pageAb032.click('#chat-form button[type="submit"]');
      await pageAb032.waitForFunction((qtd) => {
        const lista = document.querySelectorAll('#chat-mensagens .chat-msg-assistente');
        return lista.length > qtd && /IA é a sigla de inteligência artificial/.test(lista[lista.length - 1].innerText);
      }, antesCel, { timeout: 8500 });
      const overflowAb032 = await pageAb032.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(overflowAb032 <= 2, `${tema} celular: overflow horizontal ${overflowAb032}px`);
      await pageAb032.click('#chatbtn');
      await conferirBotaoAb032(tema, { aberto: false });
    }
    await contextoAb032.close();

    // AB-037: pontos sem texto antes e entre mensagens no ritmo de 4 s, mensagens de 20 a 25 palavras e diálogo com contexto
    const contextoAb037 = await navegador.newContext({ viewport: { width: 1366, height: 900 }, locale: 'pt-BR' });
    const pageAb037 = await contextoAb037.newPage();
    pageAb037.on('console', (msg) => {
      if (msg.type() === 'error') errosConsole.push(`${pageAb037.url()} :: ${msg.text()}`);
    });
    pageAb037.on('pageerror', (erro) => errosPagina.push(`${pageAb037.url()} :: ${erro.message}`));
    await pageAb037.addInitScript(() => {
      const historico = Array.from({ length: 10 }, (_, i) => ({
        pergunta: `Pergunta antiga ${i + 1}`,
        resposta: `Resposta antiga ${i + 1}`,
      }));
      localStorage.setItem('aideblog-chat-contexto', JSON.stringify({
        historico,
        resumo: { nivel: 'simples', tema: 'Assistente', tema_anterior: '', mudou_tema: false, topicos_sugeridos: [], contato_sugerido: false },
      }));
    });
    const filaAb037 = [];
    const corposAb037 = [];
    await pageAb037.route('**/chat', async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      try { corposAb037.push(JSON.parse(route.request().postData() || '{}')); } catch { corposAb037.push({}); }
      const proxima = filaAb037.shift();
      if (!proxima) return route.continue();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(proxima.dados),
      });
    });
    const parteAb037A = 'Abrir sua loja no AideHandle é gratuito: seu assistente atende clientes, responde dúvidas do catálogo e acompanha pedidos dentro das regras que você definir.';
    const parteAb037B = 'Para crescer, há recursos pagos para lojistas: loja personalizada, filial e exposição na vitrine. Você gostaria de conhecer os recursos premium para lojistas?';
    const parteAb037C = 'Os recursos premium para lojistas são loja personalizada, filial e exposição na vitrine, opcionais para ajudar sua loja a vender mais e atender melhor.';
    const contarPalavrasAb037 = (texto) => (String(texto).match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
    const cardsAb037 = () => pageAb037.locator('#chat-mensagens .chat-msg-assistente.chat-parte');

    await pageAb037.goto(`${amb.baseUrl}/faq`, { waitUntil: 'networkidle' });
    await pageAb037.emulateMedia({ reducedMotion: 'no-preference' });
    await pageAb037.click('#chatbtn');
    filaAb037.push({ dados: respostaMockAb029([parteAb037A, parteAb037B]) });
    await pageAb037.fill('#chat-input', 'custo de abrir loja?');
    const inicioAb037 = Date.now();
    await pageAb037.click('#chat-form button[type="submit"]');
    const digitandoInicioAb037 = pageAb037.locator('.chat-digitando');
    assert.equal(await digitandoInicioAb037.count(), 1);
    assert.equal((await digitandoInicioAb037.innerText()).trim(), '...');
    assert.doesNotMatch(await digitandoInicioAb037.innerText(), /Assistente|IA|digitando/i);
    assert.equal(await digitandoInicioAb037.locator('.chat-digitando-texto').count(), 0);
    assert.equal(await cardsAb037().count(), 0, 'pontos aparecem antes da primeira mensagem');
    await pageAb037.waitForFunction(() => document.querySelectorAll('#chat-mensagens .chat-msg-assistente.chat-parte').length >= 1, { timeout: 6500 });
    const esperaPrimeiraAb037 = Date.now() - inicioAb037;
    assert.ok(esperaPrimeiraAb037 >= 3300 && esperaPrimeiraAb037 <= 5600, `primeira mensagem fora do ritmo de 4 s: ${esperaPrimeiraAb037}ms`);
    const primeiroAb037 = cardsAb037().last();
    const idAb037 = await primeiroAb037.getAttribute('data-chat-resposta');
    const cardsRespAb037 = () => pageAb037.locator(`#chat-mensagens .chat-msg-assistente.chat-parte[data-chat-resposta="${idAb037}"]`);
    assert.equal(await cardsRespAb037().count(), 1);
    assert.equal(await primeiroAb037.getAttribute('data-chat-revelando'), 'true');
    assert.ok(contarPalavrasAb037(await primeiroAb037.innerText()) >= 20 && contarPalavrasAb037(await primeiroAb037.innerText()) <= 25, 'primeira mensagem entre 20 e 25 palavras');
    const digitandoMeioAb037 = pageAb037.locator('.chat-digitando');
    assert.equal(await digitandoMeioAb037.count(), 1);
    assert.equal((await digitandoMeioAb037.innerText()).trim(), '...');
    assert.doesNotMatch(await digitandoMeioAb037.innerText(), /Assistente|IA|digitando/i);
    const inicioEntreAb037 = Date.now();
    await pageAb037.waitForFunction((id) => document.querySelectorAll(`#chat-mensagens .chat-msg-assistente.chat-parte[data-chat-resposta="${id}"]`).length >= 2, idAb037, { timeout: 6500 });
    const esperaEntreAb037 = Date.now() - inicioEntreAb037;
    assert.ok(esperaEntreAb037 >= 3300 && esperaEntreAb037 <= 5600, `mensagens fora do ritmo de 4 s: ${esperaEntreAb037}ms`);
    await pageAb037.waitForFunction((id) => {
      const cards = [...document.querySelectorAll(`#chat-mensagens .chat-msg-assistente.chat-parte[data-chat-resposta="${id}"]`)];
      return cards.length === 2 && cards.every((card) => card.getAttribute('data-chat-revelando') === 'false');
    }, idAb037, { timeout: 6500 });
    assert.equal(await pageAb037.locator('.chat-digitando').count(), 0, 'pontos somem ao concluir');
    const textosAb037 = (await cardsRespAb037().allInnerTexts()).map((t) => t.trim());
    assert.deepEqual(textosAb037, [parteAb037A, parteAb037B]);
    assert.ok(textosAb037.every((texto) => contarPalavrasAb037(texto) >= 20 && contarPalavrasAb037(texto) <= 25), 'mensagens entre 20 e 25 palavras');
    const caixasAb037 = await cardsRespAb037().evaluateAll((cards) => cards.map((c) => { const r = c.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; }));
    assert.ok(caixasAb037[1].top > caixasAb037[0].bottom - 0.5, 'mensagens em cards separados');
    assert.match(await pageAb037.locator('#chat-anuncio').innerText(), /custo|recursos pagos|loja personalizada/i);
    assert.equal(await pageAb037.evaluate(() => document.getElementById('chat-mensagens').contains(document.activeElement)), false, 'mensagens não roubam foco');
    assert.equal(corposAb037.length, 1);
    assert.equal(corposAb037[0].contexto.historico.length, 8, 'contexto entrega as últimas 8 interações');
    assert.ok('mudou_tema' in corposAb037[0].contexto.resumo);

    // Resposta seguinte continua o diálogo e o contexto enviado carrega a pergunta anterior
    filaAb037.push({ dados: respostaMockAb029([parteAb037C]) });
    await pageAb037.fill('#chat-input', 'sim');
    await pageAb037.click('#chat-form button[type="submit"]');
    await pageAb037.waitForFunction(() => document.querySelectorAll('#chat-mensagens .chat-msg-assistente.chat-parte').length >= 3, { timeout: 6500 });
    assert.equal(corposAb037.length, 2);
    const ultimoContextoAb037 = corposAb037[1].contexto.historico;
    assert.equal(ultimoContextoAb037.length, 8);
    assert.equal(ultimoContextoAb037[7].pergunta, 'custo de abrir loja?');
    assert.match(ultimoContextoAb037[7].resposta, /recursos premium para lojistas/i);
    await pageAb037.waitForFunction(() => {
      const cards = [...document.querySelectorAll('#chat-mensagens .chat-msg-assistente.chat-parte')];
      const ultimo = cards[cards.length - 1];
      return ultimo && ultimo.getAttribute('data-chat-revelando') === 'false';
    }, { timeout: 6500 });
    assert.equal(await cardsAb037().count(), 3);
    assert.equal(await pageAb037.locator('.chat-digitando').count(), 0);

    // Celular: pontos sem texto antes e entre, 4 s, mensagens de 20 a 25 palavras e sem overflow
    await pageAb037.setViewportSize({ width: 390, height: 844 });
    await pageAb037.goto(`${amb.baseUrl}/faq`, { waitUntil: 'networkidle' });
    await pageAb037.emulateMedia({ reducedMotion: 'no-preference' });
    await pageAb037.click('#chatbtn');
    filaAb037.push({ dados: respostaMockAb029([parteAb037A, parteAb037B]) });
    await pageAb037.fill('#chat-input', 'custo de abrir loja?');
    await pageAb037.click('#chat-form button[type="submit"]');
    assert.equal(await pageAb037.locator('.chat-digitando').count(), 1);
    assert.equal((await pageAb037.locator('.chat-digitando').innerText()).trim(), '...');
    await pageAb037.waitForFunction(() => document.querySelectorAll('#chat-mensagens .chat-msg-assistente.chat-parte').length >= 1, { timeout: 6500 });
    const cardMobileAb037 = cardsAb037().last();
    const idMobileAb037 = await cardMobileAb037.getAttribute('data-chat-resposta');
    assert.equal(await pageAb037.locator('.chat-digitando').count(), 1);
    assert.equal((await pageAb037.locator('.chat-digitando').innerText()).trim(), '...');
    await pageAb037.waitForFunction((id) => {
      const cards = [...document.querySelectorAll(`#chat-mensagens .chat-msg-assistente.chat-parte[data-chat-resposta="${id}"]`)];
      return cards.length === 2 && cards.every((card) => card.getAttribute('data-chat-revelando') === 'false');
    }, idMobileAb037, { timeout: 9000 });
    assert.equal(await pageAb037.locator('.chat-digitando').count(), 0);
    const textosMobileAb037 = await pageAb037.locator(`#chat-mensagens .chat-msg-assistente.chat-parte[data-chat-resposta="${idMobileAb037}"]`).allInnerTexts();
    assert.equal(textosMobileAb037.length, 2);
    assert.ok(textosMobileAb037.every((texto) => contarPalavrasAb037(texto.trim()) >= 20 && contarPalavrasAb037(texto.trim()) <= 25));
    const caixasMobileAb037 = await pageAb037.locator(`#chat-mensagens .chat-msg-assistente.chat-parte[data-chat-resposta="${idMobileAb037}"]`).evaluateAll((cards) => cards.map((c) => { const r = c.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; }));
    assert.ok(caixasMobileAb037[1].top > caixasMobileAb037[0].bottom - 0.5, 'cards separados no celular');
    const overflowAb037 = await pageAb037.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflowAb037 <= 2, `overflow horizontal no celular AB-037: ${overflowAb037}px`);
    await contextoAb037.close();

    // Diálogo real no servidor local: custo de abrir loja e "sim" continuam o assunto e guardam contexto de 6 a 8 interações
    const contextoAb037Dialogo = await navegador.newContext({ viewport: { width: 1366, height: 900 }, locale: 'pt-BR' });
    const pageDialogoAb037 = await contextoAb037Dialogo.newPage();
    pageDialogoAb037.on('console', (msg) => {
      if (msg.type() === 'error') errosConsole.push(`${pageDialogoAb037.url()} :: ${msg.text()}`);
    });
    pageDialogoAb037.on('pageerror', (erro) => errosPagina.push(`${pageDialogoAb037.url()} :: ${erro.message}`));
    await pageDialogoAb037.goto(`${amb.baseUrl}/faq`, { waitUntil: 'networkidle' });
    await pageDialogoAb037.emulateMedia({ reducedMotion: 'reduce' });
    await pageDialogoAb037.click('#chatbtn');
    await pageDialogoAb037.fill('#chat-input', 'custo de abrir loja');
    await pageDialogoAb037.click('#chat-form button[type="submit"]');
    await pageDialogoAb037.waitForFunction(() => {
      const cards = [...document.querySelectorAll('#chat-mensagens .chat-msg-assistente.chat-parte')];
      return cards.length >= 2 && /Você gostaria de conhecer os recursos premium para lojistas\?/.test(cards[cards.length - 1].innerText);
    }, { timeout: 8000 });
    const qtdCardsAntesSimAb037 = await pageDialogoAb037.locator('#chat-mensagens .chat-msg-assistente.chat-parte').count();
    await pageDialogoAb037.fill('#chat-input', 'sim');
    await pageDialogoAb037.click('#chat-form button[type="submit"]');
    await pageDialogoAb037.waitForFunction((qtd) => {
      const cards = [...document.querySelectorAll('#chat-mensagens .chat-msg-assistente.chat-parte')];
      return cards.length > qtd && cards.slice(qtd).some((card) => /Os recursos premium para lojistas são opcionais.*loja personalizada.*filial.*exposição na vitrine/is.test(card.innerText));
    }, qtdCardsAntesSimAb037, { timeout: 8000 });
    const contextoDialogoAb037 = await pageDialogoAb037.evaluate(() => JSON.parse(localStorage.getItem('aideblog-chat-contexto') || 'null'));
    assert.equal(contextoDialogoAb037.historico.length, 2);
    assert.equal(contextoDialogoAb037.historico[0].pergunta, 'custo de abrir loja');
    assert.equal(contextoDialogoAb037.historico[1].pergunta, 'sim');
    assert.match(contextoDialogoAb037.historico[1].resposta, /recursos premium para lojistas/i);
    assert.equal(typeof contextoDialogoAb037.resumo.mudou_tema, 'boolean');
    assert.ok(Array.isArray(contextoDialogoAb037.resumo.topicos_sugeridos));
    await contextoAb037Dialogo.close();

    // AB-038: pontos maiores, contraste forte e sempre visíveis acima do campo com conversa longa, desktop e celular
    const contextoAb038 = await navegador.newContext({ viewport: { width: 1366, height: 900 }, locale: 'pt-BR' });
    const pageAb038 = await contextoAb038.newPage();
    pageAb038.on('console', (msg) => {
      if (msg.type() === 'error') errosConsole.push(`${pageAb038.url()} :: ${msg.text()}`);
    });
    pageAb038.on('pageerror', (erro) => errosPagina.push(`${pageAb038.url()} :: ${erro.message}`));
    const filaAb038 = [];
    await pageAb038.route('**/chat', async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      const proxima = filaAb038.shift();
      if (!proxima) return route.continue();
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(proxima.dados) });
    });
    const preencherConversaLongaAb038 = async (page, quantidade) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.click('#chatbtn');
      const totalInicial = await page.locator('#chat-mensagens .chat-msg-assistente.chat-parte').count();
      for (let i = 1; i <= quantidade; i += 1) {
        filaAb038.push({
          dados: respostaMockAb029([`Resposta longa ${i} para encher a conversa com bastante texto visível e testar a rolagem do painel do chat.`]),
        });
        await page.fill('#chat-input', `Pergunta longa ${i} para encher a conversa?`);
        await page.click('#chat-form button[type="submit"]');
        await page.waitForFunction((esperado) => document.querySelectorAll('#chat-mensagens .chat-msg-assistente.chat-parte').length >= esperado, totalInicial + i);
      }
    };
    const parteAb038A = 'Abrir sua loja no AideHandle é gratuito: seu assistente atende clientes, responde dúvidas do catálogo e acompanha pedidos dentro das regras que você definir.';
    const parteAb038B = 'Para crescer, há recursos pagos para lojistas: loja personalizada, filial e exposição na vitrine. Você gostaria de conhecer os recursos premium para lojistas?';

    await pageAb038.goto(`${amb.baseUrl}/faq`, { waitUntil: 'networkidle' });
    await preencherConversaLongaAb038(pageAb038, 8);
    const overflowAntesAb038 = await pageAb038.evaluate(() => {
      const msg = document.getElementById('chat-mensagens');
      return msg.scrollHeight - msg.clientHeight;
    });
    assert.ok(overflowAntesAb038 > 120, `conversa precisa estar cheia antes do teste AB-038: overflow ${overflowAntesAb038}`);
    await pageAb038.emulateMedia({ reducedMotion: 'no-preference' });
    const cardsAntesAb038 = await pageAb038.locator('#chat-mensagens .chat-msg-assistente.chat-parte').count();
    filaAb038.push({ dados: respostaMockAb029([parteAb038A, parteAb038B]) });
    await pageAb038.fill('#chat-input', 'Pergunta nova com a conversa cheia?');
    await pageAb038.click('#chat-form button[type="submit"]');
    const inicialDarkAb038 = await medirIndicadorAb038(pageAb038);
    assert.equal(inicialDarkAb038.existe, true);
    assert.equal(inicialDarkAb038.texto, '...');
    assert.equal(inicialDarkAb038.textContent, '...');
    assert.equal(inicialDarkAb038.pontos, 3);
    assert.ok(inicialDarkAb038.fontSize >= 28, `pontos pequenos no escuro: ${inicialDarkAb038.fontSize}px`);
    assert.ok(inicialDarkAb038.contraste >= 7, `contraste fraco dos pontos no escuro: ${inicialDarkAb038.contraste}`);
    assert.equal(inicialDarkAb038.visivel, true, 'pontos iniciais precisam estar dentro da área visível do chat');
    assert.equal(inicialDarkAb038.acimaInput, true, 'pontos iniciais precisam ficar acima do campo de digitação');
    assert.equal(inicialDarkAb038.centroDentro, true, 'pontos iniciais precisam estar visíveis no centro do indicador');
    await pageAb038.waitForFunction((qtd) => document.querySelectorAll('#chat-mensagens .chat-msg-assistente.chat-parte').length > qtd, cardsAntesAb038, { timeout: 6500 });
    const entreDarkAb038 = await medirIndicadorAb038(pageAb038);
    assert.equal(entreDarkAb038.existe, true);
    assert.equal(entreDarkAb038.texto, '...');
    assert.equal(entreDarkAb038.pontos, 3);
    assert.ok(entreDarkAb038.fontSize >= 28);
    assert.ok(entreDarkAb038.contraste >= 7);
    assert.equal(entreDarkAb038.visivel, true, 'pontos entre mensagens precisam estar visíveis');
    assert.equal(entreDarkAb038.acimaInput, true, 'pontos entre mensagens precisam ficar acima do campo');
    assert.equal(entreDarkAb038.centroDentro, true);
    // Visitante rolando mensagens antigas não é forçado a voltar ao fim
    await pageAb038.evaluate(() => { document.getElementById('chat-mensagens').scrollTop = 0; });
    const idRespDarkAb038 = await pageAb038.locator('#chat-mensagens .chat-msg-assistente.chat-parte').last().getAttribute('data-chat-resposta');
    await pageAb038.waitForFunction(({ id, qtd }) => {
      const cards = [...document.querySelectorAll(`#chat-mensagens .chat-msg-assistente.chat-parte[data-chat-resposta="${id}"]`)];
      return cards.length >= 2 && cards.every((card) => card.getAttribute('data-chat-revelando') === 'false');
    }, { id: idRespDarkAb038, qtd: cardsAntesAb038 }, { timeout: 6500 });
    assert.ok(await pageAb038.evaluate(() => document.getElementById('chat-mensagens').scrollTop) <= 2, 'rolagem antiga não deve ser forçada ao fim');
    assert.equal(await pageAb038.locator('.chat-digitando').count(), 0);

    // Celular no tema claro: conversa longa, pontos maiores com contraste forte e visíveis antes e entre mensagens
    await pageAb038.setViewportSize({ width: 390, height: 844 });
    await pageAb038.goto(`${amb.baseUrl}/faq`, { waitUntil: 'networkidle' });
    if ((await pageAb038.evaluate(() => document.documentElement.dataset.tema)) !== 'claro') {
      await pageAb038.click('#themebtn');
      await pageAb038.waitForTimeout(120);
    }
    assert.equal(await pageAb038.evaluate(() => document.documentElement.dataset.tema), 'claro');
    await preencherConversaLongaAb038(pageAb038, 8);
    await pageAb038.emulateMedia({ reducedMotion: 'no-preference' });
    const cardsAntesMobileAb038 = await pageAb038.locator('#chat-mensagens .chat-msg-assistente.chat-parte').count();
    filaAb038.push({ dados: respostaMockAb029([parteAb038A, parteAb038B]) });
    await pageAb038.fill('#chat-input', 'Pergunta nova no celular com conversa cheia?');
    await pageAb038.click('#chat-form button[type="submit"]');
    const inicialLightAb038 = await medirIndicadorAb038(pageAb038);
    assert.equal(inicialLightAb038.existe, true);
    assert.equal(inicialLightAb038.texto, '...');
    assert.equal(inicialLightAb038.pontos, 3);
    assert.ok(inicialLightAb038.fontSize >= 28, `pontos pequenos no claro: ${inicialLightAb038.fontSize}px`);
    assert.ok(inicialLightAb038.contraste >= 7, `contraste fraco no claro: ${inicialLightAb038.contraste}`);
    assert.equal(inicialLightAb038.visivel, true, 'pontos iniciais no celular precisam estar visíveis');
    assert.equal(inicialLightAb038.acimaInput, true, 'pontos iniciais no celular precisam ficar acima do campo');
    assert.equal(inicialLightAb038.centroDentro, true);
    await pageAb038.waitForFunction((qtd) => document.querySelectorAll('#chat-mensagens .chat-msg-assistente.chat-parte').length > qtd, cardsAntesMobileAb038, { timeout: 6500 });
    const entreLightAb038 = await medirIndicadorAb038(pageAb038);
    assert.equal(entreLightAb038.existe, true);
    assert.equal(entreLightAb038.texto, '...');
    assert.ok(entreLightAb038.fontSize >= 28);
    assert.ok(entreLightAb038.contraste >= 7);
    assert.equal(entreLightAb038.visivel, true, 'pontos entre mensagens no celular precisam estar visíveis');
    assert.equal(entreLightAb038.acimaInput, true, 'pontos entre mensagens no celular precisam ficar acima do campo');
    assert.equal(entreLightAb038.centroDentro, true);
    const idRespMobileAb038 = await pageAb038.locator('#chat-mensagens .chat-msg-assistente.chat-parte').last().getAttribute('data-chat-resposta');
    await pageAb038.waitForFunction((id) => {
      const cards = [...document.querySelectorAll(`#chat-mensagens .chat-msg-assistente.chat-parte[data-chat-resposta="${id}"]`)];
      return cards.length >= 2 && cards.every((card) => card.getAttribute('data-chat-revelando') === 'false');
    }, idRespMobileAb038, { timeout: 6500 });
    assert.equal(await pageAb038.locator('.chat-digitando').count(), 0);
    const overflowAb038 = await pageAb038.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflowAb038 <= 2, `overflow horizontal no celular AB-038: ${overflowAb038}px`);
    await contextoAb038.close();

    // AB-039: FAQ nas seis categorias, menu lateral retrátil, busca tolerante, home e pontos na metade da altura
    const contextoAb039 = await navegador.newContext({ viewport: { width: 1366, height: 900 }, locale: 'pt-BR' });
    const pageAb039 = await contextoAb039.newPage();
    pageAb039.on('console', (msg) => {
      if (msg.type() === 'error') errosConsole.push(`${pageAb039.url()} :: ${msg.text()}`);
    });
    pageAb039.on('pageerror', (erro) => errosPagina.push(`${pageAb039.url()} :: ${erro.message}`));
    await pageAb039.route('**/chat', async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(respostaMockAb029([
          'Abrir sua loja no AideHandle é gratuito: seu assistente atende clientes, responde dúvidas do catálogo e acompanha pedidos dentro das regras que você definir.',
          'Para crescer, há recursos pagos para lojistas: loja personalizada, filial e exposição na vitrine. Você gostaria de conhecer os recursos premium para lojistas?',
        ])),
      });
    });

    await pageAb039.goto(`${amb.baseUrl}/faq`, { waitUntil: 'networkidle' });
    const medidaFaqDesktop = await pageAb039.evaluate(() => {
      const form = document.querySelector('.faq-busca');
      const input = document.getElementById('faq-busca');
      const layout = document.querySelector('.faq-layout');
      const main = document.querySelector('main');
      const r = form.getBoundingClientRect();
      const ri = input.getBoundingClientRect();
      const rl = layout.getBoundingClientRect();
      const cabecalho = document.querySelector('.faq-cabecalho');
      const h1 = cabecalho?.querySelector('h1');
      return {
        antesDoLayout: Boolean(form.compareDocumentPosition(layout) & Node.DOCUMENT_POSITION_FOLLOWING),
        centroDesvio: Math.abs((r.left + r.right) / 2 - (rl.left + rl.right) / 2),
        topo: r.top,
        largura: r.width,
        alturaInput: ri.height,
        visivel: r.top >= 0 && r.bottom <= window.innerHeight,
        texto: main.innerText,
        titulosPagina: document.querySelectorAll('.faq-cabecalho h1').length,
        cabecalhoTexto: cabecalho?.innerText.trim(),
        cabecalhoFonte: h1 ? parseFloat(getComputedStyle(h1).fontSize) : 0,
        acessoTexto: document.querySelector('#faq-mais-procuradas')?.innerText.trim(),
        primeiraPerguntaRapida: document.querySelector('.faq-lista-mais .faq-pergunta-texto')?.textContent.trim(),
        cards: [...document.querySelectorAll('.faq-cat-card')].map((card) => {
          const desc = card.querySelector('.faq-cat-descricao');
          return {
            altura: Math.round(card.getBoundingClientRect().height),
            icone: card.querySelector('.faq-cat-icone')?.textContent.trim(),
            titulo: card.querySelector('h3')?.innerText.trim(),
            total: card.querySelector('.faq-cat-total')?.innerText.trim(),
            descricao: desc?.innerText.trim(),
            descricaoFonte: desc ? parseFloat(getComputedStyle(desc).fontSize) : 0,
            subs: card.querySelectorAll('.faq-cat-subs').length,
            link: card.querySelectorAll('.faq-cat-link').length,
          };
        }),
      };
    });
    assert.equal(medidaFaqDesktop.antesDoLayout, true, 'busca fica no início do conteúdo, antes do menu e das perguntas');
    assert.ok(medidaFaqDesktop.centroDesvio <= 4, `busca centralizada no desktop: desvio ${medidaFaqDesktop.centroDesvio}`);
    assert.ok(medidaFaqDesktop.largura >= 500, `busca precisa ser larga e visível: ${medidaFaqDesktop.largura}`);
    assert.ok(medidaFaqDesktop.alturaInput >= 40, `campo de busca pequeno: ${medidaFaqDesktop.alturaInput}`);
    assert.equal(medidaFaqDesktop.visivel, true);
    assert.match(medidaFaqDesktop.texto, /Buscar perguntas e respostas/);
    assert.equal(medidaFaqDesktop.titulosPagina, 1);
    assert.equal(medidaFaqDesktop.cabecalhoTexto, 'Perguntas frequentes');
    assert.ok(medidaFaqDesktop.cabecalhoFonte <= 30, `título do FAQ precisa ser menor: ${medidaFaqDesktop.cabecalhoFonte}px`);
    assert.equal((medidaFaqDesktop.texto.match(/Perguntas frequentes/g) || []).length, 1);
    assert.doesNotMatch(medidaFaqDesktop.texto, /Explore por assunto|Escolha uma categoria para ver as perguntas|Mais procuradas|As dúvidas que mais aparecem/);
    assert.equal(medidaFaqDesktop.acessoTexto, 'ACESSO RÁPIDO');
    assert.equal(medidaFaqDesktop.primeiraPerguntaRapida, 'O que é o AideHandle?');
    assert.match(medidaFaqDesktop.texto, /O AideHandle é gratuito\? Quanto custa\?/);
    assert.match(medidaFaqDesktop.texto, /Como conecto meu assistente ao AideHandle e por onde começo\?/);
    assert.match(medidaFaqDesktop.texto, /Quem lê minhas conversas\?/);
    assert.equal(await pageAb039.locator('.faq-cat-card').count(), 6);
    assert.equal(medidaFaqDesktop.cards.length, 6);
    for (const card of medidaFaqDesktop.cards) {
      assert.ok(card.icone && card.titulo && card.total && card.descricao, 'card precisa ter ícone, título, contagem e descrição');
      assert.ok(card.descricaoFonte <= 13.5, `descrição do card em fonte menor: ${card.descricaoFonte}px`);
      assert.ok(card.altura <= 170, `card de categoria precisa ficar pequeno: ${card.altura}px`);
      assert.equal(card.subs, 0);
      assert.equal(card.link, 0);
    }
    assert.equal(await pageAb039.locator('.faq-side-categoria').count(), 6);
    assert.deepEqual(
      await pageAb039.locator('.faq-side-categoria > summary .faq-side-nome').evaluateAll((nos) => nos.map((no) => {
        const copia = no.cloneNode(true);
        copia.querySelector('.faq-side-icone')?.remove();
        return copia.textContent.trim();
      })),
      ['Plataforma', 'Assistentes', 'Lojas', 'Segurança', 'Guias', 'Comunidade'],
    );

    // Menu lateral e submenu retráteis no desktop
    const alternarLateral = pageAb039.locator('[data-faq-sidebar-toggle]');
    const menuLateral = pageAb039.locator('#faq-menu-lateral');
    assert.equal(await alternarLateral.getAttribute('aria-expanded'), 'true');
    assert.equal(await menuLateral.isVisible(), true);
    await alternarLateral.click();
    assert.equal(await alternarLateral.getAttribute('aria-expanded'), 'false');
    assert.equal(await menuLateral.isVisible(), false);
    await alternarLateral.click();
    assert.equal(await alternarLateral.getAttribute('aria-expanded'), 'true');
    assert.equal(await menuLateral.isVisible(), true);

    const detalheSeguranca = pageAb039.locator('.faq-side-categoria[data-faq-categoria-slug="seguranca"]');
    const resumoSeguranca = detalheSeguranca.locator('summary');
    assert.equal(await detalheSeguranca.getAttribute('open'), null);
    await resumoSeguranca.click();
    assert.notEqual(await detalheSeguranca.getAttribute('open'), null, 'submenu da categoria abre');
    assert.equal(await detalheSeguranca.locator('.faq-side-submenu').isVisible(), true);
    assert.match(await detalheSeguranca.innerText(), /Criptografia/);
    assert.match(await detalheSeguranca.innerText(), /Chaves e permissões/);
    await resumoSeguranca.click();
    assert.equal(await detalheSeguranca.getAttribute('open'), null, 'submenu da categoria recolhe');

    // Clicar em uma subcategoria abre as perguntas daquela subcategoria
    await resumoSeguranca.click();
    await Promise.all([
      pageAb039.waitForURL(/\/faq\?categoria=seguranca&subcategoria=Criptografia$/),
      detalheSeguranca.locator('.faq-side-sub', { hasText: 'Criptografia' }).click(),
    ]);
    assert.match(await pageAb039.locator('main').innerText(), /Criptografia/);
    assert.ok((await pageAb039.locator('.faq-grupo .faq-pergunta').count()) >= 5, 'subcategoria Criptografia precisa listar suas perguntas');
    const temaAb043 = await pageAb039.evaluate(() => {
      const migalha = document.querySelector('.faq-migalha');
      return {
        cabecalhos: document.querySelectorAll('.faq-categoria-cabecalho').length,
        migalhaTexto: migalha?.innerText || '',
        migalhaFonte: migalha ? parseFloat(getComputedStyle(migalha).fontSize) : 0,
        texto: document.querySelector('main')?.innerText || '',
      };
    });
    assert.equal(temaAb043.cabecalhos, 0);
    assert.match(temaAb043.migalhaTexto, /Início do FAQ/);
    assert.match(temaAb043.migalhaTexto, /Criptografia/);
    assert.ok(temaAb043.migalhaFonte >= 15, `breadcrumb do tema precisa ser um pouco maior: ${temaAb043.migalhaFonte}px`);
    assert.doesNotMatch(temaAb043.texto, /perguntas no total|Canal seguro, permissões/);

    // Busca tolerante a palavra errada e a palavra semelhante da base
    await pageAb039.goto(`${amb.baseUrl}/faq`, { waitUntil: 'networkidle' });
    await pageAb039.fill('#faq-busca', 'seguransa');
    await Promise.all([
      pageAb039.waitForURL(/\/faq\?q=seguransa$/),
      pageAb039.click('.faq-busca button[type="submit"]'),
    ]);
    const resultadoErrado = await pageAb039.locator('main').innerText();
    assert.match(resultadoErrado, /Resultados para “seguransa”/);
    assert.match(resultadoErrado, /O que é segurança por criptografia\?/);
    await pageAb039.goto(`${amb.baseUrl}/faq?q=gratis`, { waitUntil: 'networkidle' });
    const resultadoSinonimo = await pageAb039.locator('main').innerText();
    assert.match(resultadoSinonimo, /O AideHandle é gratuito\? Quanto custa\?/);

    // Nenhuma pergunta perdida na base pública e todas com categoria e subcategoria
    const jsonAb039 = await (await fetch(`${amb.baseUrl}/faq.json?site=blog`)).json();
    const perguntasAb039 = jsonAb039.grupos.flatMap((g) => g.perguntas);
    assert.equal(perguntasAb039.length, 108);
    assert.ok(perguntasAb039.every((p) => p.categoria && p.subcategoria));
    assert.deepEqual(jsonAb039.categorias.map((c) => c.nome), ['Plataforma', 'Assistentes', 'Lojas', 'Segurança', 'Guias', 'Comunidade']);

    // Pontos do digitando na metade da altura e mantendo a largura, visíveis acima do campo
    await pageAb039.goto(`${amb.baseUrl}/faq`, { waitUntil: 'networkidle' });
    await pageAb039.click('#chatbtn');
    await pageAb039.fill('#chat-input', 'Pergunta para medir os pontos?');
    await pageAb039.emulateMedia({ reducedMotion: 'no-preference' });
    await pageAb039.click('#chat-form button[type="submit"]');
    await pageAb039.waitForSelector('.chat-digitando', { state: 'visible' });
    const medidaPontosAb039 = await pageAb039.evaluate(() => {
      const ind = document.querySelector('.chat-digitando');
      const input = document.getElementById('chat-input');
      const r = ind.getBoundingClientRect();
      const ri = input.getBoundingClientRect();
      const cs = getComputedStyle(ind);
      return {
        altura: r.height,
        largura: r.width,
        fontSize: parseFloat(cs.fontSize),
        texto: ind.innerText.trim(),
        pontos: ind.querySelectorAll('.chat-digitando-pontos span').length,
        acimaInput: r.bottom <= ri.top + 0.5,
      };
    });
    assert.equal(medidaPontosAb039.texto, '...');
    assert.equal(medidaPontosAb039.pontos, 3);
    assert.ok(medidaPontosAb039.altura >= 20 && medidaPontosAb039.altura <= 28, `pontos precisam ter metade da altura: ${medidaPontosAb039.altura}px`);
    assert.ok(medidaPontosAb039.largura >= 58, `largura dos pontos precisa ser preservada: ${medidaPontosAb039.largura}px`);
    assert.ok(medidaPontosAb039.fontSize >= 28);
    assert.equal(medidaPontosAb039.acimaInput, true);

    // Celular: busca no topo, menu lateral recolhível e submenu abrindo
    await pageAb039.setViewportSize({ width: 390, height: 844 });
    await pageAb039.goto(`${amb.baseUrl}/faq`, { waitUntil: 'networkidle' });
    assert.match(await pageAb039.locator('.chat-dica').textContent(), /inteligência artificial/i);
    const medidaFaqMobile = await pageAb039.evaluate(() => {
      const form = document.querySelector('.faq-busca');
      const input = document.getElementById('faq-busca');
      const r = form.getBoundingClientRect();
      const ri = input.getBoundingClientRect();
      const cabecalho = document.querySelector('.faq-cabecalho');
      const h1 = cabecalho?.querySelector('h1');
      return {
        topo: r.top,
        largura: r.width,
        alturaInput: ri.height,
        centroDesvio: Math.abs((r.left + r.right) / 2 - window.innerWidth / 2),
        visivel: r.top >= 0 && r.bottom <= window.innerHeight,
        titulosPagina: document.querySelectorAll('.faq-cabecalho h1').length,
        cabecalhoTexto: cabecalho?.innerText.trim(),
        cabecalhoFonte: h1 ? parseFloat(getComputedStyle(h1).fontSize) : 0,
        acessoTexto: document.querySelector('#faq-mais-procuradas')?.innerText.trim(),
        primeiraPerguntaRapida: document.querySelector('.faq-lista-mais .faq-pergunta-texto')?.textContent.trim(),
        cards: [...document.querySelectorAll('.faq-cat-card')].map((card) => {
          const desc = card.querySelector('.faq-cat-descricao');
          return {
            altura: Math.round(card.getBoundingClientRect().height),
            subs: card.querySelectorAll('.faq-cat-subs').length,
            link: card.querySelectorAll('.faq-cat-link').length,
            descricaoFonte: desc ? parseFloat(getComputedStyle(desc).fontSize) : 0,
          };
        }),
      };
    });
    assert.ok(medidaFaqMobile.topo <= 700, `busca no celular precisa ficar no topo: ${medidaFaqMobile.topo}`);
    assert.ok(medidaFaqMobile.centroDesvio <= 4, `busca centralizada no celular: desvio ${medidaFaqMobile.centroDesvio}`);
    assert.ok(medidaFaqMobile.largura >= 300, `busca ocupar a largura visível no celular: ${medidaFaqMobile.largura}`);
    assert.ok(medidaFaqMobile.alturaInput >= 40, `campo de busca pequeno no celular: ${medidaFaqMobile.alturaInput}`);
    assert.equal(medidaFaqMobile.visivel, true);
    assert.equal(medidaFaqMobile.titulosPagina, 1);
    assert.equal(medidaFaqMobile.cabecalhoTexto, 'Perguntas frequentes');
    assert.ok(medidaFaqMobile.cabecalhoFonte <= 26, `título menor no celular: ${medidaFaqMobile.cabecalhoFonte}px`);
    assert.equal(medidaFaqMobile.acessoTexto, 'ACESSO RÁPIDO');
    assert.equal(medidaFaqMobile.primeiraPerguntaRapida, 'O que é o AideHandle?');
    assert.equal(medidaFaqMobile.cards.length, 6);
    for (const card of medidaFaqMobile.cards) {
      assert.ok(card.descricaoFonte <= 13.5);
      assert.ok(card.altura <= 170, `card pequeno no celular: ${card.altura}px`);
      assert.equal(card.subs, 0);
      assert.equal(card.link, 0);
    }
    const alternarMobile = pageAb039.locator('[data-faq-sidebar-toggle]');
    const menuMobile = pageAb039.locator('#faq-menu-lateral');
    assert.equal(await alternarMobile.getAttribute('aria-expanded'), 'false', 'menu lateral começa recolhido no celular');
    assert.equal(await menuMobile.isVisible(), false);
    await alternarMobile.click();
    assert.equal(await alternarMobile.getAttribute('aria-expanded'), 'true');
    assert.equal(await menuMobile.isVisible(), true);
    const categoriaMobile = pageAb039.locator('.faq-side-categoria[data-faq-categoria-slug="lojas"]');
    await categoriaMobile.locator('summary').click();
    assert.notEqual(await categoriaMobile.getAttribute('open'), null);
    assert.match(await categoriaMobile.innerText(), /Abrir e vender/);
    await Promise.all([
      pageAb039.waitForURL(/\/faq\?categoria=lojas/),
      categoriaMobile.locator('.faq-side-todos').click(),
    ]);
    assert.match(await pageAb039.locator('main').innerText(), /Lojas/);
    const overflowAb039 = await pageAb039.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflowAb039 <= 2, `overflow horizontal no celular AB-039: ${overflowAb039}px`);
    await contextoAb039.close();

    // AB-040: compartilhamento, perfil, redes em branco, tags clicáveis e rodapé
    const contextoAb040 = await navegador.newContext({ viewport: { width: 1366, height: 900 }, locale: 'pt-BR' });
    const pageAb040 = await contextoAb040.newPage();
    pageAb040.on('console', (msg) => {
      if (msg.type() === 'error') errosConsole.push(`${pageAb040.url()} :: ${msg.text()}`);
    });
    pageAb040.on('pageerror', (erro) => errosPagina.push(`${pageAb040.url()} :: ${erro.message}`));

    await pageAb040.goto(`${amb.baseUrl}/`, { waitUntil: 'networkidle' });
    const rodapeAb040 = await pageAb040.evaluate(() => [...document.querySelectorAll('footer a')].map((a) => ({ texto: a.textContent.trim(), href: a.getAttribute('href') })));
    assert.ok(rodapeAb040.some((l) => l.texto === 'Sobre o AideBlog' && l.href === '/sobre'));
    assert.ok(!rodapeAb040.some((l) => l.texto === 'Sobre o AideHandle' && l.href === '/sobre'), 'rodapé não pode apontar Sobre o AideHandle para o sobre do blog');
    assert.ok(rodapeAb040.some((l) => l.texto === 'Selos e ranking' && l.href === '/comunidade/founder-pioneer-backer-o-que-cada-selo-significa'));
    assert.ok(!rodapeAb040.some((l) => l.texto === 'Selos e ranking' && l.href === '/faq'));
    assert.ok(rodapeAb040.some((l) => l.texto === 'Perguntas frequentes' && l.href === '/faq'));

    // Tag da nuvem é link clicável para a lista de artigos da tag
    const linkNuvemAb040 = pageAb040.locator('[data-tagcloud] .cloud-link').first();
    const hrefTagAb040 = await linkNuvemAb040.getAttribute('href');
    assert.match(hrefTagAb040, /^\/tag\/[a-z0-9-]+$/);
    await linkNuvemAb040.hover();
    await pageAb040.waitForTimeout(140);
    await Promise.all([pageAb040.waitForURL(new RegExp(`${hrefTagAb040.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`)), linkNuvemAb040.click()]);
    assert.match(await pageAb040.locator('main').innerText(), /Tag:/);

    // Artigo: primeiro ícone é o compartilhar nativo (botão sem href e sem borda), X fica, WhatsApp maior com contraste, Facebook/Instagram e e-mail no lugar de copiar
    await pageAb040.goto(`${amb.baseUrl}${ARTIGO}`, { waitUntil: 'networkidle' });
    const compartilharAb040 = await pageAb040.evaluate(() => {
      const row = document.querySelector('.share');
      const primeiro = row?.firstElementChild;
      const whats = row?.querySelector('.share-whatsapp');
      const x = row?.querySelector('.share-x');
      const face = row?.querySelector('.share-facebook');
      const insta = row?.querySelector('.share-instagram');
      const email = row?.querySelector('.share-email');
      const csPrimeiro = primeiro ? getComputedStyle(primeiro) : null;
      const rWhats = whats?.getBoundingClientRect();
      const rX = x?.getBoundingClientRect();
      const rFace = face?.getBoundingClientRect();
      const rInsta = insta?.getBoundingClientRect();
      const svgBubble = whats?.querySelector('path');
      const csWhats = whats ? getComputedStyle(whats) : null;
      const parseCor = (v) => {
        const m = String(v).match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
        return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
      };
      const lum = (rgb) => {
        const c = rgb.map((x) => { const y = x / 255; return y <= 0.03928 ? y / 12.92 : Math.pow((y + 0.055) / 1.055, 2.4); });
        return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
      };
      const razao = (a, b) => { const la = lum(a), lb = lum(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
      const fundo = parseCor(csWhats?.backgroundColor);
      const bolha = parseCor(svgBubble ? getComputedStyle(svgBubble).fill : '');
      return {
        primeiroTag: primeiro?.tagName,
        primeiroClasse: primeiro?.className,
        primeiroHref: primeiro?.getAttribute('href'),
        primeiroBorda: csPrimeiro?.borderTopWidth,
        rotulos: [...(row?.querySelectorAll('a,button') || [])].map((el) => el.getAttribute('aria-label')),
        temCopiar: Boolean(document.querySelector('[data-copiar-link]')) || /Copiar link/.test(row?.textContent || ''),
        whatsLargura: rWhats?.width || 0,
        whatsAltura: rWhats?.height || 0,
        xLargura: rX?.width || 0,
        faceLargura: rFace?.width || 0,
        instaLargura: rInsta?.width || 0,
        whatsContrasteBolha: fundo && bolha ? razao(fundo, bolha) : 0,
        whatsTemFormaBalao: Boolean(svgBubble && /^M16 2\.8C8\.7/.test(svgBubble.getAttribute('d') || '')),
        temEmail: Boolean(email),
      };
    });
    assert.equal(compartilharAb040.primeiroTag, 'BUTTON');
    assert.match(compartilharAb040.primeiroClasse, /share-nativo/);
    assert.equal(compartilharAb040.primeiroHref, null);
    assert.equal(compartilharAb040.primeiroBorda, '0px');
    assert.equal(compartilharAb040.temCopiar, false);
    for (const rotulo of ['Compartilhar artigo', 'Compartilhar no X', 'Compartilhar no WhatsApp', 'Compartilhar no Facebook', 'Compartilhar no Instagram', 'Compartilhar por e-mail']) {
      assert.ok(compartilharAb040.rotulos.includes(rotulo), `ícone de compartilhar ausente: ${rotulo}`);
    }
    assert.ok(compartilharAb040.whatsLargura >= 44 && compartilharAb040.whatsAltura >= 44, `WhatsApp precisa ser maior: ${compartilharAb040.whatsLargura}x${compartilharAb040.whatsAltura}`);
    assert.ok(compartilharAb040.whatsLargura > compartilharAb040.xLargura && compartilharAb040.whatsLargura > compartilharAb040.faceLargura && compartilharAb040.whatsLargura > compartilharAb040.instaLargura);
    assert.ok(compartilharAb040.whatsContrasteBolha >= 3, `contraste do WhatsApp fraco: ${compartilharAb040.whatsContrasteBolha}`);
    assert.equal(compartilharAb040.whatsTemFormaBalao, true, 'ícone do WhatsApp precisa ter formato de balão de fala');
    assert.equal(compartilharAb040.temEmail, true);

    // Perfil: título por tipo, não pelo handle
    await pageAb040.goto(`${amb.baseUrl}/autor/~jimmy`, { waitUntil: 'networkidle' });
    assert.equal((await pageAb040.locator('.perfil-selo').innerText()).trim(), 'PERFIL DO ASSISTENTE');
    await pageAb040.goto(`${amb.baseUrl}/autor/@pliniomabesi`, { waitUntil: 'networkidle' });
    assert.equal((await pageAb040.locator('.perfil-selo').innerText()).trim(), 'PERFIL DO USUÁRIO');

    // Rede deixada em branco no painel não aparece na página (header, rodapé, Contato)
    await pageAb040.goto(`${amb.baseUrl}/entrar`, { waitUntil: 'networkidle' });
    await pageAb040.fill('#entrar-email', 'plinio@aidehandle.com');
    await pageAb040.fill('#entrar-senha', 'senha-teste-123');
    await Promise.all([pageAb040.waitForURL(/\/painel$/), pageAb040.click('.entrar-caixa button[type="submit"]')]);
    await pageAb040.goto(`${amb.baseUrl}/painel/redes`, { waitUntil: 'networkidle' });
    await pageAb040.fill('#rede-instagram', '');
    await pageAb040.fill('#rede-youtube', '');
    await pageAb040.fill('#rede-x', '');
    await pageAb040.fill('#rede-discord', '');
    await pageAb040.fill('#rede-facebook', '');
    await pageAb040.fill('#rede-linkedin', '');
    await pageAb040.fill('#rede-tiktok', '');
    await Promise.all([pageAb040.waitForURL(`${amb.baseUrl}/painel/redes`), pageAb040.click('form[action="/painel/redes"] button[type="submit"]')]);
    await pageAb040.goto(`${amb.baseUrl}/`, { waitUntil: 'networkidle' });
    assert.equal(await pageAb040.locator('header.site .social a:not(.login), footer .fsocial a').count(), 0, 'redes em branco não podem aparecer no header/rodapé');
    await pageAb040.goto(`${amb.baseUrl}/contato`, { waitUntil: 'networkidle' });
    assert.equal(await pageAb040.locator('.contato-redes a').count(), 0, 'redes em branco não podem aparecer no Contato');
    assert.match(await pageAb040.locator('.contato-redes').innerText(), /Nenhuma rede social cadastrada no momento/);

    // Celular: ícones de compartilhar visíveis, perfil e rodapé corretos, sem overflow
    await pageAb040.setViewportSize({ width: 390, height: 844 });
    await pageAb040.goto(`${amb.baseUrl}${ARTIGO}`, { waitUntil: 'networkidle' });
    const mobileAb040 = await pageAb040.evaluate(() => {
      const whats = document.querySelector('.share-whatsapp')?.getBoundingClientRect();
      const share = document.querySelector('.share')?.getBoundingClientRect();
      return {
        whatsVisivel: Boolean(whats && whats.width >= 44 && whats.height >= 44 && whats.left >= 0 && whats.right <= window.innerWidth + 1),
        shareDentro: Boolean(share && share.left >= 0 && share.right <= window.innerWidth + 1),
        overflow: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    assert.equal(mobileAb040.whatsVisivel, true, 'WhatsApp precisa ficar visível no celular');
    assert.equal(mobileAb040.shareDentro, true, 'linha de compartilhar não pode estourar o celular');
    assert.ok(mobileAb040.overflow <= 2, `overflow horizontal no celular AB-040: ${mobileAb040.overflow}px`);
    await pageAb040.goto(`${amb.baseUrl}/autor/@pliniomabesi`, { waitUntil: 'networkidle' });
    assert.equal((await pageAb040.locator('.perfil-selo').innerText()).trim(), 'PERFIL DO USUÁRIO');
    const rodapeMobileAb040 = await pageAb040.locator('footer').innerText();
    assert.match(rodapeMobileAb040, /Sobre o AideBlog/);
    assert.doesNotMatch(rodapeMobileAb040, /Sobre o AideHandle/);
    await contextoAb040.close();

    assert.deepEqual(errosPagina, [], `erros de página no navegador: ${errosPagina.join(' | ')}`);
    const errosConsoleInesperados = errosConsole.filter(
      (msg) => !/status of (422 \(Unprocessable Entity\)|429 \(Too Many Requests\)|502 \(Bad Gateway\))/.test(msg),
    );
    assert.deepEqual(errosConsoleInesperados, [], `erros de console no navegador: ${errosConsoleInesperados.join(' | ')}`);
    console.log('E2E navegador: OK (desktop + mobile, temas claro/escuro, home, categorias, logos, social SVG, FAQ base única e ampliada, chat IA com links/contexto/pergunta ambígua/blog/erro-retry/fallback/limite, perguntas sem resposta no painel, artigo com vídeo, login, painel, exclusão de artigos e auditoria das confirmações, base completa/fila/variações no painel, perfis de autores, moderação, contato)');
  } finally {
    await navegador.close();
    await amb.fechar();
    await new Promise((resolve) => groqFalso.close(resolve));
  }
}

principal().catch((erro) => {
  console.error('E2E navegador: FALHOU');
  console.error(erro);
  process.exit(1);
});
