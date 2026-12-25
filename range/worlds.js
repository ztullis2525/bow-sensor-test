// The two places you shoot: an indoor hall and a mountain lane.
import * as THREE from './vendor/three.min.js';
import { YD, SPOTS, X_R, SHAFT_R, groundHeight, rng, noise, fbm, smooth } from './core.js';
import { getAnimal, hitAnimal } from './animals.js';

export const FONT = '"Archivo Black", "Arial Black", system-ui, sans-serif';
export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.ctx = g; return t;
}
const RC = [[0.10, '#45b1e6'], [0.08, '#ee3b30'], [0.06, '#ee3b30'], [0.04, '#fbe62f'], [0.02, '#fbe62f']];
// px = pixels per metre
export function drawFace(g, cx, cy, px, arrows = []) {
  for (const [sx, sy] of SPOTS) {
    const x = cx + sx * px, y = cy - sy * px, t = px * 0.0035;
    for (const [r, c] of [...RC, [X_R, null]]) {
      g.beginPath(); g.arc(x, y, r * px, 0, 7);
      if (c) { g.fillStyle = c; g.fill(); }
      g.lineWidth = Math.max(0.8, px * 0.0006); g.strokeStyle = '#1a1a1a'; g.stroke();
    }
    g.lineWidth = Math.max(0.8, px * 0.0006); g.beginPath(); g.moveTo(x - t, y - t); g.lineTo(x + t, y + t); g.moveTo(x + t, y - t); g.lineTo(x - t, y + t); g.stroke();
  }
  g.fillStyle = '#1c1c1c'; g.font = `${px * 0.052}px Arial, system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const [n, x, y] of [['1', -0.2, -0.205], ['2', 0.14, 0.195], ['3', 0.2, -0.205]]) g.fillText(n, cx + x * px, cy - y * px);
  arrows.forEach(a => mark(g, cx + a.x * px, cy - a.y * px, Math.max(5, SHAFT_R * px)));
}
export function mark(g, x, y, r) {
  g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = '#7dff3c'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#0a1206'; g.stroke();
}
const box = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); return o; };
const lam = (c, o) => new THREE.MeshLambertMaterial({ color: c, ...o });

export function dispose(group) {
  group.traverse(o => { if (o.userData.keep) return; o.geometry?.dispose(); for (const m of [].concat(o.material || [])) { if (!m.map?.keep) m.map?.dispose(); m.dispose(); } if (o.isInstancedMesh) o.dispose(); });
}

// ---------- indoor venue ----------
// The hall follows photos of the big Las Vegas indoor shoot: a hotel ballroom with gilded panels, a coffered
// ceiling and loud carpet, and black bales with two rows of 3-spot faces. The stage is the dark finals arena.
const spots3 = (g, x, y, r) => [[0, -0.9], [-1, 0.8], [1, 0.8]].forEach(([a, b]) => ['#45b1e6', '#ee3b30', '#fbe62f'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(x + a * r * 1.05, y + b * r, r * (0.95 - i * 0.32), 0, 7); g.fill(); }));
function carpetTex() { return canvasTex(1024, 1024, (g, w) => { // one 6 m repeat: medallions in orange, red, navy and cream
  g.fillStyle = '#8d4432'; g.fillRect(0, 0, w, w); const R = rng(12);
  for (let i = 0; i < 700; i++) { g.fillStyle = ['#b5653c', '#8a2f24', '#38426a', '#d9a55c'][i % 4]; g.globalAlpha = 0.5; g.beginPath(); g.ellipse(R() * w, R() * w, 5 + R() * 16, 3 + R() * 6, R() * 3, 0, 7); g.fill(); } g.globalAlpha = 1;
  const med = (x, y, r) => { [['#26305a', 1], ['#d8b06a', 0.9], ['#8d4432', 0.8], ['#e4d3ae', 0.58], ['#38426a', 0.5], ['#b5653c', 0.3], ['#e4d3ae', 0.14]].forEach(([c, k], n) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i <= 64; i++) { const a = i / 64 * 6.2832, q = r * k * (1 + 0.09 * Math.cos(a * 8 + n)); g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.fill(); }); g.fillStyle = '#d8b06a'; for (let i = 0; i < 16; i++) { const a = i / 16 * 6.2832; g.beginPath(); g.arc(x + Math.cos(a) * r * 0.69, y + Math.sin(a) * r * 0.69, r * 0.045, 0, 7); g.fill(); } };
  for (const [x, y] of [[0, 0], [w, 0], [0, w], [w, w]]) med(x, y, 220); med(w / 2, w / 2, 220); for (const [x, y] of [[w / 2, 0], [w / 2, w], [0, w / 2], [w, w / 2]]) med(x, y, 92);
  for (let i = 0; i < 16000; i++) { g.fillStyle = i % 2 ? 'rgba(255,240,210,.06)' : 'rgba(0,0,0,.08)'; g.fillRect(Math.random() * w, Math.random() * w, 3, 3); }
}); }
function panelTex() { return canvasTex(1024, 1024, (g, w, h) => { // 5 m wide, 6.4 m high
  g.fillStyle = '#d9c8a6'; g.fillRect(0, 0, w, h); const frame = (x, y, a, b) => { g.fillStyle = '#efe6d2'; g.fillRect(x, y, a, b); for (const [o, lw, c] of [[0, 16, '#a97a2e'], [0, 7, '#e2bb66'], [24, 4, '#b98a3c']]) { g.lineWidth = lw; g.strokeStyle = c; g.strokeRect(x + o, y + o, a - o * 2, b - o * 2); }
    for (const [cx, cy, sx, sy] of [[x, y, 1, 1], [x + a, y, -1, 1], [x, y + b, 1, -1], [x + a, y + b, -1, -1]]) { g.save(); g.translate(cx, cy); g.scale(sx, sy); g.lineWidth = 6; g.strokeStyle = '#c08f3c'; for (const q of [34, 54, 72]) { g.beginPath(); g.arc(q, q * 0.8, q * 0.42, 2.4, 6.2); g.stroke(); g.beginPath(); g.arc(q * 0.8, q, q * 0.42, 1.2, 4.6); g.stroke(); } g.restore(); } };
  frame(60, 150, 400, 640); frame(560, 150, 400, 640); g.fillStyle = '#c49a4e'; g.fillRect(0, 60, w, 16); g.fillRect(0, 100, w, 8); g.fillStyle = '#b98a3c'; g.fillRect(500, 110, 20, 760); g.fillRect(0, 868, w, 14); g.fillStyle = '#5a3a24'; g.fillRect(0, 960, w, 64);
}); }
export function makeHall(stage = false) {
  const g = new THREE.Group(), D = 20 * YD, back = D + (stage ? 5 : 3.4), W = stage ? 44 : 40, H = stage ? 11 : 7.6, cy = 1.45, low = 0.94, len = back + 9;
  const add = (...o) => { g.add(...o); return o[0]; }, plane = (w, h, m, x, y, z) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); o.position.set(x, y, z); return add(o); }, rep = (t, x, y) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(x, y); return t; };
  add(stage ? new THREE.HemisphereLight('#7f8cc8', '#2a1a18', 0.55) : new THREE.HemisphereLight('#fff2dc', '#8a6a55', 2.5));
  const sun = new THREE.DirectionalLight(stage ? '#fff8ee' : '#fff0d4', stage ? 3.6 : 2); sun.position.set(2.5, 7.4, -D + 8); sun.target.position.set(0, 0.8, -D); add(sun, sun.target);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 5, bottom: -5, near: 0.5, far: 24 }); sun.shadow.camera.updateProjectionMatrix(); sun.shadow.normalBias = 0.02; sun.shadow.bias = -0.0005;
  const black = lam('#17171a'), drape = new THREE.MeshLambertMaterial({ map: rep(canvasTex(256, 64, (c, w, h) => { const q = c.createLinearGradient(0, 0, w, 0); for (let i = 0; i <= 16; i++) q.addColorStop(i / 16, i % 2 ? '#0b0b0d' : i % 4 ? '#26262b' : '#1c1c20'); c.fillStyle = q; c.fillRect(0, 0, w, h); }), 14, 1) });
  // floor
  const floor = plane(W, len, new THREE.MeshLambertMaterial({ map: rep(stage ? canvasTex(256, 256, (c, w) => { c.fillStyle = '#34343a'; c.fillRect(0, 0, w, w); for (let i = 0; i < 4000; i++) { c.fillStyle = `rgba(${i % 2 ? '255,255,255' : '0,0,0'},.06)`; c.fillRect(Math.random() * w, Math.random() * w, 2, 2); } }) : carpetTex(), W / 4.4, len / 4.4) }), 0, 0, 9 - len / 2); floor.rotation.x = -Math.PI / 2;
  const tape = (z, h, c) => { const o = plane(W, h, lam(c), 0, 0.006, z); o.rotation.x = -Math.PI / 2; }; tape(-0.5, 0.06, stage ? '#ffd21f' : '#f4f1e6'); tape(-D + 0.7, 0.05, '#f4f1e6');
  // walls and ceiling
  const box2 = (w, h, d, m, x, y, z) => add(box(w, h, d, m, x, y, z));
  if (stage) {
    box2(W, H, 0.2, lam('#0c0c12'), 0, H / 2, -back); for (const s of [1, -1]) box2(0.2, H, len, lam('#0a0a0f'), s * W / 2, H / 2, 9 - len / 2); box2(W, 0.2, len, lam('#08080c'), 0, H, 9 - len / 2);
    // floor banner along the shooting line
    const run = plane(W, 1.5, new THREE.MeshLambertMaterial({ map: rep(canvasTex(1024, 160, (c, w, h) => { c.fillStyle = '#ffc21a'; c.fillRect(0, 0, w, h); c.fillStyle = '#15151a'; c.fillRect(0, 14, w, h - 28); c.fillStyle = '#d3202c'; c.fillRect(0, 30, w, h - 60); c.fillStyle = '#fff'; c.font = `72px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('FULL DRAW  •  FINALS', w / 2, h / 2 + 4); }), W / 9, 1) }), 0, 0.008, -2); run.rotation.x = -Math.PI / 2;
    // big screen
    plane(12, 4.6, new THREE.MeshBasicMaterial({ toneMapped: false, map: canvasTex(1536, 590, (c, w, h) => { const q = c.createLinearGradient(0, 0, w, h); q.addColorStop(0, '#0f1534'); q.addColorStop(1, '#2a0f2c'); c.fillStyle = q; c.fillRect(0, 0, w, h); [['#45b1e6', 0], ['#ee3b30', 26], ['#ffc21a', 52]].forEach(([k, o]) => { c.fillStyle = k; c.fillRect(0, 250 + o, w, 17); }); c.fillStyle = '#101426'; c.beginPath(); c.roundRect(420, 90, 700, 410, 40); c.fill(); c.lineWidth = 10; c.strokeStyle = '#ffc21a'; c.stroke(); c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = `96px ${FONT}`; c.fillText('INDOOR', w / 2, 215, 620); c.fillStyle = '#ffc21a'; c.fillText('SHOOTDOWN', w / 2, 315, 620); ['#45b1e6', '#ee3b30', '#fbe62f'].forEach((k, i) => { for (const x of [-150, 0, 150]) { c.fillStyle = k; c.beginPath(); c.arc(w / 2 + x, 410, 58 - i * 19, 0, 7); c.fill(); } }); }) }), 0, 6, -back + 0.2);
    // truss, lamps and light beams
    const tr = lam('#4a4c55'); for (const z of [-D + 5, -D - 1.6]) { for (const y of [H - 1.1, H - 1.5]) box2(W - 6, 0.06, 0.06, tr, 0, y, z); for (let x = -18; x <= 18; x += 1) { const o = box2(0.035, 0.56, 0.035, tr, x, H - 1.3, z); o.rotation.z = x % 2 ? 0.75 : -0.75; } }
    const beamTex = canvasTex(8, 128, (c, w, h) => { const q = c.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#ffffff'); q.addColorStop(0.5, '#4a4a4a'); q.addColorStop(1, '#000000'); c.fillStyle = q; c.fillRect(0, 0, w, h); });
    for (let i = -4; i <= 4; i++) { const col = ['#7aa2ff', '#ffffff', '#ff9a5a'][(i + 6) % 3], z = -D - 1.6, cone = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 1.1, 7.5, 20, 1, true).translate(0, -3.75, 0), new THREE.MeshBasicMaterial({ map: beamTex, color: col, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); cone.position.set(i * 3.6, H - 1.6, z); cone.rotation.z = i * 0.09; cone.userData.beam = 1; add(cone); const l = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffffff' })); l.position.set(i * 3.6, H - 1.65, z); add(l); }
    // crowd in the dark on both sides
    const R = rng(3), n = 420, heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshLambertMaterial(), n), bods = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.21, 0.35, 3, 8), new THREE.MeshLambertMaterial(), n), M = new THREE.Matrix4(), c = new THREE.Color();
    for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1, row = Math.floor(R() * 8), x = s * (12.6 + row * 1.05), y = 0.75 + row * 0.42, z = 5 - R() * (back + 3); heads.setMatrixAt(i, M.makeTranslation(x, y + 0.62, z)); heads.setColorAt(i, c.set(['#8a6248', '#c79a78', '#5a3d2c', '#222'][i % 4])); bods.setMatrixAt(i, M.makeTranslation(x, y + 0.16, z)); bods.setColorAt(i, c.set(['#7a1f24', '#26365e', '#222226', '#5a5a60', '#8a6a20'][i % 5])); }
    add(heads, bods); for (const s of [1, -1]) { for (let r = 0; r < 8; r++) box2(1.05, 0.42 * (r + 1), len, black, s * (12.6 + r * 1.05), 0.21 * (r + 1), 9 - len / 2); box2(0.06, 1, len, drape, s * 12, 0.5, 9 - len / 2); }
  } else {
    const wall = (w, x, z, r) => { const o = plane(w, H - 1.2, new THREE.MeshLambertMaterial({ map: rep(panelTex(), Math.round(w / 5), 1) }), x, (H - 1.2) / 2, z); o.rotation.y = r; }; wall(W, 0, -back, 0); wall(len, -W / 2, 9 - len / 2, Math.PI / 2); wall(len, W / 2, 9 - len / 2, -Math.PI / 2); wall(W, 0, 9, Math.PI);
    for (const s of [1, -1]) box2(1.4, 1.2, len, new THREE.MeshLambertMaterial({ color: '#cbb793', emissive: '#4a4030' }), s * (W / 2 - 0.7), H - 0.6, 9 - len / 2); box2(W, 1.2, 1.2, new THREE.MeshLambertMaterial({ color: '#cbb793', emissive: '#4a4030' }), 0, H - 0.6, -back + 0.6);
    // coffered ceiling with downlights
    const top = plane(W, len, new THREE.MeshBasicMaterial({ map: rep(canvasTex(512, 512, (c, w) => { c.fillStyle = '#a8967a'; c.fillRect(0, 0, w, w); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const x = i * 128 + 12, y = j * 128 + 12; c.fillStyle = '#4d4336'; c.fillRect(x, y, 104, 104); c.fillStyle = '#6d6150'; c.fillRect(x, y, 104, 12); c.fillStyle = '#2f2921'; c.fillRect(x + 14, y + 14, 78, 78); if ((i + j * 2) % 4 === 0) { const q = c.createRadialGradient(x + 52, y + 52, 4, x + 52, y + 52, 42); q.addColorStop(0, '#fffdf2'); q.addColorStop(0.4, '#ffe9b8'); q.addColorStop(1, 'rgba(255,220,150,0)'); c.fillStyle = q; c.fillRect(x + 6, y + 6, 92, 92); } } }), W / 4, len / 4) }), 0, H - 0.02, 9 - len / 2); top.rotation.x = Math.PI / 2;
    for (let x = -15; x <= 15; x += 10) box2(0.9, 0.35, len, new THREE.MeshBasicMaterial({ color: '#8d7c60' }), x + 5, H - 0.18, 9 - len / 2);
    // hanging banners
    const ban = (x, bg, f) => plane(3, 3, new THREE.MeshLambertMaterial({ map: canvasTex(512, 512, (c, w) => { c.fillStyle = bg; c.fillRect(0, 0, w, w); f(c, w); }) }), x, 4.75, -back + 0.25);
    ban(-3.4, '#141a38', (c, w) => { [['#45b1e6', 0], ['#ee3b30', 22], ['#ffc21a', 44]].forEach(([k, o]) => { c.fillStyle = k; c.fillRect(0, 300 + o, w, 15); }); c.textAlign = 'center'; c.fillStyle = '#ffc21a'; c.font = `64px ${FONT}`; c.fillText('INDOOR', w / 2, 120, 420); c.fillStyle = '#fff'; c.fillText('CHAMPIONSHIP', w / 2, 200, 430); spots3(c, w / 2, 415, 42); });
    ban(3.4, '#121212', (c, w) => { c.fillStyle = '#ff7a1a'; c.beginPath(); c.roundRect(56, 120, 400, 190, 60); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(90, 215); c.lineTo(256, 135); c.lineTo(422, 215); c.lineTo(256, 295); c.fill(); c.fillStyle = '#121212'; c.font = `92px ${FONT}`; c.textAlign = 'center'; c.fillText('FD', 256, 248); c.fillStyle = '#ff7a1a'; c.font = `70px ${FONT}`; c.fillText('FULL DRAW', 256, 400, 430); });
  }
  // backstop drape, and the clear net hanging above it
  box2(W - (stage ? 21 : 0.4), stage ? 3 : 2.35, 0.1, drape, 0, stage ? 1.5 : 1.17, -D - 1.1);
  if (!stage) { plane(W, 1.5, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.09, depthWrite: false }), 0, 3.1, -D - 1); box2(W, 0.025, 0.025, lam('#8a8a8a'), 0, 3.85, -D - 1); }
  // bales: black, with a red strip between them and two rows of faces. Yours is the top face at x = 0.
  const faceTex = canvasTex(1024, 1024, (c, w) => { c.fillStyle = '#eef0ef'; c.fillRect(0, 0, w, w); drawFace(c, w / 2, w / 2, w / 0.46); spots3(c, 105, 92, 26); c.fillStyle = '#333'; c.font = 'bold 26px Arial, sans-serif'; c.textAlign = 'left'; c.fillText('FULL DRAW', 48, 160); c.fillStyle = '#555'; for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(870 + i * 22, 122, 5, 0, 7); c.fill(); } c.font = '15px Arial, sans-serif'; c.fillText('INDOOR 3-SPOT', 862, 98); });
  const cloth = new THREE.MeshLambertMaterial({ map: canvasTex(256, 256, (c, w) => { c.fillStyle = '#26262a'; c.fillRect(0, 0, w, w); for (let i = 0; i < 5000; i++) { c.fillStyle = `rgba(${i % 2 ? '255,255,255' : '0,0,0'},.07)`; c.fillRect(Math.random() * w, Math.random() * w, 4, 1.5); } for (let i = 0; i < 9; i++) { c.strokeStyle = 'rgba(0,0,0,.3)'; c.lineWidth = 3; c.beginPath(); const y = Math.random() * w; c.moveTo(0, y); c.bezierCurveTo(80, y + 14, 170, y - 14, w, y + 6); c.stroke(); } }) });
  const strip = new THREE.MeshLambertMaterial({ map: canvasTex(64, 768, (c, w, h) => { c.fillStyle = '#d2232a'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.font = '46px Arial Black, Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; [...'FULL DRAW'].forEach((k, i) => c.fillText(k, w / 2, 70 + i * 80)); }) });
  const paper = new THREE.MeshLambertMaterial({ map: faceTex }), P = 1.62, half = stage ? 4 : 10, lift = stage ? 0.42 : 0.4, shaft = new THREE.CylinderGeometry(SHAFT_R * 0.8, SHAFT_R * 0.8, 0.6, 5).rotateX(Math.PI / 2).translate(0, 0, 0.3), R2 = rng(77), shots = [], fg = new THREE.PlaneGeometry(0.46, 0.46);
  const bales = [], papers = [], strips = [];
  for (let i = -half; i <= half; i++) {
    const x = i * P + 0.33; bales.push([x, lift + 0.7, -D - 0.21]); strips.push([x - P / 2, lift + 0.7, -D + 0.015]);
    for (const [c, r] of [[-0.33, cy], [0.33, cy], [-0.33, low], [0.33, low]]) { papers.push([x + c, r, -D]); if (!(i === 0 && c < 0) && R2() < 0.7) for (const [sx, sy] of SPOTS) if (R2() < 0.8) shots.push([x + c + sx + (R2() - 0.5) * 0.045, r + sy + (R2() - 0.5) * 0.045, -D]); }
    const sign = plane(0.62, 0.24, new THREE.MeshLambertMaterial({ map: canvasTex(248, 96, (c, w, h) => { c.fillStyle = '#ffc81e'; c.fillRect(0, 0, w, h); c.fillStyle = '#15130c'; c.font = `80px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(i + 30), 78, 52); spots3(c, 188, 48, 17); }) }), x, 0.25, -D + 0.2); sign.rotation.x = -0.3;
  }
  const many = (geo, m, list, cast) => { const o = new THREE.InstancedMesh(geo, m, list.length), M = new THREE.Matrix4(); list.forEach((p, i) => o.setMatrixAt(i, M.makeTranslation(...p))); o.castShadow = cast; o.receiveShadow = true; o.frustumCulled = false; return add(o); };
  many(new THREE.BoxGeometry(P - 0.05, 1.4, 0.4), cloth, bales, true); many(new THREE.BoxGeometry(P, 0.1, 0.5), black, bales.map(p => [p[0], lift - 0.06, p[2]]), true); many(new THREE.PlaneGeometry(0.11, 1.36), strip, strips, false); many(fg, paper, papers, false);
  many(shaft, lam('#26282e'), shots, true); many(new THREE.BoxGeometry(0.012, 0.045, 0.06), lam('#e9e9e9'), shots.map((p, i) => [p[0], p[1], p[2] + 0.54]), false); many(new THREE.SphereGeometry(0.007, 6, 5), new THREE.MeshBasicMaterial({ color: '#7dff3c' }), shots.map(p => [p[0], p[1], p[2] + 0.605]), false);
  box2(W * (stage ? 0.35 : 0.98), lift, 0.05, drape, 0, lift / 2, -D - 0.02);
  // timer on a tripod beside your bale
  const clockTex = canvasTex(512, 192, () => {}), tx = -1.29, tz = -D + 1.4; const clock = plane(0.92, 0.345, new THREE.MeshBasicMaterial({ map: clockTex, toneMapped: false }), tx, 0.62, tz); box2(0.98, 0.4, 0.07, black, tx, 0.62, tz - 0.04);
  for (const [a, b] of [[0.3, 0], [-0.3, 0.1], [0, -0.3]]) { const o = box2(0.025, 0.5, 0.025, black, tx + a * 0.4, 0.22, tz - 0.05 + b * 0.4); o.rotation.set(-b, 0, a); }
  g.traverse(o => { if (o.isMesh && !o.material.isMeshBasicMaterial) o.receiveShadow = true; });
  let shown = '';
  return {
    group: g, kind: 'indoor', yards: 20, target: [0, cy, -D], rise: 0, bg: stage ? '#07070b' : '#b7a588', fog: stage ? [16, 60] : null,
    setClock(text, color) {
      if (shown === text + color) return; shown = text + color;
      const c = clockTex.ctx; c.fillStyle = '#0b0c10'; c.fillRect(0, 0, 512, 192);
      ['#e0332b', '#f2b51d', '#37c24a'].forEach((k, i) => { c.globalAlpha = k === color ? 1 : 0.14; c.fillStyle = k; c.beginPath(); c.arc(52, 40 + i * 56, 22, 0, 7); c.fill(); }); c.globalAlpha = 1;
      c.fillStyle = color; c.font = `130px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 296, 102, 400); clockTex.needsUpdate = true;
    },
    // segment a→b; returns {p, face:{x,y}|null}
    hit(a, b) {
      const at = z => { const t = (z - a[2]) / (b[2] - a[2]); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, z]; };
      if (a[2] >= -D && b[2] < -D) { const p = at(-D); if (p[1] > lift && p[1] < lift + 1.4 && Math.abs(p[0] - 0.33) < (half + 0.5) * P) return { p, face: { x: p[0], y: p[1] - cy } }; }
      if (b[2] < -D - 1.04) return { p: at(-D - 1.04), face: null };
      if (b[1] < 0) return { p: b, face: null };
      return null;
    },
  };
}

// ---------- mountain lane ----------
// shared pictures and shapes, made once
const once = fn => { let v; return () => v ??= fn(); };
const turf = once(() => { const t = canvasTex(512, 512, (g, w) => {
  g.fillStyle = '#dcdcdc'; g.fillRect(0, 0, w, w);
  for (let i = 0; i < 9000; i++) { const x = Math.random() * w, y = Math.random() * w, l = 4 + Math.random() * 14, a = -1.57 + (Math.random() - 0.5) * 1.6, v = Math.random() < 0.55 ? 90 : 255; g.strokeStyle = `rgba(${v},${v},${v},.22)`; g.lineWidth = 0.8 + Math.random() * 1.6; for (const [X, Y] of [[0, 0], [w, 0], [0, w]]) { g.beginPath(); g.moveTo(x - X, y - Y); g.lineTo(x - X + Math.cos(a) * l, y - Y + Math.sin(a) * l); g.stroke(); } }
}); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.keep = true; return t; });
function geom(p, c, i, n) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); if (i) g.setIndex(i); if (n) g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); else g.computeVertexNormals(); return g; }
function firGeo() { // layers of drooping branches, dark near the trunk and lighter at the tips
  const R = rng(5), p = [], c = [], ix = [], T = 11, N = 9;
  for (let t = 0; t < T; t++) {
    const f = t / (T - 1), y = 1.1 + f * 5.6, r = 1.65 * (1 - f) ** 0.85 + 0.12, base = p.length / 3, tw = R() * 6; p.push(0, y + 0.75 - f * 0.1, 0); c.push(0.42, 0.42, 0.42);
    for (let i = 0; i < N * 2; i++) { const tip = i % 2 === 0, a = tw + i / (N * 2) * Math.PI * 2 + (R() - 0.5) * 0.15, q = r * (tip ? 0.85 + R() * 0.3 : 0.45), v = tip ? 1.15 : 0.45; p.push(Math.cos(a) * q, y - (tip ? 0.32 * r : 0.02), Math.sin(a) * q); c.push(v, v, v); ix.push(base, base + 1 + (i + 1) % (N * 2), base + 1 + i, base, base + 1 + i, base + 1 + (i + 1) % (N * 2)); }
  }
  const n = []; for (let i = 0; i < p.length; i += 3) { const l = Math.hypot(p[i], p[i + 2]) || 1, h = [p[i] / l * 0.8, 0.6, p[i + 2] / l * 0.8]; n.push(...(i % 57 ? h : [0, 1, 0])); }
  return geom(p, c, ix, n);
}
function aspenGeo() {
  const R = rng(8), p = [], c = [], n = [];
  for (let i = 0; i < 260; i++) { // a cloud of leaf clusters
    const a = R() * 6.28, u = R() * 2 - 1, r = Math.cbrt(0.25 + R() * 0.75), s = Math.sqrt(1 - u * u), o = [Math.cos(a) * s * r * 1.25, 4.4 + u * r * 1.9, Math.sin(a) * s * r * 1.25], d = [Math.cos(a) * s, u * 0.7 + 0.4, Math.sin(a) * s], v = 0.55 + 0.35 * r + 0.25 * u * r;
    for (let k = 0; k < 3; k++) { p.push(o[0] + (R() - 0.5) * 0.75, o[1] + (R() - 0.5) * 0.75, o[2] + (R() - 0.5) * 0.75); c.push(v, v, v); n.push(...d); }
    const q = p.slice(-9); p.push(...q.slice(3, 6), ...q.slice(0, 3), ...q.slice(6)); for (let k = 0; k < 3; k++) { c.push(v, v, v); n.push(...d); }
  }
  return geom(p, c, null, n);
}
function rockGeo() { const g = new THREE.IcosahedronGeometry(1, 2), a = g.attributes.position; for (let i = 0; i < a.count; i++) { const x = a.getX(i), y = a.getY(i), z = a.getZ(i), k = 0.72 + 0.5 * noise(x * 1.7 + 9, y * 1.7 + z * 2.3 + 9, 4); a.setXYZ(i, x * k, y * k, z * k); } g.computeVertexNormals(); return g; }
function grassGeo() {
  const R = rng(3), p = [], c = [], n = [];
  for (let b = 0; b < 6; b++) { const a = R() * 6.28, x = (R() - 0.5) * 0.12, z = (R() - 0.5) * 0.12, h = 0.14 + R() * 0.16, lx = Math.cos(a) * 0.07, lz = Math.sin(a) * 0.07, wx = -Math.sin(a) * 0.007, wz = Math.cos(a) * 0.007;
    const A = [x - wx, 0, z - wz], B = [x + wx, 0, z + wz], M1 = [x - wx * 0.8 + lx * 0.35, h * 0.6, z - wz * 0.8 + lz * 0.35], M2 = [x + wx * 0.8 + lx * 0.35, h * 0.6, z + wz * 0.8 + lz * 0.35], T = [x + lx, h, z + lz];
    for (const [q, v] of [[A, 0.4], [B, 0.4], [M1, 0.85], [B, 0.4], [M2, 0.85], [M1, 0.85], [M1, 0.85], [M2, 0.85], [T, 1.25]]) { p.push(...q); c.push(v, v, v); n.push(0, 1, 0); } }
  return geom(p, c, null, n);
}
function skyTex([top, low], seed) {
  const T = new THREE.Color(top), L = new THREE.Color(low), c = new THREE.Color(), W = new THREE.Color('#ffffff');
  return canvasTex(768, 384, (g, w, h) => { const im = g.createImageData(w, h), d = im.data; T.convertLinearToSRGB(); L.convertLinearToSRGB();
    for (let y = 0; y < h; y++) { const el = 1 - y / (h / 2), e = Math.max(0, el); for (let x = 0; x < w; x++) { c.copy(L).lerp(T, smooth(0, 0.55, e)); if (e > 0.02) { const s = Math.min(1, x / 60, (w - x) / 60), k = 1 / (e + 0.12), n = fbm(x / 70 + 3, y / 14 * Math.min(2.4, k * 0.5) + 7, seed % 999); c.lerp(W, smooth(0.52, 0.8, n) * 0.75 * smooth(0.02, 0.15, e) * s); } const i = (y * w + x) * 4; d[i] = c.r * 255; d[i + 1] = c.g * 255; d[i + 2] = c.b * 255; d[i + 3] = 255; } }
    g.putImageData(im, 0, 0); });
}
const LOOK = {
  warmup: { sky: ['#4f93cf', '#cfe3ea'], grass: '#6f8a3c', dry: '#a59a55', rock: '#8a8478', tree: '#2f5a34', far: ['#7d97a0', '#a5bac2'] },
  mid: { sky: ['#4a7fc0', '#f1ddc0'], grass: '#94803d', dry: '#b98f45', rock: '#857c74', tree: '#3a5630', far: ['#7f8598', '#b3b2bd'], gold: true },
  long: { sky: ['#2f6fb5', '#dfe9f0'], grass: '#7c8257', dry: '#98916c', rock: '#8c8b8c', tree: '#2a4a3a', far: ['#76869c', '#a9b7c8'], snow: true },
};
export function makeStation(st, course) {
  const g = new THREE.Group(), L = LOOK[course], R = rng(st.seed), C = c => new THREE.Color(c);
  const hgt = (x, z) => groundHeight(st, x, z);
  g.add(new THREE.HemisphereLight('#cfe2ff', '#6b6244', 1.5));
  const sun = new THREE.DirectionalLight('#ffe9c4', 3); sun.position.set(R() < 0.5 ? -46 : 46, 52, 30); g.add(sun);
  { // one shadow picture per target, drawn once, so it costs almost nothing per frame
    const mz = -st.run / 2, my = st.rise / 2, k = st.run / 2 + 14, s = sun.shadow; sun.position.add(new THREE.Vector3(0, my, mz)); sun.target.position.set(0, my, mz); g.add(sun.target);
    sun.castShadow = true; s.mapSize.set(2048, 2048); Object.assign(s.camera, { left: -k, right: k, top: k, bottom: -k, near: 1, far: 190 }); s.camera.updateProjectionMatrix(); s.bias = -0.0006; s.normalBias = 0.05;
  }
  // ground
  const nx = 110, nz = 180, z0 = 32, z1 = -(st.run + 85), pos = [], col = [], uv = [], idx = [], c = C(0), grass = C(L.grass), dry = C(L.dry), rock = C(L.rock), dirt = C('#8b7350');
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const s = i / nx * 2 - 1, x = 95 * Math.sign(s) * Math.abs(s) ** 1.6, z = z0 + (z1 - z0) * j / nz, y = hgt(x, z);
    pos.push(x, y, z); uv.push(x / 2.6, z / 2.6);
    const slope = Math.hypot(hgt(x + 1, z) - y, hgt(x, z + 1) - y);
    c.copy(grass).lerp(dry, fbm(x / 9, z / 9, st.seed + 9)).lerp(rock, smooth(0.45, 0.9, slope + noise(x / 4, z / 4, 3) * 0.25));
    if (z > -3 && Math.abs(x) < 2.6) c.lerp(dirt, 0.7);
    c.multiplyScalar(0.86 + noise(x * 1.3, z * 1.3, 8) * 0.28); col.push(c.r, c.g, c.b);
    if (i < nx && j < nz) { const a = j * (nx + 1) + i, b = a + nx + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
  const land = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, map: turf() })); land.receiveShadow = true; g.add(land);
  // sky and far ridges
  g.add(new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 20), new THREE.MeshBasicMaterial({ map: skyTex(L.sky, st.seed), side: THREE.BackSide, fog: false, depthWrite: false })));
  [[1100, 330, L.far[1]], [700, 170, L.far[0]]].forEach(([r, amp, k], q) => {
    const p = [], cc = [], ix = [], n = 220, base = C(k), snow = C('#f4f7fb');
    for (let i = 0; i <= n; i++) {
      const a = i / n * Math.PI * 2, t = i % n, y = amp * (0.25 + 0.9 * (fbm(t / 14, q * 9, st.seed + q) * 0.7 + noise(t / 2.5, 5, st.seed) * 0.3) * Math.min(1, t / 8, (n - t) / 8));
      const X = Math.cos(a) * r, Z = Math.sin(a) * r, m = y * 0.68;
      p.push(X, y, Z, X, m, Z, X, -300, Z);
      const s = L.snow && y > amp * 0.55 ? snow : base; [s, base, base].forEach(e => cc.push(e.r, e.g, e.b));
      if (i < n) { const b = i * 3; ix.push(b, b + 1, b + 3, b + 3, b + 1, b + 4, b + 1, b + 2, b + 4, b + 4, b + 2, b + 5); }
    }
    const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); mg.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3)); mg.setIndex(ix);
    g.add(new THREE.Mesh(mg, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide })));
  });
  // trees, rocks, grass
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), E = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const scatter = (geom, mat, list, shadow = true) => { const m = new THREE.InstancedMesh(geom, mat, list.length); list.forEach((o, i) => { M.compose(V.set(o.x, o.y, o.z), Q.setFromAxisAngle(Y, o.r), E.set(o.s, o.sy ?? o.s, o.s)); m.setMatrixAt(i, M); if (o.c) m.setColorAt(i, o.c); }); m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = true; g.add(m); return m; };
  const trees = [];
  for (let i = 0; i < 1500 && trees.length < 230; i++) {
    const x = (R() * 2 - 1) * 85, z = 26 + (z1 + 8 - 26) * R(), s = 0.7 + R() * 0.8;
    if (Math.abs(x) < (z < -st.run - 7 ? 0 : 6.5) || Math.hypot(x, z) < 8 || fbm(x / 20, z / 20, st.seed + 4) < 0.42) continue;
    trees.push({ x, z, y: hgt(x, z) - 0.2, s, sy: s * (0.85 + R() * 0.5), r: R() * 6, gold: L.gold && R() < 0.42 }); const t = trees[trees.length - 1]; t.c = C(t.gold ? '#e0a02c' : L.tree).multiplyScalar(t.gold ? 0.85 + R() * 0.35 : 1.2 + R() * 0.8);
  }
  const bark = lam('#5a4330'), leafy = new THREE.MeshLambertMaterial({ vertexColors: true }), firs = trees.filter(t => !t.gold), aspens = trees.filter(t => t.gold);
  scatter(firGeo(), leafy, firs); scatter(new THREE.CylinderGeometry(0.1, 0.2, 2.4, 7).translate(0, 0.8, 0), bark, firs.map(t => ({ ...t, c: null })));
  if (aspens.length) { scatter(aspenGeo(), leafy, aspens); scatter(new THREE.CylinderGeometry(0.07, 0.12, 4.4, 7).translate(0, 2, 0), lam('#d9d4c4'), aspens.map(t => ({ ...t, c: null }))); }
  const rocks = []; for (let i = 0; i < 90; i++) { const x = (R() * 2 - 1) * 50, z = 20 + (z1 - 20) * R(), s = 0.25 + R() * 1.1; if (Math.abs(x) > 4.5 && Math.hypot(x, z) > 5) rocks.push({ x, z, y: hgt(x, z), s, sy: s * 0.65, r: R() * 6 }); }
  scatter(rockGeo(), lam(L.rock, { flatShading: true, map: turf() }), rocks);
  const tufts = [], strip = st.run + 16; for (let i = 0; i < 6500; i++) { const x = (R() * 2 - 1) * (3 + R() * 9), z = 5 - R() * strip; if (Math.hypot(x, z) > 2.6 && noise(x / 2.5, z / 2.5, st.seed) > 0.3) tufts.push({ x, z, y: hgt(x, z) - 0.02, s: 0.5 + R() * 0.7, r: R() * 6, c: C(L.grass).lerp(C(L.dry), R()).multiplyScalar(1 + R() * 0.5) }); }
  const wind = { value: 0 }, gm = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  gm.onBeforeCompile = q => { q.uniforms.wind = wind; q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nuniform float wind;').replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat ph = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.45; transformed.x += sin(wind * 1.8 + ph) * position.y * position.y * 0.55;'); q.fragmentShader = q.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);'); };
  const grassMesh = scatter(grassGeo(), gm, tufts, false);
  // shooting stake, then the animal
  g.add(box(0.05, 0.7, 0.05, lam('#ff7a1a'), -1.1, hgt(-1.1, -0.6) + 0.3, -0.6));
  const an = getAnimal(st.animal), holder = new THREE.Group(), base = [0, st.rise, -st.run];
  holder.add(an.group); an.group.traverse(o => { o.userData.keep = true; });
  holder.position.set(...base); holder.rotation.y = st.yaw; g.add(holder);
  const cs = Math.cos(st.yaw), sn = Math.sin(st.yaw);
  const local = p => { const x = p[0] - base[0], z = p[2] - base[2]; return [x * cs - z * sn, p[1] - base[1], x * sn + z * cs]; };
  const world = p => [p[0] * cs + p[2] * sn + base[0], p[1] + base[1], -p[0] * sn + p[2] * cs + base[2]];
  const target = world([an.vital.x, an.vital.y, 0]);
  return {
    group: g, kind: 'course', target, wind, thin() { grassMesh.count = Math.floor(tufts.length / 2); }, rise: st.rise, bg: L.sky[1], fog: [90, 620], animal: an, ground: hgt,
    hit(a, b) {
      const la = local(a), lb = local(b);
      if (Math.min(Math.hypot(...la), Math.hypot(...lb)) < 4) { const p = hitAnimal(an, la, lb); if (p) return { p: world(p), animal: { x: p[0], y: p[1] } }; }
      if (b[1] < hgt(b[0], b[2])) return { p: b, animal: null };
      if (b[2] < z1 || Math.abs(b[0]) > 95) return { p: b, animal: null, gone: true };
      return null;
    },
  };
}

