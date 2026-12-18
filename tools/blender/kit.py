# Shared Blender modelling helpers for Snow Day Tycoon (used by machines.py and buildings.py).
# Everything is built inside a root Empty rotated 90 degrees about X, so child coordinates are the game's own axes:
# x = right, y = up, z = forward (Blender -Y). Child rotations use 'ZYX' order, which matches three.js 'XYZ'.
import bpy, bmesh, math, os, sys, json, base64, struct
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))

# ---------------------------------------------------------------- scene
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
bpy.context.preferences.filepaths.save_version = 0      # no .blend1 backup copies

MATS = {}
def mat(c, glow=False, tint=False):
    """c_rrggbb = coloured surface, g_rrggbb = glows, t_rrggbb = recoloured per building by the game (tint)."""
    key = ('g_' if glow else 't_' if tint else 'c_') + '%06x' % c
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

def mesh_obj(parent, name, bm, c, glow=False, bev=0.0, seg=1, angle=40, x=0, y=0, z=0, rot=None, tint=False):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    me.materials.append(mat(c, glow, tint))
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

def box(p, w, h, d, c, x=0, y=0, z=0, bev=None, seg=None, rot=None, glow=False, name='box', tint=False):
    """Box of size w x h x d; (x, y, z) is the centre of its bottom face, like the game's old B()."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts: v.co = Vector((v.co.x * w, v.co.y * h + h / 2, v.co.z * d))
    bev = auto_bev(w, h, d, bev)
    if seg is None: seg = 2 if min(w, h, d) > 0.5 else 1
    return mesh_obj(p, name, bm, c, glow, bev, seg, x=x, y=y, z=z, rot=rot, tint=tint)

def tapered(p, w0, w1, h, d0, d1, c, x=0, y=0, z=0, zoff=0.0, bev=0.06, rot=None, name='taper', tint=False):
    """A box whose top (w1 x d1) is smaller than its bottom (w0 x d0); the top can shift back by zoff."""
    bm = bmesh.new()
    vs = [bm.verts.new(v) for v in [
        (-w0/2, 0, -d0/2), (w0/2, 0, -d0/2), (w0/2, 0, d0/2), (-w0/2, 0, d0/2),
        (-w1/2, h, -d1/2 + zoff), (w1/2, h, -d1/2 + zoff), (w1/2, h, d1/2 + zoff), (-w1/2, h, d1/2 + zoff)]]
    for f in [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]:
        bm.faces.new([vs[i] for i in f])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mesh_obj(p, name, bm, c, False, bev, 1, x=x, y=y, z=z, rot=rot, tint=tint)

def cyl(p, r, length, c, x=0, y=0, z=0, axis='y', seg=12, r2=None, bev=None, glow=False, name='cyl', bseg=1, tint=False):
    """Cylinder centred at (x, y, z) along an axis; r2 is the radius at the +axis end."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg,
                          radius1=r, radius2=(r if r2 is None else r2), depth=length)
    if axis == 'x': bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(math.pi / 2, 3, 'Y'))
    elif axis == 'y': bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(-math.pi / 2, 3, 'X'))
    if bev is None: bev = min(0.1, r * 0.18, length * 0.2)
    return mesh_obj(p, name, bm, c, glow, bev, bseg, angle=50, x=x, y=y, z=z, tint=tint)

def rod(p, a, b, r, c, seg=8, name='rod', bev=0.0):
    """A round bar from point a to point b (game axes, in the parent's space)."""
    a, b = Vector(a), Vector(b)
    d = b - a
    o = cyl(p, r, d.length, c, *((a + b) / 2), 'y', seg, bev=bev, name=name)
    o.rotation_euler = Vector((0, 1, 0)).rotation_difference(d.normalized()).to_euler('ZYX')
    return o

def sphere(p, r, c, x=0, y=0, z=0, sx=1, sy=1, sz=1, glow=False, name='sphere', sub=1):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    for v in bm.verts: v.co = Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz))
    return mesh_obj(p, name, bm, c, glow, x=x, y=y, z=z)

def profile_extrude(p, pts, width, c, x=0, y=0, z=0, bev=0.03, name='profile', rot=None, tint=False):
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
    return mesh_obj(p, name, bm, c, False, bev, 1, angle=50, x=x, y=y, z=z, rot=rot, tint=tint)


def b64(fmt, arr):
    return base64.b64encode(struct.pack('<%d%s' % (len(arr), fmt), *arr)).decode()

