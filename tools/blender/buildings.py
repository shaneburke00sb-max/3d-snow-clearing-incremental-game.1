# Snow Day Tycoon - town buildings, fences and street lamps, built in Blender.
#
# Run with Blender's Python (Blender 4.2+ or the `bpy` pip module):
#   blender --background --python tools/blender/buildings.py
#   python tools/blender/buildings.py            (with `pip install bpy`)
#
# It writes:
#   tools/blender/buildings.blend   every building side by side, editable in Blender
#   js/buildings.js                 the baked models the game loads (added to SNOW.MODELS as 'b-<type>')
#
# Each building is modelled at its usual size in metres (SIZE below), with its front facing game +z
# (Blender -Y) and its base on the ground. The export squeezes it into the game's unit prop box
# (x and z from -0.5 to 0.5, y from 0 to 1); the game then stretches it to each placed building's size.
# Material names: "c_rrggbb" coloured, "t_rrggbb" recoloured per building by the game (multiplied by a tint).
import bpy, bmesh, math, os, sys, json
from mathutils import Matrix, Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

SNOW = 0xf4f8ff
GLASS = 0x8fd8ff
WHITE = 0xffffff
TRIM = 0xf2f2ee
DARK = 0x3d4a5e

# ---------------------------------------------------------------- building parts
def flat_roof_snow(p, w, d, y, x=0, z=0, t=0.35):
    box(p, w - 0.5, t, d - 0.5, SNOW, x, y, z, bev=min(0.3, t * 0.8), seg=2, name='roofsnow')

def gable(p, w, h, d, c, x=0, y=0, z=0, along='x', snow=True, eave=0.5, name='roof'):
    """Pitched roof. along='x': ridge runs along x (w is its length, d the span); 'z': ridge along z."""
    pts = [(-d / 2 - eave, 0), (d / 2 + eave, 0), (0, h)]
    rot = None if along == 'x' else (0, math.pi / 2, 0)
    profile_extrude(p, pts, w + eave * 2, c, x, y, z, bev=0.05, name=name, rot=rot)
    if snow:
        s = 0.82
        profile_extrude(p, [(-(d / 2 + eave) * s, h * (1 - s) + 0.1), ((d / 2 + eave) * s, h * (1 - s) + 0.1), (0, h + 0.22)],
                        w + eave * 2 - 0.3, SNOW, x, y, z, bev=0.06, name='roofsnow', rot=rot)

def window(p, x, y, z, w, h, face='f', glass=GLASS, frame=WHITE, sill=True):
    """Window on a wall: face f (+z), b (-z), r (+x), l (-x). (x, y, z) is the centre of its bottom edge on the wall."""
    if face in ('f', 'b'):
        sd = 1 if face == 'f' else -1
        box(p, w + 0.3, h + 0.3, 0.1, frame, x, y - 0.15, z + sd * 0.05, bev=0.03, name='frame')
        box(p, w, h, 0.14, glass, x, y, z + sd * 0.09, bev=0.02, name='glass')
        if sill: box(p, w + 0.5, 0.15, 0.35, frame, x, y - 0.3, z + sd * 0.16, bev=0.04, name='sill')
    else:
        sd = 1 if face == 'r' else -1
        box(p, 0.1, h + 0.3, w + 0.3, frame, x + sd * 0.05, y - 0.15, z, bev=0.03, name='frame')
        box(p, 0.14, h, w, glass, x + sd * 0.09, y, z, bev=0.02, name='glass')
        if sill: box(p, 0.35, 0.15, w + 0.5, frame, x + sd * 0.16, y - 0.3, z, bev=0.04, name='sill')

def window_row(p, xs, y, z, w, h, face='f', **kw):
    for x in xs: window(p, x, y, z, w, h, face, **kw)

def door(p, x, z, w, h, c=0x6b3a22, face='f', y=0.0, glass=False):
    sd = 1 if face == 'f' else -1
    box(p, w + 0.4, h + 0.2, 0.12, TRIM, x, y, z + sd * 0.06, bev=0.03, name='doorframe')
    box(p, w, h, 0.18, GLASS if glass else c, x, y, z + sd * 0.09, bev=0.03, name='door')
    if not glass: sphere(p, 0.09, 0xffd43a, x + w * 0.32, y + h * 0.45, z + sd * 0.22, name='knob')
    else: box(p, 0.08, h, 0.2, TRIM, x, y, z + sd * 0.1, bev=0, name='doorsplit')

def columns(p, xs, z, h, r=0.45, y=0.0, c=WHITE):
    for x in xs:
        cyl(p, r * 1.4, 0.3, c, x, y + 0.15, z, 'y', 10, name='colbase')
        cyl(p, r, h - 0.6, c, x, y + h / 2, z, 'y', 10, name='column')
        box(p, r * 2.8, 0.35, r * 2.8, c, x, y + h - 0.35, z, bev=0.05, name='colcap')

def flagpole(p, x, z, h, flag=0xff4b3b):
    cyl(p, 0.09, h, 0xdddddd, x, h / 2, z, 'y', 6, name='pole')
    sphere(p, 0.16, 0xffd43a, x, h + 0.05, z, name='finial')
    box(p, 1.6, 1.0, 0.06, flag, x + 0.85, h - 1.25, z, bev=0.02, name='flag')

