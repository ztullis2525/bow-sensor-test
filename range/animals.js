// Foam 3D targets. Each animal is a set of rounded shapes blended together; the same maths
// draws the target and decides exactly where an arrow hits it.
import * as THREE from './vendor/three.min.js';
import { SHAPES as CORE_SHAPES } from './models.js';
import { EXOTIC_SHAPES, exoticPaint } from './exotics.js';
import { rng, smooth } from './core.js';

const C = c => new THREE.Color(c);
// shape: {a,b: ends, ra,rb: radii, w: thickness side to side (1 = round), k: blend, c: colour}

// ---------- paint ----------
// Every target is painted from the side, in the same inches as its shape. g draws in inches with y up.
const poly = (g, c, pts, close = true) => { g.beginPath(); const n = pts.length; if (close) { const m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; g.moveTo(...m(pts[n - 1], pts[0])); pts.forEach((p, i) => g.quadraticCurveTo(...p, ...m(p, pts[(i + 1) % n]))); } else { g.moveTo(...pts[0]); for (let i = 1; i < n - 1; i++) g.quadraticCurveTo(...pts[i], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2); g.lineTo(...pts[n - 1]); } if (c) { g.fillStyle = c; g.fill(); } };
const dab = (g, c, x, y, rx, ry = rx, a = 0) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx, ry, a, 0, 7); g.fill(); };
const soft = (g, c, x, y, r, ry = r, a = 0, o = 1) => { g.save(); g.globalAlpha = o; g.translate(x, y); g.rotate(a); g.scale(1, ry / r); const q = g.createRadialGradient(0, 0, 0, 0, 0, r), k = new THREE.Color(c), v = o => `rgba(${k.convertLinearToSRGB().toArray().map(t => Math.round(t * 255)).join()},${o})`; const full = v(1); q.addColorStop(0, full); q.addColorStop(0.45, full.replace(/,1\)$/, ',.85)')); q.addColorStop(1, full.replace(/,1\)$/, ',0)')); g.fillStyle = q; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.restore(); };
const line = (g, c, w, pts) => { poly(g, null, pts, false); g.strokeStyle = c; g.lineCap = 'round'; g.save(); for (const [k, o] of [[1.5, 0.22], [1.05, 0.4], [0.6, 0.8]]) { g.globalAlpha = o; g.lineWidth = w * k; g.stroke(); } g.restore(); };
// Eyes: the paint only gets the brushed hair around them and a dark hollow. The glossy ball and its lids are real shapes, added in setEyes.
let found = [];
const GOLD = ['#d7a92c', '#e0a22a', '#c9a93a', '#e3c56a', '#e08a2a'];
const eye = (g, x, y, r, ring) => {
  const gold = GOLD.includes(ring), q = rng(Math.round(x * 31 + y * 17)), k = new THREE.Color(ring && !gold ? ring : '#1a1310').convertLinearToSRGB().toArray().map(t => Math.round(t * 255)).join(), pale = ring && !gold && C(ring).getHSL({}).l > 0.3;
  r *= 0.74; found.push({ x, y, r, iris: gold ? ring : null });
  soft(g, `#${new THREE.Color(ring && !gold ? ring : '#1a1310').getHexString()}`, x, y, r * (pale ? 2.9 : 2.3), r * (pale ? 2.3 : 1.7), -0.2, pale ? 0.62 : 0.5);
  g.lineCap = 'round'; for (let i = 0; i < (pale ? 420 : 160); i++) { const a = q() * 6.283, u = q(), d = r * (1.1 + u * (pale ? 2.7 : 1.7) * (0.8 + 0.25 * Math.sin(a * 3 + x))), l = r * (0.4 + q() * 0.6), b = a + (q() - 0.5) * 0.7; g.strokeStyle = `rgba(${k},${(0.62 * (1 - u) ** 1.3).toFixed(2)})`; g.lineWidth = r * (0.09 + q() * 0.1); g.beginPath(); g.moveTo(x + Math.cos(a) * d * 1.12, y + Math.sin(a) * d * 0.86); g.lineTo(x + Math.cos(a) * d * 1.12 + Math.cos(b) * l, y + Math.sin(a) * d * 0.86 + Math.sin(b) * l); g.stroke(); }
  soft(g, '#0c0806', x, y, r * 1.75, r * 1.15, -0.22); dab(g, '#0a0706', x, y, r * 1.3, r * 0.78, -0.22);
};
const specks = (g, c, n, x0, y0, x1, y1, r, a, seed = 1, ok) => { const q = rng(seed); for (let i = 0; i < n; i++) { const x = x0 + (x1 - x0) * q(), y = y0 + (y1 - y0) * q(); if (!ok || ok(x, y)) dab(g, c, x, y, r * (0.8 + q() * 0.6), r * 0.45, a + (q() - 0.5) * 0.4); } };

