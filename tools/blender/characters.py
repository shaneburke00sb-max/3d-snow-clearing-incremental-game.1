# Snow Day Tycoon - the people: you and your crew, built in Blender.
#
# Run with Blender's Python (Blender 4.2+ or the `bpy` pip module):
#   blender --background --python tools/blender/characters.py
#   python tools/blender/characters.py            (with `pip install bpy`)
#
# It writes:
#   tools/blender/characters.blend   every character side by side, editable in Blender
#   js/characters.js                 SNOW.CHARS: each character split into rigid parts the game swings
#
# Each character has six parts, each under an Empty at its joint: torso, head (neck), armL/armR (shoulders),
# legL/legR (hips). Game axes: x right, y up, z forward (the way they face); "L" is the character's own left (+x).
# Colours: c_rrggbb fixed; k_rrggbb = coat (the game swaps in each person's coat colour, k_ffffff = full colour,
# darker greys = shaded seams/pockets); h_rrggbb = woolly hat, the same with the hat colour.
import bpy, bmesh, math, os, sys, json
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

def recolour(o, prefix, shade):
    key = prefix + '%06x' % shade
    if key not in MATS:
        m = bpy.data.materials.new(key)
        v = (shade & 255) / 255
        tint = {'k_': (0.95, 0.35, 0.28), 'h_': (0.25, 0.6, 1.0)}[prefix]   # preview colour in Blender
        m.diffuse_color = (tint[0] * v, tint[1] * v, tint[2] * v, 1)
        MATS[key] = m
    o.data.materials[0] = MATS[key]
    return o

def coat(o, shade=0xffffff): return recolour(o, 'k_', shade)
def hat(o, shade=0xffffff): return recolour(o, 'h_', shade)

WHITE, DARK, EYE = 0xffffff, 0x2a2f3a, 0x23262e
CHEEK = 0xff8f8f

# ---------------------------------------------------------------- the people
# skin, hair colour, hair style, extras, scarf, trousers, boots, mittens
PEOPLE = {
    'player': dict(skin=0xffcf9e, hair=0x6b3f22, style='short', scarf=0xffd23c, pants=0x3b4f78, boots=0x6b4428, mitts=0xffd23c, freckles=True),
    'kid':    dict(skin=0xf2b98a, hair=0xd8a24a, style='messy', scarf=0x4fc3ff, pants=0x55607a, boots=0x3a3f4a, mitts=0x4fc3ff, freckles=True, small=True),
    'ana':    dict(skin=0xc98b5e, hair=0x2a1a12, style='pony', scarf=0xff6b9e, pants=0x2f3a55, boots=0xb5562c, mitts=0xff6b9e),
    'raj':    dict(skin=0xa86b44, hair=0x1d1410, style='short', scarf=0xffffff, pants=0x3a3f4a, boots=0x5a3a22, mitts=0x3a3f4a, beard=True),
    'mei':    dict(skin=0xffd8b0, hair=0x1a1a22, style='bob', scarf=0x9b6bff, pants=0x45506a, boots=0x2c2f38, mitts=0xffffff, glasses=True),
    'ola':    dict(skin=0x7a4a2c, hair=0x161012, style='curly', scarf=0xffd23c, pants=0x2c3550, boots=0x8a5a2e, mitts=0xffd23c),
    'gus':    dict(skin=0xf5c49c, hair=0xd9d9d9, style='bald', scarf=0x3fae5a, pants=0x5b4a3a, boots=0x4a3a2a, mitts=0x3fae5a, beard=True, glasses=True),
    'lena':   dict(skin=0xffdcbc, hair=0xc8502a, style='long', scarf=0x3fd06a, pants=0x3b4f78, boots=0x6b4428, mitts=0x3fd06a, freckles=True),
    'tom':    dict(skin=0xe8b48a, hair=0x9a6a3a, style='short', scarf=0xff5a4a, pants=0x3a4250, boots=0x2c2f38, mitts=0xff5a4a, big=True),
    'zara':   dict(skin=0x8d5a3a, hair=0x2a1a12, style='buns', scarf=0x4fc3ff, pants=0x2f3a55, boots=0xff9e3c, mitts=0x4fc3ff),
    'sam':    dict(skin=0xd99a6c, hair=0x3a2416, style='messy', scarf=0xff9e3c, pants=0x55607a, boots=0x5a3a22, mitts=0xff9e3c, glasses=True),
    'nora':   dict(skin=0xf7c7a3, hair=0xf2d27a, style='pony', scarf=0xff5a4a, pants=0x45506a, boots=0x3a3f4a, mitts=0xffffff),
}

