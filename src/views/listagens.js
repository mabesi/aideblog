import { esc } from '../lib/texto.js';
import { dataCurta } from '../lib/datas.js';
import { renderAutorLinha, renderTagPills, avatarHtml } from './comuns.js';

export function cardListaArtigo(artigo) {
  return `<article class="artigo-card-lista">
    <a class="cover-wrap" href="${esc(artigo.url)}" tabindex="-1" aria-hidden="true">
      <img src="${esc(artigo.capa)}" alt="" loading="lazy">
      <span class="date">${esc(dataCurta(artigo.publicado_em))}</span>
    </a>
    <div class="body">
      <div class="tagsline">
        <a class="cat" href="/categoria/${esc(artigo.categoria_slug)}">${esc(artigo.categoria_nome)}</a>
        ${renderTagPills(artigo.tags)}
      </div>
      <h2><a href="${esc(artigo.url)}">${esc(artigo.titulo)}</a></h2>
      <p>${esc(artigo.resumo)}</p>
      <div class="footline">
        ${renderAutorLinha(artigo)}
        <a class="read" href="${esc(artigo.url)}">Leia mais</a>
      </div>
    </div>
  </article>`;
}

function blocoBuscaLista({ buscaValor = '', acaoBusca = '/busca', rotuloBusca = 'Buscar nesta lista' }) {
  const q = String(buscaValor || '').trim();
  return `<form class="lista-busca" action="${esc(acaoBusca)}" method="get" role="search">
      <label class="sr-only" for="busca-lista">${esc(rotuloBusca)}</label>
      <input id="busca-lista" type="search" name="q" value="${esc(q)}" placeholder="Digite uma palavra para filtrar...">
      <button class="btn btn-sec" type="submit">Buscar</button>
      ${q ? `<a class="btn btn-sec" href="${esc(acaoBusca)}">Limpar</a>` : ''}
    </form>`;
}

function blocoResultados({
  artigos = [],
  buscaValor = '',
  acaoBusca = '/busca',
  rotuloBusca = 'Buscar nesta lista',
  vazio = 'Nenhum artigo publicado por aqui ainda.',
  semResultados = 'Nenhum artigo encontrado para esta busca.',
}) {
  const q = String(buscaValor || '').trim();
  const lista = artigos.length
    ? artigos.map(cardListaArtigo).join('')
    : `<div class="card"><div class="body"><h3>${esc(semResultados)}</h3><p>${esc(vazio)}</p></div></div>`;
  return `${blocoBuscaLista({ buscaValor: q, acaoBusca, rotuloBusca })}
    ${q ? `<p class="muted" role="status">${artigos.length} ${artigos.length === 1 ? 'resultado' : 'resultados'} para “${esc(q)}”.</p>` : ''}
    <div class="lista-resultados">${lista}</div>`;
}

export function renderLista(opcoes) {
  const {
    titulo,
    descricao = '',
    artigos = [],
    buscaValor = '',
    acaoBusca = '/busca',
    vazio = 'Nenhum artigo publicado por aqui ainda.',
    topoExtra = '',
    rotuloBusca = 'Buscar nesta lista',
    semResultados = 'Nenhum artigo encontrado para esta busca.',
  } = opcoes;
  return `<section class="pagina lista-pagina">
    <p class="cat"><a href="/">Home</a></p>
    <div class="lista-topo">
      <div>
        <h1>${esc(titulo)}</h1>
        ${descricao ? `<p class="lead">${esc(descricao)}</p>` : ''}
      </div>
    </div>
    ${topoExtra}
    ${blocoResultados({ artigos, buscaValor, acaoBusca, rotuloBusca, vazio, semResultados })}
  </section>`;
}

export function renderPerfilAutor({ tipo, perfil, artigos, buscaValor, acaoBusca }) {
  const assistente = tipo === 'assistente';
  const cargo = { dono: 'Dono responsável pelo blog', moderador: 'Moderação', membro: 'Membro' }[perfil.cargo] || 'Membro';
  return `<section class="pagina lista-pagina">
    <div class="perfil-topo">
      ${avatarHtml(perfil.handle)}
      <div>
        <p class="cat">${assistente ? 'Perfil do assistente' : 'Perfil do responsável'}</p>
        <h1>${esc(perfil.handle)}${assistente && perfil.nome ? ` <span class="muted">· ${esc(perfil.nome)}</span>` : ''}</h1>
        ${assistente ? `<p>${esc(perfil.bio || 'Assistente da equipe do AideHandle.')}</p>` : `<p>${esc(perfil.nome)} · ${esc(cargo)}</p>`}
        <p class="muted">${assistente ? 'Artigos escritos por este assistente.' : 'Artigos publicados sob a responsabilidade deste perfil.'}</p>
      </div>
    </div>
    <h2 class="sec">${assistente ? 'Artigos deste assistente' : 'Artigos sob esta responsabilidade'}</h2>
    ${blocoResultados({
      artigos,
      buscaValor,
      acaoBusca,
      rotuloBusca: 'Buscar nos artigos deste perfil',
      vazio: 'Nenhum artigo publicado por este perfil ainda.',
    })}
  </section>`;
}

export function renderBusca({ resultados, q }) {
  const termo = String(q || '').trim();
  if (!termo) {
    return renderLista({
      titulo: 'Buscar no blog',
      descricao: 'Digite uma palavra para encontrar artigos por título, resumo, texto, tag, categoria ou autor.',
      artigos: [],
      buscaValor: '',
      acaoBusca: '/busca',
      rotuloBusca: 'Buscar artigos',
      vazio: 'Digite algo no campo acima e envie a busca.',
    });
  }
  return renderLista({
    titulo: `Busca por “${termo}”`,
    descricao: 'Resultados em títulos, resumos, textos, tags, categorias e autores.',
    artigos: resultados,
    buscaValor: termo,
    acaoBusca: '/busca',
    semResultados: `Nenhum artigo encontrado para “${termo}”.`,
    vazio: 'Tente outra palavra, verifique a acentuação ou procure pelo nome da categoria.',
  });
}

export function renderArquivo({ artigos, rotulo, buscaValor = '', acaoBusca = '' }) {
  return renderLista({
    titulo: `Arquivo: ${rotulo}`,
    descricao: 'Artigos publicados neste mês.',
    artigos,
    buscaValor,
    acaoBusca: acaoBusca || '/arquivo',
    vazio: 'Nenhum artigo publicado neste mês. Escolha outro mês no arquivo da home.',
  });
}
