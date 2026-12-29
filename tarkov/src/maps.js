// Which map gets the most of your open tasks done in one raid.

// Done in menus, not in a raid.
const MENU = new Set(['giveItem', 'giveQuestItem', 'buildWeapon', 'buildItem', 'traderLevel', 'traderStanding',
  'skill', 'playerLevel', 'taskStatus', 'hideoutStation', 'sellItem', 'dialogue', 'globalVariable']);
// Day/night and high level versions are the same place.
const VARIANTS = { 'night-factory': 'factory', 'ground-zero-21': 'ground-zero', 'ground-zero-tutorial': 'ground-zero', 'the-lab-dark': 'the-lab' };
const place = (id) => VARIANTS[id] || id;

// Tasks with a lot of kills or a lot of items rarely finish in one raid.
function effort(o) {
  const n = o.count || 1;
  if (o.type === 'shoot') return n;
  if (o.type === 'findItem') return n * 1.5;
  return 1;
}
const ONE_RAID = 8;

function rankMaps(tasks, maps, active, doneObjectives = []) {
  const on = new Set(active), done = new Set(doneObjectives);
  const mine = tasks.filter((t) => on.has(t.id));
  const names = new Map();
  for (const m of maps) { const p = place(m.id); if (!names.has(p) || p === m.id) names.set(p, m.name); }

  const out = [];
  for (const [id, name] of names) {
    const here = [];
    for (const t of mine) {
      const open = t.objectives.filter((o) => !o.optional && !done.has(o.id));
      const raid = open.filter((o) => !MENU.has(o.type));
      const spots = (o) => o.maps.map(place);
      const local = raid.filter((o) => spots(o).includes(id));
      const anywhere = raid.filter((o) => !o.maps.length);
      const elsewhere = raid.filter((o) => o.maps.length && !spots(o).includes(id));
      const doable = [...local, ...anywhere];
      if (!doable.length) continue;
      const load = doable.reduce((s, o) => s + effort(o), 0);
      here.push({
        id: t.id, name: t.name, trader: t.trader, load,
        finish: !elsewhere.length && load <= ONE_RAID,
        local: local.length,
        objectives: doable.map((o) => ({ id: o.id, text: o.text, count: o.count || 1, anywhere: !o.maps.length })),
        elsewhere: elsewhere.length,
        bring: doable.flatMap((o) => o.bring || []), keys: doable.flatMap((o) => o.keys || []),
      });
    }
    // Tasks you could do on any map do not make this map a better pick on their own.
    const tied = here.filter((t) => t.local);
    if (!tied.length) continue;
    const finish = tied.filter((t) => t.finish).length;
    const objectives = tied.reduce((s, t) => s + t.local, 0);
    here.sort((a, b) => !!b.local - !!a.local || b.finish - a.finish || a.load - b.load);
    const tally = new Map();
    for (const b of here.flatMap((t) => t.bring)) tally.set(b.name, (tally.get(b.name) || 0) + b.count);
    out.push({
      id, name, finish, tasks: tied.length, objectives,
      score: finish * 3 + (tied.length - finish) + objectives * 0.25,
      list: here,
      bring: [...tally].map(([n, count]) => ({ name: n, count })),
      keys: [...new Set(here.flatMap((t) => t.keys))],
    });
  }
  return out.sort((a, b) => b.score - a.score || b.objectives - a.objectives || a.name.localeCompare(b.name));
}

module.exports = { rankMaps, place, MENU };