def clock(p, x, y, z, r=1.2, face='f'):
    sd = 1 if face == 'f' else -1
    cyl(p, r * 1.15, 0.12, 0x3b4352, x, y, z + sd * 0.06, 'z', 16, name='clockrim')
    cyl(p, r, 0.16, WHITE, x, y, z + sd * 0.1, 'z', 16, name='clockface')
    box(p, 0.12, r * 0.7, 0.06, 0x23272f, x, y, z + sd * 0.2, bev=0, name='hand')
    box(p, 0.12, r * 0.5, 0.06, 0x23272f, x, y, z + sd * 0.2, bev=0, rot=(0, 0, -1.9), name='hand')

def sign(p, x, y, z, w, h, c, letters=0xffffff, face='f'):
    """A sign board with a row of chunky 'letters' (blocks), readable as text from the game camera."""
    sd = 1 if face == 'f' else -1
    box(p, w, h, 0.2, c, x, y, z + sd * 0.1, bev=0.05, name='sign')
    n = max(3, int(w / (h * 0.75)))
    for i in range(n):
        lw = w * 0.8 / n
        box(p, lw * 0.7, h * 0.56, 0.08, letters, x - w * 0.4 + (i + 0.5) * lw, y + h * 0.22, z + sd * 0.22, bev=0, name='letter')

def snowy_box(p, w, h, d, c, x=0, y=0, z=0, bev=0.3, tint=False, name='wall'):
    box(p, w, h, d, c, x, y, z, bev=bev, seg=2, tint=tint, name=name)
    flat_roof_snow(p, w, d, y + h - 0.05, x, z)

# ---------------------------------------------------------------- the buildings
# size: W (x) x H (y) x D (z) in metres - the box the model is squeezed into for the game
SIZE, BUILD = {}, {}
def building(bid, w, h, d):
    def deco(fn):
        SIZE[bid] = (w, h, d); BUILD[bid] = fn
        return fn
    return deco

@building('hospital', 44, 18, 28)
def _hospital(m):
    box(m, 44.4, 0.4, 28.4, 0xc4cad6, 0, 0, 0, bev=0.1, name='plinth')
    box(m, 44, 10, 22, 0xeef2f7, 0, 0.4, -1, bev=0.4, seg=2, name='wing')
    box(m, 44.2, 0.6, 22.2, 0x7fb8e8, 0, 3.6, -1, bev=0.1, name='band')
    flat_roof_snow(m, 44, 22, 10.35, 0, -1)
    box(m, 18, 8, 14, 0xf7f9fc, 0, 10.4, -4, bev=0.4, seg=2, name='tower')
    flat_roof_snow(m, 18, 14, 18.35, 0, -4)
    cyl(m, 4.6, 0.12, 0x3b4352, 0, 18.75, -4, 'y', 20, name='helipad')
    for x in (-1.3, 1.3): box(m, 0.6, 0.05, 3.6, WHITE, x, 18.8, -4, bev=0, name='H')
    box(m, 2.6, 0.05, 0.6, WHITE, 0, 18.8, -4, bev=0, name='H')
    box(m, 4.4, 1.3, 0.35, 0xff3b3b, 0, 14.2, 3.1, bev=0.08, name='cross')
    box(m, 1.3, 4.4, 0.35, 0xff3b3b, 0, 12.65, 3.1, bev=0.08, name='cross')
    xs = [x for x in [-19.5, -16, -12.5, -9, 9, 12.5, 16, 19.5]]
    for y in (1.6, 5.0, 7.6): window_row(m, xs if y > 2 else [-19.5, -16, -12.5, 12.5, 16, 19.5], y, 10, 2.4, 1.6, sill=False)
    for y in (5.0, 7.6): window_row(m, [-5.5, -2, 2, 5.5], y, 10, 2.4, 1.6, sill=False)
    for y in (11.6,): window_row(m, [-7, -4.5, 4.5, 7], y, 3, 1.6, 1.5, sill=False)
    for y in (1.6, 5.0, 7.6): window_row(m, [-18, -12, -6, 0, 6, 12, 18], y, -12, 2.4, 1.6, 'b', sill=False)
    door(m, 0, 10, 7, 3.0, glass=True, y=0.4)
    box(m, 14, 0.6, 5.5, 0xff5a5a, 0, 3.8, 12.6, bev=0.15, name='canopy')
    box(m, 13.4, 0.25, 5.0, SNOW, 0, 4.35, 12.6, bev=0.1, name='canopysnow')
    for x in (-6.4, 6.4): box(m, 0.4, 3.4, 0.4, TRIM, x, 0.4, 14.9, bev=0.05, name='post')
    sign(m, 0, 3.9, 15.35, 9, 0.75, 0xff3b3b)
    for x, z in ((-15, -6), (14, 3), (-12, 4)):
        box(m, 2.4, 1.2, 2.0, 0xb8c2cf, x, 10.4, z, bev=0.15, name='acunit')
        box(m, 2.2, 0.2, 1.8, SNOW, x, 11.6, z, bev=0.08, name='acsnow')

