// Keeps the stash list in step with what the pictures show: adds what is new, removes what is no longer there.
const { similarity } = require('./match');

// The scroll bar's track on the right edge, as shares of the screen height.
const TOP = 0.0736, BOTTOM = 0.8694, TRACK = BOTTOM - TOP;
// Which part of the stash a picture shows, measured in screenfuls from the top.
function spanOf(bar) {
  if (!bar) return null;
  const len = bar[1] - bar[0];
  return { from: Math.max(0, (bar[0] - TOP) / len), to: Math.max(0, (bar[0] - TOP) / len) + 1, total: TRACK / len };
}
function coversAll(spans) {
  if (!spans.length) return false;
  let to = 0.04;
  for (const s of [...spans].sort((a, b) => a.from - b.from)) { if (s.from > to + 0.03) return false; to = Math.max(to, s.to); }
  return to >= Math.max(...spans.map((s) => s.total)) - 0.06;
}

// owned: [{ id, name, icon, count, sure, at: [{ p, v, n }] }]. at says where each was seen: p is 'stash', 'worn' or
// 'case:<title>', v is how far down the stash. Items added by hand have no place.
// found: one entry per cell { id, name, icon, count, sure, pic, y, place }, y as a share of the picture's height.
// pics: [{ bar, covered }]. seen: parts of the stash looked at earlier.
function applyReading(owned, found, pics, { seen = [], whole = false, lower = false } = {}) {
  const spans = pics.map((p) => spanOf(p.bar)), clear = spans.filter((s, i) => s && !pics[i].covered);
  const all = whole || coversAll(clear), known = all || coversAll([...seen, ...clear]);

  const list = owned.map((o) => {
    const at = []; let left = o.count;
    for (const a of o.at || []) { const n = Math.min(left, a.n); if (n > 0) at.push({ ...a, n }); left -= n; }
    return { ...o, at, loose: left };
  });
  const cases = new Set(found.map((f) => f.place).filter((p) => p.startsWith('case:')));
  const wornSeen = pics.some((p) => !p.covered) && found.some((f) => f.place === 'worn');
  const gone = (a) => (a.p === 'stash' ? all || clear.some((s) => a.v > s.from + 0.03 && a.v < s.to - 0.03)
    : a.p === 'worn' ? wornSeen || all : cases.has(a.p));
  for (const o of list) { o.at = o.at.filter((a) => !gone(a)); if (known) o.loose = 0; }

  const byId = new Map(list.map((o) => [o.id, o])), unplaced = new Map();
  for (const f of found) {
    let o = byId.get(f.id);
    if (!o) { o = { id: f.id, name: f.name, icon: f.icon, at: [], loose: 0 }; byId.set(f.id, o); list.push(o); }
    o.sure = f.sure; o.ok = true;
    const span = spans[f.pic] || (whole ? { from: f.pic } : null);
    if (f.place === 'stash' && !span) { unplaced.set(f.id, (unplaced.get(f.id) || 0) + f.count); continue; }
    const v = f.place === 'stash' ? span.from + Math.min(1, Math.max(0, (f.y - TOP) / TRACK)) : 0;
    // A cell at the edge of the last picture may already be on the list.
    if (f.place === 'stash') o.at = o.at.filter((a) => a.p !== 'stash' || a.now || Math.abs(a.v - v) > 0.1);
    o.at.push({ p: f.place, v: Math.round(v * 1000) / 1000, n: f.count, now: true });
    o.loose = Math.max(0, o.loose - f.count);
  }
  // No scroll bar in the picture: we know it is there, but not where.
  for (const [id, n] of unplaced) {
    const o = byId.get(id), placed = o.at.reduce((s, a) => s + a.n, 0);
    if (lower) { o.at = o.at.filter((a) => a.now); o.loose = n; } else o.loose = Math.max(o.loose, n - placed);
  }

  const next = list.map(({ at, loose, ...o }) => ({ ...o, count: loose + at.reduce((s, a) => s + a.n, 0), at: at.map(({ p, v, n }) => ({ p, v, n })) })).filter((o) => o.count > 0);
  const was = new Map(owned.map((o) => [o.id, o])), now = new Map(next.map((o) => [o.id, o]));
  const diff = (a, b) => [...a.values()].map((o) => ({ name: o.name, n: o.count - (b.get(o.id)?.count || 0) })).filter((x) => x.n > 0);
  return { owned: next, added: diff(now, was), removed: diff(was, now), all, spans: clear };
}

// Leaves out what is left over from before Auto looked, and has not been seen since. ok means it was seen, or you added it yourself.
function trusted(owned) {
  if (!owned.some((o) => o.at?.length)) return owned;
  return owned.map((o) => (o.ok ? o : { ...o, count: (o.at || []).reduce((s, a) => s + a.n, 0) })).filter((o) => o.count > 0);
}

// The same for quests. Quests leave the list only when the whole list of side quests was in view.
function applyTasks(active, finished, foundIds, unknown, tasks, whole) {
  const on = new Set(active), here = new Set(foundIds), name = new Map(tasks.map((t) => [t.id, t.name]));
  const added = [...here].filter((id) => !on.has(id));
  const removed = whole && here.size ? active.filter((id) => name.has(id) && !here.has(id) && !unknown.some((u) => similarity(u, name.get(id)) > 0.6)) : [];
  const off = new Set(removed);
  return { added, removed, active: [...active.filter((id) => !off.has(id)), ...added], finished: [...new Set([...finished.filter((id) => !here.has(id)), ...removed])] };
}

module.exports = { applyReading, trusted, applyTasks, spanOf, coversAll };
