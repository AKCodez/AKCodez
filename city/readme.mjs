// README.template.md + data/city.json + the commit that holds the art = README.md
//   node city/readme.mjs <art commit sha>
import { readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const read = (p) => readFile(new URL(p, root), 'utf8');
const sha = process.argv[2];
if (!/^[0-9a-f]{40}$/.test(sha || '')) throw new Error('pass the full sha of the art commit');
const city = JSON.parse(await read('data/city.json'));
const repo = process.env.GITHUB_REPOSITORY || `${city.username}/${city.username}`;
// A pinned commit never changes, so GitHub's image proxy can cache it and tomorrow's city gets a new address.
const art = (f) => `https://cdn.jsdelivr.net/gh/${repo}@${sha}/${f}`;
const attr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const md = (s) => s.replace(/([\\\[\]`*_<>])/g, '\\$1');
const tag = (u) => `${u}${u.includes('?') ? '&' : '?'}utm_source=github&utm_medium=readme`;
const site = city.site ? tag(`https://${city.site}`) : `https://github.com/${city.username}`;
const total = city.total.toLocaleString('en-US'), best = city.best.count.toLocaleString('en-US');
const day = new Date(`${city.best.date}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });

const parts = {
  film: `<p align="center">
<a href="${attr(site)}">
<picture>
<source media="(prefers-reduced-motion: reduce)" srcset="${art('poster.jpg')}">
<source type="image/avif" srcset="${art('city.avif')}">
<img src="${art('city.webp')}" width="100%" alt="${attr(`A night drive down a freeway through a city made from ${city.username}'s GitHub calendar. Each building is a day, each lit window is one of ${total} contributions, and a hillside sign spells ${city.sign}.`)}">
</picture>
</a>
</p>`,
  model: `<details>
<summary><b>Spin the city</b></summary>
<br>

\`\`\`stl
${(await read('out/embed.stl')).trim()}
\`\`\`

</details>

It's a solid model, so you can [download it](https://github.com/${repo}/blob/art/city.stl) and 3D print it.`,
  exits: `<p align="center">
${city.exits.map((e, i) => `<a href="${attr(e.url)}"><img src="${art(`exit-${i + 1}.svg`)}" width="400" alt="${attr(`Exit ${i + 1}: ${e.sign}. ${e.repo}, ${e.stars.toLocaleString('en-US')} stars`)}"></a>`).join('\n')}
</p>`,
  site: city.site ? `<p align="center">
<a href="${attr(site)}"><img src="${art('site.svg')}" width="100%" alt="${attr(`${city.site}, ${city.guideCount} free guides, next exit`)}"></a>
</p>` : '',
  guides: city.guides.map((g) => `- [${md(g.title)}](${tag(g.url)})`).join('\n'),
  total, stars: (city.stars || 0).toLocaleString('en-US'), best_count: best, best_date: day, frames: String(16 * 24),
};
const out = (await read('README.template.md')).replace(/\{\{(\w+)\}\}/g, (_, k) => { if (!(k in parts)) throw new Error(`unknown placeholder ${k}`); return parts[k]; });
// past 500 KB GitHub cuts a README short
if (Buffer.byteLength(out) > 500_000) throw new Error(`README.md is ${Buffer.byteLength(out)} bytes, GitHub shows the first 500 KB`);
await writeFile(new URL('README.md', root), out);
console.log(`README.md ${(out.length / 1024).toFixed(0)} KB`);