def person(key, s):
    """A blocky character: box legs, box torso, box arms and a rounded block head, dressed for the snow.
    Joints: hips (y 0.72), shoulders (y 1.40, x +-0.54), neck (y 1.44). Holding a tool, the game swings the arms
    forward 1.0 rad and in 0.45 rad, which puts the mittens at about (+-0.27, 1.10, 0.47)."""
    r = new_root(key)
    k = 0.85 if s.get('small') else 1.0           # the kid is shorter
    wide = 1.12 if s.get('big') else 1.0
    hip, neck = 0.72 * k, 1.44 * k
    sh = neck - 0.04

    # ---- torso: a block coat with a zip, pockets, a hem and a scarf
    t = empty(r, 'torso', 0, 0, 0, role='pivot')
    coat(box(t, 0.72 * wide, neck - hip, 0.38, WHITE, 0, hip, 0, bev=0.03, name='coat'))
    coat(box(t, 0.74 * wide, 0.09, 0.4, WHITE, 0, hip, 0, bev=0.02, name='hem'), 0xc8c8c8)
    box(t, 0.035, (neck - hip) - 0.14, 0.02, 0xdfe6ee, 0, hip + 0.04, 0.195, bev=0, name='zip')
    for x in (-0.2, 0.2):
        coat(box(t, 0.18, 0.12, 0.02, WHITE, x * wide, hip + 0.14, 0.195, bev=0.01, name='pocket'), 0xb8b8b8)
    box(t, 0.6 * wide, 0.1, 0.44, s['scarf'], 0, neck - 0.1, 0, bev=0.02, name='scarf')
    box(t, 0.13, 0.3, 0.04, s['scarf'], 0.15, neck - 0.38, 0.215, bev=0.01, name='scarftail')
    for i in range(2): box(t, 0.135, 0.035, 0.05, WHITE, 0.15, neck - 0.3 + i * 0.09, 0.215, bev=0, name='scarfstripe')

    # ---- head: a block with a simple face, hair and a woolly hat
    h = empty(r, 'head', 0, neck, 0, role='pivot')
    HW, HH, HD = 0.5, 0.46, 0.46
    F = HD / 2 + 0.005
    box(h, HW, HH, HD, s['skin'], 0, 0, 0, bev=0.06, seg=2, name='face')
    for x in (-1, 1):
        box(h, 0.07, 0.1, 0.02, EYE, x * 0.1, 0.2, F, bev=0, name='eye')
        box(h, 0.025, 0.03, 0.02, WHITE, x * 0.1 + 0.015, 0.26, F + 0.005, bev=0, name='glint')
        box(h, 0.08, 0.04, 0.01, CHEEK, x * 0.17, 0.13, F, bev=0, name='cheek')
        box(h, 0.03, 0.04, 0.02, 0x7a2e2e, x * 0.085, 0.1, F, bev=0, name='smilecorner')
    box(h, 0.14, 0.03, 0.02, 0x7a2e2e, 0, 0.075, F, bev=0, name='smile')
    if s.get('freckles'):
        for x in (-0.19, -0.15, 0.15, 0.19): box(h, 0.02, 0.02, 0.01, 0xc8805a, x, 0.17, F + 0.003, bev=0, name='freckle')
    if s.get('glasses'):
        for x in (-0.1, 0.1):
            box(h, 0.15, 0.13, 0.02, DARK, x, 0.14, F + 0.01, bev=0, name='rim')
            box(h, 0.11, 0.09, 0.025, 0xcfe8ff, x, 0.16, F + 0.012, bev=0, name='lens')
        box(h, 0.06, 0.025, 0.02, DARK, 0, 0.23, F + 0.01, bev=0, name='bridge')
    if s.get('beard'):
        box(h, HW + 0.02, 0.15, 0.12, s['hair'], 0, -0.02, HD / 2 - 0.04, bev=0.02, name='beard')
        box(h, 0.22, 0.04, 0.04, s['hair'], 0, 0.11, F + 0.01, bev=0.01, name='moustache')
    hair, st = s['hair'], s['style']
    if st != 'bald':
        box(h, HW + 0.03, 0.08, 0.08, hair, 0, 0.31, HD / 2 - 0.03, bev=0.01, name='fringe')
        for x in (-1, 1): box(h, 0.04, 0.22, HD - 0.06, hair, x * (HW / 2 + 0.01), 0.18, -0.02, bev=0.01, name='sides')
        box(h, HW + 0.03, 0.3, 0.05, hair, 0, 0.1, -HD / 2 - 0.01, bev=0.01, name='back')
    if st == 'long':
        box(h, HW + 0.04, 0.5, 0.08, hair, 0, -0.36, -HD / 2 + 0.01, bev=0.02, name='longhair')
    elif st == 'pony':
        box(h, 0.12, 0.12, 0.1, hair, 0, 0.24, -HD / 2 - 0.06, bev=0.02, name='tie')
        box(h, 0.12, 0.36, 0.1, hair, 0, -0.14, -HD / 2 - 0.08, bev=0.02, name='ponytail')
    elif st == 'bob':
        box(h, HW + 0.06, 0.26, HD - 0.08, hair, 0, -0.04, -0.04, bev=0.03, name='bob')
    elif st == 'curly':
        for x, y, z in ((-0.24, 0.1, -0.12), (0.24, 0.1, -0.12), (-0.14, 0.02, -0.24), (0.14, 0.02, -0.24), (0, 0.1, -0.26)):
            box(h, 0.14, 0.14, 0.14, hair, x, y, z, bev=0.03, name='curl')
    elif st == 'buns':
        for x in (-1, 1): box(h, 0.16, 0.16, 0.16, hair, x * 0.27, 0.12, -0.14, bev=0.04, name='bun')
    elif st == 'messy':
        for x, a in ((-0.14, 0.4), (0.02, -0.25), (0.16, 0.3)):
            box(h, 0.1, 0.1, 0.08, hair, x, 0.34, HD / 2 - 0.02, rot=(0.5, 0, a), bev=0.01, name='tuft')
    # blocky woolly hat with a turned-up cuff and a pom-pom (in the hat colour)
    hat(box(h, HW + 0.05, 0.2, HD + 0.05, WHITE, 0, 0.38, 0, bev=0.05, seg=2, name='beanie'))
    hat(box(h, HW + 0.07, 0.09, HD + 0.07, WHITE, 0, 0.35, 0, bev=0.02, name='cuff'), 0xd6d6d6)
    hat(box(h, HW - 0.1, 0.07, HD - 0.1, WHITE, 0, 0.57, 0, bev=0.02, name='crown'), 0xe8e8e8)
    box(h, 0.13, 0.12, 0.13, WHITE, 0, 0.63, 0, bev=0.03, name='pompom')

    # ---- arms: block sleeves and mittens (pivot at the shoulder, hanging down)
    for side, nm in ((1, 'armL'), (-1, 'armR')):
        a = empty(r, nm, side * (0.36 * wide + 0.18), sh, 0, role='pivot')
        L = 0.56 * k
        coat(box(a, 0.34, L, 0.34, WHITE, 0, -L - 0.02, 0, bev=0.03, name='sleeve'))
        coat(box(a, 0.35, 0.06, 0.35, WHITE, 0, -L - 0.02, 0, bev=0.015, name='cuff'), 0xc8c8c8)
        box(a, 0.3, 0.17, 0.3, s['mitts'], 0, -L - 0.19, 0.01, bev=0.03, name='mitten')
        box(a, 0.08, 0.1, 0.1, s['mitts'], -side * 0.17, -L - 0.12, 0.06, bev=0.02, name='thumb')

    # ---- legs: block trousers and chunky boots (pivot at the hip)
    for side, nm in ((1, 'legL'), (-1, 'legR')):
        l = empty(r, nm, side * 0.18 * wide, hip, 0, role='pivot')
        box(l, 0.34 * wide, hip - 0.16, 0.34, s['pants'], 0, -hip + 0.16, 0, bev=0.02, name='trouser')
        box(l, 0.36 * wide, 0.2, 0.42, s['boots'], 0, -hip, 0.04, bev=0.03, name='boot')
        box(l, 0.37 * wide, 0.04, 0.44, 0x2a2a2a, 0, -hip, 0.04, bev=0.01, name='sole')
        box(l, 0.37 * wide, 0.06, 0.37, WHITE, 0, -hip + 0.17, 0.0, bev=0.02, name='bootfur')
    return r

