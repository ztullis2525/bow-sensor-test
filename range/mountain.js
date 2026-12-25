// The mountain course. You always shoot from one spot, so trees and plants are detailed pictures turned
// to face that spot (two triangles each), and the far ranges are drawn once into a wide picture.
// That leaves nearly all of the phone's effort for smooth movement.
import * as THREE from './vendor/three.min.js';
import { groundHeight, waterLevel, rng, noise, fbm, smooth } from './core.js';
import { getAnimal, hitAnimal, getPicture } from './animals.js';
import { isSpot, spotReady, fetchSpot, makePhotoStation, setSharp } from './photo.js';

const once = fn => { let v; return () => v ??= fn(); };
const lam = (c, o) => new THREE.MeshLambertMaterial({ color: c, ...o });
// What each place looks like. trees: [cell, share, least height, most height] from the sheet of trees; without it, Rocky Mountain
// conifers and aspens. cover: how much of the usual number of trees. grasses, bloom, brush: cells from the sheet of plants.
// growth: how much of the ground is covered. bare: how much dirt or sand shows. frost: patches of snow. woods: how wooded the far hills are.
const LOOK = {
  warmup: { seed: 3.1, top: '#3f86cf', low: '#c9dfe8', haze: '#b4cad3', grass: '#66793a', dry: '#8d8c50', rock: '#8d877c', dirt: '#8a7355', tree: '#8fa07c', amp: 0.5, snow: 9, line: 0.62, gold: 0, aspen: 0.3 },
  mid: { seed: 17.4, top: '#4478bd', low: '#ecdcc4', haze: '#c9c2b8', grass: '#7d7a42', dry: '#a08a52', rock: '#8a7f74', dirt: '#8b6f50', tree: '#98a07c', amp: 0.8, snow: 1.02, line: 0.6, gold: 1, aspen: 0.42, lift: true },
  long: { seed: 41.7, top: '#2562b0', low: '#cfe0ec', haze: '#b2c5d5', grass: '#6f7850', dry: '#8f8a68', rock: '#8e8d8c', dirt: '#867765', tree: '#7d9078', amp: 1.25, snow: 0.55, line: 0.3, gold: 0, aspen: 0, rocky: true, lift: true, cover: 0.02, trees: [[7, 1, 1.5, 3], [0, 2, 1.4, 3.2]], grasses: [1, 1, 0], bloom: [3, 7], brush: [4], growth: 0.42, short: 0.5, frost: 0.62, boulders: 90, woods: 0.25 },
  night: { seed: 9.3, top: '#040814', low: '#16233f', haze: '#0d1526', grass: '#5d6f3c', dry: '#7d7f50', rock: '#85827c', dirt: '#7d6a52', tree: '#8a9c80', amp: 0.7, snow: 1.1, line: 0.6, gold: 0, aspen: 0.25, night: true },
  trail: { seed: 27.9, top: '#3d7fca', low: '#dde5e2', haze: '#c0cbc9', grass: '#a08d4c', dry: '#c4aa66', rock: '#8f8677', dirt: '#9a7450', tree: '#a3a584', amp: 0.42, snow: 9, line: 0.8, gold: 0, trees: [[8, 4, 6, 11], [9, 4, 6, 11], [10, 0.7, 9, 14]], grasses: [1, 2, 2], bloom: [3, 7], brush: [4], woods: 0.6 },
  texas: { seed: 35.5, top: '#3a7ccb', low: '#e6e6d8', haze: '#cbcdc0', grass: '#94894c', dry: '#b9a267', rock: '#c2b89f', dirt: '#b99a70', tree: '#97a076', amp: 0.26, snow: 9, line: 0.9, gold: 0, rocky: true, trees: [[8, 3, 5, 8.5], [9, 2, 5, 8.5], [11, 4, 2.6, 5.5]], grasses: [1, 2, 2], bloom: [3, 7], brush: [8, 8, 9, 4], growth: 0.62, bare: 0.2, cover: 0.8, woods: 0.55 },
  safari: { seed: 12.7, top: '#3b80cc', low: '#ece3cc', haze: '#d4c9ae', grass: '#b0954c', dry: '#cdb067', rock: '#94826c', dirt: '#a9764c', tree: '#a8ab78', amp: 0.2, snow: 9, line: 0.9, gold: 0, trees: [[12, 6, 6, 10], [12, 2, 3.5, 5.5]], grasses: [2, 2, 1], brush: [4, 9], brushy: 0.96, bare: 0.12, cover: 0.035, woods: 0.12 },
  steep: { seed: 63.2, top: '#3472bd', low: '#d5dfe0', haze: '#b3c1c6', grass: '#6b7340', dry: '#94895a', rock: '#8c8378', dirt: '#8a7055', tree: '#87997b', amp: 1.0, snow: 0.9, line: 0.66, gold: 0, aspen: 0.08, rocky: true, lift: true },
  teeth: { seed: 52.6, top: '#3a74bd', low: '#dcdfd8', haze: '#bcc4c0', grass: '#6a7440', dry: '#968a56', rock: '#878078', dirt: '#84694d', tree: '#869a78', amp: 0.75, snow: 1.0, line: 0.62, gold: 0.5, aspen: 0.35 },
  world: { seed: 74.9, top: '#3376c4', low: '#d6e4ea', haze: '#b7c8d2', grass: '#68793c', dry: '#8f8a52', rock: '#8c867d', dirt: '#887156', tree: '#8a9d7c', amp: 0.95, snow: 0.8, line: 0.58, gold: 0, aspen: 0.2 },
  sahara: { seed: 21.3, top: '#2f77c8', low: '#f1dfbd', haze: '#e6cda0', grass: '#d2a565', dry: '#deb878', rock: '#b98a5c', dirt: '#d6a866', tree: '#a9a874', amp: 0.24, snow: 9, line: 9, gold: 0, trees: [[13, 1, 7, 11]], grasses: [2, 1, 2], brush: [4, 9], growth: 0.045, bare: 0.8, cover: 0.0035, boulders: 12, woods: 0, sand: true },
  jungle: { seed: 57.8, top: '#5c93bb', low: '#d8e6dc', haze: '#b3cbbb', grass: '#4d6f2c', dry: '#66803a', rock: '#6f7264', dirt: '#5f4a34', tree: '#7f9c66', amp: 0.55, snow: 9, line: 9, gold: 0, trees: [[15, 5, 13, 21], [13, 3, 7, 13]], grasses: [6, 0, 10], brush: [10, 6, 5], brushy: 0.7, tall: 1.5, cover: 1, woods: 1 },
  swamp: { seed: 81.2, top: '#6d9cc0', low: '#dfe2d2', haze: '#c0c9b4', grass: '#66743a', dry: '#847f4a', rock: '#7b776a', dirt: '#5b4a36', tree: '#8c9a74', amp: 0.08, snow: 9, line: 9, gold: 0, trees: [[14, 6, 11, 18], [15, 1, 8, 12], [8, 1, 7, 10]], grasses: [0, 11, 2], brush: [11, 5, 6], brushy: 0.8, bare: 0.1, cover: 0.9, woods: 1 },
  tundra: { seed: 66.4, top: '#5a8fc4', low: '#dfe6e8', haze: '#c4d0d6', grass: '#7f6f45', dry: '#8f5f42', rock: '#85837f', dirt: '#7a6a56', tree: '#7f8f78', amp: 0.55, snow: 0.5, line: 0.2, gold: 0, trees: [[7, 1, 1.6, 3.2]], grasses: [1, 1, 2], bloom: [1], brush: [4], growth: 0.6, short: 0.55, frost: 0.6, cover: 0.012, boulders: 60, woods: 0 },
  alps: { seed: 44.6, top: '#2468bd', low: '#d8e8f0', haze: '#b9cfdd', grass: '#5f8536', dry: '#7f9446', rock: '#9b9a96', dirt: '#8a7a62', tree: '#7f9a78', amp: 1.6, snow: 0.55, line: 0.42, gold: 0, trees: [[0, 3, 7, 14], [1, 3, 7, 14], [2, 2, 7, 12]], bloom: [3, 3, 7], brush: [5], cover: 0.28, boulders: 50, woods: 0.8 },
  india: { seed: 30.9, top: '#5c8fbd', low: '#eadfc6', haze: '#d3c8ab', grass: '#8f8743', dry: '#b09a55', rock: '#8c7a66', dirt: '#9d7048', tree: '#a2aa72', amp: 0.3, snow: 9, line: 9, gold: 0.12, trees: [[15, 5, 9, 15], [9, 2, 6, 10], [13, 1, 8, 12]], grasses: [2, 1, 2], brush: [5, 10, 4], tall: 1.25, bare: 0.12, cover: 0.75, woods: 0.9 },
  europe: { seed: 93.7, top: '#5689bf', low: '#dde4e2', haze: '#bfcac6', grass: '#5a7634', dry: '#7d8646', rock: '#84827a', dirt: '#73593f', tree: '#8ba070', amp: 0.28, snow: 9, line: 9, gold: 0.35, trees: [[15, 4, 11, 18], [9, 3, 9, 14], [4, 2, 9, 14], [5, 1, 8, 12], [0, 1.5, 11, 17]], grasses: [0, 1, 6], brush: [6, 5], cover: 1, woods: 1 },
};
const WIDE = new Set([8, 9, 11, 12, 15]);   // trees as wide as they are tall
let gl; export const useRenderer = r => { gl = r; setSharp(Math.min(8, r.capabilities.getMaxAnisotropy())); };

