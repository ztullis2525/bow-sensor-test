// Rounds for one gun, best first, with where to get each.

// Rule of thumb: ten points of penetration per armor class gets a round through fresh armor most of the time.
const beats = (pen) => Math.min(6, Math.floor(pen / 10));

function guns(items, owned) {
  const have = new Set(owned.map((o) => o.id));
  return items.filter((i) => i.kind === 'weapon' && i.ammo?.length)
    .map((i) => ({ id: i.id, name: i.name, own: have.has(i.id) })).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
}

function ammoFor(game, gunId, owned, { traders = {}, hideout = {} } = {}) {
  const byId = new Map(game.items.map((i) => [i.id, i])), gun = byId.get(gunId);
  if (!gun) return [];
  const have = new Map(owned.map((o) => [o.id, o.count])), questName = new Map(game.tasks.map((t) => [t.id, t.name]));
  const rows = [...new Set(gun.ammo)].map((id) => byId.get(id)).filter((a) => a && a.kind === 'ammo').map((a) => {
    const ways = [
      ...a.buy.map((b) => ({ how: 'buy', from: b.trader, level: b.level, rub: b.rub, quest: b.task ? questName.get(b.task) || 'a quest' : '',
        open: !b.task && (traders[b.trader] || 1) >= b.level })),
      ...game.barters.filter((b) => b.out.id === a.id).map((b) => ({ how: 'barter', from: b.trader, level: b.level, rub: 0, quest: b.quest,
        open: !b.quest && (traders[b.trader] || 1) >= b.level })),
      ...game.crafts.filter((c) => c.out.id === a.id).map((c) => ({ how: 'craft', from: c.station, level: c.level, rub: 0, quest: c.quest,
        open: !c.quest && (hideout[c.station] || 0) >= c.level })),
    ].sort((x, y) => y.open - x.open || (x.how === 'buy' ? 0 : 1) - (y.how === 'buy' ? 0 : 1) || x.level - y.level || x.rub - y.rub);
    return { id: a.id, name: a.name, icon: a.icon, pen: a.pen, damage: a.damage, pellets: a.pellets, beats: beats(a.pen), have: have.get(a.id) || 0, ways,
      open: ways.some((w) => w.open && w.how === 'buy') };
  }).sort((a, b) => b.pen - a.pen || b.damage - a.damage);
  const pick = rows.find((r) => r.open);
  if (pick) pick.best = true;
  return rows;
}

module.exports = { guns, ammoFor, beats };
