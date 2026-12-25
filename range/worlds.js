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
const RC = [[0.10, '#2f8fd0'], [0.08, '#d8372c'], [0.06, '#d8372c'], [0.04, '#f6cf2a'], [0.02, '#f6cf2a']];
// px = pixels per metre
export function drawFace(g, cx, cy, px, arrows = []) {
  for (const [sx, sy] of SPOTS) for (const [r, c] of [...RC, [X_R, null]]) {
    g.beginPath(); g.arc(cx + sx * px, cy - sy * px, r * px, 0, 7);
    if (c) { g.fillStyle = c; g.fill(); }
    g.lineWidth = Math.max(1, px * 0.0009); g.strokeStyle = '#1a1a1a'; g.stroke();
  }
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

// ---------- indoor hall ----------
export function makeHall() {
  const g = new THREE.Group(), D = 20 * YD, back = D + 2.2, W = 24, H = 6.5;
  g.add(new THREE.HemisphereLight('#fff4e0', '#7a6a5c', 3));
  const sun = new THREE.DirectionalLight('#fff3dc', 2); sun.position.set(2.5, 6.1, -11); sun.target.position.set(0, 0, -20); g.add(sun, sun.target);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 8, bottom: -8, near: 0.5, far: 24 }); sun.shadow.camera.updateProjectionMatrix(); sun.shadow.normalBias = 0.02; sun.shadow.bias = -0.0005;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, back + 7), new THREE.MeshLambertMaterial({ map: canvasTex(1024, 1024, (c, w, h) => {
    c.fillStyle = '#3b3a40'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { c.fillStyle = `rgba(${i % 2 ? '255,255,255' : '0,0,0'},.05)`; c.fillRect(Math.random() * w, Math.random() * h, 3, 3); }
    const y = z => (z + back) / (back + 7) * h;
    c.fillStyle = '#ffb21a'; c.fillRect(0, y(-0.45), w, 4); c.fillStyle = '#e8e8e8'; c.fillRect(0, y(-D + 0.2), w, 3);
    c.fillStyle = 'rgba(255,255,255,.22)'; for (let i = -4; i <= 5; i++) c.fillRect(w / 2 + (i - 0.5) * 2.2 / W * w, y(-D), 2, y(-0.45) - y(-D));
  }) }));
  floor.rotation.x = -Math.PI / 2; floor.position.z = (7 - back) / 2; g.add(floor);
  const wall = lam('#2f3547'), trim2 = lam('#4a5068'), panel = lam('#5c4a70');
  g.add(box(W, H, 0.2, new THREE.MeshLambertMaterial({ map: canvasTex(1024, 288, (c, w, h) => {
    const q = c.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#171a26'); q.addColorStop(1, '#3a3150'); c.fillStyle = q; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) { c.fillStyle = `hsla(${28 + (i % 3) * 14},95%,58%,.10)`; c.fillRect(i * 41, 0, 14, h); }
  }) }), 0, H / 2, -back));
  g.add(box(0.2, H, back + 7, wall, -W / 2, H / 2, (7 - back) / 2), box(0.2, H, back + 7, wall, W / 2, H / 2, (7 - back) / 2), box(W, H, 0.2, wall, 0, H / 2, 7));
  g.add(box(W, 0.2, back + 7, lam('#15171f'), 0, H, (7 - back) / 2));
  const glow = new THREE.MeshBasicMaterial({ color: '#fff3d8' }), neon = new THREE.MeshBasicMaterial({ color: '#ff8a1f' });
  for (let z = 3; z > -D; z -= 4) for (const x of [-7, 0, 7]) g.add(box(3.4, 0.08, 0.35, glow, x, H - 0.16, z));
  g.add(box(W, 0.05, 0.05, neon, 0, 3.2, -back + 0.15));
  const faceTex = canvasTex(1024, 1024, (c, w) => { c.fillStyle = '#f7f5ee'; c.fillRect(0, 0, w, w); drawFace(c, w / 2, w / 2, w / 0.46); });
  const baleTex = canvasTex(256, 256, (c, w) => { c.fillStyle = '#b08c57'; c.fillRect(0, 0, w, w); for (let y = 0; y < w; y += 8) { c.fillStyle = `rgba(${y % 16 ? '60,40,20' : '255,225,170'},.28)`; c.fillRect(0, y, w, 3); } for (let i = 0; i < 1400; i++) { c.fillStyle = `rgba(${i % 2 ? '40,25,10' : '255,235,190'},.2)`; c.fillRect(Math.random() * w, Math.random() * w, 5, 1.5); } });
  const bale = new THREE.MeshLambertMaterial({ map: baleTex }), trim = lam('#20222b'), face = new THREE.MeshLambertMaterial({ map: faceTex });
  const cy = 1.4;
  for (let i = -4; i <= 4; i++) {
    g.add(box(1.25, 1.3, 0.3, bale, i * 2.2, cy, -D - 0.153), box(1.35, 0.09, 0.4, trim, i * 2.2, cy - 0.7, -D - 0.16), box(0.08, 0.75, 0.3, trim, i * 2.2 - 0.5, 0.35, -D - 0.16), box(0.08, 0.75, 0.3, trim, i * 2.2 + 0.5, 0.35, -D - 0.16));
    const f = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.46), face); f.position.set(i * 2.2, cy, -D); g.add(f);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.3), new THREE.MeshBasicMaterial({ map: canvasTex(168, 120, (c, w, h) => { c.fillStyle = '#ff8a1f'; c.fillRect(0, 0, w, h); c.fillStyle = '#17130c'; c.font = `92px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(i + 5), w / 2, h / 2 + 6); }) })); sign.position.set(i * 2.2, 2.35, -D - 0.1); g.add(sign);
  }
  for (const s of [1, -1]) for (let z = 4; z > -D; z -= 3.6) { g.add(box(0.12, H, 0.3, trim2, s * (W / 2 - 0.16), H / 2, z), box(0.06, 1.1, 2.4, panel, s * (W / 2 - 0.12), 2.2, z - 1.8)); }
  for (let z = 1; z > -D; z -= 4) g.add(box(W, 0.18, 0.18, trim2, 0, H - 0.5, z));
  g.traverse(o => { if (o.isMesh && !o.material.isMeshBasicMaterial) { o.receiveShadow = true; o.castShadow = o.material === bale || o.material === trim; } });
  const clockTex = canvasTex(512, 192, () => {});
  const clock = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.2), new THREE.MeshBasicMaterial({ map: clockTex })); clock.position.set(0, 4.3, -back + 0.13); g.add(clock);
  let shown = '';
  return {
    group: g, kind: 'indoor', yards: 20, target: [0, cy, -D], rise: 0, bg: '#15171f', fog: null,
    setClock(text, color) {
      if (shown === text + color) return; shown = text + color;
      const c = clockTex.ctx; c.fillStyle = '#0b0c10'; c.fillRect(0, 0, 512, 192);
      ['#e0332b', '#f2b51d', '#37c24a'].forEach((k, i) => { c.globalAlpha = k === color ? 1 : 0.14; c.fillStyle = k; c.beginPath(); c.arc(52, 40 + i * 56, 22, 0, 7); c.fill(); }); c.globalAlpha = 1;
      c.fillStyle = color; c.font = `130px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 296, 102, 400); clockTex.needsUpdate = true;
    },
    // segment a→b; returns {p, face:{x,y}|null}
    hit(a, b) {
      const at = z => { const t = (z - a[2]) / (b[2] - a[2]); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, z]; };
      if (a[2] >= -D && b[2] < -D) { const p = at(-D); if (Math.abs(p[1] - cy) < 0.65 && Math.abs(((p[0] + 50 * 2.2 + 1.1) % 2.2) - 1.1) < 0.62) return { p, face: { x: p[0], y: p[1] - cy } }; }
      if (b[2] < -back + 0.1) return { p: at(-back + 0.1), face: null };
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
