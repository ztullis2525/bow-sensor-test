// Auto: decides, from what is on screen, which pictures to keep and when to have them read.
const { difference } = require('./scan');

const NEW = 0.02, STILL = 0.012;   // share of the watched area that changed
const QUIET = 5000;                // nothing new for this long: you are done scrolling
const GONE = 1500;                 // the screen was closed for this long
const REST = 45000;                // between readings while the same screen stays open
const MOST = 12;

function createAuto() {
  let job = '', shots = [], last = null, keptAt = 0, goneAt = 0, readAt = -Infinity, nextId = 1;
  const read = { stash: [], tasks: [] };
  const same = (grey, list) => list.some((g) => g.length === grey.length && difference(g, grey) <= NEW);

  // Did the pictures cover every part of the scroll bar's track, from top to bottom with no gap?
  const whole = () => {
    const bars = shots.map((s) => s.look).filter((l) => l.bar).sort((a, b) => a.bar[0] - b.bar[0]);
    if (!bars.length || !bars.some((l) => l.top) || !bars.some((l) => l.bottom)) return false;
    let to = bars[0].bar[1];
    for (const l of bars) { if (l.bar[0] > to + 0.01) return false; to = Math.max(to, l.bar[1]); }
    return true;
  };
  const finish = (now) => {
    const done = { job, ids: shots.map((s) => s.id), full: job === 'stash' && whole(), tab: shots[0]?.look.tab };
    const fresh = shots.some((s) => !same(s.grey, read[job]));
    if (fresh) { read[job] = [...read[job], ...shots.map((s) => s.grey)].slice(-30); readAt = now; }
    shots = [];
    return fresh ? { read: done } : { drop: done.ids };
  };

  return {
    // look comes from lookAt, grey is a small grey copy of the area to watch.
    // Answers { keep: id } to store this picture, { read: {...} } to have the stored ones read, { drop: ids } to forget some.
    add(look, grey, now) {
      if (look.screen !== job) {
        if (!job) { job = look.screen; keptAt = now; last = null; goneAt = 0; } else {
          goneAt = goneAt || now;
          if (now - goneAt < GONE) return {};
          const r = shots.length ? finish(now) : {};
          job = ''; goneAt = 0; last = null;
          return r;
        }
      }
      goneAt = 0;
      if (!job) return {};
      const still = last && last.length === grey.length && difference(grey, last) < STILL;
      last = grey;
      if (!same(grey, shots.map((s) => s.grey)) && (still || now - keptAt > 1500)) {
        // A newer picture of the same scroll position replaces the older one.
        const old = shots.filter((s) => s.look.bar && look.bar && Math.abs(s.look.bar[0] - look.bar[0]) < 0.004);
        shots = shots.filter((s) => !old.includes(s));
        const id = `auto-${nextId++}`;
        shots.push({ id, grey, look }); keptAt = now;
        return { keep: id, drop: old.map((s) => s.id) };
      }
      const wait = now - readAt > REST;
      if (shots.length && ((now - keptAt > QUIET && wait) || shots.length >= MOST)) { const r = finish(now); keptAt = now; return r; }
      return {};
    },
    busy: () => !!job,
    // The reading failed, so look at the same screen again next time.
    forget(which) { read[which] = []; },
  };
}

module.exports = { createAuto };
