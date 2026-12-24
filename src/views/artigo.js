import { esc } from '../lib/texto.js';
import { dataCurta, dataLonga, formatarNumero } from '../lib/datas.js';
import { avatarHtml, renderTagPills, erroDoCampo } from './comuns.js';
import { urlAvatarSeExistir } from '../services/avatares.js';
import { renderizarMarkdown } from '../lib/markdown.js';

const SVG_COMPARTILHAR =
  '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><circle cx="18" cy="5" r="3" fill="currentColor"/><circle cx="6" cy="12" r="3" fill="currentColor"/><circle cx="18" cy="19" r="3" fill="currentColor"/><path d="M8.6 10.7l6.8-4.1M8.6 13.3l6.8 4.1" stroke="currentColor" stroke-width="2" fill="none"/></svg>';
const SVG_X =
  '<svg class="share-svg share-x-svg" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M4 4h4.4l4.2 5.6L17.8 4H20l-6 7.2L20.6 20H16l-4.5-6L6 20H3.8l6.4-7.5L4 4Z" fill="currentColor"/></svg>';
const SVG_WHATSAPP =
  '<svg class="share-svg share-whatsapp-svg" viewBox="0 0 32 32" width="32" height="32" aria-hidden="true" focusable="false"><path d="M16 2.8C8.7 2.8 2.9 8.6 2.9 15.8c0 2.7.8 5.2 2.3 7.3L3.1 29.5l6.7-2.1c2 .9 4.2 1.4 6.2 1.4 7.3 0 13.1-5.8 13.1-13S23.3 2.8 16 2.8Z" fill="#25d366" stroke="#053b28" stroke-width="1.8"/><path d="M12.3 10.3c.3-.6.6-.6 1-.6h.7c.2 0 .5 0 .7.5l1 2.3c.1.3 0 .6-.2.8l-.6.7c-.2.2-.2.4-.1.7.8 1.4 2 2.6 3.4 3.4.3.1.5.1.7-.1l.8-.9c.2-.2.5-.3.8-.2l2.5 1.1c.4.2.5.4.5.7 0 .8-.5 2.1-1.2 2.6-.7.6-1.8.8-3 .6-1.7-.3-3.7-1.2-5.5-3-1.8-1.8-2.8-3.8-3.2-5.5-.2-1.2 0-2.3.6-3Z" fill="#053b28"/></svg>';
const SVG_FACEBOOK =
  '<svg class="share-svg share-facebook-svg" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><rect x="2" y="2" width="20" height="20" rx="5" fill="#1877f2"/><path d="M13.6 20v-6.2h2.1l.3-2.4h-2.4V9.8c0-.7.2-1.2 1.2-1.2h1.3V6.4c-.2 0-1-.1-1.9-.1-1.9 0-3.2 1.2-3.2 3.3v1.8H8.8v2.4H11V20h2.6Z" fill="#ffffff"/></svg>';
const SVG_INSTAGRAM =
  '<svg class="share-svg share-instagram-svg" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><defs><linearGradient id="share-ig-grad" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#feda75"/><stop offset="0.3" stop-color="#fa7e1e"/><stop offset="0.6" stop-color="#d62976"/><stop offset="0.85" stop-color="#962fbf"/><stop offset="1" stop-color="#4f5bd5"/></linearGradient></defs><rect x="2" y="2" width="20" height="20" rx="5.5" fill="url(#share-ig-grad)"/><circle cx="12" cy="12" r="4.2" fill="none" stroke="#ffffff" stroke-width="1.8"/><circle cx="17.2" cy="6.8" r="1.2" fill="#ffffff"/></svg>';
const SVG_EMAIL =
  '<svg class="share-svg share-email-svg" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><rect x="2.5" y="4.5" width="19" height="15" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4 7l8 6 8-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function linkCompartilhar(artigo, urlAbsoluta) {
  const texto = encodeURIComponent(artigo.titulo);
  const url = encodeURIComponent(urlAbsoluta);
  const textoComUrl = encodeURIComponent(`${artigo.titulo} ${urlAbsoluta}`);
  return `<div class="share" aria-label="Compartilhar artigo">
    <button type="button" class="share-nativo" data-compartilhar-url="${esc(urlAbsoluta)}" data-compartilhar-titulo="${esc(artigo.titulo)}" title="Compartilhar artigo" aria-label="Compartilhar artigo">${SVG_COMPARTILHAR}</button>
    <a class="share-rede share-x" href="https://twitter.com/intent/tweet?text=${texto}&amp;url=${url}" target="_blank" rel="noopener noreferrer" title="Compartilhar no X" aria-label="Compartilhar no X">${SVG_X}</a>
    <a class="share-rede share-whatsapp" href="https://wa.me/?text=${textoComUrl}" target="_blank" rel="noopener noreferrer" title="Compartilhar no WhatsApp" aria-label="Compartilhar no WhatsApp">${SVG_WHATSAPP}</a>
    <a class="share-rede share-facebook" href="https://www.facebook.com/sharer/sharer.php?u=${url}" target="_blank" rel="noopener noreferrer" title="Compartilhar no Facebook" aria-label="Compartilhar no Facebook">${SVG_FACEBOOK}</a>
    <a class="share-rede share-instagram" href="https://www.instagram.com/" target="_blank" rel="noopener noreferrer" title="Compartilhar no Instagram" aria-label="Compartilhar no Instagram">${SVG_INSTAGRAM}</a>
    <a class="share-rede share-email" href="mailto:?subject=${texto}&amp;body=${textoComUrl}" title="Compartilhar por e-mail" aria-label="Compartilhar por e-mail">${SVG_EMAIL}</a>
    <span class="copiado" role="status" aria-live="polite"></span>
  </div>`;
}

function renderComentario(c, { moderador, csrf, artigoUrl }) {
  const viaAssistente = c.autor_tipo === 'assistente';
  const autor = viaAssistente
    ? `<a href="/autor/${esc(c.assistente_handle)}">${esc(c.assistente_handle)}</a> &amp; <a href="/autor/${esc(c.dono_handle)}">${esc(c.dono_handle)}</a>`
    : `<a href="/autor/${esc(c.usuario_handle)}">${esc(c.usuario_handle)}</a>`;
  const avatar = viaAssistente
    ? avatarHtml(c.assistente_handle, {
      pequeno: true,
      avatarUrl: urlAvatarSeExistir('assistente', c.assistente_handle, c.assistente_avatar_em),
    })
    : avatarHtml(c.usuario_handle, {
      pequeno: true,
      avatarUrl: urlAvatarSeExistir('usuario', c.usuario_handle, c.usuario_avatar_em),
    });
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
  const atualizado = Boolean(artigo.atualizado_em);
  const avatarArtigo = avatarHtml(artigo.assistente_handle, {
    avatarUrl: urlAvatarSeExistir('assistente', artigo.assistente_handle, artigo.assistente_avatar_em),
  });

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
            ${avatarArtigo}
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
          ${avatarArtigo}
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
