const test = require('node:test');
const assert = require('node:assert');
const { lookAt } = require('../src/screens');
const { createAuto } = require('../src/auto');

const W = 1280, H = 720;
// Draws the parts of Tarkov's menu the app looks for.
function menu({ tab, money = true, bar } = {}) {
  const px = Buffer.alloc(W * H * 4, 30);
  const box = (x0, y0, x1, y1, v) => { for (let y = y0; y < y1; y++) for (let x = Math.round(x0); x < x1; x++) px.fill(v, (y * W + x) * 4, (y * W + x) * 4 + 4); };
  if (tab) for (let y = 7; y < 26; y++) box(tab[0], y, tab[1] + (y - 7) * 0.9, y + 1, 220);
  if (money) for (let x = 1085; x < 1265; x += 8) box(x, 35, x + 3, 45, 220);
  if (bar) box(1266, bar[0], 1270, bar[1], 200);
  return px;
}
const gear = [123, 237];

test('knows the stash from a raid, the task list and everything else', () => {
  assert.equal(lookAt(menu(), W, H).screen, '');
  assert.equal(lookAt(menu({ tab: gear }), W, H).screen, 'stash');
  assert.equal(lookAt(menu({ tab: gear, money: false }), W, H).screen, '', 'in a raid there is no money line');
  assert.equal(lookAt(menu({ tab: [590, 700], money: false }), W, H).screen, 'tasks');
  assert.equal(lookAt(menu({ tab: [245, 350] }), W, H).screen, '', 'the Health tab');
  assert.equal(lookAt(Buffer.alloc(W * H * 4, 230), W, H).screen, '', 'a bright picture');
  const top = lookAt(menu({ tab: gear, bar: [53, 176] }), W, H), end = lookAt(menu({ tab: gear, bar: [500, 626] }), W, H);
  assert.deepEqual([top.top, top.bottom, end.top, end.bottom], [true, false, false, true]);
});

const page = (n) => Array.from({ length: 200 }, (_, i) => ((i * 7 + n * 31) % 97) * 2);
const stash = (from, to) => ({ screen: 'stash', tab: 0.33, bar: [from, to], top: from < 0.08, bottom: to > 0.86 });
// Shows each picture for two seconds, then closes the screen.
function play(auto, list, start = 0) {
  let now = start; const reads = [], kept = [];
  const go = (look, grey, ms) => { for (let t = 0; t < ms; t += 350) { now += 350; const r = auto.add(look, grey, now); if (r.keep) kept.push(r.keep); if (r.read) reads.push(r.read); } };
  for (const [look, grey] of list) go(look, grey, 2000);
  go({ screen: '' }, page(99), 3000);
  return { reads, kept, now };
}

test('Auto reads a whole scroll once, and not again when nothing changed', () => {
  const auto = createAuto(), scroll = [[stash(0.075, 0.35), page(1)], [stash(0.34, 0.62), page(2)], [stash(0.6, 0.87), page(3)]];
  const a = play(auto, scroll);
  assert.equal(a.reads.length, 1); assert.equal(a.reads[0].full, true); assert.equal(a.reads[0].ids.length, 3);
  const b = play(auto, scroll, a.now);
  assert.equal(b.reads.length, 0);
  const c = play(auto, [[stash(0.075, 0.35), page(7)]], b.now);
  assert.equal(c.reads.length, 1); assert.equal(c.reads[0].full, false, 'only the top was seen');
});

test('Auto does not call it the whole stash when a part was skipped', () => {
  const r = play(createAuto(), [[stash(0.075, 0.35), page(1)], [stash(0.6, 0.87), page(3)]]);
  assert.equal(r.reads[0].full, false);
});
