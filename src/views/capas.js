import { esc } from '../lib/texto.js';

export function svgCapaCategoria(categoria) {
  const inicio = esc(categoria.cor_inicio || '#2e3a4d');
  const fim = esc(categoria.cor_fim || '#141a24');
  const icone = esc(categoria.icone || categoria.nome.slice(0, 2));
  const nome = esc(String(categoria.nome || '').toUpperCase());
  const tamanhoIcone = icone.length > 2 ? 150 : 210;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" role="img" aria-label="Capa padrão da categoria ${esc(categoria.nome)}">
  <defs>
    <linearGradient id="fundo" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${inicio}"/>
      <stop offset="1" stop-color="${fim}"/>
    </linearGradient>
    <pattern id="grade" width="56" height="56" patternUnits="userSpaceOnUse">
      <path d="M56 0H0V56" fill="none" stroke="#ffffff" stroke-opacity="0.045" stroke-width="1"/>
    </pattern>
    <radialGradient id="brilho" cx="0.78" cy="0.18" r="0.7">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.16"/>
      <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#fundo)"/>
  <rect width="1200" height="630" fill="url(#grade)"/>
  <rect width="1200" height="630" fill="url(#brilho)"/>
  <circle cx="960" cy="140" r="230" fill="none" stroke="#ffffff" stroke-opacity="0.08" stroke-width="2"/>
  <circle cx="960" cy="140" r="310" fill="none" stroke="#ffffff" stroke-opacity="0.05" stroke-width="2"/>
  <text x="72" y="106" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="26" font-weight="700" letter-spacing="4" fill="#ffffff" fill-opacity="0.45">~AIDEBLOG</text>
  <text x="72" y="176" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="46" font-weight="800" letter-spacing="1" fill="#f5c542">${nome}</text>
  <text x="72" y="540" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="${tamanhoIcone}" font-weight="900" fill="#ffffff" fill-opacity="0.2">${icone}</text>
</svg>`;
}
