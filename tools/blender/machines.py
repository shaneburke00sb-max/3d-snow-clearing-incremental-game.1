# Snow Day Tycoon - equipment models, built in Blender.
#
# Run with Blender's Python (Blender 4.2+ or the `bpy` pip module):
#   blender --background --python tools/blender/machines.py
#   python tools/blender/machines.py            (with `pip install bpy`)
#
# It writes:
#   tools/blender/machines.blend   every machine side by side, editable in Blender
#   js/machines.js                 the baked models the game loads (SNOW.MACHINES)
#
# Modelling notes
# - Each machine is an Empty named "M_<id>" rotated 90 degrees about X, so everything inside it uses the
#   game's own axes: x = right, y = up, z = forward (the front of each machine points along game +z,
#   which is Blender -Y). Child rotations use Blender's 'ZYX' order, which matches three.js 'XYZ'.
# - Rounded edges come from Bevel modifiers (left live in the .blend so they can be tweaked).
# - Moving parts sit under an Empty with a custom property "role":
#     spin    rotates about "axis" ('x','y','z') at "rate"; "when" = 'move' (wheels) or 'work' (augers, fans)
#     flash   blinking beacon lamp
#     chute   blower chute that swings about y
#     pilot   flamethrower pilot light
#   Empties with role "exhaust" mark where smoke puffs come out ("shade" = smoke brightness), and "fire"
#   marks the flamethrower nozzle (the flame itself is drawn by the game).
# - Material names: "c_rrggbb" is a normal coloured surface, "g_rrggbb" glows (lamps, lights).
import bpy, bmesh, math, os, sys, json, base64, struct
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))

# ---------------------------------------------------------------- scene
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

MATS = {}
def mat(c, glow=False):
    key = ('g_' if glow else 'c_') + '%06x' % c
    if key in MATS: return MATS[key]
    m = bpy.data.materials.new(key)
    r, g, b = ((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255
    lin = lambda v: v ** 2.2
    m.diffuse_color = (lin(r), lin(g), lin(b), 1)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    if bsdf:
        bsdf.inputs['Base Color'].default_value = (lin(r), lin(g), lin(b), 1)
        bsdf.inputs['Roughness'].default_value = 0.65
        if glow:
            bsdf.inputs['Emission Color'].default_value = (lin(r), lin(g), lin(b), 1)
            bsdf.inputs['Emission Strength'].default_value = 3.0
    MATS[key] = m
    return m

CUR = {'coll': None}
def link(o):
    CUR['coll'].objects.link(o)
    return o

def empty(parent, name, x=0, y=0, z=0, **props):
    e = link(bpy.data.objects.new(name, None))
    e.empty_display_size = 0.3
    e.parent = parent
    e.rotation_mode = 'ZYX'
    e.location = (x, y, z)
    for k, v in props.items(): e[k] = v
    return e

def mesh_obj(parent, name, bm, c, glow=False, bev=0.0, seg=1, angle=40, x=0, y=0, z=0, rot=None):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    me.materials.append(mat(c, glow))
    o = link(bpy.data.objects.new(name, me))
    o.parent = parent
    o.rotation_mode = 'ZYX'
    o.location = (x, y, z)
    if rot: o.rotation_euler = rot
    if bev > 0:
        md = o.modifiers.new('Bevel', 'BEVEL')
        md.width = bev; md.segments = seg
        md.limit_method = 'ANGLE'; md.angle_limit = math.radians(angle)
        md.use_clamp_overlap = True
    return o

def auto_bev(w, h, d, bev):
    if bev is None:
        m = min(w, h, d)
        bev = min(0.14, m * 0.2) if m > 0.05 else 0
    return bev

def box(p, w, h, d, c, x=0, y=0, z=0, bev=None, seg=None, rot=None, glow=False, name='box'):
    """Box of size w x h x d; (x, y, z) is the centre of its bottom face, like the game's old B()."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts: v.co = Vector((v.co.x * w, v.co.y * h + h / 2, v.co.z * d))
    bev = auto_bev(w, h, d, bev)
    if seg is None: seg = 2 if min(w, h, d) > 0.5 else 1
    return mesh_obj(p, name, bm, c, glow, bev, seg, x=x, y=y, z=z, rot=rot)

def tapered(p, w0, w1, h, d0, d1, c, x=0, y=0, z=0, zoff=0.0, bev=0.06, rot=None, name='taper'):
    """A box whose top (w1 x d1) is smaller than its bottom (w0 x d0); the top can shift back by zoff."""
    bm = bmesh.new()
    vs = [bm.verts.new(v) for v in [
        (-w0/2, 0, -d0/2), (w0/2, 0, -d0/2), (w0/2, 0, d0/2), (-w0/2, 0, d0/2),
        (-w1/2, h, -d1/2 + zoff), (w1/2, h, -d1/2 + zoff), (w1/2, h, d1/2 + zoff), (-w1/2, h, d1/2 + zoff)]]
    for f in [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]:
        bm.faces.new([vs[i] for i in f])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mesh_obj(p, name, bm, c, False, bev, 1, x=x, y=y, z=z, rot=rot)

def cyl(p, r, length, c, x=0, y=0, z=0, axis='y', seg=12, r2=None, bev=None, glow=False, name='cyl', bseg=1):
    """Cylinder centred at (x, y, z) along an axis; r2 is the radius at the +axis end."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg,
                          radius1=r, radius2=(r if r2 is None else r2), depth=length)
    if axis == 'x': bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(math.pi / 2, 3, 'Y'))
    elif axis == 'y': bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(-math.pi / 2, 3, 'X'))
    if bev is None: bev = min(0.1, r * 0.18, length * 0.2)
    return mesh_obj(p, name, bm, c, glow, bev, bseg, angle=50, x=x, y=y, z=z)

def sphere(p, r, c, x=0, y=0, z=0, sx=1, sy=1, sz=1, glow=False, name='sphere', sub=1):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    for v in bm.verts: v.co = Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz))
    return mesh_obj(p, name, bm, c, glow, x=x, y=y, z=z)

