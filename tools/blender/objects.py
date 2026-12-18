# Snow Day Tycoon - your company's buildings, gadgets, treasures, the yeti and small things around town, built in Blender.
#
# Run with Blender's Python (Blender 4.2+ or the `bpy` pip module):
#   blender --background --python tools/blender/objects.py
#   python tools/blender/objects.py            (with `pip install bpy`)
#
# It writes:
#   tools/blender/objects.blend   everything side by side, editable in Blender
#   js/objects.js                 baked models: static ones added to SNOW.MODELS, the yeti (moving limbs) in SNOW.RIGS
#
# Model keys (all in metres, game axes: x right, y up, z forward):
#   depot-0 .. depot-6   the Snow Day Co. depot at each business rank, in the depot's own space (its street side is -z)
#   fac-<id>, branch     campus facilities (10 x 11 m plot) and the branch office, front +z
#   g-<id>               gadgets in the player's space (feet at y = 0, facing +z)
#   t-<id>               treasures that pop out of the snow
#   x-barricade, x-stake, x-deadtree   barricade boards (above the posts), border pole (6.1 m), dead tree
import bpy, bmesh, math, os, sys, json
from mathutils import Matrix, Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

SNOW = 0xf4f8ff
GLASS, GLASS2 = 0x7cc4ff, 0xbfe6ff
WHITE, TRIM = 0xffffff, 0xf2f2ee
WALL, WALL2, DARK = 0x4a9cf0, 0x3577c4, 0x2a3a52
DOOR, DOOR2 = 0xffb43a, 0xe0902a
WOOD, WOOD2 = 0xa8703c, 0x8a5a2e
GOLD, GOLD2 = 0xffc93c, 0xe0a820
RED = 0xff5a4a

def snowcap(p, w, d, y, x=0, z=0, t=0.35):
    box(p, w - 0.3, t, d - 0.3, SNOW, x, y, z, bev=min(0.25, t * 0.7), seg=2, name='snow')

def glass_bands(p, x0, x1, z0, z1, y0, y1, step, col=GLASS2, h=1.4):
    """Window bands round all four faces of a block."""
    y = y0
    while y < y1 - 1:
        box(p, x1 - x0 - 0.6, h, 0.12, col, (x0 + x1) / 2, y, z0 - 0.04, bev=0.03, name='band')
        box(p, x1 - x0 - 0.6, h, 0.12, col, (x0 + x1) / 2, y, z1 + 0.04, bev=0.03, name='band')
        box(p, 0.12, h, z1 - z0 - 0.6, col, x0 - 0.04, y, (z0 + z1) / 2, bev=0.03, name='band')
        box(p, 0.12, h, z1 - z0 - 0.6, col, x1 + 0.04, y, (z0 + z1) / 2, bev=0.03, name='band')
        y += step

def win(p, x, y, z, w, h, sd=-1, col=GLASS):
    """Window with a white frame on a wall facing sd*z (sd = -1 for the depot's street side)."""
    box(p, w + 0.3, h + 0.3, 0.1, TRIM, x, y - 0.15, z + sd * 0.05, bev=0.03, name='frame')
    box(p, w, h, 0.14, col, x, y, z + sd * 0.09, bev=0.02, name='glass')

def roller_door(p, x, z, w, h, c=DOOR, rib=DOOR2, sd=-1):
    box(p, w + 0.6, h + 0.4, 0.3, TRIM, x, 0, z + sd * 0.05, bev=0.06, name='doorframe')
    box(p, w, h, 0.2, c, x, 0, z + sd * 0.15, bev=0.03, name='rollerdoor')
    k = 1
    while k * 0.9 < h - 0.2:
        box(p, w - 0.1, 0.1, 0.22, rib, x, k * 0.9, z + sd * 0.17, bev=0, name='rib'); k += 1
    box(p, 0.9, 0.4, 0.7, DARK, x, h + 0.75, z + sd * 0.35, bev=0.08, name='doorlamp')
    box(p, 0.7, 0.06, 0.5, 0xfff1a8, x, h + 0.72, z + sd * 0.45, bev=0, name='doorlampglass')

def cone(p, x, z, s=1.0):
    box(p, 0.75 * s, 0.1, 0.75 * s, 0xff7a2a, x, 0, z, bev=0.03, name='conebase')
    cyl(p, 0.36 * s, 0.85 * s, 0xff7a2a, x, 0.1 + 0.42 * s, z, 'y', 10, r2=0.08 * s, bev=0, name='cone')
    cyl(p, 0.23 * s, 0.16 * s, WHITE, x, 0.1 + 0.42 * s, z, 'y', 10, bev=0, name='conestripe')

def flagpole(p, x, z, h, col):
    cyl(p, 0.14, h, 0xdfe6ee, x, h / 2, z, 'y', 8, name='pole')
    sphere(p, 0.22, GOLD, x, h + 0.1, z, name='finial')
    box(p, 2.6, 1.6, 0.08, col, x + 1.45, h - 2.0, z, bev=0.03, name='flag')
    sphere(p, 0.35, WHITE, x + 1.45, h - 1.2, z, sz=0.25, name='flaglogo')

def pile(p, x, z, s):
    sphere(p, s, SNOW, x, 0, z, sy=0.55, sub=2, name='pile')

def pitched(p, w, h, d, c, x, y, z, eave=0.4, snow=True):
    """Pitched roof with its ridge along x."""
    profile_extrude(p, [(-d / 2 - eave, 0), (d / 2 + eave, 0), (0, h)], w + eave * 2, c, x, y, z, bev=0.04, name='roof')
    if snow:
        s = 0.84
        profile_extrude(p, [(-(d / 2 + eave) * s, h * (1 - s) + 0.08), ((d / 2 + eave) * s, h * (1 - s) + 0.08), (0, h + 0.2)],
                        w + eave * 2 - 0.25, SNOW, x, y, z, bev=0.05, name='roofsnow')

# ---------------------------------------------------------------- the depot (7 stages)
DW, DD = 32, 14            # building footprint; the street side is -z (F)
F = -DD / 2
FLAG = (24, -10)
STAGE_FLAG = [None, None, WALL, WALL, RED, RED, GOLD]

def depot_fence(p):
    hw, hd = DW / 2, DD / 2
    x = -hw
    while x <= hw + 0.01:
        for z in (-hd, hd):
            box(p, 0.28, 1.45, 0.28, WOOD2, x, 0, z, bev=0.04, name='fencepost')
            box(p, 0.36, 0.14, 0.36, SNOW, x, 1.45, z, bev=0.05, name='postsnow')
        x += 2
    z = -hd + 2
    while z < hd:
        for x in (-hw, hw):
            box(p, 0.28, 1.45, 0.28, WOOD2, x, 0, z, bev=0.04, name='fencepost')
        z += 2
    for y in (0.5, 1.05):
        box(p, hw - 2, 0.18, 0.12, WOOD, -(hw + 2) / 2, y, -hd, bev=0.02, name='rail')
        box(p, hw - 2, 0.18, 0.12, WOOD, (hw + 2) / 2, y, -hd, bev=0.02, name='rail')
        box(p, DW, 0.18, 0.12, WOOD, 0, y, hd, bev=0.02, name='rail')
        box(p, 0.12, 0.18, DD, WOOD, -hw, y, 0, bev=0.02, name='rail')
        box(p, 0.12, 0.18, DD, WOOD, hw, y, 0, bev=0.02, name='rail')

