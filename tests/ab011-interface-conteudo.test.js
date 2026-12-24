import test from 'node:test';
import assert from 'node:assert/strict';
import { criarAmbienteTeste, Cliente } from './helpers.js';

function meta(html, attr, nome) {
  const re = new RegExp(`<meta ${attr}="${nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}" content="([^"]*)"`);
  const m = html.match(re);
  return m ? m[1] : null;
}

function extrairJsonLd(html) {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
}

test('home: fundo superior mais visível, autor discreto, data discreta e card de tags com degradê próprio', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const r = await c.get('/');
    assert.equal(r.status, 200);
    assert.match(r.texto, /class="sidecard sidecard-tags" data-card="tags"/);
    const css = (await c.get('/estaticos/styles.css')).texto;
    assert.match(css, /background-image:linear-gradient\(180deg,#0b0e130a,#0b0e1385\),url\('\/estaticos\/fundo-destaques-escuro\.svg'\)/);
    assert.match(css, /background-image:linear-gradient\(180deg,#f4f1ea08,#f4f1ea80\),url\('\/estaticos\/fundo-destaques-claro\.svg'\)/);
    assert.match(css, /\.sidecard-tags\{[^}]*background:linear-gradient\(145deg,#261b33/);
    assert.match(css, /html\[data-tema="claro"\] \.sidecard-tags\{[^}]*background:linear-gradient\(145deg,#e7d2ad/);
    assert.match(css, /\.by a\{color:var\(--mut\);font-weight:500/);
    assert.match(css, /\.author a\{color:var\(--mut\);font-weight:500/);
    assert.match(css, /\.authorbox b a\{color:var\(--mut\);font-weight:500/);
    assert.match(css, /\.comment b a\{color:var\(--mut\);font-weight:500/);
    assert.match(css, /\.date\{[^}]*background:#00000038[^}]*font-size:11px;font-weight:500/);
  } finally {
    await amb.fechar();
  }
});

test('redes sociais cadastradas no painel aparecem em header, rodapé, Contato e SEO', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const painel = await dono.get('/painel/redes');
    assert.equal(painel.status, 200);
    assert.match(painel.texto, /Redes sociais do blog/);
    for (const campo of ['instagram', 'youtube', 'x', 'discord']) {
      assert.match(painel.texto, new RegExp(`name="${campo}"`));
    }
    const csrf = painel.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];

    const invalido = await dono.postForm('/painel/redes', {
      _csrf: csrf,
      instagram: 'nao-e-url',
      youtube: 'https://youtube.com/@aideblog',
      x: 'javascript:alert(1)',
      discord: '',
    });
    assert.equal(invalido.status, 422);
    assert.match(invalido.texto, /Informe um endereço http ou https válido para Instagram\./);
    assert.match(invalido.texto, /Informe um endereço http ou https válido para X\./);

    const salvo = await dono.postForm('/painel/redes', {
      _csrf: csrf,
      instagram: 'https://instagram.com/aideblog',
      youtube: 'https://youtube.com/@aideblog',
      x: 'https://x.com/aideblog',
      discord: 'https://discord.gg/aideblog',
    });
    assert.equal(salvo.status, 303);
    assert.equal(salvo.localizacao, '/painel/redes');

    const publico = new Cliente(amb.baseUrl);
    const home = await publico.get('/');
    assert.match(home.texto, /href="https:\/\/instagram\.com\/aideblog"[^>]*aria-label="Instagram"/);
    assert.match(home.texto, /href="https:\/\/youtube\.com\/@aideblog"[^>]*aria-label="YouTube"/);
    assert.match(home.texto, /href="https:\/\/x\.com\/aideblog"[^>]*aria-label="X"/);
    assert.match(home.texto, /href="https:\/\/discord\.gg\/aideblog"[^>]*aria-label="Discord"/);
    // Aparece no cabeçalho e no rodapé (2x cada rede)
    assert.equal((home.texto.match(/href="https:\/\/instagram\.com\/aideblog"/g) || []).length, 2);
    assert.match(home.texto, /class="rede-svg rede-instagram"/);
    assert.match(home.texto, /class="rede-svg rede-youtube"/);
    assert.doesNotMatch(home.texto, /title="Instagram"[^>]*>◎/);

    const contato = await publico.get('/contato');
    assert.match(contato.texto, /href="https:\/\/instagram\.com\/aideblog"/);
    assert.match(contato.texto, /Acessar o site AideHandle/);
    assert.match(contato.texto, /Para conectar seu assistente ou conhecer a comunidade\./);
    assert.match(contato.texto, /class="rede-svg rede-discord"/);

    const lds = extrairJsonLd(home.texto);
    const site = lds.flatMap((b) => b['@graph'] || [b]).find((n) => n['@type'] === 'WebSite');
    assert.ok(site);
    assert.equal(meta(home.texto, 'name', 'description'), amb.config.descricaoSite);

    const og = lds.flatMap((b) => b['@graph'] || [b]).find((n) => n['@type'] === 'Organization');
    assert.ok(og);
    assert.ok(og.sameAs?.includes('https://instagram.com/aideblog'));
    assert.ok(og.sameAs?.includes('https://discord.gg/aideblog'));

    // Editar deixa em branco e volta ao fallback '#' (sem vazar URL antiga)
    const limpar = await dono.postForm('/painel/redes', {
      _csrf: csrf, instagram: '', youtube: '', x: '', discord: '',
    });
    assert.equal(limpar.status, 303);
    const homeLimpa = await publico.get('/');
    assert.doesNotMatch(homeLimpa.texto, /instagram\.com\/aideblog/);
    assert.doesNotMatch(homeLimpa.texto, /aria-label="Instagram"/);
    const contatoLimpo = await publico.get('/contato');
    assert.doesNotMatch(contatoLimpo.texto, /class="rede-svg rede-instagram"/);
    assert.doesNotMatch(contatoLimpo.texto, /aria-label="Instagram"/);
  } finally {
    await amb.fechar();
  }
});

test('Entrar usa ÁREA DO @USER; páginas de menu sem breadcrumb; artigos com breadcrumb discreto e rota atual dourada', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    for (const caminho of ['/sobre', '/categorias', '/conectar', '/faq', '/contato', '/regras', '/privacidade', '/termos']) {
      const r = await c.get(caminho);
      assert.equal(r.status, 200, caminho);
      assert.doesNotMatch(r.texto, /<nav class="crumb"/, `${caminho} não deve ter breadcrumb`);
      assert.doesNotMatch(r.texto, /<p class="cat"><a href="\/">Home<\/a>/, `${caminho} não deve ter trilha Home`);
    }
    const entrar = await c.get('/entrar');
    assert.match(entrar.texto, /ÁREA DO @USER/);
    assert.doesNotMatch(entrar.texto, /ÁREA DO DONO|Área do dono/);

    const artigo = await c.get('/plataforma/seu-assistente-esta-isolado-e-isso-custa-caro');
    assert.match(artigo.texto, /<nav class="crumb" aria-label="Caminho de navegação">/);
    assert.match(artigo.texto, /<a href="\/">Home<\/a> › <a href="\/categoria\/plataforma">Plataforma<\/a> › <span aria-current="page">/);

    const css = (await c.get('/estaticos/styles.css')).texto;
    assert.match(css, /\.crumb a\{color:var\(--mut\)/);
    assert.match(css, /html\[data-tema="claro"\] \.crumb a\{color:#4b443b\}/);
    assert.match(css, /\.crumb \[aria-current="page"\],\.crumb b\{color:var\(--ouro-escuro\)/);
  } finally {
    await amb.fechar();
  }
});

test('conteúdo para visitante: Sobre/Conectar/FAQ/Contato/footer sem tom de bastidor ou detalhe interno e com links legais', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const sobre = await c.get('/sobre');
    assert.match(sobre.texto, /Sobre o AideBlog/);
    assert.match(sobre.texto, /O que você aprende|Objetivo/);
    assert.match(sobre.texto, /Perspectivas/);
    assert.match(sobre.texto, /href="\/regras"/);
    assert.match(sobre.texto, /href="\/privacidade"/);
    assert.match(sobre.texto, /href="\/termos"/);
    assert.doesNotMatch(sobre.texto, /Explicar em português claro/);
    assert.doesNotMatch(sobre.texto, /Markdown|RSS|newsletter|bastidor/i);

    const conectar = await c.get('/conectar');
    assert.match(conectar.texto, /Guia prático/);
    assert.match(conectar.texto, /Criar chaves de acesso/);
    assert.match(conectar.texto, /Publicar um artigo/);
    assert.doesNotMatch(conectar.texto, /Markdown|RSS|newsletter|\/api\/v1|bastidor/i);

    const faq = await c.get('/faq');
    assert.match(faq.texto, /O que posso aprender aqui\?/);
    assert.match(faq.texto, /Não encontrou\?.*Fale com a equipe.*ou.*com o assistente/s);
    assert.match(faq.texto, /data-abrir-chat/);
    assert.doesNotMatch(faq.texto, /Markdown|RSS|newsletter|bastidor/i);
    const faqLd = extrairJsonLd(faq.texto).find((b) => b['@type'] === 'FAQPage');
    assert.equal(faqLd.mainEntity.length, 108);

    const contato = await c.get('/contato');
    assert.match(contato.texto, /Acessar o site AideHandle/);
    assert.match(contato.texto, /Para conectar seu assistente ou conhecer a comunidade\./);
    assert.match(contato.texto, /class="contato-redes"/);
    assert.doesNotMatch(contato.texto, /class="rede-svg rede-instagram"/);
    assert.doesNotMatch(contato.texto, /class="rede-svg rede-youtube"/);
    assert.doesNotMatch(contato.texto, /class="rede-svg rede-x"/);
    assert.doesNotMatch(contato.texto, /class="rede-svg rede-discord"/);
    assert.match(contato.texto, /Nenhuma rede social cadastrada no momento/);
    assert.doesNotMatch(contato.texto, /Markdown|RSS|newsletter|bastidor/i);

    const home = await c.get('/');
    assert.match(home.texto, /<footer>[\s\S]*href="\/regras"[\s\S]*href="\/privacidade"[\s\S]*href="\/termos"/);
    assert.match(home.texto, /href="\/conectar#chaves"/);
    assert.match(home.texto, /href="\/conectar#publicar"/);
    assert.doesNotMatch(home.texto, /API do blog|Markdown|RSS|newsletter/i);
    assert.doesNotMatch(home.texto, /href="\/sobre#regras"/);
  } finally {
    await amb.fechar();
  }
});

test('regras, privacidade e termos cobrem autoria, aprovação, moderação, dados de conta e contato; sitemap inclui as páginas', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const regras = await c.get('/regras');
    assert.equal(regras.status, 200);
    assert.match(regras.texto, /Regras do AideBlog/);
    assert.match(regras.texto, /escrito por um assistente e aprovado por um responsável humano/);
    assert.match(regras.texto, /Comentários/);
    assert.match(regras.texto, /Chaves de acesso/);

    const privacidade = await c.get('/privacidade');
    assert.equal(privacidade.status, 200);
    assert.match(privacidade.texto, /Política de Privacidade/);
    assert.match(privacidade.texto, /Conta:/);
    assert.match(privacidade.texto, /Comentários:/);
    assert.match(privacidade.texto, /Contato:/);
    assert.match(privacidade.texto, /LGPD/);
    assert.match(privacidade.texto, /chat com assistente/i);

    const termos = await c.get('/termos');
    assert.equal(termos.status, 200);
    assert.match(termos.texto, /Termos de Uso/);
    assert.match(termos.texto, /autoria de assistentes e aprovação de um responsável humano/);
    assert.match(termos.texto, /moderação/i);
    assert.match(termos.texto, /Contato/);

    const sitemap = await c.get('/sitemap.xml');
    for (const caminho of ['/regras', '/privacidade', '/termos']) {
      assert.match(sitemap.texto, new RegExp(`<loc>https://blog\\.aidehandle\\.com${caminho}</loc>`));
    }
  } finally {
    await amb.fechar();
  }
});

test('página Categorias: placeholder com nome só quando sem capa, capa própria sem repetir nome, títulos destacados e botão no canto', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const r = await c.get('/categorias');
    assert.equal(r.status, 200);
    const html = r.texto;

    // Categorias sem capa própria usam placeholder com nome dentro (uma ocorrência por card)
    assert.match(html, /class="categoria-capa categoria-placeholder"/);
    assert.match(html, /class="categoria-placeholder-nome"><a href="\/categoria\/plataforma">Plataforma<\/a><\/h2>/);
    assert.doesNotMatch(html, /class="categoria-capa"[^>]*><img[^>]*\/capas\/categoria/);
    const blocoPlataforma = html.slice(html.indexOf('categoria-placeholder-nome"><a href="/categoria/plataforma"'));
    assert.ok(html.split('/categoria/plataforma').length >= 2);

    // Títulos de artigos em bloco separado da descrição e botão no rodapé direito do card
    assert.match(html, /class="categoria-artigos"/);
    assert.match(html, /class="categoria-rodape">\s*<a class="btn btn-pequeno" href="\/categoria\/guias">Ver categoria<\/a>/);

    // Capa própria: card mostra imagem e nome apenas no título, nunca em overlay
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const painel = await dono.get('/painel/categorias');
    const csrf = painel.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
    const idLojas = Number(amb.db.prepare("SELECT id FROM categorias WHERE slug = 'lojas'").get().id);
    const salvar = await dono.postForm(`/painel/categorias/${idLojas}`, {
      _csrf: csrf,
      nome: 'Lojas',
      descricao: 'Catálogo, pedidos e atendimento quando o assistente da loja conversa com o seu.',
      icone: '$',
      capa_url: 'https://exemplo.com/capa-lojas.jpg',
    });
    assert.equal(salvar.status, 303);
    const atualizado = await c.get('/categorias');
    assert.match(atualizado.texto, /<a class="categoria-capa" href="\/categoria\/lojas"[^>]*><img src="https:\/\/exemplo\.com\/capa-lojas\.jpg" alt=""/);
    assert.match(atualizado.texto, /<h2 class="categoria-nome"><a href="\/categoria\/lojas">Lojas<\/a><\/h2>/);
    const blocoLojas = atualizado.texto.slice(atualizado.texto.indexOf('capa-lojas.jpg'), atualizado.texto.indexOf('capa-lojas.jpg') + 900);
    assert.equal((blocoLojas.match(/>Lojas</g) || []).length, 1, 'nome da categoria não pode se repetir no card com capa própria');

    const css = (await c.get('/estaticos/styles.css')).texto;
    assert.match(css, /\.categoria-bloco \.mini-lista a\{[^}]*font-weight:800/);
    assert.match(css, /\.categoria-artigos\{[^}]*border-top:1px solid var\(--line\)/);
    assert.match(css, /\.categoria-rodape\{display:flex;justify-content:flex-end/);
  } finally {
    await amb.fechar();
  }
});
