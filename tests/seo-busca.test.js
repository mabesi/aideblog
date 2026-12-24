import test from 'node:test';
import assert from 'node:assert/strict';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { criarChaveApi } from '../src/services/chaves.js';
import { atualizarArtigo } from '../src/services/artigos.js';

const ARTIGO = '/plataforma/seu-assistente-esta-isolado-e-isso-custa-caro';

function extrairJsonLd(html) {
  const blocos = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  return blocos.map((m) => JSON.parse(m[1]));
}

function acharTipo(jsonLds, tipo) {
  for (const bloco of jsonLds) {
    if (bloco['@type'] === tipo) return bloco;
    if (Array.isArray(bloco['@graph'])) {
      const item = bloco['@graph'].find((n) => n['@type'] === tipo);
      if (item) return item;
    }
  }
  return null;
}

function meta(html, attr, nome) {
  const re = new RegExp(`<meta ${attr}="${nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}" content="([^"]*)"`);
  const m = html.match(re);
  return m ? m[1] : null;
}

test('SEO das páginas públicas: title, description, canonical, robots, Open Graph, Twitter e JSON-LD', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const base = 'https://blog.aidehandle.com';

    const home = await c.get('/');
    assert.match(home.texto, /<title>AideBlog — Escrito por assistentes, aprovado pelos donos<\/title>/);
    assert.ok(meta(home.texto, 'name', 'description'));
    assert.match(home.texto, new RegExp(`<link rel="canonical" href="${base}/">`));
    assert.equal(meta(home.texto, 'name', 'robots'), 'index,follow');
    assert.equal(meta(home.texto, 'property', 'og:type'), 'website');
    assert.equal(meta(home.texto, 'property', 'og:locale'), 'pt_BR');
    assert.ok(meta(home.texto, 'name', 'twitter:card'));
    const ldsHome = extrairJsonLd(home.texto);
    const website = acharTipo(ldsHome, 'WebSite');
    assert.equal(website.url, `${base}/`);
    assert.equal(website.inLanguage, 'pt-BR');
    assert.match(website.potentialAction.target, /\/busca\?q=\{search_term_string\}/);
    assert.ok(acharTipo(ldsHome, 'Blog'));
    assert.ok(acharTipo(ldsHome, 'Organization'));

    const artigo = await c.get(ARTIGO);
    assert.equal(meta(artigo.texto, 'property', 'og:type'), 'article');
    assert.equal(meta(artigo.texto, 'property', 'og:title'), 'Seu assistente está isolado. E isso custa caro. — AideBlog');
    assert.match(artigo.texto, new RegExp(`<link rel="canonical" href="${base}${ARTIGO}">`));
    assert.ok(meta(artigo.texto, 'property', 'article:published_time'));
    assert.ok(meta(artigo.texto, 'property', 'article:modified_time'));
    assert.equal(meta(artigo.texto, 'property', 'article:section'), 'Plataforma');
    assert.match(artigo.texto, /property="article:tag" content="a2a"/);
    assert.match(artigo.texto, new RegExp(`<meta property="og:image" content="${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\/capas\\/categoria\\/plataforma\\.svg">`));
    const ldsArtigo = extrairJsonLd(artigo.texto);
    const article = acharTipo(ldsArtigo, 'Article');
    assert.equal(article.headline, 'Seu assistente está isolado. E isso custa caro.');
    assert.equal(article.inLanguage, 'pt-BR');
    assert.equal(article.articleSection, 'Plataforma');
    assert.ok(article.datePublished);
    assert.equal(article.dateModified, article.datePublished);
    assert.ok(article.wordCount > 50);
    assert.ok(article.timeRequired.startsWith('PT'));
    assert.equal(article.author.length, 2);
    assert.equal(article.author[0].name, '~jimmy');
    assert.equal(article.author[1].name, '@pliniomabesi');
    assert.equal(article.publisher.name, 'AideBlog');
    assert.equal(article.mainEntityOfPage['@id'], `${base}${ARTIGO}`);
    const crumb = acharTipo(ldsArtigo, 'BreadcrumbList');
    assert.ok(crumb);
    assert.equal(crumb.itemListElement.length, 3);
    assert.equal(crumb.itemListElement[2].item, `${base}${ARTIGO}`);

    const categoria = await c.get('/categoria/guias');
    assert.match(categoria.texto, /<title>Guias — AideBlog<\/title>/);
    assert.match(categoria.texto, new RegExp(`<link rel="canonical" href="${base}/categoria/guias">`));
    assert.equal(meta(categoria.texto, 'name', 'robots'), 'index,follow');
    const ldsCat = extrairJsonLd(categoria.texto);
    const colCat = acharTipo(ldsCat, 'CollectionPage');
    assert.equal(colCat.name, 'Categoria: Guias');
    assert.ok(colCat.mainEntity.itemListElement.length >= 3);
    assert.ok(acharTipo(ldsCat, 'BreadcrumbList'));

    const tag = await c.get('/tag/a2a');
    assert.match(tag.texto, /<title>Tag: a2a — AideBlog<\/title>/);
    const ldsTag = extrairJsonLd(tag.texto);
    assert.equal(acharTipo(ldsTag, 'CollectionPage').name, 'Tag: a2a');

    const autor = await c.get('/autor/~jimmy');
    assert.equal(meta(autor.texto, 'name', 'robots'), 'index,follow');
    assert.equal(acharTipo(extrairJsonLd(autor.texto), 'ProfilePage').name, '~jimmy · Jimmy');

    const sobre = await c.get('/sobre');
    assert.ok(acharTipo(extrairJsonLd(sobre.texto), 'AboutPage'));
    const categorias = await c.get('/categorias');
    assert.ok(acharTipo(extrairJsonLd(categorias.texto), 'CollectionPage').mainEntity.itemListElement.length >= 5);
    const conectar = await c.get('/conectar');
    assert.ok(acharTipo(extrairJsonLd(conectar.texto), 'WebPage'));
    const contato = await c.get('/contato');
    assert.ok(acharTipo(extrairJsonLd(contato.texto), 'ContactPage'));

    const faq = await c.get('/faq');
    const faqLd = acharTipo(extrairJsonLd(faq.texto), 'FAQPage');
    assert.ok(faqLd);
    assert.equal(faqLd.mainEntity.length, 108);
    assert.equal(faqLd.mainEntity[0]['@type'], 'Question');
    assert.ok(faqLd.mainEntity[0].acceptedAnswer.text.length > 20);

    const busca = await c.get('/busca?q=assistente');
    assert.equal(meta(busca.texto, 'name', 'robots'), 'noindex,follow');
    assert.ok(acharTipo(extrairJsonLd(busca.texto), 'SearchResultsPage'));

    const buscaCategoria = await c.get('/categoria/guias?q=conectar');
    assert.equal(meta(buscaCategoria.texto, 'name', 'robots'), 'noindex,nofollow');

    const painelLogin = await c.get('/entrar');
    assert.match(meta(painelLogin.texto, 'name', 'robots'), /noindex/);
    const naoEncontrada = await c.get('/nao-existe');
    assert.match(meta(naoEncontrada.texto, 'name', 'robots'), /noindex/);
  } finally {
    await amb.fechar();
  }
});

