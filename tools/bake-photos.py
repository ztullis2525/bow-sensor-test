"""Cuts 360 degree photographs into the pictures the realistic courses use, and measures their light.
  python3 tools/bake-photos.py <folder with NAME.hdr at 16k from polyhaven.com (CC0)> [spot,spot]
Writes range/photo/SPOT.webp (all round) and SPOT_b.webp (towards the target), and range/spots.js.
  python3 tools/bake-photos.py <folder> [spot,spot] --lane <4xNomosWebPhoto_RealPLKSR.safetensors>
Writes SPOT_c.webp, the lane itself. The photographs hold 45 dots a degree and a phone shows about 120, so a picture enlarger
(by Philip Hofmann, CC-BY-4.0, huggingface.co/Phips) works out the fine detail. About a minute a spot.
Needs numpy, opencv-python-headless and Pillow; --lane also torch and spandrel."""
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
  # an even slope of so many degrees, up or down, can be given as grade= in place of the lane
  'spruce': dict(photo='immenstadter_horn', az=351, name='Spruce meadow', grade=2.5, min=15, max=45, tufts=1),
  'fence': dict(photo='immenstadter_horn', az=121, name='Along the fence', grade=0.4, min=15, max=32, tufts=1),
  'mist': dict(photo='misty_pines', az=36, name='Misty pines', grade=5, min=15, max=28, tufts=0),
  'mist2': dict(photo='misty_pines', az=321, name='Up through the pines', grade=6, min=15, max=30, tufts=0),
  'rocks': dict(photo='forest_slope', az=86, name='Path to the rocks', grade=7, min=15, max=22, tufts=0),
  'track': dict(photo='sunset_forest', az=241, name='Logging road', grade=-0.1, min=18, max=40, tufts=0),
  'knoll': dict(photo='autumn_hilly_field', az=322, name='The knoll', grade=5.2, min=20, max=90, tufts=1),
  'bank': dict(photo='blaubeuren_hillside', az=72, name='Up the bank', grade=11.5, min=15, max=38, tufts=1),
  'fall': dict(photo='autumn_hill_view', az=325, name='Fall hillside', lane=[[5, -20], [15, -12.5], [60, -9], [100, -6.5], [135, -4.8]], min=60, max=130, tufts=1),
  'pines': dict(photo='ehingen_hillside', az=115, name='The three pines', grade=-1.6, min=15, max=35, tufts=1),
  'peaks': dict(photo='champagne_castle_1', az=95, name='Below the peaks', grade=-5.3, min=30, max=95, tufts=1),
  'green': dict(photo='champagne_castle_1', az=314, name='Long green hill', grade=4.6, min=20, max=130, tufts=1),
  'valley': dict(photo='golden_gate_hills', az=245, name='Into the valley', grade=-3, min=40, max=150, tufts=1),
  'mesa': dict(photo='golden_gate_hills', az=300, name='Under the mesa', grade=-1.5, min=30, max=110, tufts=1),
  'alp': dict(photo='alps_field', az=212, name='Alpine meadow', grade=1.6, min=30, max=140, tufts=1),
  'ridge': dict(photo='pizzo_pernice', az=16, name='The summit ridge', lane=[[5, -19], [20, -7], [50, -1], [95, 3]], min=40, max=90, tufts=1),
  'saddle': dict(photo='pizzo_pernice', az=62, name='The saddle', grade=-1.6, min=30, max=60, tufts=1),
  'ice': dict(photo='lago_disola', az=225, name='Frozen lake', grade=0, min=40, max=110, tufts=0, ground=0.45),
  'rubble': dict(photo='waterbuck_trail', az=30, name='Broken ledges', lane=[[4, -22], [10, -11], [20, -4], [40, 1], [85, 5.5]], min=30, max=80, tufts=1),
  'shelf': dict(photo='waterbuck_trail', az=344, name='Below the pines', lane=[[4, -22], [15, -7], [40, -2.5], [95, 1]], min=30, max=90, tufts=1),
  'slab': dict(photo='fouriesburg_mountain_midday', az=302, name='Rock slabs', lane=[[4, -22], [20, -4.5], [50, 1], [110, 5]], min=25, max=100, tufts=1),
  'storm': dict(photo='fouriesburg_mountain_cloudy', az=322, name='Storm coming', lane=[[4, -22], [20, -5], [60, 0.8], [130, 4.6]], min=40, max=120, tufts=1),
  'snowbank': dict(photo='snowy_hillside_02', az=45, name='The snow slope', lane=[[4, -20], [10, -6], [25, 0], [60, 7], [105, 9.5]], min=30, max=100, tufts=0, ground=0.42),
  'snowhill': dict(photo='snowy_hillside_02', az=84, name='Across the snow', lane=[[4, -20], [10, -8], [25, -1.5], [60, 3.6], [95, 5.4]], min=30, max=90, tufts=0, ground=0.42),
  'clearing': dict(photo='snowy_hillside', az=346, name='Snowy clearing', grade=1.6, min=22, max=40, tufts=0, ground=0.45),
  'frost': dict(photo='horn-koppe_snow', az=121, name='Frosted timber', grade=-2.0, min=30, max=50, tufts=0, ground=0.5),
  'winter': dict(photo='passendorf_snow', az=292, name='White mesa', grade=-0.3, min=30, max=100, tufts=0, ground=0.5),
  'birch': dict(photo='birchwood', az=258, name='Winter evening', grade=0.2, min=25, max=80, tufts=0, ground=0.4),
  'whitewood': dict(photo='snowy_forest_path_01', az=143, name='Snowed-in road', grade=0.2, min=20, max=60, tufts=0, ground=0.5),
  'sand': dict(photo='goegap', az=290, name='Desert flat', grade=0.2, min=30, max=100, tufts=0, ground=0.34),
  'sand2': dict(photo='goegap', az=333, name='Foot of the rocks', grade=0.4, min=25, max=90, tufts=0, ground=0.34),
  'badland': dict(photo='klippad_sunrise_2', az=45, name='Badlands', grade=-3, min=40, max=100, tufts=0),
  'gold': dict(photo='syferfontein_18d_clear', az=32, name='Golden hill', grade=-1.5, min=4, max=28, tufts=1),
  'dam': dict(photo='aarfontein_broken_dam', az=135, name='Dry lake', grade=0, min=25, max=110, tufts=0, ground=0.34),
  'dam2': dict(photo='aarfontein_broken_dam', az=243, name='Lake bed', grade=0, min=4, max=110, tufts=0, ground=0.34),
  'bush': dict(photo='safari_sunset', az=88, name='Bushveld evening', grade=0, min=20, max=45, tufts=1, ground=0.17),
  'bush2': dict(photo='safari_sunset', az=222, name='Last light', grade=0, min=20, max=45, tufts=1, ground=0.17),
  'water': dict(photo='limpopo_golf_course', az=212, name='Across the water hole', lane=[[4, -22], [20, -8], [55, -4.2], [95, -2]], min=62, max=90, tufts=0),
  'veld': dict(photo='mpumalanga_veld', az=287, name='Tall dry grass', lane=[[4, -22], [20, -4.8], [50, -2.9]], min=20, max=45, tufts=1),
  'kopje': dict(photo='fish_eagle_hill', az=290, name='Red rocks', lane=[[4, -20], [10, -9], [20, -4], [32, -1]], min=15, max=20, tufts=0),
  'jungle': dict(photo='whipple_creek_regional_park_04', az=178, name='Jungle trail', grade=0.6, min=15, max=32, tufts=0),
  'jungle2': dict(photo='river_walk_1', az=142, name='Under the vines', grade=0.4, min=15, max=24, tufts=0),
  'jungle3': dict(photo='mossy_forest', az=268, name='Moss and fern', grade=0.8, min=15, max=24, tufts=0, ground=0.13),
  'marsh': dict(photo='near_the_river_01', az=100, name='River bottom', grade=0, min=20, max=75, tufts=1),
  'bayou': dict(photo='stream', az=78, name='Bayou edge', grade=0, min=15, max=35, tufts=1),
  'gum': dict(photo='gum_trees', az=215, name='Gum flat', grade=0.3, min=15, max=30, tufts=0, ground=0.13),
  'oak': dict(photo='epping_forest_01', az=88, name='Oak bottom', grade=-0.4, min=15, max=19, tufts=0),
  'grove': dict(photo='woods', az=239.5, name='The grove', grade=0.8, min=15, max=22, tufts=0, ground=0.15),
  'park': dict(photo='epping_forest_02', az=27, name='Oak meadow', grade=-0.5, min=18, max=35, tufts=1, ground=0.15),
  'golden': dict(photo='rolling_hills', az=104, name='Golden hills', grade=-1.8, min=25, max=60, tufts=1),
  'golden2': dict(photo='rolling_hills', az=272, name='Edge of the timber', grade=-1.8, min=20, max=55, tufts=1),
  'spring': dict(photo='hilly_terrain_01', az=322, name='Green rise', grade=-1, min=20, max=60, tufts=1),
  'beech': dict(photo='autumn_forest_04', az=262, name='Morning beeches', grade=-0.6, min=15, max=26, tufts=0),
  'redwood': dict(photo='muddy_autumn_forest', az=139, name='Red leaves', grade=0.8, min=15, max=20, tufts=0),
  'moon': dict(photo='rogland_moonlit_night', az=52, name='Moonlit flat', grade=0, min=20, max=60, tufts=0, ground=0.05, night=1),
  'moon2': dict(photo='rogland_moonlit_night', az=98, name='Under the boulders', grade=0, min=15, max=34, tufts=0, ground=0.05, night=1),
  'moon3': dict(photo='clarens_night_01', az=309, name='Hill by moonlight', grade=6, min=20, max=60, tufts=0, ground=0.045, night=1),
  'moon4': dict(photo='clarens_night_01', az=26, name='Night pasture', grade=2.4, min=20, max=60, tufts=0, ground=0.045, night=1),
  'moon5': dict(photo='moonlit_golf', az=100, name='Moonlit field', grade=0, min=20, max=60, tufts=0, ground=0.04, night=1),
}
for s in SPOTS.values():
    if 'grade' in s: s['lane'] = [[y, round(s['grade'] - math.degrees(math.atan(1.6 / (y * 0.9144))), 2)] for y in (4, 8, 15, 30, 60, 100, 150)]