@building('station', 34, 11, 12)
def _station(m):
    box(m, 34.4, 0.4, 12.4, 0xbfc6d4, 0, 0, 0, bev=0.1, name='plinth')
    box(m, 30, 5.6, 10, 0xe8c99a, 0, 0.4, 0, bev=0.25, seg=2, name='hall')
    box(m, 30.2, 1.0, 10.2, 0xb8603e, 0, 0.4, 0, bev=0.1, name='brickbase')
    box(m, 30.3, 0.35, 10.3, 0x8a4b2e, 0, 5.8, 0, bev=0.08, name='eave')
    gable(m, 30, 3.0, 10, 0x9a5236, 0, 6.1, 0)
    box(m, 6, 9.2, 6, 0xd9a86c, 0, 0.4, 2.1, bev=0.2, seg=2, name='tower')
    box(m, 6.4, 0.4, 6.4, 0x8a4b2e, 0, 9.5, 2.1, bev=0.08, name='towercornice')
    cyl(m, 4.3, 2.0, 0x3f7d5c, 0, 10.9, 2.1, 'y', 4, r2=0.15, bev=0.05, name='spire').rotation_euler = (0, math.pi / 4, 0)
    cyl(m, 3.5, 1.4, SNOW, 0, 10.75, 2.1, 'y', 4, r2=0.9, bev=0.08, name='spiresnow').rotation_euler = (0, math.pi / 4, 0)
    clock(m, 0, 7.6, 5.1, 1.3)
    door(m, 0, 5.1, 2.6, 3.4, y=0.4)
    sign(m, 0, 4.4, 5.1, 5.4, 0.9, 0xd0453a)
    for x in (-13, -10, -7, 7, 10, 13): window(m, x, 1.9, 5, 1.6, 2.8, glass=GLASS, frame=TRIM)
    for x in (-12, -8, 8, 12): window(m, x, 1.9, -5, 1.6, 2.8, 'b', frame=TRIM)
    for x in (-15, 15): window(m, x, 2.4, 0, 2, 1.8, 'r' if x > 0 else 'l', frame=TRIM)
    for x in (-10, 10):
        box(m, 3, 0.6, 0.8, 0x8a5a3c, x + 0.0, 0.4, 6.2, bev=0.08, name='bench')

@building('platform', 50, 4.2, 3.6)
def _platform(m):
    box(m, 50, 0.9, 3.6, 0xc4cad6, 0, 0, 0, bev=0.12, name='slab')
    box(m, 50, 0.06, 0.35, 0xffd43a, 0, 0.9, 1.45, bev=0, name='edgeline')
    for i in range(9):
        x = -24 + i * 6
        box(m, 0.3, 3.2, 0.3, 0x3d5a80, x, 0.9, -1.0, bev=0.05, name='post')
    box(m, 50, 0.3, 3.8, 0x3d5a80, 0, 4.0, 0, bev=0.1, name='canopy', rot=(0.06, 0, 0))
    box(m, 49.4, 0.2, 3.4, SNOW, 0, 4.3, -0.1, bev=0.08, name='canopysnow', rot=(0.06, 0, 0))
    for x in (-18, -6, 6, 18):
        box(m, 2.4, 0.45, 0.6, 0x8a5a3c, x, 1.3, -0.9, bev=0.06, name='bench')
        box(m, 2.4, 0.6, 0.1, 0x8a5a3c, x, 1.75, -1.2, bev=0.03, name='benchback')
    for x in (-12, 12):
        box(m, 2.4, 1.1, 0.12, 0x2b3a55, x, 2.6, -1.0, bev=0.03, name='timetable')
        box(m, 2.0, 0.7, 0.06, 0xffd43a, x, 2.8, -0.9, bev=0, name='timetablescreen')

@building('firestation', 28, 9.5, 16)
def _fire(m):
    box(m, 28, 7, 16, 0xd8453a, 0, 0, 0, bev=0.3, seg=2, name='body')
    box(m, 28.2, 0.5, 16.2, TRIM, 0, 6.5, 0, bev=0.1, name='parapet')
    flat_roof_snow(m, 28, 16, 6.95)
    for x in (-8.6, -1.6, 5.4):
        box(m, 6.2, 5.0, 0.12, TRIM, x, 0, 8.06, bev=0.03, name='doorframe')
        box(m, 5.6, 4.6, 0.18, 0xf2f4f7, x, 0, 8.09, bev=0.03, name='bigdoor')
        for r in range(4): box(m, 5.4, 0.08, 0.1, 0xb0b8c4, x, 0.9 + r * 1.0, 8.2, bev=0, name='panel')
        box(m, 4.2, 0.6, 0.06, GLASS, x, 3.35, 8.2, bev=0, name='doorwin')
        cyl(m, 0.25, 0.2, 0xff3b1a, x, 5.5, 8.15, 'z', 8, name='lamp')
    sign(m, -1.6, 5.55, 8.0, 19, 0.85, WHITE, letters=0xd8453a)
    door(m, 11.2, 8.0, 1.6, 2.8)
    window(m, 11.2, 4.0, 8.0, 1.6, 1.4)
    box(m, 5, 9.5, 5, 0xb83a30, 10.5, 0, -4.5, bev=0.2, seg=2, name='hosetower')
    flat_roof_snow(m, 5, 5, 9.45, 10.5, -4.5, t=0.3)
    for y in (2.5, 5.0, 7.5): window(m, 10.5, y, -2.0, 1.0, 1.2, frame=TRIM, sill=False)
    for x in (-10, -4, 2): window(m, x, 3.0, -8, 2.4, 1.6, 'b')