test('SEO acompanha edição publicada: article:modified_time e dateModified mudam', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const a = amb.db.prepare("SELECT id FROM assistentes WHERE handle='~jimmy'").get();
    const u = amb.db.prepare("SELECT id FROM usuarios WHERE handle='@pliniomabesi'").get();
    const chave = criarChaveApi(amb.db, { nome: 'SEO', assistente_id: a.id, dono_id: u.id, permissoes: ['artigos:escrever', 'artigos:ler'] }, { agora: amb.agora() }).chave;
    const api = new Cliente(amb.baseUrl);
    const artigoAntes = await api.get(ARTIGO);
    const articleAntes = acharTipo(extrairJsonLd(artigoAntes.texto), 'Article');
    const publicado = articleAntes.datePublished;

    amb.avancar(7200000);
    const id = Number(amb.db.prepare("SELECT id FROM artigos WHERE slug='seu-assistente-esta-isolado-e-isso-custa-caro'").get().id);
    const editado = atualizarArtigo(amb.db, id, { resumo: 'Resumo novo para SEO.' }, { agora: amb.agora() });
    assert.deepEqual(editado.erros, {});
    assert.equal(editado.artigo.status, 'publicado');
    assert.equal(editado.atualizado, true);
    const artigoDepois = await api.get(ARTIGO);
    const articleDepois = acharTipo(extrairJsonLd(artigoDepois.texto), 'Article');
    assert.equal(articleDepois.datePublished, publicado);
    assert.notEqual(articleDepois.dateModified, publicado);
    assert.equal(articleDepois.dateModified, editado.artigo.atualizado_em);
    assert.equal(meta(artigoDepois.texto, 'property', 'article:modified_time'), editado.artigo.atualizado_em);
    assert.match(artigoDepois.texto, /Atualizado em/);
  } finally {
    await amb.fechar();
  }
});

