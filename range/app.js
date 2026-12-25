import * as THREE from './vendor/three.min.js';
import * as K from './core.js';
import { PINS, PIN_SIZES, COLORS, RINGS, HOUSINGS, PRESETS, kitWidth, loadKits, pickKit, vialOf, GLOW, RIG, SIGHT_DEFAULT, VIAL, PEEP_EDGE, sightInfo, launchFrom, dialForTop, autoDial, drawSight, loadSight, drawBubble } from './sight.js';
import { getAnimal, loadTargets, preload, targetReady, RINGS as FOAM_RINGS } from './animals.js';
import { isSpot, download } from './photo.js';
import { makeStation, prepare, fetchScenery, sceneryReady, useRenderer } from './mountain.js';
import { makeHall, dispose, canvasTex, drawFace, drawAnimal, mark, FONT } from './worlds.js';

const $ = id => document.getElementById(id), V3 = (a = [0, 0, 0]) => new THREE.Vector3(...a), arr = v => [v.x, v.y, v.z];
const FPS = 0.3048;

// ---------- saved settings ----------
const load = (k, d) => { try { return { ...d, ...JSON.parse(localStorage.getItem(k) || '{}') }; } catch { return { ...d }; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: play on without saving */ } };
const cfg = load('fulldraw.cfg', { jolt: 25, sight: 'auto', cant: 'pin', view: 'wide', steady: 'steady', cal: null });
loadKits(cfg); 
// Standard: one common hunting arrow, pins spread so they are easy to tell apart. Advanced: the archer's own numbers and real pin gaps.
cfg.own = { ...RIG, ...cfg.own }; const rig = () => cfg.advanced ? cfg.own : { ...RIG, spacing: 'wide' }, useArrow = () => K.setArrow(rig().grains, rig().peep); useArrow();
const best = load('fulldraw.best', {});
const saveCfg = () => save('fulldraw.cfg', cfg);

// ---------- scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2.5));
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
$('app').prepend(renderer.domElement); useRenderer(renderer);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 0.3, 3000);
scene.add(camera);
let world = null, level = 0;
function setWorld(w) {
  if (world) { scene.remove(world.group); dispose(world.group); }
  world = w; scene.add(w.group); renderer.shadowMap.needsUpdate = true; if (level >= 3) w.thin?.(); scene.background = new THREE.Color(w.bg); scene.fog = w.fog ? new THREE.Fog(w.bg, ...w.fog) : null;
  arrows.forEach(a => scene.remove(a)); arrows.length = 0;
}

// ---------- sound ----------
let ac;
const sound = {
  on() { try { ac ??= new AudioContext(); ac.resume(); } catch { /* no audio */ } },
  tone(f, at, d, type = 'square', vol = 0.08) { if (!ac) return; const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at; o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.setValueAtTime(vol, t + d - 0.03); g.gain.linearRampToValueAtTime(0, t + d); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d); },
  buzz(n) { for (let i = 0; i < n; i++) this.tone(420, i * 0.55, 0.4); },
  tick() { this.tone(900, 0, 0.07, 'sine', 0.12); }, good() { this.tone(660, 0, 0.12, 'sine', 0.15); this.tone(990, 0.12, 0.2, 'sine', 0.15); },
  noise(d, f, vol, at = 0) { if (!ac) return; const n = ac.sampleRate * d | 0, b = ac.createBuffer(1, n, ac.sampleRate), c = b.getChannelData(0); for (let i = 0; i < n; i++) c[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3; const s = ac.createBufferSource(), q = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = b; q.type = 'lowpass'; q.frequency.value = f; g.gain.value = vol; s.connect(q).connect(g).connect(ac.destination); s.start(ac.currentTime + at); },
  shot() { this.noise(0.16, 1500, 0.8); }, thud(dist) { this.noise(0.2, 420, 1.2, dist / 340); },
  clang(dist) { [523, 1190, 1870, 2710].forEach((f, i) => this.tone(f, dist / 340, 0.5 - i * 0.09, 'triangle', 0.16)); }, splash(dist) { this.noise(0.5, 2600, 0.7, dist / 340); },
};

// ---------- panels (menus and score card) ----------
class Panel {
  constructor(w, h, metres) {
    this.w = w; this.h = h; this.buttons = []; this.hover = null; this.tex = canvasTex(w, h, () => {});
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(metres, metres * h / w), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, fog: false, depthTest: false, toneMapped: false }));
    this.mesh.renderOrder = 20; camera.add(this.mesh);   // fixed to the screen, so it can be tapped while the bow moves
  }
  draw(fn) { this.fn = fn; this.redraw(); }
  redraw() {
    const g = this.tex.ctx; g.clearRect(0, 0, this.w, this.h); this.buttons = [];
    g.fillStyle = 'rgba(17,20,13,.95)'; g.beginPath(); g.roundRect(0, 0, this.w, this.h, 28); g.fill(); g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    this.fn?.(g, this); this.tex.needsUpdate = true;
  }
  text(s, x, y, size = 32, color = '#f4f1e6', bold = false, align = 'left') { const g = this.tex.ctx; g.font = bold ? `${size}px ${FONT}` : `${size}px system-ui, sans-serif`; g.fillStyle = color; g.textAlign = align; g.fillText(s, x, y); }
  para(s, x, y, w, size = 30, color = '#c9c8b8') {
    const g = this.tex.ctx; g.font = `${size}px system-ui, sans-serif`; g.fillStyle = color; g.textAlign = 'left'; let line = '';
    for (const word of s.split(' ')) { if (g.measureText(line + word).width > w) { g.fillText(line, x, y); y += size * 1.35; line = ''; } line += word + ' '; }
    g.fillText(line, x, y); return y + size * 1.35;
  }
  button(label, x, y, w, h, fn, o = {}) {
    const g = this.tex.ctx, i = this.buttons.length, hot = this.hover === i;
    g.beginPath(); g.roundRect(x, y, w, h, 14); g.fillStyle = o.on ? '#ff7a1a' : hot ? '#46502f' : '#2a3120'; g.fill(); g.lineWidth = 4; g.strokeStyle = hot ? '#fff' : 'rgba(0,0,0,0)'; g.stroke();
    const mid = w < 130 && !o.sub; this.text(label, mid ? x + w / 2 : x + 24, y + (o.sub ? h * 0.46 : h * 0.62), o.size || 32, o.on ? '#1d0c00' : '#f4f1e6', true, mid ? 'center' : 'left');
    if (o.sub) this.text(o.sub, x + 24, y + h * 0.78, 25, o.on ? '#1d0c00' : '#c9c8b8');
    this.buttons.push({ x, y, w, h, fn });
  }
  point(ray) { // sets hover; returns distance or null
    if (!this.mesh.visible) return null;
    const hit = ray.intersectObject(this.mesh)[0]; let n = null;
    if (hit) { const x = hit.uv.x * this.w, y = (1 - hit.uv.y) * this.h; const i = this.buttons.findIndex(b => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h); n = i < 0 ? null : i; }
    if (n !== this.hover) { this.hover = n; this.redraw(); }
    return hit ? hit.distance : null;
  }
  click() { const b = this.buttons[this.hover]; if (!b) return false; sound.on(); sound.tick(); b.fn(); return true; }
}
const menu = new Panel(1100, 860, 1.25), hud = new Panel(640, 640, 0.72);

