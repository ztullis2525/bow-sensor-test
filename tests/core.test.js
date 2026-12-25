import test from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../range/core.js';
import { SPOTS as REAL } from '../range/spots.js';
import { HERD } from '../range/herd.js';
import { readFileSync } from 'node:fs';
import * as T from '../range/sight.js';

const fly = (yards, rise, sight, up = [0, 1, 0], speed = 85) => {
  const los = yards * K.YD, tgt = [0, rise, -Math.sqrt(los * los - rise * rise)];
  const a = K.launchArrow([0, 0, 0], tgt, up, K.sightElevation(sight, speed), speed);
  while (a.p[2] > tgt[2]) { a.prev = a.p; K.stepArrow(a, K.STEP); }
  const t = (tgt[2] - a.prev[2]) / (a.p[2] - a.prev[2]);
  return [a.prev[0] + (a.p[0] - a.prev[0]) * t, a.prev[1] + (a.p[1] - a.prev[1]) * t - rise];
};

test('arrow hits the dot at the distance the sight is set for', () => {
  for (const y of [15, 20, 40, 70, 100]) { const [x, h] = fly(y, 0, y); assert.ok(Math.hypot(x, h) < 0.004, `${y} yd: ${h}`); }
});
test('wrong sight setting misses the right way', () => {
  assert.ok(fly(50, 0, 40)[1] < -0.2); assert.ok(fly(30, 0, 40)[1] > 0.1);
});
test('slope-corrected distance works uphill and down', () => {
  for (const r of [25, -25]) { const h = fly(80, r, K.shootFor(80, r))[1]; assert.ok(Math.abs(h) < 0.12, `rise ${r}: ${h}`); }
});
test('every target on every course: a perfect hold lands within 5 mm, however steep', () => {
  for (const id in K.COURSES) for (const s of K.makeCourse(id, 10, 7)) for (const speed of [70, 88]) {
    const eye = [0, 1.6, 0], t = [0, s.rise + 1, -s.run], y = K.shootExact(eye, t, speed), a = K.launchArrow(eye, K.sub(t, eye), [0, 1, 0], K.sightElevation(y, speed), speed); let q;
    do { q = a.p; K.stepArrow(a, K.STEP); } while (a.p[2] > t[2]);
    const k = (q[2] - t[2]) / (q[2] - a.p[2]), h = q[1] + (a.p[1] - q[1]) * k; assert.ok(Math.abs(h - t[1]) < 0.005, `${id} ${s.yards} yd missed by ${((h - t[1]) * 1000).toFixed(1)} mm`);
  }
});
test('canting the bow right sends the arrow right', () => assert.ok(fly(60, 0, 60, [0.2, 1, 0])[0] > 0.1));

test('indoor rings and line cutters', () => {
  const [sx, sy] = K.SPOTS[0], at = d => K.scoreIndoor(sx + d, sy);
  assert.deepEqual([at(0).score, at(0).x], [10, true]);
  assert.deepEqual([at(0.018).score, at(0.018).x], [10, false]);
  assert.equal(at(0.0245).score, 10); assert.equal(at(0.0248).score, 9);
  assert.equal(at(0.09).score, 6); assert.equal(K.scoreIndoor(0.5, 0.5).score, 0);
});
test('two arrows in one spot: the higher one is lost', () => {
  const r = K.scoreEnd([{ spot: 0, score: 10, x: true }, { spot: 0, score: 8, x: false }, { spot: 1, score: 9, x: false }]);
  assert.equal(r.total, 17); assert.equal(r.xs, 0);
});
test('animal scoring', () => {
  const v = { x: 0, y: 0, r12: 0.02, r10: 0.08, r8: 0.14 };
  assert.deepEqual([0, 0.05, 0.12, 0.3].map(x => K.scoreAnimal(v, x, 0)), [12, 10, 8, 5]);
});