def profile_extrude(p, pts, width, c, x=0, y=0, z=0, bev=0.03, name='profile', rot=None):
    """Extrude a closed 2D profile given in (z, y) along x (width), centred on x."""
    bm = bmesh.new()
    a = [bm.verts.new((-width / 2, yy, zz)) for zz, yy in pts]
    b = [bm.verts.new((width / 2, yy, zz)) for zz, yy in pts]
    n = len(pts)
    bm.faces.new(a[::-1]); bm.faces.new(b)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([a[i], a[j], b[j], b[i]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mesh_obj(p, name, bm, c, False, bev, 1, angle=50, x=x, y=y, z=z, rot=rot)

# ---------------------------------------------------------------- parts
TYRE, RIM, HUB = 0x262a33, 0xd9dee5, 0x8b96a5
GLASS, FRAME = 0x8fd3ff, 0x2d3440
SNOWCAP = 0xf4f8ff
STEEL, DARK = 0x9aa6b4, 0x2f3542
STRIPE_A, STRIPE_B = 0x2f7dff, 0xffffff     # Snow Day Co. livery

def wheel(p, x, z, r, w, rim=None, name='wheel'):
    side = -1 if x < 0 else 1
    e = empty(p, name, x, r, z, role='spin', axis='x', rate=1.0 / r, when='move')
    cyl(e, r, w, TYRE, 0, 0, 0, 'x', 16, bev=min(r * 0.3, w * 0.35), bseg=2, name='tyre')
    # chunky tread blocks around the tyre
    n = 10 if r < 0.6 else 14
    for i in range(n):
        a = i / n * math.pi * 2
        # a box's origin is the middle of its bottom face, so it sits on the tyre and sticks out
        box(e, w * 0.92, r * 0.12, r * 0.26, 0x1b1e25, 0, math.cos(a) * r * 0.92, math.sin(a) * r * 0.92,
            bev=0, rot=(a, 0, 0), name='tread')
    cyl(e, r * 0.62, 0.06, rim or RIM, side * (w / 2), 0, 0, 'x', 12, bev=0.02, name='rim')
    cyl(e, r * 0.26, 0.1, HUB, side * (w / 2 + 0.04), 0, 0, 'x', 8, bev=0.02, name='hub')
    for k in range(5):                                         # lug nuts - they show the wheel turning
        a = k / 5 * math.pi * 2
        cyl(e, r * 0.06, 0.06, 0x5b6573, side * (w / 2 + 0.05), math.cos(a) * r * 0.4, math.sin(a) * r * 0.4, 'x', 6, bev=0, name='lug')
    return e

def wheels(p, xs, zs, r, w, rim=None):
    for x in xs:
        for z in zs: wheel(p, x, z, r, w, rim)

def track(p, x, length, h, w, z):
    """Crawler track: rounded belt, tread cleats, road wheels showing on the outside."""
    side = -1 if x < 0 else 1
    box(p, w, h, length, 0x2a2e36, x, 0, z, bev=h * 0.48, seg=3, name='belt')
    n = int(length / 0.8)
    for i in range(n):
        box(p, w + 0.1, 0.12, 0.3, 0x3c424d, x, h - 0.04, z - length / 2 + 0.4 + i * 0.8, bev=0, name='cleat')
    rw = h * 0.34
    k = max(2, int(length / (rw * 2.6)))
    for i in range(k):
        zz = z - length / 2 + h / 2 + i * (length - h) / (k - 1)
        e = empty(p, 'roadwheel', x + side * (w / 2 + 0.02), h / 2, zz, role='spin', axis='x', rate=1.0 / (h / 2), when='move')
        cyl(e, rw, 0.12, 0x59616e, 0, 0, 0, 'x', 10, bev=0.03, name='rw')
        cyl(e, rw * 0.35, 0.16, 0xffc93c, 0, 0, 0, 'x', 6, bev=0, name='rwhub')

def blade(p, width, h, z, c, y0=0.0, roty=0.0, arms=True, name='blade'):
    """Curved plough mouldboard with cutting edge, end plates, hazard stripes and push arms."""
    b = empty(p, name, 0, y0, z)
    b.rotation_euler = (0, roty, 0)
    t = max(0.08, h * 0.09)
    # concave front face from the cutting edge up to a lip that curls forward at the top
    pts_o = [(h * 0.3 * (i / 6 - 0.35) ** 2, h * i / 6) for i in range(7)]
    pts_i = [(zz - t, yy) for zz, yy in pts_o]
    profile = pts_o + pts_i[::-1]
    profile_extrude(b, profile, width, c, bev=0.03, name='mould')
    box(b, width + 0.02, 0.12, t * 1.6, 0x23272f, 0, 0, pts_o[0][0] - t * 0.3, bev=0.02, name='edge')
    n = max(4, round(width / 0.55))
    for i in range(n):
        box(b, width / n - 0.03, 0.1, t + 0.04, 0x1c1c1c if i % 2 else 0xffc93c,
            -width / 2 + (i + 0.5) * width / n, h - 0.1, pts_o[-1][0] - t / 2, bev=0, name='hazard')
    for sd in (-1, 1):
        box(b, 0.1, h * 0.92, h * 0.55, c, sd * (width / 2 + 0.02), 0, -h * 0.1, bev=0.03, name='endplate')
        cyl(b, 0.07, 0.5, 0x23272f, sd * (width / 2 - 0.05), h + 0.25, pts_o[-1][0] - 0.05, 'y', 6, bev=0, name='marker')
        sphere(b, 0.08, 0xff5a3c, sd * (width / 2 - 0.05), h + 0.52, pts_o[-1][0] - 0.05, glow=True, name='markertip')
    if arms:
        for x in (-width * 0.28, width * 0.28):
            box(b, 0.18, 0.18, 1.5, 0x4b5361, x, h * 0.3, -0.95, rot=(0.15, 0, 0), bev=0.04, name='arm')
        cyl(b, 0.12, width * 0.6, 0x4b5361, 0, h * 0.45, -0.2, 'x', 8, name='crossbar')
    return b

def cab(p, w, h, d, c, x=0, y=0, z=0, roof=True, livery=True):
    """Rounded cab: body, wrap-around glass with frames, snowy roof, mirrors."""
    box(p, w, h, d, c, x, y, z, bev=min(0.22, w * 0.08), seg=3, name='cab')
    gy = y + h * 0.45
    box(p, w * 0.84, h * 0.44, 0.05, GLASS, x, gy, z + d / 2 + 0.01, bev=0.03, name='windscreen')
    box(p, w * 0.06, h * 0.46, 0.07, FRAME, x, gy - 0.01, z + d / 2 + 0.02, bev=0.01, name='pillar')
    for sd in (-1, 1):
        box(p, 0.05, h * 0.4, d * 0.62, GLASS, x + sd * (w / 2 + 0.01), gy + h * 0.02, z + d * 0.06, bev=0.02, name='sidewin')
        box(p, 0.1, 0.42, 0.08, 0x23272f, x + sd * (w / 2 + 0.22), y + h * 0.42, z + d / 2 - 0.25, bev=0.02, name='mirrorarm')
        box(p, 0.08, 0.36, 0.26, 0x8a95a5, x + sd * (w / 2 + 0.3), y + h * 0.55, z + d / 2 - 0.25, bev=0.03, name='mirror')
        if livery:
            box(p, 0.04, h * 0.1, d * 0.9, STRIPE_A, x + sd * (w / 2 + 0.005), y + h * 0.22, z, bev=0.0, name='stripe')
            box(p, 0.045, h * 0.04, d * 0.9, STRIPE_B, x + sd * (w / 2 + 0.006), y + h * 0.33, z, bev=0.0, name='stripe2')
    if roof:
        box(p, w * 0.98, 0.16, d * 0.96, SNOWCAP, x, y + h - 0.02, z, bev=0.07, seg=2, name='roofsnow')
    return p

def lights(p, w, y, z, s=0.25):
    for sd in (-1, 1):
        box(p, s * 1.4, s * 1.15, 0.1, 0x3b4352, sd * (w / 2 - s), y - s * 0.08, z, bev=0.03, name='lamphouse')
        cyl(p, s * 0.42, 0.06, 0xfff3c4, sd * (w / 2 - s), y + s * 0.5, z + 0.06, 'z', 10, bev=0, glow=True, name='headlight')

def grille(p, w, h, y, z):
    box(p, w, h, 0.08, 0x2c3038, 0, y, z, bev=0.03, name='grille')
    for i in range(1, 5):
        box(p, w * 0.86, 0.035, 0.06, 0xb8c2cf, 0, y + h * i / 5, z + 0.04, bev=0, name='slat')

def beacon(p, x, y, z, s=1.0):
    cyl(p, 0.15 * s, 0.1 * s, 0x2b2f38, x, y + 0.05 * s, z, 'y', 10, name='beaconbase')
    e = empty(p, 'beacon', x, y + 0.1 * s, z, role='flash')
    cyl(e, 0.12 * s, 0.22 * s, 0xff8c1a, 0, 0.11 * s, 0, 'y', 10, r2=0.09 * s, glow=True, bev=0, name='lamp')
    return e

def stack(p, x, y, z, h, r, shade=0.42):
    cyl(p, r, h, 0x7b8594, x, y + h / 2, z, 'y', 10, name='stack')
    cyl(p, r * 1.25, 0.14, 0x3a404b, x, y + h - 0.07, z, 'y', 10, name='stacktip')
    box(p, r * 2.4, 0.04, r * 2.4, 0x3a404b, x, y + h + 0.08, z - r * 0.2, rot=(-0.35, 0, 0), bev=0, name='raincap')
    empty(p, 'exhaust', x, y + h + 0.15, z, role='exhaust', shade=shade)

def ladder(p, x, y, z, h):
    for dz in (-0.2, 0.2): box(p, 0.06, h, 0.06, 0xd2d8df, x, y, z + dz, bev=0, name='ladderside')
    k = 0.3
    while k < h:
        box(p, 0.05, 0.05, 0.4, 0xd2d8df, x, y + k, z, bev=0, name='rung'); k += 0.35

def rail(p, x0, x1, y, z, h):
    box(p, abs(x1 - x0), 0.07, 0.07, 0xffc93c, (x0 + x1) / 2, y + h, z, bev=0.02, name='rail')
    x = min(x0, x1)
    while x <= max(x0, x1) + 0.01:
        box(p, 0.07, h, 0.07, 0xffc93c, x, y, z, bev=0, name='post'); x += 1.0

def drum(p, r, length, c, x, y, z, fins=None, rate=9.0):
    """Rotating auger along x: shaft plus two opposed spiral flights."""
    e = empty(p, 'drum', x, y, z, role='spin', axis='x', rate=rate, when='work')
    cyl(e, r * 0.32, length, 0x8a95a5, 0, 0, 0, 'x', 10, name='shaft')
    n = fins or max(6, round(length * 3))
    for i in range(n):
        for half in (0, 1):
            a = i * 0.7 + half * math.pi
            xx = -length / 2 + (i + 0.5) * length / n
            box(e, length / n * 0.85, r * 0.68, 0.1, c, xx, math.cos(a) * r * 0.3, math.sin(a) * r * 0.3,
                bev=0, rot=(a, 0, 0.35 * (1 if xx < 0 else -1)), name='flight')
    return e

def body_stripe(p, w, y, z0, z1):
    for sd in (-1, 1):
        box(p, 0.05, 0.16, abs(z1 - z0), STRIPE_A, sd * (w / 2 + 0.01), y, (z0 + z1) / 2, bev=0, name='livery')

def driver(p, x, y, z, s=1.0):
    """A little driver silhouette sitting in the cab (seen through the glass)."""
    box(p, 0.5 * s, 0.5 * s, 0.4 * s, 0x2f7dff, x, y, z, bev=0.08 * s, name='driverbody')
    sphere(p, 0.2 * s, 0xffd2a6, x, y + 0.72 * s, z, name='driverhead')
    sphere(p, 0.22 * s, 0x3fa2ff, x, y + 0.82 * s, z, sy=0.6, name='driverhat')

# ---------------------------------------------------------------- the machines
MACHINES = {}
def machine(mid):
    def deco(fn):
        MACHINES[mid] = fn
        return fn
    return deco

@machine('shovel')
def _shovel(m):
    box(m, 0.07, 0.07, 1.3, 0xb07a44, 0, 0.75, 0.55, rot=(0.55, 0, 0), bev=0.02, name='shaft')
    box(m, 0.3, 0.07, 0.07, 0x2f7dff, 0, 1.05, 0.02, bev=0.02, name='grip')
    for sd in (-1, 1): box(m, 0.06, 0.18, 0.06, 0x2f7dff, sd * 0.13, 0.9, 0.02, bev=0.01, name='gripside')
    profile_extrude(m, [(0.0, 0.0), (0.42, 0.0), (0.44, 0.04), (0.04, 0.04), (0.02, 0.34), (-0.02, 0.34)], 0.8, 0xc9d2dc, 0, 0, 0.86, bev=0.015, name='scoop')
    for sd in (-1, 1): box(m, 0.04, 0.22, 0.38, 0xa8b3bf, sd * 0.4, 0, 1.06, bev=0.01, name='lip')
    box(m, 0.12, 0.2, 0.12, 0xa8b3bf, 0, 0.05, 0.86, bev=0.02, name='socket')

@machine('wide')
def _wide(m):
    box(m, 0.08, 0.08, 1.45, 0xb07a44, 0, 0.75, 0.5, rot=(0.55, 0, 0), bev=0.02, name='shaft')
    box(m, 0.52, 0.07, 0.07, 0x2f7dff, 0, 1.05, -0.05, bev=0.02, name='grip')
    blade(m, 1.6, 0.45, 1.32, 0x2e86c1, arms=False)
    for x in (-0.5, 0.5): box(m, 0.05, 0.05, 0.55, 0x59616e, x, 0.25, 1.02, rot=(0, -x * 0.6, 0), bev=0, name='brace')

@machine('sled')
def _sled(m):
    for sd in (-1, 1): box(m, 0.07, 0.07, 1.2, 0xb07a44, sd * 0.35, 0.72, 0.55, rot=(0.6, 0, 0), bev=0.02, name='handle')
    box(m, 0.86, 0.08, 0.08, 0x2c3038, 0, 1.08, 0.06, bev=0.03, name='bar')
    blade(m, 2.6, 0.62, 1.3, 0xff6b9e, arms=False)
    for x in (-1.1, 1.1):
        profile_extrude(m, [(-0.5, 0.0), (0.42, 0.0), (0.55, 0.12), (0.45, 0.14), (-0.5, 0.08)], 0.12, 0x8a95a5, x, 0, 0.85, name='skid')
    box(m, 2.0, 0.08, 0.08, 0x8a95a5, 0, 0.3, 0.95, bev=0.02, name='brace')

@machine('blower')
def _blower(m):
    box(m, 2.3, 0.64, 0.55, 0xff7a1a, 0, 0.05, 1.62, bev=0.1, seg=2, name='housing')
    box(m, 2.36, 0.1, 0.6, 0x2f7dff, 0, 0.66, 1.62, bev=0.03, name='housingtrim')
    box(m, 2.4, 0.1, 0.12, 0x2c3038, 0, 0.0, 1.88, bev=0.02, name='scraper')
    drum(m, 0.26, 2.1, 0xd2d8df, 0, 0.32, 1.86, 6)
    box(m, 1.4, 0.55, 0.9, 0xff8f33, 0, 0.2, 1.0, bev=0.12, seg=2, name='body')
    box(m, 0.82, 0.48, 0.62, 0x4f6fa8, 0, 0.74, 0.95, bev=0.1, seg=2, name='engine')
    for i in range(3): box(m, 0.84, 0.04, 0.05, 0x2c3038, 0, 0.84 + i * 0.1, 1.27, bev=0, name='fin')
    cyl(m, 0.09, 0.1, 0xe74c3c, 0.25, 1.25, 0.9, 'y', 8, name='fuelcap')
    cyl(m, 0.12, 0.42, 0x3a404b, -0.3, 0.92, 0.6, 'x', 8, name='muffler')
    ch = empty(m, 'chute', 0.55, 0.6, 1.45, role='chute')
    tube = cyl(ch, 0.16, 1.0, 0xff7a1a, 0.22, 0.45, 0, 'y', 10, name='chutetube'); tube.rotation_euler = (0, 0, -0.45)
    cap = box(ch, 0.38, 0.14, 0.46, 0x2f7dff, 0.46, 0.92, 0.08, bev=0.03, name='chutecap'); cap.rotation_euler = (0.5, 0, -0.45)
    for sd in (-1, 1): box(m, 0.07, 0.07, 1.0, 0xb8c2cf, sd * 0.38, 0.75, 0.42, rot=(-0.65, 0, 0), bev=0.02, name='handle')
    box(m, 0.9, 0.08, 0.08, 0x2c3038, 0, 1.08, -0.02, bev=0.03, name='handlebar')
    cyl(m, 0.1, 0.05, 0xfff3c4, 0, 1.0, 1.28, 'z', 10, glow=True, bev=0, name='lamp')
    wheels(m, [-0.82, 0.82], [0.85], 0.27, 0.24, 0xe74c3c)
    empty(m, 'exhaust', -0.45, 1.0, 0.6, role='exhaust', shade=0.55)

@machine('atv')
def _atv(m):
    box(m, 1.1, 0.42, 1.9, 0x2e86c1, 0, 0.52, -0.1, bev=0.14, seg=2, name='frame')
    tapered(m, 1.15, 0.9, 0.28, 0.75, 0.55, 0x3aa0e8, 0, 0.92, 0.55, bev=0.08, name='nose')
    tapered(m, 1.15, 0.95, 0.25, 0.7, 0.5, 0x3aa0e8, 0, 0.92, -0.75, bev=0.08, name='tail')
    for z in (0.55, -0.75):
        for i in range(4): box(m, 1.2, 0.05, 0.05, 0x2c3038, 0, 1.22, z - 0.28 + i * 0.18, bev=0, name='rack')
    box(m, 0.5, 0.22, 0.85, 0x2c3038, 0, 0.98, -0.2, bev=0.08, seg=2, name='seat')
    box(m, 0.95, 0.07, 0.07, 0x2c3038, 0, 1.36, 0.42, bev=0.03, name='bars')
    for sd in (-1, 1): box(m, 0.1, 0.08, 0.16, 0x111111, sd * 0.47, 1.36, 0.42, bev=0.02, name='gripr')
    cyl(m, 0.04, 0.5, 0x59616e, 0, 1.15, 0.45, 'y', 6, name='column')
    for sd in (-1, 1):
        cyl(m, 0.1, 0.06, 0xfff3c4, sd * 0.3, 0.87, 0.85, 'z', 10, glow=True, bev=0, name='lamp')
        profile_extrude(m, [(-0.4, 0.0), (0.4, 0.0), (0.32, 0.1), (-0.32, 0.1)], 0.42, 0x2471a3, sd * 0.68, 0.78, 0.55, name='fender')
        profile_extrude(m, [(-0.4, 0.0), (0.4, 0.0), (0.32, 0.1), (-0.32, 0.1)], 0.42, 0x2471a3, sd * 0.68, 0.78, -0.7, name='fender')
    wheels(m, [-0.68, 0.68], [-0.7, 0.55], 0.37, 0.34, 0xffc93c)
    blade(m, 3.4, 0.6, 1.55, 0xf39c12)
    stack(m, 0.3, 0.7, -0.95, 0.3, 0.05)

@machine('rider')
def _rider(m):
    box(m, 1.2, 0.55, 2.1, 0x27ae60, 0, 0.42, -0.2, bev=0.14, seg=2, name='chassis')
    tapered(m, 1.08, 0.92, 0.55, 0.95, 0.75, 0x2ecc71, 0, 0.95, 0.38, zoff=-0.05, bev=0.12, name='hood')
    grille(m, 0.82, 0.38, 0.58, 0.87)
    lights(m, 0.95, 1.12, 0.84, 0.15)
    box(m, 0.66, 0.16, 0.6, 0x2c3038, 0, 0.97, -0.6, bev=0.07, seg=2, name='seat')
    box(m, 0.66, 0.62, 0.14, 0x2c3038, 0, 1.05, -0.92, bev=0.06, seg=2, name='seatback')
    sw = cyl(m, 0.21, 0.05, 0x2c3038, 0, 1.55, -0.05, 'y', 14, bev=0.02, name='steeringwheel'); sw.rotation_euler = (-1.0, 0, 0)
    cyl(m, 0.035, 0.5, 0x59616e, 0, 1.33, 0.05, 'y', 6, name='column').rotation_euler = (0.55, 0, 0)
    for x in (-0.6, 0.6): box(m, 0.09, 1.3, 0.09, 0x2f7dff, x, 0.95, -1.0, bev=0.03, name='rollbar')
    box(m, 1.3, 0.09, 0.09, 0x2f7dff, 0, 2.2, -1.0, bev=0.03, name='rolltop')
    beacon(m, 0, 2.28, -1.0, 1.1)
    wheel(m, -0.72, -0.85, 0.46, 0.36); wheel(m, 0.72, -0.85, 0.46, 0.36)
    wheel(m, -0.62, 0.6, 0.3, 0.24); wheel(m, 0.62, 0.6, 0.3, 0.24)
    for x in (-0.68, 0.68):
        profile_extrude(m, [(-0.42, 0.0), (0.42, 0.0), (0.34, 0.12), (-0.34, 0.12)], 0.5, 0x1e8449, x, 0.9, -0.85, name='mudguard')
    body_stripe(m, 1.2, 0.66, -1.1, 0.7)
    stack(m, 0.35, 1.2, 0.55, 0.55, 0.05)
    blade(m, 3.5, 0.75, 1.65, 0xffc93c)

@machine('pickup')
def _pickup(m):
    box(m, 2.0, 0.45, 5.2, 0x2c3038, 0, 0.6, -0.4, bev=0.08, name='frame')
    cab(m, 2.1, 1.3, 1.9, 0x3fd06a, 0, 1.05, 0.2)
    tapered(m, 2.1, 1.95, 0.8, 1.45, 1.25, 0x2fae55, 0, 1.0, 1.82, zoff=-0.05, bev=0.14, name='hood')
    grille(m, 1.4, 0.5, 1.05, 2.53); lights(m, 1.9, 1.35, 2.52, 0.2)
    box(m, 2.2, 0.22, 0.3, 0x9aa6b4, 0, 0.82, 2.55, bev=0.08, name='bumper')
    box(m, 2.1, 0.72, 2.4, 0x2fae55, 0, 1.0, -2.1, bev=0.1, seg=2, name='bed')
    box(m, 1.8, 0.1, 2.2, 0x1e1e1e, 0, 1.64, -2.1, bev=0, name='bedfloor')
    for i in range(3): box(m, 0.52, 0.42, 0.8, 0xd9d4c7, -0.55 + i * 0.55, 1.66, -2.3, bev=0.12, seg=2, name='saltbag')
    beacon(m, 0, 2.43, 0.2, 1.1)
    body_stripe(m, 2.1, 1.25, -3.2, -1.0)
    wheels(m, [-0.98, 0.98], [-2.0, 1.4], 0.5, 0.4)
    blade(m, 4.6, 0.9, 2.75, 0xffc93c, roty=-0.12)
    empty(m, 'exhaust', 0.8, 0.5, -3.1, role='exhaust', shade=0.5)

@machine('truck')
def _truck(m):
    box(m, 2.2, 0.5, 6.4, 0x2c3038, 0, 0.75, -1.4, bev=0.08, name='frame')
    cab(m, 2.4, 1.6, 2.0, 0xff7a1a, 0, 1.25, 0.55)
    tapered(m, 2.3, 2.1, 0.9, 1.25, 1.0, 0xe8641a, 0, 1.0, 2.05, zoff=-0.08, bev=0.15, name='hood')
    grille(m, 1.6, 0.6, 1.1, 2.68); lights(m, 2.2, 1.3, 2.68, 0.22)
    box(m, 2.5, 0.24, 0.32, 0x9aa6b4, 0, 0.85, 2.72, bev=0.08, name='bumper')
    box(m, 1.4, 0.12, 0.14, 0xfff3c4, 0, 2.9, 1.0, glow=True, bev=0.02, name='lightbar')
    beacon(m, -0.85, 2.92, 0.4); beacon(m, 0.85, 2.92, 0.4)
    box(m, 2.4, 1.3, 3.6, 0x9aa6b4, 0, 1.3, -2.45, bev=0.12, seg=2, name='hopper')
    tapered(m, 2.4, 2.0, 0.55, 3.6, 3.2, 0x7d8896, 0, 2.6, -2.45, bev=0.08, name='hoppertop')
    box(m, 2.0, 0.16, 3.2, SNOWCAP, 0, 3.12, -2.45, bev=0.06, seg=2, name='snowcap')
    spin = empty(m, 'spinner', 0, 0.55, -4.4, role='spin', axis='y', rate=12.0, when='work')
    cyl(spin, 0.42, 0.07, 0x59616e, 0, 0, 0, 'y', 14, name='disc')
    for a in range(4):
        f = box(spin, 0.06, 0.1, 0.38, 0x2c3038, 0, 0.03, 0, bev=0, name='vane'); f.rotation_euler = (0, a * math.pi / 2, 0)
        f.location = (math.sin(a * math.pi / 2) * 0.19, 0.03, math.cos(a * math.pi / 2) * 0.19)
    for sd in (-1, 1): box(m, 0.06, 0.22, 2.6, 0xffc93c, sd * 1.22, 1.6, -2.4, bev=0, name='reflector')
    stack(m, 1.05, 1.6, -0.6, 1.5, 0.09)
    wheels(m, [-1.1, 1.1], [-3.4, -2.2, 1.5], 0.56, 0.46)
    blade(m, 5.0, 1.2, 2.85, 0xffc93c, roty=0.15)

@machine('loader')
def _loader(m):
    box(m, 2.6, 1.3, 3.0, 0xffc21a, 0, 1.0, -1.8, bev=0.2, seg=2, name='enginebody')
    for i in range(4): box(m, 2.64, 0.06, 0.3, 0x2c3038, 0, 1.6 + i * 0.18, -2.6, bev=0, name='vent')
    box(m, 2.2, 1.0, 1.6, 0xffc21a, 0, 1.0, 0.6, bev=0.16, seg=2, name='front')
    cab(m, 2.0, 1.9, 1.8, 0xffd84a, 0, 2.0, -0.4)
    driver(m, 0, 2.2, -0.45)
    beacon(m, 0, 4.02, -0.4, 1.2)
    stack(m, 0.8, 2.3, -2.8, 1.0, 0.12)
    box(m, 2.7, 0.3, 0.5, 0x2c3038, 0, 0.9, -3.4, bev=0.08, name='counterweight')
    wheels(m, [-1.38, 1.38], [-2.2, 1.1], 0.92, 0.62)
    for x in (-0.85, 0.85):
        box(m, 0.28, 0.34, 2.7, 0x2c3038, x, 1.35, 2.35, rot=(0.35, 0, 0), bev=0.06, name='liftarm')
        cyl(m, 0.12, 1.6, 0x9aa6b4, x * 0.6, 1.5, 1.6, 'z', 8, name='ram').rotation_euler = (0.5, 0, 0)
    bk = empty(m, 'bucket', 0, 0, 3.7)
    box(bk, 6.2, 0.16, 1.4, 0x7d8896, 0, 0, 0, bev=0.04, name='bucketfloor')
    profile_extrude(bk, [(-0.75, 0.0), (-0.55, 0.0), (-0.55, 1.2), (-0.35, 1.55), (-0.62, 1.6), (-0.8, 1.25)], 6.2, 0xe0a800, name='bucketback')
    for x in (-3.05, 3.05): box(bk, 0.14, 1.3, 1.4, 0xe0a800, x, 0, 0, bev=0.04, name='bucketside')
    for i in range(9):
        tapered(bk, 0.2, 0.08, 0.1, 0.36, 0.2, 0x4b5361, -2.8 + i * 0.7, 0, 0.82, bev=0.01, name='tooth')
    body_stripe(m, 2.6, 1.55, -3.2, -0.5)

@machine('rotary')
def _rotary(m):
    box(m, 2.8, 0.6, 7.8, 0x2c3038, 0, 0.95, -1.6, bev=0.1, name='frame')
    cab(m, 3.0, 2.0, 2.4, 0xffa01a, 0, 1.55, 1.2)
    driver(m, -0.5, 1.75, 1.2)
    lights(m, 2.8, 1.9, 2.44, 0.26)
    box(m, 3.0, 1.8, 4.6, 0xff7a1a, 0, 1.55, -3.0, bev=0.2, seg=2, name='enginehousing')
    for i in range(5): box(m, 3.06, 0.07, 0.32, 0x2c3038, 0, 2.0 + i * 0.24, -1.6, bev=0, name='vent')
    box(m, 2.8, 0.14, 4.4, SNOWCAP, 0, 3.32, -3.0, bev=0.06, seg=2, name='snowcap')
    ladder(m, 1.54, 0.6, -0.4, 2.6)
    beacon(m, -1.1, 3.67, 0.6); beacon(m, 1.1, 3.67, 0.6)
    stack(m, -1.1, 3.3, -4.2, 1.5, 0.14); stack(m, 1.1, 3.3, -4.2, 1.5, 0.14)
    wheels(m, [-1.42, 1.42], [-4.4, -2.8, 0.9], 0.8, 0.58)
    body_stripe(m, 3.0, 2.3, -5.2, -0.8)
    box(m, 7.0, 2.3, 1.4, 0xff7a1a, 0, 0.05, 3.3, bev=0.22, seg=2, name='drumhousing')
    box(m, 7.1, 0.16, 1.6, 0x2f7dff, 0, 2.33, 3.3, bev=0.05, name='housingtrim')
    drum(m, 0.95, 6.6, 0xd2d8df, 0, 1.05, 4.05, 14)
    for x in (-3.45, 3.45): box(m, 0.14, 2.2, 1.6, 0xe8641a, x, 0.05, 3.9, bev=0.05, name='sideplate')
    ch = empty(m, 'chute', 0.6, 2.2, 3.0, role='chute')
    t = cyl(ch, 0.42, 3.0, 0x2f7dff, 0.72, 1.3, 0, 'y', 12, name='chutetube'); t.rotation_euler = (0, 0, -0.5)
    hood = box(ch, 1.0, 0.3, 1.1, 0x2f7dff, 1.45, 2.55, 0, bev=0.1, name='chutehood'); hood.rotation_euler = (0, 0, -0.9)

@machine('snowcat')
def _snowcat(m):
    track(m, -1.9, 6.2, 1.1, 1.3, -0.6); track(m, 1.9, 6.2, 1.1, 1.3, -0.6)
    box(m, 3.0, 1.1, 5.4, 0xe74c3c, 0, 1.1, -0.6, bev=0.18, seg=2, name='body')
    cab(m, 2.8, 1.8, 2.4, 0xff6b5e, 0, 2.2, 0.9)
    driver(m, -0.4, 2.4, 0.9)
    lights(m, 2.6, 2.75, 2.13, 0.24)
    box(m, 2.2, 0.16, 0.16, 0xfff3c4, 0, 4.15, 1.4, glow=True, bev=0.03, name='lightbar')
    beacon(m, -1.0, 4.1, 0.2); beacon(m, 1.0, 4.1, 0.2)
    stack(m, 1.1, 2.2, -2.2, 1.2, 0.12)
    body_stripe(m, 3.0, 1.6, -3.0, -0.2)
    blade(m, 8.5, 1.4, 3.4, 0x4fc3ff)
    box(m, 4.4, 0.8, 1.2, 0x2c3038, 0, 0.3, -4.3, bev=0.12, name='tillerhousing')
    drum(m, 0.4, 4.2, 0xd2d8df, 0, 0.45, -4.9, 10)
    box(m, 4.6, 0.06, 1.0, SNOWCAP, 0, 0.02, -5.6, bev=0, name='flap')
    for i in range(10): box(m, 0.08, 0.04, 0.9, 0xdfe8f5, -2.1 + i * 0.47, 0.08, -5.6, bev=0, name='corduroy')

@machine('jet')
def _jet(m):
    box(m, 3.4, 0.7, 9.4, 0x2c3038, 0, 1.0, -1.6, bev=0.1, name='frame')
    cab(m, 3.4, 2.1, 2.4, 0x16a085, 0, 1.7, 2.3)
    driver(m, -0.6, 1.9, 2.3)
    lights(m, 3.2, 2.1, 3.54, 0.28); grille(m, 2.0, 0.7, 1.75, 3.53)
    beacon(m, 0, 3.92, 1.8, 1.2)
    box(m, 1.7, 1.2, 2.2, 0x5d6d7e, 0, 1.7, -1.8, bev=0.15, name='turret')
    eng = empty(m, 'engine', 0, 4.2, -1.8)
    cyl(eng, 1.35, 4.6, 0xe3e8ee, 0, 0, 0, 'z', 18, r2=1.1, name='nacelle')
    cyl(eng, 1.45, 0.4, 0x9aa6b4, 0, 0, 2.2, 'z', 18, name='intake')
    cyl(eng, 1.38, 0.3, 0x2f7dff, 0, 0, 0.6, 'z', 18, bev=0.02, name='band')
    cyl(eng, 0.75, 1.2, 0x4f6fa8, 0, 0, -2.8, 'z', 14, r2=0.95, name='nozzle')
    cyl(eng, 0.6, 0.1, 0xff9a3c, 0, 0, -3.42, 'z', 12, glow=True, bev=0, name='afterglow')
    fan = empty(eng, 'fan', 0, 0, 2.3, role='spin', axis='z', rate=25.0, when='work')
    sphere(fan, 0.36, 0x2f7dff, 0, 0, 0.1, sz=1.3, name='spinner')
    for i in range(10):
        box(fan, 0.16, 1.1, 0.05, 0x3d4b58, 0, 0, 0, bev=0, rot=(0, 0.5, i * math.pi * 2 / 10), name='blade')
    for sd in (-1, 1): box(m, 0.4, 2.2, 0.4, 0x59616e, sd * 0.7, 2.4, -1.8, bev=0.06, name='pylon')
    for sd in (-1, 1): box(m, 0.1, 0.32, 4, 0xffc93c, sd * 1.72, 1.25, -2.5, bev=0, name='reflector')
    wheels(m, [-1.62, 1.62], [-5, -3.2, 1.9], 0.84, 0.62)
    box(m, 10, 0.4, 0.5, 0x59616e, 0, 0, 3.8, bev=0.08, name='scraper')
    box(m, 10, 0.1, 0.5, 0xffc93c, 0, 0.4, 3.8, bev=0, name='scrapertop')
    empty(m, 'exhaust', 0, 4.0, -4.9, role='exhaust', shade=0.75)

@machine('melter')
def _melter(m):
    track(m, -4.4, 15, 1.7, 1.6, -3); track(m, 4.4, 15, 1.7, 1.6, -3)
    box(m, 7.4, 2.6, 13, 0x8e44ad, 0, 1.7, -3, bev=0.3, seg=2, name='hull')
    for z in range(-9, 4, 2): box(m, 7.5, 0.1, 0.1, 0x6c3483, 0, 3.0, z, bev=0, name='seam')
    for x in (-2.6, 2.6):
        cyl(m, 1.8, 9, 0xe74c3c, x, 6.1, -4.5, 'z', 18, bev=0.4, bseg=3, name='tank')
        for z in (-7.5, -4.5, -1.5): cyl(m, 1.88, 0.3, 0x922b21, x, 6.1, z, 'z', 18, name='band')
        box(m, 1.7, 0.14, 7.6, SNOWCAP, x, 7.84, -4.5, bev=0.06, name='tanksnow')
        for z in (-8, -1): box(m, 1.2, 1.4, 0.5, 0x5b2c6f, x, 4.3, z, bev=0.08, name='saddle')
    cab(m, 4.6, 2.6, 3.4, 0xf0f3f6, 0, 4.3, 2.2)
    driver(m, -1.0, 4.5, 2.2, 1.3)
    lights(m, 4.4, 5.2, 3.94, 0.35)
    rail(m, -3.6, 3.6, 4.3, -9.4, 0.9); ladder(m, 3.78, 0.2, 0.5, 4.1)
    beacon(m, -1.8, 7.0, 1.6, 1.3); beacon(m, 1.8, 7.0, 1.6, 1.3)
    stack(m, -2.6, 7.9, -8.6, 2.2, 0.35, 0.92); stack(m, 2.6, 7.9, -8.6, 2.2, 0.35, 0.92)
    stack(m, 0, 4.3, -7, 3.2, 0.3, 0.92)
    body_stripe(m, 7.4, 3.6, -9, 1.5)
    box(m, 14, 2.4, 2.4, 0x2f7dff, 0, 0, 5.0, bev=0.25, seg=2, name='scoop')
    box(m, 14.2, 0.32, 2.6, 0xff7a1a, 0, 2.38, 5.0, bev=0.08, name='scooptrim')
    drum(m, 0.9, 13.4, 0xd2d8df, 0, 1.0, 6.1, 20)
    for x in (-7, 7): box(m, 0.22, 2.6, 2.4, 0x2f7dff, x, 0, 5.4, bev=0.06, name='scoopside')

@machine('titan')
def _titan(m):
    track(m, -7, 22, 3.4, 3.4, -4); track(m, 7, 22, 3.4, 3.4, -4)
    box(m, 10.6, 5.6, 18, 0xffc21a, 0, 3.6, -4, bev=0.45, seg=2, name='hull')
    for z in range(-12, 5, 4): box(m, 10.7, 4.6, 0.16, 0xd4a200, 0, 4.0, z, bev=0, name='seam')
    for sd in (-1, 1):
        for i in range(6): box(m, 0.12, 0.36, 2.2, 0x1c1c1c if i % 2 else 0xffc93c, sd * 5.34, 8.2, -11 + i * 2.6, bev=0, name='hazard')
    box(m, 8, 1.2, 9, 0x7d8896, 0, 9.2, -6, bev=0.2, name='deck')
    for i in range(6): box(m, 7.6, 0.18, 0.4, 0x4b5361, 0, 10.4, -9.5 + i * 1.3, bev=0.04, name='grate')
    cab(m, 7, 4.2, 6, 0x2f7dff, 0, 9.2, 0)
    driver(m, -2.0, 9.6, 0.5, 2.0)
    lights(m, 6.6, 11.5, 3.04, 0.5)
    box(m, 5, 0.32, 0.32, 0xfff3c4, 0, 13.6, 1.5, glow=True, bev=0.05, name='floodlights')
    rail(m, -5, 5, 9.2, -10.4, 1.2); ladder(m, 5.42, 3.6, -1, 5.6)
    beacon(m, -3.2, 13.5, -1.5, 2); beacon(m, 3.2, 13.5, -1.5, 2); beacon(m, 0, 10.4, -10, 2)
    stack(m, -3, 10.4, -9, 5, 0.7); stack(m, 3, 10.4, -9, 5, 0.7)
    for k in range(-2, 3):
        z = 8.6 - abs(k) * 0.8
        box(m, 0.5, 4.4, 3.6, 0x59616e, k * 4 - 1.9, 0, z - 1, bev=0.1, name='drumarm')
        drum(m, 1.6, 3.6, 0xb8c2cf, k * 4, 1.8, z, 9)
    box(m, 20.4, 0.8, 1.4, 0xff7a1a, 0, 4.4, 7.0, bev=0.15, name='frontbeam')
    box(m, 20.4, 0.26, 1.4, 0x1c1c1c, 0, 5.2, 7.0, bev=0.04, name='beamtop')
    body_stripe(m, 10.6, 7.0, -12, 4)

@machine('flame')
def _flame(m):
    box(m, 4.4, 1.0, 17, 0x2c3038, 0, 1.4, -2.5, bev=0.15, name='chassis')
    wheels(m, [-2.32, 2.32], [-9.5, -7.4, -5.3, 0.5, 2.6, 4.4], 1.26, 0.92, 0xff5a4e)
    cab(m, 4.6, 3.0, 3.2, 0xd63a2a, 0, 2.4, 4.6)
    driver(m, -1.0, 2.7, 4.6, 1.3)
    tapered(m, 4.6, 4.3, 1.4, 1.7, 1.4, 0xb52e21, 0, 2.4, 6.6, zoff=-0.1, bev=0.2, name='nose')
    grille(m, 3.0, 1.0, 2.6, 7.46); lights(m, 4.2, 3.2, 7.44, 0.4)
    box(m, 4.8, 0.36, 0.5, 0x9aa6b4, 0, 2.0, 7.5, bev=0.12, name='bumper')
    box(m, 3.4, 0.22, 0.22, 0xfff3c4, 0, 5.55, 5.4, glow=True, bev=0.04, name='lightbar')
    beacon(m, -1.8, 5.5, 3.4, 1.6); beacon(m, 1.8, 5.5, 3.4, 1.6)
    for x in (-1.2, 1.2):
        cyl(m, 1.15, 9.5, 0xeef1f4, x, 3.6, -5.5, 'z', 18, bev=0.35, bseg=3, name='fueltank')
        for i in range(5): cyl(m, 1.2, 0.35, 0x1c1c1c if i % 2 else 0xffc93c, x, 3.6, -9.5 + i * 2, 'z', 18, name='hazardband')
        cyl(m, 0.5, 0.3, 0x59616e, x, 3.6, -10.4, 'z', 10, name='tankcap')
        sphere(m, 0.35, 0xff3b1a, x, 4.78, -3.4, sy=0.5, name='flamesign')
    box(m, 3.6, 0.6, 2.4, 0x59616e, 0, 4.7, -1.2, bev=0.12, name='turretbase')
    tur = empty(m, 'turret', 0, 5.6, -1.2)
    tur.rotation_euler = (0.16, 0, 0)
    box(tur, 2.4, 1.6, 2.6, 0x8b2a1f, 0, 0, 0, bev=0.25, seg=2, name='turretbody')
    cyl(tur, 0.55, 7.5, 0x4a4f58, 0, 0.8, 4.6, 'z', 14, r2=0.45, name='barrel')
    for i in range(4): cyl(tur, 0.68, 0.24, 0x2c3038, 0, 0.8, 1.8 + i * 1.6, 'z', 14, name='ring')
    cyl(tur, 0.75, 0.6, 0x1c1c1c, 0, 0.8, 8.5, 'z', 14, r2=0.6, name='nozzle')
    pl = empty(tur, 'pilot', 0, 0.62, 8.95, role='pilot')
    sphere(pl, 0.2, 0x6fc3ff, 0, 0.17, 0, glow=True, name='pilotflame')
    empty(tur, 'fire', 0, 0.8, 8.9, role='fire')
    stack(m, -1.9, 5.4, 2.6, 1.6, 0.25); stack(m, 1.9, 5.4, 2.6, 1.6, 0.25)
    for sd in (-1, 1): box(m, 0.1, 0.42, 7, 0xffc93c, sd * 2.22, 1.6, -5, bev=0, name='reflector')

ORDER = ['shovel', 'wide', 'sled', 'blower', 'atv', 'rider', 'pickup', 'truck', 'loader', 'rotary', 'snowcat', 'jet', 'melter', 'titan', 'flame']

# ---------------------------------------------------------------- build
roots = {}
xoff = 0.0
for mid in ORDER:
    coll = bpy.data.collections.new(mid)
    scene.collection.children.link(coll)
    CUR['coll'] = coll
    r = empty(None, 'M_' + mid)
    r.rotation_mode = 'XYZ'
    r.rotation_euler = (math.pi / 2, 0, 0)
    MACHINES[mid](r)
    roots[mid] = r
bpy.context.view_layer.update()
# lay them out in a row for the .blend (export uses each root's own space, so this doesn't matter in game)
for mid in ORDER:
    r = roots[mid]
    xs = []
    for o in r.children_recursive:
        if o.type == 'MESH':
            for c in o.bound_box: xs.append((o.matrix_world @ Vector(c)).x - r.matrix_world.translation.x)
    w0, w1 = (min(xs), max(xs)) if xs else (-1, 1)
    r.location = (xoff - w0, 0, 0)
    xoff += (w1 - w0) + 2.0
bpy.context.view_layer.update()

# ---------------------------------------------------------------- export to the game
dg = bpy.context.evaluated_depsgraph_get()

def role_of(o, root):
    p = o.parent
    while p is not None and p != root:
        if p.get('role') in ('spin', 'flash', 'chute', 'pilot'): return p
        p = p.parent
    return None

def b64(fmt, arr):
    return base64.b64encode(struct.pack('<%d%s' % (len(arr), fmt), *arr)).decode()

def pack_part(tris):
    """tris: list of (p0, p1, p2, colour, glow) in part space -> compact encoded geometry."""
    pal, palix, verts, vix, idx = [], {}, [], {}, []
    for (a, b, c, col) in tris:
        if col not in palix:
            palix[col] = len(pal); pal.append(col)
        ci = palix[col]
        for p in (a, b, c):
            key = (round(p[0], 4), round(p[1], 4), round(p[2], 4), ci)
            if key not in vix:
                vix[key] = len(verts); verts.append(key)
            idx.append(vix[key])
    rng = max(1e-3, max(abs(v[k]) for v in verts for k in range(3)) * 2.0 * 1.0001)
    q = []
    for v in verts:
        for k in range(3): q.append(max(0, min(65535, round((v[k] / rng + 0.5) * 65535))))
    w = 32 if len(verts) > 65535 else 16
    out = {'r': round(rng, 4), 'v': len(verts), 't': len(idx) // 3,
           'pal': [x for col in pal for x in ((col >> 16) & 255, (col >> 8) & 255, col & 255)],
           'p': b64('H', q), 'c': b64('B', [v[3] for v in verts]), 'i': b64('I' if w == 32 else 'H', idx)}
    if w == 32: out['w'] = 32
    return out

result = {}
stats = []
for mid in ORDER:
    root = roots[mid]
    rinv = root.matrix_world.inverted()
    parts = {}          # key -> {'info':..., 'pv':Vector, 'tris':[]}
    exhaust, fire = [], None
    order = []
    for o in root.children_recursive:
        if o.type == 'EMPTY':
            rl = o.get('role')
            if rl == 'exhaust':
                p = rinv @ o.matrix_world.translation
                exhaust.append([round(p.x, 3), round(p.y, 3), round(p.z, 3), float(o.get('shade', 0.42))])
            elif rl == 'fire':
                p = rinv @ o.matrix_world.translation
                rx = (rinv @ o.matrix_world).to_euler('XYZ').x
                fire = [round(p.x, 3), round(p.y, 3), round(p.z, 3), round(rx, 4)]
            continue
        if o.type != 'MESH': continue
        holder = role_of(o, root)
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        me.calc_loop_triangles()
        M = rinv @ o.matrix_world
        if holder is not None:
            pv = rinv @ holder.matrix_world.translation
            key = holder.name
            info = {'role': holder['role']}
            for k in ('axis', 'rate', 'when'):
                if k in holder: info[k] = holder[k]
        else:
            pv = Vector((0, 0, 0)); key = None; info = None
        for tri in me.loop_triangles:
            mname = me.materials[tri.material_index].name if me.materials else 'c_ffffff'
            glow = mname.startswith('g_')
            col = int(mname[2:8], 16)
            k = (key or 'body') + ('|g' if glow else '')          # glowing faces go in their own part
            if k not in parts:
                parts[k] = {'info': info or {'role': 'static'}, 'pv': pv, 'tris': [], 'glow': glow, 'n': key or 'body'}
                order.append(k)
            P = [M @ me.vertices[vi].co - pv for vi in tri.vertices]
            parts[k]['tris'].append((tuple(P[0]), tuple(P[1]), tuple(P[2]), col))
        ev.to_mesh_clear()
    plist = []
    ntri = 0
    for k in order:
        pt = parts[k]
        enc = pack_part(pt['tris'])
        enc.update(pt['info'])
        enc['n'] = pt['n']
        enc['pv'] = [round(pt['pv'].x, 4), round(pt['pv'].y, 4), round(pt['pv'].z, 4)]
        if pt['glow']: enc['g'] = 1
        ntri += enc['t']
        plist.append(enc)
    result[mid] = {'parts': plist, 'exhaust': exhaust}
    if fire: result[mid]['fire'] = fire
    stats.append((mid, ntri, len(plist)))

out = os.path.join(REPO, 'js', 'machines.js')
with open(out, 'w') as f:
    f.write('// Equipment models designed in Blender (tools/blender/machines.py -> tools/blender/machines.blend), baked for the game.\n')
    f.write('// Each machine: parts [{n = pivot name (parts sharing it move together), role: static|spin|flash|chute|pilot, axis, rate, when, pv = pivot, g = glows,\n')
    f.write('//   r = position range, v = vertices, pal = rgb palette, p/c/i = base64 uint16 xyz, palette index, triangle indices}],\n')
    f.write('//   exhaust [[x, y, z, shade]], fire [x, y, z, tiltX]. Axes: x right, y up, z forward.\n')
    f.write('SNOW.MACHINES = ' + json.dumps(result, separators=(',', ':')) + ';\n')
for s in stats: print('%-8s %6d tris %3d parts' % s)
print('wrote', out, os.path.getsize(out), 'bytes')

blend = os.path.join(HERE, 'machines.blend')
bpy.context.preferences.filepaths.save_version = 0      # no machines.blend1 backup copies
bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
print('saved', blend, os.path.getsize(blend), 'bytes')
