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
  assert.ok(Math.abs(top.bar[0] - 53 / 720) < 0.004 && Math.abs(end.bar[1] - 626 / 720) < 0.004);
});

test('still knows the stash on a dim or a bright screen', () => {
  for (const f of [0.6, 1.15]) assert.equal(lookAt(menu({ tab: gear }).map((v) => Math.min(255, v * f)), W, H).screen, 'stash');
});

const page = (n) => Array.from({ length: 2000 }, (_, i) => ((i * 7 + n * 31) % 97) * 2);
const stash = (from, to) => ({ screen: 'stash', bar: [from, to] });
// Shows each picture for two seconds, then closes the screen.
function play(auto, list, start = 0) {
  let now = start; const reads = [];
  const go = (look, grey, ms) => { for (let t = 0; t < ms; t += 350) { now += 350; const r = auto.add(look, grey, now); if (r.read) reads.push(r.read); } };
  for (const [look, grey] of list) go(look, grey, 2000);
  go({ screen: '' }, page(99), 3000);
  return { reads, now };
}

test('Auto reads a scroll once, and later only the part that changed', () => {
  const auto = createAuto(), top = stash(0.074, 0.35), mid = stash(0.34, 0.616), end = stash(0.593, 0.869);
  const a = play(auto, [[top, page(1)], [mid, page(2)], [end, page(3)]]);
  assert.deepEqual(a.reads.map((r) => r.ids.length), [3]);
  const b = play(auto, [[top, page(1)], [mid, page(2)], [end, page(3)]], a.now);
  assert.equal(b.reads.length, 0);
  const sold = page(2).map((v, i) => (i < 14 ? (v + 90) % 200 : v)); // One cell is different now.
  const c = play(auto, [[top, page(1)], [mid, sold], [end, page(3)]], b.now);
  assert.deepEqual(c.reads.map((r) => r.ids.length), [1]);
  // Back to how it first looked is a change too.
  assert.equal(play(auto, [[mid, page(2)]], c.now).reads.length, 1);
});

test('Auto does not mix the old look of a list with the new one', () => {
  const auto = createAuto(), look = { screen: 'tasks' }, reads = [];
  for (let t = 350; t < 60000; t += 350) { const r = auto.add(look, page(t < 25000 ? 1 : 2), t); if (r.read) reads.push(r.read.ids.length); }
  assert.deepEqual(reads, [1, 1]);
});

test('Auto looks again when the gear on your character changes, not when the character moves', () => {
  const auto = createAuto(), top = stash(0.074, 0.35), gear = new Array(113 * 87).fill(20);
  const put = (x0, x1, y0, y1, to = 45) => gear.map((v, i) => { const x = i % 113, y = Math.floor(i / 113); return x >= x0 && x < x1 && y >= y0 && y < y1 ? to : v; });
  const a = play(auto, [[{ ...top, gear }, page(1)]]);
  assert.equal(a.reads.length, 1);
  const b = play(auto, [[{ ...top, gear: put(20, 30, 20, 80, 32) }, page(1)]], a.now); // The dim figure behind the slots.
  assert.equal(b.reads.length, 0);
  const c = play(auto, [[{ ...top, gear: put(8, 32, 48, 57) }, page(1)]], b.now); // Another gun on the sling.
  assert.deepEqual(c.reads.map((r) => r.ids.length), [1]);
});