const hold = t => ({ yaw: 0.004 * Math.sin(t * 5), pitch: 0.003 * Math.sin(t * 7), acc: 0.4 });
const release = (t, t0, m) => t > t0 ? { ...m, acc: 60 * Math.exp(-(t - t0) * 30), pitch: m.pitch - 0.2 * Math.min(1, (t - t0) * 20) } : m;
function run(motion, { hz = 60, secs = 4, onTarget = true } = {}) {
  const d = new K.ReleaseDetector(25), hits = [];
  for (let i = 0; i < secs * hz; i++) {
    const t = i / hz, m = motion(t);
    const h = d.push({ t, acc: m.acc, dir: K.norm([Math.sin(m.yaw || 0), Math.sin(m.pitch || 0), -1]), up: [0, 1, 0], onTarget });
    if (h) hits.push({ t, ...h });
  }
  return hits;
}
for (const hz of [50, 60, 100]) test(`release fires once, with the aim from before the jolt (${hz} Hz)`, () => {
  const h = run(t => release(t, 2, hold(t)), { hz });
  assert.equal(h.length, 1); assert.ok(h[0].t < 2.05); assert.ok(Math.abs(h[0].dir[1] - 0.003 * Math.sin(1.93 * 7)) < 0.002);
});
test('holding, a gentle let-down and swinging the bow about do not fire', () => {
  assert.equal(run(hold).length, 0);
  assert.equal(run(t => t > 2 ? { ...hold(t), acc: 12, pitch: -0.5 * (t - 2) } : hold(t)).length, 0);
  assert.equal(run(t => ({ yaw: Math.sin(t * 6), acc: 20 + 20 * Math.sin(t * 9) })).length, 0);
});
test('a jolt while pointing away from the target does not fire', () => assert.equal(run(t => release(t, 2, hold(t)), { onTarget: false }).length, 0));

test('phone angles: upright phone looks level, tilts the right way', () => {
  const near = (a, b) => assert.ok(Math.hypot(...K.sub(a, b)) < 1e-9, `${a} vs ${b}`);
  const back = q => K.qrot(q, [0, 0, -1]), top = q => K.qrot(q, [0, 1, 0]);
  near(back(K.phoneQuat(0, 90, 0)), [0, 0, -1]); near(top(K.phoneQuat(0, 90, 0)), [0, 1, 0]);
  near(back(K.phoneQuat(0, 0, 0)), [0, -1, 0]);              // flat on a table: camera faces the floor
  near(back(K.phoneQuat(90, 90, 0)), [-1, 0, 0]);            // turned a quarter left
  assert.ok(back(K.phoneQuat(0, 100, 0))[1] > 0.1);          // leaned back: aims up
});
for (const still of [false, true]) test(`aim moves smoothly despite rounded phone angles (${still ? 'dead still after moving' : 'swaying'})`, () => {
  const f = new K.AimFusion(), r1 = v => Math.round(v * 10) / 10, dt = 1 / 60, errs = [];
  const at = t => { if (still) t = Math.min(t, 2.03); return [20 + 1.1 * Math.sin(t * 2), 88 + 0.7 * Math.sin(t * 3.1), 3 + 0.4 * Math.sin(t)]; };
  for (let i = 0; i < 900; i++) {
    const t = i * dt, now = K.phoneQuat(...at(t)); f.angles(...at(t).map(r1));
    f.step(i ? K.qdelta(K.phoneQuat(...at(t - dt)), now).map(v => r1(v / dt * 57.29578)) : null, dt);
    if (t > 3) errs.push(K.sub(K.qrot(f.q, [0, 0, -1]), K.qrot(now, [0, 0, -1])).map(v => v * 57.29578));
  }
  const creep = Math.max(...errs.slice(15).map((e, i) => K.len(K.sub(e, errs[i])))), off = Math.max(...errs.map(K.len));
  assert.ok(creep < 0.015 && off < 0.12 && f.useGyro, `false movement in a quarter second ${creep}, offset ${off}`);
});
test('a phone with odd gyroscope axes falls back to its angles', () => {
  const f = new K.AimFusion(), at = t => [40 * Math.sin(t * 2), 90 + 20 * Math.sin(t * 3), 0], dt = 1 / 60;
  for (let i = 1; i < 900; i++) { const now = K.phoneQuat(...at(i * dt)); f.angles(...at(i * dt)); const r = K.qdelta(K.phoneQuat(...at((i - 1) * dt)), now).map(v => -v / dt * 57.3); f.step(r, dt); }
  assert.equal(f.useGyro, false);
});
test('course: distances in range and a clear shot to every target', () => {
  for (const id in K.COURSES) for (const s of K.makeCourse(id, 25, 42)) {
    const c = K.COURSES[id]; assert.ok(s.yards >= c.min && s.yards <= c.max);
    assert.ok(Math.abs(K.groundHeight(s, 0, 0)) < 1e-9); assert.ok(Math.abs(K.groundHeight(s, 0, -s.run) - s.rise) < 1e-6);
    for (let u = 0.02; u < 0.98; u += 0.02) for (const x of [-1, 0, 1]) assert.ok(K.groundHeight(s, x * u, -u * s.run) < 1.3 + (s.rise + 0.4 - 1.3) * u, `${id} blocked`);
  }
});

