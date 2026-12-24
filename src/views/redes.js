import { esc } from '../lib/texto.js';

export const REDES_INFO = [
  { chave: 'instagram', nome: 'Instagram' },
  { chave: 'youtube', nome: 'YouTube' },
  { chave: 'x', nome: 'X' },
  { chave: 'discord', nome: 'Discord' },
  { chave: 'facebook', nome: 'Facebook' },
  { chave: 'linkedin', nome: 'LinkedIn' },
  { chave: 'tiktok', nome: 'TikTok' },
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
    case 'facebook':
      return `<svg class="rede-svg rede-facebook" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><rect x="2" y="2" width="20" height="20" rx="5" fill="#1877f2"/><path d="M13.6 21v-6.2h2.1l.3-2.4h-2.4V10.8c0-.7.2-1.2 1.2-1.2h1.3V7.4c-.2 0-1-.1-1.9-.1-1.9 0-3.2 1.2-3.2 3.3v2H8.8v2.4H11V21h2.6Z" fill="#ffffff"/></svg>`;
    case 'linkedin':
      return `<svg class="rede-svg rede-linkedin" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><rect x="2" y="2" width="20" height="20" rx="4" fill="#0a66c2"/><circle cx="8" cy="8.2" r="1.5" fill="#ffffff"/><rect x="6.8" y="10.4" width="2.4" height="6.4" fill="#ffffff"/><path d="M11.2 10.4h2.3v1c.5-.7 1.2-1.2 2.4-1.2 2 0 2.8 1.3 2.8 3.5v3.1h-2.5v-2.7c0-1-.3-1.7-1.2-1.7s-1.4.7-1.4 1.7v2.7h-2.4v-6.4Z" fill="#ffffff"/></svg>`;
    case 'tiktok':
      return `<svg class="rede-svg rede-tiktok" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><rect x="2" y="2" width="20" height="20" rx="5" fill="#111111"/><path d="M14.2 5.5c.4 1.4 1.4 2.4 2.8 2.6v2.1c-1.1 0-2.1-.3-2.8-.9v4.3c0 2.5-1.8 4.1-4 4.1-2.1 0-3.8-1.6-3.8-3.7 0-2.1 1.7-3.7 3.8-3.7.3 0 .7 0 1 .1v2.2c-.3-.1-.6-.2-1-.2-1 0-1.7.7-1.7 1.6s.7 1.6 1.7 1.6 1.7-.7 1.7-1.8V5.5h2.3Z" fill="#ffffff"/><path d="M15.2 5.5h1.8c.2 1.4 1.2 2.4 2.6 2.6" fill="none" stroke="#25f4ee" stroke-width="1.2"/></svg>`;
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