// w: thickness side to side; sx: stretch for pictures taken at an angle; floor: [from x, to x, foot height] for feet that sit
// higher in the picture; seam: the replaceable core; v: scoring rings [x, y, 12, 10, 8]; fur: [stroke length, slope, how deep]
const T = {
  whitetail: { name: 'Whitetail buck', muscle: [20.6, 6.4], w: 0.7, sx: 1.15, floor: [[-9, 5.2, 3.2], [5.2, 12, 2.4]], c: { body: '#a08360', hoof: '#26221f' }, horn: ['#d8cba6', '#f0e8d2'], fur: [1.3, -0.25, 0.42],
    seam: [[11.6, 27.6], [14, 28.6], [18, 27.6], [22, 24.8], [22.4, 22], [19, 19.6], [15, 19.4], [12.2, 21.6]], v: [16.4, 23.5, 0.85, 2.3, 4.1],
    paint(g) { soft(g, '#c7ad84', 9, 30, 12, 2.6); soft(g, '#836240', 14, 18.4, 9, 1.6); soft(g, '#e8e2d6', 1, 25.5, 1.4, 3); poly(g, '#efe9de', [[32.6, 36], [33.8, 33], [32.6, 28.5], [30.4, 26.5], [31.6, 31]]); soft(g, '#ece6da', 32, 35.4, 1.7, 0.9); eye(g, 30.6, 40.2, 0.62, '#f1efe9'); poly(g, '#eee9e0', [[33.6, 40.4], [35.4, 38.6], [35.2, 35], [33, 35.2], [33, 38]]); line(g, '#1f1813', 0.55, [[34.9, 39.2], [34, 37.6], [34.2, 35.6]]); soft(g, '#efe9de', 36, 35.7, 1.4, 0.6); poly(g, '#14100e', [[36.4, 38.6], [38.4, 38.4], [38.5, 36.8], [37, 36.6]]); line(g, '#2a1f17', 0.18, [[34.4, 36.3], [36, 36.4], [37.6, 36.2]]); soft(g, '#f0e9dd', 26, 42.2, 1.6, 0.6, -0.8); line(g, '#4d3722', 0.16, [[27.6, 42.9], [30, 42.6], [33, 42.4]]); } },
  elk: { name: 'Woodland elk', muscle: [21, 6], w: 0.68, c: { body: '#a98a60', neck: '#4b3126', leg: '#5a3a28', hoof: '#20201f' }, horn: ['#55504c', '#7d7872'], fur: [1.1, -0.35, 0.65],
    seam: [[12, 23.6], [14.4, 24], [18.5, 22.6], [21.4, 20.2], [20.6, 18.6], [16.6, 16.9], [13.4, 16.5], [11.8, 18.2], [11.6, 21]], v: [16.6, 19.9, 0.8, 1.7, 3],
    paint(g) { soft(g, '#5c3d24', 0.6, 21, 2.2, 6); soft(g, '#8b6a42', 14, 15, 9, 1.8); poly(g, '#4b3126', [[21.4, 29], [22.4, 24], [24.4, 17.4], [27, 14], [36, 12], [46, 22], [44, 34], [30, 33]]); line(g, '#2a1a12', 0.22, [[21.5, 27.8], [22.6, 23], [24.3, 17.4], [26.4, 16.2]]); soft(g, '#2f1d15', 30, 18.6, 7, 2, 0.5); soft(g, '#8f5535', 35, 26.7, 1.5, 0.8); eye(g, 35.2, 26.5, 0.34, null); dab(g, '#120c0a', 40.2, 27.4, 0.7, 0.45, -0.4); line(g, '#1a100c', 0.2, [[41, 25.6], [39, 25.8], [37.6, 25.2]]); line(g, '#2b1b14', 0.16, [[30.8, 28.2], [30.9, 25], [33.6, 24.9], [33.7, 28.4]]); soft(g, '#a5663c', 27.9, 28.2, 1.2, 0.5, -0.8); } },
  bigelk: { name: 'Standing bull elk', muscle: [43.5, 12], w: 0.68, c: { body: '#8a5a3a', neck: '#54463f', face: '#8d786c', leg: '#5b5049', hoof: '#1d1a18' }, horn: ['#5a4433', '#f2ebdc', 0.86], fur: [2.4, -0.35, 0.9], cell: 0.019,
    seam: [[27.6, 44], [29, 46], [33.5, 45.8], [41, 43], [45.6, 39.6], [45, 35], [39, 30.5], [33.4, 30.2], [30.4, 35]], v: [37.4, 36.6, 1.3, 3.1, 6],
    paint(g) { soft(g, '#c48a5c', 46, 34, 7, 6); soft(g, '#6d4426', 20, 32, 16, 5); soft(g, '#5d3a22', 6, 34, 5, 11); poly(g, '#54463f', [[44.6, 54], [46.6, 48], [50.6, 40], [53, 33], [54, 27], [64, 26], [82, 42], [70, 46], [66, 58], [58, 62]]); soft(g, '#3f342f', 58, 38, 7, 5, 0.6); soft(g, '#c9a889', 73, 52, 5, 2.4, -0.35); soft(g, '#d8c5b6', 77, 49.4, 4, 1.8, -0.4); soft(g, '#b0673c', 71.4, 53.7, 1.9); eye(g, 71.6, 53.6, 0.7, null); dab(g, '#17110e', 81, 48.8, 1.1, 0.8, -0.4); line(g, '#2c1f18', 0.35, [[80.6, 46.9], [77.5, 47.6], [75, 47.3]]); for (let i = 0; i < 9; i++) line(g, i % 2 ? '#8b7a70' : '#2b231f', 0.5, [[55 + i * 1.3, 38 + i * 1.1], [55.8 + i * 1.3, 34 + i * 1.1], [55 + i * 1.5, 31 + i * 1.3]]); } },
  bear: { name: 'Black bear', paws: true, muscle: [22, 7], w: 0.75, sx: 1.26, floor: [[-9, 14, 1]], c: { body: '#3d3732', muzzle: '#b59d66' }, fur: [1.9, -0.7, 1.4],
    seam: [[11.4, 21], [13, 24.4], [16.4, 24.8], [19.6, 21.6], [20, 17.6], [17.6, 15.2], [14.4, 15.4], [12, 17.6]], v: [16.4, 18.6, 0.85, 2, 3.5],
    paint(g) { soft(g, '#1b1815', 14, 14, 10, 2); soft(g, '#3b352f', 14, 26.6, 13, 1.6); soft(g, '#c8b074', 35.6, 27.6, 2.4, 1.5); dab(g, '#0c0a09', 37.6, 29, 1.1, 0.9); line(g, '#231b12', 0.2, [[37.4, 27.4], [35.8, 26.9], [34.4, 27.2]]); eye(g, 33.3, 30, 0.36, '#4b433b'); soft(g, '#12100e', 27.4, 31.2, 0.9, 1.1); } },
  boar: { name: 'Razorback boar', muscle: [23.6, 7], w: 0.62, c: { body: '#454d50', nose: '#23282a', hoof: '#17191a' }, horn: ['#efe9dd', '#fbf7ee'], fur: [1.2, -0.45, 1.1],
    seam: [[8.2, 18.4], [10, 20.3], [16, 20.4], [22, 19.2], [25.4, 16], [25, 13.4], [21, 11], [14, 10.5], [11, 12], [8.5, 14.8]], v: [18.4, 14.6, 0.85, 1.9, 3.5],
    paint(g) { soft(g, '#3f4749', 14, 22.4, 11, 1.2); soft(g, '#1d2122', 16, 9, 9, 1.4); eye(g, 36.6, 16.9, 0.36, '#1a1d1e'); soft(g, '#191c1d', 30.6, 19.6, 0.9, 1.5, 0.3); line(g, '#141718', 0.25, [[42.6, 12.2], [40, 12.1], [37.6, 12.4]]); poly(g, '#efe9dd', [[38.8, 14.6], [39.6, 13.8], [40.4, 14.4], [40, 13.2], [40.6, 12.1], [39.6, 12.4], [38.7, 12.8], [39.2, 13.5]]); } },
  bighorn: { name: 'Bighorn ram', muscle: [21.6, 8.4], w: 0.7, scale: 1.15, base: 3.6, floor: [[18, 40, 3.9], [-9, 18, 4]], c: { body: '#9a7f5c', leg: '#957a58', muzzle: '#e3dcc2', hoof: '#2a2420' }, horn: ['#d8c795', '#e6d8a9'], ribs: true, fur: [1.2, -0.6, 1.1],
    seam: [[12.6, 28], [14.6, 29.5], [19, 28.8], [23, 26.8], [24, 25], [22.6, 22.4], [19, 21], [15.6, 21.2], [13.6, 23.4]], v: [18.6, 24.6, 0.85, 1.9, 3.2],
    paint(g) { soft(g, '#4d3c32', 17, 19, 10, 1.8); soft(g, '#4f3b2d', 28, 23, 2.4, 3); soft(g, '#5a4433', 8, 20.4, 3, 2); soft(g, '#b18a5c', 12, 31.4, 11, 1.4); poly(g, '#efeadf', [[1, 28], [3.4, 29], [3, 25], [3.4, 21.4], [1, 21]]); soft(g, '#7b5a40', 29, 38, 3.4, 2, -0.6); soft(g, '#e6dfc6', 32.2, 35, 1.9, 1.5); dab(g, '#15110f', 33, 35.9, 0.9, 0.35, -0.2); line(g, '#2c221b', 0.16, [[33.2, 35.4], [32.6, 34.9], [31.8, 34.9]]); eye(g, 26.9, 39.3, 0.44, '#d9d2a4'); dab(g, '#3a2c22', 21, 12.4, 0.7, 0.8); dab(g, '#3a2c22', 23, 14, 0.4, 0.6); line(g, '#4d3826', 0.18, [[25.4, 40.8], [28, 40.8], [31, 40.2]]); } },
  bison: { name: 'Buffalo', muscle: [55, 11], w: 0.6, floor: [[-9, 22, 2.8]], c: { body: '#66483b', cape: '#b48453', head: '#5a3b30', leg: '#5a3c2e', hoof: '#15110f' }, horn: ['#2a2522', '#4a433d'], fur: [2.6, -0.7, 0.5], cell: 0.02,
    seam: [[26, 51], [32, 53.4], [44, 53.6], [48.6, 48], [48.2, 34], [44, 27.4], [34, 26.6], [27, 31]], v: [42, 38.5, 1.4, 3.4, 6.5],
    paint(g) { line(g, '#a8733a', 3, [[6, 50], [16, 54.4], [28, 57.6], [38, 61]]); soft(g, '#7a5545', 32, 46, 14, 8); poly(g, '#bd8a54', [[44, 70], [48.6, 58], [50, 46], [47.6, 34], [48, 24], [58, 22], [64, 28], [76, 32], [80, 44], [82, 58], [70, 70]]); soft(g, '#a87440', 66, 36, 9, 6); line(g, '#4e352a', 0.4, [[45.4, 64], [49.2, 56], [49.9, 46], [47.6, 34], [47.6, 25]]); poly(g, '#5a3b30', [[78, 54], [77, 42], [74, 32], [62, 28.6], [60, 20], [84, 14], [102, 24], [102, 54]]); for (let i = 0; i < 17; i++) line(g, i % 2 ? '#6a4a3c' : '#1f1512', 0.7, [[62 + i * 1.35, 30 - Math.max(0, i - 11) * 0.9], [62.6 + i * 1.35, 25.6 - Math.max(0, i - 9) * 0.9], [62.2 + i * 1.4, 22]]); poly(g, '#5a3b30', [[49, 24], [54, 22.6], [59, 23.4], [60, 14], [50, 12]]); soft(g, '#7a5a34', 92.4, 36, 1.8, 1.4); eye(g, 92.4, 36, 0.7, null); soft(g, '#0f0b0a', 95.3, 25.4, 1.6, 1.2); } },
  coyote: { name: 'Snarling coyote', paws: true, front: true, w: 0.75, sx: 1.4, floor: [[-9, 8, 2.1]], c: { body: '#c39371' }, fur: [0.8, -0.7, 0.8], cell: 0.0072,
    seam: [[5.6, 12.4], [6.6, 14], [8.8, 14.1], [10.6, 12.6], [10.8, 10.6], [9.4, 9], [7.4, 9.2], [6, 10.6]], v: [8.6, 11.5, 0.79, 1.4, 2.2],
    paint(g) { soft(g, '#d2a27c', 8, 8.6, 5, 0.9); soft(g, '#cf9f7a', 16, 10, 2.6, 1.8); soft(g, '#8d5f3f', 4.4, 7, 2, 2); specks(g, '#16110f', 26, 5.4, 11.6, 10.4, 15, 0.2, 0.9, 3); specks(g, '#16110f', 34, 9.6, 14.2, 14.4, 16.2, 0.24, 0.5, 5); specks(g, '#16110f', 20, 2.6, 10, 4.6, 14, 0.24, 1, 7); specks(g, '#16110f', 14, 10.8, 10.4, 12.6, 14.4, 0.2, 0.9, 9); specks(g, '#16110f', 8, 0.4, 8, 2.2, 9.6, 0.24, 1.2, 11); specks(g, '#16110f', 22, 14.4, 11.6, 17.8, 13.8, 0.17, 1.2, 13); specks(g, '#16110f', 7, 14.2, 9.9, 15.2, 10.9, 0.15, -0.6, 15); eye(g, 14.85, 10.4, 0.17, '#e3c56a'); eye(g, 17.05, 10.3, 0.17, '#e3c56a'); dab(g, '#0b0908', 15.95, 8.75, 0.62, 0.5); dab(g, '#5a1f1c', 15.9, 7.9, 0.55, 0.28); for (let i = 0; i < 6; i++) dab(g, '#f5f0e2', 15.5 + i * 0.17, 8.05 - (i % 5 ? 0 : 0.1), 0.06, 0.16); } },
  turkey: { name: 'Alert turkey', w: 0.85, sx: 1.12, c: { body: '#8a766d', red: '#c22a34', blue: '#c3dbe2', stump: '#7f716a' }, horn: ['#191513', '#191513'], fur: [0.9, -0.5, 0.6], cell: 0.0072,
    seam: [[6, 17.4], [7, 20.6], [9.6, 21.2], [12.2, 19.8], [13, 17], [11.8, 14], [9.4, 13.4], [7, 14.6]], v: [10.2, 17.3, 0.79, 1.6, 2.9],
    paint(g) { poly(g, '#6d3a30', [[6, 20], [9, 21], [12.6, 19], [14.4, 13.4], [11.6, 12.2], [8, 13.6], [6, 16.6]]); soft(g, '#8d7168', 10.6, 19.4, 2.6, 1.8); for (let i = 0; i < 26; i++) { const a = Math.floor(i / 7), b = i % 7; dab(g, '#17110f', 7.4 + a * 1.35 + b * 0.36, 20.4 - b * 1 + a * 0.3, 0.17, 0.4, 0.35); } for (let r = 0; r < 4; r++) for (let i = 0; i < 6; i++) dab(g, '#f0ebe4', 5.5 + r * 0.34 + i * 0.34, 17.6 - i * 0.72 - r * 0.12, 0.11, 0.26, 0.25); specks(g, '#17110f', 16, 9, 20.6, 15, 23, 0.22, 1.3, 4); specks(g, '#17110f', 10, 12.6, 14.4, 15, 20, 0.22, 0.9, 6); soft(g, '#1b1613', 0.8, 13.6, 1, 0.8); soft(g, '#a89890', 18, 19, 3, 3.4); soft(g, '#c22a34', 20.4, 25, 0.9, 1.6); line(g, '#1a1513', 0.14, [[21, 22.6], [20.2, 18], [18.6, 14.6]]); eye(g, 21.8, 28.85, 0.2, null); for (let r = 0; r < 8; r++) for (let i = 0; i < 7; i++) { g.beginPath(); g.arc(13.4 + i * 1.05 + (r % 2) * 0.5, 14.4 + r * 1.15, 0.55, Math.PI * 1.1, Math.PI * 1.95); g.strokeStyle = 'rgba(40,28,24,.3)'; g.lineWidth = 0.1; g.stroke(); } } },
  antelope: { name: 'Pronghorn', muscle: [22, 7], w: 0.68, sx: 1.16, floor: [[-9, 14, 2.6]], c: { body: '#a0714f', hoof: '#1a1614' }, horn: ['#2a2523', '#4a423e'], fur: [0.9, -0.3, 0.4],
    seam: [[8.6, 27.4], [10, 29], [16, 28.9], [20, 27.4], [22, 24], [20.6, 21], [17, 20.4], [13, 20.5], [10.4, 22.2], [9, 25]], v: [17.4, 23.8, 0.82, 1.8, 3.1],
    paint(g) { soft(g, '#8b5536', 22, 22, 3, 4); poly(g, '#eceae8', [[8.6, 24.6], [12, 24.3], [19, 24.3], [19.8, 22], [18.8, 18], [10, 18], [9.4, 21]]); poly(g, '#eceae8', [[0, 30], [2, 28.6], [1.2, 25], [0, 24]]); poly(g, '#eceae8', [[29.7, 32], [30.8, 30.4], [34, 29.6], [32.4, 27.4], [30, 29]]); poly(g, '#eceae8', [[27.6, 28.6], [28.6, 26], [31, 24.6], [29, 23], [27.4, 25]]); poly(g, '#eceae8', [[25, 24], [26.6, 22.6], [28.4, 22], [26, 17.6], [23, 17.6], [26, 20.4]]); poly(g, '#eceae8', [[32.8, 34.6], [35.4, 33.6], [39, 31.4], [37.6, 29.6], [33.6, 31], [32.6, 33]]); eye(g, 32.5, 36.4, 0.5, '#f1efec'); line(g, '#1a1310', 0.9, [[30.4, 37], [30, 35], [30.6, 33.2]]); line(g, '#1f1714', 0.7, [[37.4, 35.8], [39, 33.6], [40, 32]]); dab(g, '#0f0c0b', 39.7, 31.8, 0.9, 0.7); line(g, '#4a2c1d', 0.18, [[30.6, 38.2], [33, 37.2], [37, 37.4]]); dab(g, '#1a1310', 33.4, 31.4, 0.6, 0.4); } },
  goat: { name: 'Mountain goat', muscle: [33, 10.5], w: 0.66, c: { body: '#dcdad6', hoof: '#1b1a1a' }, horn: ['#2a2928', '#45433f'], fur: [2.3, -0.5, 0.8], cell: 0.014,
    seam: [[21.4, 34], [23.6, 35.3], [29, 34], [34.5, 31.5], [36.8, 28.4], [35.6, 25], [32, 21], [27.4, 20], [25, 21.4], [22.6, 28]], v: [30.6, 26.6, 0.95, 2.2, 4.1],
    paint(g) { soft(g, '#a9a19b', 20, 18, 12, 3); soft(g, '#b3aca6', 10, 14, 5, 6); soft(g, '#b3aca6', 32, 14, 6, 6); soft(g, '#f1f0ee', 58, 32, 5, 3, -0.8); eye(g, 56.4, 34.4, 0.55, '#8d8883'); dab(g, '#0f0e0e', 62.4, 28.9, 0.8, 0.7); line(g, '#4b4643', 0.22, [[62.6, 27.4], [60.6, 27.2], [59, 27.8]]); soft(g, '#8f8780', 55, 28, 1.6, 2); } },
  raptor: { name: 'Velociraptor', w: 0.72, floor: [[27, 37, 4.4]], tail: 1.58, c: { body: '#777c5c', claw: '#232220' }, fur: [0.9, 1.2, 0.6], cell: 0.0155,
    seam: [[46.4, 35.6], [48, 38.4], [51.6, 39.4], [55, 37.6], [55.2, 34.4], [52.4, 32], [49, 32]], v: [51, 35.6, 0.9, 1.9, 3.2],
    paint(g) { soft(g, '#a3a684', 40, 27.4, 16, 3, 0.12); soft(g, '#5e6447', 46, 38, 10, 3, 0.4); for (const [x, y, h, a] of [[3, 38, 2, 0.3], [7, 39.4, 2.2, 0.2], [11, 39, 2.4, 0.2], [15, 37.6, 2.8, 0.2], [18.6, 36.8, 3.2, 0.15], [22.4, 35.6, 3.8, 0.1], [26.8, 34, 4.4, 0.05], [31.6, 32.8, 5.2, 0], [37, 32.4, 5, 0.1], [43.6, 33.6, 5.4, 0.5], [47.6, 38, 4.4, 0.35], [52.4, 39.6, 4.6, 0.3]]) dab(g, '#23241f', x, y, 0.32 * h, 0.72 * h, a); poly(g, '#d99a22', [[61, 46], [64, 44.8], [70, 43.6], [66, 39.6], [59.6, 40]]); poly(g, '#c07a20', [[59, 50], [62, 47], [60.4, 41], [58.4, 43]]); for (let i = 0; i < 4; i++) line(g, '#23211c', 0.7, [[60 + i * 1.2, 48.4 - i * 0.8], [60.6 + i, 45 - i * 0.5], [59.4 + i * 1.1, 41.4]]); poly(g, '#23211c', [[64.4, 50], [67, 52.6], [73, 51.4], [74, 49.2], [66, 48.6]]); line(g, '#e09b1f', 1.1, [[66, 50], [69, 50.8], [72.4, 50]]); eye(g, 68.4, 52, 0.55, '#d7a92c'); dab(g, '#171512', 76.8, 50.6, 1.2, 0.7); dab(g, '#3a1d1a', 73.8, 47.8, 4, 0.6, 0.04); for (let i = 0; i < 14; i++) poly(g, '#f3efe2', [[70.2 + i * 0.58, 48.4], [70.75 + i * 0.58, 48.4], [70.5 + i * 0.58, 47]]); } },
  moose: { name: 'Bull moose', muscle: [44, 13], w: 0.62, c: { body: '#5c4640', neck: '#564039', black: '#1b1718' }, horn: ['#b98b6b', '#ecd0b4', 0.3], fur: [1.6, -0.3, 0.35], cell: 0.019,
    seam: [[28, 49.4], [30, 50.8], [38, 50], [45, 47.4], [49, 43], [48, 37.4], [44, 34.4], [37.6, 32.8], [35, 36], [31.6, 43]], v: [41.2, 41.2, 1.6, 3.8, 6.8],
    paint(g) { for (const [x, y, a, b] of [[14, 57.6, 13, 2.2], [30, 57, 13, 1.9], [45, 60, 11, 1.8], [57, 63.4, 9, 2.2]]) soft(g, '#171214', x, y, a, b, 0.05); soft(g, '#171214', 31, 30, 16, 3.4); soft(g, '#120f10', 19, 38, 2, 9, 0.1); poly(g, '#5a3a2f', [[28, 49.4], [30, 50.8], [38, 50], [45, 47.4], [49, 43], [48, 37.4], [44, 34.4], [37.6, 32.8], [35, 36], [31.6, 43]]); soft(g, '#a08c86', 53, 48, 3.4, 6, 0.2, 0.75); soft(g, '#8d7770', 71, 56.5, 3, 3.4, 0, 0.7); soft(g, '#8d7871', 3, 47, 3, 5, 0.3, 0.7); soft(g, '#7a635c', 24, 46, 6, 7, 0, 0.6); soft(g, '#1c1517', 8, 43, 1.6, 4.6, 0, 0.8); soft(g, '#241b1b', 62, 51.6, 6, 1.6); soft(g, '#241b1b', 72, 48.4, 5, 1.6); dab(g, '#0a0708', 76.4, 49.4, 1.3, 1.7, 0.4); eye(g, 68, 60, 0.75, '#30231f'); line(g, '#1a1213', 0.3, [[78, 47.8], [74, 48], [70, 50]]); line(g, '#2a1e1c', 0.3, [[45, 53], [47, 46], [49, 42.6]]); } },
  bigfoot: { name: 'Sasquatch', paws: true, front: true, lid: '#4a2a1c', w: 1, c: { hair: '#84502f', face: '#a56d49' }, fur: [2.6, -1.3, 1.6], cell: 0.016,
    seam: null, cuts: [[[-17, 56.4], [-6, 56.6], [2, 56], [6, 55.6], [11, 56.8], [17, 56.8]], [[-17, 44], [-13, 44.6], [-10, 43.6]], [[-8, 27], [-2, 24.6], [2, 27.4], [6, 32.6], [11, 33]]], v: [3.4, 46.6, 0.9, 1.9, 3.8],
    paint(g) { soft(g, '#4c2b22', 0, 63, 14, 5); soft(g, '#94562d', 3, 45, 9, 6); soft(g, '#5b3220', 1, 32, 9, 5); soft(g, '#4c2b22', 2, 72, 3, 7); poly(g, '#b0764e', [[3, 71.6], [6, 73], [8.6, 70], [8.8, 66], [8, 61], [5.4, 60.4], [3, 62], [2.4, 67]]); for (let i = 0; i < 6; i++) line(g, '#7e4d31', 0.2, [[3.2, 69.4 + i * 0.55], [5.6, 69.9 + i * 0.55], [8.2, 69.4 + i * 0.55]]); line(g, '#4a2a1c', 0.6, [[3, 67.5], [5, 66.9], [5.8, 66.6]]); line(g, '#4a2a1c', 0.6, [[8.6, 67.5], [6.8, 66.9], [6, 66.6]]); eye(g, 4.4, 66.8, 0.28, '#7a4a30'); eye(g, 7.4, 66.8, 0.28, '#7a4a30'); dab(g, '#3b2118', 5.4, 64.2, 0.3); dab(g, '#3b2118', 6.4, 64.2, 0.3); line(g, '#4a241a', 0.5, [[4.2, 62], [5.9, 62.4], [7.6, 61.9]]); for (let i = 0; i < 5; i++) dab(g, '#e6d8b8', 4.8 + i * 0.5, 62.3, 0.16, 0.24); soft(g, '#5f3826', 5.8, 59, 3, 1.6); soft(g, '#9a6547', -8.6, 4, 3.4, 3); } },
};
Object.assign(T, exoticPaint({ poly, dab, soft, line, eye }));
const SHAPES = { ...CORE_SHAPES, ...EXOTIC_SHAPES };
export const NAMES = { ...Object.fromEntries(Object.entries(T).map(([k, t]) => [k, t.name])), steel: 'Steel buck', bomb: 'Long bomb' };
// Scoring rings light up in the binoculars
export const RINGS = { value: 0 };

