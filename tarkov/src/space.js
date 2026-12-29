// What to sell, and to whom, to free up room. Works from the remembered stash.
const { bestTrader } = require('./sell');

const MEDS = new Set(['medkit', 'bleed', 'painkiller', 'surgery', 'grenade']);
const SPARE = 3; // of each kind of med, grenade or food

const slotsFor = (it, n) => Math.ceil(n / (it.stack || 1)) * Math.max(1, it.w * it.h);

// How many of each item a set of tasks still asks for. "Any medicine" style steps are left out.
function taskNeeds(tasks, done) {
  const need = new Map();
  for (const t of tasks) for (const o of t.objectives) {
    if (!o.needs.length || o.needs.length > 6 || done.has(o.id)) continue;
    for (const id of o.needs) {
      const n = need.get(id) || { count: 0, tasks: new Set() };
      n.count += o.count; n.tasks.add(t.name); need.set(id, n);
    }
  }
  return need;
}

function makeSpace({ items, owned, tasks, active, done = [], hideout = {}, kit = [], season = false }) {
  const byId = new Map(items.map((i) => [i.id, i])), on = new Set(active), finished = new Set(done);
  const now = taskNeeds(tasks.filter((t) => on.has(t.id)), finished);
  const later = taskNeeds(tasks.filter((t) => !on.has(t.id)), finished);
  const inKit = new Map();
  for (const k of kit) inKit.set(k.id, (inKit.get(k.id) || 0) + k.own);
  const guns = kit.filter((k) => k.slot === 'Weapon').map((k) => byId.get(k.id));

  const keep = [], maybe = [], nobody = [], shops = new Map();
  for (const o of owned) {
    const it = byId.get(o.id);
    if (!it || it.money) continue;
    let left = o.count;
    const row = (n, why) => ({ id: it.id, name: it.name, icon: it.icon, count: n, slots: slotsFor(it, n), why });
    const hold = (list, n, why) => { n = Math.min(n, left); if (n > 0) { list.push(row(n, why)); left -= n; } };

    if (it.container) hold(keep, left, 'Holds more than it takes up');
    hold(keep, inKit.get(it.id) || 0, 'In your best kit');
    if (it.kind === 'ammo' && guns.some((g) => g?.ammo.includes(it.id))) hold(keep, left, 'Fits your gun');
    if (now.has(it.id)) hold(keep, now.get(it.id).count, `For ${[...now.get(it.id).tasks].slice(0, 2).join(' and ')}`);
    if (MEDS.has(it.kind)) hold(keep, SPARE, season ? 'Short supply this season' : 'You will use these');
    if (season && it.food) hold(keep, SPARE, 'Short supply this season');
    if (season && it.kind === 'backpack' && it.capacity >= 30) hold(keep, 1, 'Big backpacks are in short supply');
    if (/repair kit/i.test(it.name)) hold(keep, left, 'For repairs');
    if (hideout[it.id]) hold(maybe, hideout[it.id], 'The hideout uses this');
    if (later.has(it.id)) hold(maybe, later.get(it.id).count, `A task may need it: ${[...later.get(it.id).tasks].slice(0, 2).join(', ')}`);
    if (it.key) hold(maybe, left, 'Key: check what it opens first');
    if (!left) continue;

    const best = bestTrader(it);
    if (!best) { nobody.push(row(left, 'No trader buys this')); continue; }
    if (!shops.has(best.trader)) shops.set(best.trader, { trader: best.trader, total: 0, slots: 0, items: [] });
    const s = shops.get(best.trader), r = { ...row(left), total: best.rub * left };
    s.items.push(r); s.total += r.total; s.slots += r.slots;
  }
  // Least money for the most room comes first.
  for (const s of shops.values()) s.items.sort((a, b) => a.total / a.slots - b.total / b.slots);
  const sell = [...shops.values()].sort((a, b) => b.slots - a.slots);
  const worth = (r) => { const b = bestTrader(byId.get(r.id)); return b ? { ...r, trader: b.trader, total: b.rub * r.count } : r; };
  return { sell, keep, maybe: maybe.map(worth), nobody,
    slots: sell.reduce((a, s) => a + s.slots, 0), total: sell.reduce((a, s) => a + s.total, 0) };
}

module.exports = { makeSpace };