def garden_shed(p, x, z):
    box(p, 6, 3, 5, 0xd8604a, x, 0, z, bev=0.15, seg=2, name='shed')
    for i in range(7): box(p, 0.08, 2.9, 0.08, 0xb84a38, x - 2.7 + i * 0.9, 0.05, z - 2.52, bev=0, name='plank')
    box(p, 1.6, 2.3, 0.2, WOOD2, x - 1, 0, z - 2.55, bev=0.04, name='sheddoor')
    sphere(p, 0.09, GOLD, x - 0.4, 1.1, z - 2.7, name='knob')
    win(p, x + 1.5, 1.3, z - 2.5, 1.0, 0.8)
    pitched(p, 6, 1.4, 5, 0x7a4a2a, x, 3.0, z, eave=0.35)

def wood_sign(p):
    for x in (-4.2, 4.2): box(p, 0.28, 2.95, 0.28, WOOD2, x, 0, F - 0.6, bev=0.04, name='signpost')
    box(p, 8.4, 1.7, 0.12, WOOD2, 0, 1.35, F - 0.62, bev=0.04, name='signback')
    box(p, 8.6, 0.18, 0.4, SNOW, 0, 3.05, F - 0.62, bev=0.06, name='signsnow')

def yard_bits(p):
    # shovel leaning on the fence, a wheelbarrow and a bucket of salt
    box(p, 0.12, 1.8, 0.12, WOOD, -7, 0.1, F + 0.35, rot=(0, 0, 0.2), bev=0.02, name='shovelshaft')
    box(p, 0.55, 0.7, 0.08, 0x8a95a5, -7.0, 0, F + 0.45, bev=0.02, name='shovelblade')
    box(p, 1.4, 0.6, 1.0, 0x3fa2ff, 7, 0.4, F + 1.4, bev=0.12, name='barrow')
    cyl(p, 0.3, 0.16, 0x222222, 7, 0.3, F + 0.7, 'x', 10, name='barrowwheel')
    for dx in (-0.4, 0.4): box(p, 0.08, 0.08, 1.2, 0x5b6b86, 7 + dx, 0.6, F + 2.3, bev=0, name='handle')
    cyl(p, 0.4, 0.7, 0xff5a4a, 9.5, 0.35, F + 1.2, 'y', 10, name='bucket')
    cyl(p, 0.35, 0.15, 0xe9e2d0, 9.5, 0.72, F + 1.2, 'y', 10, name='salt')

def hall(p, w, x, h=7.0):
    box(p, w, h, DD, WALL, x, 0, 0, bev=0.3, seg=2, name='hall')
    box(p, w + 0.3, 0.6, DD + 0.3, WALL2, x, 0, 0, bev=0.1, name='plinth')
    box(p, w + 0.6, 0.5, DD + 0.6, TRIM, x, h - 0.1, 0, bev=0.12, name='eave')
    snowcap(p, w + 0.4, DD + 0.4, h + 0.35, x, 0, t=0.45)
    for k in range(int(w / 4)):
        box(p, 0.16, h - 0.8, 0.1, 0x3f8ae0, x - w / 2 + 2 + k * 4, 0.6, F - 0.03, bev=0, name='panelline')

def lot_extras(p):
    # salt dome at (-22, 2) and a fuel pump island at (22, 0) (depot space)
    sphere(p, 5, 0xe9e2d0, -22, 0, 2, sy=0.8, sub=2, name='saltdome')
    sphere(p, 3.6, SNOW, -22, 2.0, 2, sy=0.55, sub=2, name='saltsnow')
    box(p, 3, 2.6, 0.4, WOOD2, -22, 0, -2.9, bev=0.08, name='domedoor')
    box(p, 3.4, 0.3, 0.6, WOOD, -22, 2.6, -2.9, bev=0.05, name='domelintel')
    box(p, 2.0, 0.3, 3.2, 0xbfc6d4, 22, 0, 0, bev=0.08, name='island')
    box(p, 1.4, 2.2, 0.9, RED, 22, 0.3, 0, bev=0.15, seg=2, name='pump')
    box(p, 1.0, 0.6, 0.12, 0xfff1a8, 22, 1.6, -0.48, bev=0.02, name='pumpscreen')
    box(p, 4.2, 0.4, 3.2, TRIM, 22, 3.2, 0, bev=0.1, name='pumproof')
    box(p, 4.3, 0.3, 3.3, RED, 22, 3.3, 0, bev=0.05, name='pumproofband')
    box(p, 3.9, 0.22, 2.9, SNOW, 22, 3.6, 0, bev=0.08, name='pumpsnow')
    for x in (20.4, 23.6):
        for z in (-1.2, 1.2): box(p, 0.25, 3.2, 0.25, TRIM, x, 0, z, bev=0.04, name='pumppost')

def cones_and_flag(p, s):
    for x, z in ((-15, F - 2), (-14, F - 2.6), (15, F - 2.2)): cone(p, x, z)
    flagpole(p, FLAG[0], FLAG[1], 10, STAGE_FLAG[s])

def garages(p, xs):
    for x in xs: roller_door(p, x, F, 4.8, 4.8)

def office_door(p, x):
    box(p, 3.2, 3.8, 0.3, TRIM, x, 0, F - 0.05, bev=0.06, name='officeframe')
    box(p, 2.6, 3.3, 0.2, GLASS, x, 0, F - 0.15, bev=0.03, name='officedoor')
    box(p, 0.14, 3.3, 0.24, TRIM, x, 0, F - 0.17, bev=0, name='doorsplit')
    box(p, 3.2, 2.2, 0.2, GLASS, x, 4.0, F - 0.15, bev=0.03, name='officewindow')
    box(p, 4.6, 0.35, 1.8, RED, x, 3.75, F - 0.9, bev=0.1, name='awning')
    for i in range(5): box(p, 0.46, 0.36, 1.82, WHITE, x - 1.84 + i * 0.92, 3.75, F - 0.9, bev=0, name='awningstripe')
    box(p, 4.6, 0.22, 1.8, SNOW, x, 4.1, F - 0.9, bev=0.08, name='awningsnow')

def roof_sign_frame(p, w, h, x, y):
    box(p, w, h, 0.6, TRIM, x, y, F + 0.6, bev=0.12, name='signboard')
    for dx in (-w / 2 + 1.5, w / 2 - 1.5):
        box(p, 0.3, 1.2, 0.3, DARK, x + dx, y - 0.5, F + 1.3, bev=0.04, name='signleg')
    box(p, w - 0.2, 0.2, 0.7, SNOW, x, y + h, F + 0.6, bev=0.06, name='signsnow')

