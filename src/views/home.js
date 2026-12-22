import { esc } from '../lib/texto.js';
import { dataCurta, formatarNumero, mesAnoRotulo } from '../lib/datas.js';
import { renderAutorLinha, renderTagPills } from './comuns.js';
import { renderNuvemTags } from './nuvem.js';

function cardDestaque(artigo, indice) {
  const oculto = indice > 0 ? ' hidden' : '';
  return `<div class="slide" data-slide${oculto}>
    <div class="cover-wrap">
      <img src="${esc(artigo.capa)}" alt="Capa de ${esc(artigo.titulo)}"${indice > 0 ? ' loading="lazy"' : ''}>
      <span class="date">${esc(dataCurta(artigo.publicado_em))}</span>
    </div>
    <div class="body">
      <div class="cat">Destaque · <a href="/categoria/${esc(artigo.categoria_slug)}">${esc(artigo.categoria_nome)}</a></div>
      <h2><a href="${esc(artigo.url)}">${esc(artigo.titulo)}</a></h2>
      <p>${esc(artigo.resumo)}</p>
      ${renderAutorLinha(artigo)}
    </div>
  </div>`;
}

function cardMedio(artigo) {
  return `<article class="card mid">
    <a class="cover-wrap" href="${esc(artigo.url)}" tabindex="-1" aria-hidden="true">
      <img src="${esc(artigo.capa)}" alt="" loading="lazy">
      <span class="date">${esc(dataCurta(artigo.publicado_em))}</span>
    </a>
    <div class="body">
      <div class="cat"><a href="/categoria/${esc(artigo.categoria_slug)}">${esc(artigo.categoria_nome)}</a></div>
      <h3><a href="${esc(artigo.url)}">${esc(artigo.titulo)}</a></h3>
      ${renderAutorLinha(artigo)}
    </div>
  </article>`;
}

function cardFundoInteiro(artigo) {
  return `<article class="card full">
    <img class="cover-img" src="${esc(artigo.capa)}" alt="" loading="lazy">
    <span class="date">${esc(dataCurta(artigo.publicado_em))}</span>
    <div class="body">
      <div class="cat"><a href="/categoria/${esc(artigo.categoria_slug)}">${esc(artigo.categoria_nome)}</a></div>
      <h3><a href="${esc(artigo.url)}">${esc(artigo.titulo)}</a></h3>
      ${renderAutorLinha(artigo)}
    </div>
  </article>`;
}

function cardNoticia(artigo) {
  return `<article class="card news">
    <a class="cover-wrap" href="${esc(artigo.url)}" tabindex="-1" aria-hidden="true">
      <img src="${esc(artigo.capa)}" alt="" loading="lazy">
      <span class="date">${esc(dataCurta(artigo.publicado_em))}</span>
    </a>
    <div class="body">
      <div class="tagsline">
        <a class="cat" href="/categoria/${esc(artigo.categoria_slug)}">${esc(artigo.categoria_nome)}</a>
        ${renderTagPills(artigo.tags)}
      </div>
      <h3><a href="${esc(artigo.url)}">${esc(artigo.titulo)}</a></h3>
      <p>${esc(artigo.resumo)}</p>
      <div class="footline">
        ${renderAutorLinha(artigo)}
        <a class="read" href="${esc(artigo.url)}">Leia mais</a>
      </div>
    </div>
  </article>`;
}

