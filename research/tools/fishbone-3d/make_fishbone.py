"""Власна модель риб'ячої кістки. Запуск без вікна Blender:

    uv venv -p 3.13 venv && uv pip install --python venv/bin/python bpy==5.3.1
    venv/bin/python make_fishbone.py --ribs 6 --out fishbone.glb [--render preview.png]

Кожна кістка є окремим об'єктом зі своїм ім'ям (Skull, Jaw, Vertebra_03,
RibU_02, RibL_02, Tail_04), тому програма може показувати, підсвічувати й
збирати їх поодинці. Затінення щілин запечене в кольори вершин, текстур немає.
"""
import argparse
import json
import math
import random
import sys

import bpy
import bmesh  # лише після bpy
from mathutils import Matrix, Vector

p = argparse.ArgumentParser()
p.add_argument("--ribs", type=int, default=6)
p.add_argument("--vertebrae", type=int, default=15)
p.add_argument("--seed", type=int, default=7)
p.add_argument("--out", default="fishbone.glb")
p.add_argument("--render", default="")
p.add_argument("--size", type=int, default=1200)
p.add_argument("--only", default="", help="експортувати лише кістки з цими префіксами, напр. Skull,Jaw")
p.add_argument("--js", default="", help="записати вибрані кістки як JS-модуль: тоді GLTFLoader не потрібен")
a = p.parse_args(sys.argv[1:])
random.seed(a.seed)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

BONE = (0.902, 0.863, 0.765)  # колір «Кістка» #E6DCC3 з research/game/dredge.md


def srgb(c):
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


mat = bpy.data.materials.new("Bone")
mat.use_nodes = True
nt = mat.node_tree
bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
bsdf.inputs["Roughness"].default_value = 0.85
col = nt.nodes.new("ShaderNodeVertexColor")
col.layer_name = "Col"
nt.links.new(col.outputs["Color"], bsdf.inputs["Base Color"])


# Риба лежить уздовж X: голова ліворуч (мінус), хвіст праворуч. Z угору.
def spine(t):
    """Точка хребта; t від 0 (потилиця) до 1 (хвіст). Легка дуга, а не пряма."""
    return Vector((-0.55 + 2.55 * t, 0.0, 0.10 * math.sin(t * math.pi * 1.15) - 0.05 * t))


def tangent(t):
    e = 1e-3
    return (spine(min(1, t + e)) - spine(max(0, t - e))).normalized()


def add(name, bm, bevel=0.0):
    me = bpy.data.meshes.new(name)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    me.materials.append(mat)
    if bevel:
        m = ob.modifiers.new("b", "BEVEL")
        m.width, m.segments, m.limit_method = bevel, 1, "ANGLE"
        apply(ob)
    return ob


def apply(ob):
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    for m in list(ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)
    ob.select_set(False)


def tube(rings, sides, twist=0.0):
    """Гранована трубка: rings = [(центр, напрям, радіус_a, радіус_b)]."""
    bm = bmesh.new()
    prev = None
    for c, d, ra, rb in rings:
        d = d.normalized()
        side = Vector((0, 1, 0))
        up = d.cross(side).normalized()
        ring = []
        for i in range(sides):
            ang = twist + 2 * math.pi * i / sides
            j = 1 + random.uniform(-0.06, 0.06)
            ring.append(bm.verts.new(c + side * math.cos(ang) * rb * j + up * math.sin(ang) * ra * j))
        if prev:
            for i in range(sides):
                bm.faces.new((prev[i], prev[(i + 1) % sides], ring[(i + 1) % sides], ring[i]))
        else:
            bm.faces.new(ring[::-1])
        prev = ring
    bm.faces.new(prev)
    return bm


def plate(points, thickness):
    """Пласка кістка за контуром у площині XZ, товщина за Y."""
    bm = bmesh.new()
    f = [bm.verts.new((x, -thickness / 2, z)) for x, z in points]
    b = [bm.verts.new((x, thickness / 2, z)) for x, z in points]
    bm.faces.new(f)
    bm.faces.new(b[::-1])
    n = len(points)
    for i in range(n):
        bm.faces.new((f[i], b[i], b[(i + 1) % n], f[(i + 1) % n]))
    return bm


def envelope(t):
    """Огинальна лінія тіла: найширше на третині, вузько біля хвоста."""
    return 0.62 * (math.sin(math.pi * min(1, (t + 0.10) ** 0.62)) ** 0.9) + 0.03