// inches in the picture -> metres in the game, feet on the ground
const IN = 0.0254;
function place(id) {
  const t = T[id], rows = SHAPES[id].rows, pts = rows.flatMap(r => [[r[1], r[2] - r[3]], [r[5], r[6] - r[7]]]), base = t.base ?? 0, k = IN * (t.scale ?? 1);
  const all = rows.flatMap(r => [r[1], r[5]]), mid = (Math.min(...all) + Math.max(...all)) / 2, belly = Math.max(...pts.map(p => p[1])) * 0.45 + base * 0.5;
  const X = x => (x < 40 && t.tail ? 40 - (40 - x) * t.tail : x), x = v => (X(v) - X(mid)) * (t.sx ?? 1) * k;
  const y = (u, v) => { const f = t.floor?.find(f => u >= f[0] && u < f[1]); return (f && v < belly ? (v - f[2]) * (belly - base) / (belly - f[2]) : v - base) * k; };
  return { x, y, k, back: v => { const q = v / k / (t.sx ?? 1) + X(mid); return t.tail && q < 40 ? 40 - (40 - q) / t.tail : q; }, up: v => v / k + base };
}
// The parts every hoofed or furred animal shares: split hooves, knees and hocks, a tendon down the back of each leg, cupped
// ears, and shallow hollows behind the shoulder and in front of the hip. Added to the measured rows, so arrows meet them too.
const HIDE = t => t.fur[1] > 1;
function sculpt(id, t, H) {
  const out = [], late = [], src = SHAPES[id].rows;
  src.forEach((r, i) => {
    const [c, x1, y1, r1, z1, x2, y2, r2, z2, w, k, m] = r, n = src[i + 1];
    if (c === 'hoof' && !HIDE(t)) {
      for (const s of [1, -1]) out.push([c, x1 - r1 * 0.1, y1, r1 * 0.8, z1 + s * r1 * 0.42, x2 + r1 * 0.1, y2 - r2 * 0.1, r2 * 0.85, z2 + s * r1 * 0.5, 0.72, 0.12, m]);
      if (!t.floor) for (const s of [1, -1]) out.push([c, x1 - r1 * 1.1, y1 + r1 * 1.5, r1 * 0.3, z1 + s * r1 * 0.45, x1 - r1 * 1.35, y1 + r1 * 1.15, r1 * 0.16, z1 + s * r1 * 0.5, 1, 0.12, m]);
      return;
    }
    if (m && !HIDE(t) && y1 > H * 0.62 && Math.abs(z2) - Math.abs(z1) > 1.05 && r1 < H * 0.06) {   // ear: a leaf, scooped out at the front
      const L = Math.hypot(x2 - x1, y2 - y1, z2 - z1), R = Math.max(r1 * 1.3, L * 0.27), at = u => [x1 + (x2 - x1) * u, y1 + (y2 - y1) * u, z1 + (z2 - z1) * u], a = at(0.48), b = at(1.12), d = at(0.2), e = at(0.92);
      out.push([c, x1, y1, r1 * 0.95, z1, a[0], a[1], R, a[2], 0.8, k, m], [c, a[0], a[1], R, a[2], b[0], b[1], R * 0.16, b[2], 0.8, 0.1, m]);
      late.push(['inner', d[0] + R * 0.5, d[1] - R * 0.1, R * 0.45, d[2] + R * 0.75, e[0] + R * 0.35, e[1], R * 0.3, e[2] + R * 0.62, 0.8, 0.08, m]); return;
    }
    out.push(r);
    const down = y1 - y2, leg = !HIDE(t) && z1 && down > Math.abs(x2 - x1) * 1.2 && y1 < H * 0.55 && down > H * 0.08;
    if (leg && r2 < H * 0.06) {
      const lower = !n || n[0] === 'hoof' || n[2] - n[6] < H * 0.05; if (!lower && !t.paws) out.push([n[0], x2 + r2 * 0.3, y2 + r2 * 0.5, r2 * 0.86, z2, x2 + r2 * 0.22, y2 - r2 * 0.5, r2 * 0.8, z2, 0.95, 0.12, m]);
      if (lower && !t.paws) { const b = Math.min(r1, r2); out.push([c, x1 - b * 0.95, y1 - down * 0.08, b * 0.5, z1, x2 - b * 0.75, y2 + down * 0.1, b * 0.46, z2, 1, 0.09, m], [c, x2 + r2 * 0.1, y2 + r2 * 0.3, r2 * 1.16, z2, x2 + r2 * 0.25, y2 - r2 * 0.2, r2 * 1.1, z2, 1, 0.15, m]); }
    }
  });
  if (t.muscle) for (const [i, x, f, lean] of [[2, t.muscle[0], -0.62, 0.22], [0, t.muscle[1], 0.78, 0.1]]) { const b = src[i], R = b[3], cy = (b[2] + b[6]) / 2, q = R * 0.42, z = R * t.w * 0.95 + q * 0.9; late.push(['groove', x + R * (f - lean), cy + R * 0.42, q, z, x + R * (f + lean), cy - R * 0.55, q * 0.9, z, 1, 0.5, 1]); }
  return [...out, ...late];
}
function build(id) {
  const t = T[id], P = place(id), H = Math.max(...SHAPES[id].rows.map(r => r[2] + r[3])), col = {}; for (const c in t.c) col[c] = C(t.c[c]);
  const shapes = sculpt(id, t, H).flatMap(([c, x1, y1, r1, z1, x2, y2, r2, z2, w, k, m]) => (m ? [1, -1] : [1]).map(s => ({
    a: [P.x(x1), P.y(x1, y1), z1 * s * P.k], b: [P.x(x2), P.y(x2, y2), z2 * s * P.k], ra: r1 * P.k, rb: r2 * P.k, w: w ?? t.w, k: Math.max(0.003, k * 0.035 * H * P.k), c: c === 'inner' ? C('#5a4338') : c === 'groove' ? null : col[c] ?? col.body, cut: c === 'inner' || c === 'groove' })));
  // horns and antlers: smooth curves through the traced points
  const tubes = SHAPES[id].horns.flatMap(h => (h.every(p => !p[2]) ? [1] : [1, -1]).map(s => {
    const cv = new THREE.CatmullRomCurve3(h.map(p => new THREE.Vector3(P.x(p[0]), P.y(99, p[1]), p[2] * s * P.k)), false, 'centripetal'), n = h.length - 1, N = n * (t.ribs ? 11 : 6), main = h === SHAPES[id].horns[0] && !t.ribs;
    return Array.from({ length: N + 1 }, (_, i) => { const u = i / N, f = u * n, j = Math.min(n - 1, Math.floor(f)), r = h[j][3] + (h[j + 1][3] - h[j][3]) * (f - j); return { p: cv.getPoint(u), r: (i === N ? 0.04 : r * (main && i < 3 ? [1.25, 1.5, 1.12][i] : 1)) * P.k, u, base: main ? smooth(0, 0.16, u) : 1 }; });
  }));
  const thin = tubes.flatMap(q => q.slice(1).map((e, i) => ({ a: q[i].p.toArray(), b: e.p.toArray(), ra: q[i].r, rb: e.r, w: 1 })));
  if (t.muscle) { const add = (x, R, cy, f) => [1, -1].forEach(s => { const q = R * f, z = (R * t.w - q * 0.7) * s; shapes.unshift({ a: [P.x(x), P.y(99, cy - R * 0.45), z * P.k], b: [P.x(x + R * 0.12), P.y(99, cy + R * 0.25), z * 0.9 * P.k], ra: q * P.k, rb: q * 0.8 * P.k, w: 1, k: 0.02 * H * P.k, c: col.body }); }), R = SHAPES[id].rows; add(t.muscle[0], R[2][3], (R[2][2] + R[2][6]) / 2, 0.4); add(t.muscle[1], R[0][3], (R[0][2] + R[0][6]) / 2, 0.5); }
  // moose palms: a cupped plate with a row of points along its edge. Capsules stand in for it when an arrow arrives.
  const plates = [];
  for (const h of SHAPES[id].palms || []) for (const s of [1, -1]) {
    const e = h.map(p => new THREE.Vector3(P.x(p[0]), P.y(99, p[1]), p[2] * s * P.k)), m = e.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(e.length); m.y -= 1.6 * P.k; plates.push({ e, m });
    e.forEach((p, i) => { thin.push({ a: m.toArray(), b: p.toArray(), ra: 0.03, rb: 0.03, w: 1 });
      if (i < 2 || i > 8) return; const d = p.clone().sub(m).normalize(), q = p.clone().addScaledVector(d, (i % 2 ? 3.4 : 5) * (t.tine ?? 1) * P.k); q.y += 1.4 * (t.tine ?? 1) * P.k; tubes.push([0, 0.5, 1].map(u => ({ p: p.clone().addScaledVector(d, -1 * P.k).lerp(q, u), r: (0.85 - u * 0.68) * P.k, u: 0.4 + u * 0.6 }))); });
  }
  const [vx, vy, r12, r10, r8] = t.v;
  return { t, P, H, shapes, tubes, thin, plates, vital: { x: P.x(vx), y: P.y(vx, vy), r12: Math.max(0.02, r12 * P.k), r10: r10 * P.k, r8: r8 * P.k } };
}
function tubeGeo(tubes, [c0, c1, from = 0.55], ribs) {
  const pos = [], nor = [], col = [], ix = [], S = 10, A = C(c0), B = C(c1), c = new THREE.Color(), v = new THREE.Vector3(), up = new THREE.Vector3(), si = new THREE.Vector3(), d = new THREE.Vector3();
  for (const q of tubes) {
    const o = pos.length / 3; q.forEach((e, i) => {
      d.copy(q[Math.min(q.length - 1, i + 1)].p).sub(q[Math.max(0, i - 1)].p).normalize(); si.set(0.31, 0.2, 0.93).cross(d).normalize(); up.copy(d).cross(si);
      const w = i * 2.1, dip = Math.sin(w) > 0.2 ? 0 : 1, r = e.r * (ribs ? 1 + (0.045 + 0.03 * Math.sin(i * 1.7)) * (dip ? -1 : 1) * (1 - e.u * 0.7) : 1); c.copy(A).lerp(B, smooth(from, 1, e.u)); if (ribs) c.multiplyScalar(dip ? 0.62 : 0.98); c.multiplyScalar(0.42 + 0.58 * (e.base ?? 1)); const k0 = c.clone();
      for (let k = 0; k < S; k++) { const a = k / S * Math.PI * 2, bump = Math.sin(k * 2.4 + i * 0.35 + o) * Math.sin(k * 1.3 - i * 0.22 + o * 0.7); c.copy(k0).multiplyScalar(1 + 0.2 * bump); v.copy(si).multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a)); nor.push(v.x, v.y, v.z); const rr = r * (1 + 0.09 * bump * (1 - e.u * 0.6)); pos.push(e.p.x + v.x * rr, e.p.y + v.y * rr, e.p.z + v.z * rr); col.push(c.r, c.g, c.b); if (i) { const p = o + (i - 1) * S + k, n = o + (i - 1) * S + (k + 1) % S; ix.push(p, p + S, n, n, p + S, n + S); } }
    });
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(ix); return g;
}