const NOV = a => a === 'steel' || a === 'bomb';
test('courses: every target and shot fits its place, at a fair distance', () => {
  for (const id in K.COURSES) for (const count of [5, 10, 25]) for (let seed = 1; seed < 40; seed++) {
    const c = K.COURSES[id], l = K.makeCourse(id, count, seed); assert.equal(l.length, count);
    l.forEach((s, i) => {
      const spot = c.tour?.[i % c.tour.length] ?? { look: id, cast: c.cast, scenes: c.scenes ?? Object.keys(K.SCENES), spots: c.spots }, S = REAL[s.look]; assert.ok(spot.spots.includes(s.look)); assert.equal(s.drawn, spot.look); assert.ok(s.yards >= S.min && s.yards <= S.max, `${id}: ${s.look} at ${s.yards}`); assert.ok(K.SCENES[s.scene] && s.name && s.yards >= c.min && s.yards <= c.max);
      assert.ok(spot.scenes.includes(s.scene), `${id}: ${s.scene} in ${s.look}`); if (NOV(s.animal)) return;
      assert.ok(spot.cast.includes(s.animal), `${id}: ${s.animal} in ${s.look}`); if (!c.trail && i < count - 1) assert.ok(K.fair(s.animal, s.yards), `${id}: ${s.animal} at ${s.yards}`); if (i) assert.notEqual(s.animal, l[i - 1].animal); });
    assert.ok(l.at(-1).yards >= Math.min(c.max, REAL[l.at(-1).look].max) * 0.8); if (c.trail) { assert.equal(l.at(-1).yards, 101); assert.equal(l[2].yards, count > 3 ? 88 : 0); }
  }
});
test('courses: the same ground every round, with new targets and distances', () => {
  for (const id in K.COURSES) { const a = K.makeCourse(id, 10, 1); assert.deepEqual(a, K.makeCourse(id, 10, 1)); let animals = 0, yards = 0;
    for (let seed = 2; seed < 22; seed++) K.makeCourse(id, 10, seed).forEach((s, i) => { const o = a[i]; assert.deepEqual([s.scene, s.look, s.seed], [o.scene, o.look, o.seed]); animals += s.animal !== o.animal; yards += s.yards !== o.yards; });
    assert.ok(animals > 200 * 0.55 && yards > 200 * 0.7, `${id}: ${animals} ${yards}`); }
});
test('foam targets: every one has its three pictures, and rings of a sensible size on a life-size animal', () => {
  const ids = Object.keys(HERD); assert.ok(ids.length >= 50, `${ids.length} targets`);
  for (const id of ids) { const a = HERD[id]; for (const x of ['', '_n', '_g']) assert.equal(readFileSync(new URL(`../range/foam/${id}${x}.webp`, import.meta.url)).toString('latin1', 8, 12), 'WEBP');
    assert.ok(a.h < 6.2 && a.h >= (a.kind === 'l' ? 0.1 : a.size * 0.8), `${id} is ${a.h} m`); assert.ok(a.v[0] > 0.1 && a.v[0] < 0.9 && a.v[1] > 0.15 && a.v[1] < 0.9); assert.ok(a.r * 2 < a.h); }
  for (const id in K.COURSES) for (const a of [...K.COURSES[id].cast]) assert.ok(HERD[a], `${id}: no ${a}`);
});
test('steel target: outside the hole scores nothing', () => { const v = { x: 0, y: 1, r12: 0.02, r10: 0.05, r8: 0.08, out: 0 }; assert.equal(K.scoreAnimal(v, 0, 1), 12); assert.equal(K.scoreAnimal(v, 0.3, 1), 0); });
test('every pin hits dead on at its own distance, in every layout', () => {
  for (const pins in T.PINS) for (const speed of [67, 85, 97.5]) for (const lens of [1, 2, 4]) for (const view of [0.5, 1]) {
    const c = { ...T.SIGHT_DEFAULT, pins, lens }, s = T.sightInfo(c, speed, view);
    s.yards.forEach((y, i) => { // tilt the bow so pin i covers a target level with the eye
      const up = -Math.atan(s.offsets[i] / s.scale * Math.tan(s.half)), a = T.launchFrom(s, s.last, speed, [0, 0, 0], [0, Math.sin(up), -Math.cos(up)], [0, 1, 0], y, false); let q;
      while (-a.p[2] < y * K.YD) { q = a.p; K.stepArrow(a, K.STEP); }
      const f = (y * K.YD + q[2]) / (q[2] - a.p[2]), h = q[1] + (a.p[1] - q[1]) * f; assert.ok(Math.abs(h) < 0.0035, `${pins} ${y} yd: ${h}`); assert.ok(Math.abs(s.offsets[i]) < 0.6);
    });
    assert.ok(s.offsets.every((o, i) => !i || o < s.offsets[i - 1]), 'longer pins sit lower');
  }
});
test('indoor: the top pin can be set to 20 yards', () => {
  const s = T.sightInfo({ ...T.SIGHT_DEFAULT, pins: 'h3', top: 30 }, 85), d = T.dialForTop(s, 20, 85);
  assert.ok(Math.abs(T.launchElevation(s, d, 85) - s.mid + s.elev[0] - K.sightElevation(20, 85)) < 1e-5);
});
test('auto sight names the right pin', () => {
  const s = T.sightInfo({ ...T.SIGHT_DEFAULT, pins: 'h3' }, 85);
  assert.equal(T.autoDial(s, 30).tip, 'Use your 30 pin'); assert.equal(T.autoDial(s, 35).tip, 'Between 30 and 40 pins'); assert.deepEqual(T.autoDial(s, 62), { dial: 62, tip: 'Bottom pin, set to 62' });
});