def ac_unit(p, x, y, z):
    box(p, 2.2, 1.4, 2.2, 0xd7dfea, x, y, z, bev=0.15, name='ac')
    cyl(p, 0.7, 0.1, 0x8a95a5, x, y + 1.42, z, 'y', 12, name='fan')
    box(p, 2.0, 0.25, 2.0, SNOW, x, y + 1.45, z, bev=0.08, name='acsnow')

def depot_stage(p, s):
    if s <= 1:
        depot_fence(p)
        garden_shed(p, -2 if s == 0 else -11, 0)
        for x, z, r in ((9, 3, 2.2), (12, -2, 1.6), (-12, 4, 1.8), (5, 5, 1.4)):
            if s == 0 or x < 0: pile(p, x, z, r)
        wood_sign(p)
        yard_bits(p)
        if s == 1:                                # a small one-door garage
            box(p, 14, 4.6, 10, WALL, 5, 0, -1, bev=0.25, seg=2, name='garage')
            box(p, 14.3, 0.5, 10.3, WALL2, 5, 0, -1, bev=0.1, name='plinth')
            box(p, 14.6, 0.4, 10.6, TRIM, 5, 4.5, -1, bev=0.1, name='eave')
            snowcap(p, 14.4, 10.4, 4.85, 5, -1)
            roller_door(p, 5, -6.0, 5.0, 3.6)
            win(p, 10, 1.6, -6.0, 1.6, 1.2)
            box(p, 9.4, 2.0, 0.2, TRIM, 5, 3.6, -6.12, bev=0.05, name='signboard')
        return
    h = 7.0
    hallW, hallX = (14, -(DW / 2) + 7) if s >= 5 else (DW, 0)
    hall(p, hallW, hallX, h)
    garages(p, [-13, -6.5] if s >= 5 else [-11, -4, 3])
    if s < 4:
        roof_sign_frame(p, 19, 3.6, 0, h + 0.6)
        office_door(p, 10.5)
        ac_unit(p, -10, h + 0.5, 3)
    elif s == 4:
        roof_sign_frame(p, 13, 2.6, -8, h + 0.6)
    if s == 3:                                    # upstairs office at the back right
        box(p, 12, 4, 7, WALL2, 10, h + 0.5, 3, bev=0.2, seg=2, name='office')
        snowcap(p, 12.4, 7.4, h + 4.45, 10, 3)
        glass_bands(p, 4, 16, -0.5, 6.5, h + 1.6, h + 4.2, 2)
    if s == 4:                                    # office tower on the right end
        th = 28
        box(p, 12, th, 12, 0x3f86d8, 10, 0, 1, bev=0.3, seg=2, name='tower')
        box(p, 12.6, 0.5, 12.6, TRIM, 10, th, 1, bev=0.1, name='towercap')
        snowcap(p, 12.4, 12.4, th + 0.45, 10, 1)
        glass_bands(p, 4, 16, -5, 7, 8.5, th - 4, 2.6)
        cyl(p, 0.16, 6, 0xdfe6ee, 13, th + 3.5, 4, 'y', 8, name='antenna')
        sphere(p, 0.4, RED, 13, th + 6.6, 4, glow=True, name='antennalight')
        box(p, 11, 2.8, 0.5, TRIM, 10, th - 3.4, -5.3, bev=0.1, name='towersignboard')
        box(p, 3.4, 4.0, 0.4, TRIM, 10, 0, -5.1, bev=0.06, name='towerdoorframe')
        box(p, 2.6, 3.4, 0.3, GLASS, 10, 0, -5.2, bev=0.03, name='towerdoor')
        box(p, 5, 0.35, 2.2, RED, 10, 4.1, -6.0, bev=0.1, name='towercanopy')
        box(p, 4.8, 0.2, 2.0, SNOW, 10, 4.45, -6.0, bev=0.06, name='towercanopysnow')
    if s >= 5:                                    # glass headquarters with a helipad
        th, cx, gold = 44, 6, s >= 6
        frame = GOLD if gold else TRIM
        box(p, 18, th, 14, GLASS, cx, 0, 0, bev=0.3, seg=2, name='hq')
        box(p, 18.6, 0.6, 14.6, frame, cx, th, 0, bev=0.15, name='hqcap')
        glass_bands(p, cx - 9, cx + 9, -7, 7, 3, th - 8, 2.4)
        x = cx - 9
        while x <= cx + 9.01:
            box(p, 0.28, th, 0.28, frame, x, 0, -7.1, bev=0.03, name='mullion')
            box(p, 0.28, th, 0.28, frame, x, 0, 7.1, bev=0.03, name='mullion')
            x += 3
        for z in (-4, -1, 2, 5):
            box(p, 0.28, th, 0.28, frame, cx - 9.1, 0, z, bev=0.03, name='mullion')
            box(p, 0.28, th, 0.28, frame, cx + 9.1, 0, z, bev=0.03, name='mullion')
        box(p, 14, 3, 10, GOLD if gold else 0x3f86d8, cx, th + 0.6, 0, bev=0.25, seg=2, name='crown')
        snowcap(p, 14.4, 10.4, th + 3.55, cx, 0, t=0.3)
        cyl(p, 4.4, 0.25, 0x5b6577, cx, th + 4.0, 0, 'y', 24, name='helipad')
        cyl(p, 3.9, 0.06, 0xffd43a if gold else WHITE, cx, th + 4.15, 0, 'y', 24, bev=0, name='padring')
        cyl(p, 3.6, 0.08, 0x5b6577, cx, th + 4.17, 0, 'y', 24, bev=0, name='padinner')
        for dx in (-1.2, 1.2): box(p, 0.6, 0.06, 3.6, WHITE, cx + dx, th + 4.25, 0, bev=0, name='H')
        box(p, 1.8, 0.06, 0.6, WHITE, cx, th + 4.25, 0, bev=0, name='H')
        cyl(p, 0.16, 4, 0xdfe6ee, cx + 6, th + 5.6, 4, 'y', 8, name='antenna')
        sphere(p, 0.5, GOLD if gold else RED, cx + 6, th + 7.8, 4, glow=True, name='antennalight')
        box(p, 8, 4.5, 2.4, frame, cx, 0, -8, bev=0.2, seg=2, name='entrance')
        box(p, 6, 3.6, 0.2, GLASS, cx, 0, -9.25, bev=0.03, name='entrancedoor')
        snowcap(p, 9, 3.2, 4.5, cx, -8.2, t=0.4)
        box(p, 15, 3.2, 0.5, frame, cx, th - 7, -7.3, bev=0.1, name='logoboard')
        for dx in (-5.5, 5.5): box(p, 2.2, 0.8, 0.8, 0x3a7a3a, cx + dx, 0, -9.5, bev=0.15, name='planter')
        if gold:                                    # golden shovel statue by the lot (depot space x 22, z -5)
            box(p, 2.4, 1.2, 2.4, 0xdfe6ee, 22, 0, -5, bev=0.12, name='plinth')
            box(p, 0.32, 4.6, 0.32, GOLD, 22, 1.3, -5, rot=(0, 0, 0.25), bev=0.04, name='statueshaft')
            box(p, 1.7, 1.9, 0.32, GOLD, 21.35, 0.7, -5, rot=(0, 0, 0.25), bev=0.1, name='statueblade')
            box(p, 1.1, 0.3, 0.3, GOLD, 22.55, 5.6, -5, rot=(0, 0, 0.25), bev=0.06, name='statuegrip')
    if s >= 3: lot_extras(p)
    cones_and_flag(p, s)