// ---------- sight, seen through the peep ----------
// lens group units: 1 = the inside radius of the sight housing
const LENS_D = 0.75, rtLens = new THREE.WebGLRenderTarget(1024, 1024, { samples: 4, type: THREE.HalfFloatType }), lensCam = new THREE.PerspectiveCamera(2, 1, 0.3, 3000);
const lens = new THREE.Group(), pointer = new THREE.Group(), ART = 1536, art = canvasTex(ART, ART, () => {}); art.generateMipmaps = true;
let info, viewScale = 0.5; const speed = () => rig().speed * FPS;
const flat = (geo, o, order) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ fog: false, depthTest: false, transparent: true, toneMapped: false, ...o })); m.renderOrder = order; lens.add(m); return m; };
const glass = flat(new THREE.CircleGeometry(1, 96), { map: rtLens.texture, toneMapped: true }, 11), face2d = flat(new THREE.PlaneGeometry(2, 2), { map: art }, 12);
const bubble = flat(new THREE.CircleGeometry(VIAL.h * 0.44, 24), { color: '#f8ffd6', opacity: 0.92 }, 13); bubble.scale.x = 1.3;
{ const t = canvasTex(256, 128, g => drawBubble(g, 128, 64, 128 / VIAL.h)); bubble.geometry.dispose(); bubble.geometry = new THREE.PlaneGeometry(VIAL.h * 2, VIAL.h); bubble.scale.x = 1; Object.assign(bubble.material, { map: t, opacity: 1 }).color.set('#fff'); }
loadSight().then(ok => { if (ok) { buildSight(); menu.redraw(); } });
const tri = new THREE.Mesh(new THREE.CircleGeometry(0.1, 3), new THREE.MeshBasicMaterial({ color: '#ffd23a', fog: false, depthTest: false, toneMapped: false })); tri.renderOrder = 14; pointer.add(tri); lens.add(pointer);
lens.position.z = -LENS_D; camera.add(lens);
const glow = () => cfg.glow ?? (S.sensors ? 'bright' : 'true');   // on the bow the phone is an arm's length away, so the pins light up more
function buildSight() {
  info = sightInfo(cfg.bow, speed(), viewScale, rig()); const edge = info.peepRatio * PEEP_EDGE;           // art covers out to the edge of the peep ring
  art.ctx.clearRect(0, 0, ART, ART);
  art.ctx.save(); art.ctx.beginPath(); art.ctx.arc(ART / 2, ART / 2, ART / 2, 0, 7); art.ctx.clip(); drawSight(art.ctx, ART / 2, ART / 2, ART / 2 / edge, cfg.bow, info, { glow: GLOW[glow()] }); art.ctx.restore(); art.needsUpdate = true;
  face2d.scale.setScalar(edge); glass.visible = info.lens > 1; tri.position.set(info.peepRatio * 1.1, 0, 0);
}

const arrows = [], ARROW = new THREE.Group(); {
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(K.SHAFT_R * 0.8, K.SHAFT_R * 0.8, 0.72, 8).rotateX(Math.PI / 2).translate(0, 0, 0.36), new THREE.MeshLambertMaterial({ color: '#20242a' }));
  const nock = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 8, 6), new THREE.MeshBasicMaterial({ color: '#7dff3c' })); nock.position.z = 0.73;
  ARROW.add(shaft, nock);
  for (let i = 0; i < 3; i++) { const v = new THREE.Mesh(new THREE.PlaneGeometry(0.016, 0.055), new THREE.MeshBasicMaterial({ color: i ? '#ff7a1a' : '#fff', side: THREE.DoubleSide })); v.rotation.set(Math.PI / 2, 0, 0); const h = new THREE.Group(); v.rotation.set(0, Math.PI / 2, Math.PI / 2); v.position.set(0, 0.011, 0.66); h.add(v); h.rotation.z = i * 2.094; ARROW.add(h); }
}
const pullArrows = () => { arrows.forEach(a => scene.remove(a)); arrows.length = 0; };

// ---------- state ----------
const S = { mode: 'home', round: null, eye: V3([0, 1.6, 0]), dir: V3([0, 0, -1]), up: V3([0, 1, 0]), flying: null, dial: 20, setup: null, sensors: false };
const det = new K.ReleaseDetector(cfg.jolt);
const toTarget = () => V3(world.target).sub(S.eye).normalize();

function openMenu(screen) {
  lower();
  S.mode = 'menu'; menu.mesh.visible = true; hud.mesh.visible = false; menu.hover = null; menu.draw(screen); det.reset();
  layout();
  tip('');
}
const tip = s => { $('tip').textContent = s; };

