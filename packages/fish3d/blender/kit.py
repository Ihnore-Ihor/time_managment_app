"""Спільні цеглинки для моделей. Усе будується числами, чужих моделей немає.

Осі Blender: x праворуч, y від глядача, z угору. У three.js: x, z, -y.
Кожна грань має матеріал із PALETTE; самі кольори вибирає програма, тут лише номери.
"""
import base64
import math
import random
import struct

import bpy
import bmesh  # лише після bpy
from mathutils import Euler, Matrix, Vector

PALETTE = ["wood", "woodDark", "woodLight", "paint", "rope", "cloth", "iron", "rust", "thatch", "rock",
           "rockDark", "moss", "bone", "white", "cat", "clay", "lamp", "window", "beacon", "weed", "jelly"]
M = {n: i for i, n in enumerate(PALETTE)}
rnd = random.Random(7)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.world = bpy.data.worlds.new("w")
    return s


class Part:
    """Набір граней, що їде в програму одним куском."""

    def __init__(self, name):
        self.name, self.bm = name, bmesh.new()

    def face(self, vs, mat):
        try:
            f = self.bm.faces.new(vs)
        except ValueError:
            return None
        f.material_index = M[mat]
        return f

    def box(self, c, size, mat, rot=(0, 0, 0), j=0.0, taper=(1, 1), top=None):
        """Брусок. j: нерівність кутів, taper: у скільки разів вужчий верх."""
        R = Euler(rot).to_matrix()
        v = []
        for sz in (-1, 1):
            for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                k = taper if sz > 0 else (1, 1)
                p = Vector((sx * size[0] / 2 * k[0], sy * size[1] / 2 * k[1], sz * size[2] / 2))
                p += Vector([rnd.uniform(-j, j) for _ in range(3)])
                v.append(self.bm.verts.new(R @ p + Vector(c)))
        self.face(v[3::-1], mat)
        self.face(v[4:8], top or mat)
        for i in range(4):
            n = (i + 1) % 4
            self.face((v[i], v[n], v[4 + n], v[4 + i]), mat)
        return self

    def beam(self, a, b, w, h, mat, j=0.0, up=(0, 0, 1)):
        """Дошка чи брус від точки до точки."""
        a, b = Vector(a), Vector(b)
        d = (b - a).normalized()
        side = d.cross(Vector(up))
        side = (side if side.length > 1e-4 else d.cross(Vector((0, 1, 0)))).normalized()
        u = side.cross(d).normalized()
        rings = []
        for p in (a, b):
            rings.append([self.bm.verts.new(p + side * sx * w / 2 + u * sz * h / 2 + Vector([rnd.uniform(-j, j) for _ in range(3)]))
                          for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
        self.face(rings[0][::-1], mat)
        self.face(rings[1], mat)
        for i in range(4):
            n = (i + 1) % 4
            self.face((rings[0][i], rings[0][n], rings[1][n], rings[1][i]), mat)
        return self

    def tube(self, pts, r, sides, mat, j=0.0, caps=True, twist=0.0):
        """Гранована трубка за точками; r число або список."""
        pts = [Vector(p) for p in pts]
        rs = r if isinstance(r, (list, tuple)) else [r] * len(pts)
        prev = None
        ref = Vector((0, 1, 0))
        for k, p in enumerate(pts):
            d = (pts[min(k + 1, len(pts) - 1)] - pts[max(k - 1, 0)]).normalized()
            if abs(d.dot(ref)) > 0.95:
                ref = Vector((1, 0, 0))
            s = d.cross(ref).normalized()
            u = s.cross(d).normalized()
            ring = [self.bm.verts.new(p + (s * math.cos(a) + u * math.sin(a)) * rs[k] * (1 + rnd.uniform(-j, j)))
                    for a in (twist + 2 * math.pi * i / sides for i in range(sides))]
            if prev:
                for i in range(sides):
                    n = (i + 1) % sides
                    self.face((prev[i], prev[n], ring[n], ring[i]), mat)
            elif caps:
                self.face(ring[::-1], mat)
            prev = ring
        if caps:
            self.face(prev, mat)
        return self

    def lathe(self, c, prof, sides, mat, j=0.0, rot=(0, 0, 0), mats=None):
        """Точене тіло: prof = [(радіус, висота)]."""
        R, c = Euler(rot).to_matrix(), Vector(c)
        prev = None
        for k, (r, z) in enumerate(prof):
            ring = [self.bm.verts.new(c + R @ Vector((math.cos(a) * r * (1 + rnd.uniform(-j, j)), math.sin(a) * r * (1 + rnd.uniform(-j, j)), z)))
                    for a in (2 * math.pi * (i + 0.5) / sides for i in range(sides))]
            m = mats[k - 1] if mats and k else mat
            if prev:
                for i in range(sides):
                    n = (i + 1) % sides
                    self.face((prev[i], prev[n], ring[n], ring[i]), m)
            else:
                self.face(ring[::-1], mat)
            prev = ring
        self.face(prev, mats[-1] if mats else mat)
        return self

    def sheet(self, rows, mat, close=False, flip=False):
        """Сітка точок рядами; mat рядок або функція (ряд, стовпець)."""
        vs = [[self.bm.verts.new(Vector(p)) for p in r] for r in rows]
        for i in range(len(vs) - 1):
            n = len(vs[i])
            for k in range(n if close else n - 1):
                q = (vs[i][k], vs[i][(k + 1) % n], vs[i + 1][(k + 1) % n], vs[i + 1][k])
                self.face(q[::-1] if flip else q, mat(i, k) if callable(mat) else mat)
        return vs

    def prism(self, pts, y0, y1, mat):
        """Пластина за контуром у площині XZ між y0 та y1."""
        f = [self.bm.verts.new((x, y0, z)) for x, z in pts]
        b = [self.bm.verts.new((x, y1, z)) for x, z in pts]
        self.face(f, mat)
        self.face(b[::-1], mat)
        for i in range(len(pts)):
            n = (i + 1) % len(pts)
            self.face((f[i], b[i], b[n], f[n]), mat)
        return self

    def rock(self, c, size, mat, seed, sub=2, top=None, cut=0.25):
        """Кутаста брила: кулю зрізано кількома площинами."""
        r = random.Random(seed)
        g = bmesh.new()
        bmesh.ops.create_icosphere(g, subdivisions=sub, radius=1)
        planes = [(Vector([r.uniform(-1, 1) for _ in range(3)]).normalized(), r.uniform(1 - cut * 1.6, 1 - cut * 0.4)) for _ in range(14)]
        for v in g.verts:
            for n, d in planes:
                k = v.co.dot(n)
                if k > d:
                    v.co -= n * (k - d)
            v.co *= 1 + r.uniform(-0.05, 0.05)
        bmesh.ops.dissolve_limit(g, angle_limit=math.radians(9), verts=g.verts, edges=g.edges)
        m = {v: self.bm.verts.new(Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2])) + Vector(c)) for v in g.verts}
        g.normal_update()
        for f in g.faces:
            self.face([m[v] for v in f.verts], top if top and f.normal.z > 0.62 else mat)
        g.free()
        return self

    def object(self, fix_normals=True):
        if fix_normals:
            bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        me = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(me)
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        for n in PALETTE:
            me.materials.append(bpy.data.materials.get(n) or bpy.data.materials.new(n))
        return ob


