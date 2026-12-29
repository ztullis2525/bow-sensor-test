// What to sell, and to whom, to free up room. Works from the remembered stash.
const { bestTrader } = require('./sell');
const { questItems } = require('./quests');

const MEDS = new Set(['medkit', 'bleed', 'painkiller', 'surgery', 'grenade']);
const SPARE = 3; // of each kind of med, grenade or food

const slotsFor = (it, n) => Math.ceil(n / (it.stack || 1)) * Math.max(1, it.w * it.h);

function makeSpace({ items, owned, tasks, active, finished = [], done = [], hideout = {}, kit = [], season = false }) {
  const byId = new Map(items.map((i) => [i.id, i])), have = new Map(owned.map((o) => [o.id, o.count]));
  const { now, soon, later } = questItems(tasks, active, finished, done);
  const names = (n) => n.tasks.slice(0, 2).map((t) => t.name).join(' and ') + (n.tasks.length > 2 ? ` and ${n.tasks.length - 2} more` : '');
  const inKit = new Map();
  for (const k of kit) inKit.set(k.id, (inKit.get(k.id) || 0) + k.own);
  const guns = kit.filter((k) => k.slot === 'Weapon').map((k) => byId.get(k.id));

  const keep = [], maybe = [], nobody = [], shops = new Map();
  for (const o of owned) {
    const it = byId.get(o.id);
    if (!it || it.money) continue;
    let left = o.count;
    const row = (n, why, quests) => ({ id: it.id, name: it.name, icon: it.icon, count: n, slots: slotsFor(it, n), why, quests });
    const hold = (list, n, why, quests) => { n = Math.min(n, left); if (n > 0) { list.push(row(n, why, quests)); left -= n; } };

    if (it.container) hold(keep, left, 'Holds more than it takes up');
    hold(keep, inKit.get(it.id) || 0, 'In your best kit');
    if (it.kind === 'ammo' && guns.some((g) => g?.ammo.includes(it.id))) hold(keep, left, 'Fits your gun');
    if (now.has(it.id)) hold(keep, now.get(it.id).count, `Quest: ${names(now.get(it.id))}`);
    if (soon.has(it.id)) hold(keep, soon.get(it.id).count, `Next quest: ${names(soon.get(it.id))}`, soon.get(it.id).tasks.map((t) => t.id));
    if (MEDS.has(it.kind)) hold(keep, SPARE, season ? 'Short supply this season' : 'You will use these');
    if (season && it.food) hold(keep, SPARE, 'Short supply this season');
    if (season && it.kind === 'backpack' && it.capacity >= 30) hold(keep, 1, 'Big backpacks are in short supply');
    if (/repair kit/i.test(it.name)) hold(keep, left, 'For repairs');
    if (later.has(it.id)) hold(maybe, later.get(it.id).count, `Another quest uses this: ${names(later.get(it.id))}`, later.get(it.id).tasks.map((t) => t.id));
    if (hideout[it.id]) hold(maybe, hideout[it.id], 'The hideout uses this');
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
  const quests = [...now].filter(([id]) => byId.has(id)).map(([id, n]) => ({ id, name: byId.get(id).name, icon: byId.get(id).icon,
    have: Math.min(n.count, have.get(id) || 0), need: n.count, found: n.found, why: names(n) }))
    .sort((a, b) => (a.have >= a.need) - (b.have >= b.need) || a.name.localeCompare(b.name));
  return { quests, sell, keep, maybe: maybe.map(worth), nobody,
    slots: sell.reduce((a, s) => a + s.slots, 0), total: sell.reduce((a, s) => a + s.total, 0) };
}

module.exports = { makeSpace };
