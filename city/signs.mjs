// Freeway signs as SVG. Every letter is an outline, so they look the same on every machine.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import opentype from 'three/addons/libs/opentype.module.js';

const root = new URL('../', import.meta.url);
const city = JSON.parse(await readFile(process.env.CITY_DATA || new URL('data/city.json', root)));
const open = async (f) => { const b = await readFile(new URL(`fonts/${f}`, import.meta.url)); return opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const [black, bold, mono] = await Promise.all(['overpass-900.ttf', 'overpass-700.ttf', 'geist-mono-600.ttf'].map(open));
const out = new URL('out/art/', root); await mkdir(out, { recursive: true });

const width = (f, s, z) => f.getAdvanceWidth(s, z);
const text = (f, s, x, y, z, fill = '#fff', anchor = 'start') => `<path fill="${fill}" d="${f.getPath(s, anchor === 'end' ? x - width(f, s, z) : anchor === 'middle' ? x - width(f, s, z) / 2 : x, y, z).toPathData(1)}"/>`;
const fitSize = (f, s, max, z) => Math.min(z, z * max / width(f, s, z));
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const star = (x, y, r, fill) => `<path fill="${fill}" d="M${Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * .42 : r; return `${(x + Math.cos(a) * q).toFixed(1)} ${(y + Math.sin(a) * q).toFixed(1)}`; }).join('L')}Z"/>`;
const arrow = (x, y, s) => `<path transform="translate(${x} ${y}) rotate(45) scale(${s})" fill="#fff" d="M-9 46V-4H-30L0-44 30-4H9V46Z"/>`;
// headlights sweep across the sheeting. Static attributes are the resting state, so it still reads with animation off
const glint = (id, w, h, delay, dur) => `<g clip-path="url(#${id})"><path fill="url(#${id}g)" d="M0 0H190L110 ${h}H-80Z" transform="translate(-300 0)"><animateTransform attributeName="transform" type="translate" begin="0.01s" dur="${dur}s" repeatCount="indefinite" values="-300 0;-300 0;${w + 200} 0;${w + 200} 0" keyTimes="0;${delay.toFixed(3)};${(delay + .11).toFixed(3)};1"/></path></g>`;
const defs = (id, x, y, w, h, r) => `<defs><clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/></clipPath><linearGradient id="${id}g"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#eafff5" stop-opacity=".34"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><linearGradient id="${id}b" x2="0" y2="1"><stop offset="0" stop-color="#00805a"/><stop offset="1" stop-color="#005f42"/></linearGradient></defs>`;
const plate = (id, x, y, w, h, r) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="#f2fff9"/><rect x="${x + 7}" y="${y + 7}" width="${w - 14}" height="${h - 14}" rx="${r - 6}" fill="url(#${id}b)"/>`;

function lines(s, f, z, max) {
  if (width(f, s, z) <= max) return [s];
  const w = s.split(' '); let best = null;
  for (let i = 1; i < w.length; i++) { const l = [w.slice(0, i).join(' '), w.slice(i).join(' ')], m = Math.max(...l.map((q) => width(f, q, z))); if (!best || m < best.m) best = { l, m }; }
  return best ? best.l : [s];
}
for (const [i, e] of city.exits.entries()) {
  const W = 800, H = 352, id = 'p', tab = `EXIT ${i + 1}`, tw = width(black, tab, 34) + 52;
  const l = lines(e.sign, black, 74, 610), z = Math.min(...l.map((q) => fitSize(black, q, 610, l.length > 1 ? 74 : 84)));
  const stars = e.stars.toLocaleString('en-US'), top = l.length > 1 ? 142 : 172;
  await writeFile(new URL(`exit-${i + 1}.svg`, out), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="t"><title id="t">${esc(`${tab}: ${e.sign}. ${e.sub}. ${e.repo}, ${stars} stars`)}</title>${defs(id, 7, 63, W - 14, H - 70, 24)}
${plate(id, W - tw - 34, 2, tw, 80, 14)}${text(black, tab, W - 34 - tw / 2, 44, 34, '#fff', 'middle')}
${plate(id, 0, 56, W, H - 56, 30)}
${l.map((q, k) => text(black, q, 40, top + k * z * .98, z)).join('')}
${text(bold, e.sub, 41, l.length > 1 ? 263 : 228, fitSize(bold, e.sub, 610, 33), '#c9f7e2')}
<path d="M40 284H${W - 40}" stroke="#fff" stroke-opacity=".28" stroke-width="2"/>
${text(mono, e.repo, 41, 320, 25)}${text(black, stars, W - 42, 321, 30, '#fff', 'end')}${star(W - 42 - width(black, stars, 30) - 22, 310, 14, '#ffd75e')}
${arrow(714, 168, 1.05)}${glint(id, W, H, .08 + .07 * i, 11)}</svg>
`);
}
if (city.site) {
  const W = 1600, H = 430, id = 's', big = fitSize(black, city.site, 1130, 230), sub = city.guideCount ? `${city.guideCount} free guides` : 'Next exit';
  const truss = Array.from({ length: 27 }, (_, i) => `M${20 + i * 60} 14l30 36 30-36`).join('');
  await writeFile(new URL('site.svg', out), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="t"><title id="t">${esc(`${city.site}, ${sub}, next exit`)}</title>${defs(id, 47, 77, W - 94, H - 84, 30)}
<path d="M0 14H${W}M0 50H${W}${truss}" stroke="#7d8a85" stroke-width="7" fill="none"/><path d="M250 50V80M1350 50V80" stroke="#7d8a85" stroke-width="16"/>
${plate(id, 40, 70, W - 80, H - 72, 38)}
${text(black, city.site, 100, 258, big)}
${text(bold, sub, 106, 362, 68, '#c9f7e2')}
<rect x="1010" y="302" width="318" height="78" rx="12" fill="#ffd75e"/>${text(black, 'NEXT EXIT', 1169, 358, 52, '#10231b', 'middle')}
${arrow(1430, 226, 2)}${glint(id, W, H, .3, 8)}</svg>
`);
}
console.log(`${city.exits.length} exit signs${city.site ? ' and the site sign' : ''}`);