// ---------- menu screens ----------
const head = (p, t, back) => { p.text(t, 50, 92, 58, '#fff', true); if (back) p.button('Back', p.w - 210, 40, 160, 72, () => openMenu(back)); };
function homeScreen(g, p) {
  head(p, 'Full Draw');
  let y = 140; const row = (l, sub, fn, on) => { p.button(l, 50, y, 1000, 106, fn, { sub, on, size: 36 }); y += 118; };
  if (S.round && !S.round.done) row('Resume round', S.round.label, () => play());
  const needs = S.sensors && !cfg.cal;
  if (needs) row('Set up my bow', 'Do this first. It takes under a minute.', startSetup, true);
  row('Indoor 3-spot', '20 yards, three spots, two-minute ends', () => openMenu(indoorScreen));
  row('Mountain 3D course', 'Ten courses, 4 to 150 yards, day and night', () => openMenu(courseScreen));
  if (!needs) row('Set up my bow', cfg.cal ? 'Done. Redo it if you move the phone on the bow.' : 'For shooting with the phone on your bow', startSetup);
  row('My sight', `${PRESETS[cfg.kit]?.name ?? 'My custom build'}: ${PINS[cfg.bow.pins][0]}, ${pinName(cfg.bow.size)} ${info.n > 1 ? 'pins' : 'pin'}`, () => openMenu(sightScreen));
  row('Settings', 'View, my arrow, pin glow, bow movement, release feel', () => openMenu(settingsScreen));
}
function indoorScreen(g, p) {
  head(p, 'Indoor 3-spot', homeScreen);
  let y = p.para('Shoot one arrow at each spot. Two in the same spot and the higher one is lost.', 50, 160, 1000);
  p.text('Venue', 50, y + 48, 30, '#c9c8b8'); [[false, 'Ballroom'], [true, 'Finals stage']].forEach(([v, l], i) => p.button(l, 190 + i * 435, y, 425, 76, () => { cfg.stage = v; saveCfg(); setWorld(makeHall(v)); world.setClock('READY', '#37c24a'); p.redraw(); }, { on: !!cfg.stage === v })); y += 100;
  for (const [id, l, sub, ends] of [['practice', 'Practice', '3 ends, no clock', 3], ['day', 'One day: 300 round', '10 ends of 3 arrows, 2 minutes per end', 10], ['full', 'Full tournament: 900', 'Three days of 10 ends. Day 3 is on the finals stage', 30]]) {
    p.button(l, 50, y, 1000, 122, () => begin(new Indoor(id, l, ends)), { sub: sub + (best[id] ? `  ·  Best ${best[id]}` : ''), size: 38 }); y += 138;
  }
}
const pick = { course: 'texas', count: 10 };
const ahead = r => { preload(r.list[0].animal); fetchScenery(r.list[0].look, r.list[0].drawn); };
function courseScreen(g, p) {
  ahead(pick.next?.id === pick.course && pick.next.count === pick.count ? pick.next : pick.next = new Course(pick.course, pick.count));   // the next round is drawn up now, so its first target is ready in time
  head(p, 'Mountain 3D course', homeScreen);
  Object.entries(K.COURSES).forEach(([id, c], i) => p.button(c.name, 50 + i % 6 * 168, 130 + Math.floor(i / 6) * 112, 160, 102, () => { pick.course = id; p.redraw(); }, { sub: `${c.min}-${c.max} yd`, on: pick.course === id, size: 20 }));
  const c = K.COURSES[pick.course]; p.text(c.about, 50, 392, 30, '#f4f1e6');
  [5, 10, 25].forEach((n, i) => p.button(`${n} targets`, 50 + i * 340, 415, 320, 76, () => { pick.count = n; p.redraw(); }, { on: pick.count === n }));
  p.text('Sight', 50, 534, 30, '#c9c8b8');
  [['auto', 'Auto', 'Sets itself'], ['known', 'Dial it', 'Distance shown'], ['unknown', 'Judge it', 'No distance']].forEach(([id, l, s], i) => p.button(l, 50 + i * 340, 550, 320, 98, () => { cfg.sight = id; saveCfg(); p.redraw(); }, { sub: s, on: cfg.sight === id }));
  const b = best[`${pick.course}${pick.count}${cfg.sight}`];
  p.text(b ? `Your best: ${b} of ${pick.count * (c.top ?? 12)}` : 'No score yet for this course', 50, 686, 28, '#c9c8b8');
  p.button('Start course', 50, 700, 1000, 110, () => { const r = new Course(pick.course, pick.count, pick.next.seed); pick.next = null; begin(r); }, { size: 40 });
}
const pinName = v => v.toFixed(3).slice(1);
const setBow = (k, v) => { cfg.bow[k] = v; if (k === 'pins' && PRESETS[cfg.kit]) cfg.bow.dia = kitWidth(cfg.kit, v); saveCfg(); buildSight(); menu.redraw(); };
function sightPreview(g, p, tab) {
  head(p, tab ? 'My build' : 'My sight', tab ? sightScreen : homeScreen);
  if (tab) [['Housing', housingScreen], ['Pins', pinScreen]].forEach(([l, f], i) => p.button(l, 420 + i * 215, 40, 200, 72, () => openMenu(f), { on: tab === f, size: 28 }));
  const R = 206 / (info.peepRatio * 1.2), x = 262, y = 372; g.save(); g.beginPath(); g.arc(x, y, 212, 0, 7); g.clip();
  const sky = g.createLinearGradient(0, y - 210, 0, y + 210); sky.addColorStop(0, '#9cc7e0'); sky.addColorStop(0.55, '#d8e4d4'); sky.addColorStop(0.56, '#8c9a55'); sky.addColorStop(1, '#5e6c36'); g.fillStyle = sky; g.fillRect(x - 212, y - 212, 424, 424);
  const f = R * 0.2 * info.lens; ['#45b1e6', '#ee3b30', '#fbe62f'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(x, y - info.offsets[0] * R, f * (1 - i * 0.33), 0, 7); g.fill(); });
  drawSight(g, x, y, R, cfg.bow, info, { bubble: true, glow: GLOW[glow()] }); g.restore();
}
function opts(p, label, x, y, w, list, key, size = 28) {
  p.text(label, x, y - 12, 26, '#c9c8b8'); const b = w / list.length; list.forEach(([v, t], i) => p.button(t, x + i * b, y, b - 12, 72, () => setBow(key, v), { on: cfg.bow[key] === v, size }));
}
// ready made sights first, then the one the archer builds
function sightScreen(g, p) {
  sightPreview(g, p); const kit = PRESETS[cfg.kit]; p.button('My arrow, pin gaps', 510, 40, 350, 72, () => toArrow(sightScreen), { size: 28 });
  [...Object.entries(PRESETS).map(([id, k]) => [id, k.name, k.about]), ['custom', 'My custom build', 'Pick every part yourself']].forEach(([id, l, sub], i) => p.button(l, 510, 134 + i * 88, 545, 80, () => { pickKit(cfg, id); saveCfg(); buildSight(); p.redraw(); }, { sub, on: cfg.kit === id, size: 30 }));
  if (!kit) { p.button('Change my build', 50, 660, 1000, 100, () => openMenu(housingScreen), { size: 36 }); return; }
  opts(p, 'Pins', 50, 624, 1012, kit.pins.map(v => [v, PINS[v][0]]), 'pins', 26);
  const rows = []; if (kit.sizes.length > 1) rows.push(['Pin size', kit.sizes.map(v => [v, pinName(v)]), 'size']); if (kit.rings.length > 1) rows.push(['Ring', kit.rings.map(k => [k, k[0].toUpperCase() + k.slice(1)]), 'ring']);
  if (info.n > 1) rows.push(['Top pin, yd', [[20, '20'], [25, '25'], [30, '30']], 'top'], ['Pin gap, yd', [[5, '5'], [10, '10']], 'gap']); rows.push(['Bow hand', [['right', 'Right'], ['left', 'Left']], 'side']);
  const each = Math.min(120, 1012 / rows.reduce((n, r) => n + r[1].length + 0.25, -0.25)); let x = 50; for (const [l, list, key] of rows) { opts(p, l, x, 742, each * list.length, list, key, 23); x += each * (list.length + 0.25); }
}
// The archer's own arrow and bow. The pin gaps are worked out from these, just as on a real sight.
const ARROW_ROWS = [['speed', 'Arrow speed', 'fps', 150, 400, 1, 10], ['grains', 'Arrow weight', 'grains', 200, 900, 5, 25], ['peep', 'Peep above arrow', 'in', 2, 7, 0.25, 0], ['reach', 'Eye to sight', 'in', 22, 38, 0.5, 0]];
const arrowBack = { to: null, next: null }, setAdvanced = v => { cfg.advanced = v; useArrow(); saveCfg(); buildSight(); };
function arrowScreen(g, p) {
  head(p, 'My arrow', arrowBack.to);
  if (arrowBack.next) p.button('Next', 670, 40, 200, 72, arrowBack.next, { on: true, size: 32 });   // on the way through bow setup
  else [[false, 'Standard'], [true, 'Advanced']].forEach(([v, l], i) => p.button(l, 420 + i * 215, 40, 200, 72, () => { setAdvanced(v); p.redraw(); }, { on: !!cfg.advanced === v, size: 28 }));
  if (!cfg.advanced) {
    p.text(`${RIG.grains} grain arrow at ${RIG.speed} fps`, 50, 230, 50, '#ffb21a', true); let y = p.para('Nothing to set up. Your pins are spread apart so they are easy to tell from each other, and each one still hits at its own yardage.', 50, 300, 1000, 34);
    y = p.para('Want your own setup? Tap Advanced to put in your arrow speed, arrow weight, peep height and draw, and see the real gaps between your pins.', 50, y + 30, 1000, 34); return;
  }
  ARROW_ROWS.forEach(([key, label, unit, lo, hi, small, big], i) => {
    const y = 134 + i * 92, box = cfg.own, put = v => { if (!Number.isFinite(v)) return; box[key] = Math.max(lo, Math.min(hi, Math.round(v * 100) / 100)); useArrow(); saveCfg(); buildSight(); p.redraw(); };
    p.text(label, 50, y + 52, 32); const b = (t, x, d) => p.button(t, x, y, 100, 78, () => put(box[key] + d), { size: 28 });
    if (big) { b(`−${big}`, 370, -big); b(`+${big}`, 950, big); } b(`−${small}`, 482, -small); b(`+${small}`, 838, small);
    p.button(`${box[key]} ${unit}`, 594, y, 232, 78, () => put(parseFloat(prompt(`${label}, ${unit}`, box[key]))), { size: 32 });
  });
  p.text('Tap a number to type it in.', 50, 520, 26, '#c9c8b8');
  [['real', 'Real pin gaps'], ['wide', 'Wider, easier to see']].forEach(([v, t], i) => p.button(t, 50 + i * 506, 540, 494, 76, () => { cfg.own.spacing = v; saveCfg(); buildSight(); p.redraw(); }, { on: cfg.own.spacing === v, size: 30 }));
  if (info.n < 2) { p.para('Your sight has one pin, so it has no gaps. Pick a sight with more pins to see them.', 50, 670, 1000, 30); return; }
  p.text('Real gaps for your pins', 50, 664, 28, '#c9c8b8'); const w = 1012 / info.gaps.length;
  info.gaps.forEach((d, i) => { p.text(`${d.toFixed(3).replace(/^0/, '')} in`, 50 + i * w, 716, 44, '#ffb21a', true); p.text(`${info.yards[i]} to ${info.yards[i + 1]} yd`, 50 + i * w, 752, 26, '#f4f1e6'); });
  if (info.squeezed) p.text('These pins would not fit in this housing, so they are drawn a little closer.', 50, 800, 27, '#ffc48f');
}
const toArrow = (from, next = null) => { arrowBack.to = from; arrowBack.next = next; openMenu(arrowScreen); };
function pinScreen(g, p) {
  sightPreview(g, p, pinScreen);
  Object.entries(PINS).forEach(([id, [l]], i) => p.button(l, 510, 140 + i * 67, 545, 59, () => setBow('pins', id), { on: cfg.bow.pins === id, size: 30 }));
  opts(p, 'Pin size, inches', 50, 658, 480, PIN_SIZES.map(v => [v, pinName(v)]), 'size', 32);
  p.text('Pin colors, top to bottom. Tap to change.', 545, 646, 26, '#c9c8b8'); const names = Object.keys(COLORS);
  for (let i = 0; i < info.n; i++) { const x = 545 + i * 103; p.button('', x, 658, 93, 72, () => { cfg.bow.colors[i] = names[(names.indexOf(cfg.bow.colors[i]) + 1) % names.length]; setBow('colors', cfg.bow.colors); }); g.fillStyle = COLORS[cfg.bow.colors[i]]; g.beginPath(); g.arc(x + 46, 694, 20, 0, 7); g.fill(); }
  if (info.n > 1) { opts(p, 'Top pin, yards', 50, 772, 330, [[20, '20'], [25, '25'], [30, '30']], 'top'); opts(p, 'Yards between pins', 400, 772, 240, [[5, '5'], [10, '10']], 'gap'); p.text(`Pins: ${info.yards.join(', ')} yd`, 665, 818, 30); }
  else p.text('One pin. Dial it to the distance, or let Auto do it.', 50, 800, 30, '#c9c8b8');
}
function housingScreen(g, p) {
  sightPreview(g, p, housingScreen);
  Object.entries(HOUSINGS).forEach(([v, t], i) => p.button(t, 510 + i % 4 * 139, 140 + (i >> 2) * 70, 127, 62, () => setBow('housing', v), { on: cfg.bow.housing === v, size: 23 }));
  opts(p, 'Sight ring', 510, 312, 557, Object.keys(RINGS).filter(k => k !== 'striped' || /boonie|roti/.test(cfg.bow.housing)).map(k => [k, k[0].toUpperCase() + k.slice(1)]), 'ring', 21);
  opts(p, 'Inside width', 510, 434, 557, [[1.75, '1.75 in'], [2, '2 in']], 'dia');
  opts(p, 'Peep', 510, 556, 557, [['snug', 'Tight to housing'], ['open', 'Open']], 'fit', 26);
  opts(p, 'Lens', 50, 690, 490, [[1, 'None'], [2, '2x'], [4, '4x']], 'lens'); opts(p, 'Bow', 560, 690, 507, [['right', 'Right-handed'], ['left', 'Left-handed']], 'side', 26);
  if (info.lens < cfg.bow.lens) p.text(`These pins are too spread out for ${cfg.bow.lens}x, so ${info.lens > 1 ? info.lens + 'x' : 'no lens'} is used.`, 50, 812, 28, '#ffc48f');
}
function settingsScreen(g, p) {
  head(p, 'Settings', homeScreen);
  let y = 138; const row = (l, opts, key) => { p.text(l, 50, y + 58, 32); const w = 660 / opts.length; opts.forEach(([v, t], i) => p.button(t, 390 + i * w, y, w - 14, 82, () => { cfg[key] = v; saveCfg(); layout(); p.redraw(); }, { on: (key === 'glow' ? glow() : cfg[key]) === v, size: 29 })); y += 95; };
  row('View', [['wide', 'Wide'], ['life', 'Life size'], ['close', 'Close']], 'view');
  row('Pin glow', [['true', 'True size'], ['bright', 'Bright'], ['max', 'Brightest']], 'glow');
  row('Bow movement', [['real', 'Real'], ['steady', 'Steady'], ['extra', 'Extra steady']], 'steady');
  p.text('My arrow', 50, y + 58, 32); p.button(`${cfg.advanced ? 'Advanced' : 'Standard'}: ${rig().grains} grains, ${rig().speed} fps`, 390, y, 646, 82, () => toArrow(settingsScreen), { size: 29 }); y += 95;
  row('When the bow tilts', [['pin', 'Arrow hits the pin'], ['real', 'Arrow drifts']], 'cant');
  p.text('Release jolt', 50, y + 58, 32); const set = d => { cfg.jolt = Math.max(5, Math.min(100, cfg.jolt + d)); saveCfg(); p.redraw(); };
  p.button('−', 390, y, 110, 95, () => set(-2)); p.text(String(Math.round(cfg.jolt)), 575, y + 62, 42, '#fff', true, 'center'); p.button('+', 650, y, 110, 95, () => set(2));
  p.para('Lower the jolt if releases are missed. Raise it if arrows fire by themselves. Bow setup picks it for you.', 50, y + 128, 1000, 27);
}
function resultScreen(r) {
  return (g, p) => {
    head(p, r.done ? 'Final score' : 'Score');
    p.text(String(r.total), 50, 320, 190, '#ffb21a', true); p.text(r.summary(), 50, 390, 36, '#f4f1e6');
    p.text(r.newBest ? 'New personal best' : `Personal best: ${best[r.key]}`, 50, 450, 32, '#c9c8b8');
    p.button('Shoot it again', 50, 540, 1000, 110, () => begin(r.again()), { size: 38 }); p.button('Main menu', 50, 670, 1000, 110, () => openMenu(homeScreen), { size: 38 });
  };
}