@building('police', 26, 9, 16)
def _police(m):
    box(m, 26, 3.8, 16, 0x3d5a8c, 0, 0, 0, bev=0.3, seg=2, name='lower')
    box(m, 26, 3.6, 16, 0xe9eef5, 0, 3.8, 0, bev=0.3, seg=2, name='upper')
    box(m, 26.2, 0.4, 16.2, 0x2b3f66, 0, 7.2, 0, bev=0.1, name='parapet')
    flat_roof_snow(m, 26, 16, 7.55)
    window_row(m, [-10, -7, -4, 4, 7, 10], 1.3, 8, 2.2, 1.6)
    window_row(m, [-10, -7, -4, -1, 1, 4, 7, 10], 4.6, 8, 2.0, 1.8, sill=False)
    window_row(m, [-9, -5, -1, 3, 7], 4.6, -8, 2.0, 1.8, 'b', sill=False)
    door(m, 0, 8, 3.4, 2.8, glass=True)
    box(m, 6, 0.4, 2.4, 0x2b3f66, 0, 3.1, 9.2, bev=0.08, name='porch')
    box(m, 5.6, 0.2, 2.1, SNOW, 0, 3.5, 9.2, bev=0.06, name='porchsnow')
    sign(m, 0, 6.2, 8.0, 10, 0.95, 0x2f80ff)
    box(m, 1.6, 0.5, 0.6, 0x23272f, 0, 7.6, 2, bev=0.1, name='lightbar')
    for x in (-0.45, 0.45): box(m, 0.6, 0.35, 0.5, 0x2f80ff if x < 0 else 0xff3b3b, x, 8.05, 2, bev=0.08, name='lights')
    flagpole(m, 11.5, 9.6, 8.4, 0x2f80ff)
    for x in (-11, -7): box(m, 2.0, 1.0, 1.0, 0x8a95a5, x, 7.5, -4, bev=0.12, name='acunit')

@building('school', 40, 9, 18)
def _school(m):
    box(m, 40, 7, 16, WHITE, 0, 0, -1, bev=0.3, seg=2, tint=True, name='walls')
    box(m, 40.2, 0.8, 16.2, 0xe0dcd4, 0, 0, -1, bev=0.1, name='base')
    box(m, 40.3, 0.4, 16.3, TRIM, 0, 6.7, -1, bev=0.1, name='cornice')
    flat_roof_snow(m, 40, 16, 7.05, 0, -1)
    box(m, 9, 9, 4, WHITE, 0, 0, 7, bev=0.25, seg=2, tint=True, name='entrance')
    box(m, 9.3, 0.5, 4.3, TRIM, 0, 8.6, 7, bev=0.1, name='entrancecornice')
    flat_roof_snow(m, 9, 4, 9.05, 0, 7, t=0.3)
    clock(m, 0, 7.3, 9.0, 1.0)
    door(m, 0, 9.0, 3.2, 3.0, c=0x2f6fd0)
    box(m, 6, 0.3, 2.0, 0xc4cad6, 0, 0, 10.0, bev=0.06, name='step')
    sign(m, 0, 4.6, 9.0, 7, 0.9, 0x2f6fd0)
    xs = [-17.5, -14.5, -11.5, -8.5, -5.5, 5.5, 8.5, 11.5, 14.5, 17.5]
    for y in (1.3, 4.3): window_row(m, xs, y, 7, 2.0, 2.2)
    for y in (1.3, 4.3): window_row(m, [-16, -12, -8, -4, 0, 4, 8, 12, 16], y, -9, 2.0, 2.2, 'b')
    flagpole(m, -17.5, 8.4, 8.5, 0xff4b3b)
    for x in (13, 15.5):                                       # a snowy bike rack
        box(m, 0.12, 1.0, 1.6, 0x8a95a5, x, 0, 8.4, bev=0, name='rack')

