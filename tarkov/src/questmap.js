// Where to go on one map: pins for your open quest steps, and the ways out.
const { FITS } = require('./map-fit');
const { place, MENU } = require('./maps');

function questMap(id, tasks, maps, active, doneSteps = []) {
  const parts = maps.filter((m) => place(m.id) === id);
  if (!parts.length) return null;
  const main = parts.find((m) => m.id === id) || parts[0], fit = FITS[id];
  const on = new Set(active), done = new Set(doneSteps), ids = new Set(parts.map((m) => m.id));

  let size, to, dots = [];
  if (fit) ({ size, to } = fit);
  else {
    // No drawing: loot and spawn spots show the shape of the place.
    const all = main.dots, xs = all.map((d) => d[0]), zs = all.map((d) => d[1]);
    const pad = 12, x1 = Math.max(...xs) + pad, z0 = Math.min(...zs) - pad;
    size = [x1 - Math.min(...xs) + pad, Math.max(...zs) - z0 + pad];
    to = (p) => [x1 - p.x, p.z - z0];
    dots = all.map(([x, z]) => to({ x, z }));
  }
  const inside = ([x, y]) => x > -size[0] * 0.05 && y > -size[1] * 0.05 && x < size[0] * 1.05 && y < size[1] * 1.05;
  // The same spot is often listed once per version of a map, or several times a step apart.
  const spread = (points, gap) => points.filter((p, i) => !points.slice(0, i).some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < gap));

  const steps = [], nowhere = [];
  for (const t of tasks) {
    if (!on.has(t.id)) continue;
    for (const o of t.objectives) {
      if (o.optional || done.has(o.id) || MENU.has(o.type)) continue;
      const spots = spread((o.spots || []).filter((s) => ids.has(s.map)).map((s) => to(s)).filter(inside), 6);
      const step = { id: o.id, quest: t.name, trader: t.trader, text: o.text, count: o.count || 1 };
      if (spots.length) steps.push({ ...step, n: steps.length + 1, spots: spots.slice(0, 40) });
      else if (o.maps.some((m) => ids.has(m))) nowhere.push(step);
    }
  }
  const exits = [];
  for (const m of parts) for (const e of m.exits) {
    const at = to(e);
    if (inside(at) && !exits.some((x) => x.name === e.name && x.who === e.who && Math.hypot(x.at[0] - at[0], x.at[1] - at[1]) < 15)) exits.push({ name: e.name, who: e.who, at });
  }
  return { id, name: main.name, image: fit?.image || '', size, dots, steps, nowhere, exits };
}

module.exports = { questMap };