# ---------------------------------------------------------------- campus facilities (10 x 11 m, front +z)
def fac_base(p, h, col):
    box(p, 10, h, 11, col, 0, 0, 0, bev=0.3, seg=2, name='walls')
    box(p, 10.3, 0.5, 11.3, 0x3d4a5e, 0, 0, 0, bev=0.1, name='plinth')
    box(p, 10.4, 0.4, 11.4, TRIM, 0, h - 0.2, 0, bev=0.1, name='eave')
    snowcap(p, 10.2, 11.2, h + 0.15)

def fdoor(p, x, w=1.6, h=2.6, c=0x5b4636):
    box(p, w + 0.4, h + 0.2, 0.15, TRIM, x, 0, 5.55, bev=0.04, name='doorframe')
    box(p, w, h, 0.22, c, x, 0, 5.6, bev=0.04, name='door')
    sphere(p, 0.09, GOLD, x + w * 0.3, h * 0.45, 5.75, name='knob')

FAC = {}
def fac(fid):
    def deco(fn): FAC[fid] = fn; return fn
    return deco

@fac('garage')
def _f_garage(p):
    col = 0x5b7fb8; fac_base(p, 5, col)
    roller_door(p, -0.8, 5.5, 6.4, 3.6, c=0xf2f2f2, rib=0xb0b8c4, sd=1)
    fdoor(p, 4.2, 1.2, 2.4)
    for i, y in enumerate((0, 0.32, 0.64)):
        cyl(p, 0.55, 0.3, 0x262a33, -4.3, y + 0.15, 6.6, 'y', 14, name='tyre')
    for x in (3.4, 4.4): cyl(p, 0.42, 1.1, 0x3fa2ff if x < 4 else RED, x, 0.55, -5.0, 'y', 12, name='drum')
    box(p, 0.5, 2.2, 0.5, 0x8a95a5, 0, 5.2, -2, bev=0.06, name='chimney')
    box(p, 3.4, 1.1, 0.2, WHITE, -0.8, 4.0, 5.72, bev=0.04, name='wrenchboard')
    box(p, 2.2, 0.3, 0.1, 0x5b6b86, -0.8, 4.4, 5.85, rot=(0, 0, 0.4), bev=0.03, name='wrench')

@fac('fueldepot')
def _f_fuel(p):
    col = 0xff7a3c; fac_base(p, 5, col)
    for x in (-2.4, 2.4):
        for z in (-2.5, 2.5): box(p, 1.2, 0.8, 0.5, 0x5b6b86, x, 5.1, z, bev=0.06, name='cradle')
        cyl(p, 1.6, 7.0, 0xf2f2f2, x, 7.3, 0, 'z', 18, bev=0.5, bseg=3, name='tank')
        cyl(p, 1.65, 0.3, RED, x, 7.3, 0, 'z', 18, name='tankband')
        box(p, 1.4, 0.2, 5.4, SNOW, x, 8.8, 0, bev=0.08, name='tanksnow')
    for x in (-2, 2):
        box(p, 1.0, 1.9, 0.8, RED if x < 0 else 0x2f80ff, x, 0, 7.2, bev=0.14, name='pump')
        box(p, 0.8, 0.5, 0.1, 0xfff1a8, x, 1.2, 7.62, bev=0, name='pumpscreen')
    box(p, 6.2, 0.4, 2.6, WHITE, 0, 3.6, 7.0, bev=0.1, name='canopy')
    box(p, 6.0, 0.2, 2.4, SNOW, 0, 4.0, 7.0, bev=0.06, name='canopysnow')
    for x in (-2.8, 2.8): box(p, 0.22, 3.6, 0.22, 0xdddddd, x, 0, 8.0, bev=0.03, name='post')
    fdoor(p, 3.8, 1.2, 2.4)

@fac('breakroom')
def _f_break(p):
    col = 0xb27cff; fac_base(p, 5, col)
    for x in (-2.5, 2.5): win(p, x, 1.4, 5.5, 3.0, 2.0, sd=1, col=0xfff1a8)
    fdoor(p, 0, 1.4, 2.5)
    box(p, 1.0, 2.6, 1.0, 0x9a7a6a, 3, 4.6, -3, bev=0.1, name='chimney')
    box(p, 1.2, 0.3, 1.2, SNOW, 3, 7.2, -3, bev=0.08, name='chimneysnow')
    box(p, 3.6, 0.5, 0.9, WOOD, -2.5, 0.4, 7.0, bev=0.1, name='bench')
    for x in (-3.9, -1.1): box(p, 0.2, 0.4, 0.7, WOOD2, x, 0, 7.0, bev=0.02, name='benchleg')
    cyl(p, 0.8, 0.9, WHITE, 0, 5.7, 5.2, 'y', 14, name='mug')            # big coffee mug sign on the roof edge
    cyl(p, 0.65, 0.1, 0x6b3a22, 0, 6.12, 5.2, 'y', 14, bev=0, name='coffee')
    cyl(p, 0.35, 0.12, WHITE, 0.85, 5.7, 5.2, 'z', 10, bev=0, name='mughandle')

@fac('training')
def _f_training(p):
    col = 0x3fae5a; fac_base(p, 5, col)
    fdoor(p, 0)
    box(p, 8.5, 0.08, 3.2, 0xbfc6d4, 0, 0, 7.2, bev=0.02, name='track')
    box(p, 8.5, 0.1, 0.3, 0xffd43a, 0, 0.02, 7.2, bev=0, name='line')
    for x in (-3, 0, 3): cone(p, x, 7.2, 0.8)
    for x in (-1.5, 1.5):                                                 # little hurdles
        for dz in (-0.8, 0.8): box(p, 0.1, 0.8, 0.1, WHITE, x, 0, 6.2 + dz, bev=0, name='hurdleleg')
        box(p, 0.15, 0.18, 1.8, RED, x, 0.7, 6.2, bev=0.03, name='hurdlebar')
    for x in (-3, 0, 3): win(p, x, 2.4, 5.5, 1.6, 1.2, sd=1)
    box(p, 0.2, 4.0, 0.2, WHITE, 4.2, 5.0, 4.4, bev=0, name='whistlepole')
    sphere(p, 0.5, 0xffd43a, 4.2, 9.1, 4.4, name='whistle')

