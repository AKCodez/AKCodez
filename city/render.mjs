// Renders frames of the film to out/frames.
//   node city/render.mjs --stills 0,5,9          PNG stills at those seconds
//   node city/render.mjs --shard 1/8 --sub 6     every frame whose index belongs to shard 1 of 8
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const [W, H] = arg('size', '1440x640').split('x').map(Number);
const FPS = 24, sub = +arg('sub', 6), out = join(root, 'out', arg('dir', 'frames'));
await mkdir(out, { recursive: true });

const page0 = `<!doctype html><style>html,body{margin:0;background:#000;overflow:hidden}canvas{display:block}</style>
<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>
<script type="module">import('/city/scene.js').then(m=>{window.city=m;window.ready=true}).catch(e=>{window.failed=e.stack||String(e)})</script>`;
const types = { '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.ttf': 'font/ttf' };
const server = createServer(async (q, s) => {
  const path = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  if (path === '/data/city.json' && process.env.CITY_DATA) return s.writeHead(200, { 'content-type': 'application/json' }).end(await readFile(process.env.CITY_DATA));
  if (path === '/') return s.writeHead(200, { 'content-type': 'text/html' }).end(page0);
  const file = normalize(join(root, path));
  if (!file.startsWith(normalize(root))) return s.writeHead(403).end();
  try { const b = await readFile(file); s.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' }).end(b); } catch { s.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));

const soft = process.env.CI;
const browser = await chromium.launch({ channel: process.env.CHROME ? undefined : 'chromium', executablePath: process.env.CHROME, args: soft ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });
try {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|ReadPixels/.test(m.text())) console.log(`[page ${m.type()}] ${m.text().slice(0, 1200)}`); });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction('window.ready || window.failed', null, { timeout: 120000 });
  const failed = await page.evaluate('window.failed'); if (failed) throw new Error(failed);
  const info = await page.evaluate('({gpu:city.gpu,T:city.T,...city.facts})');
  console.log(JSON.stringify(info));
  const N = Math.round(info.T * FPS);
  const stills = arg('stills');
  const [k, n] = arg('shard', '1/1').split('/').map(Number);
  const jobs = stills ? stills.split(',').map((t) => ({ t: +t, name: `t${(+t).toFixed(2)}.png` }))
    : Array.from({ length: N }, (_, i) => i).filter((i) => Math.floor(i * n / N) === k - 1).map((i) => ({ t: i / FPS, name: `${String(i).padStart(4, '0')}.png` }));
  const start = Date.now();
  for (const j of jobs) {
    const b64 = await page.evaluate(([t, s]) => { city.renderFrame(t, s); return document.querySelector('canvas').toDataURL('image/png').slice(22); }, [j.t, sub]);
    await writeFile(join(out, j.name), Buffer.from(b64, 'base64'));
  }
  console.log(`${jobs.length} frames, ${((Date.now() - start) / jobs.length / 1000).toFixed(2)} s each`);
} finally { await browser.close(); server.close(); }
