// Foam 3D targets. Each animal is a set of rounded shapes blended together; the same maths
// draws the target and decides exactly where an arrow hits it.
import * as THREE from './vendor/three.min.js';

const C = c => new THREE.Color(c);
// shape: {a,b: ends, ra,rb: radii, w: thickness side to side (1 = round), k: blend, c: colour, thin: drawn separately}
const S = (a, b, ra, rb, c, o = {}) => ({ a, b, ra, rb, w: 1, k: 0.05, c: C(c), ...o });
const flip = v => [v[0], v[1], -v[2]];
const both = (a, b, ...rest) => [S(a, b, ...rest), S(flip(a), flip(b), ...rest)];

function quad(o) {
  const { H, L, rc, rr, neck, na, head, hr, leg, body, dark = body, belly = body, face = body, w = 0.68, tail = 0.12 } = o;
  const cx = L * 0.3, cy = H - rc, rx = -L * 0.36, ry = H * (o.rump ?? 0.98) - rr;
  const n0 = [L * 0.4, H - rc * 0.75, 0], n1 = [n0[0] + neck * Math.cos(na), n0[1] + neck * Math.sin(na), 0];
  const ha = o.ha ?? -0.45, nose = [n1[0] + head * Math.cos(ha), n1[1] + head * Math.sin(ha), 0];
  const lz = rc * 0.42;
  const s = [
    S([cx, cy, 0], [rx, ry, 0], rc, rr, body, { w }),
    S([cx * 0.7, cy - rc * 0.25, 0], [rx * 0.6, ry - rr * 0.2, 0], rc * 0.82, rr * 0.8, belly, { w }),
    S(n0, n1, rc * 0.62, hr * 1.05, o.neckC ?? body, { w: 0.8, k: 0.09 }),
    S(n1, nose, hr, hr * 0.5, face, { k: 0.03 }),
    ...both([cx + rc * 0.1, cy - rc * 0.3, lz], [cx, H * 0.33, lz], leg * 2, leg * 1.1, body),
    ...both([cx, H * 0.33, lz], [cx + 0.01, leg, lz], leg, leg * 0.9, dark, { k: 0.02 }),
    ...both([rx, ry - rr * 0.1, lz], [rx - L * 0.09, H * 0.38, lz], leg * 2.8, leg * 1.2, body),
    ...both([rx - L * 0.09, H * 0.38, lz], [rx - L * 0.04, leg, lz], leg * 1.05, leg * 0.9, dark, { k: 0.02 }),
    S([rx - rr * 0.85, ry + rr * 0.3, 0], [rx - rr * 0.95 - tail * 0.4, ry + rr * 0.3 - tail, 0], leg * 0.9, leg * 0.7, o.tailC ?? body, { k: 0.02 }),
    ...both([n1[0] - hr * 0.3, n1[1] + hr * 0.6, hr * 0.6], [n1[0] - hr * 0.8, n1[1] + hr * (o.ear ?? 1.7), hr * 1.3], hr * 0.3, hr * 0.16, dark, { k: 0.015 }),
  ];
  const t = 0.42, ex = n1[0] + (nose[0] - n1[0]) * t, ey = n1[1] + (nose[1] - n1[1]) * t + hr * 0.3, er = Math.max(0.011, hr * 0.13), hz = hr * 0.7;
  s.push(S([nose[0] - hr * 0.1, nose[1] + hr * 0.12, 0], [nose[0] + hr * 0.12, nose[1] + hr * 0.02, 0], hr * 0.42, hr * 0.34, '#1a1513', { k: 0.012 }));
  return { shapes: s, eyes: [[ex, ey, hz, er], [ex, ey, -hz, er]], n1, nose, hr, vital: { x: cx * 0.86, y: cy - rc * 0.12, r12: Math.max(0.02, rc * 0.13), r10: rc * 0.37, r8: rc * 0.66 } };
}
const horn = (pts, r0, r1, c) => [1, -1].flatMap(m => pts.slice(1).map((p, i) => {
  const t = i / (pts.length - 1), t2 = (i + 1) / (pts.length - 1), q = pts[i];
  return S([q[0], q[1], q[2] * m], [p[0], p[1], p[2] * m], r0 + (r1 - r0) * t, r0 + (r1 - r0) * t2, c, { thin: true });
}));
function antlers(a, scale, tines, c) {
  const [x, y] = [a.n1[0] - a.hr * 0.2, a.n1[1] + a.hr * 0.7], q = (dx, dy, z) => [x + dx * scale, y + dy * scale, z * scale];
  const main = [q(0, 0, 0.05), q(-0.12, 0.18, 0.16), q(-0.12, 0.42, 0.26), q(0.05, 0.62, 0.24)];
  const out = horn(main, 0.018 * scale + 0.004, 0.009, c);
  const roots = [q(-0.05, 0.08, 0.1), q(-0.12, 0.25, 0.19), q(-0.12, 0.42, 0.26), q(-0.05, 0.5, 0.25)];
  roots.slice(0, tines).forEach((r, i) => out.push(...horn([r, [r[0] + (0.2 - i * 0.03) * scale, r[1] + 0.17 * scale, r[2] * 1.05]], 0.012 * scale + 0.003, 0.006, c)));
  return out;
}