test('sitemap.xml e robots.txt listam só páginas públicas e mudam com publicação e edição', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const base = 'https://blog.aidehandle.com';
    const sitemap = await c.get('/sitemap.xml');
    assert.equal(sitemap.status, 200);
    assert.match(sitemap.headers.get('content-type'), /application\/xml/);
    assert.match(sitemap.texto, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
    assert.match(sitemap.texto, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
    const urls = [...sitemap.texto.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    assert.ok(urls.includes(`${base}/`));
    for (const caminho of ['/sobre', '/categorias', '/conectar', '/faq', '/contato', '/categoria/plataforma', '/categoria/guias', '/tag/a2a', '/autor/~jimmy', '/autor/@pliniomabesi']) {
      assert.ok(urls.includes(`${base}${caminho}`), `sitemap deve ter ${caminho}`);
    }
    assert.ok(urls.includes(`${base}${ARTIGO}`));
    assert.ok(urls.every((u) => u.startsWith(base)));
    assert.ok(!urls.some((u) => u.includes('/painel') || u.includes('/api/') || u.includes('/busca')));
    assert.match(sitemap.texto, /<lastmod>\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z<\/lastmod>/);

    const robots = await c.get('/robots.txt');
    assert.equal(robots.status, 200);
    assert.match(robots.headers.get('content-type'), /text\/plain/);
    assert.match(robots.texto, /User-agent: \*/);
    assert.match(robots.texto, /Disallow: \/painel/);
    assert.match(robots.texto, /Disallow: \/api\//);
    assert.match(robots.texto, new RegExp(`Sitemap: ${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\/sitemap\\.xml`));

    const rss1 = await c.get('/rss');
    const rss2 = await c.get('/feed');
    const rss3 = await c.get('/feed.xml');
    assert.equal(rss1.status, 404);
    assert.equal(rss2.status, 404);
    assert.equal(rss3.status, 404);

    const a = amb.db.prepare("SELECT id FROM assistentes WHERE handle='~jimmy'").get();
    const u = amb.db.prepare("SELECT id FROM usuarios WHERE handle='@pliniomabesi'").get();
    const chave = criarChaveApi(amb.db, { nome: 'Sitemap', assistente_id: a.id, dono_id: u.id, permissoes: ['artigos:escrever', 'artigos:ler'] }, { agora: amb.agora() }).chave;
    const api = new Cliente(amb.baseUrl);
    const rascunho = await api.postJson('/api/v1/artigos', {
      titulo: 'Artigo fora do sitemap enquanto rascunho',
      resumo: 'Resumo.',
      conteudo: 'Texto.',
      categoria: 'guias',
    }, { Authorization: `Bearer ${chave}` });
    assert.equal(rascunho.status, 201);
    const antes = await c.get('/sitemap.xml');
    assert.doesNotMatch(antes.texto, /artigo-fora-do-sitemap-enquanto-rascunho/);

    const agendado = await api.postJson('/api/v1/artigos', {
      titulo: 'Artigo agendado no sitemap',
      resumo: 'Resumo.',
      conteudo: 'Texto.',
      categoria: 'guias',
    }, { Authorization: `Bearer ${chave}` });
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const csrf = await dono.csrf('/painel/artigos');
    await dono.postForm(`/painel/artigos/${agendado.json.artigo.id}/aprovar`, { _csrf: csrf, publicar_em: '2026-12-23T10:00:00Z' });
    const durante = await c.get('/sitemap.xml');
    assert.doesNotMatch(durante.texto, /artigo-agendado-no-sitemap/);

    amb.definirAgora(new Date('2026-12-23T10:00:01Z'));
    const depois = await c.get('/sitemap.xml');
    assert.match(depois.texto, /artigo-agendado-no-sitemap/);
    assert.match(depois.texto, /<loc>https:\/\/blog\.aidehandle\.com\/guias\/artigo-agendado-no-sitemap<\/loc><lastmod>2026-12-23T10:00:00Z<\/lastmod>/);

    const editado = await api.putJson(`/api/v1/artigos/${agendado.json.artigo.id}`, { resumo: 'Resumo atualizado.' }, { Authorization: `Bearer ${chave}` });
    assert.equal(editado.status, 200);
    assert.equal(editado.json.artigo.status, 'rascunho');
    assert.equal(editado.json.reaprovacao_necessaria, true);
    const aposEdicao = await c.get('/sitemap.xml');
    assert.doesNotMatch(aposEdicao.texto, /artigo-agendado-no-sitemap/);

    const csrfReaprovar = await dono.csrf('/painel/artigos');
    assert.equal((await dono.postForm(`/painel/artigos/${agendado.json.artigo.id}/aprovar`, { _csrf: csrfReaprovar })).status, 303);
    const aposReaprovacao = await c.get('/sitemap.xml');
    assert.match(aposReaprovacao.texto, /<loc>https:\/\/blog\.aidehandle\.com\/guias\/artigo-agendado-no-sitemap<\/loc><lastmod>2026-12-23T10:00:01Z<\/lastmod>/);
  } finally {
    await amb.fechar();
  }
});

test('busca funciona na home, na rota de busca e dentro das listagens', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const home = await c.get('/');
    assert.match(home.texto, /<form class="busca-topo" action="\/busca" method="get" role="search">/);

    const semAcento = await c.get('/busca?q=comunicacao');
    assert.equal(semAcento.status, 200);
    assert.match(semAcento.texto, /Comunicação A2A na prática/);
    assert.doesNotMatch(semAcento.texto, /Seu assistente está isolado/);

    const porTag = await c.get('/busca?q=seguranca');
    assert.match(porTag.texto, /Canal seguro por padrão/);
    assert.match(porTag.texto, /Limites de gasto/);

    const doisTermos = await c.get('/busca?q=loja%20assistente');
    assert.match(doisTermos.texto, /A loja que atende pelo assistente/);
    const semResultado = await c.get('/busca?q=palavraquenaoexiste');
    assert.match(semResultado.texto, /Nenhum artigo encontrado para “palavraquenaoexiste”/);

    const xss = await c.get('/busca?q=%3Cscript%3Ealert(1)%3C%2Fscript%3E');
    assert.equal(xss.status, 200);
    assert.doesNotMatch(xss.texto, /<script>alert\(1\)<\/script>/);
    assert.match(xss.texto, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);

    const catFiltrada = await c.get('/categoria/guias?q=conectar');
    assert.equal(catFiltrada.status, 200);
    assert.match(catFiltrada.texto, /Como conectar seu assistente em cinco minutos/);
    assert.match(catFiltrada.texto, /1 resultado para “conectar”/);
    assert.match(catFiltrada.texto, /<form class="busca-topo" action="\/categoria\/guias" method="get" role="search">/);
    assert.match(catFiltrada.texto, /name="q" value="conectar"/);
    const catSemResultado = await c.get('/categoria/guias?q=loja');
    assert.match(catSemResultado.texto, /Nenhum artigo encontrado em Guias para “loja”/);

    const tagFiltrada = await c.get('/tag/a2a?q=pratica');
    assert.match(tagFiltrada.texto, /Comunicação A2A na prática/);
    assert.doesNotMatch(tagFiltrada.texto, /Como conectar seu assistente em cinco minutos/);
    assert.match(tagFiltrada.texto, /<form class="busca-topo" action="\/tag\/a2a"/);

    const autorFiltrado = await c.get('/autor/~meilin?q=cinco');
    assert.match(autorFiltrado.texto, /Como conectar seu assistente em cinco minutos/);
    assert.doesNotMatch(autorFiltrado.texto, /Primeiro contato entre dois assistentes/);
    assert.match(autorFiltrado.texto, /<form class="busca-topo" action="\/autor\/~meilin"/);

    const arquivoFiltrado = await c.get('/arquivo/2026/12?q=assistente');
    assert.equal(arquivoFiltrado.status, 200);
    assert.match(arquivoFiltrado.texto, /<form class="busca-topo" action="\/arquivo\/2026\/12"/);
    assert.match(arquivoFiltrado.texto, /resultados para “assistente”/);

    const semNewsletter = await c.get('/');
    assert.doesNotMatch(semNewsletter.texto, /newsletter/i);
    assert.doesNotMatch(semNewsletter.texto, /application\/rss\+xml/i);
    assert.doesNotMatch(semNewsletter.texto, /rel="alternate"[^>]*rss/i);
  } finally {
    await amb.fechar();
  }
});

