import { HERD } from './herd.js';
// Arrow flight, scoring and release detection. No graphics here, so it can be tested in Node.
// Vectors are plain [x,y,z] in metres. The archer stands at the origin and shoots toward -z.
export const YD = 0.9144;
export const G = 9.81;
const DRAG = 0.0013;            // speed lost per metre, as a fraction (typical hunting/target arrow)
export const SHAFT_R = 0.0046;  // 23/64" shaft: touching a line scores the higher ring

export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = a => Math.hypot(a[0], a[1], a[2]);
export const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const angleBetween = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(norm(a), norm(b))))) * 180 / Math.PI;

// ---------- flight ----------
const FWD = 0.7, DROP = 0.09;   // arrow leaves the bow this far ahead of, and below, the aiming eye

export const STEP = 1 / 1000;     // same time step for setting the sight and for flying the arrow
export function stepArrow(a, dt) { // midpoint method: under a millimetre of error at 100 yards
  const acc = v => { const k = -DRAG * len(v); return [v[0] * k, v[1] * k - G, v[2] * k]; };
  const mid = add(a.v, acc(a.v), dt / 2);
  a.p = add(a.p, mid, dt); a.v = add(a.v, acc(mid), dt);
}

function heightAt(dist, elev, speed) {
  const a = { p: [0, -DROP, -FWD], v: [0, Math.sin(elev) * speed, -Math.cos(elev) * speed] };
  const dt = STEP;
  let prev = a.p;
  while (-a.p[2] < dist) { prev = a.p; stepArrow(a, dt); }
  const t = (dist + prev[2]) / (prev[2] - a.p[2]);
  return prev[1] + (a.p[1] - prev[1]) * t;
}

const elevCache = new Map();
// Angle the arrow must leave above the line of sight so it hits dead on at `yards` on flat ground.
export function sightElevation(yards, speed) {
  const key = yards + '|' + speed;
  if (elevCache.has(key)) return elevCache.get(key);
  let lo = -0.1, hi = 0.4;
  for (let i = 0; i < 44; i++) { const m = (lo + hi) / 2; heightAt(yards * YD, m, speed) < 0 ? lo = m : hi = m; }
  if (elevCache.size > 400) elevCache.clear();
  elevCache.set(key, lo);
  return lo;
}

// eye: aiming eye. dir: line of sight through the dot. up: which way the bow's top limb points (so cant matters).
// e: how far above that line the arrow leaves, from sightElevation().
export function launchArrow(eye, dir, up, e, speed) {
  dir = norm(dir);
  const u = norm(add(up, dir, -dot(up, dir)));
  const p = add(add(eye, dir, FWD), u, -DROP);
  const d = norm(add([dir[0] * Math.cos(e), dir[1] * Math.cos(e), dir[2] * Math.cos(e)], u, Math.sin(e)));
  return { p, v: [d[0] * speed, d[1] * speed, d[2] * speed], t: 0 };
}

// Sight setting that is right for a target `los` yards away along a slope of `rise` metres.
// Only the horizontal part of the shot fights gravity, so steep shots use a shorter setting.
export function shootFor(losYards, riseMetres) {
  const los = losYards * YD;
  return Math.sqrt(Math.max(1, los * los - riseMetres * riseMetres)) / YD;
}

// The same, worked out from the real flight instead of the shortcut, which is several inches off on long steep shots.
export function shootExact(eye, target, speed) {
  const d = sub(target, eye), flat = Math.hypot(d[0], d[2]), dir = norm(d);
  const over = e => { const a = launchArrow(eye, dir, [0, 1, 0], e, speed); let q = a.p; const far = p => Math.hypot(p[0] - eye[0], p[2] - eye[2]); while (far(a.p) < flat && a.p[1] > target[1] - 60) { q = a.p; stepArrow(a, STEP); } const t = (flat - far(q)) / (far(a.p) - far(q)); return q[1] + (a.p[1] - q[1]) * t - target[1]; };
  let lo = -0.02, hi = 0.35; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; over(m) < 0 ? lo = m : hi = m; }
  let y0 = shootFor(len(d) / YD, d[1]), f0 = sightElevation(y0, speed) - lo, y1 = y0 * 0.97 - 0.5;
  for (let i = 0; i < 4; i++) { const f1 = sightElevation(y1, speed) - lo; if (Math.abs(f1) < 1e-7 || f1 === f0) break; const y2 = y1 - f1 * (y1 - y0) / (f1 - f0); y0 = y1; f0 = f1; y1 = Math.max(1, y2); }
  return y1;
}