@fac('office')
def _f_office(p):
    col = 0xffb13c; fac_base(p, 7.5, col)
    for r in range(2):
        for c in range(3): win(p, -3 + c * 3, 1.6 + r * 2.8, 5.5, 2.0, 1.5, sd=1)
    fdoor(p, 0, 1.6, 2.6, GLASS)
    box(p, 3.4, 0.3, 1.6, 0x3d4a5e, 0, 2.9, 6.3, bev=0.06, name='canopy')
    box(p, 3.2, 0.18, 1.4, SNOW, 0, 3.2, 6.3, bev=0.05, name='canopysnow')
    for i in range(3):                                                   # stack of folders on the roof edge sign
        box(p, 1.6, 0.35, 1.1, [0xff5a4a, 0x3fa2ff, 0x3fae5a][i], -3.2, 7.8 + i * 0.36, 4.0, rot=(0, i * 0.15, 0), bev=0.05, name='folder')

@fac('marketing')
def _f_marketing(p):
    col = 0xff5a8a; fac_base(p, 7.5, col)
    for r in range(2):
        for c in range(3): win(p, -3 + c * 3, 1.6 + r * 2.8, 5.5, 2.0, 1.5, sd=1)
    fdoor(p, 0, 1.6, 2.6, GLASS)
    for x in (-3, 3): box(p, 0.3, 3.0, 0.3, 0x5b6b86, x, 7.6, -3.0, bev=0.04, name='billboardleg')
    box(p, 8.4, 3.2, 0.35, WHITE, 0, 9.4, -3.0, bev=0.08, name='billboard')
    for i, c in enumerate((0xffd43a, 0x3fa2ff, 0x3fae5a, 0xff5a4a)):
        box(p, 1.7, 2.4, 0.1, c, -3 + i * 2, 9.8, -2.78, bev=0.02, name='ad')
    box(p, 8.2, 0.25, 0.6, SNOW, 0, 12.6, -3.0, bev=0.06, name='billboardsnow')
    cyl(p, 0.35, 1.4, 0xf2f2f2, 3.6, 8.7, 4.0, 'z', 12, r2=1.0, name='megaphone')

@fac('lab')
def _f_lab(p):
    col = 0x2ec4b6; fac_base(p, 6, col)
    sphere(p, 3.2, 0xdff6f2, 0, 6.1, -1, sy=0.8, sub=2, name='dome')
    sphere(p, 3.25, GLASS2, 0, 6.1, -1, sy=0.4, sub=2, name='domeglass')
    cyl(p, 0.15, 3, 0x9aa6b8, 3.5, 7.6, 3.5, 'y', 8, name='antenna')
    sphere(p, 0.3, 0xff5a4a, 3.5, 9.2, 3.5, glow=True, name='blink')
    cyl(p, 1.2, 0.25, 0xdfe6ee, -3.3, 7.3, 3.3, 'y', 14, name='dish')
    for i in range(3): cyl(p, 0.14, 4.0, 0x9aa6b8, -4.0 + i * 0.4, 3.5, 5.6, 'y', 8, name='pipe')
    for c in range(3): win(p, -2.5 + c * 2.5, 2.0, 5.5, 1.5, 1.6, sd=1, col=0x9ff0e6)
    fdoor(p, 3.6, 1.4, 2.6, 0xdff6f2)
    for x, c in ((-1.0, 0x3fae5a), (-0.3, 0xff5a8a), (0.4, 0x3fa2ff)):    # bubbling flasks by the door
        cyl(p, 0.25, 0.6, c, x - 2.6, 0.3, 6.4, 'y', 10, r2=0.1, name='flask')

@fac('saltbarn')
def _f_salt(p):
    box(p, 10, 2.5, 11, WOOD, 0, 0, 0, bev=0.2, seg=2, name='walls')
    for i in range(10): box(p, 0.1, 2.4, 0.1, WOOD2, -4.5 + i, 0.05, 5.52, bev=0, name='plank')
    cyl(p, 6.0, 6.5, 0xeee6d8, 0, 5.7, 0, 'y', 12, r2=0.6, bev=0.15, name='saltcone')
    cyl(p, 3.2, 2.5, SNOW, 0, 8.0, 0, 'y', 12, r2=0.5, bev=0.1, name='conesnow')
    box(p, 4.0, 2.4, 0.3, 0x6b4a2a, 0, 0, 5.6, bev=0.05, name='barndoor')
    for a in (0.55, -0.55): box(p, 0.18, 2.8, 0.1, WHITE, 0, -0.2, 5.78, rot=(0, 0, a), bev=0, name='brace')
    for x in (3.3, 4.2): sphere(p, 0.45, 0xe9e2d0, x, 0, 6.6, sy=0.7, name='saltbag')

def _branch(p):
    box(p, 9, 4.5, 7, 0x2f6fd0, 0, 0, 0, bev=0.25, seg=2, name='walls')
    box(p, 9.3, 0.45, 7.3, 0x23344d, 0, 0, 0, bev=0.08, name='plinth')
    pitched(p, 9, 1.8, 7, 0x23344d, 0, 4.5, 0, eave=0.35)
    box(p, 7, 1.2, 0.3, WHITE, 0, 3.0, 3.6, bev=0.06, name='signband')
    for i in range(6): box(p, 0.7, 0.6, 0.1, 0x2f6fd0, -2.5 + i, 3.3, 3.78, bev=0, name='letter')
    box(p, 1.4, 2.4, 0.3, 0x22324f, -2.5, 0, 3.55, bev=0.04, name='door')
    win(p, 1.5, 1.2, 3.5, 3.0, 1.4, sd=1)
    box(p, 1.8, 0.3, 1.2, WHITE, -2.5, 2.6, 4.1, bev=0.06, name='porch')
    box(p, 1.7, 0.18, 1.1, SNOW, -2.5, 2.9, 4.1, bev=0.05, name='porchsnow')
    pile(p, 3.6, 4.4, 0.9)

# ---------------------------------------------------------------- gadgets (player space)
def _g_flamer(p):
    # backpack with twin fuel tanks, a hose, and the gun in the right hand
    box(p, 0.7, 0.7, 0.18, 0x3d4a5e, 0, 0.85, -0.32, bev=0.05, name='backplate')
    for x in (-0.16, 0.16):
        cyl(p, 0.17, 0.78, RED, x, 1.25, -0.5, 'y', 12, bev=0.06, name='tank')
        cyl(p, 0.07, 0.12, 0x2c3038, x, 1.7, -0.5, 'y', 8, name='valve')
    box(p, 0.08, 0.08, 0.9, 0x2c3038, 0.28, 0.9, 0.0, rot=(0.25, 0, 0), bev=0, name='hose')
    box(p, 0.16, 0.2, 0.75, 0x5b6573, 0.3, 0.86, 0.55, bev=0.04, name='gun')
    box(p, 0.1, 0.28, 0.12, 0x2c3038, 0.3, 0.62, 0.42, rot=(-0.3, 0, 0), bev=0.02, name='grip')
    cyl(p, 0.09, 0.5, 0x8a95a5, 0.3, 0.95, 1.05, 'z', 10, name='barrel')
    cyl(p, 0.13, 0.1, 0x2c3038, 0.3, 0.95, 1.3, 'z', 10, name='muzzle')
    cyl(p, 0.05, 0.06, 0x6fc3ff, 0.3, 0.8, 1.28, 'z', 8, glow=True, bev=0, name='pilot')

