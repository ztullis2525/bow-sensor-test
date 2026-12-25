"""Renders the bow sight as real materials in real daylight, in layers the app puts together (see drawSight in range/sight.js).
  python tools/bake-sight.py <outdoor .hdr> <out folder> [samples] [layer,layer]     needs bpy (Blender as a module)
One unit is the inside radius of the housing. The eye is 34 units back, as at full draw. Colored parts are rendered white and tinted by the app."""
import bpy, math, sys, os
from mathutils import Vector
HDR, OUT = sys.argv[1], sys.argv[2]; N = int(sys.argv[3]) if len(sys.argv) > 3 else 64; ONLY = sys.argv[4].split(',') if len(sys.argv) > 4 else None
WALL = {'slim': 0.055, 'hunter': 0.10, 'target': 0.075}; VY, VH = -0.82, 0.115; VIEW = 1.4   # pictures reach 1.4 radii from the middle
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene

def mat(name, color, rough, metal=0.0, coat=0.0, trans=0.0, ior=1.45, emit=0.0, bump=None, sub=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; b = t.nodes['Principled BSDF']; i = b.inputs
    i['Base Color'].default_value = (*color, 1); i['Roughness'].default_value = rough; i['Metallic'].default_value = metal; i['Coat Weight'].default_value = coat; i['Coat Roughness'].default_value = 0.06; i['Transmission Weight'].default_value = trans; i['IOR'].default_value = ior; i['Subsurface Weight'].default_value = sub; i['Subsurface Radius'].default_value = (.03, .03, .03)
    if emit: i['Emission Color'].default_value = (*color, 1); i['Emission Strength'].default_value = emit
    if bump:
        kind, scale, size = bump; co = t.nodes.new('ShaderNodeTexCoord'); bp = t.nodes.new('ShaderNodeBump'); bp.inputs['Distance'].default_value = size; bp.inputs['Strength'].default_value = 0.6
        if kind == 'turned':   # fine rings left by the lathe
            g = t.nodes.new('ShaderNodeVectorMath'); g.operation = 'LENGTH'; s = t.nodes.new('ShaderNodeSeparateXYZ'); c = t.nodes.new('ShaderNodeCombineXYZ'); t.links.new(co.outputs['Object'], s.inputs[0]); t.links.new(s.outputs[0], c.inputs[0]); t.links.new(s.outputs[1], c.inputs[1]); t.links.new(c.outputs[0], g.inputs[0])
            n = t.nodes.new('ShaderNodeTexNoise'); n.noise_dimensions = '1D'; n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = 4; t.links.new(g.outputs['Value'], n.inputs['W'])
        else: n = t.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = 5; t.links.new(co.outputs['Object'], n.inputs['Vector'])
        t.links.new(n.outputs[0], bp.inputs['Height']); t.links.new(bp.outputs[0], i['Normal'])
        r = t.nodes.new('ShaderNodeMapRange'); r.inputs['To Min'].default_value = rough * 0.8; r.inputs['To Max'].default_value = min(1, rough * 1.3); t.links.new(n.outputs[0], r.inputs[0]); t.links.new(r.outputs[0], i['Roughness'])
    return m
black = mat('anodised', (.066, .068, .073), .36, 1, coat=.25, bump=('turned', 160, .004)); bead = mat('blasted', (.056, .058, .062), .46, 1, coat=.15, bump=('noise', 420, .0014)); dark = mat('bore', (.010, .010, .011), .75, 0, bump=('noise', 200, .001)); steel = mat('steel', (.33, .33, .34), .28, 1); paint = mat('marks', (.75, .75, .72), .6)
glow = mat('ring', (.86, .86, .86), .33, 0, coat=.6, emit=.05, sub=.3); fiber = mat('fiber', (.88, .88, .88), .15, 0, coat=1, emit=.05); glass = mat('glass', (1, 1, 1), .0, 0, trans=1, ior=1.49); fluid = mat('fluid', (.50, .90, .015), .05, 0, coat=1, emit=.22); ink = mat('ink', (.004, .004, .004), .4)

def add(name, verts, faces, m, smooth=True, bevel=0):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update(); o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); me.materials.append(m)
    if smooth: me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    if bevel: b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 3; b.limit_method = 'ANGLE'; b.harden_normals = True
    return o
