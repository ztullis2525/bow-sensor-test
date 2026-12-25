import { HERD } from './herd.js';
import { SPOTS as REAL } from './spots.js';
// Arrow flight, scoring and release detection. No graphics here, so it can be tested in Node.
// Vectors are plain [x,y,z] in metres. The archer stands at the origin and shoots toward -z.
export const YD = 0.9144;
export const G = 9.81;
// Speed lost per metre, as a fraction. Air drag is the same for a light and a heavy arrow, so the light one slows down more: 0.0016 at 400 grains
// is about 8% over 60 yards, close to what free flight measurements of arrows found.
let DRAG = 0.0016;
export const SHAFT_R = 0.0046;  // 23/64" shaft: touching a line scores the higher ring

export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = a => Math.hypot(a[0], a[1], a[2]);
export const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const angleBetween = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(norm(a), norm(b))))) * 180 / Math.PI;

// ---------- flight ----------
const FWD = 0.7; let DROP = 0.1016;   // arrow leaves the bow this far ahead of, and below, the aiming eye
// The archer's own arrow: weight in grains, and how many inches the peep sits above it.
export function setArrow(grains, peep) { DRAG = 0.0016 * 400 / grains; DROP = peep * 0.0254; elevCache.clear(); }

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
const DEER = w('whitetail whitetail2 whitetail3 whitetail4 whitetail5 muley muley2 elk elk2 elk3 antelope antelope2 bedded'), RAMS = w('bighorn bighorn2 goat');   // North America
const TEETH = w('bear bear2 bear3 grizzly grizzly2 brownbear coyote wolf howler cougar cougar2 lynx wolverine fox'), SMALL = w('raccoon woodchuck turkey turkey2 fox');
// Places: what lives there, and which kinds of shot fit the land. Each has its own look (trees, plants, ground, skyline) in mountain.js.
// look is only seen if the photographs of its spots (spots.js) do not arrive.
const place = (look, name, scenes, cast, spots) => ({ look, name, scenes: w(scenes), cast: w(cast), spots: w(spots) });
const PLACES = {
  rockies: place('world', 'Rocky Mountains', 'meadow slope timber lake canyon cliff', 'elk elk2 muley muley2 bighorn bighorn2 goat cougar bear grizzly', 'spruce mesa mist'),
  sahara: place('sahara', 'Sahara Desert', 'meadow slope canyon', 'oryx aoudad gazelle hyena', 'sand badland sand2'),
  swamp: place('swamp', 'Southern swamp', 'meadow timber lake', 'gator whitetail4 bedded boar boar3 bear2 raccoon turkey', 'marsh bayou gum oak'),
  tundra: place('tundra', 'Arctic tundra', 'meadow slope lake', 'caribou moose brownbear wolf howler wolverine fox', 'snowbank winter frost birch'),
  savanna: place('safari', 'African savanna', 'meadow lake', 'giraffe rhino lion leopard hyena warthog impala blesbok gazelle gemsbok', 'bush veld water kopje bush2'),
  jungle: place('jungle', 'The lost world', 'meadow timber lake', 'raptor stego duckbill', 'jungle jungle2 jungle3'),
  alps: place('alps', 'The Alps', 'meadow slope cliff canyon', 'chamois stag lynx brownbear wolf', 'alp ridge'),
  india: place('india', 'Forests of India', 'meadow timber lake', 'nilgai blackbuck axis leopard panther', 'bush grove jungle2'),
  europe: place('europe', 'European forest', 'meadow timber lake', 'stag fallow boar boar2 lynx wolf', 'redwood beech park'),
  texas: place('texas', 'Texas Hill Country', 'meadow timber canyon', 'nilgai axis fallow aoudad blackbuck oryx gemsbok whitetail whitetail5 boar javelina turkey turkey2', 'tx_canyon tx_pasture tx_hill'),
};
const P = PLACES, only = (p, cast) => ({ ...p, cast: w(cast) });
// tour: the places in order, one per target, over and over. Courses without one stay in one place.
export const COURSES = {
  warmup: { name: 'Foothills', spots: w('spruce mist bank fence rocks track pines park mist2 knoll'), min: 15, max: 40, slope: 8, about: 'Meadows and timber in the Rockies. A good first course.', cast: [...DEER, ...RAMS, ...TEETH, ...SMALL] },
  mid: { name: 'Ridge', spots: w('knoll track saddle bank fall shelf golden2 pines rubble green'), min: 30, max: 70, slope: 16, about: 'Ski slopes in the fall, uphill and down.', cast: [...DEER, ...RAMS, ...TEETH, 'moose', 'bison', 'bison2'] },
  long: { name: 'Summit', spots: w('ridge winter peaks snowbank mesa saddle storm snowhill fall ice'), min: 40, max: 130, slope: 22, scenes: ['meadow', 'slope', 'canyon', 'cliff', 'lake'], about: 'Above the trees: rock, snow and long shots.', cast: [...RAMS, ...w('elk elk2 elk3 muley muley2 caribou grizzly grizzly2 brownbear wolf howler cougar wolverine')] },
  night: { name: 'Night Shoot', spots: w('moon4 moon moon3 moon2 moon5'), min: 15, max: 60, slope: 10, scenes: ['meadow', 'slope', 'timber'], about: 'Real moonlit nights. Rope lights show you the target.', cast: [...TEETH, ...w('raccoon whitetail whitetail3 muley elk2 boar boar3')] },
  trail: { name: 'Western Trail', spots: w('golden park knoll golden2 gold spring grove oak dam2 dam'), far: 'knoll', near: w('gold dam2'), min: 4, max: 101, slope: 9, scenes: ['meadow', 'timber', 'lake'], trail: true, top: 11, about: 'Golden hills and oaks, 4 yards out to 101. Scores 11, 10, 8.', cast: [...DEER, ...SMALL, ...w('bighorn bighorn2 bear bear2 bear3 coyote cougar cougar2 boar boar2 boar3 javelina bison bison2 moose')] },
  texas: { name: 'Texas Exotics', spots: w('tx_pasture tx_path tx_canyon tx_hill tx_ridge tx_creek tx_drop tx_quarry tx_flat tx_tank'), min: 20, max: 85, slope: 8, scenes: PLACES.texas.scenes, about: 'Nilgai, aoudad, blackbuck and more in the hill country.', cast: [...PLACES.texas.cast, ...w('stag gazelle impala boar2 raccoon coyote')] },
  safari: { name: 'Safari & Dinos', min: 15, max: 90, slope: 6, tour: [P.savanna, P.savanna, P.jungle, P.savanna], about: 'The African plains, and a jungle full of dinosaurs.' },
  steep: { name: 'Backcountry', spots: w('rubble alp shelf snowbank slab peaks fall storm green valley'), min: 40, max: 150, slope: 30, scenes: ['slope', 'timber', 'canyon', 'cliff', 'lake'], about: 'The hardest one. Rough high country, out to 150 yards.', cast: [...RAMS, ...w('elk elk2 elk3 moose muley muley2 grizzly grizzly2 bear2 bison cougar')] },
  teeth: { name: 'Predators', min: 15, max: 70, slope: 12, tour: [place('teeth', 'Grizzly country', 'meadow timber slope canyon', TEETH.join(' '), 'shelf mist'), only(P.savanna, 'lion leopard hyena'), place('teeth', 'Grizzly country', 'timber slope canyon', TEETH.join(' '), 'whitewood track'), only(P.swamp, 'gator bear2 panther'), place('teeth', 'Grizzly country', 'meadow slope', TEETH.join(' '), 'clearing snowhill')], about: 'Bears, wolves, lions and gators, each on its own ground.' },
  world: { name: 'World Tour', min: 15, max: 110, slope: 14, tour: [P.savanna, P.sahara, P.swamp, P.tundra, P.rockies, P.jungle, P.alps, P.india, P.europe, P.texas], about: 'A new part of the world at every target, and what lives there.' },
};
for (const c of Object.values(COURSES)) c.cast ??= [...new Set(c.tour.flatMap(p => p.cast))];
// How far out an animal of this size is a fair shot, and how near is too near
const bulk = id => { const a = HERD[id]; return a ? a.size * (a.kind === 't' ? 0.6 : a.kind === 'l' ? 0.35 : 1) : 1; };
export const fair = (id, yards) => { const b = bulk(id); return yards <= (b < 0.35 ? 28 : b < 0.5 ? 38 : b < 0.75 ? 52 : b < 0.95 ? 72 : b < 1.15 ? 100 : 200) && yards >= (b > 2.5 ? 35 : b > 1.7 ? 22 : 0); };
const have = l => l.filter(a => HERD[a]), biggest = l => [...l].sort((a, b) => bulk(b) - bulk(a)).slice(0, 4);
// The kinds of shot seen at the big mountain events. from/to: yards; up/down: steepest angle as a part of the course's own.
export const SCENES = {
  meadow: { name: 'Open meadow', from: 0, to: 200, up: 0.3, down: 0.3 },
  slope: { name: 'Open hillside', from: 0, to: 200, up: 1, down: 1 },
  timber: { name: 'Through the timber', from: 0, to: 60, up: 0.4, down: 0.4 },
  lake: { name: 'Across the lake', from: 30, to: 200, up: 0.1, down: 0.1 },
  canyon: { name: 'Across the canyon', from: 34, to: 200, up: 0.5, down: 0.5 },
  cliff: { name: 'Off the cliff', from: 24, to: 75, cliff: true },
};