// ---------- far mountains, clouds and sky ----------
// Across: the half circle in front of you, mirrored behind. Up: fine near the skyline, coarse overhead.
const upAt = v => (-14 + 104 * (0.3 * v + 0.7 * v ** 4)) * Math.PI / 180;
// Working these pictures out takes seconds, so they are painted beforehand by tools/bake-scenery.cjs and fetched while the player is in the menu.
// If one does not arrive, it is painted on the spot instead.
const ready = {}, asked = {};
const fetchPicture = name => ready[name] ? Promise.resolve() : asked[name] ??= getPicture(`./scenery/${name}.webp`).then(async im => { delete asked[name]; if (!im) return; await im.decode?.().catch(() => {}); ready[name] = im; });
// drawn: the look a photographed place falls back to if its pictures do not arrive
export const fetchScenery = (course, drawnLook) => isSpot(course) ? fetchSpot(course).then(() => { const drawn = fetchScenery(drawnLook); if (!spotReady(course)) return drawn; }) : Promise.all(['trees', 'plants', ...(course ? [course] : [])].map(fetchPicture));
const views = {};   // only the current course's picture is kept, to save the phone's memory
function farView(course) {
  if (views[course]) return views[course];
  for (const k in views) { (views[k].renderTarget ?? views[k]).dispose(); delete views[k]; }
  if (ready[course]) { const t = new THREE.Texture(ready[course]); t.wrapS = THREE.MirroredRepeatWrapping; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.keep = true; t.needsUpdate = true; return views[course] = t; }
  const L = LOOK[course], c = k => new THREE.Color(k), W = Math.min(4096, gl.capabilities.maxTextureSize), H = W / 4;
  const rt = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false, wrapS: THREE.MirroredRepeatWrapping });
  const mat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { top: { value: c(L.top) }, low: { value: c(L.low) }, haze: { value: c(L.haze) }, grass: { value: c(L.grass) }, rock: { value: c(L.rock) }, amp: { value: L.amp }, woods: { value: L.woods ?? 1 }, snow: { value: L.snow }, line: { value: L.line }, gold: { value: L.gold }, seed: { value: L.seed }, night: { value: L.night ? 1 : 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `precision highp float; varying vec2 vUv; uniform vec3 top, low, haze, grass, rock; uniform float amp, snow, line, gold, seed, night, woods;
      const vec3 SUN = vec3(0.62, 0.62, 0.48);
      float h1(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + vec2(1, 1)), f.x), f.y); }
      const mat2 M = mat2(0.8, 0.6, -0.6, 0.8);
      float fb(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vn(p); p = M * p * 2.07; a *= 0.5; } return s; }
      float hgt(vec2 p, int n){ float d = length(p); vec2 q = p * 0.44 + seed; q += 0.35 * vec2(vn(q * 1.3), vn(q * 1.3 + 7.0)); float a = 0.55, s = 0.0, w = 1.0; for (int i = 0; i < 8; i++) { if (i >= n) break; float r = 1.0 - abs(2.0 * vn(q) - 1.0); r *= r; s += a * r * w; w = clamp(r * 1.5, 0.12, 1.0); q = M * q * 2.05; a *= 0.49; }
        return amp * (1.5 * s * smoothstep(0.7, 6.5, d) + 0.16 * smoothstep(0.4, 1.6, d) * vn(p * 1.4 + seed)) - 0.12 * smoothstep(0.3, 1.0, d); }
      void main(){
        float az = (vUv.x - 0.5) * 3.14159265, v = vUv.y, el = radians(-14.0 + 104.0 * (0.3 * v + 0.7 * v * v * v * v));
        vec3 d = vec3(sin(az) * cos(el), sin(el), -cos(az) * cos(el)), sun = normalize(SUN); float e = max(0.0, d.y);
        vec3 col = mix(low, top, pow(e, 0.52)); col += vec3(1.0, 0.86, 0.62) * 0.16 * (1.0 - night) * pow(max(0.0, dot(d, sun)), 6.0);
        if (night > 0.5 && d.y > 0.0) { vec2 s = vec2(az * cos(el), el) * 70.0, i = floor(s), o = vec2(h1(i + 3.0), h1(i + 9.0)) * 0.7 + 0.15; float big = h1(i + 21.0), k = step(0.55, h1(i)) * (0.15 + 0.85 * pow(big, 5.0)); col += vec3(0.85, 0.92, 1.0) * k * smoothstep(0.075, 0.02, length(s - i - o)) * smoothstep(0.0, 0.2, d.y);
          float way = exp(-pow((d.y - 0.55 - 0.5 * d.x) * 4.0, 2.0)); col += vec3(0.05, 0.06, 0.085) * way * (0.3 + fb(d.xy * 7.0)); }
        if (d.y > 0.01) { vec2 p = d.xz / (d.y + 0.16) * 0.95 + seed; float n = fb(p * 1.1), c = smoothstep(0.53, 0.66, n + 0.09 * (fb(p * 6.0) - 0.4)), lit = clamp(0.5 + 3.2 * (n - fb(p * 1.1 + sun.xz * 0.16)), 0.0, 1.0);
          vec3 cl = mix(vec3(0.56, 0.62, 0.7), vec3(1.0, 0.985, 0.95), lit); cl = mix(cl, cl * vec3(0.04, 0.055, 0.09), night); col = mix(col, cl, c * mix(0.92, 0.6, night) * smoothstep(0.01, 0.14, d.y)); }
        float t = 0.42, y = 0.11, was = t; bool hit = false;
        for (int i = 0; i < 170; i++) { vec3 q = d * t; float g = y + q.y - hgt(q.xz, 5); if (g < 0.0015 * t) { hit = true; break; } was = t; t += max(0.006 * t, g * 0.3); if (t > 17.0 || (d.y > 0.0 && y + q.y > amp * 1.7)) break; }
        if (hit) {
          for (int i = 0; i < 5; i++) { float m = (was + t) * 0.5; vec3 q = d * m; if (y + q.y < hgt(q.xz, 7)) t = m; else was = m; }
          vec2 p = (d * t).xz; float h = hgt(p, 8), k = 0.004 + 0.0035 * t; vec3 N = normalize(vec3(h - hgt(p + vec2(k, 0), 8), k, h - hgt(p + vec2(0, k), 8)));
          float slope = 1.0 - N.y, s1 = vn(p * 26.0), s2 = vn(p * 90.0), wide = fb(p * 3.0);
          vec3 stone = rock * (0.62 + 0.5 * vn(vec2(h * 70.0 + s1 * 2.0, p.x * 5.0))) * (0.8 + 0.4 * s2);
          vec3 wood = mix(vec3(0.028, 0.062, 0.034), vec3(0.06, 0.105, 0.045), s2) * (0.7 + 0.7 * s1); wood = mix(wood, vec3(0.5, 0.3, 0.05) * (0.6 + 0.6 * s2), gold * smoothstep(0.52, 0.62, wide) * 0.85);
          vec3 open = grass * (0.75 + 0.4 * s1);
          float rel = h / amp, trees = smoothstep(line + 0.1, line - 0.12, rel + (wide - 0.5) * 0.5) * smoothstep(0.62, 0.42, slope) * smoothstep(0.36, 0.5, wide + s1 * 0.14 - (1.0 - woods) * 0.3) * step(0.01, woods);
          vec3 g = mix(open, stone, max(smoothstep(0.3, 0.5, slope + s1 * 0.12), smoothstep(line, line + 0.28, rel + (s1 - 0.5) * 0.16))); g = mix(g, wood, trees);
          float ice = smoothstep(snow - 0.1, snow + 0.12, rel + (wide - 0.5) * 0.4) * smoothstep(0.62, 0.36, slope + (s2 - 0.5) * 0.1); g = mix(g, vec3(0.9, 0.94, 1.0), ice);
          float shade = 1.0; for (int i = 1; i < 7; i++) { vec3 q = vec3(p.x, h, p.y) + sun * 0.07 * float(i) * float(i) * 0.5; shade = min(shade, 1.0 - smoothstep(0.0, 0.05, hgt(q.xz, 4) - q.y - 0.02)); }
          vec3 light = vec3(1.18, 1.05, 0.86) * max(0.0, dot(N, sun)) * mix(0.25, 1.0, shade) + mix(vec3(0.3, 0.38, 0.52), vec3(0.2, 0.2, 0.16), slope) * 0.95;
          light = mix(light, light * vec3(0.045, 0.065, 0.11), night);
          float air = 1.0 - exp(-t * 0.066 - 0.015); col = mix(g * light, mix(haze, low, smoothstep(0.0, 0.12, d.y)), air * 0.93);
        }
        gl_FragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
      }` });
  const s = new THREE.Scene(), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), cam = new THREE.Camera(), auto = gl.autoClear; q.frustumCulled = false; s.add(q);
  gl.autoClear = false; rt.scissorTest = true; const N = 16;    // in strips, so no single piece of work is long
  for (let i = 0; i < N; i++) { rt.scissor.set(0, i * H / N, W, H / N); gl.setRenderTarget(rt); gl.render(s, cam); gl.getContext().flush(); }
  gl.setRenderTarget(null); gl.autoClear = auto; mat.dispose(); q.geometry.dispose(); rt.texture.keep = true; rt.texture.renderTarget = rt;
  return views[course] = rt.texture;
}
const TONE = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
function dome(tex, flip) {
  const p = [], uv = [], ix = [], n = 96, m = 40;
  for (let j = -1; j <= m; j++) for (let i = 0; i <= n; i++) { const v = Math.max(0, j) / m, e = j < 0 ? -1.2 : upAt(v), a = (i / n * 2 - 1) * Math.PI; p.push(Math.sin(a) * Math.cos(e) * 1500, Math.sin(e) * 1500 + 1.6, -Math.cos(a) * Math.cos(e) * 1500); uv.push(0.5 + a / Math.PI, v); }
  for (let j = 0; j <= m; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + n + 1; ix.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix);
  const o = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, depthWrite: false, uniforms: { map: { value: tex } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform sampler2D map; void main(){ gl_FragColor = vec4(pow(texture2D(map, vUv).rgb, vec3(2.2)), 1.0); ${TONE} }` }));
  o.scale.x = flip; o.frustumCulled = false; o.renderOrder = 5; return o;   // drawn after the ground, so hidden parts cost nothing
}

// ---------- pictures of trees and plants, painted once ----------
const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;
function spruce(g, R, o = {}) { // 512 x 1024, foot at the bottom centre
  const cx = 256, foot = 1012, tip = 26, bare = o.bare ?? 0.05, W = o.w ?? 168, N = o.levels ?? 54, hue = (o.hue ?? 128) - 20;
  const tr = g.createLinearGradient(cx - 14, 0, cx + 14, 0); tr.addColorStop(0, '#3a2c22'); tr.addColorStop(0.6, o.bark ?? '#6b5545'); tr.addColorStop(1, '#2c211a'); g.fillStyle = tr; const tw = o.trunk ?? 11;
  g.beginPath(); g.moveTo(cx - tw, foot + 12); g.lineTo(cx - 1.5, tip + 40); g.lineTo(cx + 1.5, tip + 40); g.lineTo(cx + tw, foot + 12); g.fill();
  for (let i = 0; i < 1500 * bare; i++) { const y = foot - R() * bare * 940; g.fillStyle = `rgba(${R() < 0.5 ? '20,14,10' : '150,125,105'},.35)`; g.fillRect(cx - tw * 0.85 + R() * tw * 1.6, y, 0.8 + R() * 1.2, 8 + R() * 26); }
  if (bare > 0.2) for (let i = 0; i < 26; i++) { const y = foot - (0.12 + R() * (bare - 0.08)) * 940, s = R() < 0.5 ? -1 : 1, l = 14 + R() * 46; g.strokeStyle = '#4d4037'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(cx, y); g.quadraticCurveTo(cx + s * l * 0.5, y + 2, cx + s * l, y + 10 + R() * 12); g.stroke(); }
  g.lineCap = 'round';
  for (let t = 0; t < N; t++) { // lowest boughs first, so upper ones lie on top
    const f = t / (N - 1), y0 = foot - 940 * bare - (foot - 940 * bare - tip - 14) * f, reach = (W * (1 - f) ** 0.78 + 7) * (bare > 0.2 ? Math.min(1, 0.45 + f * 2.2) : 1), n = Math.round(6 + 8 * (1 - f));
    const list = Array.from({ length: n }, () => R() * Math.PI * 2).sort((a, b) => Math.sin(a) - Math.sin(b));
    for (const a of list) { if (o.thin && R() < o.thin) continue;
      const near = Math.sin(a), len = reach * (0.66 + R() * 0.42), ex = Math.cos(a) * len, droop = len * (0.26 + R() * 0.16) + near * len * 0.2, m = Math.max(4, Math.round(len / 5.5));
      for (let k = 0; k <= m; k++) { const u = k / m, x = cx + ex * u, y = y0 + droop * u * u - len * 0.05 * Math.sin(u * 3.1), spread = (1 - u * 0.55) * len * 0.17 + 5, deep = Math.max(0, 0.35 + 0.65 * u) * (0.62 + 0.38 * near);
        for (let j = 0; j < 3; j++) { const l = 5 + deep * 25 + R() * 8 + (j === 0 ? 5 : 0), dx = (Math.cos(a) * 0.55 + (R() - 0.5) * 1.5) * spread, dy = spread * (0.28 + R() * 0.7) * (j === 0 ? 0.35 : 1); g.strokeStyle = hsl(hue - 22 * deep + R() * 14, 15 + R() * 11, Math.max(8, l * 1.3), 0.9); g.lineWidth = 1 + R() * 1.3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + dx, y + dy); g.stroke(); } } }
  }
}
function aspen(g, R, gold) {
  const cx = 256, foot = 1014, tw = 10; const bend = (R() - 0.5) * 30, X = y => cx + bend * Math.sin((foot - y) / 1000 * 3);
  const limbs = [[[cx, foot + 10], [X(700), 700], [X(120), 120], tw]]; for (let i = 0; i < 15; i++) { const y = 640 - i * 34 - R() * 14, s = i % 2 ? 1 : -1, l = (62 + R() * 62) * Math.min(1, (y + 40) / 380 + 0.2); limbs.push([[X(y), y], [X(y) + s * l * 0.5, y - l * 0.35], [X(y) + s * l, y - l * 0.85], 3.6]); }
  const leaf = (n, lo, hi) => { for (let i = 0; i < n; i++) { const b = limbs[Math.floor(R() * limbs.length)], u = b === limbs[0] ? 0.55 + R() * 0.45 : 0.35 + R() * 0.7, q = k => (1 - u) ** 2 * b[0][k] + 2 * u * (1 - u) * b[1][k] + u * u * b[2][k], a = R() * 6.28, r = Math.sqrt(R()) * 52, x = q(0) + Math.cos(a) * r, y = q(1) + Math.sin(a) * r * 0.85; const e = (y - 330) / (y < 330 ? 300 : 370), half = 150 * Math.sqrt(Math.max(0, 1 - e * e)) * (0.72 + 0.5 * noise(y / 46, x < cx ? 3 : 9, gold ? 5 : 2)); if (Math.abs(x - X(y)) > half || noise(x / 34, y / 30, gold ? 8 : 4) < 0.24) continue;
    const l = lo + (hi - lo) * (0.35 * R() + 0.65 * Math.max(0, Math.min(1, 0.5 - Math.sin(a) * r / 90))); g.fillStyle = gold ? hsl(38 + R() * 12, 58 + R() * 14, l * 1.15, 0.95) : hsl(76 + R() * 18, 24 + R() * 14, l * 0.96, 0.95); g.beginPath(); g.ellipse(x, y, 1.9 + R() * 1.6, 1.4 + R() * 1.2, R() * 3, 0, 7); g.fill(); } };
  leaf(6500, 13, 26);
  for (const [a, b, c, w] of limbs) { for (let k = 0; k < 22; k++) { const u = k / 22, v = (k + 1.2) / 22, P = u => [(1 - u) ** 2 * a[0] + 2 * u * (1 - u) * b[0] + u * u * c[0], (1 - u) ** 2 * a[1] + 2 * u * (1 - u) * b[1] + u * u * c[1]]; const p = P(u), q = P(v), W = w * 2 * (1 - u * 0.8), gr = g.createLinearGradient(p[0] - W / 2, 0, p[0] + W / 2, 0); gr.addColorStop(0, '#8b8a7c'); gr.addColorStop(0.55, '#e4e1d2'); gr.addColorStop(1, '#75756a'); g.strokeStyle = gr; g.lineWidth = W; g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.stroke(); } }
  for (let i = 0; i < 30; i++) { const y = foot - R() * 640, w = tw * 1.7 * (1 - (foot - y) / 1300); g.fillStyle = 'rgba(32,28,24,.8)'; g.beginPath(); g.ellipse(X(y) + (R() - 0.5) * 6, y, w * (0.25 + R() * 0.35), 1.6 + R() * 3, 0, 0, 7); g.fill(); }
  leaf(9500, 27, 60);
}
function oak(g, R, o) { // as wide as it is tall, so it is painted squeezed
  g.save(); g.scale(1, 2); const cx = 256, foot = 508, blobs = [], limb = (x, y, a, l, w, d) => { const x1 = x + Math.cos(a) * l, y1 = y + Math.sin(a) * l, bx = (R() - 0.5) * l * 0.35, q = g.createLinearGradient(x - w, 0, x + w, 0); q.addColorStop(0, '#3a332a'); q.addColorStop(0.6, o.bark); q.addColorStop(1, '#2f2922'); g.strokeStyle = q; g.lineCap = 'round'; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo((x + x1) / 2 + bx, (y + y1) / 2, x1, y1); g.stroke(); if (d > 1) blobs.push([x1, y1]); if (d < 4) { const n = d ? 2 + (R() < 0.5) : 4; for (let i = 0; i < n; i++) limb(x1, y1, a + ((i + 0.5) / n - 0.5) * (d ? 1.5 : 2.5) + (R() - 0.5) * 0.4, l * (0.62 + R() * 0.2), w * 0.6, d + 1); } };
  const leaves = (n, lo, hi) => { for (let i = 0; i < n; i++) { const b = blobs[Math.floor(R() * blobs.length)], a = R() * 6.28, r = Math.sqrt(R()) * 36, x = b[0] + Math.cos(a) * r, y = b[1] + Math.sin(a) * r * 0.75; if (x < 14 || x > 498 || y < 12 || y > 400 || noise(x / 22, y / 20, o.s) < 0.3) continue; const l = lo + (hi - lo) * (0.4 * R() + 0.6 * Math.max(0, Math.min(1, 0.5 - Math.sin(a) * r / 60))); g.fillStyle = hsl(o.hue + R() * 16, o.sat + R() * 9, l, 0.95); g.beginPath(); g.ellipse(x, y, 2 + R() * 1.5, 1.2 + R(), R() * 3, 0, 7); g.fill(); } };
  const at = g.getTransform(), seed = R() * 1e6 | 0, R0 = R; R = rng(seed); limb(cx, foot + 6, -Math.PI / 2 + (R() - 0.5) * 0.2, 150, 26, 0); leaves(8000, 17, 32); R = rng(seed); blobs.length = 0; g.globalAlpha = 0.55; limb(cx, foot + 6, -Math.PI / 2 + (R() - 0.5) * 0.2, 150, 26, 0); g.globalAlpha = 1; leaves(9000, 32, 60); g.setTransform(at); R = R0; g.restore();
}
const sheet = im => { const t = new THREE.Texture(im); t.colorSpace = THREE.SRGBColorSpace; t.premultiplyAlpha = true; t.anisotropy = 4; t.keep = true; t.needsUpdate = true; return t; };
const square = (g, f) => { g.save(); g.scale(1, 2); f(); g.restore(); };   // for trees painted into a square 512 across
function trunk(g, R, x0, y0, x1, y1, w, c) { const mx = (x0 + x1) / 2 + (R() - 0.5) * 30, my = (y0 + y1) / 2 + Math.abs(x1 - x0) * 0.12, n = 26, at = u => [(1 - u) ** 2 * x0 + 2 * u * (1 - u) * mx + u * u * x1, (1 - u) ** 2 * y0 + 2 * u * (1 - u) * my + u * u * y1]; g.lineCap = 'round';
  for (const [k, a, d] of [[1, '#2b241c', 0], [0.72, c, 0.1], [0.24, 'rgba(255,240,215,.22)', 0.3]]) for (let i = 0; i < n; i++) { const [p, q] = at(i / n), [r, s] = at((i + 1.1) / n), W = w * (1 - 0.55 * i / n); g.strokeStyle = a; g.lineWidth = Math.max(0.8, W * k); g.beginPath(); g.moveTo(p + W * d, q); g.lineTo(r + W * d, s); g.stroke(); } }
// Leaves in clumps: dark ones first, then lighter ones that sit higher in each clump
function crown(g, R, clumps, n, o) { const all = clumps.reduce((a, b) => a + b[2] * b[3], 0), seed = R() * 99 | 0; for (let i = 0; i < n; i++) { let k = R() * all, b = clumps[0]; for (const q of clumps) { b = q; k -= q[2] * q[3]; if (k <= 0) break; } const a = R() * 6.28, r = Math.sqrt(R()), late = i / n, x = b[0] + Math.cos(a) * r * b[2], y = b[1] + Math.sin(a) * r * b[3] - late * b[3] * 0.12; if (x < 12 || x > 500 || y < 10 || y > 503 || noise(x / 17, y / 14, seed) < 0.3 + r * 0.16) continue;
  const up = 0.5 - Math.sin(a) * r * 0.5, side = 0.5 + (x - b[0]) / b[2] * 0.25, l = o.lo + (o.hi - o.lo) * late * (0.25 + 0.5 * up + 0.3 * side) * (0.75 + 0.5 * noise(x / 26, y / 22, seed + 4)); g.fillStyle = hsl(o.hue + (R() - 0.5) * 16, o.sat, l, 0.95); g.beginPath(); g.ellipse(x, y, o.r * (0.6 + R() * 0.8), o.r * (0.35 + R() * 0.4), R() * 3.1, 0, 7); g.fill(); } }
function palm(g, R) { const cx = 256, foot = 1014, hx = 268, hy = 235; trunk(g, R, cx - 14, foot, hx, hy, 27, '#8a745a'); for (let y = foot - 8; y > hy + 20; y -= 11) { const u = (foot - y) / (foot - hy), x = cx - 14 + (hx - cx + 14) * u; g.strokeStyle = 'rgba(40,30,20,.45)'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(x - 13 * (1 - u * 0.5), y); g.quadraticCurveTo(x, y + 6, x + 13 * (1 - u * 0.5), y); g.stroke(); }
  const N = 26; for (let f = 0; f < N; f++) { const a = f < 8 ? 0.15 + R() * 2.85 : -Math.PI * (0.03 + 0.94 * ((f * 0.618) % 1)), L = 165 + R() * 60, old = f < 8, l = old ? 27 : 27 + f * 0.95; for (let k = 2; k < 46; k++) { const u = k / 46, x = hx + Math.cos(a) * L * u, y = hy + Math.sin(a) * L * u * (old ? 0.7 : 0.95) + 150 * u * u, w = (15 + 42 * Math.sin(Math.min(1, u * 1.15) * 3)) * 0.9; for (const s of [-1, 1]) { g.strokeStyle = hsl((old ? 52 : 82) + R() * 12, old ? 24 : 27, l + u * 12 + R() * 7, 0.95); g.lineWidth = 2.6; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + s * w * 0.35 * Math.abs(Math.sin(a)) + Math.cos(a) * w * 0.5, y + w * 0.1, x + s * w * 0.55 * Math.abs(Math.sin(a)) + Math.cos(a) * w * 0.6, y + w * (0.55 + R() * 0.3)); g.stroke(); } } } }
function cypress(g, R) { const cx = 256, foot = 1016; g.fillStyle = '#5d5144'; g.beginPath(); g.moveTo(cx - 74, foot); g.quadraticCurveTo(cx - 26, 880, cx - 17, 690); g.lineTo(cx - 5, 60); g.lineTo(cx + 5, 60); g.lineTo(cx + 17, 690); g.quadraticCurveTo(cx + 26, 880, cx + 74, foot); g.fill(); for (let i = 0; i < 90; i++) { const u = R() * 2 - 1, y = 640 + R() * 370, s = 1 + Math.max(0, (y - 800) / 216) ** 2 * 3; g.strokeStyle = R() < 0.55 ? 'rgba(30,24,18,.5)' : 'rgba(170,155,132,.4)'; g.lineWidth = 1.6 + R() * 2; g.beginPath(); g.moveTo(cx + u * 13, y - 90); g.lineTo(cx + u * 14 * s, y); g.stroke(); }
  const ends = []; for (let i = 0; i < 26; i++) { const y = 560 - i * 19, s = i % 2 ? 1 : -1, L = (90 + R() * 95) * (0.45 + 0.55 * Math.min(1, (y + 60) / 420)); trunk(g, R, cx, y + 26, cx + s * L, y - 8 - R() * 34, 9, '#66594b'); for (const u of [0.4, 0.7, 1]) ends.push([cx + s * L * u, y - 6 * u, 38 + R() * 22, 24 + R() * 16]); }
  const cl = ends.map(e => [e[0], e[1] / 2, e[2], e[3] * 0.62]); square(g, () => crown(g, R, cl, 15500, { hue: 84, sat: 24, lo: 16, hi: 62, r: 2.7 }));
  for (const e of ends) if (R() < 0.75) for (let k = 0; k < 13; k++) { const x = e[0] + (R() - 0.5) * 42, h = 40 + R() * 95; g.strokeStyle = hsl(74 + R() * 14, 10, 34 + R() * 20, 0.8); g.lineWidth = 1.5 + R() * 1.6; g.beginPath(); g.moveTo(x, e[1]); g.quadraticCurveTo(x + (R() - 0.5) * 14, e[1] + h * 0.6, x + (R() - 0.5) * 9, e[1] + h); g.stroke(); } }
const picture = (w, h, cw, list) => { // a sheet of pictures. Colour is spread a little past each edge so it never shows dark outlines.
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); const ch = h / Math.ceil(list.length / (w / cw)); list.forEach((f, i) => { g.save(); g.translate(i % (w / cw) * cw, Math.floor(i / (w / cw)) * ch); g.beginPath(); g.rect(6, 8, cw - 12, ch - 8); g.clip(); f(g); g.restore(); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.premultiplyAlpha = true; t.anisotropy = 4; t.keep = true; return t;
};
export const TREES = once(() => { if (ready.trees) return sheet(ready.trees); const R = rng(11); return picture(2048, 4096, 512, [
  g => spruce(g, R), g => spruce(g, R, { w: 128, hue: 138, levels: 62 }), g => spruce(g, R, { w: 200, hue: 118, levels: 48, thin: 0.12 }), g => spruce(g, R, { bare: 0.42, w: 92, hue: 108, levels: 30, trunk: 12, thin: 0.15 }),
  g => aspen(g, R, false), g => aspen(g, R, true), g => spruce(g, R, { bare: 0.55, w: 78, hue: 112, levels: 24, trunk: 13, bark: '#7a6350' }), g => spruce(g, R, { w: 70, levels: 40, thin: 0.86, bare: 0.12, hue: 60 }),
  g => oak(g, R, { hue: 66, sat: 13, bark: '#857a69', s: 3 }), g => oak(g, R, { hue: 72, sat: 15, bark: '#75695a', s: 6 }), g => spruce(g, R, { bare: 0.3, w: 120, hue: 104, levels: 26, trunk: 11, thin: 0.35, bark: '#7d6a58' }),
  g => square(g, () => { trunk(g, R, 256, 505, 250, 300, 20, '#6d5a48'); trunk(g, R, 262, 505, 330, 330, 11, '#6d5a48'); crown(g, R, [[256, 380, 175, 105], [250, 260, 145, 110], [262, 150, 100, 95], [256, 75, 52, 52], [130, 420, 80, 60], [380, 415, 85, 62]], 15000, { hue: 82, sat: 19, lo: 14, hi: 56, r: 3.1 }); }),   // 11: Texas cedar
  g => square(g, () => { trunk(g, R, 256, 508, 246, 300, 17, '#6f5f4c'); for (const [x, y, w] of [[60, 158, 6], [140, 138, 8], [235, 112, 8], [330, 128, 8], [440, 150, 6], [395, 176, 5]]) trunk(g, R, 248, 312 - R() * 22, x, y, w, '#6f5f4c'); crown(g, R, [[70, 150, 62, 20], [150, 128, 82, 24], [250, 104, 105, 26], [350, 120, 88, 25], [440, 146, 62, 19], [300, 158, 70, 13], [180, 166, 60, 12]], 13500, { hue: 72, sat: 25, lo: 17, hi: 66, r: 2.4 }); }),   // 12: flat-topped acacia
  g => palm(g, R),   // 13
  g => cypress(g, R),   // 14: swamp cypress with hanging moss
  g => square(g, () => { trunk(g, R, 256, 508, 254, 250, 19, '#7b6f5e'); for (const [x, y] of [[120, 240], [190, 150], [330, 140], [400, 235]]) trunk(g, R, 256, 330 - R() * 40, x, y, 8, '#6b6050'); crown(g, R, [[256, 205, 200, 130], [120, 255, 95, 78], [395, 250, 98, 80], [180, 115, 100, 82], [330, 105, 105, 82], [256, 70, 90, 52], [256, 310, 130, 46]], 17000, { hue: 88, sat: 29, lo: 14, hi: 64, r: 3.5 }); })]); });   // 15: big broad-leaved tree
const blades = (g, R, n, o) => { for (let i = 0; i < n; i++) { const u = i / n, x = 128 + (R() - 0.5) * (o.w ?? 190), h = (o.h ?? 190) * (0.45 + R() * 0.55) * (1 - Math.abs(x - 128) / 260), lean = (R() - 0.5) * (o.lean ?? 80) + (x - 128) * 0.35, l = (o.l ?? 40) * (0.45 + 0.6 * u); const q = g.createLinearGradient(0, 254, 0, 254 - h); q.addColorStop(0, hsl(o.hue, o.s, l * 0.66)); q.addColorStop(0.6, hsl(o.hue + (R() - 0.5) * 14, o.s, l)); q.addColorStop(1, hsl(o.hue - 14, o.s, Math.min(80, l * 1.35))); g.fillStyle = q; const w = 1.6 + R() * 2.2, tx = x + lean, ty = 254 - h; g.beginPath(); g.moveTo(x - w, 256); g.quadraticCurveTo(x - w + lean * 0.25, 254 - h * 0.6, tx, ty); g.quadraticCurveTo(x + w + lean * 0.3, 254 - h * 0.55, x + w, 256); g.fill(); if (o.seed && R() < 0.4) { g.fillStyle = hsl(42, 38, 58); for (let k = 0; k < 7; k++) { g.beginPath(); g.ellipse(tx - lean * 0.02 * k + (k % 2 ? 2 : -2), ty + k * 5, 1.7, 3.4, lean * 0.008, 0, 7); g.fill(); } } } };
const bush = (g, R, o) => { for (let i = 0; i < 16; i++) { const a = -Math.PI * (0.12 + 0.76 * R()); g.strokeStyle = o.stem; g.lineWidth = 3; g.beginPath(); g.moveTo(128, 254); g.quadraticCurveTo(128 + Math.cos(a) * 40, 220, 128 + Math.cos(a) * 96, 254 + Math.sin(a) * o.h); g.stroke(); } for (let i = 0; i < o.n; i++) { const a = -Math.PI * R(), r = Math.sqrt(R()) * (0.55 + 0.62 * noise(a * 2.6 + 9, o.hue, 3)), x = 128 + Math.cos(a) * r * 112, y = 250 + Math.sin(a) * r * o.h, up = i / o.n, l = o.l * (0.4 + 0.45 * up + 0.35 * -Math.sin(a) * r); g.fillStyle = hsl(o.hue + (R() - 0.5) * 18, o.s, l); g.beginPath(); g.ellipse(x, y, o.r * (0.6 + R() * 0.7), o.r * (o.flat ?? 0.55), R() * 3.1, 0, 7); g.fill(); } };
const flowers = (g, R, list, n) => { for (let i = 0; i < n; i++) { const x = 40 + R() * 176, h = 90 + R() * 130, c = list[Math.floor(R() * list.length)]; g.strokeStyle = hsl(92, 34, 32); g.lineWidth = 2; g.beginPath(); g.moveTo(x, 256); g.quadraticCurveTo(x, 256 - h / 2, x + (R() - 0.5) * 26, 256 - h); g.stroke(); const tx = x + (R() - 0.5) * 12; if (c === 'lupine') for (let k = 0; k < 26; k++) { g.fillStyle = hsl(252 + R() * 24, 48, 44 + R() * 26); g.beginPath(); g.arc(tx + (R() - 0.5) * 15 * (k / 26 + 0.25), 256 - h + k * 2.4, 2.8, 0, 7); g.fill(); } else for (let k = 0; k < 9; k++) { g.fillStyle = k === 8 ? '#7a4a12' : c; g.beginPath(); g.ellipse(tx + (k === 8 ? 0 : Math.cos(k * 0.79) * 6), 256 - h + (k === 8 ? 0 : Math.sin(k * 0.79) * 4), 4.4, 3, k * 0.79, 0, 7); g.fill(); } } };
export const PLANTS = once(() => { if (ready.plants) return sheet(ready.plants); const R = rng(23); return picture(1024, 768, 256, [
  g => blades(g, R, 120, { hue: 78, s: 27, l: 38 }), g => blades(g, R, 95, { hue: 70, s: 26, l: 40, lean: 130, h: 150 }), g => blades(g, R, 100, { hue: 52, s: 26, l: 48, seed: true, h: 220 }), g => { blades(g, R, 70, { hue: 80, s: 27, l: 36, h: 150 }); flowers(g, R, ['lupine', 'lupine', '#f2c51d', '#f4f0e4'], 15); },
  g => bush(g, R, { stem: '#6b6252', n: 2400, hue: 80, s: 10, l: 54, r: 3.6, h: 150 }), g => bush(g, R, { stem: '#4d3f30', n: 2600, hue: 86, s: 24, l: 40, r: 4.6, h: 215 }), g => { for (let f = 0; f < 15; f++) { const a = -0.25 - R() * 2.65, L = 130 + R() * 80; for (let k = 3; k < 26; k++) { const u = k / 26, x = 128 + Math.cos(a) * L * u * 0.85, y = 254 + Math.sin(a) * L * u + 62 * u * u, w = 25 * Math.sin(u * 2.9) + 3; for (const s of [-1, 1]) { g.strokeStyle = hsl(88 + R() * 12, 27, 18 + f * 1.4 + u * 9); g.lineWidth = 3.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a + s * 1.15) * w, y + Math.sin(a + s * 1.15) * w + 3); g.stroke(); } } } }, g => { blades(g, R, 80, { hue: 66, s: 34, l: 42, h: 130, lean: 100 }); flowers(g, R, ['#f2c51d', '#e8552d', '#f2c51d'], 12); },
  g => { const pad = (x, y, a, s, d) => { const X = x + Math.cos(a) * s, Y = y + Math.sin(a) * s; if (d) for (const t of [-0.55, 0.5]) if (R() < 0.86) pad(X + Math.cos(a) * s * 0.75, Y + Math.sin(a) * s * 0.75, Math.max(-2.75, Math.min(-0.4, a + t + (R() - 0.5) * 0.5)), s * (0.78 + R() * 0.14), d - 1); g.save(); g.translate(X, Y); g.rotate(a); const l = 32 + R() * 12, q = g.createLinearGradient(0, -s * 0.7, 0, s * 0.7); q.addColorStop(0, hsl(88, 24, l + 10)); q.addColorStop(1, hsl(94, 26, l - 9)); g.fillStyle = q; g.beginPath(); g.ellipse(0, 0, s, s * 0.7, 0, 0, 7); g.fill(); g.strokeStyle = hsl(92, 22, 20, 0.7); g.lineWidth = 1.2; g.stroke(); g.fillStyle = 'rgba(238,228,190,.85)'; for (let i = 0; i < 15; i++) { const b = R() * 6.28, m = Math.sqrt(R()) * 0.86; g.fillRect(Math.cos(b) * m * s, Math.sin(b) * m * s * 0.7, 1.8, 1.8); } g.restore(); if (!d && R() < 0.5) { g.fillStyle = R() < 0.5 ? '#a8324e' : '#e6b93a'; g.beginPath(); g.ellipse(X + Math.cos(a) * s, Y + Math.sin(a) * s, 5, 7, a + 1.57, 0, 7); g.fill(); } }; for (const [x, a] of [[70, -2.1], [186, -1.05], [100, -1.75], [158, -1.35], [128, -1.57]]) pad(x, 252, a, 27, 2); },   // 8: prickly pear
  g => { for (let i = 0; i < 74; i++) { const a = -Math.PI * (0.04 + 0.92 * R()), L = 95 + R() * 65, x = 128 + Math.cos(a) * L, y = 252 + Math.sin(a) * L, nx = -Math.sin(a) * 4.6, ny = Math.cos(a) * 4.6; g.fillStyle = hsl(86 + R() * 14, 16, 24 + i * 0.32 + R() * 8); g.beginPath(); g.moveTo(128 - nx, 252 - ny); g.quadraticCurveTo(128 + Math.cos(a) * L * 0.5 - nx * 1.3, 252 + Math.sin(a) * L * 0.5 - ny * 1.3, x, y); g.quadraticCurveTo(128 + Math.cos(a) * L * 0.5 + nx * 1.3, 252 + Math.sin(a) * L * 0.5 + ny * 1.3, 128 + nx, 252 + ny); g.fill(); } },   // 9: yucca
  g => { for (let i = 0; i < 20; i++) { const a = -Math.PI * (0.08 + 0.84 * ((i * 0.618) % 1)), L = 115 + R() * 95, bx = 128 + Math.cos(a) * L * 0.95, by = 250 + Math.sin(a) * L + 24 * Math.abs(Math.cos(a)), mx = 128 + Math.cos(a) * L * 0.4, my = 250 + Math.sin(a) * L * 0.75, w = 17 + R() * 13, dx = -(by - my), dy = bx - mx, m = Math.hypot(dx, dy), nx = dx / m * w, ny = dy / m * w, l = 19 + i * 0.95 + R() * 6; g.strokeStyle = hsl(90, 26, 24); g.lineWidth = 3.4; g.beginPath(); g.moveTo(128, 254); g.quadraticCurveTo(128 + Math.cos(a) * 14, 254 - 60, mx, my); g.stroke(); g.fillStyle = hsl(94 + R() * 14, 32, l); g.beginPath(); g.moveTo(mx, my); g.quadraticCurveTo((mx + bx) / 2 + nx * 1.7, (my + by) / 2 + ny * 1.7, bx, by); g.quadraticCurveTo((mx + bx) / 2 - nx * 1.7, (my + by) / 2 - ny * 1.7, mx, my); g.fill(); g.strokeStyle = hsl(84, 30, l + 15, 0.8); g.lineWidth = 1.5; g.beginPath(); g.moveTo(mx, my); g.lineTo(bx, by); g.stroke(); } },   // 10: big jungle leaves
  g => { blades(g, R, 95, { hue: 76, s: 25, l: 39, h: 235, lean: 46, w: 200 }); for (let i = 0; i < 11; i++) { const x = 40 + R() * 176, h = 165 + R() * 65; g.strokeStyle = hsl(72, 22, 36); g.lineWidth = 2; g.beginPath(); g.moveTo(x, 256); g.lineTo(x + 3, 256 - h); g.stroke(); g.fillStyle = hsl(26, 34, 24 + R() * 8); g.beginPath(); g.ellipse(x + 3, 256 - h + 6, 4.6, 19, 0.02, 0, 7); g.fill(); } }]); });   // 11: cattails

const wind = { value: 0 }, ONE = { trees: [4, 4], plants: [4, 3] };
function cards(kind, tex, list, wave) { // list: x, y, z, w, h, cell, c. Nearest first, so covered ones are skipped cheaply.
  const [nx, ny] = ONE[kind], g = new THREE.BufferGeometry(); list.sort((a, b) => a.x * a.x + a.z * a.z - b.x * b.x - b.z * b.z);
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2)); g.setIndex([0, 1, 2, 2, 1, 3]);
  g.setAttribute('normal', new THREE.Float32BufferAttribute(kind === 'trees' ? [-0.75, 0.15, 0.6, 0.75, 0.15, 0.6, -0.6, 0.65, 0.5, 0.6, 0.65, 0.5] : [-0.2, 0.95, 0.2, 0.2, 0.95, 0.2, -0.2, 0.95, 0.2, 0.2, 0.95, 0.2], 3));
  g.setAttribute('cell', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(o => [(o.cell % nx) / nx, 1 - (Math.floor(o.cell / nx) + 1) / ny])), 2));
  const m = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.36, alphaToCoverage: true, side: THREE.DoubleSide });
  m.onBeforeCompile = s => { s.uniforms.wind = wind;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 cell; uniform float wind;').replace('#include <uv_vertex>', `vMapUv = uv * vec2(${(1 / nx).toFixed(4)}, ${(1 / ny).toFixed(4)}) * vec2(0.985, 0.995) + cell + 0.001;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nfloat ph = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.45; transformed.x += (sin(wind * 1.6 + ph) + 0.5 * sin(wind * 3.1 + ph * 2.0)) * position.y * position.y * ${wave};`);
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'vec4 px = texture2D(map, vMapUv); px.rgb /= max(px.a, 0.02); px.a = min(1.0, px.a * 1.35); diffuseColor *= px;').replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;'); };
  const o = new THREE.InstancedMesh(g, m, list.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), E = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), W = new THREE.Color('#fff');
  list.forEach((t, i) => { M.compose(V.set(t.x, t.y, t.z), Q.setFromAxisAngle(Y, Math.atan2(-t.x, -t.z)), E.set(t.w * (t.flip ? -1 : 1), t.h, 1)); o.setMatrixAt(i, M); o.setColorAt(i, t.c || W); });
  o.frustumCulled = false; o.receiveShadow = kind === 'plants'; return o;
}
// Trees throw shadows from copies turned to the sun. They are only needed for the one time shadows are drawn.
function treeShadows(list, sun) {
  const g = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0); g.setAttribute('cell', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(o => [(o.cell % 4) / 4, 1 - (Math.floor(o.cell / 4) + 1) / 4])), 2));
  const o = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ map: TREES(), alphaTest: 0.4, colorWrite: false, depthWrite: false, side: THREE.DoubleSide }), list.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(sun.x, sun.z)), V = new THREE.Vector3(), E = new THREE.Vector3();
  list.forEach((t, i) => o.setMatrixAt(i, M.compose(V.set(t.x, t.y, t.z), Q, E.set(t.w, t.h, 1)))); o.castShadow = true; o.frustumCulled = false;
  const d = o.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: TREES(), alphaTest: 0.4, side: THREE.DoubleSide });
  d.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 cell;').replace('#include <uv_vertex>', 'vMapUv = uv * vec2(0.25, 0.25) + cell;'); };
  o.onAfterShadow = () => { o.visible = false; }; return o;
}

// ---------- ground ----------
// One picture holds three greys: grass (red), rock (green), dirt and needles (blue).
const DETAIL = once(() => { const S = 512, wrap = (g, x, y, r, f) => { for (const X of [0, S]) for (const Y of [0, S]) if ((X === 0 || x < r) && (Y === 0 || y < r)) { g.save(); g.translate(x + X, y + Y); f(); g.restore(); } }, R = rng(31);
  const layer = f => { const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d', { willReadFrequently: true }); f(g); return g.getImageData(0, 0, S, S); };
  const grey = (v, a = 1) => `rgba(${v},${v},${v},${a})`, tile = (x, y, n, s) => { const X = x / S * n, Y = y / S * n, a = X / n, b = Y / n; return (noise(X, Y, s) * (1 - a) + noise(X - n, Y, s) * a) * (1 - b) + (noise(X, Y - n, s) * (1 - a) + noise(X - n, Y - n, s) * a) * b; };
  const A = layer(g => { g.fillStyle = grey(74); g.fillRect(0, 0, S, S); for (let i = 0; i < 9500; i++) { const x = R() * S, y = R() * S, l = 7 + R() * 17, a = R() * 6.28, v = 46 + i / 9500 * 118 + R() * 50; wrap(g, x, y, 26, () => { g.strokeStyle = grey(v | 0, 0.85); g.lineWidth = 1 + R() * 1.3; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(Math.cos(a) * l * 0.5, Math.sin(a) * l * 0.5 - 2, Math.cos(a + 0.4) * l, Math.sin(a + 0.4) * l); g.stroke(); }); } });
  const B = layer(g => { const im = g.createImageData(S, S); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const n = tile(x, y, 6, 2), m = tile(x, y, 19, 3), k = tile(x, y, 64, 4), crack = Math.min(Math.abs(n - 0.5) * 9, Math.abs(m - 0.52) * 7, 1), v = (62 + 90 * n + 40 * m + 42 * k) * (0.45 + 0.55 * crack), i = (y * S + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; } g.putImageData(im, 0, 0); });
  const D = layer(g => { g.fillStyle = grey(112); g.fillRect(0, 0, S, S); for (let i = 0; i < 5200; i++) { const x = R() * S, y = R() * S, stone = R() < 0.42, v = 60 + R() * 130 | 0, a = R() * 3.14, r = stone ? 1.5 + R() ** 3 * 9 : 5 + R() * 9; wrap(g, x, y, 14, () => { g.rotate(a); if (stone) { g.fillStyle = grey(38, 0.5); g.beginPath(); g.ellipse(1, 1.6, r, r * 0.7, 0, 0, 7); g.fill(); g.fillStyle = grey(v + 30); g.beginPath(); g.ellipse(0, 0, r, r * 0.68, 0, 0, 7); g.fill(); } else { g.strokeStyle = grey(v, 0.7); g.lineWidth = 1.1; g.beginPath(); g.moveTo(-r, 0); g.lineTo(r, 1); g.stroke(); } }); } });
  const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); for (let i = 0; i < A.data.length; i += 4) { A.data[i + 1] = B.data[i]; A.data[i + 2] = D.data[i]; } g.putImageData(A, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 3; t.keep = true; return t; });
function groundMat() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = s => { s.uniforms.detail = { value: DETAIL() };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 mixes; varying vec2 vMix; varying vec3 vAt, vUp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMix = mixes; vAt = position; vUp = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vMix; varying vec3 vAt, vUp; uniform sampler2D detail;').replace('#include <color_fragment>', `#include <color_fragment>
      vec3 a = texture2D(detail, vAt.xz * 0.46).rgb, b = texture2D(detail, vAt.xz * 0.083 + 0.37).rgb, wide = texture2D(detail, vAt.xz * 0.017).rgb;
      float up = vUp.y * vUp.y, c1 = mix(texture2D(detail, vec2(vAt.x * 0.6 + vAt.z * 0.8, vAt.y * 1.7) * 0.11).g, b.g, up), c2 = wide.g;
      float r = smoothstep(0.32, 0.62, vMix.x + (b.g - 0.5) * 0.5), d = smoothstep(0.3, 0.65, vMix.y + (a.b - 0.45) * 0.45), beds = 0.86 + 0.2 * sin(vAt.y * 1.1 + c2 * 26.0 + wide.r * 14.0);
      float k = mix(mix(a.r * (0.5 + 0.6 * b.r + 0.55 * wide.r), (a.g * 0.3 + c1 * 0.75) * (0.45 + 1.15 * c2) * beds, r), a.b * (0.55 + b.b * 0.55 + wide.b * 0.4), d); diffuseColor.rgb *= 0.2 + 1.72 * k; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.1, 0.98, 0.84), r * smoothstep(0.4, 0.65, c2));`); };
  return m;
}
function rockGeo(seed) {
  const g = new THREE.IcosahedronGeometry(1, 5), a = g.attributes.position; for (let i = 0; i < a.count; i++) { let x = a.getX(i), y = a.getY(i), z = a.getZ(i); const R = rng(seed); let k = 1; for (let q = 0; q < 9; q++) { const u = R() * 6.28, v = R() * 2 - 1, w = Math.sqrt(1 - v * v), d = x * Math.cos(u) * w + y * v + z * Math.sin(u) * w; k = Math.min(k, (0.62 + R() * 0.24) / Math.max(0.01, d)); } k *= 0.96 + 0.08 * noise(x * 6 + 20, y * 6 + z * 5 + 20, seed); a.setXYZ(i, x * k, y * k, z * k); }
  g.computeVertexNormals(); return g;
}
function rockMat(c) { const m = lam(c); m.onBeforeCompile = s => { s.uniforms.detail = { value: DETAIL() }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt, vFlat;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = (instanceMatrix * vec4(position, 1.0)).xyz; vFlat = abs(normal);');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt, vFlat; uniform sampler2D detail;').replace('#include <color_fragment>', `#include <color_fragment>\nvec3 w = vFlat / (vFlat.x + vFlat.y + vFlat.z); float k = texture2D(detail, vAt.zy * 0.45).g * w.x + texture2D(detail, vAt.xz * 0.45).g * w.y + texture2D(detail, vAt.xy * 0.45).g * w.z; diffuseColor.rgb *= 0.3 + 1.6 * k; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.18, 0.07), smoothstep(0.62, 0.9, w.y) * smoothstep(0.4, 0.7, k) * 0.5);`); }; return m; }