const DEF = {
  whitetail() { const q = quad({ H: 1.0, L: 1.1, rc: 0.21, rr: 0.18, neck: 0.36, na: 1.0, head: 0.2, hr: 0.075, leg: 0.03, body: '#947351', belly: '#b39a78', dark: '#6f573d', tailC: '#e9dfcc' }); q.shapes.push(...antlers(q, 0.98, 4, '#d9c49a')); return q; },
  elk() { const q = quad({ H: 1.5, L: 1.7, rc: 0.34, rr: 0.29, neck: 0.55, na: 0.85, head: 0.32, hr: 0.11, leg: 0.045, body: '#ab8f66', neckC: '#5b3d25', face: '#5b3d25', dark: '#4c3421', tailC: '#e2d2ac' }); q.shapes.push(...antlers(q, 1.45, 4, '#cdb58a')); return q; },
  bear() { return quad({ H: 0.95, L: 1.25, rc: 0.31, rr: 0.31, neck: 0.22, na: 0.25, head: 0.2, hr: 0.14, leg: 0.065, body: '#3d3530', face: '#7a5f47', dark: '#2f2925', w: 0.8, tail: 0.04, ear: 1.15 }); },
  boar() { const q = quad({ H: 0.8, L: 1.1, rc: 0.27, rr: 0.22, neck: 0.16, na: -0.1, head: 0.3, hr: 0.14, leg: 0.035, body: '#5d5047', dark: '#40372f', w: 0.68, rump: 0.92, ear: 1.4 }); q.shapes.push(...horn([[q.nose[0] - 0.05, q.nose[1], 0.05], [q.nose[0], q.nose[1] + 0.07, 0.08]], 0.012, 0.005, '#efe6cf')); return q; },
  bighorn() { const q = quad({ H: 0.98, L: 1.15, rc: 0.24, rr: 0.21, neck: 0.3, na: 0.85, head: 0.2, hr: 0.085, leg: 0.034, body: '#8b6b4b', belly: '#a98a68', dark: '#5f4731', tailC: '#efe8da' }); const [x, y] = [q.n1[0], q.n1[1] + 0.06]; q.shapes.push(...horn([[x, y, 0.05], [x - 0.1, y + 0.09, 0.1], [x - 0.22, y + 0.03, 0.16], [x - 0.24, y - 0.1, 0.19], [x - 0.13, y - 0.18, 0.2], [x - 0.02, y - 0.13, 0.21]], 0.045, 0.015, '#c2a878')); return q; },
  bison() { const q = quad({ H: 1.65, L: 2.0, rc: 0.47, rr: 0.33, neck: 0.3, na: -0.25, head: 0.34, hr: 0.2, leg: 0.055, ha: -1.1, body: '#6e4a2c', neckC: '#38261a', face: '#2c1e15', dark: '#38261a', w: 0.62, rump: 0.84, ear: 0.9 }); q.shapes.push(S([0.5, 1.4, 0], [0.1, 1.35, 0], 0.32, 0.26, '#4a3120', { w: 0.6, k: 0.12 }), ...horn([[q.n1[0], q.n1[1] + 0.12, 0.17], [q.n1[0], q.n1[1] + 0.17, 0.3], [q.n1[0], q.n1[1] + 0.32, 0.32]], 0.035, 0.012, '#d8ccb0')); return q; },
  coyote() { return quad({ H: 0.62, L: 0.8, rc: 0.135, rr: 0.11, neck: 0.18, na: 0.7, head: 0.17, hr: 0.06, leg: 0.021, body: '#a18a6a', belly: '#c4b294', dark: '#7d6748', tail: 0.32, ear: 2.2 }); },
  turkey() {
    const b = '#3c2c22', s = [
      S([0.08, 0.5, 0], [-0.18, 0.46, 0], 0.17, 0.13, b, { w: 0.85 }), S([-0.22, 0.48, 0], [-0.58, 0.36, 0], 0.09, 0.07, '#7b4f2c', { w: 0.8 }),
      S([0.18, 0.58, 0], [0.27, 0.86, 0], 0.07, 0.032, '#5b4038', { k: 0.05 }), S([0.27, 0.86, 0], [0.36, 0.87, 0], 0.042, 0.014, '#b8433a', { k: 0.01 }),
      ...both([0.0, 0.4, 0.06], [-0.02, 0.02, 0.07], 0.04, 0.016, '#b06a4a', { k: 0.02 }), ...both([-0.02, 0.02, 0.07], [0.08, 0.015, 0.08], 0.016, 0.013, '#b06a4a', { k: 0.01 })];
    return { shapes: s, vital: { x: 0.02, y: 0.52, r12: 0.02, r10: 0.05, r8: 0.09 } };
  },
  bigfoot() {
    const b = '#4d3626', s = [
      S([0.02, 1.55, 0], [-0.03, 1.05, 0], 0.27, 0.21, b, { w: 1.15, k: 0.1 }), S([0.08, 1.93, 0], [0.12, 1.83, 0], 0.14, 0.13, b, { k: 0.08 }), S([0.17, 1.88, 0], [0.2, 1.82, 0], 0.07, 0.07, '#8a6a50', { k: 0.03 }),
      S([0.05, 1.62, 0.28], [0.3, 1.2, 0.36], 0.1, 0.08, b), S([0.3, 1.2, 0.36], [0.58, 1.05, 0.33], 0.075, 0.06, b),
      S([0.0, 1.62, -0.28], [-0.24, 1.2, -0.36], 0.1, 0.08, b), S([-0.24, 1.2, -0.36], [-0.3, 0.82, -0.33], 0.075, 0.06, b),
      S([0, 0.95, 0.13], [0.2, 0.52, 0.14], 0.16, 0.11, b, { k: 0.08 }), S([0.2, 0.52, 0.14], [0.1, 0.07, 0.14], 0.1, 0.07, b), S([0.08, 0.06, 0.14], [0.3, 0.05, 0.14], 0.07, 0.05, '#3a291d'),
      S([0, 0.95, -0.13], [-0.16, 0.5, -0.14], 0.16, 0.11, b, { k: 0.08 }), S([-0.16, 0.5, -0.14], [-0.4, 0.12, -0.14], 0.1, 0.07, b), S([-0.42, 0.08, -0.14], [-0.24, 0.05, -0.14], 0.07, 0.05, '#3a291d')];
    return { shapes: s, vital: { x: 0.02, y: 1.5, r12: 0.034, r10: 0.095, r8: 0.17 } };
  },
};
export const NAMES = { whitetail: 'Whitetail buck', elk: 'Woodland elk', bigelk: 'Life-size bull elk', bear: 'Black bear', boar: 'Wild boar', bighorn: 'Bighorn ram', bison: 'Bison', coyote: 'Coyote', turkey: 'Turkey', bigfoot: 'Bigfoot' };

