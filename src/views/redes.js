import { esc } from '../lib/texto.js';

export const REDES_INFO = [
  { chave: 'instagram', nome: 'Instagram' },
  { chave: 'youtube', nome: 'YouTube' },
  { chave: 'x', nome: 'X' },
  { chave: 'discord', nome: 'Discord' },
];

let sequenciaIcone = 0;

export function iconeRede(chave, prefixo = 'rede') {
  sequenciaIcone += 1;
  const id = `${prefixo}-${chave}-${sequenciaIcone}`.replace(/[^a-zA-Z0-9_-]/g, '');
  switch (chave) {
    case 'instagram':
      return `<svg class="rede-svg rede-instagram" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><defs><linearGradient id="${id}-ig" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#feda75"/><stop offset="0.3" stop-color="#fa7e1e"/><stop offset="0.6" stop-color="#d62976"/><stop offset="0.85" stop-color="#962fbf"/><stop offset="1" stop-color="#4f5bd5"/></linearGradient></defs><rect x="2" y="2" width="20" height="20" rx="5.5" fill="url(#${id}-ig)"/><circle cx="12" cy="12" r="4.2" fill="none" stroke="#ffffff" stroke-width="1.8"/><circle cx="17.2" cy="6.8" r="1.2" fill="#ffffff"/></svg>`;
    case 'youtube':
      return `<svg class="rede-svg rede-youtube" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><rect x="1.5" y="4.5" width="21" height="15" rx="4.2" fill="#ff0000"/><path d="M9.8 8.4v7.2l6.2-3.6z" fill="#ffffff"/></svg>`;
    case 'x':
      return `<svg class="rede-svg rede-x" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><rect x="2" y="2" width="20" height="20" rx="5" fill="#0f1419" stroke="#ffffff4d"/><path d="M7.2 7.2l9.6 9.6M16.8 7.2l-9.6 9.6" stroke="#ffffff" stroke-width="2.1" stroke-linecap="round"/></svg>`;
    case 'discord':
      return `<svg class="rede-svg rede-discord" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><rect x="2" y="2" width="20" height="20" rx="6" fill="#5865f2"/><path d="M8.1 8.1c2.5-.8 5.3-.8 7.8 0 .8 1.1 1.3 2.5 1.5 3.9-1.1 1.2-2.4 2-3.8 2.4l-.5-1.1c-.7.2-1.5.2-2.2 0l-.5 1.1c-1.4-.4-2.7-1.2-3.8-2.4.2-1.4.7-2.8 1.5-3.9Z" fill="#ffffff"/><circle cx="9.4" cy="12" r="1.1" fill="#5865f2"/><circle cx="14.6" cy="12" r="1.1" fill="#5865f2"/></svg>`;
    default:
      return '';
  }
}

export function redesComEndereco(redes = {}) {
  return REDES_INFO.map(({ chave, nome }) => {
    const href = String(redes?.[chave] ?? '').trim();
    if (!href || href === '#' || !/^https?:\/\//i.test(href)) return null;
    return { chave, nome, href };
  }).filter(Boolean);
}

export function linksRedesSociais(redes = {}, prefixo = 'rede') {
  return redesComEndereco(redes)
    .map(
      ({ chave, nome, href }) =>
        `<a href="${esc(href)}" title="${esc(nome)}" aria-label="${esc(nome)}" target="_blank" rel="noopener noreferrer">${iconeRede(chave, prefixo)}</a>`,
    )
    .join('');
}
