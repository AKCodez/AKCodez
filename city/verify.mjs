// Renders README.md with GitHub's own API, then loads every image through GitHub's image proxy like a visitor would.
// Exits 1 if a single one fails, and the workflow only commits after this passes.
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const token = process.env.GITHUB_TOKEN;
const text = (await readFile(new URL('README.md', root), 'utf8')).replace(/```stl[\s\S]*?```/, '');
const r = await fetch('https://api.github.com/markdown', { method: 'POST', headers: { 'user-agent': 'github-city', 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: JSON.stringify({ text, mode: 'gfm' }) });
if (!r.ok) throw new Error(`markdown API: HTTP ${r.status}`);
const html = (await r.text()).replace(/&amp;/g, '&');
const wanted = (text.match(/<(img|source)\b/g) || []).length;
const seen = [...html.matchAll(/<(?:img|source)\b[^>]*?\b(?:src|srcset)="([^"]+)"[^>]*?(?:data-canonical-src="([^"]+)")?[^>]*>/g)].map((m) => ({ url: m[1], name: decodeURI((m[2] || Buffer.from(m[1].split('/').pop(), 'hex').toString()).split('/').pop()) }));
if (seen.length !== wanted) throw new Error(`GitHub kept ${seen.length} of ${wanted} images`);
async function load({ url, name }) {
  let why;
  for (let i = 0; i < 8; i++) {
    try {
      const q = await fetch(url, { signal: AbortSignal.timeout(30000) });
      const type = q.headers.get('content-type') || '', size = (await q.arrayBuffer()).byteLength;
      if (q.ok && type.startsWith('image/') && size > 500) return { name, ok: true, note: `${type}, ${(size / 1024).toFixed(0)} KB${i ? `, try ${i + 1}` : ''}` };
      why = `HTTP ${q.status} ${type}`;
    } catch (e) { why = e.message; }
    await new Promise((s) => setTimeout(s, 2000 + 2000 * i));
  }
  return { name, ok: false, note: why };
}
const results = await Promise.all(seen.map(load));
for (const x of results) console.log(`${x.ok ? 'ok  ' : 'FAIL'} ${x.name}  ${x.note}`);
if (results.some((x) => !x.ok)) process.exit(1);