function plateGeo(plates, [c0, c1]) { // both faces of each plate, with a bit of thickness
  const pos = [], col = [], ix = [], A = C(c0), B = C(c1), c = new THREE.Color(), N = 5;
  for (const { e, m } of plates) for (const side of [1, -1]) {
    const o = pos.length / 3, w = e.length; for (let r = 0; r <= N; r++) for (let i = 0; i < w; i++) { const p = m.clone().lerp(e[i], r / N); p.y -= Math.sin(r / N * Math.PI) * 0.02; p.y += side * 0.007 * (1 - (r / N) ** 3); pos.push(p.x, p.y, p.z); c.copy(A).lerp(B, 0.25 + 0.75 * (r / N) ** 2).multiplyScalar(0.86 + 0.2 * (i % 2)); col.push(c.r, c.g, c.b); }
    const flip = (side > 0) !== (e[0].z > 0); for (let r = 0; r < N; r++) for (let i = 0; i < w; i++) { const j = (i + 1) % w, a = o + r * w + i, b = o + r * w + j, d = a + w, f = b + w; flip ? ix.push(a, d, b, b, d, f) : ix.push(a, b, d, b, f, d); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}

function one(s, x, y, z) {
  const w = s.w, az = s.a[2] / w, bx = s.b[0] - s.a[0], by = s.b[1] - s.a[1], bz = s.b[2] / w - az;
  const px = x - s.a[0], py = y - s.a[1], pz = z / w - az;
  const t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz || 1)));
  return (Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (s.ra + (s.rb - s.ra) * t)) * Math.min(1, w);
}
function field(shapes, x, y, z, col) {
  let d = 1e3;
  for (const s of shapes) {
    if (s.cut) { const e = -one(s, x, y, z), h = Math.max(0, Math.min(1, 0.5 + 0.5 * (e - d) / s.k)); if (h > 0 && col && s.c) col.lerp(s.c, h * 0.8); d = d + (e - d) * h + s.k * h * (1 - h); continue; }
    const e = one(s, x, y, z), h = Math.max(0, Math.min(1, 0.5 + 0.5 * (d - e) / s.k));
    if (h > 0 && col) col.lerp(s.c, h);
    d = d + (e - d) * h - s.k * h * (1 - h);
  }
  return d;
}

