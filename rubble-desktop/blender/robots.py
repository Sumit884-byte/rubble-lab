# All 17 robots, modelled at their true size. Forward is +X, up is +Z. Moving parts are separate objects with their origin at the joint.
import bpy, bmesh, math, random, sys
from mathutils import Vector as V, Matrix as M, Quaternion
argv = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
COL = dict(RTint=(.75,.4,.03), RBlack=(.03,.03,.033), RRubber=(.02,.02,.02), RAlu=(.6,.6,.62), RSteel=(.35,.36,.38), RWhite=(.7,.7,.7), RGrey=(.16,.17,.18), RLens=(.01,.01,.02), RCarbon=(.05,.05,.055), RCable=(.45,.05,.02), RLamp=(1,1,.9), RLed=(.1,.9,.3))
MAT = {}
for k, c in COL.items():
    m = bpy.data.materials.new(k); m.diffuse_color = (*c, 1); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Metallic'].default_value = 1 if k in ('RAlu', 'RSteel') else 0; b.inputs['Roughness'].default_value = .35; MAT[k] = m
NAMES = list(COL)
class Part:
    def __init__(s, name, at=(0, 0, 0)): s.name, s.at, s.bm = name, V(at), bmesh.new()
    def done(s, root):
        me = bpy.data.meshes.new(s.name); s.bm.normal_update(); s.bm.to_mesh(me); s.bm.free(); used = sorted({p.material_index for p in me.polygons}); remap = {u: i for i, u in enumerate(used)}
        for p in me.polygons: p.material_index = remap[p.material_index]
        for u in used: me.materials.append(MAT[NAMES[u]])
        for p in me.polygons: p.use_smooth = True
        o = bpy.data.objects.new(s.name, me); bpy.context.collection.objects.link(o); o.parent = root; me.transform(M.Translation(-s.at)); o.location = s.at
        me.set_sharp_from_angle(angle=math.radians(32)); md = o.modifiers.new('n', 'WEIGHTED_NORMAL'); md.keep_sharp = True; t = o.modifiers.new('t', 'TRIANGULATE'); t.keep_custom_normals = True; return o
P = None; PARTS = []; EMPT = []
def part(name, at=(0, 0, 0)):
    global P; P = Part(name, at); PARTS.append(P); return P
def dot(name, at): EMPT.append((name, V(at)))
def _add(verts0, mat):
    P.bm.faces.ensure_lookup_table()
    for f in P.bm.faces[verts0:]: f.material_index = NAMES.index(mat)
def merge(b, mat, X=None):
    if X is not None: b.transform(X)
    me = bpy.data.meshes.new('x'); b.to_mesh(me); b.free(); n = len(P.bm.faces); P.bm.from_mesh(me); bpy.data.meshes.remove(me); _add(n, mat)
def rot(rx=0, ry=0, rz=0): return M.Rotation(math.radians(rz), 4, 'Z') @ M.Rotation(math.radians(ry), 4, 'Y') @ M.Rotation(math.radians(rx), 4, 'X')
def bevel(b, w, seg=2, ang=30):
    es = [e for e in b.edges if e.is_manifold and e.calc_face_angle(0) > math.radians(ang)]
    if w > 0 and es: bmesh.ops.bevel(b, geom=es, offset=w, segments=seg, affect='EDGES', profile=.6, clamp_overlap=True)
def box(c, s, mat='RBlack', bev=.006, R=None, seg=2):
    b = bmesh.new(); bmesh.ops.create_cube(b, size=1); b.transform(M.Diagonal((*s, 1))); bevel(b, min(bev, min(s) * .45), seg); merge(b, mat, M.Translation(V(c)) @ (R or M()))
def frame(a, b):
    a, b = V(a), V(b); return M.Translation(a) @ (b - a).to_track_quat('Z', 'Y').to_matrix().to_4x4(), (b - a).length
def cyl(a, b, r, mat='RSteel', r2=None, seg=32, bev=.0025):
    X, L = frame(a, b); k = bmesh.new(); bmesh.ops.create_cone(k, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=L); k.transform(M.Translation((0, 0, L / 2))); bevel(k, min(bev, r * .3, L * .3), 2, 50); merge(k, mat, X)
