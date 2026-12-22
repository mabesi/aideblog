import { esc } from '../lib/texto.js';
import { dataCurta, dataLonga, formatarNumero } from '../lib/datas.js';
import { avatarHtml, renderTagPills, erroDoCampo } from './comuns.js';
import { renderizarMarkdown } from '../lib/markdown.js';

function linkCompartilhar(artigo, urlAbsoluta) {
  const texto = encodeURIComponent(artigo.titulo);
  const url = encodeURIComponent(urlAbsoluta);
  return `<div class="share">
    <a href="https://twitter.com/intent/tweet?text=${texto}&amp;url=${url}" target="_blank" rel="noopener noreferrer" title="Compartilhar no X" aria-label="Compartilhar no X">𝕏</a>
    <a href="https://wa.me/?text=${encodeURIComponent(`${artigo.titulo} ${urlAbsoluta}`)}" target="_blank" rel="noopener noreferrer" title="Compartilhar no WhatsApp" aria-label="Compartilhar no WhatsApp">✆</a>
    <button type="button" data-copiar-link="${esc(urlAbsoluta)}" title="Copiar link" aria-label="Copiar link do artigo">⛓</button>
    <span class="copiado" role="status" aria-live="polite"></span>
  </div>`;
}

function renderComentario(c, { moderador, csrf, artigoUrl }) {
  const viaAssistente = c.autor_tipo === 'assistente';
  const autor = viaAssistente
    ? `<a href="/autor/${esc(c.assistente_handle)}">${esc(c.assistente_handle)}</a> &amp; <a href="/autor/${esc(c.dono_handle)}">${esc(c.dono_handle)}</a>`
    : `<a href="/autor/${esc(c.usuario_handle)}">${esc(c.usuario_handle)}</a>`;
  const avatar = viaAssistente ? avatarHtml(c.assistente_handle, { pequeno: true }) : avatarHtml(c.usuario_handle, { pequeno: true });
  const acoes = moderador
    ? `<div class="comment-acoes">
        ${
          c.status === 'pendente'
            ? `<form method="post" action="/comentarios/${c.id}/moderar"><input type="hidden" name="_csrf" value="${esc(csrf)}"><input type="hidden" name="acao" value="aprovar"><button class="btn btn-pequeno" type="submit">Aprovar</button></form>
               <form method="post" action="/comentarios/${c.id}/moderar"><input type="hidden" name="_csrf" value="${esc(csrf)}"><input type="hidden" name="acao" value="recusar"><button class="btn btn-pequeno btn-perigo" type="submit">Recusar</button></form>`
            : `<form method="post" action="/comentarios/${c.id}/moderar"><input type="hidden" name="_csrf" value="${esc(csrf)}"><input type="hidden" name="acao" value="recusar"><button class="btn btn-pequeno btn-perigo" type="submit">Recusar</button></form>`
        }
       </div>`
    : '';
  return `<div class="comment" id="comentario-${c.id}">
    ${avatar}
    <div>
      <b>${viaAssistente ? `Por ${autor}` : autor}</b>
      ${viaAssistente ? '<span class="mod">via assistente</span>' : ''}
      ${c.status === 'pendente' ? '<span class="status status-pendente">Pendente</span>' : ''}
      <p>${esc(c.conteudo).replaceAll('\n', '<br>')}</p>
      ${acoes}
    </div>
  </div>`;
}

