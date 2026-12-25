// Foam 3D targets at the true size of a mature animal. Each body is swollen out from the outline of a real animal and painted
// with its colours, then carved: hair, a replaceable core and scoring rings. The same shape decides what an arrow hits.
import * as THREE from './vendor/three.min.js';
import { HERD } from './herd.js';

const IN = 0.0254;
export const NAMES = { ...Object.fromEntries(Object.entries(HERD).map(([k, t]) => [k, t.name])), steel: 'Steel buck', bomb: 'Long bomb' };
// Scoring rings light up in the binoculars
export const RINGS = { value: 0 };

// ---------- novelty targets ----------
const lamb = o => new THREE.MeshPhongMaterial({ shininess: 14, specular: '#222', ...o });
const picture = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const disc = (r, deep, tex, side) => { const g = new THREE.Group(), a = new THREE.Mesh(new THREE.CylinderGeometry(r, r, deep, 40, 1, true).rotateX(Math.PI / 2), lamb({ color: side })), b = new THREE.Mesh(new THREE.CircleGeometry(r, 40).translate(0, 0, deep / 2), lamb({ map: tex })), c = new THREE.Mesh(new THREE.CircleGeometry(r, 40).rotateY(Math.PI).translate(0, 0, -deep / 2), lamb({ color: side })); g.add(a, b, c); return g; };
const inDisc = (x, y, z, r, deep) => Math.max(Math.hypot(x, y) - r, Math.abs(z) - deep / 2);
const NOVELTY = {
  // A flat steel buck with one hole over the vitals. Through the hole is foam; anywhere else breaks the arrow.
  steel() {
    const corners = [[-24, 0], [-22, 13], [-23, 21], [-26, 27], [-25, 34], [-19, 37.5], [-4, 36.5], [6, 37], [10, 41], [11.5, 47], [8, 50], [4, 53], [6, 55.4], [11, 53.8], [13.4, 55.4], [12.6, 60], [9, 64], [7.4, 70], [10, 70.6], [12, 66], [14.4, 62.4], [16, 56.6], [18, 56.6], [19.6, 62.4], [22, 66], [24, 70.6], [26.6, 70], [25, 64], [21.4, 60], [20.6, 55.4], [23, 53.8], [28, 55.4], [30, 53], [26, 50], [22.5, 47], [23, 40], [22, 32], [19, 25], [17.6, 13], [18.6, 0], [13, 0], [12.4, 12], [10.6, 21.6], [-4, 20], [-13, 21.6], [-15.4, 13], [-17, 0]], n = corners.length;
    // plasma-cut: the outline runs in curves, square only where the feet meet the ground
    const pts = corners.flatMap((b, i) => { const a = corners[(i + n - 1) % n], c = corners[(i + 1) % n], d = corners[(i + 2) % n]; return b[1] === 0 && c[1] === 0 ? [b] : [0, 0.25, 0.5, 0.75].map(t => [0, 1].map(k => { const A = b[1] ? a[k] : b[k], D = c[1] ? d[k] : c[k]; return b[k] + 0.35 * t * (c[k] - A) + t * t * (3 * (c[k] - b[k]) - 0.7 * (c[k] - A) - 0.35 * (D - b[k])) + t * t * t * (2 * (b[k] - c[k]) + 0.35 * (c[k] - A) + 0.35 * (D - b[k])); })); }).map(([x, y]) => [x * IN, Math.max(0, y) * IN]);
    const v = { x: 5.5 * IN, y: 29.5 * IN, r12: 2 * IN, r10: 4.6 * IN, r8: 4.6 * IN, out: 0 }, sh = new THREE.Shape(pts.map(p => new THREE.Vector2(...p))), hole = (x, y, r) => { const h = new THREE.Path(); h.absarc(x * IN, y * IN, r * IN, 0, Math.PI * 2, true); sh.holes.push(h); };
    hole(5.5, 29.5, 4.6); hole(14, 50.4, 1); hole(20, 50.4, 1); hole(17, 46.4, 1.3);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.01, bevelEnabled: false, curveSegments: 20 }).translate(0, 0, -0.005); geo.setIndex([...Array(geo.attributes.position.count).keys()]);
    const tex = picture(256, 256, (g, w) => { [[1, '#c9252b'], [0.62, '#d9333a'], [0.435, '#101010']].forEach(([r, c]) => { g.fillStyle = c; g.beginPath(); g.arc(w / 2, w / 2, w / 2 * r, 0, 7); g.fill(); }); g.strokeStyle = '#eee'; g.lineWidth = 2; g.beginPath(); g.arc(w / 2, w / 2, w * 0.217, 0, 7); g.stroke(); });
    // sprayed tan over raw steel: rust creeping in from the edges, runs under the holes, and bright scars where arrows broke
    const S = 1024, W = 1.9; let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, px = x => (x / W + 0.5) * S, py = y => (1 - y / W) * S;
    const plateTex = picture(S, S, g => { g.fillStyle = '#b48a55'; g.fillRect(0, 0, S, S); const dab = (x, y, q, c, a) => { const h = g.createRadialGradient(x, y, 0, x, y, q); h.addColorStop(0, c); h.addColorStop(1, 'rgba(0,0,0,0)'); g.globalAlpha = a; g.fillStyle = h; g.fillRect(x - q, y - q, q * 2, q * 2); };
      for (let i = 0; i < 260; i++) dab(rnd() * S, rnd() * S, 30 + rnd() * 110, rnd() < 0.5 ? '#8a6438' : '#cfa873', 0.16);
      for (let i = 0; i < pts.length; i++) for (let k = 0; k < 5; k++) dab(px(pts[i][0]) + (rnd() - 0.5) * 16, py(pts[i][1]) + (rnd() - 0.5) * 16, 4 + rnd() ** 2 * 22, rnd() < 0.6 ? '#6b341a' : '#43261a', 0.55);
      for (let i = 0; i < 70; i++) { const x = rnd() * S, y = rnd() * S, l = 20 + rnd() * 120, h = g.createLinearGradient(0, y, 0, y + l); h.addColorStop(0, '#6d3618'); h.addColorStop(1, 'rgba(109,54,24,0)'); g.globalAlpha = 0.3; g.fillStyle = h; g.fillRect(x, y, 1.5 + rnd() * 4, l); }
      for (let i = 0; i < 6000; i++) { g.globalAlpha = 0.1 + rnd() * 0.16; g.fillStyle = rnd() < 0.5 ? '#3f2a16' : '#e6c594'; g.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 2, 1 + rnd() * 2); }
      for (let i = 0; i < 46; i++) { const a = rnd() * 6.283, q = (0.13 + rnd() ** 1.5 * 0.42) , x = px(v.x + Math.cos(a) * q), y = py(v.y + Math.sin(a) * q * 0.7); dab(x, y, 7 + rnd() * 5, '#2b2320', 0.8); g.globalAlpha = 0.95; g.fillStyle = '#c9ccd0'; g.beginPath(); g.ellipse(x, y, 2 + rnd() * 2.6, 1.5 + rnd() * 2, a, 0, 7); g.fill(); }
      g.globalAlpha = 1; });
    plateTex.repeat.set(1 / W, 1 / W); plateTex.offset.set(0.5, 0);
    const D = disc(4.62 * IN, 0.2, tex, '#1c1c1c'); D.position.set(v.x, v.y, -0.115);
    const inside = (x, y) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [a, b] = pts[i], [d, e] = pts[j]; if (b > y !== e > y && x < (d - a) * (y - b) / (e - b) + a) c = !c; } return c; };
    const edge = (x, y) => { let m = 9; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [a, b] = pts[j], [d, e] = pts[i], q = d - a, w = e - b, t = Math.max(0, Math.min(1, ((x - a) * q + (y - b) * w) / (q * q + w * w))); m = Math.min(m, Math.hypot(x - a - q * t, y - b - w * t)); } return inside(x, y) ? -m : m; };
    return { v, geo, parts: [new THREE.Mesh(geo, lamb({ map: plateTex, bumpMap: plateTex, bumpScale: 1.5, shininess: 34, specular: '#554c40' })), D], maps: [tex, plateTex], steel: true,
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

// ---------- foam animals ----------
// A target is ready once its paint and its shape are here (about 100 KB). The carving is a bigger picture and is put on as soon as it lands.
const photos = {}, wait = ms => new Promise(r => setTimeout(r, ms));
// crossOrigin: some web hosts pass pictures on from a second address, and without it the browser will not let us read the shape.
const picture1 = (url, again = 1) => new Promise(done => { const im = new Image(), end = ok => { clearTimeout(late); im.onload = im.onerror = null; ok ? done(im) : again ? picture1(url, 0).then(done) : done(null); }, late = setTimeout(end, 9000, false); im.crossOrigin = 'anonymous'; im.onload = () => end(true); im.onerror = () => end(false); im.src = new URL(url, import.meta.url).href; });
export const getPicture = picture1;
const fetchPhoto = id => { if (!HERD[id]) return Promise.resolve(); if (photos[id]) return photos[id].ready; const o = photos[id] = {}, get = k => picture1(`./foam/${id}${k}.webp`);
  o.ready = Promise.all([get(''), get('_g')]).then(([im, gm]) => { if (im && gm) Object.assign(o, { im, gm }); else delete photos[id]; });
  o.carved = get('_n').then(nm => { o.nm = nm; if (nm) o.carve?.(nm); }); return o.ready; };
// Get one target ahead of time, while the player is still choosing
export const preload = id => { fetchPhoto(id); };
// The round starts as soon as the first target is here, and never waits more than six seconds. The rest follow while you shoot.
export const loadTargets = async ids => { const l = [...new Set(ids)], first = fetchPhoto(l[0]).then(() => Promise.race([photos[l[0]]?.carved, wait(1200)])); await Promise.race([first, wait(6000)]);
  (async () => { for (const id of l.slice(1)) { await fetchPhoto(id); await photos[id]?.carved; } })(); };
export const targetReady = id => !HERD[id] || !!photos[id]?.im;

// How far each point is from the edge of the cut-out, in metres (minus = on the board)
function outline(im, w, h) {
  const nx = 320, ny = Math.max(60, Math.min(560, Math.round(nx * h / w))), c = document.createElement('canvas'); c.width = nx; c.height = ny; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, nx, ny);
  const px = g.getImageData(0, 0, nx, ny).data, dx = w / nx, dy = h / ny, dd = Math.hypot(dx, dy), far = w + h;
  const sweep = on => { const d = new Float32Array(nx * ny), get = (i, j) => i < 0 || j < 0 || i >= nx || j >= ny ? (on ? 0 : far) : d[j * nx + i]; for (let k = 0; k < d.length; k++) d[k] = px[k * 4 + 3] > 110 === on ? far : 0;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; if (d[k]) d[k] = Math.min(d[k], get(i - 1, j) + dx, get(i, j - 1) + dy, get(i - 1, j - 1) + dd, get(i + 1, j - 1) + dd); }
    for (let j = ny - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) { const k = j * nx + i; if (d[k]) d[k] = Math.min(d[k], get(i + 1, j) + dx, get(i, j + 1) + dy, get(i + 1, j + 1) + dd, get(i - 1, j + 1) + dd); } return d; };
  const inn = sweep(true), out = sweep(false), raw = inn.map((q, k) => { const a = px[k * 4 + 3]; return Math.abs(q ? 0.5 * dx - q : out[k] - 0.5 * dx) < dx * 0.9 ? (0.5 - a / 255) * dx : q ? 0.5 * dx - q : out[k] - 0.5 * dx; }), cell = (i, j) => Math.max(0, Math.min(ny - 1, j)) * nx + Math.max(0, Math.min(nx - 1, i));
  const field = raw.map((q, k) => { const i = k % nx, j = Math.floor(k / nx); return q * 0.4 + 0.15 * (raw[cell(i - 1, j)] + raw[cell(i + 1, j)] + raw[cell(i, j - 1)] + raw[cell(i, j + 1)]); }), at = (i, j) => field[cell(i, j)];
  return (x, y) => { const u = (x / w + 0.5) * nx - 0.5, v = (1 - y / h) * ny - 0.5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, d = (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
    return d + Math.max(0, Math.abs(x) - w / 2, y - h, -y); };
}
// The skin of moulded foam: fine pits, the same small tile on every target (red, green: slope; blue: light and dark)
let grainMap; const grain = () => { if (grainMap) return grainMap; const n = 256, f = new Float32Array(n * n), px = new Uint8Array(n * n * 4), at = (x, y) => f[(y & 255) * n + (x & 255)]; let r = 7; const R = () => (r = r * 16807 % 2147483647) / 2147483647;
  for (let k = 0; k < 2600; k++) { const cx = R() * n | 0, cy = R() * n | 0, s = 1.5 + R() * 3.2, d = 0.25 + R() * 0.5; for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) f[(cy + y & 255) * n + (cx + x & 255)] -= d * Math.exp(-(x * x + y * y) / s); }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const k = (y * n + x) * 4, q = v => Math.max(0, Math.min(255, 128 + v * 90)); px[k] = q(at(x - 1, y) - at(x + 1, y)); px[k + 1] = q(at(x, y - 1) - at(x, y + 1)); px[k + 2] = q(at(x, y) * 0.9 + 0.55); px[k + 3] = 255; }
  grainMap = new THREE.DataTexture(px, n, n); grainMap.wrapS = grainMap.wrapT = THREE.RepeatWrapping; grainMap.minFilter = THREE.LinearMipmapLinearFilter; grainMap.magFilter = THREE.LinearFilter; grainMap.generateMipmaps = true; grainMap.anisotropy = 4; grainMap.needsUpdate = true; return grainMap; };