test('tilted bow: arrow still lands where the pin points, within 3 mm; realistic mode drifts to the low side', () => {
  for (const pins in T.PINS) for (const view of [0.4, 1]) for (const deg of [-20, -5, 0, 5, 20]) {
    const s = T.sightInfo({ ...T.SIGHT_DEFAULT, pins }, 85, view), t = deg / 57.29578;
    s.yards.forEach((y, i) => {
      const up = [Math.sin(t), Math.cos(t), 0], D = y * K.YD, low = T.pinLow(s, i);      // put pin i on a point straight ahead
      const axis = K.norm([Math.tan(low) * up[0], Math.tan(low) * up[1], -1]), u = K.norm(K.add(up, axis, -K.dot(up, axis)));
      const land = real => { const a = T.launchFrom(s, s.last, 85, [0, 0, 0], axis, u, y, real); let q; while (-a.p[2] < D) { q = a.p; K.stepArrow(a, K.STEP); } const f = (D + q[2]) / (q[2] - a.p[2]); return [q[0] + (a.p[0] - q[0]) * f, q[1] + (a.p[1] - q[1]) * f]; };
      const [x, h] = land(false); assert.ok(Math.hypot(x, h) < 0.003, `${pins} ${y} yd at ${deg}: ${x}, ${h}`);
      if (deg) assert.ok(Math.sign(land(true)[0]) === Math.sign(deg));
    });
  }
});

test('target pictures can be read when the web host passes them on from another address, and nothing waits for ever', () => {
  const s = readFileSync(new URL('../range/animals.js', import.meta.url), 'utf8');
  assert.ok(s.indexOf("im.crossOrigin = 'anonymous'") > 0 && s.indexOf("im.crossOrigin = 'anonymous'") < s.indexOf('im.src ='), 'crossOrigin must be set before src');
  assert.match(s, /Promise\.race\(\[first, wait\(6000\)\]\)/);
});

test('sight: every rendered part is there', () => {
  for (const n of ['body_slim', 'body_hunter', 'body_target', 'ring', 'coil', 'level', 'post', 'arm']) assert.ok(readFileSync(new URL(`../range/sight/${n}.webp`, import.meta.url)).length > 1000, n);
});
test('photographed places: pictures there, light measured, ground rising into view, shots within the lane', () => {
  for (const k of new Set(Object.values(K.COURSES).flatMap(c => c.spots ?? c.tour.flatMap(t => t.spots)))) { const p = REAL[k]; for (const x of ['', '_b', '_c']) assert.equal(readFileSync(new URL(`../range/photo/${k}${x}.webp`, import.meta.url)).toString('latin1', 8, 12), 'WEBP');
    assert.ok(p.sun[1] >= 0 && p.up[1] > 0.1 && Math.abs(Math.hypot(...p.at) - 1) < 0.01); p.lane.forEach((q, i) => i && assert.ok(q[0] > p.lane[i - 1][0] && q[1] > p.lane[i - 1][1], k));
    let last = -99; for (let r = 1; r < p.max * K.YD; r++) { const el = Math.atan2(K.laneHeight(p, r) - 1.6, r); assert.ok(el >= last - 1e-9, `${k}: hidden ground at ${r} m`); last = el; } }
});
test('every course has its scenery painted beforehand', () => {
  for (const n of ['trees', 'plants', ...new Set(Object.keys(K.COURSES).flatMap(id => K.makeCourse(id, 25, 1).map(s => s.drawn)))]) assert.ok(readFileSync(new URL(`../range/scenery/${n}.webp`, import.meta.url)).length > 20000, n);
});