// ---------- rounds ----------
function begin(r) {
  if (!r.list) { S.round = r; r.start(); return play(); }
  waiting = r; const go = () => { if (waiting !== r) return; waiting = null; S.round = r; r.start(); play(); };
  openMenu((g, p) => { head(p, 'Setting out the targets', (g, p) => { waiting = null; courseScreen(g, p); }); p.text('One moment.', 50, 240, 40, '#f4f1e6'); });
  return Promise.all([loadTargets(r.list.map(s => s.animal)), Promise.race([fetchScenery(r.list[0].look, r.list[0].drawn), new Promise(q => setTimeout(q, isSpot(r.list[0].look) ? 12000 : 6000))])]).then(go).catch(e => { console.error(e); waiting = null; openMenu((g, p) => { head(p, 'That did not start', homeScreen); p.text('Check your signal, then try again.', 50, 240, 40, '#f4f1e6'); p.button('Try again', 50, 320, 1000, 110, () => begin(r.again()), { size: 38 }); }); });
}
let waiting = null;
function play() {
  
  buildSight();   // the dial depends on the current pins
  if (S.round instanceof Indoor) S.dial = dialForTop(info, 20, speed()); else S.round.setSight();
  S.mode = 'play'; S.setup = null; menu.mesh.visible = false; hud.mesh.visible = true; det.threshold = cfg.jolt; det.reset(); S.round.hud(); layout(); face();
  tip(S.sensors ? 'Aim with the bow, hold steady, release.' : 'Drag to aim. Hold still a moment, then let go to shoot.');
}
function finish(r) {
  r.done = true; const old = best[r.key] || 0; r.newBest = r.total > old; if (r.newBest) { best[r.key] = r.total; save('fulldraw.best', best); }
  sound.good(); if (r.list) ahead(r.again()); openMenu(resultScreen(r));
}

function hudButtons(p) {
  if (S.sensors) p.button('Center', 325, 550, 150, 72, () => face(true), { size: 27 });
  p.button('Menu', 490, 550, 130, 72, () => openMenu(homeScreen), { size: 27 });
}

