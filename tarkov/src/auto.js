// Auto: decides, from what is on screen, which pictures to keep and when to have them read.
const { difference } = require('./scan');

const NEW = 0.003;   // share of the watched area that changed; one stash cell is about 0.7%
const STILL = 0.012;
const QUIET = 3000;  // nothing new for this long: you are done scrolling
const GONE = 1200;   // the screen was closed for this long
const REST = 15000;  // between readings while the same screen stays open
const MOST = 12;
// Only clear changes count as new, so the glow under the mouse does not.
const differs = (a, b) => a.length !== b.length || difference(a, b, 24) > NEW;
const samePlace = (a, b) => (!a || !b ? !a && !b : Math.abs(a[0] - b[0]) < 0.006);
const overlap = (a, b) => (!a || !b ? !a && !b : Math.min(a[1], b[1]) - Math.max(a[0], b[0]) > 0.5 * (a[1] - a[0]));

function createAuto() {
  let job = '', shots = [], last = null, keptAt = 0, goneAt = 0, readAt = -Infinity, nextId = 1, resting = null;
  const read = { stash: [], tasks: [] }; // What each part looked like when it was last read.
  const isNew = (s) => !read[job].some((r) => samePlace(r.bar, s.bar) && !differs(r.grey, s.grey));

  const finish = (now) => {
    const fresh = shots.filter(isNew), all = shots;
    shots = [];
    if (!fresh.length) return { drop: all.map((s) => s.id) };
    // Without a scroll bar there is no telling which part is which, so everything goes together.
    const send = job === 'stash' && fresh.every((s) => s.bar) ? fresh : all;
    read[job] = [...read[job].filter((r) => !send.some((s) => overlap(r.bar, s.bar))), ...send.map((s) => ({ grey: s.grey, bar: s.bar }))].slice(-30);
    readAt = now;
    return { read: { job, ids: send.map((s) => s.id) }, drop: all.filter((s) => !send.includes(s)).map((s) => s.id) };
  };

  return {
    // look comes from lookAt, grey is a small grey copy of the area to watch.
    // Answers with any of { keep: id } store this picture, { read: {...} } have these read, { drop: ids } forget these.
    add(look, grey, now) {
      if (look.screen !== job) {
        if (job) {
          goneAt = goneAt || now;
          if (now - goneAt < GONE) return {};
          const r = shots.length ? finish(now) : {};
          job = ''; goneAt = 0; last = null; resting = null;
          return r;
        }
        job = look.screen; keptAt = now; last = null;
      }
      goneAt = 0;
      if (!job) return {};
      const still = last && last.length === grey.length && difference(grey, last) < STILL, bar = look.bar || null;
      last = grey;
      // Still the view that was open at the last reading. If it changes now, the old look must not go along with the new one.
      if (resting && (!samePlace(resting.bar, bar) || differs(resting.grey, grey))) resting = null;
      const known = resting || shots.some((s) => samePlace(s.bar, bar) && !differs(s.grey, grey));
      if (!known && (still || now - keptAt > 1500)) {
        // A newer picture of the same part replaces the older one.
        const old = bar ? shots.filter((s) => samePlace(s.bar, bar)) : [];
        shots = shots.filter((s) => !old.includes(s));
        const id = `auto-${nextId++}`;
        shots.push({ id, grey, bar }); keptAt = now;
        return { keep: id, drop: old.map((s) => s.id) };
      }
      if (shots.length && ((now - keptAt > QUIET && now - readAt > REST) || shots.length >= MOST)) { const r = finish(now); keptAt = now; resting = { grey, bar }; return r; }
      return {};
    },
    busy: () => !!job,
    // The reading failed, so look at the same screen again next time.
    forget(which) { read[which] = []; },
  };
}

module.exports = { createAuto };