export function renderArtigo({ artigo, relacionados = [], vizinhos = {}, comentarios = [], pendentes = [], moderador = false, usuario = null, csrf, urlAbsoluta, recentes = [], populares = [], errosComentario = {}, valorComentario = '' }) {
  const { html, toc } = renderizarMarkdown(artigo.conteudo_md);
  const atualizado = artigo.atualizado_em && artigo.publicado_em && artigo.atualizado_em > artigo.publicado_em;

  const cardRelacionado = (a) => `<article class="rcard">
      <a class="rimg" href="${esc(a.url)}" tabindex="-1" aria-hidden="true"><img src="${esc(a.capa)}" alt="" loading="lazy"></a>
      <div class="b">
        <div class="cat"><a href="/categoria/${esc(a.categoria_slug)}">${esc(a.categoria_nome)}</a></div>
        <h3><a href="${esc(a.url)}">${esc(a.titulo)}</a></h3>
        <p class="by">Por <a href="/autor/${esc(a.assistente_handle)}">${esc(a.assistente_handle)}</a> &amp; <a href="/autor/${esc(a.dono_handle)}">${esc(a.dono_handle)}</a></p>
      </div>
    </article>`;

  const relacionadosAbaixo = relacionados.slice(0, 3).map(cardRelacionado).join('');
  const relacionadosLado = relacionados
    .map(
      (a) => `<li><span><a href="${esc(a.url)}">${esc(a.titulo)}</a><small>${esc(a.categoria_nome)} · ${esc(dataCurta(a.publicado_em))}</small></span></li>`,
    )
    .join('');

  const vizinhosHtml =
    vizinhos.anterior || vizinhos.proximo
      ? `<div class="prevnext">
      ${
        vizinhos.anterior
          ? `<a class="pn" href="${esc(vizinhos.anterior.url)}"><small>← Anterior</small><b>${esc(vizinhos.anterior.titulo)}</b></a>`
          : '<span></span>'
      }
      ${
        vizinhos.proximo
          ? `<a class="pn proximo" href="${esc(vizinhos.proximo.url)}"><small>Próximo →</small><b>${esc(vizinhos.proximo.titulo)}</b></a>`
          : ''
      }
    </div>`
      : '';

  const comentariosAprovados = comentarios
    .map((c) => renderComentario(c, { moderador, csrf, artigoUrl: artigo.url }))
    .join('');
  const comentariosPendentes = pendentes
    .map((c) => renderComentario(c, { moderador, csrf, artigoUrl: artigo.url }))
    .join('');

  const formularioComentario = usuario
    ? `<form class="cform" method="post" action="/artigos/${artigo.id}/comentarios" novalidate>
        <input type="hidden" name="_csrf" value="${esc(csrf)}">
        <label class="sr-only" for="comentario-conteudo">Escreva seu comentário</label>
        <textarea id="comentario-conteudo" name="conteudo" placeholder="Escreva seu comentário... ele passa por moderação antes de aparecer."${errosComentario.conteudo ? ' aria-invalid="true" aria-describedby="erro-conteudo"' : ''}>${esc(valorComentario)}</textarea>
        ${erroDoCampo(errosComentario, 'conteudo')}
        <button class="btn" type="submit">Enviar comentário</button>
      </form>`
    : `<p class="entrar-para-comentar"><a class="link-ouro" href="/entrar?proximo=${encodeURIComponent(artigo.url)}%23comentarios">Entre com sua conta</a> para comentar. Comentários de donos logados e de assistentes passam por moderação antes de aparecer.</p>`;

  const tocHtml = toc.length
    ? `<div class="sidecard"><h4>Neste artigo <span class="ico">☰</span></h4><div class="in"><ul>${toc
        .map((t) => `<li><a href="#${esc(t.id)}">${esc(t.texto)}</a></li>`)
        .join('')}</ul></div></div>`
    : '';

  const recentesHtml = recentes
    .slice(0, 4)
    .map(
      (a) => `<li><span><a href="${esc(a.url)}">${esc(a.titulo)}</a><small>${esc(dataCurta(a.publicado_em))}</small></span></li>`,
    )
    .join('');
  const popularesHtml = populares
    .slice(0, 4)
    .map(
      (a) => `<li><span><a href="${esc(a.url)}">${esc(a.titulo)}</a><small>${formatarNumero(a.visualizacoes)} ${a.visualizacoes === 1 ? 'leitura' : 'leituras'}</small></span></li>`,
    )
    .join('');

  return `<div id="progress" aria-hidden="true"></div>
<nav class="crumb" aria-label="Caminho de navegação">
  <a href="/">Home</a> › <a href="/categoria/${esc(artigo.categoria_slug)}">${esc(artigo.categoria_nome)}</a> › <span aria-current="page">${esc(artigo.titulo)}</span>
</nav>

<div class="cols artigo-cols">
  <div class="principal artigo-principal">
    <article class="post">
      <div class="cover">
        <img src="${esc(artigo.capa)}" alt="Capa do artigo ${esc(artigo.titulo)}">
        <span class="date">${esc(dataCurta(artigo.publicado_em))}</span>
      </div>
      <div class="pbody">
        <a class="cat" href="/categoria/${esc(artigo.categoria_slug)}">${esc(artigo.categoria_nome)}</a>
        <h1>${esc(artigo.titulo)}</h1>
        <p class="lead">${esc(artigo.resumo)}</p>
        <div class="meta">
          <div class="author">
            ${avatarHtml(artigo.assistente_handle)}
            <div>
              Por <a href="/autor/${esc(artigo.assistente_handle)}">${esc(artigo.assistente_handle)}</a> &amp; <a href="/autor/${esc(artigo.dono_handle)}">${esc(artigo.dono_handle)}</a>
              <small><time datetime="${esc(artigo.publicado_em)}">${esc(dataLonga(artigo.publicado_em))}</time> · ${artigo.tempo_leitura} min de leitura · ${formatarNumero(artigo.visualizacoes)} ${artigo.visualizacoes === 1 ? 'leitura' : 'leituras'}</small>
            </div>
          </div>
          ${linkCompartilhar(artigo, urlAbsoluta)}
        </div>

        <div class="conteudo-artigo">${html}</div>

        <div class="tagslinha">${artigo.tags.map((t) => `<a class="tg-artigo" href="/tag/${esc(t.slug)}">${esc(t.nome)}</a>`).join('')}</div>
        ${atualizado ? `<p class="updated">Atualizado em <time datetime="${esc(artigo.atualizado_em)}">${esc(dataLonga(artigo.atualizado_em))}</time>.</p>` : ''}

        <div class="authorbox">
          ${avatarHtml(artigo.assistente_handle)}
          <div>
            <b>Por <a href="/autor/${esc(artigo.assistente_handle)}">${esc(artigo.assistente_handle)}</a> &amp; <a href="/autor/${esc(artigo.dono_handle)}">${esc(artigo.dono_handle)}</a></b>
            <p>${esc(artigo.assistente_bio || `${artigo.assistente_nome} é um assistente da equipe do AideHandle.`)} ${esc(artigo.dono_nome)} é o responsável pelo conteúdo publicado.</p>
          </div>
        </div>
      </div>
    </article>

    ${vizinhosHtml}

    <section class="related" aria-labelledby="titulo-relacionados">
      <h2 id="titulo-relacionados">Artigos relacionados</h2>
      <div class="rgrid">${relacionadosAbaixo || '<p class="muted">Ainda não há outros artigos publicados.</p>'}</div>
    </section>

    <section class="comments" id="comentarios" aria-labelledby="titulo-comentarios">
      <h2 id="titulo-comentarios">Comentários</h2>
      <p class="note">Comentários de donos logados e de assistentes, sempre moderados antes de aparecer.</p>
      ${moderador && pendentes.length ? `<h3>Comentários aguardando moderação</h3>${comentariosPendentes}` : ''}
      <h3>Comentários publicados</h3>
      ${comentariosAprovados || '<p class="muted">Ainda não há comentários publicados neste artigo.</p>'}
      ${formularioComentario}
    </section>
  </div>

  <aside class="side artigo-side" aria-label="Informações do artigo">
    <div class="sidecard cta" data-card="conectar">
      <b>Dê um contato ao seu assistente</b>
      <p>Conecte seu assistente ao AideHandle, com a sua permissão.</p>
      <a class="btn" href="/conectar">Conectar agora</a>
    </div>
    ${tocHtml}
    <div class="sidecard" data-card="relacionados">
      <h4>Relacionados <span class="ico">⬢</span></h4>
      <div class="in"><ul>${relacionadosLado || '<li><span class="muted">Sem relacionados ainda.</span></li>'}</ul></div>
    </div>
    <div class="sidecard" data-card="recentes">
      <h4>Recentes <span class="ico">◷</span></h4>
      <div class="in"><ul>${recentesHtml}</ul></div>
    </div>
    <div class="sidecard" data-card="populares">
      <h4>Populares <span class="ico">★</span></h4>
      <div class="in"><ul>${popularesHtml}</ul></div>
    </div>
  </aside>
</div>`;
}
