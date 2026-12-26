// Reads the public calendar, the star counts and the newest guides. Writes data/city.json.
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const cfg = JSON.parse(await readFile(process.env.CITY_CONFIG || new URL('city.config.json', root)));
const user = process.env.GH_USER || cfg.username;
const token = process.env.GITHUB_TOKEN;

async function get(url, headers = {}) {
  let last;
  for (let i = 0; i < 5; i++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'github-city', ...headers }, signal: AbortSignal.timeout(20000) });
      if (r.ok) return r;
      last = `HTTP ${r.status}`;
    } catch (e) { last = e.message; }
    await new Promise((s) => setTimeout(s, 1500 * (i + 1)));
  }
  throw new Error(`${url}: ${last}`);
}

const html = await (await get(`https://github.com/users/${user}/contributions`)).text();
const counts = {};
for (const m of html.matchAll(/<tool-tip[^>]*\bfor="(contribution-day-component-\d+-\d+)"[^>]*>\s*(No|[\d,]+)\s+contribution/g))
  counts[m[1]] = m[2] === 'No' ? 0 : Number(m[2].replace(/,/g, ''));
const days = [];
for (const [td] of html.matchAll(/<td\b[^>]*ContributionCalendar-day[^>]*>/g)) {
  const date = td.match(/data-date="([\d-]+)"/)?.[1];
  const id = td.match(/id="(contribution-day-component-(\d+)-(\d+))"/);
  if (date && id) days.push({ date, weekday: +id[2], week: +id[3], count: counts[id[1]] ?? 0 });
}
days.sort((a, b) => a.date.localeCompare(b.date));
if (days.length < 300) throw new Error(`only ${days.length} days parsed, GitHub changed its markup`);

const auth = token ? { authorization: `Bearer ${token}` } : {};
const exits = await Promise.all(cfg.exits.map(async (e) => {
  const r = await (await get(`https://api.github.com/repos/${user}/${e.repo}`, auth)).json();
  return { ...e, url: r.html_url, stars: r.stargazers_count };
}));
exits.sort((a, b) => b.stars - a.stars);

// the profile repo's own stars become the sky
const home = process.env.CITY_CONFIG ? `${user}/${user}` : process.env.GITHUB_REPOSITORY || `${user}/${user}`;
const stars = await get(`https://api.github.com/repos/${home}`, auth).then((r) => r.json()).then((r) => r.stargazers_count, () => 0);

const text = (s) => s.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&apos;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim();
let guides = [], guideCount = 0;
if (cfg.rss) {
  const xml = await (await get(cfg.rss)).text();
  const all = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, i]) => ({
    title: text(i.match(/<title>([\s\S]*?)<\/title>/)[1]),
    url: text(i.match(/<link>([\s\S]*?)<\/link>/)[1]),
    date: new Date(i.match(/<pubDate>(.*?)<\/pubDate>/)?.[1] ?? 0).toISOString(),
  }));
  guideCount = all.length;
  guides = all.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
}

const total = days.reduce((n, d) => n + d.count, 0);
const best = days.reduce((a, b) => (b.count > a.count ? b : a));
await mkdir(new URL('data/', root), { recursive: true });
await writeFile(process.env.CITY_DATA || new URL('data/city.json', root), JSON.stringify({
  username: user, sign: cfg.sign, site: cfg.site, generated: new Date().toISOString().slice(0, 10),
  total, best, stars, guideCount, guides, exits, days,
}, null, 1) + '\n');
console.log(`${user}: ${total} contributions, ${days.length} days, best ${best.date} (${best.count}), ${stars} stars, ${exits.length} exits, ${guideCount} guides`);
