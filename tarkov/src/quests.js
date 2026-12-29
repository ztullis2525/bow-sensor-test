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

function questItems(tasks, active, marked = [], doneSteps = []) {
  const on = new Set(active), done = finishedTasks(tasks, active, marked), steps = new Set(doneSteps);
  const groups = { now: new Map(), soon: new Map(), later: new Map() };
  for (const t of tasks) {
    if (done.has(t.id)) continue;
    // Many quests list nothing before them. That says nothing about when they come, so they are not "next".
    const next = t.after.length > 0 && t.after.every((r) => done.has(r.id) || on.has(r.id));
    const group = groups[on.has(t.id) ? 'now' : next ? 'soon' : 'later'];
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