// The body: a front and a back swollen out from the outline. The slope of every bit of carving comes from the second picture.
function photoTarget(id, photo) {
  const { im, gm } = photo;
  const t = HERD[id], h = t.h, w = h * t.w, edge = outline(im, w, h), x = (t.v[0] - 0.5) * w, y = t.v[1] * h, v = { x, y, r8: t.r, r10: t.r * 0.58, r12: t.r * 0.27 };
  // the third picture is the shape itself: how far each part sits towards you (near leg, far leg, antlers), and how thick it is
  const long = Math.max(w, h), nx = gm.width - 1, ny = gm.height - 1, c = document.createElement('canvas'); c.width = nx + 1; c.height = ny + 1; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(gm, 0, 0);
  const px = g.getImageData(0, 0, nx + 1, ny + 1).data, read = (i, j, k) => px[(Math.max(0, Math.min(ny, j)) * (nx + 1) + Math.max(0, Math.min(nx, i))) * 4 + k], fat = (i, j) => read(i, j, 1) / 255 * t.z * h, off = (i, j) => (read(i, j, 0) - 128) / 127 * t.o * h, X = i => (i / nx - 0.5) * w, Y = j => (1 - j / ny) * h;
  const blend = f => (a, b) => { const u = (a / w + 0.5) * nx, q = (1 - b / h) * ny, i = Math.floor(u), j = Math.floor(q), s = u - i, r = q - j; return (f(i, j) * (1 - s) + f(i + 1, j) * s) * (1 - r) + (f(i, j + 1) * (1 - s) + f(i + 1, j + 1) * s) * r; }, depth = blend(fat), mid = blend(off); v.z = mid(x, y) + depth(x, y);
  // the slope picture holds left-right above up-down, both in grey, so neither is blurred by the picture's colour compression: put them in red and green
  const sc0 = document.createElement('canvas'); sc0.width = sc0.height = 4; const g0 = sc0.getContext('2d'); g0.fillStyle = 'rgb(128,128,0)'; g0.fillRect(0, 0, 4, 4); const slope = new THREE.Texture(sc0);
  photo.carve = nm => { const sc = document.createElement('canvas'); sc.width = nm.width; sc.height = nm.height / 2; const sg = sc.getContext('2d'), tint = (row, color) => { const q = document.createElement('canvas'); q.width = sc.width; q.height = sc.height; const u = q.getContext('2d'); u.drawImage(nm, 0, -row * sc.height); u.globalCompositeOperation = 'multiply'; u.fillStyle = color; u.fillRect(0, 0, q.width, q.height); return q; };
    sg.drawImage(tint(0, '#f00'), 0, 0); sg.globalCompositeOperation = 'lighter'; sg.drawImage(tint(1, '#0f0'), 0, 0); slope.dispose(); slope.image = sc; slope.needsUpdate = true; };
  const map = new THREE.Texture(im), eyes = [0, 1].map(i => { const e = t.e[i]; return e ? new THREE.Vector3((e[0] - 0.5) * w, (1 - e[1]) * h, e[2] * h) : new THREE.Vector3(9, 99, 0.01); }); map.colorSpace = THREE.SRGBColorSpace; for (const q of [map, slope]) { q.anisotropy = 8; q.needsUpdate = true; } if (photo.nm) photo.carve(photo.nm);
  const sheet = side => { const p = [], uv = [], ix = [], three = [], id = new Map(), at = (i, j) => { const k = j * (nx + 1) + i; if (!id.has(k)) { id.set(k, p.length / 3); let x = X(i), y = Y(j), o = edge(x, y), ux = 0, uy = 0; const cell = long / 190, rim = o > -cell * 0.5;
        if (o > -cell * 1.5) { const want = rim ? -long / 600 : -cell * 1.05, x0 = x, y0 = y; for (let n = 0; n < 5; n++) { const q = long / 200, gx = edge(x + q, y) - edge(x - q, y), gy = edge(x, y + q) - edge(x, y - q), l = Math.hypot(gx, gy); if (l < q * 0.25) break; ux = gx / l; uy = gy / l; x -= ux * (o - want); y -= uy * (o - want); o = edge(x, y); if (Math.abs(o - want) < long / 2500) break; }
          if (!rim && (Math.abs(o - want) > cell * 0.3 || Math.hypot(x - x0, y - y0) > cell)) { x = x0; y = y0; } }   // the outer row is pulled onto the outline, so front and back meet, and the next row to an even distance inside it, so the edge is smooth from any angle
        const z = rim ? 0 : depth(x, y), q = rim && edge(x - ux * long / 200, y - uy * long / 200) < -long / 400 ? long / 260 : 0; p.push(x, y, mid(x, y) + side * z); uv.push((x - ux * q) / w + 0.5, (y - uy * q) / h); } return id.get(k); };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { if (edge((X(i) + X(i + 1)) / 2, (Y(j) + Y(j + 1)) / 2) > long / 190 * 1.2) continue; const a = at(i, j), b = at(i + 1, j), d = at(i, j + 1), e = at(i + 1, j + 1); for (const f of side > 0 ? [a, d, b, b, d, e] : [a, b, d, b, e, d]) three.push(f); while (three.length) { const f = three.splice(0, 3), on = k => (p[f[0] * 3 + k] + p[f[1] * 3 + k] + p[f[2] * 3 + k]) / 3; if (edge(on(0), on(1)) < long / 760) ix.push(...f); } }   // nothing may bridge the gap between two tines
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => i % 3 === 2 ? side : 0), 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); G.setIndex(ix); return G; };
  const foam = side => { const m = new THREE.MeshPhongMaterial({ map, alphaTest: 0.35, alphaToCoverage: true, shininess: 14, specular: '#1c1916' });
    m.onBeforeCompile = s => {
      s.uniforms.ringsOn = RINGS; s.uniforms.slope = { value: slope }; s.uniforms.grain = { value: grain() }; s.uniforms.eyes = { value: eyes }; s.uniforms.vit = { value: new THREE.Vector2(v.x, v.y) }; s.uniforms.radii = { value: new THREE.Vector3(v.r12, v.r10, v.r8) };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vOn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOn = position.xy;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vOn; uniform float ringsOn; uniform vec2 vit; uniform vec3 radii; uniform sampler2D slope, grain; uniform vec3 eyes[2]; uniform mat3 normalMatrix;')
        .replace('#include <normal_fragment_maps>', `float gloss = 0.0; for (int i = 0; i < 2; i++) gloss = max(gloss, 1.0 - smoothstep(0.8, 1.15, length((vOn - eyes[i].xy) / vec2(1.35, 0.85)) / eyes[i].z));
          { vec2 n2 = texture2D(slope, vMapUv).rg * 2.0 - 1.0; vec3 gr = texture2D(grain, vOn * 14.0).rgb - 0.5; n2 += gr.xy * 0.5; for (int i = 0; i < 2; i++) { vec2 e = (vOn - eyes[i].xy) / eyes[i].z; if (length(e) < 2.0) n2 = mix(n2, e * vec2(0.42, 0.6), gloss); } diffuseColor.rgb *= 1.0 + gr.z * 0.28 * (1.0 - gloss); normal = normalize(normalMatrix * vec3(n2, ${side.toFixed(1)} * sqrt(max(0.02, 1.0 - dot(n2, n2))))); }`)
        .replace('#include <specularmap_fragment>', 'float specularStrength = 1.0;').replace('#include <lights_phong_fragment>', '#include <lights_phong_fragment>\nmaterial.specularColor = mix(material.specularColor, vec3(0.9), gloss); material.specularShininess = mix(material.specularShininess, 160.0, gloss);')
        .replace('#include <opaque_fragment>', `if (ringsOn > 0.0) { float rd = length(vOn - vit), px = fwidth(rd); vec3 on = 1.0 - smoothstep(vec3(px * 0.7), vec3(px * 1.7), abs(vec3(rd) - radii)); outgoingLight = mix(outgoingLight, vec3(1.0, 0.92, 0.72), max(on.y, on.z) * 0.85 * ringsOn); outgoingLight = mix(outgoingLight, vec3(1.0, 0.22, 0.04), on.x * ringsOn); }
        #include <opaque_fragment>`); };
    return m; };
  const group = new THREE.Group(), flat = new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0), core = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, colorWrite: false, depthWrite: false }));   // the core only throws the shadow
  core.castShadow = true; core.scale.set(0.985, 0.985, 1); group.add(core, new THREE.Mesh(sheet(1), foam(1)), new THREE.Mesh(sheet(-1), foam(-1))); flat.computeBoundingBox();
  return { id, name: t.name, sink: t.p * h, maps: [map, slope], group, geo: flat, im, thin: [], vital: v, box: flat.boundingBox, sdf: (a, b, z) => Math.max(edge(a, b), (Math.abs(z - mid(a, b)) - depth(a, b)) * 0.7) };
}

// Only the last few targets stay on the graphics chip, so a long course does not fill up a phone.
const cache = {}, order = [], KEEP = 3;
export function getAnimal(id) {
  if (order.includes(id)) order.splice(order.indexOf(id), 1); order.push(id);
  if (cache[id]) return cache[id];
  while (order.length > KEEP) { const o = order.shift(); if (photos[o]) photos[o].carve = null; cache[o].maps.forEach(m => m.dispose()); cache[o].group.traverse(m => { m.geometry?.dispose(); m.material?.dispose(); }); delete cache[o]; }
  if (photos[id]?.im) try { return cache[id] = photoTarget(id, photos[id]); } catch (e) { console.error(e); }
  const n = (NOVELTY[id] ?? NOVELTY.steel)(), group = new THREE.Group(); group.add(...n.parts); n.geo.computeBoundingBox(); group.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });   // a photo that would not load is replaced by the steel buck
  return cache[id] = { id, name: NOVELTY[id] ? NAMES[id] : NAMES.steel, maps: n.maps, group, geo: n.geo, thin: [], sdf: n.sdf, vital: n.v, box: n.geo.boundingBox, steel: n.steel };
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