@building('church', 16, 16, 28)
def _church(m):
    box(m, 12, 8, 20, 0xf0e6d6, 0, 0, -3, bev=0.25, seg=2, name='nave')
    gable(m, 20, 5.5, 12, 0x8a4b2e, 0, 7.9, -3, along='z')
    box(m, 6.4, 11.8, 6.4, 0xe6dccb, 0, 0, 10, bev=0.2, seg=2, name='tower')
    box(m, 6.8, 0.4, 6.8, 0x8a4b2e, 0, 11.7, 10, bev=0.08, name='towercornice')
    cyl(m, 4.6, 4.0, 0x8a4b2e, 0, 14.0, 10, 'y', 4, r2=0.12, bev=0.04, name='spire').rotation_euler = (0, math.pi / 4, 0)
    cyl(m, 3.6, 2.4, SNOW, 0, 13.4, 10, 'y', 4, r2=1.2, bev=0.06, name='spiresnow').rotation_euler = (0, math.pi / 4, 0)
    box(m, 0.25, 1.6, 0.25, 0xffd43a, 0, 15.9, 10, bev=0, name='cross')
    box(m, 1.0, 0.25, 0.25, 0xffd43a, 0, 16.9, 10, bev=0, name='cross')
    for x in (-3.25, 3.25): box(m, 0.1, 1.6, 2.4, 0x23272f, x, 9.0, 10, bev=0, name='belfry')
    box(m, 2.4, 1.6, 0.1, 0x23272f, 0, 9.0, 13.25, bev=0, name='belfry')
    cyl(m, 1.1, 0.2, 0xb27cff, 0, 6.6, 13.2, 'z', 14, name='rosewindow')
    cyl(m, 1.3, 0.12, TRIM, 0, 6.6, 13.15, 'z', 14, name='roserim')
    door(m, 0, 13.2, 2.2, 3.6)
    for z in (-10, -6, -2, 2):
        for x, f in ((6, 'r'), (-6, 'l')): window(m, x, 2.6, z, 1.2, 3.2, f, glass=0x9be0ff, frame=TRIM)

@building('library', 28, 9.5, 20)
def _library(m):
    box(m, 28, 0.8, 20, 0xd8d4cc, 0, 0, 0, bev=0.15, name='steps')
    box(m, 18, 0.4, 2, 0xd8d4cc, 0, 0, 10.6, bev=0.08, name='frontstep')
    box(m, 26, 7, 16, 0xf0e6d6, 0, 0.8, -1.5, bev=0.25, seg=2, name='body')
    box(m, 26.4, 0.6, 16.4, 0xe6dccb, 0, 7.6, -1.5, bev=0.1, name='cornice')
    flat_roof_snow(m, 26, 16, 8.15, 0, -1.5)
    columns(m, [-7.5, -4.5, -1.5, 1.5, 4.5, 7.5], 8.8, 6.2, 0.45, y=0.8)
    box(m, 18, 0.9, 3.6, 0xe6dccb, 0, 7.0, 8.4, bev=0.1, name='entablature')
    gable(m, 18, 2.0, 3.6, 0xe6dccb, 0, 7.9, 8.4, eave=0.2)
    door(m, 0, 6.5, 2.6, 3.6, y=0.8)
    for x in (-10, -4.5, 4.5, 10): window(m, x, 2.2, 6.5, 1.6, 3.4, frame=TRIM)
    for x in (-10, -6, -2, 2, 6, 10): window(m, x, 2.2, -9.5, 1.6, 3.4, 'b', frame=TRIM)
    for x in (-12, 12):
        cyl(m, 0.5, 0.8, 0xd8d4cc, x * 0.75, 1.2, 10.5, 'y', 10, name='urn')

@building('hall', 30, 13, 20)
def _hall(m):
    box(m, 30, 0.6, 20, 0xd8d4cc, 0, 0, 0, bev=0.12, name='base')
    box(m, 28, 8, 16, 0xf4e2c4, 0, 0.6, -1.5, bev=0.25, seg=2, name='body')
    box(m, 28.4, 0.6, 16.4, 0xe6cfa8, 0, 8.4, -1.5, bev=0.1, name='cornice')
    flat_roof_snow(m, 28, 16, 8.95, 0, -1.5)
    cyl(m, 3.5, 2.6, 0xf4e2c4, 0, 10.3, -1.5, 'y', 16, name='drum')
    cyl(m, 3.7, 0.3, 0xe6cfa8, 0, 11.65, -1.5, 'y', 16, name='drumrim')
    sphere(m, 3.3, 0x5fb49a, 0, 11.6, -1.5, sy=0.85, sub=2, name='dome')
    sphere(m, 2.1, SNOW, 0, 13.4, -1.5, sy=0.45, sub=2, name='domesnow')
    cyl(m, 0.12, 1.6, 0xffd43a, 0, 14.6, -1.5, 'y', 6, name='spike')
    clock(m, 0, 10.4, 1.9, 1.0)
    columns(m, [-6, -2, 2, 6], 8.5, 7.2, 0.5, y=0.6)
    box(m, 15, 0.9, 3.4, 0xe6cfa8, 0, 7.8, 8.2, bev=0.1, name='entablature')
    gable(m, 15, 2.0, 3.4, 0xe6cfa8, 0, 8.7, 8.2, eave=0.2)
    door(m, 0, 6.5, 3.0, 3.8, y=0.6)
    for y in (2.0, 5.3): window_row(m, [-12, -9, 9, 12], y, 6.5, 1.6, 2.2, frame=TRIM)
    for y in (2.0, 5.3): window_row(m, [-11, -7, -3, 3, 7, 11], y, -9.5, 1.6, 2.2, 'b', frame=TRIM)
    flagpole(m, -13, 9.3, 9.5, 0x2f80ff)