function lake(level, tex, flip, L) {
  return new THREE.Mesh(new THREE.PlaneGeometry(420, 420, 1, 1).rotateX(-Math.PI / 2).translate(0, level, -120), new THREE.ShaderMaterial({ uniforms: { map: { value: tex }, detail: { value: DETAIL() }, wind, flip: { value: flip }, haze: { value: new THREE.Color(L.haze) } },
    vertexShader: 'varying vec3 vAt; void main(){ vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vAt; uniform sampler2D map, detail; uniform float wind, flip; uniform vec3 haze;
      float w(vec2 p, vec2 d, float s){ return cos(dot(p, d) + wind * s); }
      void main(){ vec3 e = vAt - vec3(0.0, 1.6, 0.0); float far = length(e); vec3 v = e / far; vec2 p = vAt.xz; float calm = 1.0 / (1.0 + far * 0.02);
        vec2 n = vec2(0.6, 0.8) * w(p, vec2(2.1, 2.8), 1.3) + vec2(-0.8, 0.6) * w(p, vec2(-4.9, 3.1), 1.9) + vec2(0.9, -0.4) * w(p, vec2(8.1, -3.7), 2.6) + vec2(0.2, 1.0) * w(p, vec2(1.7, 13.0), 3.2);
        vec3 N = normalize(vec3(n.x * 0.011, 1.0, n.y * 0.015) * vec3(calm, 1.0, calm)), r = reflect(v, N); float up = degrees(asin(clamp(r.y, 0.0, 1.0))), az = atan(r.x * flip, -r.z);
        vec3 sky = pow(texture2D(map, vec2(0.5 + az / 3.14159265, clamp((up + 14.0) / 31.2, 0.46, 0.9))).rgb, vec3(2.2));
        float edge = 1.5 + 11.0 * texture2D(detail, vec2(az * 0.42, 0.31)).g + 4.0 * texture2D(detail, vec2(az * 2.7, 0.7)).r; sky = mix(vec3(0.05, 0.075, 0.045), sky * vec3(0.92, 0.95, 0.94), smoothstep(edge - 1.6, edge + 1.6, up));
        float f = 0.06 + 0.94 * pow(1.0 - max(0.0, dot(-v, N)), 5.0); vec3 c = mix(vec3(0.03, 0.06, 0.055), sky, clamp(f * 1.25, 0.0, 1.0)); c = mix(c, haze, smoothstep(90.0, 620.0, far) * 0.8); gl_FragColor = vec4(c, 1.0); ${TONE} }` }));
}

// ---------- one shooting station ----------
export { farView };
export const sceneryReady = look => isSpot(look) ? spotReady(look) : !!ready[look];
export const LOOKS = Object.keys(LOOK);
export function prepare(course) { TREES(); PLANTS(); DETAIL(); if (course && !isSpot(course)) farView(course); }
export function makeStation(st, course) {
  if (isSpot(st.look)) { if (spotReady(st.look)) return makePhotoStation(st); st = { ...st, look: st.drawn }; }
  const g = new THREE.Group(), look = st.look ?? course, L = LOOK[look], R = rng(st.seed), C = c => new THREE.Color(c), scene = st.scene || 'slope', tex = farView(look), flip = R() < 0.5 ? -1 : 1, water = waterLevel(st);
  const hgt = (x, z) => groundHeight(st, x, z), run = st.run;
  g.add(L.night ? new THREE.HemisphereLight('#7d9bd6', '#2a3245', 0.55) : new THREE.HemisphereLight('#cfe0f6', '#7a7550', 2.05));
  const sun = new THREE.DirectionalLight(L.night ? '#a9c2f2' : '#ffe9c6', L.night ? 0.75 : 3.7); sun.position.set(flip * 40, 62, 34); g.add(sun); const toSun = sun.position.clone();
  { // one shadow picture per target, drawn once, so it costs almost nothing per frame
    const mz = -run / 2, my = st.rise / 2, k = run / 2 + 14, s = sun.shadow; sun.position.multiplyScalar(1 + k / 70).add(new THREE.Vector3(0, my, mz)); sun.target.position.set(0, my, mz); g.add(sun.target);
    sun.castShadow = true; s.mapSize.set(2048, 2048); Object.assign(s.camera, { left: -k, right: k, top: k, bottom: -k, near: 1, far: 420 }); s.camera.updateProjectionMatrix(); s.bias = -0.0006; s.normalBias = 0.06; s.intensity = 0.7;
  }
  // ground: fine near the lane, coarse far away
  const nx = 120, nz = 190, zEnd = -(run + 260), grass = C(L.grass), dry = C(L.dry), rock = C(L.rock), dirt = C(L.dirt), litter = C('#6a5638'), c = C(0);
  const zAt = j => { const t = j / nz; return t < 0.12 ? 70 * (1 - t / 0.12) ** 1.6 + 6 : t < 0.8 ? 6 - (run + 18) * (t - 0.12) / 0.68 : -(run + 12) - 248 * ((t - 0.8) / 0.2) ** 1.7; };
  const xAt = i => { const s = i / nx * 2 - 1; return 270 * Math.sign(s) * (0.12 * Math.abs(s) + 0.88 * Math.abs(s) ** 3.2); };
  const H = [], pos = [], col = [], mixes = [], idx = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) H.push(hgt(xAt(i), zAt(j)));
  const wood = scene === 'timber' ? 1 : 0;
  // what grows where: colour and mix at a point; also used to tint the grass so it blends in
  const paint = (x, y, z, slope) => {
    const n = fbm(x / 9, z / 9, st.seed + 9), m = noise(x / 3.1, z / 3.1, st.seed + 5); let r = smooth(0.5, 1.05, slope + (m - 0.5) * 0.35), d = 0; c.copy(grass).lerp(dry, smooth(0.3, 0.75, n)); c.multiplyScalar(0.8 + 0.42 * noise(x / 1.6, z / 1.6, 8));
    if (scene === 'cliff' && z < -1 && z > -run * 0.5) r = Math.max(r, 0.75); if (L.rocky) r = Math.max(r, smooth(0.62, 0.8, fbm(x / 7, z / 7, st.seed + 1)) * 0.9);
    if (L.frost && !(Math.abs(x) < 3 && z > -run)) { const f = fbm(x / 11, z / 11, st.seed + 14); if (f > L.frost) { c.lerp(C('#eef4fb').multiplyScalar(1.35), smooth(L.frost, L.frost + 0.07, f)); return [0, 0.62]; } }
    if (L.sand) r *= 0.35; const track = Math.exp(-(((x - 1.6 - Math.sin(z / 9) * 1.2) / 0.8) ** 2)) * smooth(-run * 0.7, -4, z); d = Math.max(Math.hypot(x, z) < 6 ? smooth(3.4, 1.6, Math.hypot(x, z * 1.2) + m) : 0, scene === 'canyon' || scene === 'cliff' || scene === 'lake' ? 0 : track * 0.85);
    if (wood && Math.abs(x) < 70) { d = Math.max(d, 0.35 + 0.65 * smooth(0.35, 0.6, fbm(x / 5, z / 5, 3))); c.lerp(litter, d * 0.8); }
    if (L.bare) d = Math.max(d, L.bare * (L.sand ? 1 : smooth(0.35, 0.75, noise(x / 4, z / 4, st.seed + 6) + L.bare * 0.3)));
    if (water != null) d = Math.max(d, smooth(water + 0.75, water + 0.15, y)); c.lerp(rock, r); if (!wood) c.lerp(dirt, d); else c.lerp(dirt, d * 0.25); return [r, d];
  };
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const x = xAt(i), z = zAt(j), o = j * (nx + 1) + i, y = H[o], i1 = Math.min(nx, i + 1), j1 = Math.min(nz, j + 1), sx = i1 > i ? (H[o + 1] - y) / (xAt(i1) - x) : 0, sz = j1 > j ? (H[o + nx + 1] - y) / (zAt(j1) - z) : 0;
    pos.push(x, y, z); mixes.push(...paint(x, y, z, Math.hypot(sx, sz))); col.push(c.r, c.g, c.b); if (i < nx && j < nz) idx.push(o, o + 1, o + nx + 1, o + nx + 1, o + 1, o + nx + 2);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setAttribute('mixes', new THREE.Float32BufferAttribute(mixes, 2)); geo.setIndex(idx); geo.computeVertexNormals();
  const land = new THREE.Mesh(geo, groundMat()); land.receiveShadow = true; land.renderOrder = 4;   // after the plants and trees, so the ground they cover costs nothing
  g.add(land, dome(tex, flip));
  if (water != null) { const w = lake(water, tex, flip, L); w.renderOrder = 4.5; g.add(w); }

  // trees
  const clear = { meadow: 17, slope: 12, timber: 1.7, lake: 7, canyon: 6, cliff: 5.5 }[scene], trees = [], trunks = [], tint = C(L.tree), want = scene === 'timber' ? 1700 : 3200;
  const add = (x, z, h, cell, k) => { const y = hgt(x, z); if (water != null && y < water + 0.25) return; const wide = WIDE.has(cell); trees.push({ x, z, y: y - 0.15, h, w: wide ? h : h / 2, cell, flip: R() < 0.5, c: C('#fff').lerp(tint, cell === 4 || cell === 5 ? 0.15 : 0.6).multiplyScalar(k) }); if (Math.abs(x) < 6 && z > -run - 6) trunks.push([x, z, h * (wide ? 0.024 : cell === 14 ? 0.03 : cell === 4 || cell === 5 ? 0.0095 : 0.0115), y + h * 0.9]); };
  for (let i = 0; i < 16000 && trees.length < want; i++) {
    const far = R() < 0.72, x = (R() * 2 - 1) * (far ? 210 : 60), z = far ? 40 - (run + 270) * R() : 12 - (run + 60) * R(), a = Math.abs(x), beyond = z < -run - 9;
    if (Math.hypot(x, z) < (wood ? 3.2 : 9) || (z > 6 && R() < 0.6)) continue; if (!beyond && a < clear + (wood ? 0 : 3 * noise(z / 6, 3, st.seed)) ) continue; if (beyond && scene === 'slope' && a < 10) continue; if (beyond && a < 9 && z > -run - 16) continue;
    const patch = fbm(x / 26, z / 26, st.seed + 4), dense = wood ? 0.2 : scene === 'meadow' ? 0.46 : L.rocky ? 0.5 : 0.44; if (patch < dense - smooth(50, 170, Math.max(a, -z - run)) * 0.16) continue;
    if (R() > (L.cover ?? 1)) continue;
    if (L.trees) { let k = R() * L.trees.reduce((q, t) => q + t[1], 0), kind = L.trees[0]; for (const t of L.trees) { kind = t; k -= t[1]; if (k <= 0) break; } const h = kind[2] + R() * (kind[3] - kind[2]); if (!beyond && a < (WIDE.has(kind[0]) ? h * 0.42 : 2)) continue; add(x, z, h, kind[0], 0.85 + R() * 0.35); continue; }
    const grove = fbm(x / 34 + 40, z / 34, st.seed + 6) < 0.3 + L.aspen * 0.45, u = R(), cell = grove ? (L.gold && R() < 0.85 ? 5 : 4) : wood && a < 30 ? (u < 0.4 ? 3 : u < 0.75 ? 6 : u < 0.95 ? 1 : 7) : u < 0.32 ? 0 : u < 0.62 ? 1 : u < 0.88 ? 2 : u < 0.96 ? 3 : 7;
    add(x, z, (cell === 3 || cell === 6 ? 13 : cell === 4 || cell === 5 ? 9.5 : 9) * (0.6 + R() * 0.75) * (L.rocky ? 0.85 : 1), cell, 0.82 + R() * 0.4);
  }
  if (trees.length) g.add(cards('trees', TREES(), trees, 0.012)); const k = run / 2 + 26, near = trees.filter(t => Math.abs(t.x) < k && Math.abs(t.z + run / 2) < k); if (near.length) g.add(treeShadows(near, toSun));

  // grass, flowers and brush, thickest close to you
  const an = getAnimal(st.animal), low = an.box.max.y < 0.5, plants = [], brush = L.brush ?? [scene === 'timber' ? 6 : L.gold || L.rocky ? 4 : 5], G3 = L.grasses ?? [0, 1, 2], blooms = L.bloom ?? (L.trees ? null : [7, 3]);
  for (let i = 0; i < 34000 && plants.length < 8500; i++) {
    if (R() > (L.growth ?? 1)) continue; const deep = R() ** 1.7, z = 7 - deep * (run + 26), wide = 5 + deep * 26 + 4, x = (R() * 2 - 1) * wide, r0 = Math.hypot(x, z); if (r0 < 1.9) continue; const y = hgt(x, z); if (water != null && y < water + 0.02) continue;
    const slope = Math.hypot(hgt(x + 0.5, z) - y, hgt(x, z + 0.5) - y) * 2, [r, d] = paint(x, y, z, slope); if (r > 0.5 + R() * 0.3 || d > (L.sand ? 1 : L.bare ? 0.45 : 0.35) + R() * (wood ? 0.9 : 0.4)) continue;
    const atTarget = Math.hypot(x, z + run) < 4.5, p = noise(x / 3, z / 3, st.seed + 3), q = R(), bloom = noise(x / 5, z / 5, st.seed + 8) > 0.6; let cell = p < 0.4 ? G3[0] : p < 0.7 ? G3[1] : G3[2], h = (0.3 + R() * 0.34) * (L.short ?? 1) * (L.tall ?? 1); if (blooms && bloom && !(L.trees && wood) && q < (scene === 'meadow' ? 0.5 : 0.22)) cell = q < 0.12 ? blooms[0] : blooms.at(-1);
    if (q > (L.brushy ?? 0.93) && noise(x / 6, z / 6, st.seed + 12) > (L.brush ? 0.45 : 0.6) && !atTarget && Math.abs(x) > 2.4) { cell = brush[Math.floor(R() * brush.length)]; h = (0.45 + R() * 0.8) * (L.short ?? 1); } if (wood && !L.trees && q < 0.3) { cell = 6; h = 0.4 + R() * 0.3; }
    if (atTarget) h = Math.min(h, low ? 0.09 + R() * 0.04 : 0.2 + R() * 0.08); if (z > -run && Math.abs(x) < 1.2) h = Math.min(h, 0.42); c.multiplyScalar(2.5).lerp(C('#e2e0cf'), 0.5); plants.push({ x, z, y: y - 0.03, h, w: h * (cell >= 4 && cell < 6 ? 1.15 : 1.35), cell, flip: R() < 0.5, c: c.clone().multiplyScalar(1 + R() * 0.22) });
  }
  const greens = cards('plants', PLANTS(), plants, 0.05); g.add(greens);

  // boulders
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), E = new THREE.Vector3(), F = new THREE.Euler(), many = L.boulders ?? (scene === 'cliff' || scene === 'canyon' || L.rocky ? 44 : 22);
  for (let v = 0; v < 2; v++) { const o = new THREE.InstancedMesh(rockGeo(st.seed % 50 + v * 7), rockMat(L.rock), many); let n = 0;
    for (let i = 0; i < 600 && n < many; i++) { const close = i < 60 && (scene === 'cliff' || scene === 'canyon'), x = (R() * 2 - 1) * (close ? 9 : 34), z = close ? -R() * 7 + 1 : 14 - (run + 40) * R(), s = (0.18 + R() ** 3 * 1.5) * (close ? 0.8 : 1); if (Math.abs(x) < 1.7 + s * 1.2 || Math.hypot(x, z) < 2.6 + s) continue; const y = hgt(x, z); if (y + s > 1.1 && Math.abs(x) < 4) continue; if (water != null && y < water - 0.5) continue;
      o.setMatrixAt(n++, M.compose(V.set(x, y + s * 0.12, z), Q.setFromEuler(F.set(R() * 6, R() * 6, R() * 6)), E.set(s, s * (0.6 + R() * 0.3), s))); }
    o.count = n; o.castShadow = o.receiveShadow = true; o.frustumCulled = false; g.add(o); }

  // things people put there: the shooting stake, a cone, and a chairlift over the ski runs
  const stake = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.7, 0.05), lam('#ff7a1a')); stake.position.set(-1.1, hgt(-1.1, -0.6) + 0.3, -0.6); const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.13, 0.42, 20), lam('#f4581c')); cone.position.set(1.5, hgt(1.5, -1.9) + 0.21, -1.9); const base = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.03, 0.34), lam('#e04e16')); base.position.set(1.5, hgt(1.5, -1.9) + 0.02, -1.9); g.add(stake, cone, base); for (const o of [stake, cone, base]) o.castShadow = true;
  if (scene === 'slope' && L.lift) {
    const X = -flip * 15, steel = lam('#8d959b'), dark = lam('#23272b'), tops = []; for (let z = 34; z > -run - 200; z -= 46) { const y = hgt(X, z), t = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 10.4, 12), steel); t.position.set(X, y + 5, z); const a = new THREE.Mesh(new THREE.BoxGeometry(5, 0.28, 0.3), steel); a.position.set(X, y + 10.2, z); g.add(t, a); tops.push([y + 10, z]); if (Math.abs(z) < run) t.castShadow = true; }
    const seats = [], cable = []; for (let i = 1; i < tops.length; i++) for (const s of [-2.3, 2.3]) { const [y0, z0] = tops[i - 1], [y1, z1] = tops[i], at = u => [X + s, y0 + (y1 - y0) * u - 6 * u * (1 - u) * 0.5, z0 + (z1 - z0) * u]; const cv = new THREE.CatmullRomCurve3([0, 0.25, 0.5, 0.75, 1].map(u => new THREE.Vector3(...at(u)))); cable.push(new THREE.Mesh(new THREE.TubeGeometry(cv, 8, 0.03, 4), dark)); for (const u of [0.22, 0.55, 0.88]) seats.push(at(u)); }
    g.add(...cable); const parts = [[0.05, 2, 0.05, 0, -1, 0], [1.7, 0.09, 0.5, 0, -2.1, 0.1], [1.7, 0.6, 0.07, 0, -1.8, 0.34]]; for (const [w, h, d, x, y, z] of parts) { const o = new THREE.InstancedMesh(new THREE.BoxGeometry(w, h, d).translate(x, y, z), dark, seats.length); seats.forEach((p, i) => o.setMatrixAt(i, M.makeTranslation(...p))); o.frustumCulled = false; g.add(o); }
  }
  if (wood) { const logs = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.22, 7, 12), rockMat('#7a6a58'), 7); for (let i = 0; i < 7; i++) { const x = (R() < 0.5 ? -1 : 1) * (5.5 + R() * 11), z = -4 - R() * run; logs.setMatrixAt(i, M.compose(V.set(x, hgt(x, z) + 0.2, z), Q.setFromEuler(F.set(Math.PI / 2, 0, R() * 1.2 - 0.6 + (Math.abs(x) > 9 ? 1 : 0))), E.set(1, 1, 1))); } logs.castShadow = logs.receiveShadow = true; logs.frustumCulled = false; g.add(logs); }

  const holder = new THREE.Group(), at = [0, st.rise - (an.sink ?? 0), -run];
  holder.add(an.group); an.group.traverse(o => { o.userData.keep = true; }); holder.position.set(...at); holder.rotation.y = st.yaw; holder.scale.x = st.left ? -1 : 1; g.add(holder);
  if (an.steel || st.animal === 'bomb') holder.rotation.y = 0;
  if (L.night) { // a rope light on the ground round the target, a warm lamp, and small markers up the lane
    const size = Math.max(0.9, (an.box.max.x - an.box.min.x) * 0.62), ring = Array.from({ length: 28 }, (_, i) => { const a = i / 28 * Math.PI * 2, x = Math.cos(a) * size * 1.05, z = -run + Math.sin(a) * size * 0.8; return new THREE.Vector3(x, hgt(x, z) + 0.05, z); });
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.1, 1) }), rope = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ring, true), 90, 0.022, 6, true), glow); g.add(rope);
    const lamp = new THREE.PointLight('#ffd6a0', 16 + size * 9, 26, 1.7); lamp.position.set(-flip * size * 0.7, st.rise + 0.7 + an.vital.y * 0.7, -run + size * 0.9 + 1.4); g.add(lamp);
    const n = Math.min(14, Math.floor(run / 5) * 2), o = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 2.2, 1) }), n); for (let i = 0; i < n; i++) { const x = (i % 2 ? 1 : -1) * 2.6, z = -4 - Math.floor(i / 2) * (run - 8) / Math.max(1, n / 2 - 1); o.setMatrixAt(i, M.makeTranslation(x, hgt(x, z) + 0.3, z)); } o.frustumCulled = false; g.add(o);
  }
  const cs = Math.cos(holder.rotation.y), sn = Math.sin(holder.rotation.y), m = holder.scale.x;   // m: -1 when the animal faces left
  const local = p => { const x = p[0] - at[0], z = p[2] - at[2]; return [(x * cs - z * sn) * m, p[1] - at[1], x * sn + z * cs]; };
  const world = p => [p[0] * m * cs + p[2] * sn + at[0], p[1] + at[1], -p[0] * m * sn + p[2] * cs + at[2]];
  const reach = Math.max(4, Math.hypot(an.box.max.x - an.box.min.x, an.box.max.y) + 0.5), target = world([an.vital.x, an.vital.y, an.vital.z ?? 0]), tall = an.box.max.y - an.box.min.y;
  return {
    group: g, kind: 'course', target, wind, thin() { greens.count = Math.floor(plants.length * 0.55); }, rise: st.rise, bg: L.haze, fog: [70, 900], animal: an, ground: hgt,
    looks: [Math.max(tall, an.box.max.x - an.box.min.x) * 1.25, an.vital.r8 * 8, an.vital.r8 * 3.6],   // how much the binoculars show, in metres
    hit(a, b) {
      const la = local(a), lb = local(b);
      if (Math.min(Math.hypot(...la), Math.hypot(...lb)) < reach) { const p = hitAnimal(an, la, lb); if (p) return { p: world(p), animal: { x: p[0], y: p[1] } }; }
      for (const [x, z, r, top] of trunks) if (b[1] < top && Math.hypot(b[0] - x, b[2] - z) < r) return { p: b, animal: null, tree: true };
      if (water != null && b[1] < water) return { p: b, animal: null, water: true };
      if (b[1] < hgt(b[0], b[2])) return { p: b, animal: null };
      if (b[2] < -(run + 200) || Math.abs(b[0]) > 200) return { p: b, animal: null, gone: true };
      return null;
    },
  };
}