// ---------- indoor 3-spot ----------
export const SPOTS = [[0, 0.115], [-0.115, -0.1], [0.115, -0.1]];
const RINGS = [[0.02, 10], [0.04, 9], [0.06, 8], [0.08, 7], [0.10, 6]]; // radius, score
export const X_R = 0.01;

// x,y measured from the centre of the face
export function scoreIndoor(x, y) {
  let spot = 0, best = Infinity;
  SPOTS.forEach((s, i) => { const d = Math.hypot(x - s[0], y - s[1]); if (d < best) { best = d; spot = i; } });
  const d = best - SHAFT_R;
  for (const [r, s] of RINGS) if (d <= r) return { spot, score: s, x: d <= X_R, d: best };
  return { spot: -1, score: 0, x: false, d: best };
}

// More than one arrow in a spot: only the lowest one counts.
export function scoreEnd(arrows) {
  const out = arrows.map(a => ({ ...a, counts: true }));
  for (let s = 0; s < 3; s++) {
    const same = out.filter(a => a.spot === s).sort((a, b) => a.score - b.score || a.x - b.x);
    same.slice(1).forEach(a => { a.counts = false; });
  }
  const live = out.filter(a => a.counts);
  return { arrows: out, total: live.reduce((t, a) => t + a.score, 0), xs: live.filter(a => a.x).length };
}

// ---------- 3D animals ----------
// vital: {x,y,r12,r10,r8} in the animal's side view; out: points for any other hit (normally 5)
export function scoreAnimal(vital, x, y) {
  const d = Math.hypot(x - vital.x, y - vital.y) - SHAFT_R;
  return d <= vital.r12 ? 12 : d <= vital.r10 ? 10 : d <= vital.r8 ? 8 : vital.out ?? 5;
}

// ---------- phone direction ----------
// Quaternions are [x,y,z,w] and turn phone axes (x right, y top of phone, z out of the screen)
// into world axes (y up).
export const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const qinv = q => [-q[0], -q[1], -q[2], q[3]];
export const qrot = (q, v) => qmul(qmul(q, [v[0], v[1], v[2], 0]), qinv(q)).slice(0, 3);
export const qaxis = (ax, a) => { const s = Math.sin(a / 2); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(a / 2)]; };
const qnorm = q => { const l = Math.hypot(...q) || 1; return q.map(v => v / l); };
export function qslerpish(a, b, t) { // good for the small steps used here
  const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
  return qnorm(a.map((v, i) => v + (b[i] * s - v) * t));
}
// rotation vector (radians) that carries a to b, in the phone's own axes
export function qdelta(a, b) {
  let d = qmul(qinv(a), b); if (d[3] < 0) d = d.map(v => -v);
  const s = Math.hypot(d[0], d[1], d[2]), k = s < 1e-9 ? 2 : 2 * Math.atan2(s, d[3]) / s;
  return [d[0] * k, d[1] * k, d[2] * k];
}
const D2R = Math.PI / 180;
export function phoneQuat(alpha, beta, gamma) { // from the browser's deviceorientation angles, in degrees
  const z = qaxis([0, 0, 1], alpha * D2R), x = qaxis([1, 0, 0], beta * D2R), y = qaxis([0, 1, 0], gamma * D2R);
  return qmul(qaxis([1, 0, 0], -Math.PI / 2), qmul(qmul(z, x), y));
}

