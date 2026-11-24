// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Mitome's built-in covers: traditional Japanese patterns (wagara) drawn as
// SVG in the design system's colours (shu vermilion, kon navy, ink on washi).
// Run `node scripts/make-covers.mjs` to rebuild public/covers/*.svg.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'covers');
const W = 1200;
const H = 500;

const C = {
  washi: '#f7f3ec',
  chalk: '#f1eee9',
  ink: '#1b1a18',
  shu: '#d4382a',
  kon: '#23409a',
  night: '#141a2e',
  gold: '#d9b36c',
};

const svg = (bg, body, defs = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"><defs>${defs}</defs><rect width="${W}" height="${H}" fill="${bg}"/>${body}</svg>\n`;

const n = (x) => +x.toFixed(2);

/** 青海波 Seigaiha: overlapping fans of concentric arcs, painted row by row so lower rows cover upper ones. */
function seigaiha(bg, line, r = 56) {
  const rings = [1, 0.75, 0.5, 0.25].map((k) => `<circle r="${n(r * k)}"/>`).join('');
  const defs = `<g id="f" fill="${bg}" stroke="${line}" stroke-width="2.2">${rings}</g>`;
  let body = '';
  for (let row = -1, y = -r / 2; y < H + r; row++, y += r / 2) {
    const shift = row % 2 ? r : 0;
    for (let x = -2 * r + shift; x < W + 2 * r; x += 2 * r) body += `<use href="#f" x="${n(x)}" y="${n(y)}"/>`;
  }
  return svg(bg, body, defs);
}

/** 麻の葉 Asanoha: six-pointed hemp-leaf stars on a triangular grid. */
function asanoha(bg, line, s = 70) {
  const h = (s * Math.sqrt(3)) / 2;
  const seg = [];
  for (let j = -1; j * h < H + h; j++) {
    for (let i = -2; i * s < W + s; i++) {
      const ox = i * s + (j % 2 ? s / 2 : 0);
      const oy = j * h;
      // Two triangles per cell (up and down), each split to its centre.
      const tris = [
        [[ox, oy + h], [ox + s, oy + h], [ox + s / 2, oy]],
        [[ox + s / 2, oy], [ox + s * 1.5, oy], [ox + s, oy + h]],
      ];
      for (const t of tris) {
        const cx = (t[0][0] + t[1][0] + t[2][0]) / 3;
        const cy = (t[0][1] + t[1][1] + t[2][1]) / 3;
        seg.push(`M${n(t[0][0])} ${n(t[0][1])}L${n(t[1][0])} ${n(t[1][1])}L${n(t[2][0])} ${n(t[2][1])}Z`);
        for (const p of t) seg.push(`M${n(p[0])} ${n(p[1])}L${n(cx)} ${n(cy)}`);
      }
    }
  }
  return svg(bg, `<path d="${seg.join('')}" fill="none" stroke="${line}" stroke-width="1.6" stroke-linejoin="round"/>`);
}

/** 七宝 Shippō: overlapping circles, each touching four neighbours. */
function shippo(bg, line, r = 48) {
  let body = '';
  for (let y = 0; y < H + r * 2; y += r) for (let x = (y / r) % 2 ? r : 0; x < W + r * 2; x += r * 2) body += `<circle cx="${n(x)}" cy="${n(y)}" r="${r}"/>`;
  return svg(bg, `<g fill="none" stroke="${line}" stroke-width="2">${body}</g>`);
}

/** 市松 Ichimatsu: a checkerboard. */
function ichimatsu(bg, fill, s = 50) {
  let body = '';
  for (let y = 0, j = 0; y < H; y += s, j++) for (let x = (j % 2) * s; x < W; x += s * 2) body += `<rect x="${x}" y="${y}" width="${s}" height="${s}"/>`;
  return svg(bg, `<g fill="${fill}">${body}</g>`);
}

/** 亀甲 Kikkō: a honeycomb of hexagons with a smaller hexagon inside each. */
function kikko(bg, line, r = 46) {
  const hex = (k) => Array.from({ length: 6 }, (_, i) => `${n(r * k * Math.cos((Math.PI / 3) * i))},${n(r * k * Math.sin((Math.PI / 3) * i))}`).join(' ');
  const defs = `<g id="h" fill="none" stroke="${line}" stroke-width="2"><polygon points="${hex(1)}"/><polygon points="${hex(0.72)}" stroke-width="1.2"/></g>`;
  let body = '';
  const dx = r * 1.5;
  const dy = r * Math.sqrt(3);
  for (let i = -1; i * dx < W + r; i++) for (let y = i % 2 ? dy / 2 : 0; y < H + dy; y += dy) body += `<use href="#h" x="${n(i * dx)}" y="${n(y - dy / 2)}"/>`;
  return svg(bg, body, defs);
}

/** 鱗 Uroko: rows of triangles, like scales. */
function uroko(bg, fill, s = 60) {
  const h = (s * Math.sqrt(3)) / 2;
  let d = '';
  for (let j = 0; j * h < H + h; j++)
    for (let i = -1; i * s < W + s; i++) {
      const x = i * s + (j % 2 ? s / 2 : 0);
      const y = j * h;
      d += `M${n(x)} ${n(y + h)}L${n(x + s / 2)} ${n(y)}L${n(x + s)} ${n(y + h)}Z`;
    }
  return svg(bg, `<path d="${d}" fill="${fill}"/>`);
}

export const COVERS = {
  'seigaiha-kon': () => seigaiha(C.washi, C.kon),
  'seigaiha-night': () => seigaiha(C.night, C.gold),
  'asanoha-shu': () => asanoha(C.washi, C.shu),
  'asanoha-night': () => asanoha(C.night, C.gold),
  'shippo-ink': () => shippo(C.chalk, C.ink),
  'ichimatsu-night': () => ichimatsu(C.night, '#1f2b52'),
  'kikko-ink': () => kikko(C.washi, C.ink),
  'uroko-shu': () => uroko(C.washi, C.shu),
};

mkdirSync(OUT, { recursive: true });
for (const [name, make] of Object.entries(COVERS)) {
  const text = make();
  writeFileSync(join(OUT, `${name}.svg`), text);
  console.log(`${name}.svg ${(text.length / 1024).toFixed(1)} KB`);
}