def bake_ao(ob, distance=0.6, samples=64):
    """Затінення щілин у кольори кутів. Кожну частину печемо окремо від решти."""
    for o in bpy.context.scene.objects:
        o.hide_render = o is not ob
        o.select_set(o is ob)
    bpy.context.view_layer.objects.active = ob
    me = ob.data
    ca = me.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
    me.color_attributes.active_color = ca
    s = bpy.context.scene
    s.world.light_settings.distance = distance
    s.cycles.samples = samples
    s.render.bake.target = "VERTEX_COLORS"
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")


def pack(ob, scale=2000):
    """Індексовані трикутники: позиції int16 (1/scale), матеріал і затінення по байту."""
    me = ob.data
    me.calc_loop_triangles()
    ca = me.color_attributes["Col"].data
    ao = {}
    for lt in me.loop_triangles:
        for li in lt.loops:
            k = (me.loops[li].vertex_index, lt.material_index)
            ao.setdefault(k, []).append(ca[li].color_srgb[0])
    key, pos, mat, shade, idx = {}, [], [], [], []
    for k, a in ao.items():
        key[k] = len(key)
        c = me.vertices[k[0]].co
        pos += [round(c.x * scale), round(c.z * scale), round(-c.y * scale)]
        mat.append(k[1])
        shade.append(max(0, min(255, round(sum(a) / len(a) * 255))) // 8 * 8)
    # стиск краще, коли зберігати різницю сусідніх чисел
    for lt in me.loop_triangles:
        idx += [key[(me.loops[li].vertex_index, lt.material_index)] for li in lt.loops]
    assert len(key) < 65536 and max(map(abs, pos)) < 32768, (ob.name, len(key), max(map(abs, pos)))
    raw = struct.pack(f"<{len(pos)}h", *pos) + struct.pack(f"<{len(idx)}H", *idx) + bytes(mat) + bytes(shade)
    return dict(v=len(key), t=len(me.loop_triangles), d=base64.b64encode(raw).decode())
