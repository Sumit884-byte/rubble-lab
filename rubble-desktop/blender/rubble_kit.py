# Broken concrete, rebar, bricks and ruined-wall pieces. Run: Blender -b -P rubble_kit.py -- <out.fbx> <preview.png>
import bpy, bmesh, math, random, sys
from mathutils import Vector, noise, Matrix
out, shot = sys.argv[sys.argv.index('--') + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
def mat(n, c, r=0.9, m=0.0):
    x = bpy.data.materials.new(n); x.use_nodes = True; b = x.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = r; b.inputs['Metallic'].default_value = m; return x
CAST, FRAC, STEEL, BRICK = mat('Cast', (.42, .40, .37)), mat('Fracture', (.52, .49, .45)), mat('Rebar', (.25, .11, .06), .8, .6), mat('Brick', (.42, .17, .11))
def link(me, name, mats):
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    for m in mats: me.materials.append(m)
    return o
def rebar(bm, pts, r=0.008, mi=2, seg=6):
    # ribbed bar swept along points
    P = [Vector(p) for p in pts]; fine = []
    for a, b in zip(P, P[1:]):
        n = max(2, int((b - a).length / 0.012)); fine += [a.lerp(b, k / n) for k in range(n)]
    fine.append(P[-1]); prev = None; up = Vector((0.13, 0.31, 0.94)).normalized()
    for k, p in enumerate(fine):
        t = (fine[min(k + 1, len(fine) - 1)] - fine[max(k - 1, 0)]).normalized(); x = t.cross(up); x = x.normalized() if x.length > 1e-3 else Vector((1, 0, 0)); y = t.cross(x); q = r * (1.16 if k % 2 == 0 else 0.95)
        ring = [bm.verts.new(p + (x * math.cos(a) + y * math.sin(a)) * q) for a in [2 * math.pi * j / seg for j in range(seg)]]
        if prev:
            for j in range(seg): f = bm.faces.new((prev[j], prev[(j + 1) % seg], ring[(j + 1) % seg], ring[j])); f.material_index = mi; f.smooth = True
        prev = ring
    f = bm.faces.new(prev); f.material_index = mi
def bend(R, p, d, L):
    d = d.normalized(); pts = [p - d * 0.05]; q = p.copy(); curl = Vector((R.uniform(-1, 1), R.uniform(-1, 1), R.uniform(-.2, 1))) * R.uniform(.2, 1.3); n = 9
    for k in range(n): pts.append(q.copy()); q = q + d * (L / n); d = (d + curl * (1.0 / n)).normalized()
    return pts
def piece(name, w, d, h, seed, cuts, bars=0, keep_long=False, detail=0.032):
    """A cast slab or block, cut by rough fracture planes. Cast faces stay flat; broken faces get coarse and fine relief."""
    R = random.Random(seed); bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.scale(bm, vec=(w, d, h), verts=bm.verts)
    for k in range(cuts):
        a = 2 * math.pi * (k + R.uniform(-.35, .35)) / max(1, cuts); n = Vector((math.cos(a), math.sin(a), R.uniform(-.38, .38))).normalized()
        reach = abs(n.x) * w / 2 + abs(n.y) * d / 2; c = n * reach * R.uniform(.62, .9)
        g = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=c, plane_no=n, clear_outer=True); e = [x for x in g['geom_cut'] if isinstance(x, bmesh.types.BMEdge)]
        for f in bmesh.ops.holes_fill(bm, edges=e)['faces']: f.material_index = 1
    bmesh.ops.triangulate(bm, faces=bm.faces)
    size = max(w, d, h); tgt = detail
    for _ in range(9):
        L = [e for e in bm.edges if e.calc_length() > tgt * 1.5]
        if not L: break
        bmesh.ops.subdivide_edges(bm, edges=L, cuts=1, use_grid_fill=False); bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.normal_update(); off = Vector((seed * 3.7, seed * 1.3, seed * 7.1)); moves = []
    for v in bm.verts:
        fr = [f for f in v.link_faces if f.material_index == 1]; edge = any(e.calc_face_angle(0) > .6 for e in v.link_edges); p = v.co + off
        if fr: # aggregate stones and coarse shelving
            n = sum((f.normal for f in fr), Vector()).normalized(); s = noise.fractal(p * (7 if size > .3 else 16), 1.0, 2.1, 4) * .035 + (noise.voronoi(p * 34)[0][0] - .35) * -.016 + noise.noise(p * 2.6) * .05
            if len(fr) < len(v.link_faces): s = -abs(s) * .5 - max(0, noise.noise(p * 11)) * .03 # chipped rim
            k = max(.55, min(1, size / .6)) if size > .1 else .22; moves.append((v, n * s * k))
        elif edge: moves.append((v, -v.normal * max(0, noise.noise(p * 9) + .12) * .035 * min(1, size)))
        else: moves.append((v, v.normal * noise.noise(p * 6) * .0025))
    for v, m in moves: v.co += m
    for f in bm.faces: f.smooth = True
    cx = [f for f in bm.faces if f.material_index == 1 and abs(f.normal.z) < .7]; R.shuffle(cx); used = []
    for f in cx:
        if len(used) >= bars: break
        p = f.calc_center_median()
        if any((p - u).length < .09 for u in used) or abs(p.z) > h * .36: continue
        used.append(p.copy()); n = f.normal.copy(); n.z *= .3; rebar(bm, bend(R, p, n, R.uniform(.12, .5)), R.choice((.006, .008, .010)))
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); o = link(me, name, [CAST, FRAC, STEEL, BRICK])
    for m in ():
        pass
    # origin at the bottom middle, so the app can stand it on the ground
    zs = [me.vertices[i].co.z for pl in me.polygons if pl.material_index < 2 for i in pl.vertices]; z0 = min(zs)
    for v in me.vertices: v.co.z -= z0
    me.set_sharp_from_angle(angle=math.radians(38)); return o