def _g_horn(p):
    # a hand-held air horn: red gas can with a big white trumpet, held up in the right hand
    cyl(p, 0.14, 0.42, RED, 0.42, 1.2, 0.35, 'y', 12, bev=0.04, name='can')
    cyl(p, 0.06, 0.08, 0x2c3038, 0.42, 1.45, 0.35, 'y', 8, name='button')
    cyl(p, 0.05, 0.45, WHITE, 0.42, 1.48, 0.6, 'z', 10, r2=0.24, name='trumpet')
    cyl(p, 0.25, 0.04, 0xdfe6ee, 0.42, 1.48, 0.83, 'z', 14, bev=0, name='bell')

def _g_boots(p):
    for x in (-0.2, 0.2):
        box(p, 0.3, 0.32, 0.46, RED, x, 0, 0.05, bev=0.08, name='boot')
        box(p, 0.32, 0.08, 0.5, 0x2c3038, x, 0, 0.05, bev=0.02, name='sole')
        cyl(p, 0.1, 0.34, 0x8a95a5, x, 0.28, -0.3, 'z', 10, r2=0.07, name='rocket')
        cyl(p, 0.08, 0.06, 0xff9a3c, x, 0.28, -0.48, 'z', 10, glow=True, bev=0, name='nozzle')
        box(p, 0.06, 0.16, 0.2, 0xffd43a, x + (0.15 if x > 0 else -0.15), 0.18, 0.05, bev=0, name='wing')

def _g_magnet(p):
    # giant horseshoe magnet held over your head
    for x in (-0.38, 0.38):
        box(p, 0.24, 0.55, 0.24, RED, x, 2.15, 0.15, bev=0.05, name='arm')
        box(p, 0.25, 0.18, 0.25, 0xdfe6ee, x, 1.98, 0.15, bev=0.03, name='tip')
    for i in range(7):
        a = math.pi * i / 6
        box(p, 0.24, 0.24, 0.24, RED, -math.cos(a) * 0.38, 2.68 + math.sin(a) * 0.38, 0.15, bev=0.04, rot=(0, 0, -a), name='curve')

def _g_dryer(p):
    # an enormous hairdryer, held at the hip, pointing ahead
    cyl(p, 0.45, 1.3, 0xff7ab8, 0.35, 1.15, 0.5, 'z', 16, r2=0.32, bev=0.08, name='body')
    cyl(p, 0.36, 0.12, 0x2c3038, 0.35, 1.15, 1.18, 'z', 16, bev=0, name='nozzle')
    cyl(p, 0.48, 0.1, 0xdfe6ee, 0.35, 1.15, -0.18, 'z', 16, bev=0, name='grille')
    box(p, 0.25, 0.7, 0.3, 0xff7ab8, 0.35, 0.45, 0.4, rot=(-0.25, 0, 0), bev=0.06, name='handle')
    box(p, 0.08, 0.12, 0.08, 0xffd43a, 0.35, 0.75, 0.6, bev=0, name='switch')
    box(p, 0.04, 0.04, 0.6, 0x2c3038, 0.35, 0.3, 0.0, rot=(0.6, 0, 0), bev=0, name='cord')

def _g_bomb(p):
    sphere(p, 0.45, 0x2c2c2c, 0, 0.45, 0, sub=2, name='bomb')
    sphere(p, 0.12, 0xffffff, -0.16, 0.7, 0.3, name='shine')
    cyl(p, 0.14, 0.14, 0x5b6573, 0, 0.92, 0, 'y', 10, name='cap')
    box(p, 0.05, 0.3, 0.05, 0xc8a46a, 0.05, 0.98, 0, rot=(0, 0, -0.4), bev=0, name='fuse')
    sphere(p, 0.09, 0xffd43a, 0.15, 1.24, 0, glow=True, name='spark')

# ---------------------------------------------------------------- treasures (about 1 m, centred, base at y = 0)
TREASURE = {}
def tr(tid):
    def deco(fn): TREASURE[tid] = fn; return fn
    return deco

@tr('present')
def _t_present(p):
    box(p, 0.9, 0.7, 0.9, 0xff5a5a, 0, 0, 0, bev=0.08, name='box')
    box(p, 0.96, 0.12, 0.96, 0xff3b3b, 0, 0.62, 0, bev=0.04, name='lid')
    box(p, 0.18, 0.76, 0.98, 0xffe066, 0, 0, 0, bev=0.02, name='ribbon')
    box(p, 0.98, 0.76, 0.18, 0xffe066, 0, 0, 0, bev=0.02, name='ribbon')
    for a in (0.6, -0.6): sphere(p, 0.18, 0xffe066, math.sin(a) * 0.2, 0.86, 0, sx=1.3, sy=0.7, sz=0.6, name='bow')

@tr('mitten')
def _t_mitten(p):
    box(p, 0.55, 0.75, 0.25, 0x4fa8ff, 0, 0.25, 0, bev=0.12, seg=2, name='hand')
    box(p, 0.22, 0.38, 0.22, 0x4fa8ff, 0.36, 0.38, 0, rot=(0, 0, -0.5), bev=0.09, name='thumb')
    box(p, 0.62, 0.25, 0.3, WHITE, 0, 0, 0, bev=0.1, name='cuff')
    for i in range(3): box(p, 0.5, 0.06, 0.27, 0xffd43a, 0, 0.45 + i * 0.15, 0, bev=0, name='stripe')

@tr('keys')
def _t_keys(p):
    cyl(p, 0.3, 0.08, 0xffd23c, 0, 0.75, 0, 'z', 16, bev=0.02, name='ring')
    cyl(p, 0.2, 0.1, 0xffffff, 0, 0.75, 0, 'z', 16, bev=0, name='hole')
    for a, c in ((0.4, 0x8a95a5), (-0.5, 0xffd23c)):
        box(p, 0.12, 0.55, 0.06, c, math.sin(a) * 0.35, 0.05, 0.06, rot=(0, 0, a), bev=0.01, name='blade')
        box(p, 0.3, 0.22, 0.08, c, math.sin(a) * 0.45, 0.45, 0.06, rot=(0, 0, a), bev=0.03, name='head')
    box(p, 0.5, 0.3, 0.12, 0x2c3038, 0, 0.0, -0.08, bev=0.06, name='fob')

@tr('teddy')
def _t_teddy(p):
    sphere(p, 0.33, 0xc98a5a, 0, 0.33, 0, sy=1.1, sub=2, name='body')
    sphere(p, 0.15, 0xe8c09a, 0, 0.33, 0.27, name='tummy')
    sphere(p, 0.25, 0xc98a5a, 0, 0.85, 0, sub=2, name='head')
    for x in (-0.18, 0.18): sphere(p, 0.09, 0xc98a5a, x, 1.05, 0, name='ear')
    sphere(p, 0.1, 0xe8c09a, 0, 0.8, 0.21, name='snout')
    sphere(p, 0.04, 0x2c2c2c, 0, 0.84, 0.3, name='nose')
    for x in (-0.09, 0.09): sphere(p, 0.035, 0x2c2c2c, x, 0.92, 0.22, name='eye')
    for x in (-0.33, 0.33): sphere(p, 0.11, 0xc98a5a, x, 0.45, 0.05, sy=1.5, name='arm')
    for x in (-0.17, 0.17): sphere(p, 0.12, 0xc98a5a, x, 0.08, 0.18, sz=1.4, name='leg')
    box(p, 0.4, 0.08, 0.1, 0xff5a5a, 0, 0.62, 0.12, bev=0.02, name='bowtie')

