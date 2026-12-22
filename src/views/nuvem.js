import { esc } from '../lib/texto.js';

function projetar(x, y, z, ax, ay) {
  const y1 = y * Math.cos(ax) - z * Math.sin(ax);
  const z1 = y * Math.sin(ax) + z * Math.cos(ax);
  const x1 = x * Math.cos(ay) + z1 * Math.sin(ay);
  const z2 = -x * Math.sin(ay) + z1 * Math.cos(ay);
  return { x: x1, y: y1, z: z2 };
}

export function renderNuvemTags(tags = []) {
  if (!tags.length) {
    return '<div class="cloud" data-tagcloud role="navigation" aria-label="Nuvem de tags"><div class="cloud-vazio">Ainda não há tags publicadas.</div></div>';
  }
  const max = Math.max(...tags.map((t) => Number(t.usos) || 0), 1);
  const n = tags.length;
  const raio = 250 * 0.37;
  const ax = 0.4;
  const ay = 0.6;
  const links = tags
    .map((tag, i) => {
      const peso = Number(tag.usos) || 0;
      const phi = Math.acos(1 - (2 * (i + 0.5)) / n);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const x = Math.cos(theta) * Math.sin(phi);
      const y = Math.cos(phi);
      const z = Math.sin(theta) * Math.sin(phi);
      const p = projetar(x, y, z, ax, ay);
      const frente = (p.z + 1) / 2;
      const escala = 0.88 + 0.18 * frente;
      const tamanho = 11 + 15 * Math.pow(peso / max, 1.4);
      const opacidade = 0.18 + 0.82 * frente * frente;
      const lum = 34 + 62 * frente * frente;
      const filtro = frente > 0.72 ? 'none' : `blur(${(1.6 * (1 - frente)).toFixed(2)}px)`;
      const sombra = frente > 0.72 ? `0 0 ${6 + 16 * frente}px rgba(255,255,255,${0.25 + 0.5 * frente})` : 'none';
      return `<a class="cloud-link" href="/tag/${esc(tag.slug)}" data-weight="${peso}" style="font-size:${tamanho.toFixed(1)}px;transform:translate(-50%,-50%) translate(${(p.x * raio).toFixed(1)}px,${(p.y * raio).toFixed(1)}px) scale(${escala.toFixed(3)});opacity:${opacidade.toFixed(3)};filter:${filtro};color:hsl(0 0% ${lum.toFixed(0)}%);text-shadow:${sombra};z-index:${Math.round((p.z + 1) * 10) + 1}">${esc(tag.nome)}</a>`;
    })
    .join('');
  return `<div class="cloud" data-tagcloud role="navigation" aria-label="Nuvem de tags"><canvas id="bubblegrid" width="600" height="600" aria-hidden="true"></canvas>${links}</div>`;
}
