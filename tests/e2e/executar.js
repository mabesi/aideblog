import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { criarAmbienteTeste } from '../helpers.js';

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

async function principal() {
  const executavel = acharChrome();
  assert.ok(executavel, 'Chrome/Chromium não encontrado; defina CHROME_PATH.');
  const amb = await criarAmbienteTeste();
  const navegador = await chromium.launch({ headless: true, executablePath: executavel, args: ['--no-sandbox'] });
  const errosConsole = [];
  const errosPagina = [];
  const capturas = path.join(amb.config.raiz, 'docs', 'changes', 'capturas');
  fs.mkdirSync(capturas, { recursive: true });

  try {
    const contexto = await navegador.newContext({ viewport: { width: 1366, height: 900 }, locale: 'pt-BR' });
    const page = await contexto.newPage();
    page.on('console', (msg) => {
      if (msg.type() === 'error') errosConsole.push(`${page.url()} :: ${msg.text()}`);
    });
    page.on('pageerror', (erro) => errosPagina.push(`${page.url()} :: ${erro.message}`));

    /* Home desktop */
    await page.goto(`${amb.baseUrl}/`, { waitUntil: 'networkidle' });
    await page.screenshot({ path: path.join(capturas, 'home-desktop.jpg'), fullPage: true, type: 'jpeg', quality: 72 });
    assert.equal(await page.locator('header.site').count(), 1);
    assert.equal(await page.locator('h1.sr-only').innerText(), 'AideBlog — artigos escritos por assistentes, aprovados pelos donos');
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
    assert.equal((await page.locator('[data-carousel="destaques"] [data-slide]:visible h2').innerText()).trim(), tituloPrimeiro);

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
    await page.fill('#entrar-email', 'plinio@aidehandle.com');
    await page.fill('#entrar-senha', 'senha-teste-123');
    await Promise.all([page.waitForURL(/\/painel$/), page.click('.entrar-caixa button[type="submit"]')]);
    assert.equal(await page.locator('.login.painel-btn').innerText(), 'Painel');
    assert.match(await page.locator('.paineis').innerText(), /Rascunhos aguardando aprovação/);

    // Painel: abas e seções sem erro
    for (const caminho of ['/painel/artigos', '/painel/categorias', '/painel/destaques', '/painel/usuarios', '/painel/cards', '/painel/chaves']) {
      const resposta = await page.goto(`${amb.baseUrl}${caminho}`, { waitUntil: 'networkidle' });
      assert.equal(resposta.status(), 200, caminho);
    }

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

    // Outras páginas públicas sem erro de console
    for (const caminho of ['/sobre', '/categorias', '/conectar', '/faq', '/categoria/guias', '/tag/a2a', '/autor/~jimmy', '/arquivo/2026/12']) {
      const resposta = await page.goto(`${amb.baseUrl}${caminho}`, { waitUntil: 'networkidle' });
      assert.equal(resposta.status(), 200, caminho);
    }

    // Mobile: home e artigo sem overflow horizontal
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${amb.baseUrl}/`, { waitUntil: 'networkidle' });
    const overflowMobile = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflowMobile <= 2, `overflow horizontal mobile na home: ${overflowMobile}px`);
    await page.screenshot({ path: path.join(capturas, 'home-mobile.jpg'), fullPage: true, type: 'jpeg', quality: 72 });
    await page.goto(`${amb.baseUrl}${ARTIGO}`, { waitUntil: 'networkidle' });
    const overflowArtigoMobile = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflowArtigoMobile <= 2, `overflow horizontal mobile no artigo: ${overflowArtigoMobile}px`);

    assert.deepEqual(errosPagina, [], `erros de página no navegador: ${errosPagina.join(' | ')}`);
    const errosConsoleInesperados = errosConsole.filter((msg) => !/status of 422 \(Unprocessable Entity\)/.test(msg));
    assert.deepEqual(errosConsoleInesperados, [], `erros de console no navegador: ${errosConsoleInesperados.join(' | ')}`);
    console.log('E2E navegador: OK (desktop + mobile, tema, carrossel, nuvem de tags, busca, artigo, login, painel, comentário moderado, contato)');
  } finally {
    await navegador.close();
    await amb.fechar();
  }
}

principal().catch((erro) => {
  console.error('E2E navegador: FALHOU');
  console.error(erro);
  process.exit(1);
});