// Turn the blended shapes into a mesh (surface nets).
function meshOf(shapes, cell) {
  const lo = [9, 9, 9], hi = [-9, -9, -9];
  for (const s of shapes) for (const [p, r] of [[s.a, s.ra], [s.b, s.rb]]) for (let i = 0; i < 3; i++) {
    const R = r * (i === 2 ? s.w : 1) + 0.04; lo[i] = Math.min(lo[i], p[i] - R); hi[i] = Math.max(hi[i], p[i] + R);
  }
  const n = lo.map((l, i) => Math.ceil((hi[i] - l) / cell) + 2), [nx, ny, nz] = n, id = (i, j, k) => i + nx * (j + ny * k);
  const f = new Float32Array(nx * ny * nz), vi = new Int32Array(f.length).fill(-1), pos = [], nor = [], col = [], ao = [], idx = [];
  // work in blocks and skip the ones that are nowhere near the surface
  let use = shapes; const B = 5, bx = Math.ceil(nx / B), by = Math.ceil(ny / B), subs = [], at = (i, j, k) => field(use, lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell), far = B * cell * 0.87 * 1.3 + 0.012;
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const I = i + (B - 1) / 2, J = j + (B - 1) / 2, K = k + (B - 1) / 2; use = shapes; const m = at(I, J, K), skip = Math.abs(m) > far;
    if (!skip) { const X = lo[0] + I * cell, Y = lo[1] + J * cell, Z = lo[2] + K * cell; use = subs[i / B + bx * (j / B + by * (k / B))] = shapes.filter(s => one(s, X, Y, Z) < Math.max(m, 0) + 2 * far + 0.06 + s.k); }   // only the shapes close by matter
    for (let c = k; c < Math.min(nz, k + B); c++) for (let b = j; b < Math.min(ny, j + B); b++) for (let a = i; a < Math.min(nx, i + B); a++) f[id(a, b, c)] = skip ? m : at(a, b, c);
  }
  const c = new THREE.Color(), e = 0.004;
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let cnt = 0, sx = 0, sy = 0, sz = 0;
    for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) {
      const A = [i + (a & 1), j + (a >> 1 & 1), k + (a >> 2)], q = a | b, B = [i + (q & 1), j + (q >> 1 & 1), k + (q >> 2)];
      const fa = f[id(...A)], fb = f[id(...B)];
      if (fa < 0 !== fb < 0) { const t = fa / (fa - fb); cnt++; sx += A[0] + (B[0] - A[0]) * t; sy += A[1] + (B[1] - A[1]) * t; sz += A[2] + (B[2] - A[2]) * t; }
    }
    if (!cnt) continue;
    const x = lo[0] + sx / cnt * cell, y = lo[1] + sy / cnt * cell, z = lo[2] + sz / cnt * cell;
    vi[id(i, j, k)] = pos.length / 3; pos.push(x, y, z);
    const near = subs[(i / B | 0) + bx * ((j / B | 0) + by * (k / B | 0))] ?? shapes, d = field(near, x, y, z, c.copy(shapes[0].c));
    const g = [field(near, x + e, y, z) - d, field(near, x, y + e, z) - d, field(near, x, y, z + e) - d], l = Math.hypot(...g) || 1;
    const o = 0.045, q = Math.max(0, Math.min(1, field(near, x + g[0] / l * o, y + g[1] / l * o, z + g[2] / l * o) / (o * 0.8))); ao.push((0.4 + 0.6 * q) * (0.82 + 0.18 * g[1] / l));
    nor.push(g[0] / l, g[1] / l, g[2] / l); col.push(c.r, c.g, c.b);
  }
  const face = (a, b, c, d, flip) => flip ? idx.push(a, c, b, b, c, d) : idx.push(a, b, c, b, d, c);
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = f[id(i, j, k)] < 0;
    if (s !== f[id(i + 1, j, k)] < 0) face(vi[id(i, j - 1, k - 1)], vi[id(i, j, k - 1)], vi[id(i, j - 1, k)], vi[id(i, j, k)], !s);
    if (s !== f[id(i, j + 1, k)] < 0) face(vi[id(i - 1, j, k - 1)], vi[id(i, j, k - 1)], vi[id(i - 1, j, k)], vi[id(i, j, k)], s);
    if (s !== f[id(i, j, k + 1)] < 0) face(vi[id(i - 1, j - 1, k)], vi[id(i, j - 1, k)], vi[id(i - 1, j, k)], vi[id(i, j, k)], !s);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('ao', new THREE.Float32BufferAttribute(ao, 1)); g.setIndex(idx);
  return g;
}