class Indoor {
  constructor(key, label, ends) { Object.assign(this, { key, name: label, ends, end: 0, total: 0, xs: 0, shots: [], days: [0, 0, 0], done: false, aimFor: 20 }); }
  get label() { return `${this.name}, end ${Math.min(this.end + 1, this.ends)} of ${this.ends}`; }
  get timed() { return this.key !== 'practice'; }
  again() { return new Indoor(this.key, this.name, this.ends); }
  summary() { return `out of ${this.ends * 30}, with ${this.xs} X${this.xs === 1 ? '' : 's'}`; }
  start() { setWorld(makeHall(!!cfg.stage)); this.phaseTo('ready', this.timed ? 20 : 6); face(); if (this.timed) sound.buzz(2); }
  phaseTo(p, t) { this.phase = p; this.t = t; this.sec = null; if (S.mode === 'play') this.hud(); }
  get canShoot() { return this.phase === 'shoot' && this.shots.length < 3; }
  update(dt) {
    if (this.phase === 'shoot' && !this.timed) { world.setClock('OPEN', '#37c24a'); if (this.shots.length === 3 && !S.flying) this.score(); return; }
    if (this.phase === 'shoot' && this.shots.length === 3 && !S.flying) return this.score();
    this.t -= dt; const s = Math.max(0, Math.ceil(this.t));
    if (s !== this.sec) { this.sec = s; world.setClock(String(s), this.phase !== 'shoot' ? '#e0332b' : s <= 30 ? '#f2b51d' : '#37c24a'); if (this.phase === 'ready' && s <= 3 && s > 0) sound.tick(); }
    if (this.t > 0) return;
    if (this.phase === 'ready') { this.phaseTo('shoot', 120); if (this.timed) sound.buzz(1); }
    else if (this.phase === 'shoot') { if (!S.flying) { if (this.timed) sound.buzz(3); this.score(); } }
    else { pullArrows(); this.shots = []; this.end++; if (this.end >= this.ends) return finish(this); const newDay = this.timed && this.end % 10 === 0; if (this.end === 20 && !cfg.stage) setWorld(makeHall(true)); this.phaseTo('ready', this.timed ? newDay ? 25 : 12 : 3); if (this.timed) sound.buzz(2); }
  }
  landed(h) {
    const f = h.face, s = f ? K.scoreIndoor(f.x, f.y) : { spot: -1, score: 0, x: false }, near = f && Math.abs(f.x) < 0.23 && Math.abs(f.y) < 0.23;
    this.shots.push({ spot: s.spot, score: s.score, isX: s.x, px: near ? f.x : null, py: f?.y }); this.hud();
  }
  score() { const r = K.scoreEnd(this.shots.map(a => ({ ...a, x: a.isX }))); this.total += r.total; this.xs += r.xs; this.days[Math.floor(this.end / 10)] += r.total; this.endTotal = r.total; this.phaseTo('score', 7); }
  hud() {
    hud.draw((g, p) => {
      p.text(this.key === 'full' ? `Day ${Math.floor(this.end / 10) + 1}, end ${this.end % 10 + 1} of 10` : `End ${this.end + 1} of ${this.ends}`, 30, 60, 38, '#fff', true);
      p.text(this.phase === 'ready' ? 'Get ready' : this.phase === 'score' ? `End score ${this.endTotal}` : `Arrow ${Math.min(3, this.shots.length + 1)} of 3`, 30, 108, 32, this.phase === 'shoot' ? '#8be36a' : '#ffb21a');
      g.fillStyle = '#f7f5ee'; g.beginPath(); g.roundRect(30, 135, 390, 390, 12); g.fill(); drawFace(g, 225, 330, 390 / 0.47, this.shots.filter(s => s.px != null).map(s => ({ x: s.px, y: s.py })));
      const r = K.scoreEnd(this.shots.map(a => ({ ...a, x: a.isX })));
      r.arrows.forEach((a, i) => p.text(a.isX ? 'X' : a.score || 'M', 525, 215 + i * 95, 66, a.counts ? '#fff' : '#77705f', true, 'center'));
      p.text(`Total ${this.total}`, 30, 605, 44, '#ffb21a', true); p.text(`${this.xs} X`, 525, 500, 34, '#c9c8b8', false, 'center');
      hudButtons(p);
    });
  }
}
class Course {
  constructor(id, count, seed = Math.random() * 1e9 | 0) { Object.assign(this, { id, count, seed, i: 0, total: 0, card: [], done: false, key: `${id}${count}${cfg.sight}`, sight: cfg.sight }); this.list = K.makeCourse(id, count, seed); }
  get st() { return this.list[this.i]; }
  get label() { return `${K.COURSES[this.id].name}, target ${this.i + 1} of ${this.count}`; }
  again() { return this.after ??= new Course(this.id, this.count); }
  get top() { return K.COURSES[this.id].top ?? 12; }
  summary() { return `out of ${this.count * this.top}, with ${this.card.filter(s => s === this.top).length} ${this.top === 11 ? 'elevens' : 'twelves'}`; }
  start() { prepare(this.list[0].look); this.next(); (async () => { for (const s of this.list) await (isSpot(s.look) ? download(s.look) : fetchScenery(s.look, s.drawn)); })(); }
  next() {
    lower();
    setWorld(makeStation(this.st, this.id)); const after = this.list[this.i + 1]; if (after && isSpot(after.look)) setTimeout(() => fetchScenery(after.look, after.drawn), 1200); this.last = null; this.phase = 'shoot'; this.t = 0;
    const d = V3(world.target).sub(S.eye).length() / K.YD; this.los = d; this.aimFor = K.shootExact(arr(S.eye), world.target, speed());
    this.dial = null; this.setSight();
    face(); if (S.mode === 'play') this.hud();
  }
  // keep a hand-dialed setting for this target, but follow any change of pins
  setSight() { const a = autoDial(info, this.aimFor), c = K.COURSES[this.id]; this.tip = a.tip; if (this.sight === 'auto') S.dial = a.dial; else { if (this.pins !== info.last) this.dial = null; S.dial = this.dial ??= info.n > 1 ? info.last : Math.round((c.min + c.max) / 2); this.pins = info.last; } }
  get canShoot() { return this.phase === 'shoot'; }
  turn(n) { if (this.sight === 'auto' || this.phase !== 'shoot') return; S.dial = this.dial = Math.max(info.last > 20 ? info.last : 10, Math.min(160, S.dial + n)); sound.tick(); this.hud(); }
  update(dt) { if (this.phase !== 'score') return; this.t -= dt; const n = this.list[this.i + 1]; if (this.t > 0 || (n && this.t > -8 && !(targetReady(n.animal) && sceneryReady(n.look)))) return; pullArrows(); if (++this.i >= this.count) { this.i--; return finish(this); } this.next(); }
  landed(h) {
    const a = h.animal, s = a ? Math.min(this.top, K.scoreAnimal(world.animal.vital, a.x, a.y)) : 0;
    this.last = { ...a, score: s, hit: !!a, why: h.steel ? 'Hit the steel. That arrow is broken.' : h.tree ? 'Hit a tree.' : h.water ? 'In the lake.' : '' }; this.card.push(s); this.total += s; this.phase = 'score'; this.t = 6; const n = this.list[this.i + 1]; if (n) setTimeout(() => targetReady(n.animal) && getAnimal(n.animal), 1500); if (s >= 10) sound.good(); this.hud();
  }
  hud() {
    hud.draw((g, p) => {
      p.text(`Target ${this.i + 1} of ${this.count}`, 30, 60, 38, '#fff', true); p.text(world.animal.name, 30, 106, 32, '#c9c8b8'); if (!this.last && this.st.name) p.text(this.st.name.replace('Novelty: ', 'Novelty shot: '), 30, 146, 27, this.st.name.startsWith('Nov') ? '#ffb21a' : '#8f937f');
      if (this.last) {
        g.save(); g.beginPath(); g.rect(20, 120, 600, 330); g.clip(); const P = drawAnimal(g, world.animal, 30, 125, 580, 320); if (this.last.hit) mark(g, ...P(this.last.x, this.last.y), 9); g.restore();
        p.text(this.last.score ? String(this.last.score) : 'Miss', 610, 70, 66, this.last.score >= 10 ? '#8be36a' : '#ffb21a', true, 'right');
        p.text(`It was ${Math.round(this.los)} yd. Shot like ${Math.round(this.aimFor)}.${info.n === 1 ? ` Sight at ${Math.round(S.dial)}.` : ''}`, 30, 500, 28, '#c9c8b8'); if (this.last.why) p.text(this.last.why, 30, 536, 27, '#ffb21a');
      } else {
        p.button('Binos', 440, 26, 172, 84, raise, { size: 32, on: true });
        p.text(this.sight === 'unknown' ? '? yd' : `${Math.round(this.los)} yd`, 30, 270, 130, '#fff', true);
        const deg = Math.round(Math.asin((world.target[1] - S.eye.y) / (this.los * K.YD)) * 57.3);
        p.text(this.sight === 'unknown' ? 'Judge the distance' : Math.abs(deg) < 3 ? 'Nearly level' : `${Math.abs(deg)}° ${deg > 0 ? 'uphill' : 'downhill'}, shoots like ${Math.round(this.aimFor)} yd`, 30, 325, 32, '#c9c8b8');
        p.text(info.n === 1 ? `Sight: ${Math.round(S.dial)} yd` : this.sight === 'auto' ? 'Sight' : `Bottom pin: ${Math.round(S.dial)} yd`, 30, 420, 40, '#8be36a', true);
        if (this.sight === 'auto') p.text(this.tip, 30, 468, 34, '#f4f1e6'); else [['−5', -5], ['−1', -1], ['+1', 1], ['+5', 5]].forEach(([l, n], i) => p.button(l, 30 + i * 148, 445, 134, 90, () => this.turn(n), { size: 38 }));
      }
      p.text(`Total ${this.total}`, 30, 605, 40, '#ffb21a', true); hudButtons(p);
    });
  }
}

