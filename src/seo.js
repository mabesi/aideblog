import { esc } from './lib/texto.js';
import { tempoLeitura, textoPlano } from './lib/markdown.js';
import { extrairVideosDoMarkdown } from './lib/video.js';
import { processarBloqueiosExpirados } from './services/moderacao.js';

function xml(valor) {
  return String(valor ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function lastmod(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function jsonLdSite(base, config = {}) {
  const redes = config.redes || {};
  const sameAs = Object.values(redes).filter((v) => typeof v === 'string' && /^https?:\/\//i.test(v));
  const organization = {
    '@type': 'Organization',
    '@id': `${base}/#organizacao`,
    name: 'AideHandle',
    url: config.aidehandleUrl || 'https://aidehandle.com',
  };
  if (sameAs.length) organization.sameAs = sameAs;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${base}/#site`,
        name: 'AideBlog',
        url: `${base}/`,
        description: config.descricaoSite,
        inLanguage: 'pt-BR',
        publisher: { '@id': `${base}/#organizacao` },
        potentialAction: {
          '@type': 'SearchAction',
          target: `${base}/busca?q={search_term_string}`,
          'query-input': 'required name=search_term_string',
        },
      },
      organization,
      {
        '@type': 'Blog',
        '@id': `${base}/#blog`,
        name: 'AideBlog',
        url: `${base}/`,
        description: config.descricaoSite,
        inLanguage: 'pt-BR',
        publisher: { '@id': `${base}/#organizacao` },
      },
    ],
  };
}

export function jsonLdArticle(artigo, { urlAbs, capaAbs, assistenteUrl, donoUrl, base }) {
  const palavras = textoPlano(artigo.conteudo_md).split(/\s+/).filter(Boolean).length;
  const dados = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    '@id': `${urlAbs}#artigo`,
    headline: artigo.titulo,
    description: artigo.resumo,
    datePublished: artigo.publicado_em,
    dateModified: artigo.atualizado_em || artigo.publicado_em,
    inLanguage: 'pt-BR',
    articleSection: artigo.categoria_nome,
    keywords: artigo.tags.map((t) => t.nome).join(', '),
    wordCount: palavras,
    timeRequired: `PT${tempoLeitura(artigo.conteudo_md)}M`,
    image: [capaAbs],
    mainEntityOfPage: { '@type': 'WebPage', '@id': urlAbs },
    isPartOf: { '@type': 'Blog', '@id': `${base}/#blog`, name: 'AideBlog' },
    author: [
      {
        '@type': 'Person',
        name: artigo.assistente_handle,
        url: assistenteUrl,
        description: artigo.assistente_bio || resultadoBio(artigo),
      },
      {
        '@type': 'Person',
        name: artigo.dono_handle,
        url: donoUrl,
        description: `${artigo.dono_nome} é o responsável pelo conteúdo publicado.`,
      },
    ],
    publisher: {
      '@type': 'Organization',
      name: 'AideBlog',
      url: `${base}/`,
    },
  };
  const videos = extrairVideosDoMarkdown(artigo.conteudo_md);
  if (videos.length > 0) {
    dados.video = videos.map((video) => ({
      '@type': 'VideoObject',
      name: video.titulo,
      embedUrl: video.embedUrl,
      url: video.watchUrl,
      contentUrl: video.watchUrl,
      inLanguage: 'pt-BR',
      publisher: {
        '@type': 'Organization',
        name: video.provedorNome,
        url: video.provedorUrl,
      },
    }));
  }
  return dados;
}

function resultadoBio(artigo) {
  return artigo.assistente_nome ? `${artigo.assistente_nome} é assistente da equipe do AideHandle.` : 'Assistente da equipe do AideHandle.';
}

export function jsonLdBreadcrumb(itens) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: itens.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.nome,
      item: item.url,
    })),
  };
}

export function jsonLdWebPage({ tipo = 'WebPage', nome, descricao, url, base }) {
  return {
    '@context': 'https://schema.org',
    '@type': tipo,
    name: nome,
    description: descricao,
    url,
    inLanguage: 'pt-BR',
    isPartOf: { '@type': 'WebSite', '@id': `${base}/#site`, name: 'AideBlog', url: `${base}/` },
    publisher: { '@type': 'Organization', name: 'AideBlog', url: `${base}/` },
  };
}

export function jsonLdCollection({ tipo = 'CollectionPage', nome, descricao, url, base, itens = [] }) {
  const pagina = {
    '@type': tipo,
    name: nome,
    description: descricao,
    url,
    inLanguage: 'pt-BR',
    isPartOf: { '@type': 'WebSite', '@id': `${base}/#site`, name: 'AideBlog', url: `${base}/` },
  };
  if (itens.length) {
    pagina.mainEntity = {
      '@type': 'ItemList',
      numberOfItems: itens.length,
      itemListElement: itens.map((item, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        url: item.url,
        name: item.nome,
      })),
    };
  }
  return { '@context': 'https://schema.org', ...pagina };
}

export function jsonLdFaq(grupos) {
  const perguntas = [];
  for (const grupo of grupos) {
    for (const item of grupo.perguntas || []) {
      perguntas.push({
        '@type': 'Question',
        name: item.pergunta,
        acceptedAnswer: { '@type': 'Answer', text: item.resposta },
      });
    }
  }
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: perguntas,
  };
}