def lathe(name, prof, m, n=360, at=(0, 0)):   # prof: closed outline of (radius, z), z towards the eye
    k = len(prof); v = [(at[0] + r * math.cos(a), at[1] + r * math.sin(a), z) for i in range(n) for a in [i / n * 2 * math.pi] for r, z in prof]
    f = [(i * k + j, i * k + (j + 1) % k, (i + 1) % n * k + (j + 1) % k, (i + 1) % n * k + j) for i in range(n) for j in range(k)]; o = add(name, v, f, m)
    e = o.modifiers.new('e', 'EDGE_SPLIT'); e.split_angle = math.radians(24); return o
def box(name, x0, x1, y0, y1, z0, z1, m, bevel=.01): return add(name, [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], m, False, bevel)
def rod(name, x0, x1, y, z, r, m, n=48, dome=True):   # along x, with rounded ends
    p = [(x0, 0)] + ([(x0 + r * .6 * (1 - math.cos(q * .314)), r * math.sin(q * .314)) for q in range(1, 6)] if dome else [(x0, r)]); p += [(x0 + x1 - a, b) for a, b in reversed(p)]
    v = [(a, y + b * math.cos(t), z + b * math.sin(t)) for a, b in p for t in [i / n * 2 * math.pi for i in range(n)]]; return add(name, v, [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(len(p) - 1) for j in range(n)], m)
def screw(x, y, z, r):   # a socket screw: round head with a six sided hole
    a = lathe('head', [(r * .52, z - .01), (r * .9, z), (r, z - r * .15), (r, z - .06), (r * .52, z - .06)], steel_dark, 48, (x, y)); h = lathe('hole', [(0.0001, z - r * .55), (r * .54, z - r * .55), (r * .54, z - .012), (r * .5, z - .012)], ink, 6, (x, y)); return [a, h]
steel_dark = mat('screw', (.16, .16, .17), .3, 1)

layers = {}
for k, w in WALL.items():
    o = 1 + w; c = .012; p = [(1.036, -.02), (1.040, -.004), (1.040 + (o - 1.04) * .35, .006), (1.040 + (o - 1.04) * .7, .002), (o - .006, -.010), (o, -.03), (o, -.62), (o - c, -.64), (1.0, -.64), (.992, -.6), (.992, -.1), (1.036, -.05)]
    if k == 'hunter': p = [(1.036, -.02), (1.044, 0), (1.048, -.004), (1.050, -.022), (1.086, -.022), (1.088, -.004), (1.091, -.001), (1.095, -.005), (1.10, -.02)] + p[6:]
    if k == 'target': p = [(1.036, -.02), (1.040, 0), (1.050, 0), (1.053, -.012), (1.057, -.012), (1.060, 0), (1.067, -.003), (1.075, -.02)] + p[6:]
    parts = [lathe('housing', p, black), lathe('bore', [(.991, -.05), (1.0, -.05), (1.0, -.635), (.988, -.63)], dark)]
    parts += [box('arm', o - .02, 2.2, -.115, .115, -.42, -.10, bead, .014), box('slot', o + .10, 2.0, -.02, .02, -.101, -.097, ink, .001)] + screw(o + .07, .07, -.07, .03) + screw(o + .07, -.07, -.07, .03)
    if k == 'hunter':
        for a in (20, 158, 340, 202): parts += screw(math.cos(math.radians(a)) * 1.068, math.sin(math.radians(a)) * 1.068, .0, .017)
    layers['body_' + k] = parts
