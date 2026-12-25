// The bow sight: pin layouts, sizes and housings, drawn to true scale as seen through a peep.
import { sightElevation, launchArrow, add, norm, dot } from './core.js';

export const PINS = { v1: ['1 vertical', 1], v2: ['2 vertical', 2], v3: ['3 vertical', 3], h1: ['1 horizontal', 1], h3: ['3 horizontal', 3], h4: ['4 horizontal', 4], h5: ['5 horizontal', 5] };
export const PIN_SIZES = [0.029, 0.019, 0.015, 0.010];                 // inches
export const COLORS = { green: '#4dff3a', red: '#ff3426', yellow: '#ffe62e', orange: '#ff8a1c', blue: '#38b6ff' };
export const RINGS = { green: '#7dff2e', orange: '#ff7a1a', yellow: '#ffe13a', white: '#f2f2ea', black: '#23262a', striped: '#e9ff35' };
export const HOUSINGS = { glide1: 'UV 1', glide2: 'UV 2', boonie: 'Boonie', roti: 'ROTI', hunter: 'Hunter', target: 'Target', slim: 'Slim' };
export const SIGHT_DEFAULT = { pins: 'v1', size: 0.019, colors: ['green', 'yellow', 'red', 'green', 'red'], top: 20, gap: 10, housing: 'hunter', ring: 'green', dia: 1.75, fit: 'snug', lens: 1, side: 'right' };

// Ready made sights, set up the way the real ones come: pick one and shoot. pins, sizes, rings: what that sight is sold with.
export const PRESETS = {
  glide1: { name: 'UV Slider Gen 1 style', about: '.015 pins, thin white ring', pins: ['h3', 'v1', 'v2', 'v3'], sizes: [0.015], rings: ['white'], bow: { housing: 'glide1', pins: 'h3', size: 0.015, colors: ['green', 'yellow', 'green', 'yellow', 'green'], ring: 'white', dia: 2 } },
  glide2: { name: 'UV Slider Gen 2 style', about: '.015 pins, wide color ring', pins: ['v1', 'v3', 'h3', 'h5'], sizes: [0.015], rings: ['green', 'orange', 'yellow'], bow: { housing: 'glide2', pins: 'h3', size: 0.015, colors: ['green', 'red', 'green', 'red', 'green'], ring: 'green', dia: 2 } },
  boonie: { name: 'Boonie style', about: 'Classic housing, striped ring', pins: ['v1', 'v2', 'v3', 'h3', 'h5'], sizes: [0.029, 0.019, 0.010], rings: ['striped'], bow: { housing: 'boonie', pins: 'v1', size: 0.019, colors: ['green', 'yellow', 'green', 'yellow', 'green'], ring: 'striped', dia: 1.75 } },
  roti: { name: 'Boonie ROTI style', about: '2026 housing, swappable pins', pins: ['v1', 'v2'], sizes: [0.019, 0.010], rings: ['striped'], bow: { housing: 'roti', pins: 'v2', size: 0.019, colors: ['green', 'yellow', 'green', 'yellow', 'green'], ring: 'striped', dia: 1.75 } },
};
const fresh = b => ({ ...SIGHT_DEFAULT, ...b, colors: SIGHT_DEFAULT.colors.map((c, i) => b?.colors?.[i] || c) });
// cfg.kit says which sight is on the bow: a ready made one, or 'custom' for the one built part by part. Each keeps its own settings.
export function loadKits(cfg) { cfg.bow = fresh(cfg.bow); cfg.kits = { ...cfg.kits }; if (cfg.kit !== 'custom' && !PRESETS[cfg.kit]) cfg.kit = PRESETS[cfg.bow.housing] ? cfg.bow.housing : 'custom'; }
export function pickKit(cfg, id) {
  if (id === cfg.kit) return; cfg.kits[cfg.kit] = cfg.bow; const { side, top, gap } = cfg.bow;                     // the hand and the pin yardages are the archer's, so they go along
  cfg.kit = id; cfg.bow = { ...fresh(cfg.kits[id] || PRESETS[id]?.bow), side, top, gap };
}
export const kitWidth = (id, pins) => pins === 'h5' ? 2 : PRESETS[id].bow.dia;                             // five pins need the wide housing, or a slow bow's last pin sinks behind the level
// Real fiber glows, and the eye sees it bigger than it is. A phone at full draw cannot do that, so the glow is drawn: this much is added
// around every lit dot, in housing radii. The middle of the dot, which is where the arrow goes, stays put.
export const GLOW = { true: 0, bright: 0.012, max: 0.021 };
export const dotRadius = (c, s, glow) => Math.max(c.size / c.dia, Math.min(c.size / c.dia + glow, 0.36 * Math.min(...s.offsets.slice(1).map((o, i) => s.offsets[i] - o))));   // neighbours never touch
const GLIDE = c => c.housing.startsWith('glide'), BOONIE = c => c.housing === 'boonie' || c.housing === 'roti';
const STRIPES = { boonie: ['#e9ff35', '#76dc0c'], roti: ['#ffec1f', '#74c92c'] };   // yellow, green