// A lock of hair pointing along -x: red is how high it stands, green nudges the paint so colours meet hair by hair, blue is its shade
function lock(g, R, x, y, dx, dy, l, w) {
  const B = 128 + (R() - 0.5) * 150 | 0, bend = (R() - 0.5) * 0.7, nx = -dy, ny = dx, mx = x + dx * l * 0.5 + nx * l * bend * 0.3, my = y + dy * l * 0.5 + ny * l * bend * 0.3, ex = x + dx * l, ey = y + dy * l, G = 60 + R() * 136;
  g.fillStyle = `rgba(${34 + R() * 30 | 0},${G | 0},${B},.6)`; g.beginPath(); g.moveTo(x + dx * l * 0.2, y + dy * l * 0.2); g.quadraticCurveTo(mx + nx * w * 1.5, my + ny * w * 1.5 - w * 0.5, ex, ey - w * 0.3); g.quadraticCurveTo(mx - nx * w * 1.5, my - ny * w * 1.5 - w * 0.5, x + dx * l * 0.2, y + dy * l * 0.2); g.fill();
  g.lineCap = 'round'; for (let i = 0; i < 5; i++) { const o = (i / 4 - 0.5) * w * 1.7, v = i % 2 ? 60 + R() * 50 : 150 + R() * 100, e = 0.72 + R() * 0.28; g.strokeStyle = `rgba(${v | 0},${Math.max(0, Math.min(255, G + (R() - 0.5) * 150)) | 0},${B},.62)`; g.lineWidth = w * (0.2 + R() * 0.22); g.beginPath(); g.moveTo(x + nx * o * 0.8, y + ny * o * 0.8); g.quadraticCurveTo(mx + nx * o, my + ny * o, x + dx * l * e + nx * o * 0.35, y + dy * l * e + ny * o * 0.35); g.stroke(); }
}
// The paint and the carving, as two pictures of the side of the target
function skins(id, d, geo) {
  const { t, P, H } = d, b = geo.boundingBox, x0 = P.back(b.min.x) - 0.5, x1 = P.back(b.max.x) + 0.5, y0 = P.up(b.min.y) - 0.5, y1 = P.up(b.max.y) + 0.5, W = x1 - x0, h = y1 - y0;
  const make = (size, f) => { const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); g.setTransform(size / W, 0, 0, -size / h, -x0 * size / W, y1 * size / h); f(g); const q = new THREE.CanvasTexture(c); q.anisotropy = 8; return q; };
  const lines = (g, c, w) => { const s = H / 50 * w; if (t.seam) { poly(g, null, t.seam); g.strokeStyle = c; g.lineWidth = 0.24 * s; g.stroke(); } for (const q of t.cuts || []) line(g, c, 0.4 * s, q); };
  const rings = (g, c, w) => { const [x, y, a, m, o] = t.v, X = (P.k * 1) / Math.abs(P.x(x + 1) - P.x(x)); g.strokeStyle = c; g.lineWidth = w * H / 50; for (const r of [a, m, o]) { g.beginPath(); g.ellipse(x, y, r * X, r, 0, 0, 7); g.stroke(); } };
  const rows = SHAPES[id].rows, near = (x, y) => { let D = 1e3, F = 1, dx = 0, dy = 0; for (const [, a, b, ra, , e, f, rb] of rows) { const ux = e - a, uy = f - b, L = Math.hypot(ux, uy) || 1, q = Math.max(0, Math.min(1, ((x - a) * ux + (y - b) * uy) / (L * L))), r = ra + (rb - ra) * q, o = Math.hypot(x - a - ux * q, y - b - uy * q) - r, s = Math.abs(uy) > Math.abs(ux) ? (uy < 0 ? 1 : -1) : ux < 0 ? 1 : -1, k = Math.exp(-Math.max(-r, o) / (H * 0.03)) * (r > H * 0.02 ? 1 : 0.3); if (o < D) { D = o; F = r; } dx += ux / L * s * k; dy += uy / L * s * k; } const l = Math.hypot(dx, dy) || 1; return [D, dx / l, dy / l, Math.max(0.42, Math.min(1, F / (H * 0.105)))]; };
  const paint = make(1024, g => { t.paint(g); });
  const L = Math.min(t.fur[0], H * 0.034) * 1.15, deep = Math.min(1, 0.55 + t.fur[2] * 0.4);
  const carve = make(1536, g => {
    g.fillStyle = 'rgb(120,128,128)'; g.fillRect(x0, y0, W, h); const R = rng(9);
    if (HIDE(t)) {   // pebbled hide with wrinkles
      const q = Math.max(t.fur[0] * 0.3, Math.sqrt(W * h) / 105), big = H * 0.05; g.fillStyle = 'rgb(84,128,118)'; g.fillRect(x0, y0, W, h);
      for (let y = y0, j = 0; y < y1; y += q * 0.86, j++) for (let x = x0 + (j % 2) * q * 0.5; x < x1; x += q) { const X = x + (R() - 0.5) * q * 0.9, Y = y + (R() - 0.5) * q * 0.9; if (near(X, Y)[0] > q * 2) continue; const e = q * (0.34 + R() * 0.3), B = 128 + (R() - 0.5) * 130 | 0, v = 128 + R() * 36 | 0; g.fillStyle = `rgb(${v},128,${B})`; g.beginPath(); g.ellipse(X, Y, e * 1.12, e * 0.9, R(), 0, 7); g.fill(); g.fillStyle = `rgba(215,128,${B},.4)`; g.beginPath(); g.ellipse(X - e * 0.15, Y + e * 0.3, e * 0.6, e * 0.36, 0, 0, 7); g.fill(); }
      for (let i = 0; i < 170; i++) { const x = x0 + R() * W, y = y0 + R() * h, [o, dx, dy] = near(x, y); if (o > 0) continue; const l = big * (0.4 + R() * 0.9), c = (R() - 0.5) * l * 0.5; g.strokeStyle = 'rgba(12,128,60,.5)'; g.lineWidth = q * (0.16 + R() * 0.2); g.beginPath(); g.moveTo(x + dy * l * 0.5, y - dx * l * 0.5); g.quadraticCurveTo(x + dx * c, y + dy * c, x - dy * l * 0.5, y + dx * l * 0.5); g.stroke(); }
    } else {
      const n = Math.min(9500, W * h / (L * L) * 17), A = Array.from({ length: n }, () => [x0 + R() * W, y0 + R() * h]).sort((a, b) => a[0] + a[1] * 0.8 - b[0] - b[1] * 0.8), sag = 0.3 - t.fur[1] * 0.35;
      for (const [x, y] of A) { const [o, dx, dy, fine] = near(x, y); if (o > L * 0.5) continue; const a = Math.atan2(dy, dx) + sag * Math.abs(dx) + (R() - 0.5) * 0.45 + Math.sin(x * 9 / H + y * 6 / H) * 0.22; lock(g, R, x, y, Math.cos(a), Math.sin(a), L * fine * (0.75 + R() * 0.7), L * fine * (0.11 + R() * 0.07)); }
    }
    g.globalCompositeOperation = 'multiply'; lines(g, 'rgb(30,255,190)', 1.1); g.globalCompositeOperation = 'source-over'; rings(g, 'rgba(26,128,90,.75)', 0.2);
  });
  // where the paint must stay sharp: the nose, or the whole face of a target that looks at you
  const tip = t.front ? null : rows.filter(r => r[6] > H * 0.33).sort((a, b) => b[5] + b[7] - a[5] - a[7])[0], [fx, fy, fr] = tip ? [tip[5] + tip[7] * 0.3, tip[6], H * 0.05] : [found.reduce((a, e) => a + e.x, 0) / found.length, found.reduce((a, e) => a + e.y, 0) / found.length - H * 0.06, H * 0.14];
  const look = { face: new THREE.Vector3((fx - x0) / W, (fy - y0) / h, h / fr), nudge: HIDE(t) ? new THREE.Vector2() : new THREE.Vector2(L * 1.5 / W, L * 1.15 / h), aspect: W / h, deep };
  const p = geo.attributes.position, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = (P.back(p.getX(i)) - x0) / W; uv[i * 2 + 1] = (P.up(p.getY(i)) - y0) / h; }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return { paint, carve, look };
}
let grain;
const getGrain = () => grain ??= (() => {
  const c = document.createElement('canvas'), S = 512; c.width = c.height = S; const g = c.getContext('2d'), R = rng(77); g.fillStyle = 'rgb(120,128,128)'; g.fillRect(0, 0, S, S);
  const A = Array.from({ length: 2200 }, () => [R() * S, R() * S]).sort((a, b) => a[0] - b[0]); A.forEach(([x, y], i) => { const a = Math.PI + (R() - 0.5) * 0.6, l = 30 + R() * 26, w = 4 + R() * 3; for (const X of [0, S, -S]) for (const Y of [0, S, -S]) if (x + X > -S * 0.1 && x + X < S * 1.15 && y + Y > -20 && y + Y < S + 20) lock(g, rng(i + 5), x + X, y + Y, Math.cos(a), Math.sin(a), l, w); });
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
})();
function foam({ paint, carve, look }, v) {
  const m = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 18, specular: '#26221e' });
  m.onBeforeCompile = s => {
    s.uniforms.grain = { value: getGrain() }; s.uniforms.paintMap = { value: paint }; s.uniforms.carveMap = { value: carve }; s.uniforms.ringsOn = RINGS; s.uniforms.vit = { value: new THREE.Vector2(v.x, v.y) }; s.uniforms.radii = { value: new THREE.Vector3(v.r12, v.r10, v.r8) };
    s.uniforms.face = { value: look.face }; s.uniforms.nudge = { value: look.nudge }; s.uniforms.shape = { value: new THREE.Vector2(look.aspect, look.deep) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFoam; varying vec4 vFn; varying vec2 vSide; attribute float ao; varying float vAo;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFoam = position; vFn = vec4(abs(normal), normal.y); vSide = uv; vAo = ao;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vFoam; varying vec4 vFn; varying vec2 vSide; varying float vAo; uniform sampler2D grain, paintMap, carveMap; uniform float ringsOn; uniform vec2 vit, nudge, shape; uniform vec3 radii, face;
      float sideOn; vec3 cv;
      vec3 foamH(vec3 p, vec2 q){ float u = vFn.y / (vFn.x + vFn.y + 0.001); vec3 a = mix(texture2D(grain, p.yz * 2.6).rgb, texture2D(grain, p.xz * 2.6).rgb, u); return mix(a, texture2D(carveMap, q).rgb, sideOn); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      sideOn = smoothstep(0.22, 0.55, vFn.z); cv = foamH(vFoam, vSide);
      vec2 fd = (vSide - face.xy) * vec2(shape.x, 1.0) * face.z; float sharp = smoothstep(0.8, 1.6, length(fd)) * (0.3 + 0.7 * smoothstep(3.0, 7.0, length(fd)));
      vec4 pt = texture2D(paintMap, vSide + (cv.g - 0.5) * nudge * sharp, 1.6 * sharp); vec3 base = mix(diffuseColor.rgb, pow(pt.rgb, vec3(2.2)), pt.a);
      float cloud = texture2D(grain, vFoam.xy * 0.31).b * 0.6 + texture2D(grain, vFoam.yx * 0.83).b * 0.4, h = mix(0.5, cv.r, shape.y);
      base = mix(vec3(dot(base, vec3(0.3, 0.59, 0.11))), base, 0.76);                                   // foam paint is never bright
      base *= mix(vec3(0.84, 0.86, 0.9), vec3(1.13, 1.1, 1.04), smoothstep(0.3, 0.7, cloud)) * (0.86 + 0.28 * cv.b);
      base *= 1.0 - 0.34 * smoothstep(0.35, 0.95, vFn.w);                                               // darker airbrush along the back
      base *= mix(vec3(0.4, 0.36, 0.33), vec3(1.14), smoothstep(0.14, 0.66, h));                        // stain in the grooves
      base = mix(base, base * 1.25 + vec3(0.035, 0.032, 0.027), smoothstep(0.66, 0.95, h) * 0.6);       // lighter brush on the tips
      diffuseColor.rgb = base * vAo;
      if (ringsOn > 0.0 && vFn.z > 0.2) { float rd = length(vFoam.xy - vit), px = fwidth(rd) * 1.5 + 0.0006; vec3 on = 1.0 - smoothstep(vec3(px * 0.6), vec3(px * 1.5), abs(vec3(rd) - radii));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.92, 0.72), max(on.y, on.z) * 0.8 * ringsOn); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.22, 0.04), on.x * ringsOn); }`)
      .replace('#include <specularmap_fragment>', 'float specularStrength = 0.25 + 1.3 * cv.r;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition); float hx = foamH(vFoam + dFdx(vFoam), vSide + dFdx(vSide)).r - cv.r, hy = foamH(vFoam + dFdy(vFoam), vSide + dFdy(vSide)).r - cv.r; vec3 r1 = cross(py, normal), r2 = cross(normal, px); float det = dot(px, r1);
        normal = normalize(abs(det) * normal - 0.0075 * shape.y * sign(det) * (hx * r1 + hy * r2)); }`);
  };
  return m;
}