layers['ring'] = [lathe('ring', [(1.0, -.06), (.999, .004), (1.003, .014), (1.010, .021), (1.018, .024), (1.026, .021), (1.033, .014), (1.037, .004), (1.036, -.06)], glow)]
coil = []
for q in range(4):   # the fiber lies in the groove round the top of the housing
    R = 1.0547 + q * .0088; n = 220; a0, a1 = math.radians(36 - q * .6), math.radians(144 + q * .6); r = .0040; v = []; f = []
    for i in range(n + 1):
        a = a0 + (a1 - a0) * i / n; dip = -.02 * max(0, 1 - min(i, n - i) / 6)
        v += [((R + r * math.cos(t)) * math.cos(a), (R + r * math.cos(t)) * math.sin(a), -.016 + dip + r * math.sin(t)) for t in [j / 12 * 2 * math.pi for j in range(12)]]
        if i: f += [((i - 1) * 12 + j, (i - 1) * 12 + (j + 1) % 12, i * 12 + (j + 1) % 12, i * 12 + j) for j in range(12)]
    coil.append(add('fiber', v, f, fiber))
layers['coil'] = coil
# the level: a glass vial of dyed fluid lying in a milled seat across the bottom of the housing
half = math.sqrt(1 - (VY + VH / 2) ** 2); chord = lambda y: math.sqrt(max(0, .992 ** 2 - y * y))
def seat(y0, y1, z0, z1, m, name, bevel=0):
    ys = [y0 + (y1 - y0) * i / 24 for i in range(25)]; v = [(s * chord(y), y, z) for y in ys for s, z in ((-1, z0), (1, z0), (1, z1), (-1, z1))]
    f = [(i * 4 + a, i * 4 + (a + 1) % 4, i * 4 + 4 + (a + 1) % 4, i * 4 + 4 + a) for i in range(24) for a in range(4)] + [(3, 2, 1, 0), (96, 97, 98, 99)]; return add(name, v, f, m, False, bevel)
lv = [seat(-.991, VY - VH / 2 - .004, -.34, -.03, bead, 'seat', .006), seat(VY + VH / 2 + .003, VY + VH / 2 + .026, -.34, -.03, bead, 'lip', .006), seat(VY - VH / 2 - .01, VY + VH / 2 + .01, -.34, -.22, dark, 'back')]
e = half + .14;   # its ends run into the wall; the app trims it to the circle
lv += [rod('fluid', -e, e, VY, -.10, VH * .39, fluid), rod('vial', -e - .012, e + .012, VY, -.10, VH * .5, glass)]
lv += [lathe('line', [(VH * .505, -.003), (VH * .515, -.003), (VH * .515, .003), (VH * .505, .003)], ink, 64) for _ in (0, 1)]
for o, x in zip(lv[-2:], (-VH * 1.12, VH * 1.12)): o.rotation_euler = (0, math.pi / 2, 0); o.location = (x, VY, -.10); o.scale = (1, 1, 2.0)
layers['level'] = lv
# pins, for a .019 fiber: the app moves and thins them. tip at the middle of the picture
T = .019 / 1.75
def post(prof, m):   # flat blade with softened edges: (y, half width, half depth)
    n = 24; v = [(w * math.copysign(abs(math.cos(t)) ** .5, math.cos(t)), y, -.25 + d * math.copysign(abs(math.sin(t)) ** .5, math.sin(t))) for y, w, d in prof for t in [j / n * 2 * math.pi for j in range(n)]]
    return add('post', v, [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(len(prof) - 1) for j in range(n)] + [tuple(range(n))[::-1]], m)
# thin blades of the same black metal as the housing. The fiber runs inside, out of sight, and only its end shows, drawn by the app
pin = mat('pin', (.026, .027, .029), .42, 1, coat=.1, bump=('noise', 420, .0010))
cap = [(T * 1.42 * math.sin(q * .314), T * 1.42 * math.cos(q * .314)) for q in range(1, 6)]   # a round sleeve about the fiber's end
layers['post'] = [post([(y, w, T * 1.3) for w, y in cap] + [(-T * 1.2, T * 1.3, T * 1.4), (-.05, T * 1.02, T * 2), (-.5, T * 1.25, T * 3), (-.62, T * 1.9, T * 4), (-1.38, T * 2.2, T * 5)], pin)]
a = post([(y, w, T * 1.3) for w, y in cap] + [(-T * 1.2, T * 1.3, T * 1.4), (-.05, T * 1.02, T * 1.6), (-.55, T * 1.15, T * 2.2), (-.68, T * 1.7, T * 3), (-1.1, T * 1.7, T * 3)], pin); a.rotation_euler = (0, 0, math.pi / 2); layers['arm'] = [a]