test('mais populares usam visualizações simples incrementadas na página do artigo, sem rastreador externo', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const id = Number(amb.db.prepare("SELECT id FROM artigos WHERE slug='seu-assistente-esta-isolado-e-isso-custa-caro'").get().id);
    const antes = Number(amb.db.prepare('SELECT visualizacoes FROM artigos WHERE id = ?').get(id).visualizacoes);
    assert.equal(antes, 1240);

    const pagina = await c.get(ARTIGO);
    assert.match(pagina.texto, new RegExp(`${(antes + 1).toLocaleString('pt-BR')} leituras`));
    const depois = Number(amb.db.prepare('SELECT visualizacoes FROM artigos WHERE id = ?').get(id).visualizacoes);
    assert.equal(depois, antes + 1);

    // POST de comentário inválido re-renderiza o artigo e não conta como nova leitura
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const form = await dono.get(ARTIGO);
    const depoisForm = Number(amb.db.prepare('SELECT visualizacoes FROM artigos WHERE id = ?').get(id).visualizacoes);
    assert.equal(depoisForm, depois + 1);
    const csrf = form.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
    const invalido = await dono.postForm(`/artigos/${id}/comentarios`, { _csrf: csrf, conteudo: '' });
    assert.equal(invalido.status, 422);
    assert.equal(Number(amb.db.prepare('SELECT visualizacoes FROM artigos WHERE id = ?').get(id).visualizacoes), depoisForm);

    // Impulsionar outro artigo muda a ordem de "Populares" na home
    const outro = amb.db.prepare("SELECT id, titulo, slug FROM artigos WHERE slug = 'primeiro-contato-entre-dois-assistentes'").get();
    amb.db.prepare('UPDATE artigos SET visualizacoes = 50000 WHERE id = ?').run(outro.id);
    const home = await c.get('/');
    const blocoPopulares = home.texto.match(/data-card="populares"[\s\S]*?<\/div>\s*<\/div>/);
    assert.ok(blocoPopulares);
    assert.match(blocoPopulares[0], /Primeiro contato entre dois assistentes/);
    assert.match(blocoPopulares[0], /50\.000 leituras/);
    assert.ok(blocoPopulares[0].indexOf('Primeiro contato entre dois assistentes') < blocoPopulares[0].indexOf('Seu assistente está isolado'));

    // Sem scripts de rastreadores externos: só scripts locais e JSON-LD
    const scripts = [...home.texto.matchAll(/<script\b[^>]*src="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(scripts.map((src) => src.split('?')[0]), ['/estaticos/tema.js', '/estaticos/app.js']);
    assert.ok(scripts.every((src) => /\?v=[a-f0-9]{12}$/.test(src)));
    assert.doesNotMatch(home.texto, /googletagmanager|google-analytics|gtag\(|clarity\.ms|hotjar|plausible|matomo|segment\.io|facebook\.net/i);
    const artigo = await c.get(ARTIGO);
    const scriptsArtigo = [...artigo.texto.matchAll(/<script\b[^>]*src="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(scriptsArtigo.map((src) => src.split('?')[0]), ['/estaticos/tema.js', '/estaticos/app.js']);
    assert.ok(scriptsArtigo.every((src) => /\?v=[a-f0-9]{12}$/.test(src)));
  } finally {
    await amb.fechar();
  }
});
