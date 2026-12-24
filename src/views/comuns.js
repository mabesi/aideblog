import { esc } from '../lib/texto.js';
import { urlAssistente, urlDono, urlCategoria, urlTag } from '../services/artigos.js';
import { urlAvatarSeExistir } from '../services/avatares.js';

export const ROTULOS_STATUS = {
  rascunho: 'Rascunho',
  agendado: 'Agendado',
  publicado: 'Publicado',
  recusado: 'Recusado',
  pendente: 'Pendente',
  aprovado: 'Aprovado',
};

export function renderAutorLinha(artigo, { prefixo = 'Por' } = {}) {
  const avatarAssistente = avatarHtml(artigo.assistente_handle, {
    pequeno: true,
    avatarUrl: urlAvatarSeExistir('assistente', artigo.assistente_handle, artigo.assistente_avatar_em),
  });
  const avatarDono = avatarHtml(artigo.dono_handle, {
    pequeno: true,
    avatarUrl: urlAvatarSeExistir('usuario', artigo.dono_handle, artigo.dono_avatar_em),
  });
  return `<span class="by"><span class="by-avatares">${avatarAssistente}${avatarDono}</span>${prefixo} <a href="${urlAssistente(artigo.assistente_handle)}">${esc(artigo.assistente_handle)}</a> &amp; <a href="${urlDono(artigo.dono_handle)}">${esc(artigo.dono_handle)}</a></span>`;
}

export function renderTagPills(tags = [], { comLinks = true } = {}) {
  return tags
    .map((tag) => {
      const conteudo = esc(tag.nome ?? tag);
      if (!comLinks) return `<span class="tg">${conteudo}</span>`;
      const slug = tag.slug || tag;
      return `<a class="tg" href="${urlTag(slug)}">${conteudo}</a>`;
    })
    .join('');
}

export function avatarHtml(handle, { pequeno = false, avatarUrl = null } = {}) {
  const classe = `avatar${pequeno ? ' avatar-pequeno' : ''}`;
  if (avatarUrl) {
    return `<img class="${classe} avatar-foto" src="${esc(avatarUrl)}" alt="" loading="lazy">`;
  }
  const texto = String(handle || '?');
  let inicial = '?';
  if (texto.startsWith('~')) inicial = '~';
  else if (texto.startsWith('@')) inicial = texto.slice(1, 2).toUpperCase() || '@';
  else inicial = texto.slice(0, 1).toUpperCase();
  return `<div class="${classe}" aria-hidden="true">${esc(inicial)}</div>`;
}

export function renderPaginacao(paginacao) {
  if (!paginacao) return '';
  const totalPaginas = Number(paginacao.totalPaginas || 1);
  const total = Number(paginacao.total || 0);
  if (total === 0) return '';
  const links = [];
  if (paginacao.anterior) links.push(`<a class="btn btn-pequeno btn-sec" href="${esc(paginacao.anterior)}" rel="prev">Anterior</a>`);
  if (totalPaginas > 1) {
    for (const item of paginacao.paginas || []) {
      if (item.atual) links.push(`<span class="pagina-atual" aria-current="page">${item.numero}</span>`);
      else links.push(`<a class="btn btn-pequeno btn-sec" href="${esc(item.href)}">${item.numero}</a>`);
    }
  }
  if (paginacao.proxima) links.push(`<a class="btn btn-pequeno btn-sec" href="${esc(paginacao.proxima)}" rel="next">Próxima</a>`);
  return `<div class="paginacao" role="navigation" aria-label="Paginação">
    <p class="muted">Mostrando ${paginacao.inicio}–${paginacao.fim} de ${total} ${total === 1 ? 'item' : 'itens'}.</p>
    <div class="paginacao-links">${links.join(' ')}</div>
  </div>`;
}

export function erroDoCampo(erros, campo) {
  const msg = erros?.[campo];
  if (!msg) return '';
  return `<p class="erro-campo" id="erro-${esc(campo)}">${esc(msg)}</p>`;
}

export function attrsCampo(erros, campo, extras = '') {
  const temErro = Boolean(erros?.[campo]);
  const base = temErro ? ` aria-invalid="true" aria-describedby="erro-${esc(campo)}"` : '';
  return extras ? `${extras}${base}` : base;
}

export function resumoErros(erros) {
  const mensagens = Object.entries(erros || {}).filter(([, valor]) => Boolean(valor));
  if (mensagens.length === 0) return '';
  const itens = mensagens
    .map(([campo, msg]) => `<li>${campo === '_geral' ? '' : `<strong>${esc(campo)}:</strong> `}${esc(msg)}</li>`)
    .join('');
  return `<div class="aviso aviso-erro" role="alert"><strong>Não foi possível salvar. Confira os campos:</strong><ul>${itens}</ul></div>`;
}

export function badgeStatus(status) {
  return `<span class="status status-${esc(status)}">${esc(ROTULOS_STATUS[status] || status)}</span>`;
}

export function linksCategoria(categoria) {
  return urlCategoria(categoria.slug);
}

export function dataTag(tempo) {
  return tempo ? `<time datetime="${esc(tempo)}">` : '<span>';
}

export function tagDataFechada(tempo) {
  return tempo ? '</time>' : '</span>';
}
