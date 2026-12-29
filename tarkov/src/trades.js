// Barters and crafts: is what you have worth more swapped or crafted than sold?
const { bestTrader } = require('./sell');

// keep = item id -> how many your current quests still need.
function tradeList(game, owned, { traders = {}, hideout = {}, keep = new Map() } = {}) {
  const byId = new Map([...game.items, ...game.presets].map((i) => [i.id, i]));
  const have = new Map(owned.map((o) => [o.id, o.count]));
  const cash = (it) => (it.money ? it.basePrice : bestTrader(it)?.rub || 0);
  const offer = (it) => Math.min(...it.buy.filter((b) => !b.task && (traders[b.trader] || 1) >= b.level).map((b) => b.rub), Infinity);

  const rows = [];
  for (const t of [...game.barters.map((b) => ({ ...b, how: 'barter', from: b.trader })), ...game.crafts.map((c) => ({ ...c, how: 'craft', from: c.station }))]) {
    const out = byId.get(t.out.id);
    if (!out || t.in.some((i) => !byId.has(i.id))) continue;
    let cost = 0, hunt = 0, own = 0, short = 0;
    const inputs = t.in.map((i) => {
      const it = byId.get(i.id), id = it.base || it.id;
      const mine = it.money ? i.count : Math.min(i.count, have.get(id) || 0), need = i.count - mine, price = offer(it);
      if (mine && !it.money) own++;
      if (need) short++;
      if (!i.tool) cost += mine * cash(it) + need * (price < Infinity ? price : cash(it));
      if (need && price === Infinity) hunt++;
      const spare = (have.get(id) || 0) - (keep.get(id) || 0);
      return { id, name: it.name + (i.note ? ` (${i.note})` : ''), icon: it.icon, count: i.count, mine, need, tool: !!i.tool,
        buy: need && price < Infinity ? price * need : 0, quest: !i.tool && !it.money && mine > 0 && spare < i.count && keep.has(id) };
    });
    const level = t.how === 'barter' ? traders[t.from] || 1 : hideout[t.from] || 0;
    const best = bestTrader(out), sells = (best?.rub || 0) * t.out.count, shop = offer(out) * t.out.count;
    rows.push({ id: t.id, how: t.how, from: t.from, level: t.level, minutes: t.minutes || 0, limit: t.limit || 0, quest: t.quest || '',
      out: { id: out.base || out.id, name: out.name, icon: out.icon, count: t.out.count }, inputs, cost: Math.round(cost), sells, sellTo: best?.trader || '',
      shop: shop < Infinity ? shop : 0, gain: Math.round(sells - cost), saves: shop < Infinity ? Math.round(shop - cost) : 0,
      open: level >= t.level && !t.quest, ready: !short, short, hunt, own, questItem: inputs.some((i) => i.quest) });
  }
  return rows.sort((a, b) => b.gain - a.gain || a.out.name.localeCompare(b.out.name));
}

// view: 'ready' = you hold everything, 'close' = you hold some of it, 'all'.
function pickTrades(rows, { view = 'ready', search = '', locked = false } = {}) {
  const q = search.trim().toLowerCase();
  return rows.filter((r) => (locked || r.open)
    && (!q || `${r.out.name} ${r.from} ${r.inputs.map((i) => i.name).join(' ')}`.toLowerCase().includes(q))
    && (view === 'all' || (view === 'ready' ? r.ready : !r.ready && r.own > 0)));
}

// For the sell list: items you hold that are worth more in a trade you can do right now.
function betterThanSelling(rows) {
  const best = new Map();
  for (const r of rows) {
    if (!r.open || !r.ready || r.questItem || r.gain < 1000) continue;
    for (const i of r.inputs) if (!i.tool && i.mine && !best.has(i.id)) best.set(i.id, r);
  }
  return best;
}

module.exports = { tradeList, pickTrades, betterThanSelling };