# ---------------------------------------------------------------- export
def export_char(root):
    """{part: {pv, r, v, w, pal [r,g,b,tint]*, p, c, i, t}}: tint 0 = fixed, 1 = coat, 2 = hat (rgb = shade)."""
    dg = bpy.context.evaluated_depsgraph_get()
    rinv = root.matrix_world.inverted()
    tris = {}
    pivots = {}
    for o in root.children_recursive:
        if o.type == 'EMPTY' and o.get('role') == 'pivot': pivots[o.name] = o
    for o in root.children_recursive:
        if o.type != 'MESH': continue
        holder = o.parent
        while holder.name not in pivots: holder = holder.parent
        pv = rinv @ holder.matrix_world.translation
        ev = o.evaluated_get(dg); me = ev.to_mesh(); me.calc_loop_triangles()
        M = rinv @ o.matrix_world
        for tri in me.loop_triangles:
            mn = me.materials[tri.material_index].name
            code = {'c_': 0, 'k_': 1, 'h_': 2}[mn[:2]]
            col = (int(mn[2:8], 16), code)
            P = [tuple(M @ me.vertices[vi].co - pv) for vi in tri.vertices]
            tris.setdefault(holder.name, []).append((P, col))
        ev.to_mesh_clear()
    out = {}
    for name, tl in tris.items():
        pal, palix, verts, vix, idx = [], {}, [], {}, []
        for P, col in tl:
            if col not in palix: palix[col] = len(pal); pal.append(col)
            for p in P:
                key = (round(p[0], 4), round(p[1], 4), round(p[2], 4), palix[col])
                if key not in vix: vix[key] = len(verts); verts.append(key)
                idx.append(vix[key])
        rng = max(abs(v[k]) for v in verts for k in range(3)) * 2 * 1.001
        q = [max(0, min(65535, round((v[k] / rng + 0.5) * 65535))) for v in verts for k in range(3)]
        pv = rinv @ pivots[name].matrix_world.translation
        out[name.split('.')[0]] = {'pv': [round(pv.x, 4), round(pv.y, 4), round(pv.z, 4)], 'r': round(rng, 4), 'v': len(verts), 'w': 16,
                     'pal': [x for (c, t) in pal for x in ((c >> 16) & 255, (c >> 8) & 255, c & 255, t)],
                     'p': b64('H', q), 'c': b64('B', [v[3] for v in verts]), 'i': b64('H', idx), 't': len(idx) // 3}
    return out

roots = [person(k, s) for k, s in PEOPLE.items()]
lay_out_row(roots, gap=0.6)
chars = {}
for (k, _), r in zip(PEOPLE.items(), roots):
    chars[k] = export_char(r)
    print('%-8s %s' % (k, ' '.join('%s:%d' % (n, p['t']) for n, p in chars[k].items())))
save_js('characters.js',
        '// You and your crew, designed in Blender (tools/blender/characters.py -> characters.blend).\n'
        '// Each character is split into rigid parts: pv = joint, positions centred on it; pal = [r,g,b,tint]*\n'
        '// (tint 1 = coat colour times rgb, 2 = hat colour times rgb).\n',
        'SNOW.CHARS = ' + json.dumps(chars, separators=(',', ':')) + ';')
save_blend('characters.blend')