LANE = (34, 20, 4096, 2400)   # degrees across and down, dots across and down; same numbers in photo.js
KEEP = 3.0   # brightest light a picture can hold; same number in photo.js
# most of the picture's range goes to the ground, not the sky, so fine grass survives compression; photo.js undoes this
enc = lambda a: ((np.clip(a, 0, KEEP) / (np.clip(a, 0, KEEP) + 0.4) * (KEEP + 0.4) / KEEP) ** (1 / 2.2) * 255 + 0.5).astype('uint8')
def middle(s):   # how high the middle of the lane picture is, so every target on this spot falls inside it
    el = lambda y: np.interp(y, *zip(*s['lane'])); return round(float(el(s['min']) + el(s['max'])) / 2 + 1, 1)
def sharpen(src, k, M):
    x = np.load(f'{src}/{k}.npy').astype('float32'); H, W = x.shape[:2]; raw = f'{src}/{k}_x4.npy'
    if not os.path.exists(raw):
        import torch
        t = torch.from_numpy((x / (x + 0.4)) ** (1 / 2.2)).permute(2, 0, 1)[None]; out = np.zeros((H * 4, W * 4, 3), 'uint8'); T, P = 320, 16
        for y in range(0, H, T):
            for z in range(0, W, T):
                y0, z0, y1, z1 = max(0, y - P), max(0, z - P), min(H, y + T + P), min(W, z + T + P); ye, ze = min(H, y + T), min(W, z + T)
                with torch.inference_mode(), torch.autocast('cpu', dtype=torch.bfloat16): o = M(t[:, :, y0:y1, z0:z1])[0].float().permute(1, 2, 0).numpy()
                out[y * 4:ye * 4, z * 4:ze * 4] = (np.clip(o[(y - y0) * 4:(ye - y0) * 4, (z - z0) * 4:(ze - z0) * 4], 0, 1) * 255 + 0.5).astype('uint8')
        np.save(raw, out)
    out = cv2.resize(np.load(raw), LANE[2:], interpolation=cv2.INTER_AREA).astype('float32') / 255; out = np.clip(out + (out - cv2.GaussianBlur(out, (0, 0), 2.2)) * 0.2, 0, 1)   # bring out the finest detail
    v = np.clip(out, 0, 0.993) ** 2.2; v = 0.4 * v / (1 - v)
    low = cv2.GaussianBlur(cv2.resize(v, (W, H), interpolation=cv2.INTER_AREA), (0, 0), 2.5); fix = np.clip((cv2.GaussianBlur(x, (0, 0), 2.5) + 0.004) / (low + 0.004), 0.5, 2)   # keep the photograph's own colours
    v *= cv2.resize(fix, LANE[2:], interpolation=cv2.INTER_LINEAR); f = f'{ROOT}/photo/{k}_c.webp'
    Image.fromarray(enc(v)).save(f, quality=84, method=4); print(k, x.shape, os.path.getsize(f) // 1024, 'KB', flush=True)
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
        g = cut(s['az'] - 25, s['az'] + 25, -3, -20)[::8, ::8]; e = s.get('ground', 0.21) / np.median(g @ [0.21, 0.72, 0.07]); mid = middle(s)
        r = lambda v: [round(float(x), 3) for x in v]
        out[k] = dict(name=s['name'], lane=s['lane'], min=s['min'], max=s['max'], tufts=s['tufts'], **({'night': 1} if s.get('night') else {}), sun=r(sun * e), at=r(sd), up=r(up * e), down=r(down * e), mid=mid)
        a = np.roll(round4, round((0.5 - s['az'] / 360) * 4096), 1); size = []
        b = cv2.resize(cut(s['az'] - 50, s['az'] + 50, 24, -26), (3696, 1848), interpolation=cv2.INTER_AREA)
        np.save(f'{src}/{k}.npy', (cut(s['az'] - LANE[0] / 2, s['az'] + LANE[0] / 2, mid + LANE[1] / 2, mid - LANE[1] / 2) * e).astype('float16'))
        for n, im, q in (('', a, 74), ('_b', b, 78)): f = f'{ROOT}/photo/{k}{n}.webp'; Image.fromarray(enc(im * e)).save(f, quality=q, method=4); size.append(os.path.getsize(f) // 1024)
        print(k, size, 'KB', im.shape, 'sun', out[k]['sun'], 'at', out[k]['at'], 'sky', out[k]['up'], 'clipped', round(float((b * e > KEEP).mean()), 3), flush=True)
    return out
if __name__ == '__main__':
    model = sys.argv.pop() if '--lane' in sys.argv else None; sys.argv = [a for a in sys.argv if a != '--lane']
    src, only = sys.argv[1], sys.argv[2].split(',') if len(sys.argv) > 2 else list(SPOTS)
    if model:
        from spandrel import ModelLoader
        M = ModelLoader('cpu').load_from_file(model).model.eval().to(memory_format=__import__('torch').channels_last)
        for k in only: sharpen(src, k, M)
        sys.exit()
    p = f'{ROOT}/spots.js'; old = json.loads('{' + re.search(r'SPOTS = \{(.*)\n\};', open(p).read(), re.S)[1] + '}') if os.path.exists(p) else {}
    os.makedirs(f'{ROOT}/photo', exist_ok=True); jobs = {}
    for k in only: jobs.setdefault(SPOTS[k]['photo'], []).append(k)
    with Pool(3) as pool:
        for o in pool.imap_unordered(one, [(src, a, b) for a, b in jobs.items()], 1): old.update(o)
    order = [k for k in SPOTS if k in old]
    open(p, 'w').write('// Written by tools/bake-photos.py. Real places from 360 degree photographs (polyhaven.com, CC0).\n// lane: the ground towards the target, [yards, degrees above eye level]. sun, up, down: light in the photo. at: where the sun stands. tuft: colour of the grass.\nexport const SPOTS = {\n' + ',\n'.join(f'  "{k}": {json.dumps(old[k])}' for k in order) + '\n};\n')