// Side view of an animal for the score card. Returns a function mapping metres to pixels.
export function drawAnimal(g, an, x, y, w, h) {
  const B = an.box, top = Math.max(B.max.y, ...an.thin.map(t => t.b[1])), s = Math.min(w / (B.max.x - B.min.x), h / (top - B.min.y)) * 0.92;
  const ox = x + w / 2 - (B.max.x + B.min.x) / 2 * s, oy = y + h - 6, P = (a, b) => [ox + a * s, oy - b * s];
  const p = an.geo.attributes.position, ix = an.geo.index;
  g.fillStyle = g.strokeStyle = '#8c7a5c'; g.lineWidth = 1.5;
  for (let i = 0; i < ix.count; i += 3) { g.beginPath(); [0, 1, 2].forEach(k => { const v = ix.getX(i + k); g[k ? 'lineTo' : 'moveTo'](...P(p.getX(v), p.getY(v))); }); g.fill(); g.stroke(); }
  for (const t of an.thin) { g.beginPath(); g.moveTo(...P(t.a[0], t.a[1])); g.lineTo(...P(t.b[0], t.b[1])); g.lineWidth = Math.max(2, t.ra * 2 * s); g.stroke(); }
  g.lineWidth = 1.5;
  for (const [r, c] of [[an.vital.r8, '#c7b48d'], [an.vital.r10, '#f0c93a'], [an.vital.r12, '#e4572e']]) { g.beginPath(); g.arc(...P(an.vital.x, an.vital.y), r * s, 0, 7); g.fillStyle = c; g.fill(); g.strokeStyle = '#2a241b'; g.stroke(); }
  return P;
}