@building('cinema', 34, 12, 24)
def _cinema(m):
    box(m, 34, 11, 22, 0x4b3a6b, 0, 0, -1, bev=0.3, seg=2, name='body')
    box(m, 34.2, 0.5, 22.2, 0xffd43a, 0, 10.6, -1, bev=0.1, name='trim')
    flat_roof_snow(m, 34, 22, 11.05, 0, -1)
    box(m, 26, 1.8, 4, 0xffd43a, 0, 4.2, 11.8, bev=0.2, name='marquee')
    box(m, 25.4, 0.25, 3.6, SNOW, 0, 6.0, 11.8, bev=0.1, name='marqueesnow')
    box(m, 24, 1.0, 0.2, 0xff5a8a, 0, 4.6, 13.85, bev=0.04, name='marqueetext')
    for i in range(24):
        sphere(m, 0.14, 0xfff1a8, -12.5 + i * (25 / 23), 4.35, 13.9, name='bulb')
        sphere(m, 0.14, 0xfff1a8, -12.5 + i * (25 / 23), 5.75, 13.9, name='bulb')
    box(m, 2.4, 8, 0.8, 0xff5a8a, 0, 6.2, 10.4, bev=0.12, name='vsign')
    for k in range(5): box(m, 1.4, 0.9, 0.2, 0xfff1a8, 0, 6.8 + k * 1.45, 10.85, bev=0.04, name='vletter')
    door(m, 0, 10, 12, 3.6, glass=True)
    for x in (-13, -9.5, 9.5, 13):
        box(m, 2.6, 3.6, 0.15, 0xffd43a, x, 0.5, 10.05, bev=0.04, name='posterframe')
        box(m, 2.1, 3.0, 0.2, [0x6fc3ff, 0xff7a5a, 0x8fe07a, 0xff5a8a][int(x) % 4], x, 0.8, 10.1, bev=0, name='poster')

@building('market', 42, 8.3, 26)
def _market(m):
    box(m, 42, 7, 25, 0xf2efe8, 0, 0, -0.5, bev=0.3, seg=2, name='body')
    box(m, 42.4, 1.6, 25.4, WHITE, 0, 5.4, -0.5, bev=0.15, tint=True, name='band')
    flat_roof_snow(m, 42, 25, 6.95, 0, -0.5)
    box(m, 30, 3.4, 0.2, GLASS, 0, 0.3, 12.05, bev=0.03, name='glassfront')
    for i in range(11): box(m, 0.2, 3.6, 0.3, TRIM, -15 + i * 3, 0.2, 12.1, bev=0, name='mullion')
    box(m, 10, 0.4, 3.2, WHITE, 0, 3.9, 13.4, bev=0.1, tint=True, name='entrycanopy')
    box(m, 9.6, 0.2, 2.8, SNOW, 0, 4.3, 13.4, bev=0.06, name='canopysnow')
    sign(m, 0, 7.1, 12.25, 14, 1.4, WHITE, letters=0x3fae5a)
    for x in (16, 18.5):
        box(m, 0.15, 1.0, 3.0, 0x8a95a5, x, 0, 12.0, bev=0, name='cartrail')
    for k in range(4): box(m, 1.2, 1.0, 0.8, 0x8a95a5, 17.25, 0, 10.9 + k * 0.4, bev=0.05, name='cart')

@building('kiosk', 16, 4.5, 8)
def _kiosk(m):
    box(m, 16, 4, 8, 0xf2efe8, 0, 0, 0, bev=0.25, seg=2, name='body')
    box(m, 16.2, 0.7, 8.2, 0xff4b3b, 0, 3.2, 0, bev=0.1, name='band')
    flat_roof_snow(m, 16, 8, 3.95)
    box(m, 9, 2.2, 0.15, GLASS, -2, 0.7, 4.02, bev=0.03, name='glass')
    door(m, 5, 4.0, 1.8, 2.8, glass=True)
    box(m, 1.6, 1.6, 1.0, 0x6fc3ff, -6.6, 0, 4.6, bev=0.12, name='icebox')
    box(m, 1.4, 0.4, 0.8, SNOW, -6.6, 1.6, 4.6, bev=0.1, name='iceboxsnow')
    for x in (-5, -1, 3): box(m, 1.2, 0.25, 0.2, 0xffd43a, x, 3.4, 4.12, bev=0, name='logo')

@building('gascanopy', 22, 5.6, 12)
def _canopy(m):
    box(m, 22, 0.5, 12, WHITE, 0, 4.4, 0, bev=0.15, name='roof')
    box(m, 22.3, 0.7, 12.3, 0xff4b3b, 0, 4.6, 0, bev=0.15, name='fascia')
    box(m, 22.3, 0.2, 12.3, WHITE, 0, 5.15, 0, bev=0.05, name='fasciatop')
    flat_roof_snow(m, 22, 12, 5.3, t=0.3)
    for x in (-6.6, 6.6):
        for z in (-2.5, 2.5): box(m, 0.5, 4.4, 0.5, 0xdddddd, x, 0, z, bev=0.08, name='post')
        box(m, 1.6, 0.3, 7.0, 0xbfc6d4, x, 0, 0, bev=0.1, name='island')
        for z, c in ((-1.3, 0xff4b3b), (1.3, 0x2f80ff)):
            box(m, 0.9, 1.9, 0.7, c, x, 0.3, z, bev=0.12, name='pump')
            box(m, 0.95, 0.5, 0.4, 0x23272f, x, 1.5, z, bev=0.04, name='screen')
            box(m, 0.7, 0.15, 0.5, SNOW, x, 2.2, z, bev=0.06, name='pumpsnow')
    for x in (-3.5, 3.5): box(m, 1.4, 0.06, 0.4, 0xfff1a8, x, 4.36, 0, bev=0, name='light')