def new_root(name):
    """A collection plus a root Empty that maps game axes onto Blender's (y up -> z up)."""
    coll = bpy.data.collections.new(name)
    scene.collection.children.link(coll)
    CUR['coll'] = coll
    r = empty(None, name)
    r.rotation_mode = 'XYZ'
    r.rotation_euler = (math.pi / 2, 0, 0)
    return r

def lay_out_row(roots, gap=2.0):
    """Put the roots side by side along Blender x so the .blend is easy to browse (doesn't affect the export)."""
    bpy.context.view_layer.update()
    xoff = 0.0
    for r in roots:
        xs = []
        for o in r.children_recursive:
            if o.type == 'MESH':
                for c in o.bound_box: xs.append((o.matrix_world @ Vector(c)).x - r.matrix_world.translation.x)
        w0, w1 = (min(xs), max(xs)) if xs else (-1, 1)
        r.location = (xoff - w0, 0, 0)
        xoff += (w1 - w0) + gap
    bpy.context.view_layer.update()


# ---------------------------------------------------------------- exporters
PART_ROLES = ('spin', 'flash', 'chute', 'pilot', 'pivot')

def role_of(o, root):
    p = o.parent
    while p is not None and p != root:
        if p.get('role') in PART_ROLES: return p
        p = p.parent
    return None

def pack_part(tris):
    """tris: list of (p0, p1, p2, colour) in part space -> compact encoded geometry (centred positions)."""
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

def export_parts(root):
    """A model with moving parts: static body + one part per Empty with a role (pivot = the Empty's position).
    Returns {'parts': [...], 'exhaust': [...], 'fire'?: [...]} as js/machines.js uses."""
    dg = bpy.context.evaluated_depsgraph_get()
    rinv = root.matrix_world.inverted()
    parts, order = {}, []
    exhaust, fire = [], None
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
    for k in order:
        pt = parts[k]
        enc = pack_part(pt['tris'])
        enc.update(pt['info'])
        enc['n'] = pt['n']
        enc['pv'] = [round(pt['pv'].x, 4), round(pt['pv'].y, 4), round(pt['pv'].z, 4)]
        if pt['glow']: enc['g'] = 1
        plist.append(enc)
    res = {'parts': plist, 'exhaust': exhaust}
    if fire: res['fire'] = fire
    return res

def export_static(root, W=1.0, H=1.0, D=1.0):
    """One static model in the js/models.js format (y from 0 up, x/z centred), divided by W/H/D.
    pal = [r,g,b,tintable]*: materials named t_rrggbb are recoloured per instance by the game."""
    dg = bpy.context.evaluated_depsgraph_get()
    rinv = root.matrix_world.inverted()
    pal, palix, verts, vix, idx = [], {}, [], {}, []
    for o in root.children_recursive:
        if o.type != 'MESH': continue
        ev = o.evaluated_get(dg)
        me = ev.to_mesh(); me.calc_loop_triangles()
        M = rinv @ o.matrix_world
        for tri in me.loop_triangles:
            mname = me.materials[tri.material_index].name
            col, tint = int(mname[2:8], 16), 1 if mname.startswith('t_') else 0
            key = (col, tint)
            if key not in palix: palix[key] = len(pal); pal.append(key)
            ci = palix[key]
            for vi in tri.vertices:
                p = M @ me.vertices[vi].co
                v = (round(p.x / W, 5), round(max(0.0, p.y) / H, 5), round(p.z / D, 5), ci)
                if v not in vix: vix[v] = len(verts); verts.append(v)
                idx.append(vix[v])
        ev.to_mesh_clear()
    r = max(max(2 * abs(v[0]), v[1], 2 * abs(v[2])) for v in verts) * 1.0001
    q = []
    for v in verts:
        q += [round((v[0] / r + 0.5) * 65535), round(v[1] / r * 65535), round((v[2] / r + 0.5) * 65535)]
    w = 32 if len(verts) > 65535 else 16
    return {'d': [1, 1, 1], 'r': round(r, 5), 'v': len(verts), 't': len(idx) // 3,
            'pal': [x for (c, t) in pal for x in ((c >> 16) & 255, (c >> 8) & 255, c & 255, t)],
            'p': b64('H', q), 'c': b64('B', [v[3] for v in verts]), 'i': b64('I' if w == 32 else 'H', idx), 'w': w}

def save_js(name, header, body):
    out = os.path.join(REPO, 'js', name)
    with open(out, 'w') as f:
        f.write(header + body + '\n')
    print('wrote', out, os.path.getsize(out), 'bytes')

def save_blend(name):
    blend = os.path.join(HERE, name)
    bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
    print('saved', blend, os.path.getsize(blend), 'bytes')