// A course always runs over the same ground: the same places, kinds of shot and slopes, in the same order. The animals, the
// distances and the angles are new every round. The seed decides those, so one seed is always the same round.
export const TURN = 0.38;
// Ground in a photographed place, by distance from the archer in metres. See spots.js.
export function laneHeight(spot, r) {
  let r0 = 0, h0 = 0, k = 0; for (const [yd, el] of spot.lane) { const r1 = yd * YD, h1 = 1.6 + Math.tan(el * Math.PI / 180) * r1; k = (h1 - h0) / (r1 - r0); if (r <= r1) return h0 + k * (r - r0); r0 = r1; h0 = h1; }
  return h0 + k * (r - r0);
}
export function makeCourse(id, count, seed) {
  const c = COURSES[id], visits = new Map(), land = rng([...id].reduce((a, q) => a * 31 + q.charCodeAt(0) | 0, 7)), R = rng(seed), out = [], D = Math.PI / 180, from = (r, l) => l[Math.floor(r() * l.length)];
  let prev = '', last = '', extra = Object.keys(COURSES).indexOf(id); const used = new Set(), reach = s => [Math.max(c.min, SCENES[s].from), Math.min(c.max, SCENES[s].to)];
  for (let i = 0; i < count; i++) {
    // the ground
    const spot = c.tour?.[i % c.tour.length] ?? { look: id, scenes: c.scenes ?? Object.keys(SCENES), cast: c.cast, spots: c.spots }, end = i === count - 1, novelty = !c.trail && i % 10 === 4 && i < Math.floor(count / 10) * 10, famous = c.trail && (end ? 101 : i === 2 ? 88 : 0), close = c.trail && !end && i > 2 && i % 5 === 2;
    const open = spot.scenes.filter(k => reach(k)[0] < reach(k)[1]), far = open.filter(k => SCENES[k].to >= c.max && k !== 'cliff'), kinds = end || famous ? far.filter(k => k === 'meadow' || k === 'lake') : open.filter(k => k !== last), pick = from(land, kinds.length ? kinds : end ? far : open), t = land() * 2 - 1, dip = land(), seedGround = Math.floor(land() * 1e6);
    // the photographed place: each list is walked through in order, and the last shot is where there is room for a long one
    const list = spot.spots, turnNo = visits.get(list) ?? 0, room = k => REAL[k].max; visits.set(list, turnNo + 1);
    const real = end ? (c.tour ? [...list].sort((a, b) => room(b) - room(a))[0] : list.at(-1)) : famous ? c.far : close ? c.near[(i / 5 | 0) % 2] : list[turnNo % list.length], S = REAL[real];
    let scene = close ? 'timber' : pick, animal, yards, name = spot.name ?? (scene === 'slope' && SKI.has(id) ? 'Ski slope' : SCENES[scene].name);
    // the target
    if (novelty) { // like the prize shots at the real thing
      animal = extra++ % 2 ? 'bomb' : 'steel'; scene = animal === 'steel' && spot.scenes.includes('timber') ? 'timber' : spot.scenes.includes('slope') ? 'slope' : 'meadow'; name = animal === 'steel' ? 'Novelty: steel buck' : 'Novelty: long bomb';
      yards = animal === 'steel' ? 22 + R() * 26 : c.max * (0.78 + R() * 0.2); yards = Math.max(S.min, Math.min(S.max, yards));
    } else {
      const lo = Math.max(c.min, S.min), hi = Math.min(c.max, S.max), cast = have(spot.cast), big = biggest(cast), fresh = l => { const a = l.filter(k => k !== prev && !used.has(k)), b = l.filter(k => k !== prev); return a.length ? a : b.length ? b : l; };
      if (famous) { yards = famous; name = yards === 101 ? 'The 101' : 'The 88'; animal = from(R, fresh(big)); }   // the two famous distances at this shoot
      else if (close) { yards = 4 + R() * 5; name = 'Up close'; animal = from(R, fresh(cast.filter(a => bulk(a) < 0.7))); }
      else if (end) { yards = hi * (0.84 + R() * 0.16); const l = big.filter(a => fair(a, yards)); animal = from(R, fresh(l.length ? l : big.slice(0, 1))); }   // every course ends on something big, far away
      else { for (let n = 0; n < 12; n++) { yards = lo + R() ** (c.trail ? 1.5 : 1) * (hi - lo); const l = cast.filter(a => fair(a, yards)), f = fresh(l); if (l.length && (f.some(a => !used.has(a) && a !== prev) || n > 7)) { animal = from(R, f); break; } } animal ??= from(R, fresh(big)); }
    }
    used.add(animal); prev = animal; last = scene; yards = Math.max(c.min, Math.min(c.max, Math.round(yards)));
    if (!novelty && !famous && !close) name = spot.name ?? S.name;
    const q = SCENES[scene], flat = animal === 'steel' || animal === 'bomb', turn = R() * 2 - 1, climb = R(), left = !flat && R() < 0.5, ang = (q.cliff ? -(c.slope * 0.7 + 8 + dip * 6) : t * c.slope * (t > 0 ? q.up : q.down)) * (0.8 + climb * 0.2) * D;
    out.push({ yards, animal, scene, look: real, drawn: spot.look, name, rise: Math.sin(ang) * yards * YD, run: Math.cos(ang) * yards * YD, yaw: flat ? 0 : turn * TURN, left, seed: seedGround });
    { const o = out[i]; let run = yards * YD; for (let n = 0; n < 6; n++) run = yards * YD * Math.cos(Math.atan2(laneHeight(S, run), run)); Object.assign(o, { run, rise: laneHeight(S, run) }); }
  }
  return out;
}
const SKI = new Set(['mid', 'long', 'steep']);

// Lakes: the height of the water, or null
export const waterLevel = st => st.scene === 'lake' ? Math.min(0, st.rise) - 0.75 : null;
// Ground height. The lane from archer to target always stays below a straight line between them.
export function groundHeight(st, x, z) {
  if (REAL[st.look]) return laneHeight(REAL[st.look], Math.hypot(x, z));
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