@building('garage', 9, 4.5, 9)
def _garage(m):
    box(m, 8.6, 3, 8.6, 0xe8dcc6, 0, 0, 0, bev=0.2, seg=2, name='walls')
    gable(m, 8.6, 1.5, 8.6, 0x9a5236, 0, 3.0, 0, eave=0.3)
    box(m, 6, 2.6, 0.16, 0xff9e5e, 0, 0, 4.3, bev=0.04, name='door')
    for r in range(5): box(m, 5.8, 0.06, 0.12, 0xe07a3a, 0, 0.4 + r * 0.45, 4.38, bev=0, name='rib')
    window(m, 4.3, 1.2, 0, 1.4, 1.0, 'r')
    cyl(m, 0.18, 0.2, 0xfff1a8, -3.5, 2.6, 4.35, 'z', 8, name='lamp')

@building('barn', 18, 10, 12)
def _barn(m):
    box(m, 18, 5.6, 12, 0xc0392b, 0, 0, 0, bev=0.2, seg=2, name='walls')
    for x in (-9, 9):
        for z in (-6, 6): box(m, 0.4, 5.6, 0.4, WHITE, x * 0.99, 0, z * 0.98, bev=0.05, name='corner')
    pts = [(-6.6, 0), (6.6, 0), (4.6, 2.6), (0, 4.4), (-4.6, 2.6)]
    profile_extrude(m, pts, 18.8, 0x6e2a22, 0, 5.5, 0, bev=0.05, name='roof')
    profile_extrude(m, [(-5.8, 0.75), (5.8, 0.75), (4.2, 2.7), (0, 4.6), (-4.2, 2.7)], 18.5, SNOW, 0, 5.5, 0, bev=0.08, name='roofsnow')
    box(m, 5.6, 4.6, 0.12, WHITE, 0, 0, 6.05, bev=0.03, name='doorframe')
    box(m, 5.0, 4.3, 0.18, 0x8e2a20, 0, 0, 6.09, bev=0.03, name='door')
    for a in (0.71, -0.71): box(m, 0.25, 6.2, 0.1, WHITE, 0, -0.8, 6.2, bev=0, rot=(0, 0, a), name='brace')
    box(m, 0.2, 4.3, 0.1, WHITE, 0, 0, 6.2, bev=0, name='doorsplit')
    for x in (-6, 6): window(m, x, 2.4, 6, 1.4, 1.4)

@building('silo', 6, 15, 6)
def _silo(m):
    cyl(m, 3, 12.6, 0xb8c2cc, 0, 6.3, 0, 'y', 16, name='silo')
    for y in (3.5, 7, 10.5): cyl(m, 3.08, 0.3, 0x8a96a6, 0, y, 0, 'y', 16, name='band')
    sphere(m, 3.0, SNOW, 0, 12.6, 0, sy=0.6, sub=2, name='dome')
    cyl(m, 0.35, 0.8, 0x8a96a6, 0, 14.4, 0, 'y', 8, name='vent')
    for dz in (-0.3, 0.3): box(m, 0.08, 12.6, 0.08, 0x5b6b86, 3.15, 0, dz, bev=0, name='ladderside')
    for k in range(18): box(m, 0.06, 0.06, 0.6, 0x5b6b86, 3.15, 0.5 + k * 0.7, 0, bev=0, name='rung')

@building('watertower', 9, 22, 9)
def _watertower(m):
    for x in (-3, 3):
        for z in (-3, 3): box(m, 0.5, 13.6, 0.5, 0x7a8699, x, 0, z, bev=0.06, name='leg')
    for y in (4, 9):
        for x0, z0, w, d, rot in ((0, 3, 6.6, 0.25, 0), (0, -3, 6.6, 0.25, 0), (3, 0, 0.25, 6.6, 0), (-3, 0, 0.25, 6.6, 0)):
            box(m, w, 0.3, d, 0x7a8699, x0, y, z0, bev=0, name='brace')
    cyl(m, 4.9, 0.25, 0x5b6b86, 0, 13.6, 0, 'y', 18, name='catwalk')
    cyl(m, 4.5, 5.0, 0x6fc3ff, 0, 16.2, 0, 'y', 18, bev=0.2, name='tank')
    cyl(m, 4.56, 1.2, WHITE, 0, 16.4, 0, 'y', 18, name='band')
    for k in range(4): box(m, 1.2, 0.7, 0.2, 0x2f7dff, -1.95 + k * 1.3, 16.1, 4.55, bev=0.03, name='logo')
    cyl(m, 4.8, 2.6, SNOW, 0, 20.0, 0, 'y', 18, r2=0.35, bev=0.15, name='roof')
    sphere(m, 0.4, 0xffd43a, 0, 21.4, 0, name='finial')
    cyl(m, 0.35, 13.6, 0x5b6b86, 0, 6.8, 0, 'y', 8, name='pipe')