// ---------- binoculars ----------
// They come up already on the target with the scoring rings lit, and moving the bow (or a finger) looks around.
const LOOKS = ['Whole target', 'Rings', 'Close up'], bino = { zoom: 1, view: 0, yaw: 0, pitch: 0, from: null, keep: null };
function raise() {
  if (S.mode !== 'play' || S.flying || S.bino || !world.looks) return;
  Object.assign(bino, { zoom: 1, view: world.looks[0] * 2.2, yaw: 0, pitch: 0, from: S.dir.clone(), keep: [touch.yaw, touch.pitch] }); touch.down = false;
  S.bino = true; FOAM_RINGS.value = 1; hud.mesh.visible = lens.visible = false; $('bino').hidden = false; binoText(); det.reset(); tip('');
}
function lower() {
  if (!S.bino) return; S.bino = false; FOAM_RINGS.value = 0; $('bino').hidden = true; [touch.yaw, touch.pitch] = bino.keep; touch.down = false; det.reset(); hud.mesh.visible = S.mode === 'play'; layout();
  if (S.mode === 'play') tip(S.sensors ? 'Aim with the bow, hold steady, release.' : 'Drag to aim. Hold still a moment, then let go to shoot.');
}
const binoText = () => { $('zoom').textContent = `Zoom: ${LOOKS[bino.zoom]}`; };
$('zoom').onclick = () => { bino.zoom = (bino.zoom + 1) % 3; binoText(); sound.tick(); };
$('lower').onclick = () => { sound.tick(); lower(); };
function lookThrough(dt) {
  const t = V3(world.target).sub(S.eye), far = t.length(); bino.view += (world.looks[bino.zoom] - bino.view) * (1 - Math.exp(-dt * 7));
  const half = Math.atan(bino.view / 2 / far), flat = v => Math.atan2(-v.x, -v.z), turn = flat(S.dir) - flat(bino.from), gain = half / 0.1;   // the closer the zoom, the gentler the movement
  const lim = half * 2.2, clamp = v => Math.max(-lim, Math.min(lim, v)), y = clamp(Math.atan2(Math.sin(turn), Math.cos(turn)) * gain), p = clamp((Math.asin(S.dir.y) - Math.asin(bino.from.y)) * gain), k = 1 - Math.exp(-dt * 9);
  bino.yaw += (y - bino.yaw) * k; bino.pitch += (p - bino.pitch) * k; const a = flat(t) + bino.yaw, b = Math.asin(t.y / far) + bino.pitch;
  camera.position.copy(S.eye); camera.up.set(0, 1, 0); camera.lookAt(S.eye.x - Math.sin(a) * Math.cos(b), S.eye.y + Math.sin(b), S.eye.z - Math.cos(a) * Math.cos(b));
  camera.fov = 2 * Math.atan(Math.tan(half) * (high > wide ? high / wide : 1)) * 57.2958; camera.updateProjectionMatrix(); lens.visible = false;
}

// ---------- shooting ----------
function shoot(dir = S.dir, up = S.up) {
  if (S.mode !== 'play' || S.flying || S.bino || !S.round?.canShoot) return;
  const m = ARROW.clone(); scene.add(m); arrows.push(m);
  S.flying = { a: launchFrom(info, S.dial, speed(), arr(S.eye), arr(dir), arr(up), S.round.aimFor, cfg.cant === 'real'), m, t: 0 }; sound.shot();
}
function fly(dt) {
  const f = S.flying; if (!f) return; let left = Math.min(dt, 0.05); f.t += left;
  while (left > 1e-6) {
    const h = Math.min(left, K.STEP), from = f.a.p; K.stepArrow(f.a, h); left -= h;
    const hit = world.hit(from, f.a.p);
    const face = p => { f.m.position.set(...p); f.m.lookAt(p[0] - f.a.v[0], p[1] - f.a.v[1], p[2] - f.a.v[2]); };
    if (hit || f.t > 4) {
      const p = hit ? hit.p : f.a.p; face(p); f.m.translateZ(-0.12); S.flying = null; const steel = hit?.animal && world.animal?.steel && K.scoreAnimal(world.animal.vital, hit.animal.x, hit.animal.y) === 0;
      if (steel) { sound.clang(-p[2]); f.m.visible = false; } else if (hit?.water) { sound.splash(-p[2]); f.m.visible = false; } else sound.thud(-p[2]); S.round.landed({ ...hit, steel }); return;
    }
    face(f.a.p);
  }
}

// ---------- bow setup ----------
function setupChoice(g, p) {
  head(p, 'Set up my bow', homeScreen);
  p.button('Standard setup', 50, 190, 1000, 190, () => { setAdvanced(false); mountPhone(); }, { sub: `${RIG.grains} grain arrow at ${RIG.speed} fps, pins spread apart. Just shoot.`, on: !cfg.advanced, size: 46 });
  p.button('Advanced setup', 50, 410, 1000, 190, () => { setAdvanced(true); toArrow(setupChoice, mountPhone); }, { sub: 'Put in your own speed, arrow weight and peep height, and see your real pin gaps.', on: !!cfg.advanced, size: 46 });
  p.para('You can switch any time under Settings, My arrow.', 50, 690, 1000, 32);
}
const startSetup = () => openMenu(setupChoice);
function mountPhone() {
  openMenu((g, p) => {
    head(p, 'Set up my bow', setupChoice);
    if (!S.sensors) { p.para('No motion sensors are running. Open this page on the phone that goes on your bow, in Chrome or Safari, and tap Use my bow.', 50, 190, 1000, 36); return; }
    let y = 180; for (const t of ['1. Mount the phone tightly on the bow, screen toward you.', '2. Tap Start, draw, and hold the bow level and upright until you hear two notes.', '3. Then make three normal releases, holding steady before each one. The app learns how hard your bow jolts.', 'Only release a training bow that is made for it. Never dry fire a real bow.']) y = p.para(t, 50, y, 1000, 37) + 18;
    p.button('Start', 50, 700, 1000, 110, () => { S.mode = 'setup'; S.setup = { step: 'wait', t: 6, h: [], jolts: [], peak: 0, until: 0 }; menu.mesh.visible = false; hud.mesh.visible = true; det.reset(); layout(); setupHud(); }, { size: 40 });
  });
}
function setupHud() {
  const s = S.setup; hud.draw((g, p) => {
    p.text('Bow setup', 30, 70, 44, '#fff', true);
    const t = s.step === 'wait' ? ['Pick up your bow and draw', String(Math.ceil(s.t))] : s.step === 'aim' ? [s.flat ? 'The back of the phone must face the target' : 'Hold the bow level and still', 'Hold'] : ['Hold steady, then release', `${s.jolts.length} of 3`];
    p.para(t[0], 30, 140, 580, 40, '#f4f1e6'); p.text(t[1], 30, 390, 120, '#ffb21a', true); p.button('Stop', 440, 550, 170, 72, () => openMenu(homeScreen), { size: 28 });
  });
}
function setupSample(now, acc) { // one motion reading
  const s = S.setup;
  if (s.step === 'aim') {
    const back = K.qrot(fusion.q, [0, 0, -1]), flat = Math.abs(back[1]) > 0.8; if (flat !== !!s.flat) { s.flat = flat; setupHud(); }
    s.h.push({ t: now, d: back }); while (s.h[0].t < now - 1.6) s.h.shift();
    if (flat || now - s.h[0].t < 1.45 || s.h.some(k => K.angleBetween(k.d, back) > 1.8)) return;
    // whatever way the phone is mounted, this pose is "level and upright"
    const inv = K.qinv(fusion.q), fwd = K.norm([back[0], 0, back[2]]);
    cfg.cal = { dir: K.qrot(inv, fwd), up: K.qrot(inv, [0, 1, 0]) }; saveCfg(); view = null; setWorldIndoor(); face(true); sound.good();
    s.step = 'learn'; det.reset(); det.threshold = 7; setupHud();
  } else if (s.step === 'learn') {
    if (s.until) { s.peak = Math.max(s.peak, acc); if (now > s.until) { s.jolts.push(s.peak); s.until = 0; sound.tick(); setupHud(); if (s.jolts.length === 3) learned(); } return; }
    const h = det.push({ t: now, acc, dir: arr(S.dir), up: arr(S.up), onTarget: true }); if (h) { s.peak = h.jolt; s.until = now + 0.2; }
  }
}
function setWorldIndoor() { if (world.kind !== 'indoor') { S.round = null; setWorld(makeHall(!!cfg.stage)); } }
function learned() {
  const mid = [...S.setup.jolts].sort((a, b) => a - b)[1]; cfg.jolt = Math.round(Math.max(7, Math.min(80, mid * 0.5))); det.threshold = cfg.jolt; saveCfg(); sound.good();
  openMenu((g, p) => { head(p, 'Your bow is ready'); let y = p.para(`Your releases jolt at about ${Math.round(mid)}. Arrows will fire above ${cfg.jolt}.`, 50, 190, 1000, 36) + 16; y = p.para('Center the sight housing in the peep and put the pin on the target. Keep the bubble centered so the bow is upright.', 50, y, 1000, 36) + 16; p.para('If the target drifts to one side, tap Center between arrows.', 50, y, 1000, 36); p.button('Choose an event', 50, 700, 1000, 110, () => openMenu(homeScreen), { size: 40 }); });
}

