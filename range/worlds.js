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
  group.traverse(o => { if (o.userData.keep) return; o.geometry?.dispose(); for (const m of [].concat(o.material || [])) { m.map?.dispose(); m.dispose(); } if (o.isInstancedMesh) o.dispose(); });
}

// ---------- indoor hall ----------
export function makeHall() {
  const g = new THREE.Group(), D = 20 * YD, back = D + 2.2, W = 24, H = 6.5;
  g.add(new THREE.HemisphereLight('#fff4e0', '#6a5c50', 3));
  const sun = new THREE.DirectionalLight('#fff', 1.1); sun.position.set(1, 5, 6); g.add(sun);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, back + 7), new THREE.MeshLambertMaterial({ map: canvasTex(1024, 1024, (c, w, h) => {
    c.fillStyle = '#3b3a40'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { c.fillStyle = `rgba(${i % 2 ? '255,255,255' : '0,0,0'},.05)`; c.fillRect(Math.random() * w, Math.random() * h, 3, 3); }
    const y = z => (z + back) / (back + 7) * h;
    c.fillStyle = '#ffb21a'; c.fillRect(0, y(-0.45), w, 4); c.fillStyle = '#e8e8e8'; c.fillRect(0, y(-D + 0.2), w, 3);
    c.fillStyle = 'rgba(255,255,255,.22)'; for (let i = -4; i <= 5; i++) c.fillRect(w / 2 + (i - 0.5) * 2.2 / W * w, y(-D), 2, y(-0.45) - y(-D));
  }) }));
  floor.rotation.x = -Math.PI / 2; floor.position.z = (7 - back) / 2; g.add(floor);
  const wall = lam('#262a38');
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
  const bale = lam('#b7935c'), trim = lam('#20222b'), face = new THREE.MeshLambertMaterial({ map: faceTex });
  const cy = 1.4;
  for (let i = -4; i <= 4; i++) {
    g.add(box(1.25, 1.3, 0.3, bale, i * 2.2, cy, -D - 0.153), box(1.35, 0.09, 0.4, trim, i * 2.2, cy - 0.7, -D - 0.16), box(0.08, 0.75, 0.3, trim, i * 2.2 - 0.5, 0.35, -D - 0.16), box(0.08, 0.75, 0.3, trim, i * 2.2 + 0.5, 0.35, -D - 0.16));
    const f = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.46), face); f.position.set(i * 2.2, cy, -D); g.add(f);
  }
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
const LOOK = {
  warmup: { sky: ['#4f93cf', '#cfe3ea'], grass: '#6f8a3c', dry: '#a59a55', rock: '#8a8478', tree: '#2f5a34', far: ['#7d97a0', '#a5bac2'] },
  mid: { sky: ['#4a7fc0', '#f1ddc0'], grass: '#94803d', dry: '#b98f45', rock: '#857c74', tree: '#3a5630', far: ['#7f8598', '#b3b2bd'], gold: true },
  long: { sky: ['#2f6fb5', '#dfe9f0'], grass: '#7c8257', dry: '#98916c', rock: '#8c8b8c', tree: '#2a4a3a', far: ['#76869c', '#a9b7c8'], snow: true },
};
export function makeStation(st, course) {
  const g = new THREE.Group(), L = LOOK[course], R = rng(st.seed), C = c => new THREE.Color(c);
  const hgt = (x, z) => groundHeight(st, x, z);
  g.add(new THREE.HemisphereLight('#dcebff', '#6b6244', 1.7));
  const sun = new THREE.DirectionalLight('#ffefd2', 2.4); sun.position.set(R() < 0.5 ? -40 : 40, 50, 35); g.add(sun);
  // ground
  const nx = 84, nz = 130, z0 = 32, z1 = -(st.run + 85), pos = [], col = [], idx = [], c = C(0), grass = C(L.grass), dry = C(L.dry), rock = C(L.rock), dirt = C('#8b7350');
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const s = i / nx * 2 - 1, x = 95 * Math.sign(s) * Math.abs(s) ** 1.6, z = z0 + (z1 - z0) * j / nz, y = hgt(x, z);
    pos.push(x, y, z);
    const slope = Math.hypot(hgt(x + 1, z) - y, hgt(x, z + 1) - y);
    c.copy(grass).lerp(dry, fbm(x / 9, z / 9, st.seed + 9)).lerp(rock, smooth(0.45, 0.9, slope + noise(x / 4, z / 4, 3) * 0.25));
    if (z > -3 && Math.abs(x) < 2.6) c.lerp(dirt, 0.7);
    c.multiplyScalar(0.86 + noise(x * 1.3, z * 1.3, 8) * 0.28); col.push(c.r, c.g, c.b);
    if (i < nx && j < nz) { const a = j * (nx + 1) + i, b = a + nx + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  g.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true })));
  // sky and far ridges
  const sg = new THREE.SphereGeometry(1500, 24, 16), sc = [], top = C(L.sky[0]), low = C(L.sky[1]);
  for (let i = 0; i < sg.attributes.position.count; i++) { c.copy(low).lerp(top, smooth(0, 0.55, sg.attributes.position.getY(i) / 1500)); sc.push(c.r, c.g, c.b); }
  sg.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3));
  g.add(new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })));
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
  const scatter = (geom, mat, list) => { const m = new THREE.InstancedMesh(geom, mat, list.length); list.forEach((o, i) => { M.compose(V.set(o.x, o.y, o.z), Q.setFromAxisAngle(Y, o.r), E.set(o.s, o.sy ?? o.s, o.s)); m.setMatrixAt(i, M); if (o.c) m.setColorAt(i, o.c); }); m.frustumCulled = false; g.add(m); };
  const trees = [];
  for (let i = 0; i < 1500 && trees.length < 230; i++) {
    const x = (R() * 2 - 1) * 85, z = 26 + (z1 + 8 - 26) * R(), s = 0.7 + R() * 0.8;
    if (Math.abs(x) < (z < -st.run - 7 ? 0 : 6.5) || Math.hypot(x, z) < 8 || fbm(x / 20, z / 20, st.seed + 4) < 0.42) continue;
    trees.push({ x, z, y: hgt(x, z) - 0.2, s, sy: s * (0.85 + R() * 0.5), r: R() * 6, c: (L.gold && R() < 0.4 ? C('#d69a2a') : C(L.tree)).multiplyScalar(0.8 + R() * 0.5) });
  }
  const cone = [[1.7, 3, 2.4], [1.3, 2.6, 4], [0.85, 2.3, 5.5]].map(([r, h, y]) => new THREE.ConeGeometry(r, h, 8).translate(0, y, 0));
  cone.forEach(k => scatter(k, new THREE.MeshLambertMaterial({ flatShading: true }), trees));
  scatter(new THREE.CylinderGeometry(0.14, 0.22, 2, 6).translate(0, 0.7, 0), lam('#5a4330'), trees.map(t => ({ ...t, c: null })));
  const rocks = []; for (let i = 0; i < 90; i++) { const x = (R() * 2 - 1) * 50, z = 20 + (z1 - 20) * R(), s = 0.25 + R() * 1.1; if (Math.abs(x) > 4.5 && Math.hypot(x, z) > 5) rocks.push({ x, z, y: hgt(x, z), s, sy: s * 0.65, r: R() * 6 }); }
  scatter(new THREE.DodecahedronGeometry(1, 0), lam(L.rock, { flatShading: true }), rocks);
  const tufts = []; for (let i = 0; i < 1400; i++) { const x = (R() * 2 - 1) * 14, z = 6 - R() * (st.run + 14); if (Math.hypot(x, z) > 2.8) tufts.push({ x, z, y: hgt(x, z) - 0.02, s: 0.6 + R() * 0.8, r: R() * 6, c: C(L.grass).lerp(C(L.dry), R()).multiplyScalar(0.9 + R() * 0.4) }); }
  const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute([-.07, 0, 0, -.03, 0, 0, -.1, .2, .02, -.02, 0, .02, .03, 0, .02, .01, .26, 0, .03, 0, 0, .07, 0, 0, .11, .18, -.02], 3)); tg.setAttribute('normal', new THREE.Float32BufferAttribute(Array(9).fill([0, 1, 0]).flat(), 3));
  scatter(tg, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), tufts);
  // shooting stake, then the animal
  g.add(box(0.05, 0.7, 0.05, lam('#ff7a1a'), -1.1, hgt(-1.1, -0.6) + 0.3, -0.6));
  const an = getAnimal(st.animal), holder = new THREE.Group(), base = [0, st.rise, -st.run];
  holder.add(an.group); an.group.traverse(o => { o.userData.keep = true; });
  holder.position.set(...base); holder.rotation.y = st.yaw; g.add(holder);
  const shade = new THREE.Mesh(new THREE.CircleGeometry(1, 24), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.28, depthWrite: false }));
  const nrm = new THREE.Vector3(hgt(-0.5, base[2]) - hgt(0.5, base[2]), 1, hgt(0, base[2] - 0.5) - hgt(0, base[2] + 0.5)).normalize();
  shade.position.set(0, base[1] + 0.05, base[2]); shade.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), nrm); shade.scale.set(an.box.max.x * 0.95, 0.4, 1); g.add(shade);
  const cs = Math.cos(st.yaw), sn = Math.sin(st.yaw);
  const local = p => { const x = p[0] - base[0], z = p[2] - base[2]; return [x * cs - z * sn, p[1] - base[1], x * sn + z * cs]; };
  const world = p => [p[0] * cs + p[2] * sn + base[0], p[1] + base[1], -p[0] * sn + p[2] * cs + base[2]];
  const target = world([an.vital.x, an.vital.y, 0]);
  return {
    group: g, kind: 'course', target, rise: st.rise, bg: L.sky[1], fog: [90, 620], animal: an, ground: hgt,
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
