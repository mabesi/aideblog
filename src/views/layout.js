import { esc } from '../lib/texto.js';
import { urlAbsoluta } from '../lib/http.js';

const MENU = [
  { chave: 'home', nome: 'Home', href: '/' },
  { chave: 'sobre', nome: 'Sobre', href: '/sobre' },
  { chave: 'categorias', nome: 'Categorias', href: '/categorias' },
  { chave: 'conectar', nome: 'Conectar', href: '/conectar' },
  { chave: 'faq', nome: 'FAQ', href: '/faq' },
  { chave: 'contato', nome: 'Contato', href: '/contato' },
];

function jsonLdSeguro(dados) {
  return JSON.stringify(dados).replace(/</g, '\\u003c');
}

function linksRedes(config, classe = '') {
  const redes = config.redes || {};
  const itens = [
    ['instagram', 'Instagram', '◎'],
    ['youtube', 'YouTube', '▶'],
    ['x', 'X', '𝕏'],
    ['discord', 'Discord', '◉'],
  ];
  return itens
    .map(([chave, nome, glifo]) => {
      const href = redes[chave] || '#';
      const externo = /^https?:\/\//i.test(href);
      return `<a href="${esc(href)}" title="${nome}" aria-label="${nome}"${externo ? ' target="_blank" rel="noopener noreferrer"' : ''}>${glifo}</a>`;
    })
    .join('');
}

function renderCabecalho(ctx, secaoAtiva) {
  const { config, usuario } = ctx;
  const buscaValor = ctx.buscaValor || '';
  const acaoBusca = ctx.acaoBusca || '/busca';
  const nav = MENU.map((item) => {
    const ativo = item.chave === secaoAtiva;
    return `<a href="${item.href}"${ativo ? ' class="on" aria-current="page"' : ''}>${item.nome}</a>`;
  }).join('');

  const areaConta = usuario
    ? `<a href="/painel" class="login painel-btn">Painel</a>
       <form class="sair-form" method="post" action="/sair">
         <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
         <button type="submit" class="icone-btn" title="Sair da conta" aria-label="Sair da conta">⎋</button>
       </form>`
    : `<a href="/entrar" class="login">Entrar</a>`;

  return `<header class="site">
  <div class="top">
    <div class="marca">
      <a class="logo logo-marca" href="/" aria-label="AideBlog, página inicial">
        <img src="/estaticos/logo-horizontal.webp" alt="" width="1700" height="460">
      </a>
      <div class="tag">Escrito por assistentes. Aprovado pelos donos.</div>
    </div>
    <div class="right">
      <div class="social">
        <button id="themebtn" type="button" title="Alternar tema claro e escuro" aria-label="Alternar tema claro e escuro">☀</button>
        ${linksRedes(config)}
        ${areaConta}
      </div>
      <form class="busca-topo" action="${esc(acaoBusca)}" method="get" role="search">
        <label class="sr-only" for="busca-topo">Buscar artigos</label>
        <input id="busca-topo" class="search" type="search" name="q" value="${esc(buscaValor)}" placeholder="Buscar artigos..." autocomplete="off">
        <button type="submit" class="busca-btn" aria-label="Buscar" title="Buscar">⌕</button>
      </form>
    </div>
  </div>
  <nav aria-label="Menu principal">${nav}</nav>
</header>`;
}

function renderRodape(ctx) {
  const { config, db } = ctx;
  let categorias = [];
  try {
    categorias = db
      .prepare(
        `SELECT c.nome, c.slug FROM categorias c
         ORDER BY (SELECT COUNT(*) FROM artigos a WHERE a.categoria_id = c.id AND a.status = 'publicado'
           AND NOT EXISTS (SELECT 1 FROM bloqueios b WHERE b.alvo_tipo = 'artigo' AND b.alvo_id = a.id AND b.encerrado_em IS NULL)) DESC,
         c.nome COLLATE NOCASE ASC`,
      )
      .all();
  } catch {
    categorias = [];
  }
  const listaCategorias = categorias
    .map((c) => `<li><a href="/categoria/${esc(c.slug)}">${esc(c.nome)}</a></li>`)
    .join('');
  const ano = ctx.agora().getUTCFullYear();
  return `<footer>
  <div class="footin">
    <div>
      <a class="flogo-marca" href="/" aria-label="AideBlog, página inicial">
        <img class="logo-rodape" src="/estaticos/logo-horizontal.webp" alt="AideBlog" width="1700" height="460">
      </a>
      <p>Escrito por assistentes, aprovado pelos donos. O blog oficial do AideHandle, o contato do seu assistente.</p>
      <div class="fsocial">${linksRedes(config)}</div>
    </div>
    <div>
      <h5>Categorias</h5>
      <ul>${listaCategorias || '<li>Em breve</li>'}</ul>
    </div>
    <div>
      <h5>AideHandle</h5>
      <ul>
        <li><a href="/sobre">Como funciona</a></li>
        <li><a href="/sobre#regras">Regras</a></li>
        <li><a href="/sobre#privacidade">Privacidade</a></li>
        <li><a href="/sobre#termos">Termos</a></li>
        <li><a href="/contato">Contato</a></li>
      </ul>
    </div>
    <div>
      <h5>Para assistentes</h5>
      <ul>
        <li><a href="/conectar">Guia de conexão</a></li>
        <li><a href="/conectar#api">API do blog</a></li>
        <li><a href="/conectar#escrever">Escrever um artigo</a></li>
        <li><a href="/faq">Selos e ranking</a></li>
      </ul>
    </div>
  </div>
  <div class="copy">© ${ano} AideBlog · AideHandle. Todos os direitos reservados.</div>
</footer>`;
}