// reach: inches from eye to sight at full draw. spacing: 'real' pin gaps, or 'wide' ones that are easier to tell apart
export const RIG = { speed: 300, grains: 400, peep: 4, reach: 30, spacing: 'real' };
const WALL = { slim: 0.055, hunter: 0.10, target: 0.075, glide1: 0.13, glide2: 0.18, boonie: 0.392, roti: 0.392 };      // housing thickness, in inside radii
export const PEEP_EDGE = 1.24;                                  // outer edge of the dark peep ring
const DEG = 180 / Math.PI;

// Everything the shot and the drawing need. Offsets are parts of the housing's inside radius, up is +.
// view: 1 = the housing covers exactly what a real one does. Smaller shows more of the scene, with
// targets and pin gaps shrinking together, so aiming stays true.
const GAP = 0.25, FIT = { real: 0.58, wide: 0.5 };              // in housing radii: the opened up gap, and how far from the middle a pin can sit
// How far under the middle of the sight the line for a distance lies. t: its arrow angle, past the one for the middle. Between the outer pins
// everything is opened up alike, so holding between two pins works too. Beyond them it goes on at its true rate.
const low = (t, span, open) => { const k = Math.max(-span, Math.min(span, t)); return Math.atan(Math.tan(k) * open) + t - k; };
export const pinLow = (s, i) => low(s.elev[i] - s.mid, s.span, s.open);
export function sightInfo(c, speed, view = 1, rig = RIG) {
  const n = PINS[c.pins][1], yards = Array.from({ length: n }, (_, i) => c.top + i * c.gap);
  if (n === 1) yards[0] = 20;
  const elev = yards.map(y => sightElevation(y, speed)), mid = (elev[0] + elev[n - 1]) / 2, half = Math.atan(c.dia / 2 / rig.reach);
  const spread = Math.max(...elev.map(e => Math.abs(e - mid))) / half;
  const lens = [1, 2, 4].filter(m => m <= c.lens && (m === 1 || spread * m < 0.62)).pop();   // strong lenses would push pins out of view
  // The wide view shrinks the scene, and the gaps between pins with it, until the dots run together. So the pins are opened up again: to the gaps
  // they really have in a housing this wide, or further. launchFrom follows, so each one hits at its own distance.
  const flat = elev.map(e => -Math.tan(e - mid) / Math.tan(half) * lens * view), near = Math.min(...flat.slice(1).map((o, i) => flat[i] - o));
  const span = Math.abs(elev[n - 1] - mid), most = Math.max(...flat.map(Math.abs)), real = 1 / view, open = n > 1 ? Math.min(rig.spacing === 'wide' ? Math.max(real, GAP / near) : real, FIT[rig.spacing] / most) : 1;
  const gaps = elev.slice(1).map((e, i) => (Math.tan(e - mid) - Math.tan(elev[i] - mid)) * rig.reach), squeezed = open < real * 0.999;                                    // inches between pins on a real sight
  return { gaps, squeezed, n, yards, elev, mid, half, lens, scale: lens * view, offsets: elev.map(e => -Math.tan(low(e - mid, span, open)) / Math.tan(half) * lens * view), open, span, last: yards[n - 1],
    fov: 2 * half * DEG, peepRatio: c.fit === 'open' ? 1.3 : 1 + WALL[c.housing] + 0.005 };
}
// The whole sight can slide: `dial` is the distance the lowest pin is set for.
export const launchElevation = (s, dial, speed) => s.mid + sightElevation(dial, speed) - s.elev[s.n - 1];
// Launch the arrow for a bow pointing along `axis` with its top toward `up`.
// Normally it goes exactly where the pin for this distance is pointing, tilted bow or not.
// realCant: a tilted bow throws the arrow to the low side, as it does in real life.
export function launchFrom(s, dial, speed, eye, axis, up, yards, realCant) {
  const L = launchElevation(s, dial, speed), want = sightElevation(yards, speed), a = low(want - L, s.span, s.open);   // the line for this distance sits this far below the axis
  if (realCant) return launchArrow(eye, axis, up, want - a, speed);
  axis = norm(axis); const u = norm(add(up, axis, -dot(up, axis)));
  return launchArrow(eye, add(axis.map(v => v * Math.cos(a)), u, -Math.sin(a)), [0, 1, 0], want, speed);
}
// Dial that makes the top pin right for `yards`.
export function dialForTop(s, yards, speed) {
  if (s.n === 1) return yards; const want = sightElevation(yards, speed) + s.elev[s.n - 1] - s.elev[0]; let lo = 14, hi = 200;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; sightElevation(m, speed) < want ? lo = m : hi = m; } return lo;
}
// What the auto sight does for a distance, and which pin to use.
export function autoDial(s, yards) {
  if (s.n === 1) return { dial: yards, tip: 'Set for you' };
  if (yards > s.last) return { dial: yards, tip: `Bottom pin, set to ${Math.round(yards)}` };
  let i = s.yards.findIndex(y => y >= yards - 1.5);
  if (yards < s.yards[0] - 1.5) return { dial: s.last, tip: `Top pin, hold a little low` };
  return { dial: s.last, tip: Math.abs(s.yards[i] - yards) <= 1.5 ? `Use your ${s.yards[i]} pin` : `Between ${s.yards[i - 1]} and ${s.yards[i]} pins` };
}

