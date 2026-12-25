"""Cuts 360 degree photographs into the pictures the realistic courses use, and measures their light.
  python3 tools/bake-photos.py <folder with NAME.hdr at 16k from polyhaven.com (CC0)> [spot,spot]
Writes range/photo/SPOT.webp (all round), SPOT_b.webp (towards the target) and SPOT_c.webp (the lane), and range/spots.js.
Needs numpy, opencv-python-headless and Pillow."""
import cv2, json, math, os, re, sys
import numpy as np
from multiprocessing import Pool
from PIL import Image
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../range')
# photo, heading in degrees across the photo, and the ground along the lane: [yards, degrees above eye level]. ground: how bright. tufts: grass at the feet.
SPOTS = {
  'tx_pasture': dict(photo='rosendal_plains_1', az=272, name='Creek pasture', lane=[[4, -22], [8, -12], [15, -7], [30, -4.9], [50, -3.7], [85, -2.6]], min=20, max=80, tufts=1),
  'tx_hill': dict(photo='rosendal_mountain_midmorning', az=87, name='Up the hill', lane=[[4, -22], [8, -12], [20, -4], [40, 0.4], [60, 3], [85, 5.4]], min=20, max=80, tufts=1),
  'tx_creek': dict(photo='river_rocks', az=289, name='Creek bed', lane=[[3, -26], [8, -15], [16, -8.6], [24, -6.4], [40, -4.6]], min=20, max=25, tufts=0),
  'tx_tank': dict(photo='dry_cracked_lake', az=322, name='Dry stock tank', lane=[[4, -22], [10, -10], [30, -3.3], [60, -1.65], [90, -1.1]], min=22, max=85, tufts=0),
  'tx_drop': dict(photo='rosendal_plains_2', az=256, name='Off the hill', lane=[[4, -26], [15, -19], [30, -15], [45, -12], [60, -10], [90, -7.6]], min=42, max=85, tufts=1),
  'tx_path': dict(photo='lenong_3', az=151.5, name='Through the brush', lane=[[4, -22], [8, -12.5], [16, -7], [25, -4.6], [40, -2]], min=20, max=28, tufts=1),
  'tx_canyon': dict(photo='kiara_4_mid-morning', az=264, name='Across the canyon', lane=[[5, -30], [30, -19], [55, -14], [73, -11.5], [90, -9.8]], min=52, max=85, tufts=1),
  'tx_quarry': dict(photo='quarry_03', az=50, name='Caliche pit', lane=[[4, -22], [10, -10], [20, -4.8], [40, -1.9], [55, -0.9]], min=20, max=48, tufts=0, ground=0.38),
  'tx_flat': dict(photo='rosendal_mountain_midmorning', az=212, name='Edge of the hill', lane=[[4, -22], [10, -11], [20, -7], [35, -5.3], [45, -4.7]], min=20, max=40, tufts=1),
  'tx_ridge': dict(photo='rosendal_plains_2', az=78, name='The long hill', lane=[[4, -22], [8, -13], [20, -4.6], [40, -0.8], [60, 1.2], [90, 3.4]], min=25, max=85, tufts=1),
}
KEEP = 3.0   # brightest light a picture can hold; same number in photo.js
enc = lambda a: (np.clip(a / KEEP, 0, 1) ** (1 / 2.2) * 255 + 0.5).astype('uint8')
def one(job):   # every spot in one photo
    src, photo, keys = job; full = cv2.imread(f'{src}/{photo}.hdr', -1); out = {}; H, W = full.shape[:2]
    # light: the sun is what stands far above the sky round it
    sm = cv2.resize(full, (1024, 512), interpolation=cv2.INTER_AREA)[..., ::-1].astype('float64'); round4 = cv2.resize(full, (4096, 2048), interpolation=cv2.INTER_AREA)[..., ::-1]
    for k in keys:
        s = SPOTS[k]; cut = lambda az0, az1, up, down: np.take(full[int((90 - up) / 180 * H):int((90 - down) / 180 * H)], np.arange(round(az0 / 360 * W), round(az1 / 360 * W)), axis=1, mode='wrap')[..., ::-1].copy()
        el = np.radians(90 - (np.arange(512) + 0.5) / 512 * 180)[:, None]; az = np.radians((np.arange(1024) + 0.5) / 1024 * 360 - s['az'])[None]
        d = np.stack([np.sin(az) * np.cos(el), np.repeat(np.sin(el), 1024, 1), -np.cos(az) * np.cos(el)], -1); w = (np.cos(el) * (np.pi / 512) * (2 * np.pi / 1024))[..., None]; lum = sm @ [0.21, 0.72, 0.07]; above = np.repeat(el > 0, 1024, 1)
        top = np.unravel_index(np.argmax(np.where(above, lum, 0)), lum.shape); off = d @ d[top]; near = (off > math.cos(math.radians(6))) & above; sky = np.median(sm[(off > math.cos(math.radians(14))) & ~near & above], 0); extra = np.clip(sm - sky, 0, None) * near[..., None]
        sun = (extra * w).sum((0, 1)); sd = (d * extra.sum(-1, keepdims=True) * w).sum((0, 1)); sd /= np.linalg.norm(sd); rest = sm - extra; up = (rest * np.clip(d[..., 1:2], 0, None) * w).sum((0, 1)); down = (rest * np.clip(-d[..., 1:2], 0, None) * w).sum((0, 1))
        g = cut(s['az'] - 25, s['az'] + 25, -3, -20)[::8, ::8]; e = s.get('ground', 0.21) / np.median(g @ [0.21, 0.72, 0.07])
        far = [q for q in s['lane'] if q[0] >= s['min']][0][1]; feet = cut(s['az'] - 4, s['az'] + 4, far + 0.6, far - 1.6)[::4, ::4].reshape(-1, 3); r = lambda v: [round(float(x), 3) for x in v]
        out[k] = dict(name=s['name'], lane=s['lane'], min=s['min'], max=s['max'], tufts=s['tufts'], sun=r(sun * e), at=r(sd), up=r(up * e), down=r(down * e), tuft=r(np.percentile(feet, 60, axis=0) * e))
        a = np.roll(round4, round((0.5 - s['az'] / 360) * 4096), 1); size = []
        b = cv2.resize(cut(s['az'] - 55, s['az'] + 55, 24, -30), (2560, 1256), interpolation=cv2.INTER_AREA); c = cut(s['az'] - 22, s['az'] + 22, 10, -16)
        for n, im, q in (('', a, 82), ('_b', b, 85), ('_c', c, 86)): f = f'{ROOT}/photo/{k}{n}.webp'; Image.fromarray(enc(im * e)).save(f, quality=q, method=4); size.append(os.path.getsize(f) // 1024)
        print(k, size, 'KB', im.shape, 'sun', out[k]['sun'], 'at', out[k]['at'], 'sky', out[k]['up'], 'clipped', round(float((b * e > KEEP).mean()), 3), flush=True)
    return out
if __name__ == '__main__':
    src, only = sys.argv[1], sys.argv[2].split(',') if len(sys.argv) > 2 else list(SPOTS)
    p = f'{ROOT}/spots.js'; old = json.loads('{' + re.search(r'SPOTS = \{(.*)\n\};', open(p).read(), re.S)[1] + '}') if os.path.exists(p) else {}
    os.makedirs(f'{ROOT}/photo', exist_ok=True); jobs = {}
    for k in only: jobs.setdefault(SPOTS[k]['photo'], []).append(k)
    with Pool(3) as pool:
        for o in pool.imap_unordered(one, [(src, a, b) for a, b in jobs.items()], 1): old.update(o)
    order = [k for k in SPOTS if k in old]
    open(p, 'w').write('// Written by tools/bake-photos.py. Real places from 360 degree photographs (polyhaven.com, CC0).\n// lane: the ground towards the target, [yards, degrees above eye level]. sun, up, down: light in the photo. at: where the sun stands. tuft: colour of the grass.\nexport const SPOTS = {\n' + ',\n'.join(f'  "{k}": {json.dumps(old[k])}' for k in order) + '\n};\n')
