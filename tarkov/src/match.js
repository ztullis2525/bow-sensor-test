// Turns the names read off a screenshot into real items or tasks.
const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '');

function bigrams(s) {
  const m = new Map();
  for (let i = 0; i < s.length - 1; i++) { const g = s.slice(i, i + 2); m.set(g, (m.get(g) || 0) + 1); }
  return m;
}
function similarity(a, b) {
  a = norm(a); b = norm(b);
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const A = bigrams(a), B = bigrams(b);
  let hit = 0;
  for (const [g, n] of A) hit += Math.min(n, B.get(g) || 0);
  return (2 * hit) / (a.length + b.length - 2);
}

// label = the short name printed in the grid, fullName = the reader's guess at the full name.
function matchItem({ label, fullName, kind }, items) {
  let best = null, score = 0;
  const l = norm(label);
  for (const it of items) {
    const short = l && norm(it.shortName) === l ? 1 : similarity(label, it.shortName) * 0.75;
    const full = similarity(fullName, it.name);
    let s = short * 0.6 + full * 0.4;
    if (kind && it.kind === kind) s += 0.1;
    if (s > score) { score = s; best = it; }
  }
  return score >= 0.6 ? { item: best, sure: score >= 0.8 } : null;
}

function matchTask(name, tasks) {
  let best = null, score = 0;
  for (const t of tasks) {
    const s = similarity(name, t.name);
    if (s > score) { score = s; best = t; }
  }
  // "Part 1" and "Part 2" look almost the same, so the numbers must agree.
  const nums = (s) => (String(s).match(/\d+/g) || []).join();
  return score >= 0.8 && nums(name) === nums(best.name) ? best : null;
}

module.exports = { matchItem, matchTask, similarity, norm };