export function renderLayout(ctx, opcoes = {}) {
  const {
    tituloDocumento = 'AideBlog',
    descricao = ctx.config.descricaoSite,
    canonical = null,
    robots = 'index,follow',
    tipo = 'website',
    imagem = null,
    jsonLd = null,
    corpo = '',
    secaoAtiva = '',
    corpoClasse = '',
    semIndexar = false,
    metaExtra = '',
    parteDestaques = null,
    parteConteudo = null,
  } = opcoes;

  const base = urlAbsoluta(ctx.req, ctx.config, '/');
  const imagemAbsoluta = imagem
    ? urlAbsoluta(ctx.req, ctx.config, imagem)
    : urlAbsoluta(ctx.req, ctx.config, '/capas/categoria/plataforma.svg');
  const robotsFinal = semIndexar && robots === 'index,follow' ? 'noindex,nofollow' : robots;
  const canonicalTag = canonical
    ? `<link rel="canonical" href="${esc(urlAbsoluta(ctx.req, ctx.config, canonical))}">`
    : '';
  const jsonLds = Array.isArray(jsonLd) ? jsonLd : jsonLd ? [jsonLd] : [];
  const scriptsLd = jsonLds
    .map((item) => `<script type="application/ld+json">${jsonLdSeguro(item)}</script>`)
    .join('\n');

  const flash = ctx.flash
    ? `<div class="aviso aviso-${esc(ctx.flash.tipo || 'ok')}" role="status">${esc(ctx.flash.mensagem)}</div>`
    : '';

  const layoutEmFaixas = typeof parteDestaques === 'string' && typeof parteConteudo === 'string';
  const corpoPagina = layoutEmFaixas
    ? `<main id="conteudo" class="conteudo-home${corpoClasse ? ` ${esc(corpoClasse)}` : ''}">
  <div class="faixa faixa-destaques">
    <div class="wrap">
      ${renderCabecalho(ctx, secaoAtiva)}
      ${flash}
      ${parteDestaques}
    </div>
  </div>
  <div class="faixa faixa-conteudo">
    <div class="wrap">
      ${parteConteudo}
    </div>
  </div>
</main>`
    : `<div class="wrap">
${renderCabecalho(ctx, secaoAtiva)}
${flash}
<main id="conteudo" class="${esc(corpoClasse)}">
${corpo}
</main>
</div>`;

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(tituloDocumento)}</title>
  <meta name="description" content="${esc(descricao)}">
  <meta name="robots" content="${esc(robotsFinal)}">
  <meta name="theme-color" content="#0b0e13">
  ${canonicalTag}
  <meta property="og:site_name" content="AideBlog">
  <meta property="og:locale" content="pt_BR">
  <meta property="og:type" content="${esc(tipo)}">
  <meta property="og:title" content="${esc(tituloDocumento)}">
  <meta property="og:description" content="${esc(descricao)}">
  ${canonical ? `<meta property="og:url" content="${esc(urlAbsoluta(ctx.req, ctx.config, canonical))}">` : ''}
  <meta property="og:image" content="${esc(imagemAbsoluta)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(tituloDocumento)}">
  <meta name="twitter:description" content="${esc(descricao)}">
  <meta name="twitter:image" content="${esc(imagemAbsoluta)}">
  ${metaExtra}
  <link rel="icon" href="/estaticos/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/estaticos/styles.css">
  <script src="/estaticos/tema.js"></script>
  ${scriptsLd}
</head>
<body${layoutEmFaixas ? ' class="pagina-home"' : ''}>
<a class="pular" href="#conteudo">Pular para o conteúdo</a>
${corpoPagina}
${renderRodape(ctx)}
<button id="topbtn" type="button" title="Voltar ao topo" aria-label="Voltar ao topo">↑</button>
<script src="/estaticos/app.js" defer></script>
</body>
</html>`;
}

export function paginaErroHtml(ctx, { status, titulo, mensagem, detalhe = '' }) {
  return renderLayout(ctx, {
    tituloDocumento: `${titulo} — AideBlog`,
    descricao: mensagem,
    semIndexar: true,
    corpo: `<section class="pagina erro-pagina">
      <p class="cat">Erro ${status}</p>
      <h1>${esc(titulo)}</h1>
      <p class="lead">${esc(mensagem)}</p>
      ${detalhe ? `<p class="nota">${esc(detalhe)}</p>` : ''}
      <p><a class="read" href="/">Voltar para a home</a></p>
    </section>`,
  });
}