const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16), f = v => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k))); return `rgb(${f(n >> 16)},${f(n >> 8 & 255)},${f(n & 255)})`; };
const ringPath = (g, x, y, r1, r0) => { g.beginPath(); g.arc(x, y, r1, 0, 7); g.arc(x, y, r0, 7, 0, true); };

export const vialOf = c => BOONIE(c) ? { y: -0.735, h: 0.265, run: 0.25 } : { y: -0.82, h: 0.115, run: 0.42 };
export const VIAL = { y: -0.82, w: 1.04, h: 0.115 };            // level, in housing radii: it runs from wall to wall

// Pictures of the sight's parts, rendered as real metal, glass and plastic in daylight by tools/bake-sight.py. Each one reaches 1.4 inside
// radii from its middle. The ring and the wound fiber are white there and take their color here.
const PARTS = ['body_slim', 'body_hunter', 'body_target', 'ring', 'coil', 'level', 'post', 'arm', 'body_glide1', 'body_glide2', 'ring_glide1', 'ring_glide2', 'cart_glide1', 'cart_glide2h', 'cart_glide2v', 'level_glide', 'post_glide', 'arm_glide', 'body_boonie', 'ring_boonie', 'level_boonie', 'post_boonie', 'arm_boonie'], REACHES = 1.4, parts = {}, tints = {};
export const loadSight = () => Promise.all(PARTS.map(async n => { const r = await fetch(new URL(`./sight/${n}.webp`, import.meta.url)); if (!r.ok) throw new Error(n); parts[n] = await createImageBitmap(await r.blob()); })).then(() => { parts.all = true; return true; }, e => { console.warn('sight pictures', e.message); return false; });
function tinted(n, color, from = 0, to = 1) {   // from, to: the share of the wound fiber that has this color, across its width
  const key = n + color + from; if (tints[key]) return tints[key]; const im = parts[n], c = document.createElement('canvas'), w = c.width = im.width; c.height = im.height; const g = c.getContext('2d'), u = w / 2 / REACHES, band = r => (1.0503 + r * 0.0352) * u;
  g.drawImage(im, 0, 0); g.globalCompositeOperation = 'multiply'; g.fillStyle = color; g.fillRect(0, 0, w, w); g.globalCompositeOperation = 'screen'; g.globalAlpha = 0.16; g.drawImage(im, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'destination-in'; g.drawImage(im, 0, 0);
  if (to - from < 1) { g.beginPath(); g.arc(w / 2, w / 2, band(to), 0, 7); g.arc(w / 2, w / 2, band(from), 7, 0, true); g.fill(); }
  return tints[key] = c;
}
function striped(housing) {
  const key = 'striped' + housing; if (tints[key]) return tints[key]; const im = parts.ring_boonie, c = document.createElement('canvas'), w = c.width = c.height = im.width, g = c.getContext('2d'), u = w / 2 / REACHES, [a, b] = STRIPES[housing];
  g.drawImage(im, 0, 0); g.globalCompositeOperation = 'multiply'; g.fillStyle = a; ringPath(g, w / 2, w / 2, 1.24 * u + w, 1.24 * u); g.fill(); ringPath(g, w / 2, w / 2, 1.13 * u, 0); g.fill(); g.fillStyle = b; ringPath(g, w / 2, w / 2, 1.24 * u, 1.13 * u); g.fill();
  const lit = document.createElement('canvas'); lit.width = lit.height = w; lit.getContext('2d').drawImage(c, 0, 0); g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.24; g.drawImage(lit, 0, 0); g.globalAlpha = 1;   // these inks glow in daylight
  g.globalCompositeOperation = 'destination-in'; g.drawImage(im, 0, 0); return tints[key] = c;
}
// air in the dyed fluid: clear in the middle, dark where its edge bends the light, with the sky shining on top
export function drawBubble(g, x, y, R) {
  const h = VIAL.h * R * 0.36, w = h * 1.75; g.save(); g.translate(x, y - h * 0.12); g.scale(w / h, 1);
  const q = g.createRadialGradient(0, h * 0.12, h * 0.1, 0, 0, h); q.addColorStop(0, 'rgba(246,255,196,.92)'); q.addColorStop(0.62, 'rgba(226,246,130,.80)'); q.addColorStop(0.82, 'rgba(150,180,30,.80)'); q.addColorStop(0.94, 'rgba(52,68,6,.90)'); q.addColorStop(1, 'rgba(52,68,6,0)');
  g.fillStyle = q; g.beginPath(); g.arc(0, 0, h, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.ellipse(-h * 0.18, -h * 0.5, h * 0.42, h * 0.13, -0.08, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.45)'; g.beginPath(); g.ellipse(h * 0.2, h * 0.6, h * 0.3, h * 0.07, 0, 0, 7); g.fill(); g.restore();
}
function drawReal(g, x, y, R, c, s, bubble, glow) {
  const m = c.side === 'right' ? 1 : -1, half = R * REACHES, put = (im, dx = 0, dy = 0, kx = 1, ky = 1, turn = 0) => { g.save(); g.translate(x + dx, y + dy); g.scale(m, 1); g.rotate(turn); g.scale(kx, ky); g.drawImage(im, -half, -half, half * 2, half * 2); g.restore(); };
  g.imageSmoothingQuality = 'high'; const boonie = BOONIE(c), kin = GLIDE(c) ? '_glide' : boonie ? '_boonie' : ''; put(parts[boonie ? 'body_boonie' : `body_${c.housing}`]);
  if (c.housing === 'hunter') { const all = [...new Set(c.colors.slice(0, s.n))]; all.forEach((k, i) => put(tinted('coil', COLORS[k], i / all.length, (i + 1) / all.length))); }
  // pins, trimmed where the housing wall hides them. thin: a finer fiber sits on a finer pin
  const glide = GLIDE(c), own = n => parts[n + kin], thin = c.size / 0.019, pr = c.size / c.dia, vertical = c.pins[0] === 'v', top = s.offsets[0], dia = 1.75 / c.dia;
  g.save(); g.beginPath(); g.arc(x, y, R * 0.995, 0, 7); g.clip();
  const wide = thin * dia * (1 + glow * (vertical ? 15 : 36)); if (vertical) put(own('post'), 0, -top * R, wide, 1); else s.offsets.forEach(o => put(own('arm'), 0, -o * R, 1, wide, boonie ? -Math.atan(o * 0.9) : 0));   // on that one the pins fan out towards the wall
  if (boonie && !vertical) { g.fillStyle = 'rgba(14,15,16,.8)'; g.fillRect(x - R * 0.0022, y - R, R * 0.0044, R * 2); }   // a fine wire runs down past the pin tips
  if (glide) put(parts[vertical ? 'cart_glide2v' : c.housing === 'glide1' ? 'cart_glide1' : 'cart_glide2h']);   // the cartridge the pins are fixed in
  // the end of each fiber, set in its black sleeve: the strand itself runs inside the metal, out of sight, so only its end shows
  const lit = s.offsets.map((o, i) => [o, c.colors[i], dotRadius(c, s, glow)]); if (c.housing === 'glide1' && !vertical) lit.push([-0.612, c.colors[0], 0.0065]);   // that one has a small fifth dot low in the frame
  lit.forEach(([o, name, size], i) => { const col = COLORS[name], dy = y - o * R, q = size * R, disc = (k, f) => { g.fillStyle = f; g.beginPath(); g.arc(x, dy, q * k, 0, 7); g.fill(); };
    if (vertical && i && !kin) disc(1.42, '#17181a'); const spread = glow ? 2.1 : 1.7, halo = g.createRadialGradient(x, dy, q, x, dy, q * spread); halo.addColorStop(0, col + (glow ? '70' : '38')); halo.addColorStop(1, col + '00'); disc(spread, halo); disc(1.12, '#08090a');
    const f = g.createRadialGradient(x, dy, 0, x, dy, q); f.addColorStop(0, shade(col, glow ? 0.6 : 0.3)); f.addColorStop(0.6, shade(col, glow ? 0.2 : 0.1)); f.addColorStop(0.88, col); f.addColorStop(1, shade(col, -0.5)); disc(1, f); });
  put(own('level')); if (bubble) { const v = vialOf(c); drawBubble(g, x, y - v.y * R, R * v.h / VIAL.h); } g.restore();
  const under = g.createRadialGradient(x, y, R * 0.955, x, y, R); under.addColorStop(0, 'rgba(0,0,0,0)'); under.addColorStop(1, 'rgba(0,0,0,.4)'); g.fillStyle = under; ringPath(g, x, y, R, R * 0.95); g.fill();
  put(boonie && c.ring === 'striped' ? striped(c.housing) : tinted(glide ? `ring_${c.housing}` : 'ring' + kin, RINGS[c.ring]));
  if (s.lens > 1) { const q = g.createLinearGradient(x - R, y - R, x + R * 0.4, y + R * 0.4); q.addColorStop(0.12, 'rgba(210,230,255,.20)'); q.addColorStop(0.42, 'rgba(210,230,255,0)'); g.fillStyle = q; g.beginPath(); g.arc(x, y, R * 0.985, 0, 7); g.fill(); }
}
function drawPeep(g, x, y, R, s) { // the peep closes right around the housing, slightly out of focus like the real thing
  const a = s.peepRatio * R, b = a * PEEP_EDGE, q = g.createRadialGradient(x, y, a * 0.985, x, y, b), at = r => (r - 0.985) / (PEEP_EDGE - 0.985);
  [[0.985, 'rgba(6,7,7,0)'], [1.005, 'rgba(6,7,7,.8)'], [1.02, 'rgba(6,7,7,1)'], [1.14, 'rgba(11,12,12,1)'], [PEEP_EDGE, 'rgba(6,7,7,0)']].forEach(([r, c]) => q.addColorStop(at(r), c)); g.fillStyle = q; ringPath(g, x, y, b, a * 0.98); g.fill();
}

// Draws the sight centred at x,y with inside radius R pixels. withPeep adds the dark peep ring.
export function drawSight(g, x, y, R, c, s, { withPeep = true, bubble = false, glow = 0 } = {}) {
  if (parts.all) { g.save(); drawReal(g, x, y, R, c, s, bubble, glow); if (withPeep) drawPeep(g, x, y, R, s); g.restore(); return; }   // below: a plain drawing until the pictures are here
  const m = c.side === 'right' ? 1 : -1, P = (a, b) => [x + a * R * m, y - b * R];
  g.save(); g.lineCap = 'round';
  const wall = WALL[c.housing], ring = c.ring === 'black' ? null : RINGS[c.ring];
  const r1 = R * (1 + wall);
  // bracket to the bow, behind the housing
  const bar = g.createLinearGradient(0, y - R * 0.12, 0, y + R * 0.12); bar.addColorStop(0, '#4a4e53'); bar.addColorStop(0.3, '#2a2d31'); bar.addColorStop(1, '#101214');
  g.fillStyle = bar; const bx = [P(1.02, 0)[0], P(1.75, 0)[0]]; g.fillRect(Math.min(...bx), y - R * 0.1, Math.abs(bx[1] - bx[0]), R * 0.2);
  g.fillStyle = '#0b0c0d'; for (const a of [1.24, 1.42]) { g.beginPath(); g.arc(...P(a, 0), R * 0.035, 0, 7); g.fill(); }
  // outside of the housing
  const body = g.createLinearGradient(x - R, y - R, x + R, y + R); body.addColorStop(0, '#5a5f65'); body.addColorStop(0.35, '#2b2e32'); body.addColorStop(0.7, '#17191b'); body.addColorStop(1, '#3a3e43');
  g.fillStyle = body; ringPath(g, x, y, r1, R); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = R * 0.007; g.beginPath(); g.arc(x, y, r1 - R * 0.006, Math.PI * 1.02, Math.PI * 1.7); g.stroke();
  if (c.housing === 'target') { g.strokeStyle = '#0c0d0e'; g.lineWidth = R * 0.012; for (const k of [0.025, 0.05]) { g.beginPath(); g.arc(x, y, R * (1 + k), 0, 7); g.stroke(); } }
  if (c.housing === 'hunter') { // coiled fiber set into the top of the housing
    [...new Set(c.colors.slice(0, s.n))].forEach((k, i, all) => { for (let q = 0; q < 6 / all.length; q++) { g.strokeStyle = COLORS[k]; g.globalAlpha = 0.9; g.lineWidth = R * 0.0055; g.beginPath(); g.arc(x, y, R * (1.05 + (i * 6 / all.length + q) * 0.0078), Math.PI * 1.2, Math.PI * 1.8); g.stroke(); } }); g.globalAlpha = 1;
  }
  if (c.housing === 'hunter') { g.fillStyle = '#0a0b0c'; for (const a of [0.35, 2.75, 5.95, 3.45]) { g.beginPath(); g.arc(x + Math.cos(a) * R * 1.07, y + Math.sin(a) * R * 1.07, R * 0.02, 0, 7); g.fill(); } }
  if (ring) { // bright ring you line up inside the peep
    g.strokeStyle = shade(ring, -0.35); g.lineWidth = R * 0.05; g.beginPath(); g.arc(x, y, R * 1.018, 0, 7); g.stroke();
    g.strokeStyle = ring; g.lineWidth = R * 0.03; g.beginPath(); g.arc(x, y, R * 1.018, 0, 7); g.stroke();
  }
  const inner = g.createRadialGradient(x, y, R * 0.93, x, y, R); inner.addColorStop(0, 'rgba(0,0,0,0)'); inner.addColorStop(1, 'rgba(0,0,0,.55)'); g.fillStyle = inner; ringPath(g, x, y, R, R * 0.9); g.fill();
  if (s.lens > 1) { g.strokeStyle = 'rgba(190,220,255,.35)'; g.lineWidth = R * 0.012; g.beginPath(); g.arc(x, y, R * 0.975, Math.PI * 1.1, Math.PI * 1.6); g.stroke(); }

  // pins: true diameter, so .010 really does cover about half as much as .019
  const pr = c.size / c.dia, vertical = c.pins[0] === 'v';
  const metal = (x0, y0, x1, y1) => { const q = g.createLinearGradient(x0, y0, x1, y1); q.addColorStop(0, '#6b7178'); q.addColorStop(0.45, '#2c3035'); q.addColorStop(1, '#0f1113'); return q; };
  if (vertical) {
    const top = s.offsets[0], w0 = pr * 0.95, w1 = Math.max(0.03, pr * 2.4), base = VIAL.y + VIAL.h / 2 + 0.02;
    g.fillStyle = metal(x - w1 * R, 0, x + w1 * R, 0); g.beginPath(); g.moveTo(...P(-w0, top)); g.lineTo(...P(w0, top)); g.lineTo(...P(w0, s.offsets[s.n - 1] - 0.12)); g.lineTo(...P(w1, base + 0.1)); g.lineTo(...P(w1 * 2.6, base)); g.lineTo(...P(-w1 * 2.6, base)); g.lineTo(...P(-w1, base + 0.1)); g.lineTo(...P(-w0, s.offsets[s.n - 1] - 0.12)); g.closePath(); g.fill();
  }
  s.offsets.forEach((o, i) => {
    const col = COLORS[c.colors[i]], [dx, dy] = P(0, o);
    if (!vertical) {
      const w0 = pr * 0.95, w1 = Math.max(0.026, pr * 2), end = Math.sqrt(1 - o * o) + 0.01;
      g.fillStyle = metal(0, dy - w1 * R, 0, dy + w1 * R); g.beginPath(); g.moveTo(...P(0, o + w0)); g.lineTo(...P(0.2, o + w0)); g.lineTo(...P(0.42, o + w1)); g.lineTo(...P(end, o + w1)); g.lineTo(...P(end, o - w1)); g.lineTo(...P(0.42, o - w1)); g.lineTo(...P(0.2, o - w0)); g.lineTo(...P(0, o - w0)); g.closePath(); g.fill();
      g.strokeStyle = col; g.globalAlpha = 0.75; g.lineWidth = Math.max(1, pr * R * 0.7); g.beginPath(); g.moveTo(...P(0.36, o)); g.lineTo(...P(end - 0.03, o)); g.stroke(); g.globalAlpha = 1;
    }
    const glow = g.createRadialGradient(dx, dy, 0, dx, dy, pr * R * 2.2); glow.addColorStop(0, col); glow.addColorStop(0.45, col + '55'); glow.addColorStop(1, col + '00');
    g.fillStyle = glow; g.beginPath(); g.arc(dx, dy, pr * R * 2.2, 0, 7); g.fill();
    g.fillStyle = '#0a0b0c'; g.beginPath(); g.arc(dx, dy, pr * R * 1.12, 0, 7); g.fill();
    g.fillStyle = col; g.beginPath(); g.arc(dx, dy, pr * R, 0, 7); g.fill();
    g.fillStyle = shade(col, 0.65); g.beginPath(); g.arc(dx, dy, pr * R * 0.45, 0, 7); g.fill();
  });

  // level: built into the bottom of the housing, from one wall to the other
  const vy = y - VIAL.y * R, vh = VIAL.h * R, lip = R * 0.026, chord = v => Math.sqrt(Math.max(0, R * R - (v - y) ** 2));
  g.save(); g.beginPath(); g.arc(x, y, R * 1.004, 0, 7); g.clip();
  const seat = g.createLinearGradient(0, vy - vh / 2 - lip, 0, y + R); seat.addColorStop(0, '#5b6167'); seat.addColorStop(0.09, '#33373c'); seat.addColorStop(0.6, '#1b1d20'); seat.addColorStop(1, '#0d0e10'); g.fillStyle = seat; g.fillRect(x - R, vy - vh / 2 - lip, R * 2, R);
  g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(x - R, vy - vh / 2 - lip, R * 2, Math.max(1, R * 0.006));
  const vw = chord(vy - vh / 2) + R * 0.01, liq = g.createLinearGradient(0, vy - vh / 2, 0, vy + vh / 2); liq.addColorStop(0, '#f1ff9a'); liq.addColorStop(0.35, '#c8ee2c'); liq.addColorStop(1, '#6f8f10'); g.fillStyle = '#0c0d0e'; g.beginPath(); g.roundRect(x - vw - lip * 0.4, vy - vh / 2 - lip * 0.4, vw * 2 + lip * 0.8, vh + lip * 0.8, vh * 0.4); g.fill(); g.fillStyle = liq; g.beginPath(); g.roundRect(x - vw, vy - vh / 2, vw * 2, vh, vh * 0.35); g.fill();
  for (const k of [-1, 1]) { const q = g.createLinearGradient(x + k * vw, 0, x + k * vw * 0.72, 0); q.addColorStop(0, 'rgba(12,16,4,.75)'); q.addColorStop(1, 'rgba(12,16,4,0)'); g.fillStyle = q; g.fillRect(Math.min(x + k * vw, x + k * vw * 0.72), vy - vh / 2, vw * 0.28, vh); }   // the ends run into the shade of the wall
  g.fillStyle = 'rgba(255,255,255,.4)'; g.fillRect(x - vw * 0.86, vy - vh * 0.34, vw * 1.72, vh * 0.09);
  g.restore();
  if (bubble) { g.fillStyle = 'rgba(248,255,214,.9)'; g.beginPath(); g.ellipse(x, vy, vh * 0.55, vh * 0.4, 0, 0, 7); g.fill(); g.strokeStyle = '#4a5f08'; g.lineWidth = R * 0.006; g.stroke(); }
  g.fillStyle = '#111'; for (const k of [-1, 1]) g.fillRect(x + k * vh * 1.12 - R * 0.006, vy - vh / 2, R * 0.012, vh);

  if (withPeep) drawPeep(g, x, y, R, s);
  g.restore();
}
