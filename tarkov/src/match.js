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
    const s0 = norm(it.shortName);
    // Long labels are cut off at the edge of the cell.
    const short = l && s0 === l ? 1 : l.length > 4 && s0.startsWith(l) ? 0.9 : similarity(label, it.shortName) * 0.75;
    const full = similarity(fullName, it.name);
    let s = short * 0.6 + full * 0.4;
    // The name printed on the item beats the reader's guess. The guess only settles names that several items share.
    if (short === 1 && l.length > 1) s = 0.9 + full * 0.09;
    else if (full === 1) s = Math.max(s, 0.85); // The full name says it all, even if the label was cut off.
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