// Glossy eyeballs in almond lids, seated in the head wherever the paint put an eye
const balls = {};
const ball = iris => balls[iris] ??= picture(128, 128, (g, w) => {
  const c = w / 2, q = g.createRadialGradient(c, c, 0, c, c, c); if (iris) { q.addColorStop(0, iris); q.addColorStop(0.55, iris); q.addColorStop(0.8, '#4a2c0c'); q.addColorStop(1, '#0a0705'); } else { q.addColorStop(0, '#1c130d'); q.addColorStop(0.5, '#33231a'); q.addColorStop(0.75, '#1b120d'); q.addColorStop(1, '#070504'); }
  g.fillStyle = q; g.fillRect(0, 0, w, w); if (iris) { const R = rng(4); for (let i = 0; i < 90; i++) { const a = R() * 6.283; g.strokeStyle = `rgba(${R() < 0.5 ? '70,35,5' : '255,215,120'},.3)`; g.lineWidth = 1; g.beginPath(); g.moveTo(c + Math.cos(a) * 14, c + Math.sin(a) * 14); g.lineTo(c + Math.cos(a) * (28 + R() * 16), c + Math.sin(a) * (28 + R() * 16)); g.stroke(); } }
  g.fillStyle = '#030202'; g.beginPath(); iris ? g.ellipse(c, c, 11, 19, 0, 0, 7) : g.ellipse(c, c + 2, 26, 15, 0, 0, 7); g.fill();
  const sky = g.createLinearGradient(0, 14, 0, 62); sky.addColorStop(0, 'rgba(150,175,205,.5)'); sky.addColorStop(1, 'rgba(120,140,170,0)'); g.fillStyle = sky; g.beginPath(); g.ellipse(c, 40, 40, 24, 0, 0, 7); g.fill();   // sky mirrored in the top half
  const lit = g.createRadialGradient(c + 12, 40, 0, c + 12, 40, 9); lit.addColorStop(0, 'rgba(255,255,255,.95)'); lit.addColorStop(0.45, 'rgba(255,255,255,.75)'); lit.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = lit; g.fillRect(c, 28, 26, 26); });
function setEyes(d, eyes, sdf) {
  const { P, t } = d, out = [], RIM = 28, V = (...a) => new THREE.Vector3(...a);
  for (const e of eyes) for (const side of t.front ? [1] : [1, -1]) {
    const x = P.x(e.x), y = P.y(e.x, e.y), r = e.r * P.k; let z = 1.2; for (let i = 0; i < 200; i++) { const q = sdf(x, y, z * side); if (q < 0.0008) break; z -= Math.max(0.0008, q * 0.8); if (z < 0) break; } if (z < 0) continue;
    const h = 0.004, n = V(sdf(x + h, y, z * side) - sdf(x - h, y, z * side), sdf(x, y + h, z * side) - sdf(x, y - h, z * side), sdf(x, y, z * side + h) - sdf(x, y, z * side - h)).normalize().lerp(V(0, 0, side), 0.35).normalize(), f = V(1, t.front ? 0 : -0.22, 0).addScaledVector(n, -n.x + (t.front ? 0 : 0.22 * n.y)).normalize(), u = V().crossVectors(n, f).multiplyScalar(side).normalize(), at = V(x, y, z * side);
    // almond outline: rounder on top, drawn to a point at the front corner
    const rim = (a, k) => { const c = Math.cos(a), s = Math.sin(a); return [c * (1.36 + (c > 0 ? 0.34 * c ** 8 * k : 0)) * r, (s > 0 ? 0.86 : 0.7) * s * (1 - 0.34 * Math.abs(c) ** 3) * r - (c > 0 ? 0.16 * c ** 6 * r : 0)]; };
    const strip = (rows, uv) => { const p = [], T = [], ix = []; rows.forEach(([k, up, big], j) => { for (let i = 0; i <= RIM; i++) { const a = i / RIM * Math.PI * 2, [X, Y] = rim(a, big ?? 0), q = at.clone().addScaledVector(f, X * k).addScaledVector(u, Y * k).addScaledVector(n, up * r); p.push(q.x, q.y, q.z); if (uv) T.push(0.5 + Math.cos(a) * k * 0.5, 0.5 + Math.sin(a) * k * 0.5); if (j && i) { const b = j * (RIM + 1) + i, m = b - RIM - 1; side > 0 ? ix.push(m - 1, b - 1, b, m - 1, b, m) : ix.push(m - 1, b, b - 1, m - 1, m, b); } } });
      const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); if (uv) G.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); G.setIndex(ix); G.computeVertexNormals(); return G; };
    const eb = new THREE.Mesh(strip([[0, 0.5], [0.3, 0.475], [0.55, 0.41], [0.78, 0.29], [1, 0.08]], true), new THREE.MeshPhongMaterial({ map: ball(e.iris), shininess: 160, specular: '#cfd6e0', side: THREE.DoubleSide }));
    const lid = new THREE.Mesh(strip([[0.93, 0.12], [1.0, 0.3, 0.5], [1.12, 0.32, 1], [1.3, 0.16, 1], [1.5, -0.12, 1]]), new THREE.MeshPhongMaterial({ color: t.lid ?? '#15100d', shininess: 40, specular: '#3a332e', side: THREE.DoubleSide }));
    out.push(eb, lid);
  }
  return out;
}