# Glide 1 and Glide 2: slider sights with a cartridge inside the scope that carries the pins. Its opening is a circle with flat sides
def cart(name, r, right, low, m, wall):   # right, low: where the flat sides are
    n = 480; rows = [(None, -.42), (.055, -.42), (.012, -.445), (0, -.50), (0, -.74), (.03, -.76), (None, -.76)]; v = []
    for i in range(n):
        a = i / n * 2 * math.pi; q = [1 / r, max(0, math.cos(a)) / right, max(0, -math.sin(a)) / low]; h = sum(k ** 18 for k in q) ** (-1 / 18)
        for d, z in rows: R = wall if d is None else min(wall, h + d); v.append((R * math.cos(a), R * math.sin(a), z))
    k = len(rows); f = [(i * k + j, (i + 1) % n * k + j, (i + 1) % n * k + j + 1, i * k + j + 1) for i in range(n) for j in range(k - 1)]
    o = add(name, v, f, m); e = o.modifiers.new('e', 'EDGE_SPLIT'); e.split_angle = math.radians(35); return o
poly = mat('polymer', (.0085, .0088, .0095), .55, 0, coat=.02, bump=('noise', 150, .0022)); poly.node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value = .16; far = 9
def block(y0, y1, w): return box('clamp', -w, w, y0, y1, -.60, .03, poly, .035)
o1, o2 = 1.13, 1.18
layers['body_glide1'] = [lathe('housing', [(1.046, -.03), (1.050, .004), (1.062, .016), (1.10, .016), (1.122, .004), (o1, -.03), (o1, -.9), (1.0, -.9), (1.0, -.05), (1.046, -.05)], poly), lathe('bore', [(.999, -.05), (1.0, -.05), (1.0, -.88), (.985, -.88)], dark), block(1.075, 1.20, .43), block(-1.20, -1.075, .43), box('arm', o1 - .02, 2.2, -.20, .20, -.55, -.16, bead, .03)] + screw(1.24, .10, -.13, .036) + screw(1.24, -.10, -.13, .036)
layers['body_glide2'] = [lathe('housing', [(1.02, -.10), (1.17, -.10), (1.20, -.13), (1.20, -.9), (1.0, -.9), (1.0, -.12)], poly), lathe('bore', [(.999, -.10), (1.0, -.10), (1.0, -.88), (.985, -.88)], dark), box('arm', 1.17, 2.2, -.22, .22, -.60, -.22, bead, .03)] + screw(1.30, .12, -.19, .036) + screw(1.30, -.12, -.19, .036)
layers['ring_glide1'] = [lathe('ring', [(1.0, -.08), (1.0, .002), (1.006, .012), (1.024, .015), (1.042, .012), (1.047, .002), (1.047, -.08)], glow)]
layers['ring_glide2'] = [lathe('ring', [(1.0, -.12), (1.0, .0), (1.020, .030), (1.034, .040), (1.130, .040), (1.150, .032), (o2, -.004), (o2, -.12)], glow)]
layers['cart_glide1'] = [cart('cart', .885, .68, .705, poly, .999), post([(-.612 + y * .8, w * .8, T) for w, y in cap] + [(-.63, T * .9, T), (-.675, T * .9, T), (-.70, T * 2.6, T * 2), (-.76, T * 3.6, T * 2)], poly)]
layers['cart_glide2h'] = [cart('cart', .875, .645, far, poly, .999)]; layers['cart_glide2v'] = [cart('cart', .875, far, .63, poly, .999)]
clear = mat('spirit', (.20, .80, .03), .04, 0, coat=1, emit=.30)
g = [seat(-.991, VY - VH / 2 - .004, -.34, -.03, poly, 'seat', .006), seat(VY + VH / 2 + .003, VY + VH / 2 + .020, -.34, -.03, poly, 'lip', .005), seat(VY - VH / 2 - .01, VY + VH / 2 + .01, -.34, -.22, paint, 'back'), rod('fluid', -e, e, VY, -.10, VH * .39, clear), rod('vial', -e - .012, e + .012, VY, -.10, VH * .5, glass)]
for x in (-VH * 1.12, VH * 1.12): q = lathe('line', [(VH * .505, -.003), (VH * .515, -.003), (VH * .515, .003), (VH * .505, .003)], ink, 64); q.rotation_euler = (0, math.pi / 2, 0); q.location = (x, VY, -.10); q.scale = (1, 1, 2.0); g.append(q)
layers['level_glide'] = g
layers['post_glide'] = [post([(T * 1.75, T * 2.7, T * 2.0), (T * 1.45, T * 2.95, T * 2.4), (-.05, T * 2.95, T * 2.6), (-1.38, T * 2.95, T * 5)], pin)]   # the upright of these is one straight blade
a = post([(y, w, T * 1.3) for w, y in cap] + [(-T * 1.2, T * 1.25, T * 1.4), (-.05, T * 1.0, T * 1.6), (-.36, T * 1.45, T * 2.2), (-.42, T * 2.3, T * 3), (-.60, T * 2.5, T * 3), (-.64, T * 3.6, T * 3), (-1.1, T * 3.6, T * 3)], pin); a.rotation_euler = (0, 0, math.pi / 2); layers['arm_glide'] = [a]