// Browsers round the phone's angles to about 0.1 degree, which is 3 cm at 20 yards. The gyroscope
// fills in the fine movement; the rounded angles stop it drifting.
export class AimFusion {
  constructor() { this.q = null; this.abs = null; this.useGyro = true; this.agree = 0; this.moved = 0; this.prevAbs = null; this.turn = [0, 0, 0]; }
  angles(alpha, beta, gamma) {
    this.abs = phoneQuat(alpha, beta, gamma); this.q ??= this.abs;
    if (!this.prevAbs) { this.prevAbs = this.abs; this.turn = [0, 0, 0]; return; }
    // check on bigger turns that the gyroscope axes match this phone; if not, do without it
    const d = qdelta(this.prevAbs, this.abs);
    if (len(d) > 0.07) { if (len(this.turn) > 0.01) { this.agree += dot(norm(d), norm(this.turn)); this.moved++; } this.prevAbs = this.abs; this.turn = [0, 0, 0]; if (this.moved >= 8) { this.useGyro = this.agree / this.moved > 0.5; this.moved = this.agree = 0; } }
  }
  // rate: degrees per second about the phone's x,y,z, or null
  step(rate, dt) {
    if (!this.q || !(dt > 0)) return this.q;
    if (rate) {
      const r = rate.map(v => v * D2R * dt); this.turn = add(this.turn, r);
      if (this.useGyro) this.q = qmul(this.q, qaxis(norm(r), len(r)));
    }
    const off = len(qdelta(this.q, this.abs));
    const tau = off > 0.09 ? 0.02 : rate && this.useGyro ? 0.5 : 0.09;
    // Within the rounding error the angles say nothing new, so leave the pin alone instead of letting it creep.
    const pull = rate && this.useGyro ? Math.max(0, off - 0.0013) / (off || 1) : 1;
    return this.q = qslerpish(this.q, this.abs, (1 - Math.exp(-dt / tau)) * pull);
  }
}

// ---------- release detection ----------
// A shot = the bow is held steady on target, then suddenly jolts. Drawing, letting down and
// walking about are gentle or unsteady, so they do not fire.
export class ReleaseDetector {
  constructor(threshold = 25) { this.threshold = threshold; this.reset(); }
  reset() { this.h = []; this.steady = 0; this.armedUntil = -1; this.block = -1; this.t = null; }
  get armed() { return this.t != null && this.armedUntil >= this.t; }
  // s: {t seconds, acc m/s² without gravity, dir, up, onTarget}; returns null or {jolt, dir, up}
  push(s) {
    if (this.t != null && s.t - this.t > 0.25) this.reset();
    const dt = this.t == null ? 0 : s.t - this.t; this.t = s.t;
    this.h.push(s); while (this.h[0].t < s.t - 0.6) this.h.shift();
    if (s.t < this.block) return null;
    if (this.armed && s.acc > this.threshold) {
      this.block = s.t + 1.2; this.armedUntil = -1; this.steady = 0;
      return { jolt: s.acc, ...this.before(s.t - 0.08) };
    }
    const old = this.h.find(q => q.t >= s.t - 0.15), turn = s.t - old.t > 0.05 ? angleBetween(s.dir, old.dir) / (s.t - old.t) : 99;
    if (s.onTarget && turn < 9 && s.acc < this.threshold) { this.steady += dt; if (this.steady > 0.4) this.armedUntil = s.t + 0.25; }
    else this.steady = 0;
    return null;
  }
  before(t) { // aim just before the release shook the phone
    const a = this.h.filter(s => s.t <= t).slice(-3); if (!a.length) a.push(this.h[0]);
    const avg = k => norm(a.reduce((q, s) => add(q, s[k]), [0, 0, 0]));
    return { dir: avg('dir'), up: avg('up') };
  }
}