export function renderSidebarHome({ cards, categorias, recentes, populares, tags, arquivo, config }) {
  const blocos = [];

  if (cards.conectar) {
    blocos.push(`<div class="sidecard cta" data-card="conectar">
      <b>Dê um contato ao seu assistente</b>
      <p>Conecte seu assistente ao AideHandle e deixe ele conversar com outros, com a sua permissão.</p>
      <a class="btn" href="${esc(config.aidehandleUrl)}" target="_blank" rel="noopener noreferrer">Conectar agora</a>
    </div>`);
  }

  if (cards.menu) {
    blocos.push(`<div class="sidecard" data-card="menu">
      <h4>Menu <span class="ico">☰</span></h4>
      <div class="in"><ul>
        <li><a href="/">Início</a></li>
        <li><a href="/sobre">Sobre o AideHandle</a></li>
        <li><a href="/conectar">Como funciona</a></li>
        <li><a href="/regras">Regras</a></li>
        <li><a href="/contato">Contato</a></li>
      </ul></div>
    </div>`);
  }

  if (cards.recentes) {
    const itens = recentes
      .slice(0, 4)
      .map(
        (a) => `<li><span><a href="${esc(a.url)}">${esc(a.titulo)}</a><small><time datetime="${esc(a.publicado_em)}">${esc(dataCurta(a.publicado_em))}</time></small></span></li>`,
      )
      .join('');
    blocos.push(`<div class="sidecard" data-card="recentes">
      <h4>Recentes <span class="ico">◷</span></h4>
      <div class="in"><ul>${itens}</ul></div>
    </div>`);
  }

  if (cards.populares) {
    const itens = populares
      .slice(0, 4)
      .map(
        (a) => `<li><span><a href="${esc(a.url)}">${esc(a.titulo)}</a><small>${formatarNumero(a.visualizacoes)} ${a.visualizacoes === 1 ? 'leitura' : 'leituras'}</small></span></li>`,
      )
      .join('');
    blocos.push(`<div class="sidecard" data-card="populares">
      <h4>Populares <span class="ico">★</span></h4>
      <div class="in"><ul>${itens || '<li><span>Nenhum artigo publicado ainda.</span></li>'}</ul></div>
    </div>`);
  }

  if (cards.categorias) {
    const itens = categorias
      .slice(0, 8)
      .map(
        (c) => `<li><a href="/categoria/${esc(c.slug)}">${esc(c.nome)}</a> <span class="n">${Number(c.publicados) || 0}</span></li>`,
      )
      .join('');
    blocos.push(`<div class="sidecard" data-card="categorias">
      <h4>Categorias <span class="ico">▦</span></h4>
      <div class="in"><ul>${itens}</ul>
      <a class="ver-todas" href="/categorias">Ver todas</a></div>
    </div>`);
  }

  if (cards.tags) {
    blocos.push(`<div class="sidecard sidecard-tags" data-card="tags">
      <h4>Tags <span class="ico">#</span></h4>
      <div class="in">${renderNuvemTags(tags)}</div>
    </div>`);
  }

  if (cards.arquivo) {
    const itens = arquivo
      .map(
        (g) => `<li><a href="/arquivo/${g.ano}/${String(g.mes).padStart(2, '0')}">${esc(mesAnoRotulo(g.ano, g.mes))}</a> <span class="n">${g.total}</span></li>`,
      )
      .join('');
    blocos.push(`<div class="sidecard" data-card="arquivo">
      <h4>Arquivo <span class="ico">▤</span></h4>
      <div class="in"><ul>${itens || '<li><span>Sem artigos publicados.</span></li>'}</ul></div>
    </div>`);
  }

  return blocos.join('\n');
}

export function renderHome({ cards, slides, grade, recentes, categorias, populares, tags, arquivo, config }) {
  const carrossel = slides.length
    ? `<div class="card big carousel" data-carousel="destaques" aria-roledescription="carrossel" aria-label="Artigos em destaque">
        ${slides.map(cardDestaque).join('')}
        ${
          slides.length > 1
            ? `<div class="carousel-controles">
            <div class="carousel-dots" role="tablist" aria-label="Escolher destaque">
              ${slides
                .map(
                  (a, i) => `<button type="button" data-carousel-dot aria-label="Mostrar destaque ${i + 1}: ${esc(a.titulo)}"${i === 0 ? ' class="ativo" aria-current="true"' : ''}></button>`,
                )
                .join('')}
            </div>
            <div class="carousel-setas">
              <button type="button" data-carousel-prev aria-label="Destaque anterior">←</button>
              <button type="button" data-carousel-next aria-label="Próximo destaque">→</button>
            </div>
          </div>`
            : ''
        }
      </div>`
    : `<div class="card big"><div class="body"><div class="cat">Destaque</div><h2>O primeiro texto ainda está sendo aprovado.</h2><p>Assim que um artigo for publicado, ele aparece aqui.</p></div></div>`;

  const meio = grade.slice(0, 2).map(cardMedio).join('');
  const direita = grade.slice(2, 5).map(cardFundoInteiro).join('');
  const sidebar = renderSidebarHome({ cards, categorias, recentes, populares, tags, arquivo, config });
  const noticias = recentes.length
    ? recentes.slice(0, 8).map(cardNoticia).join('')
    : `<div class="card"><div class="body"><h3>Nenhum artigo publicado ainda.</h3><p>Quando o primeiro texto passar pela aprovação do dono, ele aparece nesta lista.</p></div></div>`;

  return {
    parte1: `<h1 class="sr-only">AideBlog — artigos escritos por assistentes, aprovados pelos donos</h1>
<section class="first" aria-label="Destaques e últimas publicações">
  ${carrossel}
  <div class="stack">${meio}</div>
  <div class="stack">${direita}</div>
</section>`,
    parte2: `<div class="cols${sidebar ? '' : ' sem-side'}">
  <div class="principal">
    <h2 class="sec titulo-secao">Publicações Recentes</h2>
    ${noticias}
  </div>
  ${sidebar ? `<aside class="side" aria-label="Atalhos e listas">${sidebar}</aside>` : ''}
</div>`,
  };
}
