// Tells from a picture of the screen whether Tarkov's stash or task list is open. Nothing leaves the PC for this.
// All sizes are shares of the screen height, because the game anchors its menus to the edges and scales by height.

// px is raw BGRA. Returns { screen: 'stash' | 'tasks' | '', tab, top, bottom }.
function lookAt(px, width, height) {
  // Screens differ in brightness, so a few cut-offs between light and dark are tried.
  for (const cut of [140, 175, 110, 85]) { const r = lookWith(px, width, height, cut); if (r.screen) return r; }
  return { screen: '', tab: 0 };
}

function lookWith(px, width, height, cut) {
  const at = (f) => Math.round(f * height);
  const grey = (x, y) => { const i = (y * width + x) * 4; return (px[i] + px[i + 1] + px[i + 2]) / 3; };
  const none = { screen: '', tab: 0 };

  // The open tab is the one light label in the bar along the top. Longest light stretch in that row:
  const light = (y) => {
    let best = { from: 0, to: 0 }, from = -1;
    const end = Math.min(width, at(1.32));
    for (let x = 0; x <= end; x++) {
      if (x < end && grey(x, y) > cut) { if (from < 0) from = x; }
      else if (from >= 0) { if (x - from > best.to - best.from) best = { from, to: x }; from = -1; }
    }
    return best;
  };
  // Its right side slants outward, so the row under the letters reaches a little further than the row above them.
  const above = light(at(0.0115)), long = (r) => r.to - r.from > at(0.045) && r.to - r.from < at(0.2);
  if (!long(above)) return none;
  const slant = [0.0285, 0.03, 0.0315, 0.033].some((f) => {
    const under = light(at(f)), out = under.to - above.to;
    return long(under) && out >= at(0.007) && out <= at(0.032);
  });
  if (!slant) return none;
  const tab = above.to / height;
  if (tab > 0.75) return { ...none, screen: 'tasks', tab };
  if (tab < 0.22 || tab > 0.37) return none;

  // Your money is written under BACK only when the stash is open, not in a raid.
  let ink = 0, n = 0;
  for (let y = at(0.046); y < at(0.066); y++) for (let x = width - at(0.27); x < width - at(0.01); x++) { n++; if (grey(x, y) > cut - 5) ink++; }
  if (ink / n < 0.04 || ink / n > 0.5) return none;

  return { screen: 'stash', tab, bar: scrollBar(px, width, height) };
}

// The light handle on the right edge says how far down the stash you are. Returns [top, bottom] or null.
function scrollBar(px, width, height) {
  const at = (f) => Math.round(f * height);
  const grey = (x, y) => { const i = (y * width + x) * 4; return (px[i] + px[i + 1] + px[i + 2]) / 3; };
  for (const cut of [130, 100, 75]) {
    const runs = [];
    for (let x = width - at(0.021); x <= width - at(0.012); x++) {
      let best = null, from = -1;
      for (let y = at(0.065); y <= at(0.885); y++) {
        if (y < at(0.885) && grey(x, y) > cut) { if (from < 0) from = y; }
        else if (from >= 0) { if (!best || y - from > best[1] - best[0]) best = [from, y]; from = -1; }
      }
      if (best && best[1] - best[0] > at(0.05)) runs.push(best);
    }
    // The handle is a few pixels wide with straight ends.
    const bar = runs.find((r, i) => i && Math.abs(r[0] - runs[i - 1][0]) < 3 && Math.abs(r[1] - runs[i - 1][1]) < 3);
    if (bar) return [bar[0] / height, bar[1] / height];
  }
  return null;
}

// Where the gear on your character is shown, as [x, y, width, height] in shares of the screen height.
const SLOTS = [[0.06, 0.155, 0.118, 0.117], [0.23, 0.155, 0.118, 0.117], [0.402, 0.155, 0.117, 0.117], [0.23, 0.31, 0.118, 0.117], [0.402, 0.31, 0.117, 0.117],
  [0.06, 0.465, 0.288, 0.117], [0.06, 0.62, 0.288, 0.117], [0.402, 0.465, 0.117, 0.117]];
const PACK = [0.607, 0.14, 0.51, 0.72]; // rig, pockets, backpack and pouch
const GEAR = { width: 113, height: 87 }; // The picture to compare has one dot per 0.01 of the screen height.
// Did the gear change? Your character moves behind the slots, so small changes do not count.
// On real pictures the same gear differs by up to 0.05 of a slot, and two dark guns by 0.11.
function gearChanged(a, b) {
  if (!a || !b) return !!b;
  const part = ([x, y, w, h]) => {
    let n = 0, all = 0;
    for (let j = Math.round(y * 100); j < Math.round((y + h) * 100); j++) for (let i = Math.round(x * 100); i < Math.round((x + w) * 100); i++) {
      all++; if (Math.abs(a[j * GEAR.width + i] - b[j * GEAR.width + i]) > 16) n++;
    }
    return n / all;
  };
  return SLOTS.some((s) => part(s) > 0.07) || part(PACK) > 0.004;
}

// Is this the same menu bar as one seen before? Both are small grey copies of the top of the screen.
function sameStrip(a, b) {
  if (a.length !== b.length) return false;
  let n = 0;
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 26) n++;
  return n / a.length < 0.04; // Real screens with another tab open differ by 0.07 to 0.3.
}

module.exports = { lookAt, scrollBar, sameStrip, gearChanged, GEAR };
