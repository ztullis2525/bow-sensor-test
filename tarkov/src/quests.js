// Works out which quests are behind you, which come next, and which items they still need.

// Being on a quest means everything it required is done.
function finishedTasks(tasks, active, marked = []) {
  const byId = new Map(tasks.map((t) => [t.id, t])), on = new Set(active), done = new Set();
  const walk = (id) => { for (const r of byId.get(id)?.after || []) if (r.done && !done.has(r.id)) { done.add(r.id); walk(r.id); } };
  for (const id of marked) if (!done.has(id)) { done.add(id); walk(id); }
  for (const id of active) walk(id);
  for (const id of on) done.delete(id);
  return done;
}

const AHEAD = 2; // how many quests down the line to hold items for

function questItems(tasks, active, { finished = [], done: doneSteps = [], traders = {} } = {}) {
  const byId = new Map(tasks.map((t) => [t.id, t])), on = new Set(active);
  const done = finishedTasks(tasks, active, finished), steps = new Set(doneSteps);
  const mine = (t) => traders[t.trader] || 1;
  const tier = (t) => `${t.trader} ${t.traderLevel}`;
  const progress = new Map();
  for (const t of tasks) if (t.traderLevel && (on.has(t.id) || done.has(t.id))) progress.set(tier(t), (progress.get(tier(t)) || 0) + 1);

  // How many quests away one is, counting from what you are on or have finished.
  const away = (id, depth = 0) => {
    if (on.has(id) || done.has(id)) return 0;
    const t = byId.get(id);
    if (!t || depth > AHEAD || t.traderLevel > mine(t)) return Infinity;
    if (t.after.length) return 1 + Math.max(0, (t.any ? Math.min : Math.max)(...t.after.map((r) => away(r.id, depth + 1))));
    // No quest before it: it opens at a trader level, after so many of that level's quests.
    // Ones from levels you have passed are on your list already, or done.
    if (!t.traderLevel || t.traderLevel < mine(t)) return Infinity;
    return Math.max(1, t.traderQuests - (progress.get(tier(t)) || 0));
  };
  const groups = { now: new Map(), soon: new Map() };
  for (const t of tasks) {
    if (done.has(t.id)) continue;
    const group = on.has(t.id) ? groups.now : away(t.id) <= AHEAD ? groups.soon : null;
    if (!group) continue;
    for (const o of t.objectives) {
      // "Any medicine" style steps name dozens of items, so they are left out.
      if (o.optional || steps.has(o.id) || !o.needs.length || o.needs.length > 6) continue;
      for (const id of o.needs) {
        const n = group.get(id) || { count: 0, found: false, tasks: [] };
        n.count += o.count; n.found ||= !!o.found;
        if (!n.tasks.some((x) => x.id === t.id)) n.tasks.push({ id: t.id, name: t.name });
        group.set(id, n);
      }
    }
  }
  return groups;
}

module.exports = { finishedTasks, questItems };
