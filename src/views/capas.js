import { esc } from '../lib/texto.js';

export function svgCapaCategoria(categoria) {
  const inicio = esc(categoria.cor_inicio || '#2e3a4d');
  const fim = esc(categoria.cor_fim || '#141a24');
  const icone = esc(categoria.icone || categoria.nome.slice(0, 2));
  const tamanhoIcone = icone.length > 2 ? 170 : 300;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" role="img" aria-label="Capa padrão da categoria ${esc(categoria.nome)}">
  <defs>
    <linearGradient id="fundo" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${inicio}"/>
      <stop offset="1" stop-color="${fim}"/>
    </linearGradient>
    <pattern id="grade" width="56" height="56" patternUnits="userSpaceOnUse">
      <path d="M56 0H0V56" fill="none" stroke="#ffffff" stroke-opacity="0.05" stroke-width="1"/>
    </pattern>
    <radialGradient id="brilho" cx="0.72" cy="0.24" r="0.72">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.15"/>
      <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#fundo)"/>
  <rect width="1200" height="630" fill="url(#grade)"/>
  <rect width="1200" height="630" fill="url(#brilho)"/>
  <circle cx="600" cy="315" r="200" fill="none" stroke="#ffffff" stroke-opacity="0.09" stroke-width="2"/>
  <circle cx="600" cy="315" r="275" fill="none" stroke="#ffffff" stroke-opacity="0.06" stroke-width="2"/>
  <circle cx="600" cy="315" r="350" fill="none" stroke="#ffffff" stroke-opacity="0.035" stroke-width="2"/>
  <circle cx="600" cy="315" r="350" fill="#ffffff" fill-opacity="0.02"/>
  <text x="600" y="330" text-anchor="middle" dominant-baseline="central" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="${tamanhoIcone}" font-weight="900" fill="#ffffff" fill-opacity="0.30">${icone}</text>
</svg>`;
}
