// What every item sells for, dearest first.
function bestTrader(item) {
  return item.sell.reduce((a, b) => (!a || b.rub > a.rub ? b : a), null);
}

function sellList(items, { search = '', trader = '', sort = 'price' } = {}) {
  const q = search.trim().toLowerCase();
  const rows = [];
  for (const it of items) {
    if (q && !`${it.name} ${it.shortName}`.toLowerCase().includes(q)) continue;
    const best = trader ? it.sell.find((s) => s.trader === trader) : bestTrader(it);
    if (!best) continue;
    const slots = Math.max(1, it.w * it.h);
    rows.push({
      id: it.id, name: it.name, shortName: it.shortName, icon: it.icon, slots,
      trader: best.trader, rub: best.rub, price: best.price, currency: best.currency,
      perSlot: Math.round(best.rub / slots), flea: it.flea || 0,
    });
  }
  const key = sort === 'slot' ? 'perSlot' : 'rub';
  return rows.sort((a, b) => b[key] - a[key] || a.name.localeCompare(b.name));
}

module.exports = { sellList, bestTrader };