@building('freight', 12, 3.6, 3)
def _freight(m):
    box(m, 12, 0.4, 2.6, 0x2a2f3a, 0, 0.75, 0, bev=0.08, name='flatbed')
    for x in (-4, 4):
        box(m, 2.8, 0.5, 2.2, 0x2a2f3a, x, 0.25, 0, bev=0.1, name='bogie')
        for dx in (-0.8, 0.8):
            cyl(m, 0.42, 2.4, 0x3b4352, x + dx, 0.42, 0, 'z', 10, name='wheel')
    box(m, 11.6, 2.4, 2.7, WHITE, 0, 1.15, 0, bev=0.12, seg=2, tint=True, name='container')
    for i in range(13): box(m, 0.14, 2.2, 2.78, 0xd8d8d8, -5.4 + i * 0.9, 1.25, 0, bev=0, tint=True, name='rib')
    box(m, 11.3, 0.2, 2.4, SNOW, 0, 3.55, 0, bev=0.08, name='snow')

@building('fence', 4, 1.3, 0.3)
def _fence(m):
    for y in (0.3, 0.85): box(m, 4, 0.12, 0.08, 0xfff6e8, 0, y, -0.06, bev=0, name='rail')
    for i in range(9):
        x = -1.8 + i * 0.45
        profile_extrude(m, [(0, 0), (0.09, 0), (0.09, 1.05), (0.045, 1.18), (0, 1.05)], 0.22, 0xfff6e8, x, 0, 0.02, bev=0,
                        rot=(0, math.pi / 2, 0), name='picket')
        box(m, 0.2, 0.08, 0.12, SNOW, x, 1.12, 0.06, bev=0, name='picketsnow')
    for y in (0.42, 0.97): box(m, 3.9, 0.06, 0.12, SNOW, 0, y, -0.06, bev=0, name='railsnow')

@building('lamp', 1, 1, 1)      # street lamps are placed at true size in metres (about 6.5 m tall)
def _lamp(m):
    cyl(m, 0.28, 0.6, DARK, 0, 0.3, 0, 'y', 10, name='base')
    cyl(m, 0.12, 6.0, 0x5b6b86, 0, 3.4, 0, 'y', 8, name='pole')
    box(m, 0.14, 0.14, 1.5, 0x5b6b86, 0, 6.1, 0.65, bev=0.03, rot=(-0.1, 0, 0), name='arm')
    tapered(m, 0.4, 0.75, 0.35, 0.55, 0.95, DARK, 0, 5.62, 1.45, bev=0.05, name='head')
    box(m, 0.55, 0.06, 0.75, 0xfff1a8, 0, 5.6, 1.45, bev=0, name='bulb')
    box(m, 0.7, 0.14, 0.9, SNOW, 0, 5.98, 1.45, bev=0.05, name='headsnow')
    sphere(m, 0.17, SNOW, 0, 6.25, 0, sy=0.6, name='topsnow')

ORDER = list(BUILD.keys())

# ---------------------------------------------------------------- build
roots = {}
for bid in ORDER:
    roots[bid] = new_root('B_' + bid)
    BUILD[bid](roots[bid])
lay_out_row([roots[b] for b in ORDER], gap=4.0)

# ---------------------------------------------------------------- export (same format as the Kenney models in js/models.js)
dg = bpy.context.evaluated_depsgraph_get()
result, stats = {}, []
for bid in ORDER:
    root = roots[bid]
    W, H, D = SIZE[bid]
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
    result['b-' + bid] = {'d': [1, 1, 1], 'r': round(r, 5), 'v': len(verts), 't': len(idx) // 3,
                          'pal': [x for (c, t) in pal for x in ((c >> 16) & 255, (c >> 8) & 255, c & 255, t)],
                          'p': b64('H', q), 'c': b64('B', [v[3] for v in verts]), 'i': b64('I' if w == 32 else 'H', idx), 'w': w}
    stats.append((bid, len(idx) // 3))

out = os.path.join(REPO, 'js', 'buildings.js')
with open(out, 'w') as f:
    f.write('// Town buildings, fences and lamps designed in Blender (tools/blender/buildings.py -> buildings.blend), baked for the game.\n')
    f.write('// Same format as js/models.js: pal = [r,g,b,tintable]*, positions in the unit prop box (x/z -0.5..0.5, y 0..1).\n')
    f.write('Object.assign(SNOW.MODELS, ' + json.dumps(result, separators=(',', ':')) + ');\n')
for s in stats: print('%-12s %6d tris' % s)
print('wrote', out, os.path.getsize(out), 'bytes')
blend = os.path.join(HERE, 'buildings.blend')
bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
print('saved', blend, os.path.getsize(blend), 'bytes')
