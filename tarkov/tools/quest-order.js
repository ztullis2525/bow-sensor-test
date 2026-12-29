// Writes src/quest-order.json: what each quest needs before it opens, read from the Escape from Tarkov Wiki.
// Run "npm run quests" after a big patch.
const fs = require('fs');
const path = require('path');
const { download } = require('../src/data');

const API = 'https://escapefromtarkov.fandom.com/api.php';

async function pages(titles) {
  const out = new Map();
  for (let i = 0; i < titles.length; i += 50) {
    const part = titles.slice(i, i + 50);
    const r = await fetch(API, { method: 'POST', body: new URLSearchParams({ action: 'query', prop: 'revisions', rvprop: 'content',
      rvslots: 'main', redirects: '1', format: 'json', formatversion: '2', titles: part.join('|') }) });
    if (!r.ok) throw new Error(`The wiki answered ${r.status}`);
    const q = (await r.json()).query;
    const moved = new Map([...(q.normalized || []), ...(q.redirects || [])].map((x) => [x.from, x.to]));
    const text = new Map(q.pages.map((p) => [p.title, p.revisions?.[0].slots.main.content || '']));
    for (const t of part) { let k = t; for (let n = 0; n < 3; n++) k = moved.get(k) || k; out.set(t, { title: k, text: text.get(k) || '' }); }
    await new Promise((ok) => { setTimeout(ok, 1000); });
  }
  return out;
}
const field = (text, name) => (text.match(new RegExp(`\\|[ \\t]*${name}[ \\t]*=([\\s\\S]*?)(?=\\n\\s*\\||\\n\\}\\})`)) || [])[1]?.trim() || '';

(async () => {
  const raw = await download('pvp-season');
  const tasks = Object.values(raw.tasks.data.tasks), name = (t) => raw.tasks.text[t.name];
  const pageOf = (t) => decodeURIComponent(t.wikiLink.split('/wiki/')[1].split('#')[0]).replace(/_/g, ' ');
  const wiki = await pages([...new Set(tasks.map(pageOf))]);
  const find = (link, forTask) => {
    const same = tasks.filter((t) => name(t) === link || pageOf(t) === link || wiki.get(pageOf(t)).title === link);
    return (same.find((t) => t.factionName === forTask.factionName) || same[0])?.id;
  };
  const order = {}, count = { level: 0, quests: 0, nothing: [] };
  for (const t of tasks) {
    const { text } = wiki.get(pageOf(t)), e = {};
    const ll = parseInt(field(text, 'LL requirement'), 10), n = parseInt(field(text, 'LL quests'), 10);
    if (ll) { e.ll = ll; count.level++; }
    if (ll && n) e.n = n;
    if (!t.taskRequirements.length) {
      const prev = field(text, 'previous');
      const ids = [...prev.matchAll(/\[\[([^\]|]+)/g)].map((m) => m[1].trim()).filter((l) => !l.includes('#')).map((l) => find(l, t)).filter(Boolean);
      if (ids.length) { e.after = [...new Set(ids)]; count.quests++; }
      if (ids.length > 1 && /\bor\b|BEAR:/.test(prev)) e.any = true;
      if (/accept/i.test(prev)) e.accept = true;
    }
    if (Object.keys(e).length) order[t.id] = e;
    else if (!t.taskRequirements.length) count.nothing.push(name(t));
  }
  if (count.level < 100) throw new Error('The wiki pages look different now, so nothing was saved.');
  fs.writeFileSync(path.join(__dirname, '../src/quest-order.json'),
    `{\n${Object.entries(order).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `"${k}":${JSON.stringify(v)}`).join(',\n')}\n}\n`);
  console.log(`${tasks.length} quests. ${count.level} open at a trader level, ${count.quests} more got their previous quest. Nothing known for: ${count.nothing.join(', ')}`);
})().catch((e) => { console.error(e.message); process.exit(1); });