def ball(c, r, mat, s=(1, 1, 1), seg=24): b = bmesh.new(); bmesh.ops.create_uvsphere(b, u_segments=seg, v_segments=seg // 2, radius=r); merge(b, mat, M.Translation(V(c)) @ M.Diagonal((*s, 1)))
def revolve(prof, mat, X, seg=48): # prof: [(radius, height)], around local Z, closed loop
    b = bmesh.new(); rings = [[b.verts.new((r * math.cos(a), r * math.sin(a), z)) for r, z in prof] for a in (2 * math.pi * k / seg for k in range(seg))]; n = len(prof)
    for k in range(seg):
        for j in range(n): b.faces.new((rings[k][j], rings[(k + 1) % seg][j], rings[(k + 1) % seg][(j + 1) % n], rings[k][(j + 1) % n]))
    bmesh.ops.recalc_face_normals(b, faces=b.faces); merge(b, mat, X)
def ring(c, axis, R, r, mat, seg=48, n=12): revolve([(R + r * math.cos(2 * math.pi * k / n), r * math.sin(2 * math.pi * k / n)) for k in range(n)], mat, M.Translation(V(c)) @ V(axis).to_track_quat('Z', 'Y').to_matrix().to_4x4(), seg)
def prism(pts, y0, y1, mat, bev=.012, seg=3): # side outline in x,z pushed across y
    b = bmesh.new(); f = b.faces.new([b.verts.new((x, y0, z)) for x, z in pts]); e = bmesh.ops.extrude_face_region(b, geom=[f]); bmesh.ops.translate(b, vec=(0, y1 - y0, 0), verts=[v for v in e['geom'] if isinstance(v, bmesh.types.BMVert)]); bmesh.ops.recalc_face_normals(b, faces=b.faces); bevel(b, bev, seg, 20); merge(b, mat)
def curve(pts, n=8): # smooth line through points
    p = [V(q) for q in pts]; p = [2 * p[0] - p[1]] + p + [2 * p[-1] - p[-2]]; out = []
    for i in range(1, len(p) - 2):
        for k in range(n): t = k / n; out.append(.5 * ((2 * p[i]) + (p[i + 1] - p[i - 1]) * t + (2 * p[i - 1] - 5 * p[i] + 4 * p[i + 1] - p[i + 2]) * t * t + (3 * p[i] - p[i - 1] - 3 * p[i + 1] + p[i + 2]) * t ** 3))
    return out + [p[-2]]
def tube(pts, r, mat='RBlack', smooth=True, seg=10):
    q = curve(pts) if smooth else [V(p) for p in pts]; b = bmesh.new(); prev = None; up = V((0, 0, 1))
    for i, p in enumerate(q):
        d = (q[min(i + 1, len(q) - 1)] - q[max(i - 1, 0)]).normalized(); side = d.cross(up) if abs(d.dot(up)) < .98 else d.cross(V((1, 0, 0))); side.normalize(); w = side.cross(d); up = w if abs(d.dot(w)) < .9 else up
        ringv = [b.verts.new(p + (side * math.cos(a) + w * math.sin(a)) * r) for a in (2 * math.pi * k / seg for k in range(seg))]
        if prev: [b.faces.new((prev[k], prev[(k + 1) % seg], ringv[(k + 1) % seg], ringv[k])) for k in range(seg)]
        else: b.faces.new(ringv[::-1])
        prev = ringv
    b.faces.new(prev); bmesh.ops.recalc_face_normals(b, faces=b.faces); merge(b, mat)
def bolt(c, n, r=.004): c, n = V(c), V(n).normalized(); cyl(c - n * .001, c + n * r * .8, r, 'RSteel', seg=6, bev=.0006); cyl(c - n * .001, c + n * r * .25, r * 1.5, 'RSteel', seg=14, bev=0)
def bolts(pts, n, r=.004): [bolt(p, n, r) for p in pts]
def sensor(c, s=1): # stereo camera bar facing +X
    x, y, z = c; box(c, (.03 * s, .13 * s, .03 * s), 'RBlack', .008 * s); [(cyl((x + .012 * s, y + k * .045 * s, z), (x + .018 * s, y + k * .045 * s, z), .011 * s, 'RSteel', seg=24, bev=.001), ball((x + .014 * s, y + k * .045 * s, z), .009 * s, 'RLens')) for k in (-1, 1)]; cyl((x + .014 * s, y, z), (x + .0165 * s, y, z), .005 * s, 'RLens', seg=16)
def lamp(c, r=.018, d=(1, 0, 0)): c, d = V(c), V(d).normalized(); cyl(c - d * r, c + d * r * .3, r * 1.25, 'RBlack'); cyl(c, c + d * r * .34, r, 'RLamp', seg=24, bev=.001); ring(c + d * r * .3, d, r * 1.1, r * .14, 'RAlu', 32, 8)
def lidar(c, r=.045): # spinning laser scanner puck
    x, y, z = c; cyl(c, (x, y, z + r * .42), r, 'RAlu', seg=48); cyl((x, y, z + r * .4), (x, y, z + r * 1.22), r * .97, 'RLens', seg=48, bev=.002); cyl((x, y, z + r * 1.2), (x, y, z + r * 1.55), r, 'RAlu', seg=48); [box((x + r * .9 * math.cos(a), y + r * .9 * math.sin(a), z + r * .2), (r * .22, .002, r * .28), 'RSteel', 0, rot(rz=math.degrees(a))) for a in (k * math.pi / 14 for k in range(28))]
def antenna(c, h=.18): x, y, z = c; cyl(c, (x, y, z + .018), .009, 'RSteel', seg=16); cyl((x, y, z + .016), (x, y, z + h), .0045, 'RBlack', .003, seg=12); 
def handle(a, b, h=.035, r=.007): a, b = V(a), V(b); u = V((0, 0, h)); tube([a, a + u * .8, a + u + (b - a) * .12, b + u + (a - b) * .12, b + u * .8, b], r, 'RSteel')
def fins(c, n, s, step, ax=0): [box((c[0] + (k - (n - 1) / 2) * step * (ax == 0), c[1] + (k - (n - 1) / 2) * step * (ax == 1), c[2]), s, 'RAlu', .0008) for k in range(n)]
def estop(c): x, y, z = c; cyl(c, (x, y, z + .008), .017, 'RTint'); cyl((x, y, z + .007), (x, y, z + .016), .008, 'RCable'); cyl((x, y, z + .015), (x, y, z + .024), .015, 'RCable')
def panel(c, s, n=(0, 0, 1)): # screwed-down cover plate
    box(c, (s[0], s[1], .004), 'RGrey', .0015); x, y, z = c; [bolt((x + a * (s[0] / 2 - .01), y + b * (s[1] / 2 - .01), z + .002), (0, 0, 1), .0032) for a in (-1, 1) for b in (-1, 1)]
def wheel(name, c, R, w, lugs=22, spokes=6, tyre=.36):
    part(name, c); s = 1 if c[1] >= 0 else -1; X = M.Translation(V(c)) @ M.Rotation(math.radians(-90 * s), 4, 'X'); h = w / 2; r = R * (1 - tyre) # local Z points outwards
    revolve([(r, -h * .8), (r * 1.06, -h * .97), (R * .86, -h), (R * .93, -h * .86), (R * .95, -h * .4), (R * .955, 0), (R * .95, h * .4), (R * .93, h * .86), (R * .86, h), (r * 1.06, h * .97), (r, h * .8), (r * .97, 0)], 'RRubber', X, 64)
    for k in range(lugs):
        for t in (-1, 1):
            a = 2 * math.pi * (k + (.5 if t > 0 else 0)) / lugs; b = bmesh.new(); bmesh.ops.create_cube(b, size=1); b.transform(M.Diagonal((R * .085, 2 * math.pi * R / lugs * .4, h * 1.02, 1))); bevel(b, R * .008, 1); b.transform(M.Rotation(math.radians(24 * t), 4, 'X')); merge(b, 'RRubber', X @ M.Rotation(a, 4, 'Z') @ M.Translation((R * .957, 0, t * h * .47)))
            b = bmesh.new(); bmesh.ops.create_cube(b, size=1); b.transform(M.Diagonal((R * .13, 2 * math.pi * R / lugs * .32, h * .06, 1))); merge(b, 'RRubber', X @ M.Rotation(a, 4, 'Z') @ M.Translation((R * .875, 0, t * h * .985)))
    revolve([(r * .99, -h * .85), (r * 1.03, -h * .9), (r * 1.03, -h * .82), (r * .93, -h * .6), (r * .93, h * .6), (r * 1.03, h * .82), (r * 1.03, h * .9), (r * .97, h * .9), (r * .87, h * .62), (r * .87, -h * .85)], 'RAlu', X, 48)
    for k in range(spokes): b = bmesh.new(); bmesh.ops.create_cube(b, size=1); b.transform(M.Diagonal((r * .72, r * .2, h * .22, 1))); bevel(b, h * .05, 2); merge(b, 'RAlu', X @ M.Rotation(2 * math.pi * k / spokes, 4, 'Z') @ M.Translation((r * .55, 0, h * .42)) @ M.Rotation(math.radians(8), 4, 'Y'))
    o = lambda z: tuple(X @ V((0, 0, z))); cyl(o(-h * .9), o(h * .5), r * .34, 'RBlack'); cyl(o(h * .5), o(h * .66), r * .24, 'RSteel'); n = (0, s, 0); bolts([tuple(X @ V((r * .28 * math.cos(a), r * .28 * math.sin(a), h * .5))) for a in (2 * math.pi * k / 6 for k in range(6))], n, max(.0025, r * .035))
def hull(circles): # belt line around wheels (x, z, r)
    pts = [(x + r * math.cos(a), z + r * math.sin(a)) for x, z, r in circles for a in (2 * math.pi * k / 72 for k in range(72))]; pts = sorted(set(pts)); H = []
    for q in (pts, pts[::-1]):
        s = []
        for p in q:
            while len(s) > 1 and (s[-1][0] - s[-2][0]) * (p[1] - s[-2][1]) - (s[-1][1] - s[-2][1]) * (p[0] - s[-2][0]) <= 0: s.pop()
            s.append(p)
        H += s[:-1]
    return H
def along(H, n): # n evenly spaced points with direction
    L = [(V(H[i]), V(H[(i + 1) % len(H)])) for i in range(len(H))]; T = sum((b - a).length for a, b in L); out = []; i = 0; d = 0
    for k in range(n):
        s = T * k / n
        while d + (L[i][1] - L[i][0]).length < s: d += (L[i][1] - L[i][0]).length; i += 1
        a, b = L[i]; u = (b - a).normalized(); out.append((a + u * (s - d), u))
    return out, T / n
def link(c, w, pitch, h, X): # one track link lying in local x (travel) / y (width), outer side = -z
    def bx(p, s, m, b=.0015): k = bmesh.new(); bmesh.ops.create_cube(k, size=1); k.transform(M.Diagonal((*s, 1))); bevel(k, min(b, min(s) * .4), 1); merge(k, m, X @ M.Translation(p))
    bx((0, 0, 0), (pitch * .9, w, h * .4), 'RRubber'); bx((0, 0, -h * .5), (pitch * .34, w * .96, h * .75), 'RRubber', .003); [bx((pitch * .1 * t, t * w * .27, -h * .42), (pitch * .62, w * .16, h * .5), 'RRubber', .002) for t in (-1, 1)]; bx((0, 0, h * .55), (pitch * .3, w * .12, h * .8), 'RSteel')
    k = bmesh.new(); bmesh.ops.create_cone(k, cap_ends=True, segments=10, radius1=h * .16, radius2=h * .16, depth=w * 1.03); merge(k, 'RSteel', X @ M.Translation((pitch * .5, 0, 0)) @ M.Rotation(math.radians(90), 4, 'X'))
def track(tag, y, circles, w, n, h=.012, moving=True): # circles: first and last are the big end wheels
    pts, pitch = along(hull([(x, z, r + h * .4) for x, z, r in circles]), n); s = 1 if y > 0 else -1
    if moving:
        for k, (p, u) in enumerate(pts): dot(f'Path{tag}_{k:03d}', (p.x, y, p.y))
        if not any(q.name == 'Link' for q in PARTS): keep = P; part('Link', (0, 0, 0)); link(0, w, pitch, h, M()); globals()['P'] = keep
    else:
        for p, u in pts: link(0, w, pitch, h, M.Translation((p.x, y, p.y)) @ M(((u.x, 0, -u.y, 0), (0, 1, 0, 0), (u.y, 0, u.x, 0), (0, 0, 0, 1))))
    for i, (x, z, r) in enumerate(circles):
        keep = P
        if moving: part(f'Wheel{tag}_{i}', (x, y, z))
        cyl((x, y - w * .42, z), (x, y - w * .12, z), r * .97, 'RBlack', seg=40, bev=.004); cyl((x, y + w * .12, z), (x, y + w * .42, z), r * .97, 'RBlack', seg=40, bev=.004); cyl((x, y - w * .45, z), (x, y + w * .45, z), r * .62, 'RAlu', seg=36); cyl((x, y - w * .5, z), (x, y + w * .52, z), r * .22, 'RSteel')
        [cyl((x + r * .78 * math.cos(a), y + s * w * .40, z + r * .78 * math.sin(a)), (x + r * .78 * math.cos(a), y + s * w * .435, z + r * .78 * math.sin(a)), r * .1, 'RGrey', seg=14) for a in (math.pi * 2 * q / 6 for q in range(6))]; bolts([(x + r * .42 * math.cos(a), y + s * w * .45, z + r * .42 * math.sin(a)) for a in (math.pi * 2 * q / 5 for q in range(5))], (0, s, 0), max(.0025, r * .06)); globals()['P'] = keep
def motor(c, r, h): x, y, z = c; cyl(c, (x, y, z + h * .35), r, 'RAlu', seg=36); cyl((x, y, z + h * .38), (x, y, z + h), r * 1.04, 'RBlack', seg=36); [box((x + r * .8 * math.cos(a), y + r * .8 * math.sin(a), z + h * .365), (r * .3, r * .14, h * .1), 'RCable', 0, rot(rz=math.degrees(a))) for a in (math.pi * k / 7 for k in range(14))]; cyl((x, y, z + h), (x, y, z + h * 1.25), r * .3, 'RSteel')
def rotor(name, c, R, cw=1, blades=2):
    part(name, c); x, y, z = c; cyl((x, y, z - R * .03), (x, y, z + R * .04), R * .1, 'RCarbon', seg=20)
    for q in range(blades):
        b = bmesh.new(); prev = None; N = 14
        for k in range(N + 1):
            t = k / N; r = R * (.07 + .93 * t); ch = R * (.075 + .115 * math.sin(math.pi * min(1, t * 1.05 + .12)) ** .8) * (1 if t < .93 else 1 - (t - .93) * 9); tw = math.radians(24 - 15 * t) * cw; sec = [(-.32, 0), (0, .09), (.4, .055), (.68, 0), (.3, -.015), (0, -.012)]; vs = [b.verts.new((r, (px * math.cos(tw) - pz * math.sin(tw)) * ch * cw, (px * math.sin(tw) * cw + pz * math.cos(tw)) * ch * 1.0)) for px, pz in sec]
            if prev: [b.faces.new((prev[j], prev[(j + 1) % 6], vs[(j + 1) % 6], vs[j])) for j in range(6)]
            else: b.faces.new(vs)
            prev = vs
        b.faces.new(prev); bmesh.ops.recalc_face_normals(b, faces=b.faces); merge(b, 'RCarbon', M.Translation(V(c)) @ M.Rotation(2 * math.pi * q / blades, 4, 'Z'))
def gimbal(c, s=1): x, y, z = c; cyl((x, y, z), (x, y, z - .02 * s), .016 * s, 'RBlack'); tube([(x, y, z - .015 * s), (x - .02 * s, y + .024 * s, z - .025 * s), (x - .004 * s, y + .026 * s, z - .048 * s)], .005 * s, 'RAlu'); box((x + .004 * s, y, z - .05 * s), (.038 * s, .042 * s, .034 * s), 'RGrey', .009 * s); cyl((x + .022 * s, y, z - .05 * s), (x + .032 * s, y, z - .05 * s), .013 * s, 'RBlack'); ball((x + .026 * s, y, z - .05 * s), .0105 * s, 'RLens')
def screws(x0, x1, y0, y1, z, n=4, r=.0035): bolts([(x0 + (x1 - x0) * k / (n - 1), y, z) for k in range(n) for y in (y0, y1)], (0, 0, 1), r)

def b_wheel():
    part('Body'); prism([(-.42, .13), (-.44, .19), (-.40, .27), (.36, .27), (.45, .21), (.43, .14), (.36, .11), (-.36, .11)], -.17, .17, 'RTint', .014); prism([(-.40, .10), (.38, .10), (.41, .135), (-.42, .135)], -.18, .18, 'RBlack', .006); box((-.03, 0, .276), (.62, .27, .014), 'RGrey', .004); screws(-.32, .26, -.12, .12, .283, 5); panel((-.14, 0, .286), (.24, .17)); fins((-.445, 0, .20), 9, (.012, .003, .08), .026, 1)
    [box((x, s * .205, .165), (.13, .07, .09), 'RBlack', .01) for x in (-.29, .29) for s in (-1, 1)]; [bolts([(x + a * .05, s * .241, .165 + b * .03) for a in (-1, 1) for b in (-1, 1)], (0, s, 0)) for x in (-.29, .29) for s in (-1, 1)]; lamp((.44, .12, .185)); lamp((.44, -.12, .185)); sensor((.44, 0, .225), .9); tube([(.40, -.15, .13), (.50, -.13, .125), (.50, .13, .125), (.40, .15, .13)], .011, 'RSteel')
    box((.19, 0, .30), (.10, .10, .03), 'RBlack'); lidar((.19, 0, .315), .046); antenna((-.33, .11, .28), .11); antenna((-.33, -.11, .28), .11); estop((-.30, 0, .283)); handle((-.05, .150, .275), (.10, .150, .275), .03); handle((-.05, -.150, .275), (.10, -.150, .275), .03); tube([(.13, .03, .30), (.06, .06, .295), (-.02, .05, .293), (-.03, .03, .287)], .004); box((-.38, 0, .245), (.03, .12, .02), 'RLed', .004)
    for i, (x, y) in enumerate([(.30, .285), (.30, -.285), (-.30, .285), (-.30, -.285)]): wheel(f'Wheel_{i}', (x, y, .165), .165, .10)
def b_track():
    part('Body'); prism([(-.36, .10), (-.39, .17), (-.36, .25), (.24, .25), (.36, .19), (.38, .13), (.33, .09)], -.155, .155, 'RTint', .014); box((-.06, 0, .256), (.50, .25, .012), 'RGrey', .004); screws(-.29, .17, -.11, .11, .262, 4); panel((-.2, .0, .264), (.16, .18)); lamp((.372, .10, .165)); lamp((.372, -.10, .165)); sensor((.345, 0, .205), .8); handle((-.27, 0, .262), (-.12, 0, .262), .035); fins((-.385, 0, .18), 8, (.012, .003, .08), .026, 1)
    cyl((.02, 0, .26), (.02, 0, .30), .045, 'RBlack'); cyl((.02, -.03, .32), (.02, .03, .32), .03, 'RSteel'); tube([(.02, 0, .32), (-.13, 0, .385)], .014, 'RAlu', False, 16); cyl((-.13, -.028, .385), (-.13, .028, .385), .024, 'RBlack'); tube([(-.13, 0, .385), (.10, 0, .405)], .012, 'RAlu', False, 16); box((.13, 0, .41), (.07, .075, .06), 'RBlack', .01); lamp((.165, .02, .395), .009); ball((.162, -.012, .418), .013, 'RLens'); tube([(.02, .035, .30), (-.05, .04, .36), (-.12, .035, .40), (0, .03, .42), (.10, .03, .415)], .0035, 'RCable'); antenna((-.32, .12, .255), .19); antenna((-.32, -.12, .255), .19); estop((.14, .08, .262))
    [prism([(-.30, .075), (.30, .075), (.32, .11), (.28, .15), (-.30, .15), (-.33, .11)], s * .165 - .012, s * .165 + .012, 'RBlack', .005) for s in (-1, 1)]
    for t, s in (('L', 1), ('R', -1)):
        track(t, s * .215, [(-.345, .112, .098), (-.18, .062, .048), (0, .062, .048), (.17, .062, .048), (.335, .13, .098)], .085, 56, .013)
        part('Body2' + t); C = [(.335, .13, .055), (.335 + .20, .055, .028)] if 0 else [(.24, .13, .06), (.02, .20, .03)]; track('F' + t, s * .2625, [(.335, .13, .062), (.412, .235, .030)], .036, 26, .008, False); prism([(.31, .13), (.40, .24), (.43, .22), (.35, .11)], s * .262 - .006, s * .262 + .006, 'RAlu', .003)
def leg(i, hip, L1, L2, s, tint='RTint', r=.026, foot=True, knee=1): # hip joint pod, thigh and shin hang straight down from their joints
    x, y, z = hip; part(f'Thigh_{i}', hip); cyl((x, y - .032 * s, z), (x, y + .036 * s, z), r * 1.9, 'RBlack', seg=40, bev=.005); cyl((x, y + .034 * s, z), (x, y + .044 * s, z), r * 1.45, 'RAlu', seg=36); bolts([(x + r * 1.1 * math.cos(a), y + .043 * s, z + r * 1.1 * math.sin(a)) for a in (2 * math.pi * k / 6 for k in range(6))], (0, s, 0), .003)
    prism([(x - r * 1.25, z), (x + r * 1.25, z), (x + r * .72, z - L1), (x - r * .72, z - L1)], y - .017, y + .017, tint, .008); prism([(x - r * .5, z - r * 2.3), (x + r * .5, z - r * 2.3), (x + r * .3, z - L1 * .82), (x - r * .3, z - L1 * .82)], y + s * .012, y + s * .0195, 'RBlack', .002); tube([(x - r, y + .01 * s, z - .02), (x - r * 1.5, y, z - L1 * .5), (x - r * .6, y, z - L1)], .004)
    k = (x, y, z - L1); part(f'Shin_{i}', k); cyl((x, y - .024, k[2]), (x, y + .024, k[2]), r * 1.05, 'RSteel', seg=32); prism([(x - r * .62, k[2]), (x + r * .62, k[2]), (x + r * .36, k[2] - L2 * .94), (x - r * .36, k[2] - L2 * .94)], y - .0115, y + .0115, 'RCarbon', .006)
    if foot: ball((x, y, k[2] - L2 + r * .5), r * .92, 'RRubber', (1, .9, .85)); cyl((x, y, k[2] - L2 + r * .8), (x, y, k[2] - L2 + r * 2), r * .62, 'RRubber', r * .45)
    dot(f'Foot_{i}', (x, y, k[2] - L2))
def dog(L=.72, W=.20, top=.56, L1=.25, L2=.27, fx=.30, fy=.165, foot=True, tint='RTint'):
    part('Body'); h = L / 2; z = top; prism([(-h, z - .10), (-h - .02, z - .03), (-h + .03, z + .035), (h - .06, z + .035), (h + .01, z - .01), (h, z - .09), (h - .05, z - .115), (-h + .05, z - .115)], -W / 2, W / 2, tint, .02, 4); box((0, 0, z + .036), (L * .66, W * .72, .012), 'RGrey', .004); screws(-L * .29, L * .29, -W * .29, W * .29, z + .042, 5)
    [box((-h + .10 + k * .034, 0, z + .046), (.008, W * .55, .014), 'RAlu', .001) for k in range(5)]; prism([(h - .03, z - .075), (h + .035, z - .065), (h + .045, z - .025), (h + .01, z + .01), (h - .04, z + .01)], -W * .42, W * .42, 'RBlack', .012); sensor((h + .034, 0, z - .03), .85); lamp((h + .035, W * .30, z - .05), .010); lamp((h + .035, -W * .30, z - .05), .010)
    [cyl((x, s * W * .40, z - .045), (x, s * (fy - .034), z - .045), .046, 'RBlack', seg=36, bev=.006) for x in (-fx, fx) for s in (-1, 1)]; box((h - .19, 0, z + .052), (.09, .10, .024), 'RBlack'); lidar((h - .19, 0, z + .062), .036); handle((-.10, W * .32, z + .035), (.05, W * .32, z + .035), .026, .006); handle((-.10, -W * .32, z + .035), (.05, -W * .32, z + .035), .026, .006); antenna((-h + .05, W * .28, z + .035), .12); estop((-h + .06, 0, z + .036)); box((h - .02, 0, z + .012), (.04, W * .5, .004), 'RLed', .001)
    for i, (x, s) in enumerate([(fx, 1), (fx, -1), (-fx, 1), (-fx, -1)]): leg(i, (x, s * fy, z - .045), L1, L2, s, tint, foot=foot)
def b_leg(): dog(.76, .21, .60, .29, .32, .31, .175)
def b_wleg():
    dog(.66, .23, .56, .20, .21, .29, .18, False)
    for i, (x, s) in enumerate([(.29, 1), (.29, -1), (-.29, 1), (-.29, -1)]): wheel(f'Wheel_{i}', (x, s * .243, .56 - .045 - .41), .10, .062, 18, 5, .32)
def b_tleg():
    dog(.70, .24, .50, .17, .15, .30, .18, False)
    for i, (x, s) in enumerate([(.30, 1), (.30, -1), (-.30, 1), (-.30, -1)]): z = .50 - .045 - .32; part(f'Pod_{i}', (x, s * .25, z)); cyl((x, s * .19, z), (x, s * .25, z), .022, 'RSteel'); track('P', s * .25, [(x - .10, z - .045, .042), (x, z - .055, .032), (x + .10, z - .045, .042), (x, z + .012, .036)], .068, 34, .010, False); prism([(x - .10, z - .05), (x + .10, z - .05), (x, z + .03)], s * .205 - .004, s * .205 + .004, 'RAlu', .004)
def drone(R, n, pr, z, scale=1, coax=False, blades=2, tint='RTint', arms=True, legs=True, body=True):
    part('Body'); s = scale
    if body:
        prism([(-.095 * s, z - .022 * s), (-.10 * s, z + .012 * s), (-.05 * s, z + .034 * s), (.05 * s, z + .034 * s), (.105 * s, z + .008 * s), (.10 * s, z - .02 * s), (.05 * s, z - .032 * s), (-.05 * s, z - .032 * s)], -.05 * s, .05 * s, tint, .013 * s, 4); box((-.03 * s, 0, z + .04 * s), (.10 * s, .062 * s, .022 * s), 'RBlack', .006 * s); [box((-.065 * s + k * .012 * s, 0, z + .0525 * s), (.003 * s, .05 * s, .003 * s), 'RAlu', 0) for k in range(6)]; gimbal((.075 * s, 0, z - .026 * s), s); sensor((.102 * s, 0, z), .42 * s); cyl((-.02 * s, 0, z + .05 * s), (-.02 * s, 0, z + .072 * s), .022 * s, 'RWhite', seg=36); [ball((-.10 * s, y * .03 * s, z), .005 * s, 'RLed') for y in (-1, 1)]
    if legs: [(tube([(.05 * s, y * .045 * s, z - .025 * s), (.055 * s, y * .075 * s, z - .07 * s), (.06 * s, y * .085 * s, .008 * s)], .0055 * s, 'RCarbon'), tube([(-.05 * s, y * .045 * s, z - .025 * s), (-.055 * s, y * .075 * s, z - .07 * s), (-.06 * s, y * .085 * s, .008 * s)], .0055 * s, 'RCarbon'), tube([(-.11 * s, y * .085 * s, .010 * s), (-.09 * s, y * .085 * s, .006 * s), (.09 * s, y * .085 * s, .006 * s), (.11 * s, y * .085 * s, .010 * s)], .0065 * s, 'RCarbon')) for y in (-1, 1)]
    body0 = P; rs = []
    for k in range(n):
        a = 2 * math.pi * (k + .5) / n; x, y = R * math.cos(a), R * math.sin(a); d = V((math.cos(a), math.sin(a), 0)); m = .10 * pr + .004
        cyl(tuple(d * .035 * s + V((0, 0, z))), (x, y, z), .0095 * s, 'RCarbon', seg=20); cyl(tuple(d * R * .32 + V((0, 0, z))), tuple(d * (R * .32 + .03 * s) + V((0, 0, z))), .0135 * s, 'RAlu', seg=20); cyl((x, y, z - .012 * s), (x, y, z + .012 * s), m * 1.25, 'RBlack', seg=32); motor((x, y, z + .012 * s), m, m * 1.5); ball((x, y, z - .013 * s), .006 * s, 'RLed' if x < 0 else 'RCable'); rs.append((x, y, z + .012 * s + m * 1.9)); tube([tuple(d * .05 * s + V((0, 0, z + .012 * s))), tuple(d * R * .5 + V((0, 0, z + .013 * s))), (x - d.x * m, y - d.y * m, z + .013 * s)], .0025 * s, 'RCable')
        if coax: b = bmesh.new(); b.free(); cyl((x, y, z - .012 * s), (x, y, z - .012 * s - m * 1.4), m, 'RBlack', seg=32); rs.append((x, y, z - .012 * s - m * 1.8))
    for k, c in enumerate(rs): rotor(f'Rotor_{k}', c, pr, 1 if k % 2 else -1, blades)
    globals()['P'] = body0
def b_scout(): drone(.145, 4, .078, .13, 1.0)
def b_cargo():
    drone(.47, 6, .215, .34, 2.6); box((0, 0, .16), (.34, .26, .17), 'RWhite', .02); [box((x, 0, .16), (.022, .268, .178), 'RBlack', .004) for x in (-.10, .10)]; box((0, 0, .162), (.345, .02, .176), 'RBlack', .003); [cyl((x, y, .24), (x, y, .29), .006, 'RSteel') for x in (-.1, .1) for y in (-.08, .08)]
def b_lift():
    drone(.80, 8, .34, .56, 4.4, True); box((0, 0, .235), (.70, .50, .30), 'RWhite', .025); [box((x, 0, .235), (.035, .512, .312), 'RBlack', .006) for x in (-.21, .21)]; [cyl((x, y, .37), (x, y, .50), .009, 'RSteel') for x in (-.2, .2) for y in (-.15, .15)]
def b_caged():
    drone(.115, 4, .062, .20, .8, legs=False); b = bmesh.new(); bmesh.ops.create_icosphere(b, subdivisions=2, radius=1); E = [(e.verts[0].co.copy(), e.verts[1].co.copy()) for e in b.edges]; VV = [v.co.copy() for v in b.verts]; b.free(); f = lambda p: (p.x * .245, p.y * .245, .20 + p.z * .197)
    [cyl(f(a), f(c), .0028, 'RCarbon', seg=8, bev=0) for a, c in E]; [ball(f(p), .0062, 'RTint', seg=10) for p in VV]; [cyl((0, 0, .20 + s * .02), (0, 0, .20 + s * .19), .004, 'RCarbon', seg=10) for s in (-1, 1)]; [cyl((0, s * .04, .2), (0, s * .24, .2), .004, 'RCarbon', seg=10) for s in (-1, 1)]; [lamp((.09, s * .035, .185), .008) for s in (-1, 1)]
def b_wdrone():
    drone(.20, 4, .105, .17, 1.35, legs=False)
    [cyl((x, s * .06, .15), (x, s * .262, .15), .008, 'RCarbon') for x in (-.142, .142) for s in (-1, 1)]
    for i, (x, s) in enumerate([(.15, 1), (.15, -1), (-.15, 1), (-.15, -1)]):
        c = (x, s * .275, .145); part(f'Wheel_{i}', c); ring(c, (0, 1, 0), .128, .0125, 'RRubber', 56, 12); ring(c, (0, 1, 0), .114, .005, 'RTint', 56, 8); cyl((x, c[1] - .014, .145), (x, c[1] + .014, .145), .02, 'RBlack'); [cyl((x + .018 * math.cos(a), c[1], .145 + .018 * math.sin(a)), (x + .113 * math.cos(a), c[1], .145 + .113 * math.sin(a)), .0036, 'RCarbon', seg=10) for a in (2 * math.pi * k / 7 for k in range(7))]; [box((x + .139 * math.cos(a), c[1], .145 + .139 * math.sin(a)), (.007, .022, .010), 'RRubber', .001, rot(ry=-math.degrees(a))) for a in (2 * math.pi * k / 30 for k in range(30))]
def b_mini(): # small throwable robot: two spiky wheels and a tail
    part('Body'); cyl((0, -.115, .075), (0, .115, .075), .040, 'RTint', seg=48, bev=.006); [cyl((0, s * .085, .075), (0, s * .118, .075), .048, 'RBlack', seg=48) for s in (-1, 1)]; [ring((0, s * .04, .075), (0, 1, 0), .0405, .002, 'RBlack') for s in (-1, 0, 1)]; ball((.036, 0, .085), .013, 'RLens'); ring((.040, 0, .086), (1, 0, .2), .014, .0025, 'RAlu', 28, 8); [lamp((.037, s * .035, .083), .007) for s in (-1, 1)]; tube([(-.036, 0, .068), (-.12, 0, .05), (-.20, 0, .022), (-.225, 0, .012)], .007, 'RRubber'); ball((-.226, 0, .012), .012, 'RRubber'); antenna((-.01, .05, .112), .035); antenna((-.01, -.05, .112), .035)
    for i, s in enumerate((1, -1)):
        c = (0, s * .142, .075); part(f'Wheel_{i}', c); cyl((0, s * .125, .075), (0, s * .165, .075), .040, 'RBlack', seg=40); ring(c, (0, 1, 0), .052, .010, 'RRubber', 48, 10); cyl((0, s * .16, .075), (0, s * .173, .075), .022, 'RTint'); [box((.060 * math.cos(a), s * (.143 + .008 * (-1) ** k), .075 + .060 * math.sin(a)), (.030, .024, .011), 'RRubber', .004, rot(ry=-math.degrees(a))) for k, a in enumerate(2 * math.pi * k / 12 for k in range(12))]
def b_rocker():
    part('Body'); prism([(-.38, .36), (-.40, .42), (-.37, .47), (.35, .47), (.42, .43), (.40, .37), (.34, .345), (-.33, .345)], -.24, .24, 'RTint', .014); box((-.05, 0, .475), (.66, .43, .010), 'RGrey', .003); screws(-.35, .25, -.19, .19, .48, 6); panel((-.2, .08, .482), (.22, .2)); box((-.22, -.12, .505), (.20, .12, .05), 'RWhite', .008); lamp((.41, .17, .41)); lamp((.41, -.17, .41)); fins((-.40, 0, .41), 14, (.012, .003, .07), .026, 1); estop((-.02, .15, .48))
    cyl((.22, 0, .475), (.22, 0, .50), .04, 'RBlack'); cyl((.22, 0, .49), (.22, 0, .625), .017, 'RAlu'); box((.225, 0, .65), (.07, .20, .055), 'RWhite', .012); [(cyl((.258, y, .65), (.272, y, .65), .019, 'RBlack'), ball((.264, y, .65), .0155, 'RLens')) for y in (-.06, .06)]; antenna((-.34, .19, .475), .2); lidar((.02, -.12, .48), .045); handle((-.12, .215, .47), (.06, .215, .47)); handle((-.12, -.215, .47), (.06, -.215, .47))
    for s in (-1, 1):
        y = s * .29; cyl((0, s * .22, .37), (0, s * .32, .37), .045, 'RBlack'); cyl((0, s * .315, .37), (0, s * .33, .37), .03, 'RAlu'); tube([(.47, y, .20), (.42, y, .33), (.30, y, .385), (0, y, .37), (-.17, y, .25)], .019, 'RAlu', seg=16); cyl((-.20, y - .035, .24), (-.20, y + .035, .24), .032, 'RBlack'); tube([(-.02, y, .165), (-.10, y, .25), (-.20, y, .24), (-.36, y, .25), (-.47, y, .165)], .017, 'RAlu', seg=16); [cyl((x, y, .16), (x, y + s * .055, .16), .032, 'RBlack') for x in (-.47, 0, .47)]; tube([(-.1, y - s * .03, .36), (.2, y - s * .03, .40), (.40, y - s * .03, .33), (.46, y - s * .03, .2)], .0045)
        for i, x in enumerate((.47, 0, -.47)): wheel(f'Wheel_{i + (3 if s < 0 else 0)}', (x, s * .385, .165), .165, .13, 20, 8, .22)
def b_sixleg():
    part('Body'); prism([(-.27, .23), (-.30, .28), (-.24, .335), (.20, .335), (.30, .29), (.29, .24), (.22, .215), (-.20, .215)], -.105, .105, 'RTint', .018, 4); box((-.03, 0, .336), (.36, .15, .010), 'RGrey', .003); screws(-.18, .12, -.06, .06, .341, 4); sensor((.300, 0, .275), .8); lamp((.29, .07, .255), .011); lamp((.29, -.07, .255), .011); lidar((.10, 0, .341), .035); antenna((-.2, .06, .335), .1); estop((-.13, 0, .341)); [cyl((x, s * .08, .275), (x, s * .15, .275), .034, 'RBlack') for x in (-.22, 0, .22) for s in (-1, 1)]
    for i, (x, s) in enumerate([(.22, 1), (.22, -1), (0, 1), (0, -1), (-.22, 1), (-.22, -1)]): leg(i, (x, s * .185, .275), .17, .25, s, r=.021)
def b_human():
    part('Body'); z = 1.02; prism([(-.09, z), (-.10, z + .16), (-.075, z + .36), (.05, z + .38), (.115, z + .30), (.105, z + .10), (.08, z)], -.155, .155, 'RTint', .035, 5); prism([(.10, z + .10), (.122, z + .16), (.128, z + .27), (.10, z + .31)], -.085, .085, 'RBlack', .008); box((-.105, 0, z + .20), (.07, .22, .26), 'RBlack', .02); fins((-.142, 0, z + .20), 8, (.006, .004, .2), .022, 1); prism([(-.075, z - .13), (.075, z - .13), (.09, z - .02), (-.085, z - .02)], -.125, .125, 'RBlack', .02); cyl((0, 0, z - .04), (0, 0, z + .03), .07, 'RAlu'); cyl((0, 0, z + .37), (0, 0, z + .43), .036, 'RBlack')
    prism([(-.085, z + .44), (-.095, z + .54), (-.05, z + .61), (.04, z + .61), (.085, z + .55), (.08, z + .45), (.04, z + .42), (-.05, z + .42)], -.075, .075, 'RWhite', .028, 4); prism([(.055, z + .455), (.088, z + .465), (.092, z + .55), (.06, z + .575)], -.062, .062, 'RLens', .012); [cyl((0, s * .074, z + .51), (0, s * .086, z + .51), .024, 'RBlack') for s in (-1, 1)]; box((.129, 0, z + .24), (.004, .09, .006), 'RLed', .001)
    for i, s in enumerate((1, -1)):
        [cyl((0, s * .15, z + .30), (0, s * .20, z + .30), .052, 'RBlack', seg=40)]
    for i, s in enumerate((1, -1)):
        a = (0, s * .225, z + .30); part(f'Arm_{i}', a); ball(a, .056, 'RTint'); cyl((0, a[1], a[2] - .03), (0, a[1], a[2] - .25), .036, 'RTint', .030); cyl((0, a[1] - .035, a[2] - .27), (0, a[1] + .035, a[2] - .27), .033, 'RBlack'); cyl((.01, a[1], a[2] - .29), (.075, a[1], a[2] - .47), .028, 'RAlu', .022); box((.095, a[1], a[2] - .53), (.035, .07, .09), 'RBlack', .012); [tube([(.095, a[1] + q * .022, a[2] - .565), (.105, a[1] + q * .024, a[2] - .605), (.12, a[1] + q * .022, a[2] - .63)], .0085, 'RGrey') for q in (-1, 0, 1)]; tube([(.10, a[1] - s * .03, a[2] - .52), (.125, a[1] - s * .045, a[2] - .555), (.135, a[1] - s * .035, a[2] - .59)], .009, 'RGrey')
        h = (0, s * .095, z - .10); L1, L2 = .43, .44; part(f'Thigh_{i}', h); cyl((0, h[1] - .045, h[2]), (0, h[1] + .05, h[2]), .062, 'RBlack', seg=44, bev=.007); prism([(-.062, h[2] - .02), (.066, h[2] - .02), (.05, h[2] - L1), (-.045, h[2] - L1)], h[1] - .045, h[1] + .045, 'RTint', .02, 4); prism([(-.03, h[2] - .10), (.03, h[2] - .10), (.022, h[2] - L1 * .8), (-.022, h[2] - L1 * .8)], h[1] + s * .04, h[1] + s * .049, 'RBlack', .003)
        k = h[2] - L1; part(f'Shin_{i}', (0, h[1], k)); cyl((0, h[1] - .047, k), (0, h[1] + .047, k), .046, 'RSteel', seg=40, bev=.005); prism([(-.045, k - .02), (.045, k - .02), (.052, k - .15), (.03, k - L2 + .08), (-.03, k - L2 + .08), (-.055, k - .16)], h[1] - .036, h[1] + .036, 'RWhite', .016, 4); cyl((0, h[1] - .035, k - L2 + .075), (0, h[1] + .035, k - L2 + .075), .03, 'RBlack'); dot(f'Foot_{i}', (0, h[1], k - L2))
        part(f'Sole_{i}', (0, h[1], k - L2 + .075)); f = k - L2; prism([(-.08, f + .012), (-.075, f + .055), (.02, f + .075), (.12, f + .045), (.155, f + .014)], h[1] - .042, h[1] + .042, 'RGrey', .012); prism([(-.085, f - .004), (-.085, f + .016), (.16, f + .016), (.155, f - .004)], h[1] - .046, h[1] + .046, 'RRubber', .006)
def b_snake():
    N = 13
    for i in range(N):
        x = .66 - i * .11; c = (x, 0, .066); part(f'Seg_{i:02d}', c); head = i == 0; cyl((x - .048, 0, .066), (x + .044, 0, .066), .052, 'RTint' if i % 2 == 0 else 'RBlack', seg=36, bev=.009); ring((x + .046, 0, .066), (1, 0, 0), .044, .0065, 'RAlu', 40, 8); [box((x, .052 * math.cos(a), .066 + .052 * math.sin(a)), (.074, .008, .012), 'RRubber', .003, rot(rx=math.degrees(a) - 0)) for a in (2 * math.pi * k / 10 for k in range(10))]; box((x + .055 - .11, 0, .066), (.03, .052, .052), 'RSteel', .008) if i < N - 1 else tube([(x - .045, 0, .066), (x - .10, 0, .05), (x - .16, .02, .02)], .007, 'RCable')
        if head: cyl((x + .044, 0, .066), (x + .085, 0, .066), .046, 'RBlack', .034, seg=36, bev=.006); ball((x + .080, 0, .072), .015, 'RLens'); [lamp((x + .083, .023 * math.cos(a), .066 + .023 * math.sin(a)), .0055) for a in (math.pi * .2, math.pi * .8, math.pi * 1.25, math.pi * 1.75)]
def b_ball():
    part('Body', (0, 0, .25)); box((0, 0, .2), (.20, .16, .10), 'RBlack', .02); box((0, 0, .262), (.16, .12, .03), 'RTint', .008); cyl((0, -.21, .25), (0, .21, .25), .012, 'RSteel'); [cyl((0, s * .10, .25), (0, s * .15, .25), .035, 'RAlu') for s in (-1, 1)]; sensor((.10, 0, .275), .6); lamp((.10, .05, .22), .012); lamp((.10, -.05, .22), .012); box((0, 0, .29), (.05, .05, .02), 'RLed', .004)
    part('Wheel_0', (0, 0, .25)); [ring((0, 0, .25), (math.cos(a), 0, math.sin(a)), .232, .0085, 'RTint', 72, 10) for a in (math.pi * k / 6 for k in range(6))]; [ring((0, s * .23 * math.sin(q), .25), (0, 1, 0), .232 * math.cos(q), .0085, 'RTint', 72, 10) for q in (0, .55, 1.05) for s in ((1, -1) if q else (1,))]
    [(cyl((0, s * .205, .25), (0, s * .238, .25), .05, 'RBlack', seg=40), bolts([(.036 * math.cos(a), s * .238, .25 + .036 * math.sin(a)) for a in (2 * math.pi * k / 6 for k in range(6))], (0, s, 0))) for s in (-1, 1)]
    [box((.240 * math.cos(q) * math.cos(a), .240 * math.sin(q), .25 + .240 * math.cos(q) * math.sin(a)), (.016, .05, .014), 'RRubber', .003, rot(ry=-math.degrees(a)) @ rot(rz=math.degrees(q))) for a in (2 * math.pi * k / 24 for k in range(24)) for q in (-.28, .28)]
def b_heavy(): # demolition-class machine with an arm and gripper
    part('Body'); prism([(-1.02, .36), (-1.06, .55), (-1.0, .86), (-.86, .94), (.22, .94), (.42, .84), (.62, .62), (.60, .42), (.5, .34), (-.9, .34)], -.33, .33, 'RTint', .035, 4); box((-.42, 0, .945), (.72, .54, .02), 'RGrey', .006); screws(-.74, -.10, -.24, .24, .955, 7, .008); [box((-.70 + k * .05, 0, .962), (.018, .40, .012), 'RBlack', .003) for k in range(8)]; fins((-1.05, 0, .66), 16, (.03, .008, .24), .032, 1); [lamp((.60, s * .24, .55), .045) for s in (-1, 1)]; sensor((.50, 0, .76), 1.8); [box((-.3, s * .335, .66), (.9, .012, .16), 'RBlack', .004) for s in (-1, 1)]; [bolts([(-.70 + k * .16, s * .342, .66 + q * .06) for k in range(6) for q in (-1, 1)], (0, s, 0), .008) for s in (-1, 1)]
    [handle((-.62, s * .29, .94), (-.36, s * .29, .94), .07, .012) for s in (-1, 1)]; cyl((-.86, .22, .94), (-.86, .22, 1.02), .035, 'RSteel'); cyl((-.93, -.23, .9), (-.93, -.23, 1.16), .028, 'RSteel'); cyl((-.93, -.23, 1.14), (-.965, -.23, 1.20), .028, 'RSteel'); lidar((-.62, 0, .97), .07); antenna((-.95, .1, .93), .42); cyl((-.8, -.02, .95), (-.8, -.02, 1.03), .035, 'RLamp'); estop((-.12, .22, .955))
    cyl((.16, 0, .93), (.16, 0, 1.02), .17, 'RBlack', seg=48, bev=.01); [box((.16, s * .085, 1.07), (.18, .035, .16), 'RTint', .012) for s in (-1, 1)]; cyl((.16, -.13, 1.09), (.16, .13, 1.09), .045, 'RSteel')
    prism([(.10, 1.05), (.12, 1.16), (-.42, 1.46), (-.52, 1.44), (-.50, 1.35), (.05, 1.02)], -.06, .06, 'RTint', .015); cyl((-.46, -.10, 1.41), (-.46, .10, 1.41), .045, 'RSteel'); prism([(-.52, 1.37), (-.50, 1.47), (-.40, 1.50), (.62, 1.33), (.66, 1.26), (.60, 1.24), (-.42, 1.35)], -.05, .05, 'RTint', .015)
    for a, b in (((.05, .078, 1.02), (-.22, .078, 1.27)), ((-.18, -.078, 1.30), (.14, -.078, 1.40))): m = V(a).lerp(V(b), .58); cyl(a, tuple(m), .034, 'RBlack'); cyl(tuple(m), b, .019, 'RAlu'); [cyl((q[0], q[1] - .03, q[2]), (q[0], q[1] + .03, q[2]), .026, 'RSteel') for q in (a, b)]
    tube([(.12, .05, 1.02), (-.05, .10, 1.22), (-.42, .09, 1.52), (-.1, .08, 1.50), (.45, .07, 1.41), (.62, .05, 1.34)], .012); tube([(.12, .07, 1.0), (-.07, .125, 1.20), (-.46, .11, 1.54), (-.1, .10, 1.52), (.45, .09, 1.42), (.62, .07, 1.35)], .012)
    cyl((.64, -.08, 1.285), (.64, .08, 1.285), .05, 'RSteel'); cyl((.64, 0, 1.28), (.72, 0, 1.12), .055, 'RBlack'); [prism([(.70, 1.14), (.78, 1.10), (.86, .96), (.80, .84), (.77, .86), (.81, .97), (.74, 1.06)], s * .05 - .018, s * .05 + .018, 'RSteel', .006) for s in (-1, 1)]; prism([(.68, 1.12), (.66, 1.02), (.70, .88), (.76, .84), (.74, .92), (.72, 1.02), (.74, 1.10)], -.03, .03, 'RSteel', .006)
    [prism([(-.86, .16), (.84, .16), (.92, .26), (.80, .40), (-.84, .40), (-.94, .28)], s * .36 - .03, s * .36 + .03, 'RBlack', .012) for s in (-1, 1)]
    for t, s in (('L', 1), ('R', -1)): track(t, s * .47, [(-.92, .29, .235), (-.55, .13, .10), (-.20, .13, .10), (.15, .13, .10), (.50, .13, .10), (.90, .31, .235)], .25, 62, .034); part('Guard' + t); prism([(-1.0, .57), (-.92, .60), (.86, .62), (1.04, .59), (1.04, .575), (.86, .60), (-.92, .58)], s * .47 - .135, s * .47 + .135, 'RTint', .004)

ids = 'wheel track leg wleg tleg scout cargo mini rocker sixleg human snake ball heavy caged lift wdrone'.split(); show = []
for n, i in enumerate(ids):
    PARTS.clear(); EMPT.clear(); root = bpy.data.objects.new('Bot_' + i, None); bpy.context.collection.objects.link(root); globals()['b_' + i](); obs = [p.done(root) for p in PARTS if len(p.bm.faces)]
    for o in obs: o.name = i + '__' + o.name.split('.')[0]
    for name, at in EMPT: e = bpy.data.objects.new(i + '__' + name, None); e.location = at; e.parent = root; e.empty_display_size = .01; bpy.context.collection.objects.link(e)
    pts = [o.matrix_basis @ v.co for o in obs if '__Link' not in o.name for v in o.data.vertices]; lo = V([min(p[k] for p in pts) for k in range(3)]); hi = V([max(p[k] for p in pts) for k in range(3)]); print('BOT', i, [round(x, 2) for x in hi - lo], 'low', round(lo.z, 3), sum(len(o.data.polygons) for o in obs), 'faces', len(obs), 'parts'); show.append(root)
bpy.ops.export_scene.fbx(filepath=argv[0], use_selection=False, object_types={'MESH', 'EMPTY'}, use_mesh_modifiers=True, axis_forward='-Z', axis_up='Y', apply_unit_scale=True, apply_scale_options='FBX_SCALE_UNITS', bake_space_transform=False, add_leaf_bones=False, mesh_smooth_type='OFF', path_mode='STRIP')
# preview sheet: laid out in rows, tracks filled in
for r in show:
    L = [o for o in r.children if '__Link' in o.name]; E = [o for o in r.children if '__Path' in o.name]
    for t in 'LR':
        q = sorted([e for e in E if '__Path' + t in e.name], key=lambda e: e.name)
        for k, e in enumerate(q): d = q[(k + 1) % len(q)].location - e.location; c = bpy.data.objects.new('l', L[0].data); bpy.context.collection.objects.link(c); c.parent = r; u = d.normalized(); c.matrix_basis = M.Translation(e.location) @ M(((u.x, 0, -u.z, 0), (0, 1, 0, 0), (u.z, 0, u.x, 0), (0, 0, 0, 1)))
    if L: L[0].hide_render = True
order = ['wheel track leg wleg tleg rocker', 'scout caged wdrone mini ball snake sixleg', 'cargo lift heavy human']; y = 0
for row, gap in zip(order, (1.25, 1.0, 2.6)):
    x = 0
    for i in row.split(): show[ids.index(i)].location = (y, -x, 0); show[ids.index(i)].rotation_euler = (0, 0, math.radians(-28)); x += gap
    y -= 2.0 if gap < 2 else 0
sc = bpy.context.scene; sc.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in [e.identifier for e in type(sc.render).bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE_NEXT'; w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.7, .74, .8, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .7
bpy.ops.mesh.primitive_plane_add(size=60); s = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); s.data.energy = 3.5; s.data.angle = .05; s.rotation_euler = (.7, .35, .4); bpy.context.collection.objects.link(s); c = bpy.data.objects.new('c', bpy.data.cameras.new('c')); bpy.context.collection.objects.link(c); sc.camera = c; sc.render.resolution_x, sc.render.resolution_y = 1800, 760
for n, (tx, ty, tz, d, lens) in enumerate([(0, -3.1, .25, 6.2, 30), (-2, -3.0, .15, 5.4, 30), (-4, -3.9, .5, 8.6, 28)]):
    t = V((tx, ty, tz)); c.location = t + V((.80, 0, .55)).normalized() * d; c.rotation_euler = (t - c.location).to_track_quat('-Z', 'Y').to_euler(); c.data.lens = lens; sc.render.filepath = f'{argv[1]}_{n}.png'; bpy.ops.render.render(write_still=True)
