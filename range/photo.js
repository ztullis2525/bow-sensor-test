// Stations set in a real place. The scenery is a 360 degree photograph; the target stands in it at its true distance and size,
// lit by the sun and sky measured from that same photograph, with its shadow and real grass at its feet.
// The archer never leaves the spot the photograph was taken from, so nothing about it can look flat or out of place.
import * as THREE from './vendor/three.min.js';
import { SPOTS } from './spots.js';
import { groundHeight, rng } from './core.js';
import { getAnimal, hitAnimal } from './animals.js';

const KEEP = 3, EYE = 1.6;   // KEEP: same number in tools/bake-photos.py
const files = {}, ready = {}, busy = {}, names = k => k === 'tufts' ? ['tufts'] : k.endsWith('_c') ? [k] : [k, `${k}_b`];
const wait = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('slow')), ms))]);
// the small files are kept; the big unpacked pictures only for the target in play and the next one
const file = n => files[n] ??= (async () => { for (let go = 0; go < 2; go++) try { const r = await wait(fetch(new URL(`./photo/${n}.webp`, import.meta.url)), 9000); if (r.ok) return await wait(r.blob(), 15000); } catch { /* try once more */ } delete files[n]; throw new Error(n); })();
const unpack = async n => createImageBitmap(await file(n), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
export const isSpot = k => k in SPOTS;
export const spotReady = k => !!ready[k] && !!ready.tufts;
// the sharp picture of the lane is the biggest file. It follows on its own, so a round never waits for it; small phones go without
const roomy = !(globalThis.navigator?.deviceMemory < 3);
export const download = k => Promise.all([...names(k), ...(roomy ? [`${k}_c`] : [])].map(file)).then(() => true, () => false);
const get = n => ready[n] ? Promise.resolve() : busy[n] ??= Promise.all(names(n).map(unpack)).then(l => { ready[n] = l; }, e => console.warn('photo', n, e.message)).finally(() => { delete busy[n]; });
const drop = n => { ready[n]?.forEach(b => b.close()); delete ready[n]; };
export const fetchSpot = async k => {
  await Promise.all([get('tufts'), get(k)]); if (roomy && ready[k]) get(`${k}_c`).then(() => sharpen?.(k));
  Object.keys(ready).filter(n => n !== 'tufts' && !n.startsWith(k) && !(inUse && n.startsWith(inUse))).forEach(drop);
};
let sharpen = null;
let inUse = null, sharp = 8; export const setSharp = n => { sharp = n; };
const texture = (im, wrap) => { const t = new THREE.Texture(im); t.flipY = false; t.premultiplyAlpha = false; t.anisotropy = sharp; t.minFilter = THREE.LinearMipmapLinearFilter; if (wrap) t.wrapS = THREE.RepeatWrapping; t.needsUpdate = true; return t; };

// what the photograph shows in a direction: all round, sharper towards the target, sharpest along the lane
const LOOKUP = `uniform sampler2D all, wide, lane; uniform float mid, sharp; varying vec3 vRay;
  float inside(vec2 p) { vec2 q = min(p, 1.0 - p); return smoothstep(0.0, 0.05, min(q.x, q.y)); }
  vec3 photo() { vec3 d = normalize(vRay); float az = degrees(atan(d.x, -d.z)), el = degrees(asin(clamp(d.y, -1.0, 1.0)));
    vec2 a = vec2(az / 360.0 + 0.5, (90.0 - el) / 180.0), b = vec2(az / 100.0 + 0.5, (24.0 - el) / 50.0), c = vec2(az / 34.0 + 0.5, (mid + 10.0 - el) / 20.0); float kb = inside(b), kc = inside(c) * sharp;
    vec2 dx = dFdx(a), dy = dFdy(a); dx.x -= floor(dx.x + 0.5); dy.x -= floor(dy.x + 0.5);
    vec3 v = kb < 1.0 ? textureGrad(all, a, dx, dy).rgb : vec3(0.0); vec3 vb = textureGrad(wide, b, dx * vec2(3.6, 3.6), dy * vec2(3.6, 3.6)).rgb; vec2 cx = dx * vec2(360.0 / 34.0, 9.0), cy = dy * vec2(360.0 / 34.0, 9.0);
    v = mix(v, vb, kb); if (kc > 0.0) { vec3 vc = textureGrad(lane, c, cx, cy).rgb;
      // closer than the photograph can go, as in the binoculars: ground looks alike at every size, so its own pattern, made small, gives the finest detail
      float near = 1.0 - smoothstep(0.10, 0.32, length(cy) * 2400.0); if (near > 0.0) { vec2 q = c * vec2(6.0, 5.0), f = abs(fract(q * 0.5) * 2.0 - 1.0) * vec2(0.5, 0.22) + vec2(0.25, 0.72); float fine = dot(textureGrad(lane, f, cx * 3.0, cy * 1.1).rgb, vec3(0.33)), soft = dot(textureLod(lane, f, 5.0).rgb, vec3(0.33)); vc *= mix(1.0, clamp(fine / max(soft, 0.02), 0.6, 1.5), near * 0.32 * (1.0 - smoothstep(0.75, 0.88, dot(vc, vec3(0.33))))); }
      v = mix(v, vc, kc); }
    v = pow(v, vec3(2.2)) * ${(KEEP / (KEEP + 0.4)).toFixed(5)}; return 0.4 * v / (1.0 - v); }`;
// the same in one step, for blades of grass, which overlap many times over
const QUICK = `vec3 quick() { vec3 d = normalize(vRay); vec3 v = textureLod(wide, vec2(degrees(atan(d.x, -d.z)) / 100.0 + 0.5, (24.0 - degrees(asin(d.y))) / 50.0), 0.0).rgb; v = pow(v, vec3(2.2)) * ${(KEEP / (KEEP + 0.4)).toFixed(5)}; return 0.4 * v / (1.0 - v); }`;
const RAY = `vRay = (modelMatrix * vec4(position, 1.0)).xyz - vec3(0.0, ${EYE}, 0.0);`, END = '#include <tonemapping_fragment>\n#include <colorspace_fragment>';

// under trees the camera opened up for the shade, and the sky between the leaves measures brighter than what really reaches the target
const dim = s => { const k = Math.min(1, 6 / s.up[1]); return k === 1 ? s : { ...s, up: s.up.map(v => v * k), down: s.down.map(v => v * k) }; };

export function makePhotoStation(st) {
  const k = inUse = st.look, spot = dim(SPOTS[k]), g = new THREE.Group(), R = rng(st.seed + st.yards), run = st.run, hgt = (x, z) => groundHeight(st, x, z), V = a => new THREE.Vector3(...a), col = a => new THREE.Color().setRGB(...a);
  const maps = ready[k].map((im, i) => texture(im, i === 0)), tuftMap = texture(ready.tufts[0]), an = getAnimal(st.animal), blank = new THREE.DataTexture(new Uint8Array(4), 1, 1), photo = { all: { value: maps[0] }, wide: { value: maps[1] }, lane: { value: blank }, mid: { value: spot.mid }, sharp: { value: 0 } }, time = { value: 0 }; let gone = false;
  const lane = () => { const im = ready[`${k}_c`]?.[0]; if (gone || !im || photo.sharp.value) return; const t = texture(im); maps.push(t); photo.lane.value = t; photo.sharp.value = 1; }; sharpen = n => n === k && lane(); lane();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 48, 24), new THREE.ShaderMaterial({ uniforms: photo, side: THREE.BackSide, depthWrite: false, vertexShader: `varying vec3 vRay; void main() { ${RAY} gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`, fragmentShader: `${LOOKUP}\nvoid main() { gl_FragColor = vec4(photo(), 1.0);\n${END} }` }));
  sky.position.y = EYE; sky.renderOrder = 10; sky.frustumCulled = false; g.add(sky); sky.material.addEventListener('dispose', () => { gone = true; maps.forEach(t => t.dispose()); blank.dispose(); tuftMap.dispose(); });

  // the target
  const long = an.box.max.x - an.box.min.x, tall = an.box.max.y - an.box.min.y;
  const holder = new THREE.Group(), at = [0, st.rise - (an.sink ?? 0) - (spot.tufts && tall > 0.6 ? 0.05 : 0), -run], flat = an.steel || st.animal === 'bomb'; holder.add(an.group); an.group.traverse(o => { o.userData.keep = true; });
  holder.position.set(...at); holder.rotation.y = flat ? 0 : st.yaw; holder.scale.x = st.left ? -1 : 1; g.add(holder);
  const reach = Math.max(4, Math.hypot(long, an.box.max.y) + 0.5), size = Math.max(long, tall);

  // the light in the photograph
  // (light that bounces about between grass, haze and animal is more than the sky alone gives)
  const dir = V(spot.at), SUN = 0.72, SKY = 1.75, sun = new THREE.DirectionalLight(col(spot.sun), SUN), mid = V([0, st.rise + tall / 2, -run]), s = sun.shadow; g.add(new THREE.HemisphereLight(col(spot.up).lerp(new THREE.Color(1, 1, 1).multiplyScalar(spot.up[1]), 0.4), col(spot.down), SKY), sun, sun.target);
  sun.target.position.copy(mid); sun.position.copy(mid).addScaledVector(dir, 40); sun.castShadow = true; s.mapSize.set(2048, 2048); const c = size * 0.75 + 0.4; Object.assign(s.camera, { left: -c, right: c, top: c, bottom: -c, near: 1, far: 90 }); s.camera.updateProjectionMatrix(); s.bias = -0.0004; s.normalBias = 0.015; s.radius = 3;

  // the ground round its feet: the same photograph again, darker where the target keeps the sun off
  const cast = Math.min(6, tall * Math.hypot(dir.x, dir.z) / Math.max(0.2, dir.y)), w = Math.max(spot.night ? 3.2 : 0, size * 0.8 + cast + 0.8), geo = new THREE.PlaneGeometry(w * 2, w * 2, 40, 40).rotateX(-Math.PI / 2).translate(0, 0, -run), p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, hgt(p.getX(i), p.getZ(i)) + 0.01);
  const shade = spot.up.map((u, i) => Math.max(spot.tufts ? 0.78 : 0.3, u * SKY / (u * SKY + spot.sun[i] * SUN * Math.max(0.05, dir.y)))), cs = Math.cos(holder.rotation.y), sn = Math.sin(holder.rotation.y);
  const inPhoto = (m, more, pixel) => { m.fog = false; m.onBeforeCompile = q => { Object.assign(q.uniforms, photo, more, { shade: { value: V(shade) }, feet: { value: V([0, -run, size * 0.9 + 0.8]) } }); q.vertexShader = q.vertexShader.replace('void main() {', `varying vec3 vRay; varying vec3 vAt; ${pixel.vary ?? ''} ${pixel.head ?? ''} void main() { ${RAY} vAt = (modelMatrix * vec4(position, 1.0)).xyz; ${pixel.set ?? ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${pixel.move ?? ''}`); q.fragmentShader = q.fragmentShader.replace('void main() {', `${LOOKUP}\nuniform vec3 shade, feet; varying vec3 vAt; ${pixel.vary ?? ''} ${pixel.use ?? ''}\nvoid main() {`).replace(/gl_FragColor = vec4\(\s*color,[^;]*;/, `vec3 light = mix(shade, vec3(1.0), max(getShadowMask(), smoothstep(0.35, 1.0, length(vAt.xz - feet.xy) / feet.z))); ${pixel.main}`); }; m.customProgramCacheKey = () => pixel.main; return m; };
  const land = new THREE.Mesh(geo, inPhoto(new THREE.ShadowMaterial({ transparent: false }), { foot: { value: new THREE.Vector4(-cs, sn, long * 0.42, size * 0.2) }, centre: { value: V([0, 0, -run]) } }, { use: 'uniform vec4 foot; uniform vec3 centre;', main: `vec2 o = vAt.xz - centre.xz; o = vec2(dot(o, foot.xy), dot(o, vec2(foot.y, -foot.x))) / foot.zw; gl_FragColor = vec4(photo() * light * (1.0 - ${spot.tufts ? '0.25' : '0.42'} * exp(-dot(o, o)))${spot.night ? ` * (1.0 + vec3(7.0, 4.6, 2.4) * pow(max(0.0, 1.0 - length(vAt.xz - centre.xz) / ${(w * 0.98).toFixed(2)}), 1.6))` : ''}, 1.0);` }));
  land.receiveShadow = true; land.renderOrder = 9; g.add(land);

  if (spot.night) { // a rope light on the ground round the target, a warm lamp, and small markers up the lane
    const a0 = Math.max(0.9, long * 0.62), bulb = (r, G, b) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, G, b), fog: false }), ring = Array.from({ length: 28 }, (_, i) => { const a = i / 28 * Math.PI * 2, x = Math.cos(a) * a0 * 1.05, z = -run + Math.sin(a) * a0 * 0.8; return new THREE.Vector3(x, hgt(x, z) + 0.05, z); });
    const rope = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ring, true), 90, 0.022, 6, true), bulb(3, 2.1, 1)); rope.renderOrder = 12; g.add(rope);
    const lamp = new THREE.PointLight('#ffd6a0', 16 + a0 * 9, 26, 1.7); lamp.position.set(-a0 * 0.7, st.rise + 0.7 + an.vital.y * 0.7, -run + a0 * 0.9 + 1.4); g.add(lamp);
    const n = Math.min(14, Math.floor(run / 5) * 2), o = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 8, 6), bulb(0.5, 2.2, 1), n), M = new THREE.Matrix4(); for (let i = 0; i < n; i++) { const x = (i % 2 ? 1 : -1) * 2.6, z = -4 - Math.floor(i / 2) * (run - 8) / Math.max(1, n / 2 - 1); o.setMatrixAt(i, M.makeTranslation(x, hgt(x, z) + 0.3, z)); } o.frustumCulled = false; o.renderOrder = 12; g.add(o);
  }

  // grass over its feet, in the colours the photograph has right there
  if (spot.tufts) {
    const n = 40 + Math.round(long * 60), more = Math.round(520 * Math.min(1, run / 32)), pos = [], uv = [], idx = [], low = tall < 0.6, face = new THREE.Vector3(run, 0, 0).normalize();
    const list = Array.from({ length: n }, (_, i) => { const u = (R() - 0.5) * long * 1.3, v = (R() ** 1.4 - 0.28) * (0.35 + size * 0.22) * (1 + R() ** 3 * 2.5); return { thin: Math.min(1, 1.25 - Math.max(0, v) * 0.5), x: u * cs + v * 0.2, z: -run - u * sn + v, h: (low ? 0.1 : 0.27) * (0.7 + R() * 0.8), cell: [0, 4, 2, 3, 4, 4, 5, 7][i % 8] }; });
    // and scattered round about, thinning out, so there is something real and moving near the target
    for (let i = 0; i < more; i++) { const a = R() * 6.283, q = size * 0.6 + R() ** 0.7 * 9, x = Math.cos(a) * q, z = -run + Math.sin(a) * q * 1.3; const front = Math.abs(x) < size * 0.9 && z > -run; list.push({ x, z, h: (front ? (low ? 0.05 : 0.13) : low ? 0.16 : 0.3) * (0.6 + R() * 0.9), cell: Math.floor(R() * 8), thin: 1 - q / 11 }); }
    list.sort((a, b) => a.z - b.z);
    for (const t of list) { const y = hgt(t.x, t.z) - t.h * 0.05, o = pos.length / 3, f = R() < 0.5, cu = t.cell % 4 / 4, cv = (t.cell >> 2) / 2; for (const [a, b] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) { pos.push(t.x + face.x * a * t.h, y + b * t.h, t.z); uv.push(cu + ((f ? -a : a) * 0.98 + 0.5) / 4, cv + (0.985 - b * 0.97) / 2); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); }
    const q = new THREE.BufferGeometry(); q.setAttribute('sway', new THREE.Float32BufferAttribute(list.flatMap(t => [0, 0, 1, 1].flatMap(b => [b * t.h * 0.16, t.x * 0.7 + t.z * 0.4, t.thin ?? 1])), 3)); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); q.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); q.setIndex(idx);
    const blades = new THREE.Mesh(q, inPhoto(new THREE.ShadowMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false }), { tufts: { value: tuftMap }, time }, { vary: 'varying vec2 vTuft; varying float vThin;', head: 'attribute vec3 sway; uniform float time;', move: 'transformed.x += sway.x * (sin(time * 1.7 + sway.y) + 0.6 * sin(time * 3.9 + sway.y * 2.3));', set: 'vTuft = uv; vThin = sway.z;', use: `uniform sampler2D tufts; ${QUICK}`, main: 'vec4 t = texture2D(tufts, vTuft); if (t.a * vThin < 0.02) discard; gl_FragColor = vec4(quick() * mix(light, vec3(1.0), 0.35) * (0.2 + 1.7 * t.r), min(1.0, t.a * 2.2) * vThin);' }));
    blades.receiveShadow = true; blades.renderOrder = 11; blades.frustumCulled = false; g.add(blades);
  }

  const m = holder.scale.x, local = q => { const x = q[0] - at[0], z = q[2] - at[2]; return [(x * cs - z * sn) * m, q[1] - at[1], x * sn + z * cs]; }, world = q => [q[0] * m * cs + q[2] * sn + at[0], q[1] + at[1], -q[0] * m * sn + q[2] * cs + at[2]];
  return {
    group: g, kind: 'course', wind: time, target: world([an.vital.x, an.vital.y, an.vital.z ?? 0]), rise: st.rise, bg: '#9fb4c8', animal: an, ground: hgt, looks: [Math.max(tall, long) * 1.25, an.vital.r8 * 8, an.vital.r8 * 3.6],
    hit(a, b) {
      const la = local(a), lb = local(b); if (Math.min(Math.hypot(...la), Math.hypot(...lb)) < reach) { const q = hitAnimal(an, la, lb); if (q) return { p: world(q), animal: { x: q[0], y: q[1] } }; }
      if (b[1] < hgt(b[0], b[2])) return { p: b, animal: null };
      return b[2] < -(run + 200) || Math.abs(b[0]) > 200 ? { p: b, animal: null, gone: true } : null;
    },
  };
}