// ---------- repeatable random numbers and noise ----------
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const h2 = (x, y, s) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041) | 0; n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
export function noise(x, y, s = 0) {
  const X = Math.floor(x), Y = Math.floor(y), f = t => t * t * (3 - 2 * t), u = f(x - X), v = f(y - Y);
  const a = h2(X, Y, s), b = h2(X + 1, Y, s), c = h2(X, Y + 1, s), d = h2(X + 1, Y + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export const fbm = (x, y, s) => (noise(x, y, s) + noise(x * 2.1, y * 2.1, s + 1) * 0.5 + noise(x * 4.3, y * 4.3, s + 2) * 0.25) / 1.75;
export const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------- mountain course ----------
// Distances, steepness and shot types follow what the big mountain shoots publish. top: the best score per arrow.
const w = s => s.trim().split(/\s+/);
const DEER = w('whitetail whitetail2 whitetail3 whitetail4 whitetail5 muley muley2 elk elk2 elk3 moose caribou antelope antelope2 bedded'), RAMS = w('bighorn bighorn2 goat aoudad chamois');
const TEETH = w('bear bear2 bear3 grizzly grizzly2 brownbear coyote wolf howler cougar cougar2 lynx wolverine fox'), SMALL = w('raccoon woodchuck turkey turkey2 javelina fox'), HOGS = w('boar boar2 boar3 javelina warthog');
export const COURSES = {
  warmup: { name: 'Foothills', min: 15, max: 40, slope: 8, end: 'elk2', about: 'Meadows and timber. A good first course.', cast: [...DEER, ...RAMS, ...TEETH, ...SMALL, ...HOGS] },
  mid: { name: 'Ridge', min: 30, max: 70, slope: 16, about: 'Ski slopes in the fall, uphill and down.', cast: [...DEER, ...RAMS, ...TEETH, ...HOGS, 'bison', 'bison2'] },
  long: { name: 'Summit', min: 40, max: 130, slope: 22, about: 'Long bombs above the trees.', cast: [...DEER, ...RAMS, ...TEETH, 'bison', 'bison2', 'stag'] },
  night: { name: 'Night Shoot', min: 15, max: 60, slope: 10, scenes: ['meadow', 'slope', 'timber'], about: 'After dark. Rope lights show you the target.', cast: [...TEETH, ...HOGS, ...w('raccoon whitetail whitetail3 muley panther leopard hyena lion')] },
  trail: { name: 'Western Trail', min: 4, max: 101, slope: 9, scenes: ['meadow', 'timber', 'lake'], trail: true, top: 11, about: 'Oak country, 4 yards out to a moose at 101. Scores 11, 10, 8.', cast: [...DEER, ...RAMS, ...TEETH, ...SMALL, ...HOGS, 'bison'] },
  texas: { name: 'Texas Exotics', min: 20, max: 85, slope: 8, scenes: ['meadow', 'timber', 'canyon'], end: 'nilgai', about: 'Nilgai, aoudad, blackbuck and more in the hill country.', cast: w('nilgai axis fallow stag aoudad blackbuck oryx gemsbok gazelle impala whitetail whitetail5 boar boar2 javelina turkey turkey2 raccoon gator') },
  safari: { name: 'Safari & Dinos', min: 15, max: 90, slope: 6, scenes: ['meadow', 'timber', 'lake'], end: 'giraffe', about: 'Lion, leopard, giraffe, and a few that died out.', cast: w('giraffe rhino lion leopard panther hyena warthog impala blesbok gazelle gemsbok gator raptor stego duckbill') },
  steep: { name: 'Backcountry', min: 40, max: 150, slope: 30, scenes: ['slope', 'timber', 'canyon', 'cliff', 'lake'], about: 'The hardest one. Steep, and out to 150 yards.', cast: [...RAMS, ...w('elk elk2 elk3 stag moose muley muley2 caribou grizzly grizzly2 bear2 bison cougar')] },
  teeth: { name: 'Predators', min: 15, max: 70, slope: 12, scenes: ['meadow', 'timber', 'slope', 'canyon'], end: 'grizzly', about: 'Bears, wolves and big cats. Everything here bites.', cast: [...TEETH, ...w('lion leopard panther hyena gator raptor')] },
  world: { name: 'World Tour', min: 15, max: 110, slope: 14, about: 'Every target in the game can turn up.', cast: Object.keys(HERD) },
};
// How far out an animal of this size is a fair shot, and how near is too near
const bulk = id => { const a = HERD[id]; return a ? a.size * (a.kind === 't' ? 0.6 : a.kind === 'l' ? 0.35 : 1) : 1; };
export const fair = (id, yards) => { const b = bulk(id); return yards <= (b < 0.35 ? 28 : b < 0.5 ? 38 : b < 0.75 ? 52 : b < 0.95 ? 72 : b < 1.15 ? 100 : 200) && yards >= (b > 2.5 ? 35 : b > 1.7 ? 22 : 0); };
const have = l => l.filter(a => HERD[a]), biggest = l => [...l].sort((a, b) => bulk(b) - bulk(a)).slice(0, 4);
// The kinds of shot seen at the big mountain events. from/to: yards; up/down: steepest angle as a part of the course's own.
export const SCENES = {
  meadow: { name: 'Open meadow', from: 0, to: 200, up: 0.3, down: 0.3 },
  slope: { name: 'Ski slope', from: 0, to: 200, up: 1, down: 1 },
  timber: { name: 'Through the timber', from: 0, to: 60, up: 0.4, down: 0.4 },
  lake: { name: 'Across the lake', from: 30, to: 200, up: 0.1, down: 0.1 },
  canyon: { name: 'Across the canyon', from: 34, to: 200, up: 0.5, down: 0.5 },
  cliff: { name: 'Off the cliff', from: 24, to: 75, cliff: true },
};

// A course is always the same targets on the same ground. What changes from round to round is the shooting stake: it moves a
// little, so the distance, the slope and the angle to the target are never quite the same.
export const TURN = 0.38;
export function makeCourse(id, count, seed) {
  const c = COURSES[id], R = rng([...id].reduce((a, q) => a * 31 + q.charCodeAt(0) | 0, 7)), stake = rng(seed), out = [], pick = l => l[Math.floor(R() * l.length)], D = Math.PI / 180;
  let prev = '', last = '', extra = c.trail ? 0 : Object.keys(COURSES).indexOf(id); const used = new Set();
  for (let i = 0; i < count; i++) {
    let yards = Math.round(c.min + R() ** (c.trail ? 1.9 : 1) * (c.max - c.min)), animal, scene, name;
    if (c.trail && (i === count - 1 || i % 5 === 2)) { // the famous ones: the long elk, the last big one, and the very close little ones
      [animal, yards] = i === count - 1 ? ['moose', 101] : extra++ === 0 ? ['elk', 88] : [pick(have(['coyote', 'turkey', 'raccoon', 'fox', 'woodchuck', 'javelina'])), Math.round(4 + R() * 5)];
      scene = yards > 60 ? 'meadow' : 'timber'; name = yards === 101 ? 'Moose at 101' : yards === 88 ? 'The long elk' : 'Up close';
    } else if (!c.trail && i % 10 === 4 && i < Math.floor(count / 10) * 10) { // one novelty shot in every ten targets, like the prize shots at the real thing
      animal = extra++ % 2 ? 'bomb' : 'steel'; scene = animal === 'steel' ? 'timber' : !c.scenes || c.scenes.includes('slope') ? 'slope' : 'meadow'; name = animal === 'steel' ? 'Novelty: steel buck' : 'Novelty: long bomb';
      yards = Math.round(animal === 'steel' ? Math.max(c.min, Math.min(c.max, 25 + R() * 20)) : c.max * (0.84 + R() * 0.1));
    } else {
      if (i === count - 1) { animal = c.end ?? 'moose'; yards = Math.round(c.max * (0.88 + R() * 0.12)); }   // every course ends on the big moose
else { const all = have(c.cast).filter(a => a !== (c.end ?? 'moose')), l = all.filter(a => a !== prev && fair(a, yards) && !used.has(a)), m = l.length ? l : all.filter(a => a !== prev && fair(a, yards)); animal = pick(m.length ? m : biggest(all).filter(a => a !== prev)); used.add(animal); }
      scene = pick(i === count - 1 ? ['meadow', 'lake'].filter(k => yards >= SCENES[k].from && (c.scenes ?? ['meadow', 'lake']).includes(k)) : (c.scenes ?? Object.keys(SCENES)).filter(k => k !== last && yards >= SCENES[k].from && yards <= SCENES[k].to));
      name = SCENES[scene].name;
    }
    prev = animal; last = scene; const q = SCENES[scene], t = R() * 2 - 1;
    const flat = animal === 'steel' || animal === 'bomb', famous = c.trail && (yards === 88 || yards === 101), move = stake() * 2 - 1, turn = stake() * 2 - 1, climb = stake(), left = !flat && R() < 0.5, base = (q.cliff ? -(c.slope * 0.7 + 8 + R() * 6) : t * c.slope * (t > 0 ? q.up : q.down)), seed = Math.floor(R() * 1e6);
    if (!famous) yards = Math.max(c.min, q.from, Math.min(c.max, q.to, Math.round(yards * (1 + move * 0.07) + move)));
    const ang = base * (0.86 + climb * 0.14) * D;
    out.push({ yards, animal, scene, name, rise: Math.sin(ang) * yards * YD, run: Math.cos(ang) * yards * YD, yaw: flat ? 0 : turn * TURN, left, seed });
  }
  return out;
}

// Lakes: the height of the water, or null
export const waterLevel = st => st.scene === 'lake' ? Math.min(0, st.rise) - 0.75 : null;
// Ground height. The lane from archer to target always stays below a straight line between them.
export function groundHeight(st, x, z) {
  const u = -z / st.run, R = st.rise, k = st.scene, ax = Math.abs(x);
  let y, open = 3.5, hills = 1, tiltK = 0.7;
  if (u <= 0) y = -u * st.run * -0.05 * Math.sign(R || 1);
  else if (k === 'cliff' && u <= 1) y = R * Math.min(1, Math.max(0, -z - 1.7) / (st.run * 0.42)) ** 0.9;
  else if (u <= 1) y = R * u - 0.05 * st.run * 4 * u * (1 - u) * smooth(1.5, 9, -z);
  else y = R + (u - 1) * st.run * (0.12 + Math.max(0, R / st.run) * 0.8);
  if (k === 'canyon' && u > 0 && u < 1) y -= Math.min(26, 0.3 * st.run) * smooth(2, st.run * 0.3, -z) * smooth(2.5, st.run * 0.3, st.run + z);
  if (k === 'lake') { y -= 3.2 * smooth(3.5, 9, -z) * smooth(3.5, 9, st.run + z) * (1 - smooth(34, 52, ax)); open = 40; tiltK = 0; }
  if (k === 'meadow') { open = 14; hills = 0.55; tiltK = 0.15; }
  if (k === 'slope') { open = 9; hills = 0.8; tiltK = 0.3; }
  if (k === 'timber') { hills = 0.45; tiltK = 0.35; }
  if (k === 'cliff' || k === 'canyon') tiltK = 0.2;
  const side = smooth(open, open + 30, ax), tilt = (h2(st.seed, 1, 5) - 0.5) * tiltK;
  return y + side * hills * ((fbm(x / 28, z / 28, st.seed) - 0.35) * 16) + side * Math.max(-55, Math.min(55, x)) * tilt + smooth(70, 260, ax) * 26 * fbm(x / 90, z / 90, st.seed + 2);
}
