// Decides which pictures to keep while you scroll your stash.
const MAX_SHOTS = 12;
const QUIET = 7000;       // stop once there has been nothing new for this long
const LONGEST = 90000;
const CHANGED = 0.03, STILL = 0.015; // share of the picture that changed

// Counts changed spots, not brightness: one page of a dark stash is about as bright as the next.
function difference(a, b, by = 10) {
  let n = 0;
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > by) n++;
  return n / a.length;
}

// Give it a small grey copy of each frame. It answers with what to do with that frame.
function createScan(start) {
  let kept = null, last = null, keptAt = start, count = 0, dark = 0, frames = 0;
  return {
    add(grey, now) {
      frames++;
      if (grey.reduce((s, v) => s + v, 0) / grey.length < 3) dark++;
      const still = last && difference(grey, last) < STILL;
      last = grey;
      const fresh = !kept || difference(grey, kept) > CHANGED;
      // Wait for the scroll to settle, but do not wait forever if it never does.
      const keep = fresh && (!kept || still || now - keptAt > 1500);
      if (keep) { kept = grey; keptAt = now; count++; }
      return { keep, stop: count >= MAX_SHOTS || now - keptAt > QUIET || now - start > LONGEST };
    },
    // A game in exclusive fullscreen comes out black.
    allDark: () => frames > 0 && dark === frames,
  };
}

module.exports = { createScan, difference, MAX_SHOTS };
