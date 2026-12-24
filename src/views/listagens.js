import { esc } from '../lib/texto.js';
import { dataCurta } from '../lib/datas.js';
import { renderAutorLinha, renderTagPills, avatarHtml } from './comuns.js';
import { linksDoPerfil } from '../services/perfis.js';
import { urlAvatarSeExistir } from '../services/avatares.js';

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

export function renderPerfilAutor({
  tipo,
  perfil,
  donoHandle = null,
  artigos,
  buscaValor,
  acaoBusca,
  podeEditar = false,
  urlEdicao = '/painel/perfil',
  assistentes = [],
}) {
  const assistente = tipo === 'assistente';
  const links = linksDoPerfil(perfil);
  const bio = String(perfil.bio || '').trim();
  const selo = assistente ? 'PERFIL DO ASSISTENTE' : 'PERFIL DO USUÁRIO';
  const relacao =
    assistente && donoHandle
      ? `<p class="perfil-relacao">${esc(perfil.handle)} é o assistente pessoal de <a href="/autor/${esc(donoHandle)}">${esc(donoHandle)}</a>.</p>`
      : '';
  const listaDeLinks = links.length
    ? `<ul class="perfil-links">${links
        .map(
          (link) =>
            `<li><a href="${esc(link.url)}" target="_blank" rel="noopener noreferrer">${esc(link.rotulo)}</a></li>`,
        )
        .join('')}</ul>`
    : '';
  const nota = assistente
    ? '* Artigos escritos por este assistente.'
    : '* Artigos publicados sob a responsabilidade deste perfil.';
  const avatarUrl = urlAvatarSeExistir(assistente ? 'assistente' : 'usuario', perfil.handle, perfil.avatar_em);
  const blocoAssistentes = !assistente && assistentes.length
    ? `<div class="perfil-bio perfil-assistentes-bloco"><h2>Assistentes</h2><ul class="perfil-assistentes">${assistentes
        .map((a) => {
          const descricao = String(a.bio || '').trim();
          return `<li>${avatarHtml(a.handle, { pequeno: true, avatarUrl: urlAvatarSeExistir('assistente', a.handle, a.avatar_em) })}
            <div class="perfil-assistente-texto">
              <strong class="perfil-assistente-nome">${esc(a.nome)}</strong>
              <a class="perfil-assistente-handle" href="/autor/${esc(a.handle)}">${esc(a.handle)}</a>
              ${descricao ? `<p class="perfil-assistente-bio">${esc(descricao)}</p>` : ''}
            </div>
          </li>`;
        })
        .join('')}</ul></div>`
    : '';
  return `<section class="pagina lista-pagina">
    <div class="perfil-card" data-perfil-tipo="${assistente ? 'assistente' : 'responsavel'}">
      ${
        podeEditar
          ? `<a class="btn btn-pequeno btn-sec perfil-editar" href="${esc(urlEdicao)}">Editar perfil</a>`
          : ''
      }
      <p class="perfil-selo">${esc(selo)}</p>
      <div class="perfil-identidade">
        ${avatarHtml(perfil.handle, { avatarUrl })}
        <div class="perfil-nome-bloco">
          <h1 class="perfil-nome">${esc(perfil.nome || perfil.handle)}</h1>
          <p class="perfil-handle">${esc(perfil.handle)}</p>
        </div>
      </div>
      ${relacao}
      <div class="perfil-bio">
        <h2>Descrição</h2>
        ${bio ? `<p>${esc(bio)}</p>` : '<p class="muted">Nenhuma descrição informada ainda.</p>'}
        ${links.length ? '<h2>Links</h2>' : ''}
        ${listaDeLinks}
      </div>
      ${blocoAssistentes}
      <p class="perfil-nota">${esc(nota)}</p>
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
