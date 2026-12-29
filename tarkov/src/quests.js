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

const AHEAD = 2; // quests down a chain, and levels above yours

function questItems(tasks, active, { finished = [], done: doneSteps = [], level = 0 } = {}) {
  const byId = new Map(tasks.map((t) => [t.id, t])), on = new Set(active);
  const done = finishedTasks(tasks, active, finished), steps = new Set(doneSteps);
  // How many quests away one is, counting from what you are on or have finished.
  const away = (id, depth = 0) => {
    if (on.has(id) || done.has(id)) return 0;
    const t = byId.get(id);
    if (!t || !t.after.length || depth > AHEAD) return Infinity;
    return 1 + Math.max(...t.after.map((r) => away(r.id, depth + 1)));
  };
  // Many quests list no quest before them, only the level they open at.
  const opensSoon = (t) => level > 0 && !t.after.length && t.level >= level && t.level <= level + AHEAD;
  const groups = { now: new Map(), soon: new Map() };
  for (const t of tasks) {
    if (done.has(t.id)) continue;
    const group = on.has(t.id) ? groups.now : away(t.id) <= AHEAD || opensSoon(t) ? groups.soon : null;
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