// ---------- phone sensors ----------
const fusion = new K.AimFusion(); let yaw0 = 0, view = null, lastMotion = 0, motions = 0;
const upAt = turn => { const a = ((screen.orientation?.angle ?? window.orientation ?? 0) + turn) * Math.PI / 180; return [Math.sin(a), Math.cos(a), 0]; }, screenUp = () => upAt(turned);
// Upright phone, upright picture; sideways phone, sideways picture. Normally the phone does this itself. If its
// auto-rotate is off, gravity says how it is held and the app turns its own picture.
let held = null, newHeld = null, heldSince = 0;           // held: which way is up on the phone, [x, y], once it is clear
function gravityWay() { if (!fusion.q) return null; const u = K.qrot(K.qinv(fusion.q), [0, 1, 0]); return Math.abs(u[0]) > 0.8 ? [Math.sign(u[0]), 0] : Math.abs(u[1]) > 0.8 ? [0, Math.sign(u[1])] : null; }
function watchTilt(now) {
  const way = gravityWay();
  if (!way || String(way) === String(held)) { newHeld = null; return; }
  if (String(way) !== String(newHeld)) { newHeld = way; heldSince = now; } else if (now - heldSince > 0.6) { held = way; newHeld = null; layout(); }   // a moment's wait lets the phone go first
}
function turnNeeded() {
  if (!held || !matchMedia('(pointer: coarse)').matches || !!held[0] === innerWidth > innerHeight) return 0;
  return K.dot([...held, 0], upAt(90)) > 0 ? 90 : -90;
}
// the bow setup only counts while the phone is held the way it was set up
function rawAim() { const c = cfg.cal && K.dot(cfg.cal.up, screenUp()) > 0.5 ? cfg.cal : null; return { d: K.qrot(fusion.q, c?.dir || [0, 0, -1]), u: K.qrot(fusion.q, c?.up || screenUp()) }; }
const spin = (v, a) => [v[0] * Math.cos(a) + v[2] * Math.sin(a), v[1], -v[0] * Math.sin(a) + v[2] * Math.cos(a)];
// A phone does not know which way the target is, only which way is up. Turn the scene so the target is
// in front. Left alone if it is already close, and never perfectly centered, so aiming stays your job.
function face(force) {
  const off = (Math.random() < 0.5 ? -1 : 1) * (0.035 + Math.random() * 0.035);
  if (!S.sensors) { const t = toTarget(); touch.yaw = Math.atan2(-t.x, -t.z) + off * 0.5; touch.pitch = Math.asin(t.y) + off * 0.3; return; }
  if (!fusion.q) return; const { d } = rawAim(), now = spin(d, yaw0), t = toTarget(), turn = Math.atan2(-t.x, -t.z) - Math.atan2(-now[0], -now[2]), diff = Math.atan2(Math.sin(turn), Math.cos(turn));
  if (force || Math.abs(diff) > 0.17) { yaw0 += diff + off; view = null; det.reset(); }
}
function onAngles(e) { if (e.alpha != null) fusion.angles(e.alpha, e.beta, e.gamma); }
function onMotion(e) {
  const now = performance.now() / 1000, dt = Math.min(0.1, now - lastMotion); lastMotion = now;
  const r = e.rotationRate, a = e.acceleration, g = e.accelerationIncludingGravity;
  if (a?.x == null && g?.x == null) return; motions++;
  if (!fusion.step(r?.alpha != null ? [r.alpha, r.beta, r.gamma] : null, dt)) return;
  watchTilt(now); if (!S.sensors) return;
  const acc = a?.x != null ? Math.hypot(a.x, a.y, a.z) : Math.abs(Math.hypot(g.x, g.y, g.z) - 9.81);
  const n = rawAim(), d = V3(spin(n.d, yaw0)), u = V3(spin(n.u, yaw0));
  const calm = cfg.steady === 'real' ? 0 : cfg.steady === 'extra' ? 2 : 1;
  if (!view) view = { d: d.clone(), u: u.clone() };
  const k = 1 - Math.exp(-dt * (1 + d.angleTo(view.d) * 57.3 * [4, 1.6, 0.8][calm]) / [0.05, 0.14, 0.26][calm]);   // steady when still, quick when moving
  view.d.lerp(d, k).normalize(); view.u.lerp(u, k).normalize(); S.dir.copy(view.d); S.up.copy(view.u);
  if (S.mode === 'setup') return setupSample(now, acc);
  if (S.mode !== 'play') return;
  const h = det.push({ t: now, acc, dir: arr(S.dir), up: arr(S.up), onTarget: S.round.canShoot && !S.flying && !S.bino && S.dir.angleTo(toTarget()) < 0.16 });
  if (h) shoot(V3(h.dir), V3(h.up));
}
async function startSensors() {
  // ask for both at once: iPhones only allow asking directly from a tap
  const ok = (await Promise.all([window.DeviceMotionEvent, window.DeviceOrientationEvent].map(async E => { try { return !E?.requestPermission || await E.requestPermission() === 'granted'; } catch { return false; } }))).every(Boolean);
  addEventListener('deviceorientation', onAngles); addEventListener('devicemotion', onMotion);
  for (let i = 0; i < 20 && !(motions > 2 && fusion.q); i++) await new Promise(r => setTimeout(r, 100));
  if (motions > 2 && fusion.q) return '';
  if (!ok) return 'Motion access was not allowed. Reload the page and allow it, or play by touch.';
  return motions ? 'This phone has no gyroscope, so it cannot aim. You can still play by touch.' : 'No motion sensors found. Open this page on the phone on your bow, or play by touch.';
}

// ---------- touch and mouse ----------
const touch = { x: 0, y: 0, down: false, at: 0, yaw: 0, pitch: 0 };
const cv = renderer.domElement, ndc = new THREE.Vector2(), raycaster = new THREE.Raycaster();
const at = e => turned === 90 ? [e.clientY, innerWidth - e.clientX] : turned ? [innerHeight - e.clientY, e.clientX] : [e.clientX, e.clientY];   // where a finger is on the turned picture
const hover = e => { const [x, y] = at(e); ndc.set(x / wide * 2 - 1, 1 - y / high * 2); camera.updateMatrixWorld(true); raycaster.setFromCamera(ndc, camera); return (S.mode === 'menu' ? menu : hud).point(raycaster) != null; };
cv.addEventListener('pointermove', e => {
  if (!touch.down) { if (e.pointerType === 'mouse') hover(e); return; }
  const k = info.fov / info.scale / 57.3 / (Math.min(wide, high) * peepPart / info.peepRatio), [x, y] = at(e), dx = (x - touch.x) * k, dy = (y - touch.y) * k; if (Math.abs(x - touch.x) + Math.abs(y - touch.y) > 3) touch.at = performance.now(); touch.x = x; touch.y = y;
  const s = e.pointerType === 'mouse' ? 1 : -1; touch.yaw -= dx * s; touch.pitch = Math.max(-1.2, Math.min(1.2, touch.pitch - dy * s));
});
cv.addEventListener('pointerdown', e => {
  sound.on(); if (!S.bino && hover(e)) { const p = S.mode === 'menu' ? menu : hud; p.click(); return; }
  if (S.mode !== 'play' || S.sensors) return; cv.setPointerCapture(e.pointerId); const [x, y] = at(e); Object.assign(touch, { down: true, at: performance.now(), x, y });
});
cv.addEventListener('pointerup', () => { if (touch.down && performance.now() - touch.at > 300) shoot(); touch.down = false; });
cv.addEventListener('pointercancel', () => { touch.down = false; });
addEventListener('wheel', e => { if (S.mode === 'play') S.round.turn?.(e.deltaY < 0 ? 1 : -1); }, { passive: true });
addEventListener('keydown', e => { if (S.mode !== 'play') return; if (e.key === 'Escape') S.bino ? lower() : openMenu(homeScreen); if (e.key === 'b') S.bino ? lower() : raise(); if (e.key === 'ArrowUp') S.round.turn?.(1); if (e.key === 'ArrowDown') S.round.turn?.(-1); });
function updateTouch(now) {
  const w = (touch.down ? 1 : 0.4) * (cfg.steady === 'real' ? 1 : cfg.steady === 'extra' ? 0.3 : 0.6), y = touch.yaw + w * (Math.sin(now * 1.7) * 0.0011 + Math.sin(now * 4.1) * 0.0004), p = touch.pitch + w * Math.sin(now * 2.3) * 0.001;   // a little natural sway
  S.dir.set(-Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p)); S.up.set(0, 1, 0);
}

