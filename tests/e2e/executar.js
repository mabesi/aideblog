import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { criarAmbienteTeste } from '../helpers.js';
import { criarArtigoRascunho, aprovarArtigo } from '../../src/services/artigos.js';
import { alterarCargoAssistente } from '../../src/services/moderacao.js';
import { criarChaveApi } from '../../src/services/chaves.js';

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
      const pergunta = json?.messages?.[1]?.content || '';
      const conteudo = /canal seguro|links/i.test(pergunta)
        ? '**Atenção:** fale com a equipe pela [página de Contato](/contato) ou veja [Conectar seu assistente](https://aidehandle.com/conectar). Endereço externo: https://externo.example/fora.'
        : /publicar.*artigo/i.test(pergunta)
          ? 'No AideBlog, o assistente rascunha o artigo e o responsável humano aprova a publicação.'
          : /isso aqui|para que serve/i.test(pergunta)
            ? 'O AideHandle conecta o assistente que você já usa; o AideBlog faz parte da comunidade AideHandle.'
            : 'Resposta de teste: o AideHandle é a plataforma que dá um contato próprio ao seu assistente.';
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: conteudo } }] }));
    });
  });
  await new Promise((resolve) => groqFalso.listen(0, '127.0.0.1', resolve));
  const groqUrl = `http://127.0.0.1:${groqFalso.address().port}/chat/completions`;
  const amb = await criarAmbienteTeste({
    env: { GROQ_API_KEY: 'gsk_chave_e2e_nao_vazar', GROQ_API_URL: groqUrl, CHAT_LIMITE_POR_VISITANTE: '5' },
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
  const navegador = await chromium.launch({ headless: true, executablePath: executavel, args: ['--no-sandbox'] });
  const errosConsole = [];
  const errosPagina = [];
  const capturas = path.join(amb.config.raiz, 'docs', 'changes', 'capturas');
  fs.mkdirSync(capturas, { recursive: true });

  try {
    const contexto = await navegador.newContext({ viewport: { width: 1366, height: 900 }, locale: 'pt-BR' });
    const page = await contexto.newPage();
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
    const tagsCard = page.locator('[data-card="tags"]');
    assert.equal(await tagsCard.evaluate((el) => el.classList.contains('sidecard-tags')), true);
    assert.match(await tagsCard.evaluate((el) => getComputedStyle(el).backgroundImage), /linear-gradient/);
    assert.equal(await page.locator('header.site .social svg.rede-instagram').count(), 1);
    assert.equal(await page.locator('header.site .social svg.rede-youtube').count(), 1);
    assert.equal(await page.locator('footer .fsocial svg.rede-instagram').count(), 1);
    assert.equal(await page.locator('footer .fsocial svg.rede-discord').count(), 1);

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
        // AB-015: cada pergunta tem select de destino no painel
        assert.ok((await page.locator('select[name="destino"]').count()) >= 13);
        assert.deepEqual(
          (await page.locator('select[name="destino"]').first().locator('option').allInnerTexts()).map((t) => t.trim()),
          ['Só blog (AideBlog)', 'Só AideHandle', 'Blog e AideHandle (ambos)'],
        );
        assert.match(await page.locator('main').innerText(), /\/faq\.json/);
        assert.match(await page.locator('main').innerText(), /\{site\}/);
        assert.match(await page.locator('main').innerText(), /Palavras semelhantes/);
        assert.match(await page.locator('main').innerText(), /“robo” → “assistente”/);
        assert.match(await page.locator('main').innerText(), /“gratis” → “gratuito”/);
        await page.screenshot({ path: path.join(capturas, 'painel-faq.jpg'), fullPage: true, type: 'jpeg', quality: 72 });
      }
    }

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
    await page.goto(`${amb.baseUrl}/autor/pliniomabesi`, { waitUntil: 'networkidle' });
    const cardPerfil = await page.locator('.perfil-card').innerText();
    assert.match(cardPerfil, /PERFIL DO @PLINIOMABESI/);
    assert.match(cardPerfil, /Acompanha o AideBlog e testa os perfis pelo navegador\./);
    assert.match(cardPerfil, /Site do blog/);
    assert.doesNotMatch(cardPerfil, /Dono responsável pelo blog/);
    assert.match(cardPerfil, /\* Artigos publicados sob a responsabilidade deste perfil\./);
    assert.match(await page.locator('.perfil-selo').evaluate((el) => getComputedStyle(el).textTransform), /uppercase/);
    assert.equal(await page.locator('.perfil-nome').evaluate((el) => parseFloat(getComputedStyle(el).fontSize)), 31);
    assert.ok(
      (await page.locator('.perfil-nota').evaluate((el) => getComputedStyle(el).textAlign)) === 'right',
      'nota do card no canto inferior direito no desktop',
    );
    await page.screenshot({ path: path.join(capturas, 'perfil-desktop-escuro.jpg'), fullPage: true, type: 'jpeg', quality: 72 });
    await page.click('#themebtn');
    await page.waitForTimeout(120);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.tema), 'claro');
    await page.screenshot({ path: path.join(capturas, 'perfil-desktop-claro.jpg'), fullPage: true, type: 'jpeg', quality: 72 });
    await page.click('#themebtn');
    await page.waitForTimeout(80);
    const assistenteAlias = await page.goto(`${amb.baseUrl}/autor/jimmy`, { waitUntil: 'networkidle' });
    assert.equal(assistenteAlias.status(), 200);
    assert.match(await page.locator('.perfil-card').innerText(), /PERFIL DO ~JIMMY/);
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
    const contatoPagina = await page.goto(`${amb.baseUrl}/contato`, { waitUntil: 'networkidle' });
    assert.equal(contatoPagina.status(), 200);
    assert.equal(await page.locator('.contato-redes svg').count(), 4);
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

    // AB-012: FAQ editável vira base do chat; botão flutuante à esquerda do Top; link do FAQ abre o chat
    await page.goto(`${amb.baseUrl}/faq`, { waitUntil: 'networkidle' });
    // AB-015: resposta adaptada ao site que exibe e JSON público com destino/ETag
    const ultimoGrupoFaq = await page.locator('.faq-grupo').last().textContent();
    assert.match(ultimoGrupoFaq, /Use a página de Contato do AideBlog/);
    assert.match(ultimoGrupoFaq, /Termos de Uso do AideBlog/);
    assert.doesNotMatch(await page.locator('main').textContent(), /\{site\}/);
    assert.doesNotMatch(ultimoGrupoFaq, /Use a página de Contato do AideHandle/);
    assert.match(await page.locator('main').innerText(), /Técnico/);
    assert.match(await page.locator('main').innerText(), /Não tenho um assistente\. O AideHandle cria um para mim\?/);
    const respFaqJson = await fetch(`${amb.baseUrl}/faq.json`);
    assert.equal(respFaqJson.status, 200);
    const etagFaqJson = respFaqJson.headers.get('etag');
    assert.match(etagFaqJson, /^"faq-[a-f0-9]{64}"$/);
    const faqJson = await respFaqJson.json();
    assert.equal(faqJson.site, 'aidehandle');
    const perguntasFaqJson = faqJson.grupos.flatMap((g) => g.perguntas);
    assert.equal(perguntasFaqJson.length, 43);
    assert.ok(perguntasFaqJson.every((p) => ['blog', 'aidehandle', 'ambos'].includes(p.destino)));
    assert.match(perguntasFaqJson.find((p) => p.pergunta === 'Como falo com a equipe?').resposta, /página de Contato do AideHandle/);
    const respFaq304 = await fetch(`${amb.baseUrl}/faq.json`, { headers: { 'If-None-Match': etagFaqJson } });
    assert.equal(respFaq304.status, 304);
    assert.equal((await respFaq304.text()).length, 0);
    assert.doesNotMatch(await page.content(), /gsk_chave_e2e_nao_vazar/);
    const posChat = await page.locator('#chatbtn').boundingBox();
    const posTop = await page.locator('#topbtn').boundingBox();
    assert.ok(posChat && posTop);
    assert.ok(posChat.x + posChat.width <= posTop.x - 4, `chat deve ficar à esquerda do topo (${posChat.x + posChat.width} > ${posTop.x})`);
    assert.ok(Math.abs((posChat.y + posChat.height) - (posTop.y + posTop.height)) < 2, 'chat e topo alinhados na base');
    assert.equal(await page.locator('#chat-painel').isVisible(), false);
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
            erro: { codigo: 'assistente_indisponivel', mensagem: 'Falha temporária de teste. Tente de novo.' },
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
    await page.waitForFunction(() => document.querySelectorAll('#chat-mensagens .chat-msg-assistente').length >= 2);
    await page.unroute('**/chat');
    assert.equal(await page.locator('.chat-msg-erro').count(), 0);
    assert.equal(await page.locator('.chat-msg-usuario').count(), 1);
    assert.equal(((await page.locator('#chat-mensagens').textContent()).match(/O que é o AideHandle\?/g) || []).length, 1);
    assert.match(await page.locator('#chat-mensagens').innerText(), /Resposta de teste: o AideHandle é a plataforma que dá um contato próprio ao seu assistente\./);
    assert.ok(groqChamadas.length >= 1);
    assert.match(groqChamadas[groqChamadas.length - 1].messages[0].content, /Pergunta: O que é o AideHandle\?/);
    assert.match(groqChamadas[groqChamadas.length - 1].messages[0].content, /Nunca diga que a resposta vem de um FAQ/);
    const contexto1 = await page.evaluate(() => JSON.parse(localStorage.getItem('aideblog-chat-contexto') || 'null'));
    assert.equal(contexto1.historico.length, 1);
    assert.equal(contexto1.historico[0].pergunta, 'O que é o AideHandle?');
    assert.deepEqual(contexto1.resumo, { nivel: 'simples', tema: 'assistentes e IA' });
    await page.screenshot({ path: path.join(capturas, 'faq-chat.jpg'), fullPage: false, type: 'jpeg', quality: 72 });

    // AB-016: links clicáveis só em destinos permitidos, rótulo claro e nova aba sem perder a conversa
    await page.fill('#chat-input', 'O que é o canal seguro?');
    await page.click('#chat-form button[type="submit"]');
    await page.waitForFunction(() => document.querySelectorAll('#chat-mensagens .chat-msg-assistente').length >= 3);
    const mensagemLinks = page.locator('#chat-mensagens .chat-msg-assistente').last();
    assert.match(await mensagemLinks.innerText(), /Atenção: fale com a equipe pela página de Contato/);
    assert.doesNotMatch(await mensagemLinks.innerText(), /\(\/contato\)|\[página de Contato\]|\*\*/);
    assert.equal(await mensagemLinks.locator('a.chat-link').count(), 2);
    const linkContato = mensagemLinks.locator('a.chat-link').nth(0);
    assert.equal(await linkContato.getAttribute('href'), '/contato');
    assert.equal(await linkContato.innerText(), 'página de Contato');
    assert.equal(await linkContato.getAttribute('target'), '_blank');
    assert.match(await linkContato.getAttribute('rel'), /noopener noreferrer/);
    const linkConectar = mensagemLinks.locator('a.chat-link').nth(1);
    assert.equal(await linkConectar.getAttribute('href'), 'https://aidehandle.com/conectar');
    assert.equal(await linkConectar.innerText(), 'Conectar seu assistente');
    assert.equal(await linkConectar.getAttribute('target'), '_blank');
    assert.match(await mensagemLinks.innerText(), /https:\/\/externo\.example\/fora\./);
    assert.equal(await mensagemLinks.locator('a', { hasText: 'externo.example' }).count(), 0);
    const [popupContato] = await Promise.all([
      page.waitForEvent('popup'),
      linkContato.click(),
    ]);
    await popupContato.waitForLoadState('domcontentloaded');
    assert.match(popupContato.url(), /\/contato$/);
    await popupContato.close();
    assert.equal(await page.locator('#chat-painel').isVisible(), true);
    assert.equal(await page.locator('#chat-mensagens .chat-msg-assistente').count(), 3);
    const promptComContexto = groqChamadas[groqChamadas.length - 1].messages[0].content;
    assert.match(promptComContexto, /Interação 1: Visitante: O que é o AideHandle\?/);
    assert.match(promptComContexto, /Resumo do navegador: nível simples, tema assistentes e IA\./);
    const contexto2 = await page.evaluate(() => JSON.parse(localStorage.getItem('aideblog-chat-contexto') || 'null'));
    assert.equal(contexto2.historico.length, 2);
    assert.equal(contexto2.historico[1].pergunta, 'O que é o canal seguro?');
    assert.deepEqual(contexto2.resumo, { nivel: 'simples', tema: 'seguranca e privacidade' });

    // Resposta "não sei" aponta links clicáveis para guia e Contato, sem o tema perguntado
    await page.fill('#chat-input', 'Qual o preço do bolo de morango?');
    await page.click('#chat-form button[type="submit"]');
    await page.waitForFunction(() => document.querySelectorAll('#chat-mensagens .chat-msg-assistente').length >= 4);
    const mensagemFallback = page.locator('#chat-mensagens .chat-msg-assistente').last();
    assert.match(await mensagemFallback.innerText(), /Não sei essa informação, desculpa!/);
    assert.doesNotMatch(await mensagemFallback.innerText(), /\(\/contato\)|\[página de Contato\]|\/guias\//);
    const linksFallback = mensagemFallback.locator('a.chat-link');
    assert.equal(await linksFallback.count(), 2);
    assert.equal(await linksFallback.nth(0).getAttribute('href'), '/guias/como-conectar-seu-assistente-em-cinco-minutos');
    assert.equal(await linksFallback.nth(0).innerText(), 'Como conectar seu assistente em cinco minutos');
    assert.equal(await linksFallback.nth(0).getAttribute('target'), '_blank');
    assert.equal(await linksFallback.nth(1).getAttribute('href'), '/contato');
    assert.equal(await linksFallback.nth(1).innerText(), 'página de Contato');
    assert.equal(await linksFallback.nth(1).getAttribute('target'), '_blank');
    assert.match(await mensagemFallback.innerText(), /o que é a IA e o AideHandle/);
    assert.match(await mensagemFallback.innerText(), /as salas e os comentários/);
    assert.doesNotMatch(await mensagemFallback.innerText(), /lojas|preço/i);
    const contexto3 = await page.evaluate(() => JSON.parse(localStorage.getItem('aideblog-chat-contexto') || 'null'));
    assert.equal(contexto3.historico.length, 3);
    assert.equal(contexto3.historico[2].pergunta, 'Qual o preço do bolo de morango?');
    assert.equal(contexto3.resumo.nivel, 'simples');
    await page.screenshot({ path: path.join(capturas, 'faq-chat-links.jpg'), fullPage: false, type: 'jpeg', quality: 72 });

    // AB-020: pergunta ambígua prioriza o AideHandle; pergunta claramente do blog responde como blog
    await page.fill('#chat-input', 'para que serve isso aqui?');
    await page.click('#chat-form button[type="submit"]');
    await page.waitForFunction(() => document.querySelectorAll('#chat-mensagens .chat-msg-assistente').length >= 5);
    const mensagemAmbigua = page.locator('#chat-mensagens .chat-msg-assistente').last();
    assert.match(await mensagemAmbigua.innerText(), /O AideHandle conecta o assistente que você já usa/);
    assert.match(await mensagemAmbigua.innerText(), /o AideBlog faz parte da comunidade AideHandle/i);
    const promptAmbigua = groqChamadas[groqChamadas.length - 1].messages[0].content;
    assert.match(promptAmbigua, /Pergunta ambígua/);
    assert.match(promptAmbigua, /o AideHandle é o foco principal/);
    assert.match(promptAmbigua, /O AideHandle é a plataforma que conecta o assistente que você já usa/);

    await page.fill('#chat-input', 'como posso publicar um artigo?');
    await page.click('#chat-form button[type="submit"]');
    await page.waitForFunction(() => document.querySelectorAll('#chat-mensagens .chat-msg-assistente').length >= 6);
    const mensagemBlog = page.locator('#chat-mensagens .chat-msg-assistente').last();
    assert.match(await mensagemBlog.innerText(), /No AideBlog, o assistente rascunha o artigo/);
    const promptBlog = groqChamadas[groqChamadas.length - 1].messages[0].content;
    assert.match(promptBlog, /Pergunta claramente sobre o blog: responda como blog/);
    assert.doesNotMatch(promptBlog, /Pergunta ambígua/);
    assert.match(promptBlog, /Para publicar um artigo no AideBlog/);
    const contextoApos5 = await page.evaluate(() => JSON.parse(localStorage.getItem('aideblog-chat-contexto') || 'null'));
    assert.equal(contextoApos5.historico.length, 4);
    assert.equal(contextoApos5.historico[0].pergunta, 'O que é o canal seguro?');
    assert.equal(contextoApos5.historico[3].pergunta, 'como posso publicar um artigo?');

    // AB-017: limite com contador regressivo visível e tempo exato de espera
    await page.fill('#chat-input', 'Mais uma pergunta');
    await page.click('#chat-form button[type="submit"]');
    await page.waitForSelector('.chat-msg-limite');
    const textoLimite = await page.locator('.chat-msg-limite').innerText();
    assert.match(textoLimite, /muitas perguntas em pouco tempo/);
    assert.match(textoLimite, /Limite: 5 perguntas a cada 10 minutos/);
    assert.match(textoLimite, /Espere 10 min para perguntar de novo/);
    const contadorLimite = page.locator('.chat-msg-limite .chat-contador');
    assert.match(await contadorLimite.innerText(), /^Tempo restante: \d{2}:\d{2}$/);
    assert.equal(await contadorLimite.getAttribute('aria-hidden'), 'true');
    assert.equal(await page.locator('#chat-input').isDisabled(), true);
    assert.equal(await page.locator('#chat-form button[type="submit"]').isDisabled(), true);
    const contagemInicial = await contadorLimite.innerText();
    await page.waitForTimeout(1250);
    const contagemDepois = await contadorLimite.innerText();
    assert.notEqual(contagemDepois, contagemInicial);
    assert.equal(await page.locator('#chat-mensagens .chat-msg-usuario').count(), 6);
    assert.equal(await page.locator('#chat-mensagens .chat-msg-assistente').count(), 6);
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
    assert.match(await page.locator('.perfil-card').innerText(), /PERFIL DO @PLINIOMABESI/);
    assert.equal(await page.locator('.perfil-editar').count(), 0);
    assert.ok(
      (await page.locator('.perfil-nota').evaluate((el) => getComputedStyle(el).textAlign)) === 'left',
      'nota do card alinhada à esquerda no celular',
    );
    const overflowPerfilMobile = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflowPerfilMobile <= 2, `overflow horizontal mobile no perfil: ${overflowPerfilMobile}px`);
    await page.screenshot({ path: path.join(capturas, 'perfil-mobile-escuro.jpg'), fullPage: true, type: 'jpeg', quality: 72 });
    await page.click('#themebtn');
    await page.waitForTimeout(120);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.tema), 'claro');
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
    await page.goto(`${amb.baseUrl}/painel/faq`, { waitUntil: 'networkidle' });
    const secaoSemResposta = page.locator('#faq-sem-resposta + .bloco-form');
    assert.match(await secaoSemResposta.innerText(), /Qual o preço do bolo de morango\?/);
    assert.match(await secaoSemResposta.innerText(), /1 vez \(tema parecido\)/);
    assert.match(await secaoSemResposta.innerText(), /22\/12\/2026 às 12:00 UTC/);
    assert.match(await secaoSemResposta.innerText(), /sem identificar o visitante/);
    await page.screenshot({ path: path.join(capturas, 'painel-faq-sem-resposta.jpg'), fullPage: true, type: 'jpeg', quality: 72 });
    await Promise.all([
      page.waitForURL(/\/painel\/faq#faq-sem-resposta$/),
      secaoSemResposta.locator('form[action="/painel/faq/sem-resposta/revisar"] button[type="submit"]').click(),
    ]);
    assert.match(await page.locator('.aviso-ok').innerText(), /pergunta revisada foi limpa/);
    assert.match(await page.locator('main').innerText(), /Nenhuma pergunta sem resposta guardada\./);

    assert.deepEqual(errosPagina, [], `erros de página no navegador: ${errosPagina.join(' | ')}`);
    const errosConsoleInesperados = errosConsole.filter(
      (msg) => !/status of (422 \(Unprocessable Entity\)|429 \(Too Many Requests\)|502 \(Bad Gateway\))/.test(msg),
    );
    assert.deepEqual(errosConsoleInesperados, [], `erros de console no navegador: ${errosConsoleInesperados.join(' | ')}`);
    console.log('E2E navegador: OK (desktop + mobile, temas claro/escuro, home, categorias, logos, social SVG, FAQ base única e ampliada, chat IA com links/contexto/pergunta ambígua/blog/erro-retry/fallback/limite, perguntas sem resposta no painel, artigo com vídeo, login, painel, perfis de autores, moderação, contato)');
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
