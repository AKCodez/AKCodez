// The same city as a solid model. out/art/city.stl is the full file, out/embed.stl is what the README embeds.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { ShapeUtils } from 'three';
import { TTFLoader } from 'three/addons/loaders/TTFLoader.js';
import { Font } from 'three/addons/loaders/FontLoader.js';

const root = new URL('../', import.meta.url);
const city = JSON.parse(await readFile(process.env.CITY_DATA || new URL('data/city.json', root)));
const tris = [], full = [];
const n0 = (v) => Number(v.toFixed(1));
const face = (list, n, a, b, c) => list.push([n, a, b, c]);
function box(x0, y0, z0, x1, y1, z1) {
  const quad = (n, a, b, c, d, bottom) => { for (const l of bottom ? [full] : [tris, full]) { face(l, n, a, b, c); face(l, n, a, c, d); } };
  quad('0 0 1', [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
  quad('0 -1 0', [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
  quad('0 1 0', [x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1]);
  quad('1 0 0', [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]);
  quad('-1 0 0', [x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1]);
  quad('0 0 -1', [x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0], true);
}
// the year is folded into two blocks with an avenue between them, newest at the back
const PX = 6, PY = 7, weeks = Math.max(...city.days.map((d) => d.week)) + 1, half = Math.ceil(weeks / 2), long = half * PX - 1, BLOCK = 7 * PY + 4 + 11;
for (const d of city.days) if (d.count) {
  const x = (d.week % half) * PX, y = Math.floor(d.week / half) * BLOCK + (6 - d.weekday) * PY + (d.weekday < 3 ? 4 : 0), h = Math.round(3 + 3 + 3.3 * Math.sqrt(d.count));
  box(x, y, 3, x + 5, y + 5, h);
}
// the name lies flat out front, because GitHub's viewer opens looking down.
// In the embedded copy the letter tops carry a front-facing normal, so the viewer shades them dark against the base
const buf = await readFile(new URL('fonts/overpass-900.ttf', import.meta.url));
const font = new Font(new TTFLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)));
const shapes = font.generateShapes(city.sign, 100);
let lo = Infinity, hi = -Infinity; for (const s of shapes) for (const p of s.getPoints(2)) { lo = Math.min(lo, p.x); hi = Math.max(hi, p.x); }
const k = Math.min(.42, (long - 4) / (hi - lo)), left = long / 2 - (hi + lo) * k / 2, cap = 72 * k, yF = Math.round(-cap - 7), z0 = 2.6, z1 = 8;
box(-6, yF - 7, 0, long + 6, BLOCK * 2 - 5, 3);
// curves carry far more points than a print this size can show
function thin(l, tol) {
  const off = (p, a, b) => { const L = a.distanceTo(b); return L < 1e-6 ? p.distanceTo(a) : Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / L; };
  const run = (a, b) => { let m = 0, at = 0; for (let i = a + 1; i < b; i++) { const d = off(l[i], l[a], l[b]); if (d > m) { m = d; at = i; } } return m > tol ? [...run(a, at), ...run(at, b)] : [l[a]]; };
  let far = 0; l.forEach((p, i) => { if (p.distanceTo(l[0]) > l[far].distanceTo(l[0])) far = i; });
  l = [...l, l[0]]; return [...run(0, far), ...run(far, l.length - 1)];
}
for (const s of shapes) {
  const e = s.extractPoints(2); let pts = e.shape, holes = e.holes;
  if (ShapeUtils.isClockWise(pts)) pts = pts.reverse(); holes = holes.map((h) => (ShapeUtils.isClockWise(h) ? h : h.reverse()));
  const dedupe = (l) => { l = l.filter((p, i) => i === 0 || p.distanceTo(l[i - 1]) > .01); if (l[0].distanceTo(l.at(-1)) < .01) l.pop(); return l; };
  pts = thin(dedupe(pts), .14 / k); holes = holes.map((h) => thin(dedupe(h), .14 / k));
  const all = [...pts, ...holes.flat()], at = (p, z) => [n0(left + p.x * k), n0(yF + p.y * k), z];
  for (const [a, b, c] of ShapeUtils.triangulateShape(pts, holes)) for (const l of [tris, full]) { face(l, l === full ? '0 0 1' : '0 -1 0', at(all[a], z1), at(all[b], z1), at(all[c], z1)); if (l === full) face(l, '0 0 -1', at(all[c], z0), at(all[b], z0), at(all[a], z0)); }
  for (const ring of [pts, ...holes]) ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length], dx = q.x - p.x, dz = q.y - p.y, L = Math.hypot(dx, dz), n = `${n0(dz / L)} ${n0(-dx / L)} 0`;
    for (const l of [tris, full]) { face(l, n, at(p, z0), at(q, z0), at(q, z1)); face(l, n, at(p, z0), at(q, z1), at(p, z1)); }
  });
}
const text = (list) => `solid city\n${list.map(([n, ...v]) => `facet normal ${n}\nouter loop\n${v.map((p) => `vertex ${p.join(' ')}`).join('\n')}\nendloop\nendfacet`).join('\n')}\nendsolid city\n`;
await mkdir(new URL('out/art/', root), { recursive: true });
await writeFile(new URL('out/art/city.stl', root), text(full));
await writeFile(new URL('out/embed.stl', root), text(tris));
// every edge of the full model must be shared by exactly two triangles, in opposite directions, or it is not a solid
const edges = new Map(); for (const [, ...v] of full) for (let i = 0; i < 3; i++) { const a = v[i].join(), b = v[(i + 1) % 3].join(); edges.set(a + '>' + b, (edges.get(a + '>' + b) || 0) + 1); }
let open = 0; for (const [e, c] of edges) { const [a, b] = e.split('>'); if ((edges.get(b + '>' + a) || 0) !== c) open++; }
console.log(`embed ${tris.length} triangles, ${(text(tris).length / 1024).toFixed(0)} KB; full ${full.length} triangles; open edges ${open}`);