// ---------- screen layout ----------
let peepPart = 0.9;                                     // width of the peep opening as a part of the screen's short side
let turned = 0, wide = innerWidth, high = innerHeight;  // turned: degrees the app turns its own picture when the phone does not
function layout() {
  const old = turned; turned = turnNeeded(); if (turned !== old) { view = null; det.reset(); }
  [wide, high] = turned ? [innerHeight, innerWidth] : [innerWidth, innerHeight];
  Object.assign($('app').style, { width: `${wide}px`, height: `${high}px`, transform: turned === 90 ? `translate(${innerWidth}px, 0) rotate(90deg)` : turned ? `translate(0, ${innerHeight}px) rotate(-90deg)` : 'none' });
  const w = wide, h = high, tall = h > w; camera.aspect = w / h;
  // Everything on screen shares one scale. Life size: a target looks as big on the phone as the real one
  // would at that distance, with the phone about 30 inches from your eye on the bow.
  const long1 = Math.max(w, h) / Math.min(w, h); peepPart = Math.max(0.6, S.sensors ? Math.min(0.98, long1 - 1.04) : Math.min(0.84, long1 - 1.08));   // on the bow the sight fills the screen from top to bottom
  const cssInch = matchMedia('(pointer: coarse)').matches ? 152 : 96, ringPx = r => Math.min(w, h) * peepPart / r;
  buildSight(); viewScale = Math.min(1.6, cfg.bow.dia * cssInch / ringPx(info.peepRatio) * { wide: 0.6, life: 1, close: 1.4 }[cfg.view]); buildSight();
  if (S.mode === 'play' || S.mode === 'setup') { const t = Math.tan(info.half) / viewScale * info.peepRatio / peepPart; camera.fov = 2 * Math.atan(tall ? t / camera.aspect : t) * 57.2958; } else camera.fov = tall ? 62 : 42;
  camera.updateProjectionMatrix(); renderer.setSize(w, h); if (S.bino) hud.mesh.visible = false;
  const H = 2 * LENS_D * Math.tan(camera.fov / 114.5916), W = H * camera.aspect, short = Math.min(W, H), long = Math.max(W, H), m = short * 0.025;
  lens.scale.setScalar(short * peepPart / 2 / info.peepRatio);
  const place = (p, size, x, y) => { const s = size / p.mesh.geometry.parameters.width; p.mesh.scale.setScalar(s); p.mesh.position.set(x, y, -LENS_D); };
  const side = Math.min(short * 0.9, (long - short * peepPart) / 2 - m * (tall ? 4 : 2));
  tall ? place(hud, side, 0, -H / 2 + side / 2 + m * 3) : place(hud, side, W / 2 - side / 2 - m, 0);
  place(menu, Math.min(W * 0.96, H * 0.94 * menu.w / menu.h), 0, 0);
}
const rotated = () => { held = gravityWay(); newHeld = null; view = null; layout(); };   // the phone turned the page itself
addEventListener('resize', rotated); screen.orientation?.addEventListener?.('change', rotated);

// ---------- frame ----------
// Smoothness comes first: if frames run slow, give up a little sharpness, then some grass.
let lastT = 0, frames = 0, spent = 0, counted = 0;
function easeOff(dt) {
  if (dt > 0.1 || S.mode !== 'play') return; spent += dt; if (++counted < 50) return;
  const avg = spent / counted; spent = counted = 0; if (avg < 0.0195 || level >= 4) return;
  level++; renderer.setPixelRatio(Math.min(devicePixelRatio, [2.5, 2, 1.6, 1.6, 1.2][level])); if (level >= 3) world.thin?.(); if (level === 2) rtLens.setSize(640, 640); layout();
}
function drawScope() {
  lens.visible = S.mode === 'play' || S.mode === 'setup' && S.setup.step === 'learn'; if (!lens.visible) return;
  const right = V3().crossVectors(S.dir, S.up), cant = Math.asin(Math.max(-1, Math.min(1, right.y))), vial = vialOf(cfg.bow), run = vial.run; bubble.position.set(Math.max(-run, Math.min(run, cant * 2.2 * run / 0.42)), vial.y, 0); bubble.scale.set(vial.h / VIAL.h, vial.h / VIAL.h, 1);
  // yellow arrow on the rim points to the target when it is outside the scope
  const t = toTarget(), up = V3().crossVectors(right, S.dir); pointer.visible = t.angleTo(S.dir) > info.half / viewScale * 0.95; pointer.rotation.z = Math.atan2(t.dot(up), t.dot(right));
  if (info.lens === 1) return;   // no lens: the housing is an open ring, nothing extra to draw
  lensCam.position.copy(camera.position); lensCam.quaternion.copy(camera.quaternion); lensCam.fov = 2 * Math.atan(Math.tan(info.half) / info.scale) * 57.2958; lensCam.updateProjectionMatrix(); lensCam.updateMatrixWorld();
  const hv = hud.mesh.visible; lens.visible = hud.mesh.visible = false; renderer.setRenderTarget(rtLens); renderer.render(scene, lensCam); renderer.setRenderTarget(null); lens.visible = true; hud.mesh.visible = hv;
}
renderer.setAnimationLoop(ms => {
  const now = ms / 1000, dt = Math.min(0.1, Math.max(0, now - lastT)); lastT = now;
  if (S.mode === 'setup' && S.setup.step === 'wait') { const s = S.setup, o = Math.ceil(s.t); s.t -= dt; if (Math.ceil(s.t) !== o) { sound.tick(); if (s.t <= 0) s.step = 'aim'; setupHud(); } }
  if (S.mode === 'play') { if (!S.sensors) updateTouch(now); fly(dt); if (S.mode === 'play') S.round.update(dt); }
  if (S.mode === 'play' || S.mode === 'setup') { camera.position.copy(S.eye); camera.up.copy(S.up); camera.lookAt(V3().copy(S.eye).add(S.dir)); }
  if (S.bino) lookThrough(dt);
  if (window.__fdSkip && frames++ % window.__fdSkip) return;   // used by the simulated-phone test
  if (world.wind) world.wind.value = now;
  if (!S.bino) drawScope(); renderer.render(scene, camera); easeOff(dt);
});

// ---------- start ----------
menu.mesh.visible = hud.mesh.visible = lens.visible = false;
buildSight(); setWorld(makeHall(!!cfg.stage)); world.setClock('READY', '#37c24a'); camera.position.copy(S.eye); camera.lookAt(...world.target); layout();
let lock; const stayOn = async () => { try { lock = await navigator.wakeLock?.request('screen'); } catch { /* screen may dim */ } };
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.mode !== 'home') { stayOn(); det.reset(); } });
async function enter() {
  sound.on(); stayOn(); $('home').hidden = true; $('bar').style.display = 'flex';
  try { await document.documentElement.requestFullscreen?.(); } catch { /* fine without */ }
  layout(); openMenu(homeScreen);
}
$('bow').onclick = async () => { $('msg').textContent = 'Starting sensors…'; const err = await startSensors(); $('msg').textContent = err; if (!err) { S.sensors = true; enter(); } };
// phones that need no permission can follow the tilt from the start
if (!window.DeviceMotionEvent?.requestPermission) { addEventListener('deviceorientation', onAngles); addEventListener('devicemotion', onMotion); }
$('flat').onclick = () => { S.sensors = false; enter(); };
fetchScenery().then(() => setTimeout(prepare, 300));   // trees and plants, while the menu is up
requestAnimationFrame(() => { $('msg').textContent = ''; $('bow').disabled = $('flat').disabled = false; });
if (new URLSearchParams(location.search).has('debug')) window.__fd = { hud, bino, raise, lower, prepare, get turned() { return turned; }, gl: renderer, S, cfg, det, K, fusion, touch, get info() { return info; }, pinScreen, housingScreen, sightScreen, arrowScreen, setupChoice, buildSight, begin, Indoor, Course, openMenu, homeScreen, settingsScreen, courseScreen, indoorScreen, startSetup, face, get yaw0() { return yaw0; }, get world() { return world; } };