function one(s, x, y, z) {
  const w = s.w, az = s.a[2] / w, bx = s.b[0] - s.a[0], by = s.b[1] - s.a[1], bz = s.b[2] / w - az;
  const px = x - s.a[0], py = y - s.a[1], pz = z / w - az;
  const t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz || 1)));
  return (Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (s.ra + (s.rb - s.ra) * t)) * Math.min(1, w);
}
function field(shapes, x, y, z, col) {
  let d = 1e3;
  for (const s of shapes) {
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
  const f = new Float32Array(nx * ny * nz), vi = new Int32Array(f.length).fill(-1), pos = [], nor = [], col = [], idx = [];
  // work in blocks and skip the ones that are nowhere near the surface
  const B = 5, at = (i, j, k) => field(shapes, lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell), far = B * cell * 0.87 * 1.3 + 0.012;
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const m = at(i + (B - 1) / 2, j + (B - 1) / 2, k + (B - 1) / 2), skip = Math.abs(m) > far;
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
    const d = field(shapes, x, y, z, c.copy(shapes[0].c));
    const g = [field(shapes, x + e, y, z) - d, field(shapes, x, y + e, z) - d, field(shapes, x, y, z + e) - d], l = Math.hypot(...g) || 1;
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
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  return g;
}

// Foam 3D targets are smaller than live animals. Whitetail, boar and woodland elk follow published
// Rinehart sizes (43.5 in long, 33.5 in shoulder; 45 in long, 24 in high; 45 in long). The others are
// scaled to match. The big elk is life size, for the long shots.
const SIZE = { whitetail: 0.76, elk: 0.49, bigelk: 1, bear: 0.68, boar: 0.72, bighorn: 0.76, bison: 0.6, coyote: 0.85, turkey: 0.85, bigfoot: 0.9 };
DEF.bigelk = DEF.elk;
function resize(d, k) {
  for (const s of d.shapes) { s.a = s.a.map(v => v * k); s.b = s.b.map(v => v * k); s.ra *= k; s.rb *= k; s.k *= k; }
  for (const f in d.vital) d.vital[f] *= k; d.vital.r12 = Math.max(0.02, d.vital.r12);
  d.eyes = d.eyes?.map(e => e.map(v => v * k)); return d;
}
// carved foam: fine strokes along the body, lighter and darker, with a matching bump
let grain;
function foam() {
  if (!grain) {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) { const x = Math.random() * 256, y = Math.random() * 256, l = 6 + Math.random() * 16, v = Math.random() < 0.5 ? 40 : 215; g.strokeStyle = `rgba(${v},${v},${v},.16)`; g.lineWidth = 1 + Math.random() * 1.5; for (const [X, Y] of [[0, 0], [256, 0], [0, 256]]) { g.beginPath(); g.moveTo(x - X, y - Y); g.quadraticCurveTo(x - X + l * 0.5, y - Y + 1, x - X + l, y - Y + 4); g.stroke(); } }
    grain = new THREE.CanvasTexture(c); grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.anisotropy = 4;
  }
  const m = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 12, specular: '#1c1a17' });
  m.onBeforeCompile = s => {
    s.uniforms.grain = { value: grain };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFoam; varying vec3 vFn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFoam = position; vFn = abs(normal);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vFoam; varying vec3 vFn; uniform sampler2D grain;
      float foamH(){ vec3 w = vFn / (vFn.x + vFn.y + vFn.z); return texture2D(grain, vFoam.xy * 3.4).r * w.z + texture2D(grain, vFoam.xz * 3.4).r * w.y + texture2D(grain, vFoam.zy * 3.4).r * w.x; }`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat fh = foamH(); diffuseColor.rgb *= 0.55 + fh * 0.9;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition); float hx = dFdx(fh), hy = dFdy(fh); vec3 r1 = cross(py, normal), r2 = cross(normal, px); float det = dot(px, r1);
        normal = normalize(abs(det) * normal - 0.006 * sign(det) * (hx * r1 + hy * r2)); }`);
  };
  return m;
}