# Boonie: a round, straight bore behind a wide flat ring that the app paints in stripes, with a knurled black rim and a short, thick level
BY, BH = -.735, .265; rim = lathe('rim', [(1.34, -.05), (1.34, .012), (1.350, .020), (1.375, .020), (1.392, .006), (1.392, -.07), (1.378, -.085), (1.0, -.10), (1.0, -.05)], black, 480)
for i, q in enumerate(rim.data.vertices):
    if q.co.z < .01 and q.co.xy.length > 1.38 and (i // 9) % 4 < 2: q.co.x *= .9925; q.co.y *= .9925
layers['body_boonie'] = [rim, lathe('bore', [(1.0, -.02), (1.0, -1.55), (1.06, -1.56), (1.06, -.06)], black), box('arm', 1.2, 2.2, -.2, .2, -.75, -.35, bead, .03)]
layers['ring_boonie'] = [lathe('ring', [(1.022, -.05), (1.022, .010), (1.026, .014), (1.334, .014), (1.338, .010), (1.338, -.05)], glow), lathe('lip', [(1.0, -.05), (1.0, .012), (1.006, .019), (1.016, .019), (1.022, .012), (1.022, -.05)], black)]
pale = mat('pale spirit', (.62, .86, .10), .04, 0, coat=1, emit=.20)
b = [rod('fluid', -.43, .43, BY, -.30, BH * .40, pale), rod('vial', -.52, .52, BY, -.30, BH * .5, glass), rod('plug', -.50, -.435, BY, -.30, BH * .42, paint, dome=False), rod('plug', .435, .50, BY, -.30, BH * .42, paint, dome=False), seat(-.991, BY - BH * .30, -.62, -.36, black, 'cradle', .008), box('back', -.49, .49, BY - BH * .38, BY + BH * .40, -.52, -.46, paint, .01)]
for x, wide in ((-.215, 1.8), (.215, 1.8), (-.315, 1.0), (.315, 1.0)): q = lathe('line', [(BH * .503, -.003), (BH * .510, -.003), (BH * .510, .003), (BH * .503, .003)], ink, 64); q.rotation_euler = (0, math.pi / 2, 0); q.location = (x, BY, -.30); q.scale = (1, 1, wide); b.append(q)
layers['level_boonie'] = b
layers['post_boonie'] = [post([(T * 1.75, T * 1.5, T * 1.6), (T * 1.35, T * 2.1, T * 2.4), (-.03, T * 2.3, T * 2.6), (-.45, T * 2.5, T * 4), (-.62, T * 3.4, T * 5), (-1.38, T * 4.2, T * 5)], pin)]
a = post([(y, w, T * 1.3) for w, y in cap] + [(-T * 1.2, T * 1.35, T * 1.4), (-.06, T * 1.2, T * 1.8), (-.55, T * 2.2, T * 3), (-.64, T * 4.2, T * 5), (-.72, T * 4.8, T * 6), (-1.15, T * 4.8, T * 6)], pin); a.rotation_euler = (0, 0, math.pi / 2); layers['arm_boonie'] = [a]

cam = bpy.data.cameras.new('eye'); cam.type = 'PERSP'; cam.sensor_width = 36; cam.lens = 36 * 34.3 / (2 * VIEW); cam.clip_end = 200; eye = bpy.data.objects.new('eye', cam); eye.location = (0, 0, 34.3); sc.collection.objects.link(eye); sc.camera = eye
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; t = w.node_tree; im = t.nodes.new('ShaderNodeTexEnvironment'); im.image = bpy.data.images.load(HDR); mp = t.nodes.new('ShaderNodeMapping'); tc = t.nodes.new('ShaderNodeTexCoord'); mp.inputs['Rotation'].default_value = (math.pi / 2, 0, math.radians(float(os.environ.get('TURN', 75)))); mp.vector_type = 'POINT'; t.links.new(tc.outputs['Generated'], mp.inputs[0]); t.links.new(mp.outputs[0], im.inputs[0]); t.links.new(im.outputs[0], t.nodes['Background'].inputs[0]); t.nodes['Background'].inputs[1].default_value = float(os.environ.get('LIGHT', 1))
r = sc.render; r.engine = 'CYCLES'; r.resolution_x = r.resolution_y = int(os.environ.get('SIZE', 1536)); r.film_transparent = True; r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA'; r.image_settings.color_depth = '8'; sc.cycles.samples = N; sc.cycles.use_denoising = True; sc.cycles.use_adaptive_sampling = True; sc.cycles.adaptive_threshold = 0.02; sc.cycles.max_bounces = 10; sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Punchy'; sc.view_settings.exposure = float(os.environ.get('EXPOSURE', 1.2))
# the archer, dark in the reflections: head and shoulders behind the bow, unseen by the camera
cloth = mat('archer', (.035, .04, .03), .9)
for at, size in (((0, -1, 41), (4.2, 5.5, 3)), ((0, -17, 43), (12, 11, 4))):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, location=at); q = bpy.context.object; q.scale = size; q.data.materials.append(cloth); q.visible_camera = False
os.makedirs(OUT, exist_ok=True); 
for name, objs in layers.items():
    if ONLY and name not in ONLY: continue
    # neighbours stay in the scene, unseen, so every part still catches their shadows and reflections
    k = next((q for q in ('glide1', 'glide2') if q in name), 'glide2' if 'glide' in name else None); mates = ('body_boonie', 'ring_boonie', 'level_boonie') if 'boonie' in name else ('body_' + k, 'ring_' + k, 'level_glide') if k else ('body_hunter', 'ring', 'level')
    body = layers[name] if name.startswith('body_') else layers[mates[0]]; near = set(body) | set(layers[mates[1]]) | set(layers[mates[2]])
    for l in layers.values():
        for o in l: o.hide_render = not (o in objs or (o in near and not name.startswith(('post', 'arm')))); o.visible_camera = o in objs
    for o in objs: o.hide_render = False; o.visible_camera = True
    if name.startswith('body_'):
        for o in layers[mates[1]] + layers[mates[2]]: o.visible_camera = False
    r.filepath = f'{OUT}/{name}.png'; bpy.ops.render.render(write_still=True); print('done', name, flush=True)