test('one novelty shot for every ten targets, never more', () => {
  for (const [id, c] of Object.entries(K.COURSES)) for (const [n, want] of [[5, 0], [10, 1], [25, 2]]) assert.equal(K.makeCourse(id, n, 3).filter(s => s.animal === 'steel' || s.animal === 'bomb').length, c.trail ? 0 : want, `${id} ${n}`);
});
test('slider sights: every pin sits inside the cartridge opening, at any arrow speed', () => {
  for (const [housing, k] of Object.entries(T.PRESETS)) for (const p of [k.bow]) for (const pins of k.pins) for (const fps of [220, 280, 320]) for (const gap of [5, 10]) {
    const c = { ...T.SIGHT_DEFAULT, ...p, dia: T.kitWidth(housing, pins), pins, gap }, s = T.sightInfo(c, fps * 0.3048);
    assert.ok(c.colors.length >= s.n && T.RINGS[c.ring] && T.PIN_SIZES.includes(c.size)); for (const o of s.offsets) assert.ok(Math.abs(o) < 0.6, `${housing} ${pins} ${fps} ${gap}: ${o}`);
  }
});
test('slider sights: an arrow goes where the pin for that distance points', () => {
  for (const [housing, k] of Object.entries(T.PRESETS)) for (const p of [k.bow]) for (const pins of k.pins) for (const yards of [20, 40, 60]) for (const view of [0.4, 1]) {
    const speed = 85, s = T.sightInfo({ ...T.SIGHT_DEFAULT, ...p, dia: T.kitWidth(housing, pins), pins }, speed, view), k = s.yards.indexOf(yards), i = k < 0 ? s.n - 1 : k, dial = k < 0 || s.n === 1 ? yards : s.last;
    const d = yards * 0.9144, eye = [0, 1.6, 0], drop = T.pinLow(s, i), axis = [0, Math.sin(drop), -Math.cos(drop)], a = T.launchFrom(s, dial, speed, eye, axis, [0, 1, 0], yards, false);   // pin i on the target
    let q = a.p; while (a.p[2] > -d) { q = a.p; K.stepArrow(a, K.STEP); } const f = (-d - q[2]) / (a.p[2] - q[2]), y = q[1] + (a.p[1] - q[1]) * f;
    assert.ok(Math.abs(y - 1.6) < 0.02 && Math.abs(a.p[0]) < 0.01, `${housing} ${pins} ${yards}: ${((y - 1.6) * 100).toFixed(1)} cm off`);
  }
});
test('ready made sights and the custom build each keep their own settings', () => {
  const cfg = { bow: { pins: 'h4', housing: 'target', size: 0.010, side: 'left' } }; T.loadKits(cfg); assert.equal(cfg.kit, 'custom');
  T.pickKit(cfg, 'glide2'); assert.equal(cfg.bow.size, 0.015); assert.equal(cfg.bow.housing, 'glide2'); assert.equal(cfg.bow.side, 'left'); cfg.bow.pins = 'h5'; cfg.bow.colors[0] = 'blue';
  T.pickKit(cfg, 'boonie'); assert.equal(cfg.bow.housing, 'boonie'); T.pickKit(cfg, 'custom'); assert.deepEqual([cfg.bow.pins, cfg.bow.housing, cfg.bow.size], ['h4', 'target', 0.010]);
  T.pickKit(cfg, 'glide2'); assert.equal(cfg.bow.pins, 'h5'); assert.equal(T.PRESETS.glide2.bow.colors[0], 'green');
  const old = { bow: { housing: 'glide1', pins: 'h3' } }; T.loadKits(old); assert.equal(old.kit, 'glide1');
  for (const k of Object.values(T.PRESETS)) { assert.ok(k.pins.includes(k.bow.pins) && k.sizes.includes(k.bow.size) && k.rings.includes(k.bow.ring)); for (const z of k.sizes) assert.ok(T.PIN_SIZES.includes(z)); }
});
test('pin glow never hides which pin size is on, and lit dots never touch', () => {
  for (const [id, k] of Object.entries(T.PRESETS)) for (const pins of k.pins) for (const gap of [5, 10]) for (const fps of [220, 280, 320]) {
    const s = T.sightInfo({ ...T.SIGHT_DEFAULT, ...k.bow, pins, gap, dia: T.kitWidth(id, pins) }, fps * 0.3048, 0.4), room = Math.min(...s.offsets.slice(1).map((o, i) => s.offsets[i] - o));
    for (const g of Object.values(T.GLOW)) for (const size of k.sizes) assert.ok(T.dotRadius({ size, dia: T.kitWidth(id, pins) }, s, g) * 2 <= Math.max(room, size * 2), `${id} ${pins} ${gap}`);
  }
  const one = T.sightInfo(T.SIGHT_DEFAULT, 85); for (const g of Object.values(T.GLOW)) assert.ok(T.dotRadius({ size: 0.019, dia: 1.75 }, one, g) > T.dotRadius({ size: 0.010, dia: 1.75 }, one, g) * 1.15);
});
test('wider spacing: pins stand well apart, and holding between two of them works', () => {
  for (const [id, k] of Object.entries(T.PRESETS)) for (const pins of k.pins) for (const gap of [5, 10]) for (const fps of [220, 280, 320]) {
    const speed = fps * 0.3048, s = T.sightInfo({ ...T.SIGHT_DEFAULT, ...k.bow, pins, gap, dia: T.kitWidth(id, pins) }, speed, 0.45, { ...T.RIG, spacing: 'wide' }); if (s.n < 2) continue;
    const near = Math.min(...s.offsets.slice(1).map((o, i) => s.offsets[i] - o)), r = T.dotRadius({ size: k.bow.size, dia: 1.75 }, s, T.GLOW.bright); assert.ok(near > r * 4, `${id} ${pins} ${gap} ${fps}: ${near} for dots of ${r}`);   // at least a full dot of daylight
    const y = s.yards[0] + gap / 2, frac = (K.sightElevation(y, speed) - s.elev[0]) / (s.elev[1] - s.elev[0]), a = T.pinLow(s, 0) + (T.pinLow(s, 1) - T.pinLow(s, 0)) * frac; let q;   // halfway in yards, held between the top two
    const f = T.launchFrom(s, s.last, speed, [0, 0, 0], [0, Math.sin(a), -Math.cos(a)], [0, 1, 0], y, false); while (-f.p[2] < y * K.YD) { q = f.p; K.stepArrow(f, K.STEP); } assert.ok(Math.abs(f.p[1]) < 0.02, `${id} ${pins} ${y} yd: ${f.p[1]}`);
  }
});
test('real pin gaps: worked out from speed, weight, peep height and reach', () => {
  const c = { ...T.SIGHT_DEFAULT, pins: 'h3', dia: 2 }, fps = 0.3048, gaps = (v, rig = {}) => { const r = { ...T.RIG, ...rig }; K.setArrow(r.grains, r.peep); const s = T.sightInfo(c, v * fps, 0.5, r); K.setArrow(T.RIG.grains, T.RIG.peep); return s; };
  const base = gaps(280), slow = gaps(240), light = gaps(280, { grains: 300 }), high = gaps(280, { peep: 5.5 }), far = gaps(280, { reach: 33 });
  // by hand, without drag: angle = drop / distance = g d / 2 v^2 - height / distance
  const hand = (a, b) => { const v = 280 * fps, f = y => 9.81 * (y * K.YD - 0.7) / (2 * v * v) + 0.1016 / (y * K.YD); return (f(b) - f(a)) * 30; };
  assert.ok(Math.abs(base.gaps[0] - hand(20, 30)) < 0.012 && Math.abs(base.gaps[1] - hand(30, 40)) < 0.012, `${base.gaps} against ${hand(20, 30)}, ${hand(30, 40)}`);
  assert.ok(slow.gaps[0] > base.gaps[0] * 1.2, 'slower arrow, wider gaps'); assert.ok(light.gaps[1] > base.gaps[1], 'lighter arrow slows down more'); assert.ok(high.gaps[0] < base.gaps[0], 'higher peep, tighter gaps up close'); assert.ok(far.gaps[0] > base.gaps[0] * 1.05);
  base.gaps.forEach((d, i) => assert.ok(Math.abs(base.offsets[i] - base.offsets[i + 1] - d) < 0.002, 'drawn at their real size in a housing of 1 inch radius, in the wide view too')); assert.ok(!base.squeezed);
});