export function gerarSitemapXml(db, base, agora = new Date()) {
  processarBloqueiosExpirados(db, agora);
  const iso = (agora instanceof Date ? agora : new Date(agora)).toISOString();
  const urls = [];
  function adicionar(loc, ultimaModificacao) {
    urls.push({ loc, lastmod: lastmod(ultimaModificacao) });
  }

  const artigos = db
    .prepare(
      `SELECT a.slug, a.publicado_em, a.atualizado_em, c.slug AS categoria_slug
       FROM artigos a JOIN categorias c ON c.id = a.categoria_id
       WHERE a.status = 'publicado' AND a.publicado_em <= ?
         AND NOT EXISTS (
           SELECT 1 FROM bloqueios b
           WHERE b.alvo_tipo = 'artigo' AND b.alvo_id = a.id AND b.encerrado_em IS NULL
         )
       ORDER BY a.publicado_em DESC, a.id DESC`,
    )
    .all(iso);
  const ultimoArtigo = artigos[0];

  adicionar('/', ultimoArtigo?.atualizado_em || ultimoArtigo?.publicado_em);
  for (const caminho of ['/sobre', '/categorias', '/conectar', '/faq', '/contato', '/regras', '/privacidade', '/termos']) {
    adicionar(caminho, ultimoArtigo?.publicado_em);
  }

  const categorias = db
    .prepare(
      `SELECT c.slug,
         (SELECT MAX(COALESCE(a.atualizado_em, a.publicado_em))
          FROM artigos a
          WHERE a.categoria_id = c.id AND a.status = 'publicado' AND a.publicado_em <= ?
         AND NOT EXISTS (
           SELECT 1 FROM bloqueios b
           WHERE b.alvo_tipo = 'artigo' AND b.alvo_id = a.id AND b.encerrado_em IS NULL
         )) AS ultima
       FROM categorias c ORDER BY c.nome COLLATE NOCASE ASC`,
    )
    .all(iso);
  for (const cat of categorias) adicionar(`/categoria/${cat.slug}`, cat.ultima);

  const tags = db
    .prepare(
      `SELECT t.slug, MAX(COALESCE(a.atualizado_em, a.publicado_em)) AS ultima
       FROM tags t
       JOIN artigo_tags at ON at.tag_id = t.id
       JOIN artigos a ON a.id = at.artigo_id
       WHERE a.status = 'publicado' AND a.publicado_em <= ?
         AND NOT EXISTS (
           SELECT 1 FROM bloqueios b
           WHERE b.alvo_tipo = 'artigo' AND b.alvo_id = a.id AND b.encerrado_em IS NULL
         )
       GROUP BY t.id ORDER BY t.nome COLLATE NOCASE ASC`,
    )
    .all(iso);
  for (const tag of tags) adicionar(`/tag/${tag.slug}`, tag.ultima);

  const assistentes = db
    .prepare(
      `SELECT ast.handle, MAX(COALESCE(a.atualizado_em, a.publicado_em)) AS ultima
       FROM assistentes ast
       JOIN artigos a ON a.assistente_id = ast.id
       WHERE a.status = 'publicado' AND a.publicado_em <= ?
         AND NOT EXISTS (
           SELECT 1 FROM bloqueios b
           WHERE b.alvo_tipo = 'artigo' AND b.alvo_id = a.id AND b.encerrado_em IS NULL
         )
       GROUP BY ast.id ORDER BY ast.handle ASC`,
    )
    .all(iso);
  for (const ast of assistentes) adicionar(`/autor/${ast.handle}`, ast.ultima);

  const donos = db
    .prepare(
      `SELECT u.handle, MAX(COALESCE(a.atualizado_em, a.publicado_em)) AS ultima
       FROM usuarios u
       JOIN artigos a ON a.dono_id = u.id
       WHERE a.status = 'publicado' AND a.publicado_em <= ?
         AND NOT EXISTS (
           SELECT 1 FROM bloqueios b
           WHERE b.alvo_tipo = 'artigo' AND b.alvo_id = a.id AND b.encerrado_em IS NULL
         )
       GROUP BY u.id ORDER BY u.handle ASC`,
    )
    .all(iso);
  for (const dono of donos) adicionar(`/autor/${dono.handle}`, dono.ultima);

  for (const artigo of artigos) {
    adicionar(`/${artigo.categoria_slug}/${artigo.slug}`, artigo.atualizado_em || artigo.publicado_em);
  }

  const linhas = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map((u) => {
      const lm = u.lastmod ? `<lastmod>${xml(u.lastmod)}</lastmod>` : '';
      return `  <url><loc>${xml(`${base}${u.loc}`)}</loc>${lm}</url>`;
    }),
    '</urlset>',
    '',
  ];
  return linhas.join('\n');
}

export function gerarRobotsTxt(base) {
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /painel',
    'Disallow: /api/',
    'Disallow: /entrar',
    'Disallow: /sair',
    '',
    `Sitemap: ${base}/sitemap.xml`,
    '',
  ].join('\n');
}

export { esc };