// ---------- novelty targets ----------
const lamb = o => new THREE.MeshPhongMaterial({ shininess: 14, specular: '#222', ...o });
const picture = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const disc = (r, deep, tex, side) => { const g = new THREE.Group(), a = new THREE.Mesh(new THREE.CylinderGeometry(r, r, deep, 40, 1, true).rotateX(Math.PI / 2), lamb({ color: side })), b = new THREE.Mesh(new THREE.CircleGeometry(r, 40).translate(0, 0, deep / 2), lamb({ map: tex })), c = new THREE.Mesh(new THREE.CircleGeometry(r, 40).rotateY(Math.PI).translate(0, 0, -deep / 2), lamb({ color: side })); g.add(a, b, c); return g; };
const inDisc = (x, y, z, r, deep) => Math.max(Math.hypot(x, y) - r, Math.abs(z) - deep / 2);
const NOVELTY = {
  // A flat steel buck with one hole over the vitals. Through the hole is foam; anywhere else breaks the arrow.
  steel() {
    const pts = [[-24, 0], [-22, 13], [-23, 21], [-26, 27], [-25, 34], [-19, 37.5], [-4, 36.5], [6, 37], [10, 41], [11.5, 47], [8, 50], [4, 53], [6, 55.4], [11, 53.8], [13.4, 55.4], [12.6, 60], [9, 64], [7.4, 70], [10, 70.6], [12, 66], [14.4, 62.4], [16, 56.6], [18, 56.6], [19.6, 62.4], [22, 66], [24, 70.6], [26.6, 70], [25, 64], [21.4, 60], [20.6, 55.4], [23, 53.8], [28, 55.4], [30, 53], [26, 50], [22.5, 47], [23, 40], [22, 32], [19, 25], [17.6, 13], [18.6, 0], [13, 0], [12.4, 12], [10.6, 21.6], [-4, 20], [-13, 21.6], [-15.4, 13], [-17, 0]].map(([x, y]) => [x * IN, y * IN]);
    const v = { x: 5.5 * IN, y: 29.5 * IN, r12: 2 * IN, r10: 4.6 * IN, r8: 4.6 * IN, out: 0 }, sh = new THREE.Shape(pts.map(p => new THREE.Vector2(...p))), hole = (x, y, r) => { const h = new THREE.Path(); h.absarc(x * IN, y * IN, r * IN, 0, Math.PI * 2, true); sh.holes.push(h); };
    hole(5.5, 29.5, 4.6); hole(14, 50.4, 1); hole(20, 50.4, 1); hole(17, 46.4, 1.3);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.01, bevelEnabled: false, curveSegments: 20 }).translate(0, 0, -0.005); geo.setIndex([...Array(geo.attributes.position.count).keys()]);
    const tex = picture(256, 256, (g, w) => { [[1, '#c9252b'], [0.62, '#d9333a'], [0.435, '#101010']].forEach(([r, c]) => { g.fillStyle = c; g.beginPath(); g.arc(w / 2, w / 2, w / 2 * r, 0, 7); g.fill(); }); g.strokeStyle = '#eee'; g.lineWidth = 2; g.beginPath(); g.arc(w / 2, w / 2, w * 0.217, 0, 7); g.stroke(); });
    const D = disc(4.62 * IN, 0.2, tex, '#1c1c1c'); D.position.set(v.x, v.y, -0.115);
    const inside = (x, y) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [a, b] = pts[i], [d, e] = pts[j]; if (b > y !== e > y && x < (d - a) * (y - b) / (e - b) + a) c = !c; } return c; };
    const edge = (x, y) => { let m = 9; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [a, b] = pts[j], [d, e] = pts[i], q = d - a, w = e - b, t = Math.max(0, Math.min(1, ((x - a) * q + (y - b) * w) / (q * q + w * w))); m = Math.min(m, Math.hypot(x - a - q * t, y - b - w * t)); } return inside(x, y) ? -m : m; };
    return { v, geo, parts: [new THREE.Mesh(geo, lamb({ color: '#c79a5c', shininess: 40, specular: '#665' })), D], maps: [tex], steel: true,
      sdf: (x, y, z) => { const h = Math.hypot(x - v.x, y - v.y), plate = Math.max(edge(x, y), 4.6 * IN - 0.0046 - h, Math.abs(z) - 0.005); return Math.min(plate, inDisc(x - v.x, y - v.y, z + 0.115, 4.62 * IN, 0.2)); } };
  },
  // The far prize shot: a round foam target on a stand
  bomb() {
    const R = 0.36, v = { x: 0, y: 1.02, r12: 0.055, r10: 0.13, r8: 0.24 }, tex = picture(512, 512, (g, w) => {
      g.fillStyle = '#15171a'; g.fillRect(0, 0, w, w); g.fillStyle = '#ffb31a'; g.beginPath(); g.moveTo(w / 2, w * 0.1); g.lineTo(w * 0.9, w / 2); g.lineTo(w / 2, w * 0.9); g.lineTo(w * 0.1, w / 2); g.fill();
      for (const [r, c] of [[v.r8, null], [v.r10, '#e23b26'], [v.r12, '#fff2c4']]) { g.beginPath(); g.arc(w / 2, w / 2, r / R * w / 2, 0, 7); if (c) { g.fillStyle = c; g.fill(); } g.strokeStyle = '#1a1208'; g.lineWidth = 3; g.stroke(); } });
    const D = disc(R, 0.24, tex, '#1b1d20'); D.position.y = v.y; const wood = lamb({ color: '#8a6a44' }), leg = (x, z, a, b) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.2, 8), wood); m.position.set(x, 0.42, z); m.rotation.set(a, 0, b); return m; };
    const geo = new THREE.CircleGeometry(R, 40).translate(0, v.y, 0);
    return { v, geo, parts: [D, leg(-0.3, 0, 0, -0.22), leg(0.3, 0, 0, 0.22), leg(0, -0.3, 0.45, 0)], maps: [tex], sdf: (x, y, z) => inDisc(x, y - v.y, z, R, 0.24) };
  },
};

// Only the last few targets stay in memory, so a long course does not fill up a phone.
const cache = {}, order = [], KEEP = 4;
export function getAnimal(id) {
  if (order.includes(id)) order.splice(order.indexOf(id), 1); order.push(id);
  if (cache[id]) return cache[id];
  while (order.length > KEEP) { const o = order.shift(); cache[o].maps.forEach(m => m.dispose()); cache[o].group.traverse(m => { m.geometry?.dispose(); m.material?.dispose(); }); delete cache[o]; }
  if (NOVELTY[id]) {
    const n = NOVELTY[id](), group = new THREE.Group(); group.add(...n.parts); n.geo.computeBoundingBox(); group.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    return cache[id] = { id, name: NAMES[id], maps: n.maps, group, geo: n.geo, thin: [], sdf: n.sdf, vital: n.v, box: n.geo.boundingBox, steel: n.steel };
  }
  const d = build(id), fat = d.shapes, { thin, tubes } = d, group = new THREE.Group(), geo = meshOf(fat, d.t.cell ?? 0.0115); geo.computeBoundingBox();
  found = []; const skin = skins(id, d, geo), eyes = found; group.add(new THREE.Mesh(geo, foam(skin, d.vital)));
  if (tubes.length) group.add(new THREE.Mesh(tubeGeo(tubes, d.t.horn, d.t.ribs), new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 30, specular: '#333' })));
  if (d.plates.length) group.add(new THREE.Mesh(plateGeo(d.plates, d.t.horn), new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 12, specular: '#221', emissive: '#4a3a2c', side: THREE.DoubleSide })));
  const sdf = (x, y, z) => { let q = field(fat, x, y, z); for (const s of thin) q = Math.min(q, one(s, x, y, z)); return q; };
  group.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); if (d.plates.length) group.children.at(-1).receiveShadow = false;
  group.add(...setEyes(d, eyes, (x, y, z) => field(fat, x, y, z)));
  return cache[id] = { id, name: d.t.name, maps: [skin.paint, skin.carve], group, geo, thin, sdf, vital: d.vital, box: geo.boundingBox };
}

// First point where the segment a→b (in the animal's own space) enters the foam, or null.
export function hitAnimal(an, a, b) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), d = [0, 1, 2].map(i => (b[i] - a[i]) / L);
  for (let t = 0; t <= L;) {
    const p = [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t], q = an.sdf(...p);
    if (q < 0.002) return p;
    t += Math.max(0.003, q * 0.6);
  }
  return null;
}