# Хребці: «котушка» з перетинкою
n = a.vertebrae
for i in range(n):
    t = (i + 0.5) / n
    c, d = spine(t), tangent(t)
    half = 2.55 / n * 0.43
    r = 0.075 * (1 - 0.55 * t)
    add(f"Vertebra_{i + 1:02d}", tube(
        [(c - d * half, d, r, r), (c - d * half * 0.45, d, r * 0.62, r * 0.62),
         (c + d * half * 0.45, d, r * 0.62, r * 0.62), (c + d * half, d, r * 0.96, r * 0.96)], 6, math.pi / 6))

# Ребра: відхилені до хвоста й вигнуті
for i in range(a.ribs):
    t = 0.07 + 0.70 * i / max(1, a.ribs - 1)
    base, d = spine(t), tangent(t)
    for sign, tag, k in ((1, "U", 0.92), (-1, "L", 1.0)):
        length = envelope(t) * k * random.uniform(0.95, 1.05)
        lean = math.radians(62)
        rings, steps = [], 5
        pos = base + Vector((0, 0, sign * 0.04))
        for s in range(steps + 1):
            u = s / steps
            ang = lean - math.radians(26) * u  # кінчик загинається до хвоста
            direction = (d * math.cos(ang) + Vector((0, 0, sign)) * math.sin(ang)).normalized()
            w = 0.034 * (1 - 0.78 * u) * (1.25 if s == 0 else 1)
            rings.append((pos.copy(), direction, w, w * 0.8))
            pos += direction * length / steps
        add(f"Rib{tag}_{i + 1:02d}", tube(rings, 5))

# Хвостове віяло
end, d = spine(1.0), tangent(1.0)
fan = 6
for i in range(fan):
    k = i / (fan - 1) * 2 - 1
    ang = math.radians(48) * k + math.atan2(d.z, d.x)
    L = 0.40 + 0.20 * abs(k)
    w = 0.052
    pts = [(0, -0.014), (L * 0.55, -w * 0.62), (L, -w * 0.9), (L * 1.03, w * 0.2), (L * 0.96, w), (L * 0.5, w * 0.55), (0, 0.014)]
    rot = [(x * math.cos(ang) - z * math.sin(ang) + end.x - 0.03, x * math.sin(ang) + z * math.cos(ang) + end.z) for x, z in pts]
    add(f"Tail_{i + 1:02d}", plate(rot, 0.028 - 0.006 * abs(k)), 0.004)

# Череп: контур, фаска, вирізи для ока та зябер (тут Blender справді зручніший)
o = spine(0)
skull = [(0.02, 0.10), (-0.10, 0.27), (-0.30, 0.31), (-0.52, 0.22), (-0.72, 0.07), (-0.83, -0.035),
         (-0.70, -0.055), (-0.52, -0.075), (-0.36, -0.13), (-0.22, -0.27), (-0.06, -0.25), (0.03, -0.09)]
sk = add("Skull", plate([(x + o.x, z + o.z) for x, z in skull], 0.24), 0.055)


def cut(target, kind, loc, **kw):
    if kind == "eye":
        bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=kw["r"], depth=1, location=loc, rotation=(math.pi / 2, 0, 0.0))
        c = bpy.context.object
    else:
        c = add("cutter", plate(kw["pts"], 1.0))
    m = target.modifiers.new("cut", "BOOLEAN")
    m.object, m.operation, m.solver = c, "DIFFERENCE", "EXACT"
    apply(target)
    bpy.data.objects.remove(c, do_unlink=True)


cut(sk, "eye", (o.x - 0.44, 0, o.z + 0.10), r=0.082)
cut(sk, "gill", None, pts=[(o.x + x, o.z + z) for x, z in [(-0.15, 0.15), (-0.205, 0.0), (-0.165, -0.17), (-0.128, -0.165), (-0.165, 0.0), (-0.115, 0.14)]])

jaw = [(-0.80, -0.085), (-0.62, -0.105), (-0.44, -0.135), (-0.31, -0.20), (-0.30, -0.255), (-0.46, -0.235), (-0.66, -0.175), (-0.80, -0.125)]
add("Jaw", plate([(x + o.x, z + o.z) for x, z in jaw], 0.15), 0.025)

objs = [ob for ob in scene.objects if ob.type == "MESH"]

# Затінення щілин: промені Cycles у кольори вершин
for ob in objs:
    me = ob.data
    ca = me.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
    me.color_attributes.active_color = ca
    for poly in me.polygons:
        poly.use_smooth = False

scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 48
scene.world = bpy.data.worlds.new("w")
scene.world.light_settings.distance = 0.35
for ob in objs:
    ob.select_set(True)
bpy.context.view_layer.objects.active = objs[0]
scene.render.bake.target = "VERTEX_COLORS"
bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
b = srgb(BONE)
deep = srgb((0.33, 0.40, 0.40))  # щілини йдуть у холодний тон води
for ob in objs:
    ca = ob.data.color_attributes["Col"]
    for c in ca.data:
        ao = max(0.0, min(1.0, (c.color[0] - 0.15) / 0.75))
        c.color = (*[deep[i] + (b[i] - deep[i]) * ao for i in range(3)], 1)
    # Точка обертання кожної кістки в її основі, щоб збирання виглядало природно
    if ob.name.startswith("Rib"):
        t = 0.07 + 0.70 * (int(ob.name[-2:]) - 1) / max(1, a.ribs - 1)
        piv = spine(t)
    elif ob.name.startswith("Tail"):
        piv = end
    elif ob.name in ("Skull", "Jaw"):
        piv = o + Vector((-0.30, 0, -0.18)) if ob.name == "Jaw" else o
    else:
        piv = sum((v.co for v in ob.data.vertices), Vector()) / len(ob.data.vertices)
    ob.data.transform(Matrix.Translation(-piv))
    ob.location = piv

if a.only:
    for ob in objs:
        ob.select_set(ob.name.startswith(tuple(a.only.split(","))))
bpy.ops.export_scene.gltf(filepath=a.out, export_format="GLB", use_selection=True, export_yup=True,
                          export_texcoords=False, export_normals=True, export_vertex_color="ACTIVE",
                          export_all_vertex_colors=False)
if a.js:
    # Осі three.js: x праворуч, y угору, z до глядача. p = тисячні частки, a = відкритість 0…255
    parts = {}
    for ob in (o for o in objs if o.select_get()):
        me = ob.data
        me.calc_loop_triangles()
        ca, verts, tri, ao = me.color_attributes["Col"].data, [], [], []
        for v in me.vertices:
            verts += [round(v.co.x * 1000), round(v.co.z * 1000), round(-v.co.y * 1000)]
        for lt in me.loop_triangles:
            for li in lt.loops:
                tri.append(me.loops[li].vertex_index)
                ao.append(max(0, min(255, round((ca[li].color[0] - deep[0]) / (b[0] - deep[0]) * 255))))
        L = ob.location
        parts[ob.name] = dict(at=[round(L.x * 1000), round(L.z * 1000), round(-L.y * 1000)], p=verts, i=tri, a=ao)
    with open(a.js, "w") as f:
        f.write("// Створено make_fishbone.py --only Skull,Jaw --js. Не правити руками.\nexport const PARTS = "
                + json.dumps(parts, separators=(",", ":")) + "\n")
tris = sum(len(p.vertices) - 2 for ob in objs for p in ob.data.polygons)
print(f"objects={len(objs)} triangles={tris}")

if a.render:
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 4.4
    cam.location = (0.55, -6, 1.1)
    cam.rotation_euler = (Vector((0.55, 0, 0.0)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(cam)
    scene.camera = cam

    def sun(energy, rot, color):
        ld = bpy.data.lights.new("s", "SUN")
        ld.energy, ld.color, ld.angle = energy, color, 0.05
        lo = bpy.data.objects.new("s", ld)
        lo.rotation_euler = rot
        scene.collection.objects.link(lo)
    sun(4.2, (math.radians(38), 0, math.radians(-42)), (1.0, 0.80, 0.52))
    sun(0.9, (math.radians(120), 0, math.radians(30)), (0.45, 0.72, 0.80))
    scene.world.use_nodes = True
    bg = next(x for x in scene.world.node_tree.nodes if x.type == "BACKGROUND")
    bg.inputs[0].default_value = (*srgb((0.09, 0.188, 0.227)), 1)
    bg.inputs[1].default_value = 1.0
    scene.view_settings.view_transform = "Standard"
    scene.cycles.samples = 64
    scene.render.resolution_x, scene.render.resolution_y = a.size, a.size // 2
    scene.render.filepath = a.render
    if a.render.endswith(".jpg"):
        scene.render.image_settings.file_format, scene.render.image_settings.quality = "JPEG", 86
    bpy.ops.render.render(write_still=True)
