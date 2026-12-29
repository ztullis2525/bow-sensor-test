// Tells from a picture of the screen whether Tarkov's stash or task list is open. Nothing leaves the PC for this.
// All sizes are shares of the screen height, because the game anchors its menus to the edges and scales by height.

// px is raw BGRA. Returns { screen: 'stash' | 'tasks' | '', tab, top, bottom }.
function lookAt(px, width, height) {
  const at = (f) => Math.round(f * height);
  const grey = (x, y) => { const i = (y * width + x) * 4; return (px[i] + px[i + 1] + px[i + 2]) / 3; };
  const none = { screen: '', tab: 0, top: false, bottom: false };

  // The open tab is the one light label in the bar along the top. Longest light stretch in that row:
  const light = (y) => {
    let best = { from: 0, to: 0 }, from = -1;
    const end = Math.min(width, at(1.32));
    for (let x = 0; x <= end; x++) {
      if (x < end && grey(x, y) > 140) { if (from < 0) from = x; }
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
  for (let y = at(0.046); y < at(0.066); y++) for (let x = width - at(0.27); x < width - at(0.01); x++) { n++; if (grey(x, y) > 135) ink++; }
  if (ink / n < 0.04 || ink / n > 0.5) return none;

  // The scroll bar on the right edge says how far down you are.
  let bar = null;
  for (let x = width - at(0.026); x < width - at(0.006); x++) {
    let from = -1;
    for (let y = at(0.06); y <= at(0.9); y++) {
      if (y < at(0.9) && grey(x, y) > 130) { if (from < 0) from = y; }
      else if (from >= 0) { if (!bar || y - from > bar.to - bar.from) bar = { from, to: y }; from = -1; }
    }
  }
  if (bar && bar.to - bar.from < at(0.05)) bar = null;
  return { screen: 'stash', tab, top: !!bar && bar.from < at(0.08), bottom: !!bar && bar.to > at(0.86), bar: bar && [bar.from / height, bar.to / height] };
}

module.exports = { lookAt };