@tr('sled')
def _t_sled(p):
    for i in range(4): box(p, 0.18, 0.06, 1.1, 0xd0583c, -0.27 + i * 0.18, 0.32, 0, bev=0.02, name='slat')
    for x in (-0.3, 0.3):
        profile_extrude(p, [(-0.55, 0.0), (0.45, 0.0), (0.62, 0.15), (0.55, 0.22), (0.42, 0.06), (-0.55, 0.06)], 0.06, 0x8a95a5, x, 0, 0, bev=0, name='runner')
        for z in (-0.35, 0.3): box(p, 0.05, 0.28, 0.05, 0x8a95a5, x, 0.05, z, bev=0, name='strut')
    box(p, 0.75, 0.06, 0.06, 0x8a5a2e, 0, 0.36, 0.52, bev=0, name='bar')

@tr('fish')
def _t_fish(p):
    sphere(p, 0.42, 0x7fd6ff, 0, 0.3, 0, sx=0.35, sy=0.6, sz=1.2, sub=2, name='body')
    profile_extrude(p, [(-0.45, 0.3), (-0.8, 0.6), (-0.8, 0.0)], 0.08, 0x5fb8e8, 0, 0, 0, bev=0.01, name='tail')
    profile_extrude(p, [(-0.1, 0.52), (0.2, 0.52), (0.0, 0.72)], 0.05, 0x5fb8e8, 0, 0, 0, bev=0, name='fin')
    for x in (-0.14, 0.14): sphere(p, 0.06, 0x2c2c2c, x, 0.38, 0.32, name='eye')

@tr('thermos')
def _t_thermos(p):
    cyl(p, 0.22, 0.85, 0x9b6bff, 0, 0.425, 0, 'y', 14, bev=0.05, name='flask')
    cyl(p, 0.23, 0.12, 0xdfe6ee, 0, 0.3, 0, 'y', 14, bev=0, name='band')
    cyl(p, 0.2, 0.22, 0x2c3038, 0, 0.96, 0, 'y', 14, bev=0.04, name='cup')
    cyl(p, 0.17, 0.05, 0x6b3a22, 0, 1.06, 0, 'y', 14, bev=0, name='cocoa')
    box(p, 0.08, 0.5, 0.12, 0x2c3038, 0.28, 0.25, 0, bev=0.02, name='handle')

@tr('phone')
def _t_phone(p):
    box(p, 0.5, 0.95, 0.1, 0x3d4a5e, 0, 0, 0, bev=0.08, seg=2, name='phone')
    box(p, 0.42, 0.78, 0.04, 0x6fc3ff, 0, 0.1, 0.05, bev=0.02, glow=True, name='screen')
    for i in range(3): box(p, 0.1, 0.1, 0.02, [0xff5a5a, 0x3fae5a, 0xffd43a][i], -0.12 + i * 0.12, 0.6, 0.08, bev=0, name='app')
    sphere(p, 0.04, 0x2c2c2c, 0, 0.92, 0.05, name='camera')

@tr('train')
def _t_train(p):
    box(p, 0.5, 0.35, 1.0, 0x3fd06a, 0, 0.15, 0, bev=0.06, name='chassis')
    cyl(p, 0.2, 0.55, 0x3fd06a, 0, 0.5, 0.2, 'z', 12, name='boiler')
    box(p, 0.5, 0.55, 0.35, 0xff5a5a, 0, 0.45, -0.3, bev=0.05, name='cab')
    box(p, 0.58, 0.08, 0.45, 0x2c3038, 0, 1.0, -0.3, bev=0.03, name='cabroof')
    cyl(p, 0.07, 0.3, 0x2c3038, 0, 0.8, 0.35, 'y', 8, r2=0.11, name='funnel')
    for z in (-0.3, 0.05, 0.38):
        for x in (-0.27, 0.27): cyl(p, 0.12, 0.06, 0xffd43a, x, 0.12, z, 'x', 10, bev=0, name='wheel')

@tr('suitcase')
def _t_suitcase(p):
    box(p, 0.9, 0.65, 0.35, 0xff9e3c, 0, 0, 0, bev=0.08, seg=2, name='case')
    for x in (-0.25, 0.25): box(p, 0.08, 0.67, 0.37, 0x8a5a2e, x, 0, 0, bev=0, name='strap')
    box(p, 0.3, 0.08, 0.08, 0x2c3038, 0, 0.72, 0, bev=0.02, name='handle')
    for x in (-0.12, 0.12): box(p, 0.05, 0.1, 0.05, 0x2c3038, x, 0.64, 0, bev=0, name='handlepost')
    box(p, 0.2, 0.14, 0.02, WHITE, 0.25, 0.4, 0.18, bev=0, name='sticker')

@tr('crystal')
def _t_bell(p):
    cyl(p, 0.42, 0.65, 0xffd23c, 0, 0.42, 0, 'y', 16, r2=0.2, bev=0.06, name='bell')
    cyl(p, 0.46, 0.08, 0xe0a820, 0, 0.12, 0, 'y', 16, bev=0, name='lip')
    sphere(p, 0.1, 0x8a5a2e, 0, 0.04, 0, name='clapper')
    cyl(p, 0.08, 0.2, 0xe0a820, 0, 0.82, 0, 'y', 8, name='crown')
    box(p, 0.5, 0.12, 0.1, 0xff5a5a, 0, 0.93, 0, bev=0.03, name='bow')

@tr('trophy')
def _t_trophy(p):
    box(p, 0.55, 0.2, 0.55, 0x8a5a2e, 0, 0, 0, bev=0.04, name='base')
    cyl(p, 0.08, 0.3, GOLD, 0, 0.35, 0, 'y', 10, name='stem')
    cyl(p, 0.22, 0.5, GOLD, 0, 0.75, 0, 'y', 16, r2=0.38, bev=0.04, name='cup')
    for x in (-0.42, 0.42): cyl(p, 0.14, 0.06, GOLD, x, 0.8, 0, 'z', 12, bev=0, name='handle')
    box(p, 0.3, 0.1, 0.02, 0xffffff, 0, 0.06, 0.28, bev=0, name='plaque')
    sphere(p, 0.08, 0xffffff, -0.12, 0.85, 0.3, name='shine')