def brick(name, seed, broken):
    R = random.Random(seed); bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.scale(bm, vec=(.215, .1025, .065), verts=bm.verts)
    if broken:
        n = Vector((1, R.uniform(-.5, .5), R.uniform(-.4, .4))).normalized(); g = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=n * R.uniform(-.03, .05), plane_no=n, clear_outer=True); bmesh.ops.holes_fill(bm, edges=[x for x in g['geom_cut'] if isinstance(x, bmesh.types.BMEdge)])
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=.003, segments=1, affect='EDGES'); bmesh.ops.triangulate(bm, faces=bm.faces)
    for _ in range(4): bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if e.calc_length() > .05], cuts=1); bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.normal_update()
    for v in bm.verts:
        p = v.co + Vector((seed * 2.1, 5, 1)); v.co += v.normal * (noise.noise(p * 40) * .0022 - max(0, noise.noise(p * 18) - .22) * .018)
    for f in bm.faces: f.material_index = 3; f.smooth = True
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); link(me, name, [CAST, FRAC, STEEL, BRICK]); me.set_sharp_from_angle(angle=math.radians(40))
def bars(name, seed, L, n, r):
    R = random.Random(seed); bm = bmesh.new()
    for k in range(n):
        p = Vector((R.uniform(-.15, .15), R.uniform(-.15, .15), 0)); d = Vector((R.uniform(-.7, .7), R.uniform(-.7, .7), 1)); rebar(bm, bend(R, p, d, L * R.uniform(.6, 1.1)), r)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); link(me, name, [CAST, FRAC, STEEL, BRICK])
i = 0
for k in range(12): piece(f'Slab_{k:02d}', 1, 1, .2, 100 + k, 4 + k % 3, bars=(0, 3, 6, 2)[k % 4])       # flat broken floor pieces; the app scales them
for k in range(8): piece(f'Block_{k:02d}', .8, .6, .5, 200 + k, 4 + k % 3, bars=(0, 2, 4)[k % 3])
for k in range(10): piece(f'Lump_{k:02d}', .22, .18, .14, 300 + k, 5, detail=.022)
for k in range(8): piece(f'Grit_{k:02d}', .05, .045, .032, 400 + k, 5, detail=.013)
for k in range(5): piece(f'Floor_{k:02d}', 4, 3.2, .25, 500 + k, 3 + k % 2, bars=22, detail=.085)            # big fallen floor slabs
for k in range(4): brick(f'Brick_{k:02d}', 600 + k, False)
for k in range(4): brick(f'BrickHalf_{k:02d}', 620 + k, True)
for k in range(4): bars(f'Bars_{k:02d}', 700 + k, .9, 5, .008)
for n in ('Cast', 'Fracture', 'Rebar', 'Brick'): pass
for o in bpy.data.objects: # simple box mapping, 1 unit = 1 m
    me = o.data; uv = me.uv_layers.new(name='UV')
    for p in me.polygons:
        a = max(range(3), key=lambda q: abs(p.normal[q])); s = 4.6 if p.material_index == 3 else 1
        for li in p.loop_indices: c = me.vertices[me.loops[li].vertex_index].co; uv.data[li].uv = (c[(a + 1) % 3] * s, c[(a + 2) % 3] * s)
import collections
Q = collections.defaultdict(list)
for o in bpy.data.objects: Q[o.name.split('_')[0]].append(sum(len(p.vertices) - 2 for p in o.data.polygons))
print('KIT', {k: sum(v) // len(v) for k, v in Q.items()}, len(bpy.data.objects), 'objects', sum(len(o.data.polygons) for o in bpy.data.objects), 'triangles')
# simple versions for far away
for o in [q for q in bpy.data.objects if q.type == 'MESH']:
    n = sum(len(p.vertices) - 2 for p in o.data.polygons); c = o.copy(); c.data = o.data.copy(); c.name = 'L' + o.name; bpy.context.collection.objects.link(c); goal = {'Brick': 24, 'BrickHalf': 24, 'Grit': 24, 'Lump': 60, 'Bars': 500, 'Floor': 1500}.get(o.name.split('_')[0], 420)
    if n > goal: d = c.modifiers.new('d', 'DECIMATE'); d.ratio = goal / n; d.use_collapse_triangulate = True
bpy.ops.export_scene.fbx(filepath=out, use_selection=False, apply_scale_options='FBX_SCALE_UNITS', axis_forward='-Z', axis_up='Y', bake_space_transform=True, mesh_smooth_type='OFF', use_tspace=True, add_leaf_bones=False)
# contact sheet
x = y = 0; row = 0
for o in sorted([q for q in bpy.data.objects if q.name[0] != 'L' or q.name.startswith('Lump')], key=lambda q: q.name):
    s = max(o.dimensions) or 1; o.scale = (1 / s,) * 3; o.location = (x * 1.25, -y * 1.25, 0); x += 1
    if x == 11: x = 0; y += 1
sc = bpy.context.scene; cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); cam.location = (6.2, -10.5, 9.5); cam.rotation_euler = (math.radians(42), 0, 0); sc.camera = cam; cam.data.lens = 30
sun = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); sun.data.energy = 4; sun.rotation_euler = (.7, .5, .3); sc.collection.objects.link(sun); w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.5, .55, .6, 1)
sc.render.engine = 'BLENDER_EEVEE'; sc.render.resolution_x = 1600; sc.render.resolution_y = 1000; sc.render.filepath = shot; bpy.ops.render.render(write_still=True)