const cache = {};
export function getAnimal(id) {
  if (cache[id]) return cache[id];
  const d = resize(DEF[id](), SIZE[id]), fat = d.shapes.filter(s => !s.thin), thin = d.shapes.filter(s => s.thin);
  const group = new THREE.Group(), geo = meshOf(fat, id === 'bigelk' ? 0.02 : id === 'turkey' || id === 'coyote' ? 0.009 : 0.0125);
  group.add(new THREE.Mesh(geo, foam()));
  const eye = new THREE.MeshPhongMaterial({ color: '#0b0806', shininess: 90, specular: '#999' });
  for (const [x, y, z, r] of d.eyes || []) { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), eye); m.position.set(x, y, z); group.add(m); }
  const Y = new THREE.Vector3(0, 1, 0), hm = thin[0] && new THREE.MeshLambertMaterial({ color: thin[0].c });
  for (const s of thin) {
    const a = new THREE.Vector3(...s.a), b = new THREE.Vector3(...s.b), v = b.clone().sub(a);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(s.rb, s.ra, v.length() + s.rb, 7), hm);
    m.position.copy(a).addScaledVector(v, 0.5); m.quaternion.setFromUnitVectors(Y, v.normalize()); group.add(m);
  }
  const sdf = (x, y, z) => Math.min(field(fat, x, y, z), ...thin.map(s => one(s, x, y, z)));
  // faint scoring rings pressed into both sides of the foam
  const lm = new THREE.LineBasicMaterial({ color: '#0e0c0a', transparent: true, opacity: 0.45 });
  for (const m of [1, -1]) for (const r of [d.vital.r12, d.vital.r10, d.vital.r8]) {
    const pts = [];
    for (let i = 0; i < 48; i++) {
      const x = d.vital.x + Math.cos(i / 24 * Math.PI) * r, y = d.vital.y + Math.sin(i / 24 * Math.PI) * r;
      let z = 0.8; for (let s = 0; s < 60 && z > 0; s++) { const q = sdf(x, y, z * m); if (q < 0.002) break; z -= q * 0.8; }
      pts.push(new THREE.Vector3(x, y, (z + 0.003) * m));
    }
    group.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), lm));
  }
  group.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); geo.computeBoundingBox();
  return cache[id] = { id, name: NAMES[id], group, geo, thin, sdf, vital: d.vital, box: geo.boundingBox };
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