# ---------------------------------------------------------------- the yeti (moving arms and legs)
def _yeti(p):
    FUR, FACE, EYE = 0xf2f6ff, 0x7a8ea8, 0x23344d
    box(p, 1.4, 1.6, 1.1, FUR, 0, 0.5, 0, bev=0.45, seg=3, name='body')
    sphere(p, 0.52, 0xe4ecf8, 0, 1.15, 0.38, sx=0.9, sy=1.0, sz=0.4, sub=2, name='belly')
    box(p, 0.95, 0.85, 0.85, FUR, 0, 2.0, 0.05, bev=0.32, seg=3, name='head')
    box(p, 0.62, 0.46, 0.12, FACE, 0, 2.15, 0.44, bev=0.08, seg=2, name='face')
    for x in (-0.15, 0.15): sphere(p, 0.07, EYE, x, 2.42, 0.5, name='eye')
    box(p, 0.24, 0.06, 0.06, EYE, 0, 2.24, 0.51, bev=0.02, name='grin')
    for x in (-0.3, 0.3): sphere(p, 0.14, FUR, x, 2.85, 0.0, sy=1.3, name='tuft')
    sphere(p, 0.45, 0xb07a3a, 0, 1.25, -0.75, sub=2, name='bag')
    cyl(p, 0.12, 0.25, 0x8a5a2a, 0, 2.15, -0.75, 'y', 8, r2=0.2, name='tie')
    cyl(p, 0.22, 0.05, 0xffd23c, 0, 1.75, -1.18, 'z', 12, bev=0, glow=True, name='coin')
    for x in (-0.85, 0.85):
        e = empty(p, 'arm' + ('L' if x < 0 else 'R'), x, 1.9, 0, role='pivot')
        box(e, 0.44, 1.2, 0.44, FUR, 0, -1.1, 0, bev=0.18, seg=2, name='arm')
        box(e, 0.4, 0.22, 0.42, FACE, 0, -1.15, 0.02, bev=0.08, name='paw')
    for x in (-0.35, 0.35):
        e = empty(p, 'leg' + ('L' if x < 0 else 'R'), x, 0.65, 0, role='pivot')
        box(e, 0.52, 0.7, 0.56, FUR, 0, -0.65, 0, bev=0.2, seg=2, name='leg')
        box(e, 0.56, 0.16, 0.72, FACE, 0, -0.65, 0.08, bev=0.06, name='foot')

# ---------------------------------------------------------------- small things around town
def _barricade(p):
    # two striped boards and a lamp housing; it sits on the posts, so y = 0 is 1.35 m below the top
    for k, y in enumerate((1.05 - 0.21, 0.3 - 0.21)):
        box(p, 3.3, 0.42, 0.12, WHITE, 0, y, 0, bev=0, name='board')
        n = 5
        for i in range(n):
            box(p, 3.3 / n * 0.5, 0.36, 0.14, 0xff4b4b, -1.65 + (i + 0.5) * 3.3 / n, y + 0.02, 0, rot=(0, 0, 0.5), bev=0, name='stripe')
        box(p, 3.2, 0.1, 0.16, SNOW, 0, y + 0.42, 0, bev=0, name='boardsnow')
    box(p, 0.3, 0.12, 0.3, 0x2c3038, 1.45, 1.2, 0, bev=0.03, name='lamphouse')
    box(p, 0.9, 0.32, 0.06, 0xffd43a, 0, 1.3, 0.05, bev=0.02, name='notice')

def _stake(p):
    # border pole (6.1 m before scaling): red and white bands, a ball on top, a flag tinted per district
    for i in range(6):
        cyl(p, 0.08, 6.1 / 6, 0xff4b4b if i % 2 else WHITE, 0, (i + 0.5) * 6.1 / 6, 0, 'y', 6, bev=0, name='band')
    sphere(p, 0.15, SNOW, 0, 6.15, 0, sy=0.7, name='ball')
    box(p, 0.9, 0.62, 0.05, WHITE, 0.5, 4.9, 0, bev=0, tint=True, name='flag')
    box(p, 0.85, 0.1, 0.07, 0xdadada, 0.5, 5.1, 0, bev=0, tint=True, name='flagstripe')

def _deadtree(p):
    BARK, BARK2 = 0x8a5a3c, 0x6e4a32
    cyl(p, 0.22, 3.2, BARK, 0, 1.6, 0, 'y', 7, r2=0.12, bev=0.03, name='trunk')
    cyl(p, 0.34, 0.3, BARK2, 0, 0.15, 0, 'y', 7, bev=0.04, name='root')
    for rot, y, l in (((0, 0, -0.85), 1.5, 1.4), ((0, 0, 0.9), 2.1, 1.1), ((0.8, 0, 0), 2.5, 0.9), ((-0.75, 0, 0), 1.85, 1.0)):
        box(p, 0.13, l, 0.13, BARK, 0, y, 0, rot=rot, bev=0, name='branch')
    sphere(p, 0.22, SNOW, 0, 3.22, 0, sy=0.5, name='topsnow')
    sphere(p, 0.4, SNOW, 0, 0.0, 0, sy=0.3, name='basesnow')

# ---------------------------------------------------------------- build
STATIC = []      # (key, root)
for s in range(7):
    r = new_root('depot-%d' % s); depot_stage(r, s); STATIC.append(('depot-%d' % s, r))
for fid, fn in FAC.items():
    r = new_root('fac-' + fid); fn(r); STATIC.append(('fac-' + fid, r))
r = new_root('branch'); _branch(r); STATIC.append(('branch', r))
for gid, fn in (('flamer', _g_flamer), ('horn', _g_horn), ('boots', _g_boots), ('magnet', _g_magnet), ('dryer', _g_dryer), ('bomb', _g_bomb)):
    r = new_root('g-' + gid); fn(r); STATIC.append(('g-' + gid, r))
for tid, fn in TREASURE.items():
    r = new_root('t-' + tid); fn(r); STATIC.append(('t-' + tid, r))
for key, fn in (('x-barricade', _barricade), ('x-stake', _stake), ('x-deadtree', _deadtree)):
    r = new_root(key); fn(r); STATIC.append((key, r))
yeti = new_root('yeti'); _yeti(yeti)
lay_out_row([r for _, r in STATIC] + [yeti], gap=3.0)

# ---------------------------------------------------------------- export
# Static models keep their real size in metres, except the border pole, which the game scales by its height.
models, stats = {}, []
for key, r in STATIC:
    models[key] = export_static(r, *((1, 6.1, 1) if key == 'x-stake' else (1, 1, 1)))
    stats.append((key, models[key]['t']))
rigs = {'yeti': export_parts(yeti)}
stats.append(('yeti', sum(p['t'] for p in rigs['yeti']['parts'])))
for s in stats: print('%-14s %6d tris' % s)
save_js('objects.js',
        '// Depot stages, campus buildings, gadgets, treasures, the yeti and small props, designed in Blender\n'
        '// (tools/blender/objects.py -> objects.blend). Static models use the js/models.js format (in metres);\n'
        '// SNOW.RIGS uses the js/machines.js parts format (role "pivot" = a limb that the game swings).\n',
        'Object.assign(SNOW.MODELS, ' + json.dumps(models, separators=(',', ':')) + ');\nSNOW.RIGS = ' + json.dumps(rigs, separators=(',', ':')) + ';')
save_blend('objects.blend')
