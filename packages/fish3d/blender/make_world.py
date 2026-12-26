"""Моделі світу: шаланда, причал із хатиною, маяк, скрині й речі глибини.

    uv venv -p 3.13 venv && uv pip install --python venv/bin/python bpy==5.3.1
    venv/bin/python blender/make_world.py --out src/volume/models.ts [--render перегляд.jpg]
"""
import argparse
import json
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from kit import M, Part, bake_ao, bpy, pack, reset, rnd, Vector  # noqa: E402

p = argparse.ArgumentParser()
p.add_argument("--out", required=True)
p.add_argument("--render", default="")
a = p.parse_args(sys.argv[1:])
scene = reset()
parts, marks = {}, {}


def lerp(x, y, t):
    return x + (y - x) * t


# ---------- Шаланда: плоскодонний чорноморський човен без рубки ----------
# x, кіль z, скула (пів ширини, z), борт (пів ширини, z)
HULL = [(-1.62, -0.22, 0.30, -0.14, 0.38, 0.34), (-1.05, -0.33, 0.42, -0.22, 0.52, 0.285), (-0.35, -0.38, 0.47, -0.26, 0.58, 0.255),
        (0.35, -0.38, 0.45, -0.25, 0.57, 0.275), (0.95, -0.33, 0.33, -0.18, 0.47, 0.34), (1.40, -0.22, 0.18, -0.05, 0.31, 0.445),
        (1.72, -0.04, 0.05, 0.13, 0.13, 0.57), (1.90, 0.22, 0.012, 0.36, 0.02, 0.68)]


def hull_at(x):
    for q, r in zip(HULL, HULL[1:]):
        if x <= r[0]:
            t = max(0, (x - q[0]) / (r[0] - q[0]))
            return [lerp(u, v, t) for u, v in zip(q, r)]
    return list(HULL[-1])


b = Part("boat")
STR = 4  # дощок у борту
for s in (-1, 1):
    b.sheet([[(h[0], 0, h[1]) for h in HULL], [(h[0], s * h[2], h[3]) for h in HULL]], "woodDark", flip=s > 0)
    for k in range(STR):  # дошки внакрій: кожна верхня трохи виступає
        u0, u1 = k / STR, (k + 1) / STR
        out0, out1 = 0.022, 0.004
        m = ["woodDark", "wood", "wood", "paint"][k]
        lo = [(h[0], s * (lerp(h[2], h[4], u0) + out0), lerp(h[3], h[5], u0) - 0.008) for h in HULL]
        hi = [(h[0], s * (lerp(h[2], h[4], u1) + out1), lerp(h[3], h[5], u1)) for h in HULL]
        inn = [(h[0], s * lerp(h[2], h[4], u0), lerp(h[3], h[5], u0) - 0.004) for h in HULL]
        b.sheet([inn, lo, hi], m, flip=s > 0)
    b.sheet([[(h[0], s * (h[4] - 0.05), h[5]) for h in HULL], [(h[0], s * max(0.004, h[2] - 0.05), h[3] + 0.03) for h in HULL]], "wood", flip=s > 0)
    for q, r in zip(HULL, HULL[1:]):  # планшир
        b.beam((q[0], s * (q[4] - 0.012), q[5] + 0.012), (r[0], s * (r[4] - 0.012), r[5] + 0.012), 0.075, 0.035, "woodLight", 0.004)
    for x in [-1.3, -0.85, -0.45, -0.05, 0.35, 0.75, 1.1]:  # шпангоути зсередини
        h = hull_at(x)
        b.beam((x, s * (h[2] - 0.06), h[3] + 0.02), (x, s * (h[4] - 0.06), h[5] - 0.01), 0.04, 0.045, "woodDark", 0.004, up=(1, 0, 0))
    # вантажна марка: коло з рискою, вода торкається її рівно за повного дня
    hm = hull_at(-0.05)
    zc = 0.085
    y = s * (lerp(hm[2], hm[4], (zc - hm[3]) / (hm[5] - hm[3])) + 0.028)
    ring = [(0.066 * math.cos(math.pi * i / 4 + math.pi / 8), 0.066 * math.sin(math.pi * i / 4 + math.pi / 8)) for i in range(8)]
    for i in range(8):
        (x0, z0), (x1, z1) = ring[i], ring[(i + 1) % 8]
        b.beam((-0.05 + x0, y + s * z0 * 0.18, zc + z0), (-0.05 + x1, y + s * z1 * 0.18, zc + z1), 0.014, 0.02, "white", up=(0, 1, 0))
    b.box((-0.05, y, zc), (0.26, 0.016, 0.02), "white")
# корма, кермо, румпель
h = HULL[0]
b.sheet([[(h[0], -h[4], h[5]), (h[0], h[4], h[5])], [(h[0], -h[2], h[3]), (h[0], h[2], h[3])], [(h[0], -0.01, h[1]), (h[0], 0.01, h[1])]], "wood")
b.beam((h[0] - 0.02, -h[4], h[5] - 0.02), (h[0] - 0.02, h[4], h[5] - 0.02), 0.05, 0.07, "woodLight", 0.005)
b.prism([(-1.67, 0.42), (-1.74, 0.42), (-1.86, -0.05), (-1.90, -0.30), (-1.66, -0.30), (-1.64, 0.1)], -0.018, 0.018, "woodDark")
b.beam((-1.70, 0, 0.43), (-1.12, 0.06, 0.50), 0.035, 0.035, "woodLight", 0.004)
b.beam((1.70, 0, -0.10), (1.96, 0, 0.78), 0.06, 0.075, "woodDark", 0.005)  # форштевень
b.beam((-1.55, 0, -0.25), (1.62, 0, -0.17), 0.05, 0.07, "woodDark")
# палуба
FLOOR = 0.0
x = -1.5
while x < 1.3:
    hw = hull_at(x + 0.05)
    w = lerp(hw[2], hw[4], 0.5) - 0.045
    b.box((x + 0.05, 0, FLOOR + rnd.uniform(-0.004, 0.004)), (0.092, 2 * w, 0.028), rnd.choice(["wood", "wood", "woodDark"]), j=0.003)
    x += 0.1
b.sheet([[(1.05, -hull_at(1.05)[4] + 0.05, 0.33), (1.05, hull_at(1.05)[4] - 0.05, 0.33)], [(1.42, -0.27, 0.43), (1.42, 0.27, 0.43)], [(1.86, -0.03, 0.64), (1.86, 0.03, 0.64)]], "wood", flip=True)
b.box((1.05, 0, 0.17), (0.03, 0.8, 0.30), "woodDark", j=0.004)
for bx in (-1.28, 0.66):  # лавки
    hw = hull_at(bx)
    b.box((bx, 0, 0.20), (0.17, 2 * hw[4] - 0.12, 0.03), "woodLight", j=0.004)
# щогла з прибраним косим вітрилом
MX = 0.68
b.tube([(MX, 0, 0.0), (MX - 0.02, 0, 1.0), (MX - 0.06, 0, 2.05)], [0.045, 0.038, 0.022], 6, "woodLight", 0.05)
yard = [(MX + 0.55, 0.05, 0.92), (MX - 0.1, 0.06, 1.45), (MX - 0.95, 0.07, 1.98), (MX - 1.45, 0.07, 2.20)]
b.tube(yard, [0.022, 0.03, 0.026, 0.014], 5, "wood", 0.05)
sail = [Vector(yard[0]).lerp(Vector(yard[1]), 0.2), Vector(yard[1]), Vector(yard[1]).lerp(Vector(yard[2]), 0.45), Vector(yard[2]), Vector(yard[3]).lerp(Vector(yard[2]), 0.25)]
b.tube([q + Vector((0, 0.01, -0.045 - 0.02 * (i % 2))) for i, q in enumerate(sail)], [0.03, 0.075, 0.062, 0.07, 0.03], 6, "cloth", 0.16)
for q in (0.25, 0.42, 0.6, 0.78):
    i = q * 3
    k = int(i)
    c = Vector(yard[k]).lerp(Vector(yard[k + 1]), i - k)
    b.lathe(c + Vector((0, 0, -0.04)), [(0.085, -0.012), (0.085, 0.012)], 6, "rope", rot=(0, math.radians(57), 0))
top = (MX - 0.06, 0, 2.0)
for q in ((1.84, 0, 0.66), (-1.5, 0.33, 0.36), (-1.5, -0.33, 0.36), (0.45, 0.53, 0.30), (0.45, -0.53, 0.30)):
    b.tube([top, Vector(top).lerp(Vector(q), 0.5) + Vector((0, 0, -0.03)), q], 0.0075, 3, "rope", caps=False)
# виліт із ліхтарем на носі
b.tube([(1.25, 0.0, 0.40), (1.75, 0.02, 0.98), (2.22, 0.02, 1.26)], [0.03, 0.026, 0.018], 5, "wood", 0.05)
b.tube([(2.20, 0.02, 1.25), (2.20, 0.02, 1.12)], 0.007, 3, "iron", caps=False)
LAMP = (2.20, 0.02, 0.98)


def lantern(part, c, s=1.0):
    x, y, z = c
    part.lathe(c, [(0.075 * s, -0.125 * s), (0.085 * s, -0.10 * s), (0.06 * s, -0.09 * s)], 6, "iron")
    part.lathe(c, [(0.05 * s, -0.09 * s), (0.066 * s, 0.0), (0.05 * s, 0.075 * s)], 6, "lamp")
    part.lathe(c, [(0.088 * s, 0.07 * s), (0.055 * s, 0.11 * s), (0.018 * s, 0.15 * s)], 6, "iron")
    for i in range(6):
        an = 2 * math.pi * (i + 0.5) / 6
        part.beam((x + 0.074 * s * math.cos(an), y + 0.074 * s * math.sin(an), z - 0.10 * s), (x + 0.074 * s * math.cos(an), y + 0.074 * s * math.sin(an), z + 0.08 * s), 0.009 * s, 0.009 * s, "iron")


# дрібниці на борту: весла, сітка, линва, відро, поплавці, якір
for s, tilt in ((-1, 0.0), (1, 0.05)):
    b.tube([(-1.35, s * 0.36, 0.235 + tilt), (0.55, s * 0.43, 0.30)], 0.016, 5, "woodLight", 0.05)
    b.box((-1.52, s * 0.352, 0.232 + tilt), (0.42, 0.012, 0.095), "woodLight", (0, -0.03, 0.035 * s), 0.004, )
for i in range(13):
    an = i * 2.4
    b.rock((-1.0 + 0.16 * math.cos(an) * (i % 4) / 3, 0.02 + 0.2 * math.sin(an) * (i % 4) / 3, 0.05 + 0.014 * i), (0.10, 0.09, 0.05), "moss" if i % 3 else "weed", 40 + i, 1)
for i in range(6):
    an = i * 1.05
    b.lathe((-1.0 + 0.19 * math.cos(an), 0.02 + 0.22 * math.sin(an), 0.12), [(0.02, -0.02), (0.032, 0), (0.02, 0.02)], 5, "clay")
for k, (r, z) in enumerate(((0.10, 0.36), (0.095, 0.385), (0.085, 0.41))):
    b.tube([(1.22 + r * math.cos(t * math.pi / 4), 0.12 + r * math.sin(t * math.pi / 4), z + 0.03) for t in range(9)], 0.014, 4, "rope", caps=False)
b.lathe((-1.32, -0.18, 0.29), [(0.055, -0.07), (0.075, 0.06), (0.062, 0.06), (0.05, -0.04)], 7, "iron")
for fx, s in ((-0.85, -1), (0.62, -1), (-0.85, 1), (0.62, 1)):
    hw = hull_at(fx)
    b.lathe((fx, s * (hw[4] + 0.045), 0.13), [(0.02, -0.095), (0.05, -0.06), (0.052, 0.05), (0.022, 0.085)], 6, "clay")
    b.tube([(fx, s * (hw[4] + 0.045), 0.21), (fx, s * (hw[4] - 0.02), hw[5] + 0.03)], 0.007, 3, "rope", caps=False)
b.beam((1.50, -0.25, 0.60), (1.50, -0.25, 0.25), 0.024, 0.024, "iron")
b.tube([(1.38, -0.26, 0.33), (1.43, -0.26, 0.26), (1.50, -0.26, 0.235), (1.57, -0.26, 0.26), (1.62, -0.26, 0.33)], [0.008, 0.017, 0.02, 0.017, 0.008], 4, "iron")
b.beam((1.42, -0.25, 0.56), (1.58, -0.25, 0.56), 0.018, 0.018, "iron")
parts["boat"] = b
marks["boat"] = dict(lamp=LAMP, floor=FLOOR + 0.014, hold=[-0.78, 0.50], line=0.085)

lt = Part("lantern")
lantern(lt, (0, 0, 0), 1.0)
parts["lantern"] = lt

# ---------- Скрині трьох довжин ----------
for name, L in (("crateS", 0.17), ("crateM", 0.26), ("crateL", 0.42)):
    c = Part(name)
    W, H = 0.26, 0.17
    c.box((0, 0, H / 2), (L - 0.03, W - 0.03, H - 0.03), "woodDark")
    n = 3
    for i in range(n):
        z = 0.012 + (i + 0.5) * (H - 0.02) / n
        for s in (-1, 1):
            c.box((0, s * W / 2, z), (L, 0.014, (H - 0.02) / n - 0.012), "woodLight", j=0.002)
            c.box((s * L / 2, 0, z), (0.014, W, (H - 0.02) / n - 0.012), "woodLight", j=0.002)
    k = max(2, round(L / 0.07))
    for i in range(k):
        c.box((-L / 2 + (i + 0.5) * L / k, 0, H), (L / k - 0.01, W, 0.016), rnd.choice(["woodLight", "wood"]), j=0.002)
    for sx in (-1, 1):
        for sy in (-1, 1):
            c.box((sx * L / 2, sy * W / 2, H / 2), (0.03, 0.03, H + 0.012), "wood", j=0.002)
    c.tube([(-0.05, -W / 2 - 0.012, H * 0.72), (-0.025, -W / 2 - 0.02, H * 0.5), (0.025, -W / 2 - 0.02, H * 0.5), (0.05, -W / 2 - 0.012, H * 0.72)], 0.008, 3, "rope", caps=False)
    parts[name] = c

# ---------- Причал із хатиною ----------
q = Part("pier")
D = 0.62  # висота настилу
for i in range(38):
    x = -0.05 + i * 0.125
    q.box((x, 0.1 + rnd.uniform(-0.03, 0.03), D + rnd.uniform(-0.006, 0.006)), (0.108, 1.5 + rnd.uniform(-0.09, 0.09), 0.04), rnd.choice(["wood", "wood", "woodLight", "woodDark"]), (0, rnd.uniform(-0.02, 0.02), rnd.uniform(-0.02, 0.02)), 0.004)
for y in (-0.5, 0.7):
    q.beam((-0.1, y, D - 0.08), (4.65, y, D - 0.08), 0.09, 0.11, "woodDark", 0.006)
for i, x in enumerate((0.05, 1.2, 2.35, 3.5, 4.5)):
    for y in (-0.52, 0.72):
        r = 0.068
        zt = D + (0.30 if y < 0 and i in (0, 2) else -0.02)
        q.tube([(x + rnd.uniform(-0.06, 0.06), y, -4.6), (x + rnd.uniform(-0.03, 0.03), y, -0.28)], [r * 1.15, r], 6, "moss", 0.08)
        q.tube([(x, y, -0.30), (x, y, 0.06)], [r * 1.12, r * 1.1], 6, "weed", 0.12)
        q.tube([(x, y, 0.04), (x, y, zt)], [r, r * 0.92], 6, "woodDark", 0.06)
    q.beam((x, -0.52, -0.5), (x, 0.72, D - 0.18), 0.05, 0.04, "woodDark", 0.004, up=(1, 0, 0))
for x0, x1 in ((0.05, 1.2), (2.35, 3.5)):
    q.beam((x0, -0.56, -0.35), (x1, -0.56, D - 0.12), 0.05, 0.04, "woodDark", 0.004, up=(0, 1, 0))
for x in (0.05, 2.35):  # линва на кнехті
    q.lathe((x, -0.52, D + 0.13), [(0.082, -0.05), (0.09, -0.015), (0.082, 0.02), (0.088, 0.05), (0.075, 0.07)], 7, "rope")
q.tube([(2.35, -0.52, D + 0.1), (1.8, -0.62, D - 0.16), (1.2, -0.6, D - 0.2), (0.6, -0.62, D - 0.10), (0.05, -0.53, D + 0.1)], 0.014, 4, "rope", caps=False)
for s in (-0.1, 0.1):  # драбина у воду
    q.beam((0.62 + s, -0.68, -0.9), (0.62 + s, -0.68, D + 0.12), 0.03, 0.03, "woodLight", 0.003)
for i in range(8):
    q.beam((0.52, -0.68, -0.8 + i * 0.19), (0.72, -0.68, -0.8 + i * 0.19), 0.028, 0.022, "woodLight", 0.003)
# стовп із ліхтарем
q.tube([(0.34, 0.62, D), (0.33, 0.62, 1.55), (0.30, 0.62, 1.98)], [0.038, 0.032, 0.026], 6, "woodDark", 0.06)
q.beam((0.42, 0.62, 1.92), (-0.10, 0.62, 1.98), 0.035, 0.04, "woodDark", 0.004)
q.beam((0.32, 0.62, 1.70), (0.05, 0.62, 1.95), 0.025, 0.025, "woodDark", 0.003)
q.tube([(-0.06, 0.62, 1.97), (-0.06, 0.62, 1.86)], 0.007, 3, "iron", caps=False)
lantern(q, (-0.06, 0.62, 1.72), 0.95)
# хатина на палях
HX, HY, HW, HD, HZ = 2.95, 1.25, 1.75, 1.15, D
for y in (0.75, 1.35, 1.95):
    q.beam((HX - HW / 2 - 0.1, y, HZ - 0.03), (HX + HW / 2 + 0.1, y, HZ - 0.03), 0.08, 0.09, "woodDark", 0.005)
for x in (HX - HW / 2, HX, HX + HW / 2):
    q.tube([(x, 1.9, -3.0), (x, 1.9, HZ)], 0.07, 6, "woodDark", 0.08)
WH = 0.95
q.box((HX, HY, HZ + WH / 2), (HW - 0.05, HD - 0.05, WH), "woodDark")
n = 15
DOOR, WIN = (HX + 0.42, 0.20), (HX - 0.38, 0.21)
for i in range(n):  # стіна дошками; вікно й двері лишають отвір
    x = HX - HW / 2 + (i + 0.5) * HW / n
    y = HY - HD / 2
    m = rnd.choice(["wood", "wood", "woodLight", "woodDark"])
    if abs(x - WIN[0]) < WIN[1]:
        q.box((x, y, HZ + 0.17), (HW / n - 0.012, 0.035, 0.34), m, j=0.004)
        q.box((x, y, HZ + 0.82), (HW / n - 0.012, 0.035, 0.24), m, j=0.004)
    elif abs(x - DOOR[0]) >= DOOR[1]:
        q.box((x, y, HZ + WH / 2 + rnd.uniform(-0.01, 0.01)), (HW / n - 0.012, 0.035, WH), m, j=0.004)
for i in range(10):
    y = HY - HD / 2 + (i + 0.5) * HD / 10
    for s in (-1, 1):
        q.box((HX + s * HW / 2, y, HZ + WH / 2), (0.035, HD / 10 - 0.012, WH), rnd.choice(["wood", "woodDark"]), j=0.004)
yf = HY - HD / 2
q.box((WIN[0], yf + 0.0, HZ + 0.52), (2 * WIN[1] - 0.02, 0.02, 0.36), "window")
for i in range(3):
    q.box((WIN[0] - WIN[1] + i * WIN[1], yf - 0.02, HZ + 0.52), (0.028, 0.035, 0.38), "woodLight")
for z in (0.34, 0.53, 0.71):
    q.box((WIN[0], yf - 0.022, HZ + z), (2 * WIN[1] + 0.06, 0.04, 0.028), "woodLight", j=0.003)
q.box((WIN[0], yf - 0.05, HZ + 0.325), (0.52, 0.10, 0.03), "woodLight", j=0.003)
for s in (-1, 1):  # віконниці
    q.box((WIN[0] + s * 0.315, yf - 0.03, HZ + 0.52), (0.16, 0.025, 0.40), "paint", (0, 0, 0.12 * s), 0.004)
q.box((DOOR[0], yf + 0.005, HZ + 0.37), (0.36, 0.03, 0.74), "paint", j=0.004)
for z in (0.16, 0.56):
    q.box((DOOR[0], yf - 0.016, HZ + z), (0.34, 0.02, 0.04), "iron")
q.lathe((DOOR[0] + 0.12, yf - 0.035, HZ + 0.36), [(0.016, -0.016), (0.02, 0.0), (0.016, 0.016)], 5, "iron")
q.box((DOOR[0], yf - 0.02, HZ + 0.78), (0.46, 0.05, 0.05), "woodLight", j=0.004)
for s in (-1, 1):
    q.box((DOOR[0] + s * 0.205, yf - 0.02, HZ + 0.38), (0.045, 0.05, 0.76), "woodLight", j=0.004)
# очеретяний дах: кудлаті шари
RZ, RH = HZ + WH, 0.62
for s in (-1, 1):
    for lay in range(4):
        t0, t1 = lay / 4, (lay + 1) / 4 + 0.07
        k = 17
        for i in range(k):
            x = HX - HW / 2 - 0.14 + (i + 0.5) * (HW + 0.28) / k
            lo = (HD / 2 + 0.20) * (1 - t0)
            hi = (HD / 2 + 0.20) * (1 - min(1, t1))
            z0, z1 = RZ - 0.09 + (RH + 0.09) * t0, RZ - 0.09 + (RH + 0.09) * min(1, t1)
            lo += rnd.uniform(0, 0.05)
            q.beam((x + rnd.uniform(-0.01, 0.01), HY + s * lo, z0 + 0.035 - rnd.uniform(0, 0.03)), (x, HY + s * hi, z1 + 0.02), (HW + 0.28) / k + 0.012, 0.055, "thatch" if rnd.random() > 0.22 else "woodLight", 0.007, up=(0, 0, 1))
for s in (-1, 1):
    y0 = HY
    q.prism([(0, 0)] * 0 or [(HX + s * (HW / 2 - 0.01), RZ - 0.02), (HX + s * (HW / 2 + 0.01), RZ - 0.02), (HX + s * (HW / 2 + 0.01), RZ + 0.5), (HX + s * (HW / 2 - 0.01), RZ + 0.5)], HY - 0.12, HY + 0.12, "woodDark")
    vs = [(HX + s * HW / 2, HY - HD / 2, RZ - 0.03), (HX + s * HW / 2, HY + HD / 2, RZ - 0.03), (HX + s * HW / 2, HY, RZ + RH - 0.07)]
    q.face([q.bm.verts.new(v) for v in vs], "wood")
q.tube([(HX - HW / 2 - 0.18, HY, RZ + RH + 0.0), (HX, HY, RZ + RH + 0.03), (HX + HW / 2 + 0.18, HY, RZ + RH - 0.01)], 0.055, 6, "thatch", 0.14)
for i in range(6):
    x = HX - 0.75 + i * 0.3
    q.beam((x - 0.05, HY - 0.15, RZ + RH - 0.10), (x + 0.05, HY + 0.02, RZ + RH + 0.12), 0.024, 0.024, "woodDark")
    q.beam((x + 0.05, HY + 0.15, RZ + RH - 0.10), (x - 0.05, HY - 0.02, RZ + RH + 0.12), 0.024, 0.024, "woodDark")
q.tube([(HX + 0.55, HY + 0.18, RZ + 0.2), (HX + 0.55, HY + 0.18, RZ + RH + 0.30)], 0.05, 6, "iron", 0.04)
q.lathe((HX + 0.55, HY + 0.18, RZ + RH + 0.36), [(0.08, 0), (0.03, 0.06)], 6, "iron")
# тараня на мотузці під стріхою
fy = yf - 0.17
q.tube([(HX - 0.85, fy, RZ - 0.05), (HX - 0.35, fy, RZ - 0.085), (HX + 0.2, fy, RZ - 0.05)], 0.006, 3, "rope", caps=False)
for i in range(6):
    x = HX - 0.78 + i * 0.145
    z = RZ - 0.10
    q.prism([(x, z), (x + 0.028, z - 0.05), (x + 0.026, z - 0.12), (x + 0.006, z - 0.17), (x + 0.03, z - 0.215), (x - 0.03, z - 0.215), (x - 0.006, z - 0.17), (x - 0.026, z - 0.12), (x - 0.028, z - 0.05)], fy - 0.008, fy + 0.008, "white" if i % 2 else "rope")
# сітки на кілках
for x in (0.78, 1.28, 1.78):
    q.tube([(x, 0.70, D), (x + 0.02, 0.70, D + 0.85)], 0.02, 5, "woodLight", 0.06)
for i in range(9):
    t = i / 8
    x = lerp(0.78, 1.78, t)
    sag = 0.05 * math.sin(math.pi * ((t * 2) % 1))
    q.beam((x, 0.70, D + 0.82 - sag), (x + 0.02, 0.70, D + 0.16 + 0.05 * math.sin(i * 2.1)), 0.007, 0.007, "rope")
for k in range(5):
    pts = [(lerp(0.78, 1.80, t / 8), 0.70, D + 0.82 - k * 0.145 - (0.05 + k * 0.006) * math.sin(math.pi * ((t / 4) % 1))) for t in range(9)]
    q.tube(pts, 0.0065, 3, "rope", caps=False)
for t in range(5):
    q.lathe((lerp(0.8, 1.76, t / 4), 0.70, D + 0.12), [(0.02, -0.02), (0.034, 0), (0.02, 0.02)], 5, "clay")


def barrel(part, c, s=1.0, rot=(0, 0, 0)):
    part.lathe(c, [(0.105 * s, 0), (0.128 * s, 0.09 * s), (0.132 * s, 0.17 * s), (0.128 * s, 0.25 * s), (0.105 * s, 0.34 * s)], 9, "wood", 0.015, rot)
    for z in (0.065, 0.25):
        part.lathe(Vector(c) + Vector((0, 0, z * s)), [(0.126 * s, 0), (0.135 * s, 0.035 * s)], 9, "iron")


barrel(q, (2.02, 0.42, D + 0.02))
barrel(q, (4.15, 0.45, D + 0.02), 1.1)
barrel(q, (4.38, 0.20, D + 0.02), 0.9)
q.box((3.55, 0.36, D + 0.16), (0.55, 0.20, 0.035), "woodLight", j=0.004)  # лавка
for s in (-1, 1):
    q.box((3.55 + s * 0.2, 0.36, D + 0.08), (0.035, 0.17, 0.14), "woodDark", j=0.003)
q.lathe((3.42, 0.36, D + 0.18), [(0.035, 0), (0.042, 0.075), (0.036, 0.075)], 7, "white")  # кухоль
# кіт на краю причалу, спиною до нас
CX, CY, CZ = 0.98, -0.42, D + 0.02
q.lathe((CX, CY, CZ), [(0.075, 0.0), (0.085, 0.05), (0.062, 0.13), (0.045, 0.185)], 7, "cat", 0.05)
q.lathe((CX, CY - 0.01, CZ + 0.225), [(0.03, -0.05), (0.052, -0.02), (0.05, 0.02), (0.03, 0.045)], 7, "cat")
for s in (-1, 1):
    q.lathe((CX + s * 0.03, CY - 0.01, CZ + 0.255), [(0.02, 0), (0.002, 0.052)], 4, "cat")
q.tube([(CX + 0.06, CY + 0.02, CZ + 0.02), (CX + 0.13, CY - 0.02, CZ + 0.015), (CX + 0.16, CY - 0.09, CZ - 0.02), (CX + 0.14, CY - 0.12, CZ - 0.09)], [0.02, 0.018, 0.016, 0.008], 5, "cat")
parts["pier"] = q
marks["pier"] = dict(lamp=(-0.06, 0.62, 1.72), window=(WIN[0], yf, HZ + 0.52), chimney=(HX + 0.55, HY + 0.18, RZ + RH + 0.42), deck=D)

# ---------- Маяк на скелі ----------
w = Part("lighthouse")
w.rock((0, 0, 0.05), (1.7, 1.1, 0.75), "rock", 3, 2, "moss")
w.rock((-1.2, 0.2, -0.05), (0.8, 0.6, 0.45), "rockDark", 5, 2)
w.rock((1.35, 0.3, -0.05), (0.95, 0.7, 0.38), "rock", 8, 2)
w.lathe((0.15, 0, 0.55), [(0.36, 0), (0.33, 0.45), (0.30, 0.9), (0.27, 1.35), (0.24, 1.8), (0.225, 2.1)], 8, "white", 0.01, mats=["white", "rust", "white", "rust", "white"])
w.lathe((0.15, 0, 2.65), [(0.33, 0), (0.35, 0.05), (0.33, 0.08)], 8, "iron")
for i in range(8):
    an = 2 * math.pi * (i + 0.5) / 8
    w.beam((0.15 + 0.32 * math.cos(an), 0.32 * math.sin(an), 2.72), (0.15 + 0.32 * math.cos(an), 0.32 * math.sin(an), 2.92), 0.014, 0.014, "iron")
w.lathe((0.15, 0, 2.90), [(0.325, 0), (0.335, 0.012), (0.325, 0.024)], 8, "iron")
w.lathe((0.15, 0, 2.73), [(0.15, 0), (0.16, 0.16), (0.15, 0.32)], 8, "beacon")
w.lathe((0.15, 0, 3.05), [(0.23, 0), (0.12, 0.17), (0.02, 0.30)], 8, "rust")
w.box((-0.62, -0.15, 0.80), (0.62, 0.42, 0.36), "white", j=0.01)
w.prism([(-0.98, 0.96), (-0.26, 0.96), (-0.62, 1.24)], -0.40, 0.10, "rust")
w.box((-0.62, -0.37, 0.80), (0.12, 0.02, 0.14), "window")
parts["lighthouse"] = w
marks["lighthouse"] = dict(lamp=(0.15, 0, 2.89))

# ---------- Скелі, дно, речі глибини ----------
for name, seed, size, mat, top in (("rockA", 11, (1, 0.8, 0.8), "rock", "moss"), ("rockB", 23, (0.9, 0.7, 1.35), "rockDark", None), ("rockC", 31, (1.3, 0.9, 0.55), "rock", "weed")):
    parts[name] = Part(name).rock((0, 0, 0), size, mat, seed, 2, top, 0.34)

am = Part("amphora")  # уламок торгівлі, якою Чорне море славне з давнини
am.lathe((0, 0, 0), [(0.03, 0), (0.055, 0.03), (0.13, 0.20), (0.175, 0.36), (0.165, 0.48), (0.085, 0.58), (0.055, 0.62), (0.05, 0.74), (0.075, 0.76), (0.07, 0.79), (0.045, 0.78)], 9, "clay", 0.015)
for s in (-1, 1):
    am.tube([(s * 0.05, 0, 0.73), (s * 0.13, 0, 0.72), (s * 0.155, 0, 0.62), (s * 0.13, 0, 0.51)], 0.016, 5, "clay")
parts["amphora"] = am

an_ = Part("anchor")
an_.beam((0, 0, 0.1), (0, 0, 1.15), 0.07, 0.06, "rust", 0.006)
an_.tube([(-0.48, 0, 0.42), (-0.36, 0, 0.18), (0, 0, 0.05), (0.36, 0, 0.18), (0.48, 0, 0.42)], [0.02, 0.045, 0.055, 0.045, 0.02], 5, "rust", 0.05)
for s in (-1, 1):
    an_.prism([(s * 0.50, 0.50), (s * 0.36, 0.33), (s * 0.47, 0.27)], -0.05, 0.05, "rust")
an_.beam((0, -0.36, 1.0), (0, 0.36, 1.0), 0.05, 0.05, "woodDark", 0.005)
an_.tube([(0.09 * math.cos(t * math.pi / 4), 0, 1.24 + 0.09 * math.sin(t * math.pi / 4)) for t in range(9)], 0.018, 4, "rust", caps=False)
parts["anchor"] = an_

wd = Part("weed")
for i in range(7):
    x0, y0, hgt = rnd.uniform(-0.22, 0.22), rnd.uniform(-0.12, 0.12), rnd.uniform(0.7, 1.7)
    k = 6
    ph = rnd.uniform(0, 6)
    pts = [(x0 + 0.10 * math.sin(ph + t * 1.5) * t / k, y0 + 0.02 * t / k, hgt * t / k) for t in range(k + 1)]
    for t in range(k):
        u = 0.045 * (1 - (t / k) ** 2) + 0.012
        u1 = 0.045 * (1 - ((t + 1) / k) ** 2) + 0.004
        v = [wd.bm.verts.new(z) for z in ((pts[t][0] - u, y0, pts[t][2]), (pts[t][0] + u, y0 + 0.02, pts[t][2]), (pts[t + 1][0] + u1, y0 + 0.02, pts[t + 1][2]), (pts[t + 1][0] - u1, y0, pts[t + 1][2]))]
        wd.face(v, "weed" if i % 3 else "moss")
parts["weed"] = wd

jl = Part("jelly")
jl.lathe((0, 0, 0), [(0.13, -0.02), (0.20, 0.0), (0.19, 0.07), (0.12, 0.14), (0.03, 0.17)], 8, "jelly", 0.03)
for i in range(6):
    an = i * math.pi / 3
    r = 0.12
    jl.tube([(r * math.cos(an), r * math.sin(an), -0.02), (r * 1.1 * math.cos(an + 0.2), r * 1.1 * math.sin(an + 0.2), -0.18), (r * 0.8 * math.cos(an - 0.1), r * 0.8 * math.sin(an - 0.1), -0.36 - 0.08 * (i % 3))], [0.012, 0.009, 0.003], 3, "jelly", caps=False)
parts["jelly"] = jl

bo = Part("buoy")
bo.lathe((0, 0, 0), [(0.05, -0.16), (0.14, -0.05), (0.15, 0.05), (0.06, 0.18)], 7, "rust", mats=["rust", "white", "rust"])
bo.tube([(0, 0, 0.16), (0.02, 0, 0.62)], 0.012, 4, "woodLight")
bo.prism([(0.02, 0.62), (0.02, 0.47), (0.20, 0.53)], -0.005, 0.005, "cloth")
parts["buoy"] = bo

fs = Part("minnow")  # жива рибка для зграї, лише силует
fs.lathe((0, 0, 0), [(0.004, -0.11), (0.022, -0.06), (0.028, 0.0), (0.016, 0.06), (0.006, 0.085)], 4, "iron", rot=(0, math.radians(90), 0))
fs.prism([(0.08, 0.0), (0.13, 0.032), (0.115, 0.0), (0.13, -0.032)], -0.002, 0.002, "iron")
parts["minnow"] = fs

# ---------- Корабельня: берег, стапель, риштування, кран із двох жердин ----------
# Місцеві осі: човен уздовж x, носом до води (+x). Програма повертає все разом.
def slip(x):
    """Висота стапельних балок; нахил близько 11 градусів до води."""
    return 0.70 - 0.19 * (x + 2.6)


def shore(x, y):
    edge = 1.25 + 0.55 * math.sin(y * 0.9 + 0.6) + 0.25 * math.sin(y * 2.3)
    h = 0.62 + 0.07 * math.sin(x * 2.1 + y) + 0.06 * math.sin(y * 3.1 - x * 1.3) + 0.10 * max(0, -x - 3.0) + 0.16 * max(0, abs(y) - 2.4)
    h -= max(0, x - edge + 0.5) ** 1.25 * 0.95
    if abs(y) < 1.0:
        h = min(h, slip(x) - 0.17)
    elif abs(y) < 1.45:
        h = min(h, lerp(slip(x) - 0.17, 0.7, (abs(y) - 1.0) / 0.45 + max(0, 0.3 - x * 0.2)))
    return max(h, -2.2)


g = Part("shore")
NX, NY = 30, 34
rows = []
for i in range(NX + 1):
    row = []
    for k in range(NY + 1):
        x, y = lerp(-7.5, 5.2, i / NX) + rnd.uniform(-0.12, 0.12), lerp(-5.2, 8.5, k / NY) + rnd.uniform(-0.12, 0.12)
        row.append((x, y, shore(x, y) + rnd.uniform(-0.03, 0.03)))
    rows.append(row)


def ground(i, k):
    z = (rows[i][k][2] + rows[i + 1][k + 1][2]) / 2
    x, y = rows[i][k][0], rows[i][k][1]
    if z < 0.12:
        return "rockDark" if rnd.random() < 0.7 else "weed"
    if abs(y) < 1.6 and x > -4.4 or rnd.random() < 0.25:
        return "wood" if rnd.random() < 0.45 and abs(y) < 1.5 else "rock"
    return "moss" if rnd.random() < 0.62 else "rock"


g.sheet(rows, ground)
for i, (x, y, sc) in enumerate(((1.5, 2.3, 0.55), (1.75, -2.0, 0.42), (2.1, 3.4, 0.7), (1.2, -3.2, 0.6), (2.4, -4.2, 0.8), (-2.2, 5.0, 0.75), (-4.8, -2.9, 0.8), (-6.2, 1.5, 1.2), (2.7, 5.2, 0.9))):
    g.rock((x, y, shore(x, y) + 0.05), (sc, sc * 0.8, sc * 0.62), "rock" if i % 2 else "rockDark", 60 + i, 2, "moss" if i % 3 else None, 0.32)
parts["shore"] = g

yd = Part("yard")
for s in (-1, 1):  # дві балки стапеля
    yd.beam((-3.1, s * 0.42, slip(-3.1)), (4.9, s * 0.42, slip(4.9)), 0.13, 0.15, "woodDark", 0.006)
    yd.beam((-3.1, s * 0.42, slip(-3.1) + 0.085), (4.9, s * 0.42, slip(4.9) + 0.085), 0.09, 0.03, "woodLight", 0.004)
x = -3.0
while x < 4.8:
    yd.box((x, rnd.uniform(-0.04, 0.04), slip(x) - 0.10), (0.15, 1.75 + rnd.uniform(-0.1, 0.1), 0.10), rnd.choice(["wood", "woodDark", "wood"]), (0, math.atan(0.19), rnd.uniform(-0.03, 0.03)), 0.008)
    x += 0.46
# риштування з дальнього боку
SY = 1.62
for x in (-2.0, -0.7, 0.6):
    for y in (SY, SY + 0.55):
        yd.tube([(x, y, shore(x, y) - 0.2), (x + 0.02, y, 1.95 if y > SY else 1.42)], [0.045, 0.036], 5, "woodLight", 0.06)
    yd.beam((x, SY - 0.08, 1.33), (x, SY + 0.65, 1.33), 0.055, 0.06, "woodDark", 0.004)
yd.beam((-2.0, SY + 0.58, 0.6), (-0.7, SY + 0.58, 1.3), 0.035, 0.04, "woodDark", 0.004)
yd.beam((0.6, SY + 0.58, 0.6), (-0.7, SY + 0.58, 1.3), 0.035, 0.04, "woodDark", 0.004)
yd.beam((-2.25, SY + 0.56, 1.88), (0.85, SY + 0.56, 1.86), 0.035, 0.05, "woodLight", 0.004)
for i in range(4):
    yd.box((-0.7 + rnd.uniform(-0.05, 0.05), SY + 0.03 + i * 0.145, 1.385), (3.2 + rnd.uniform(-0.2, 0.2), 0.13, 0.03), rnd.choice(["wood", "woodLight"]), (0, 0, rnd.uniform(-0.01, 0.01)), 0.005)
for s in (-0.12, 0.12):
    yd.beam((-2.45 + s * 0.2, SY + 0.28 + s, 0.55), (-2.1 + s * 0.2, SY + 0.28 + s, 1.65), 0.035, 0.035, "woodLight", 0.003)
for i in range(6):
    t = (i + 0.5) / 6
    yd.beam((lerp(-2.45, -2.1, t), SY + 0.15, lerp(0.6, 1.6, t)), (lerp(-2.45, -2.1, t), SY + 0.41, lerp(0.6, 1.6, t)), 0.028, 0.028, "woodLight", 0.003)
# кран стоїть збоку від човна, щоб не затуляти відсіки з корми
k0 = len(yd.bm.verts)
TOP = Vector((-2.35, 0.1, 4.05))
for s in (-1, 1):
    yd.tube([(-3.1, 0.1 + s * 1.35, 0.55), Vector((-2.75, 0.1 + s * 0.68, 2.3)), TOP + Vector((0, -s * 0.07, 0.14))], [0.075, 0.066, 0.045], 6, "wood", 0.06)
yd.beam((-2.98, -1.0, 1.05), (-2.98, 1.2, 1.05), 0.05, 0.06, "woodDark", 0.005)
for z in (-0.02, 0.04, 0.10):
    yd.lathe(TOP + Vector((0, 0, z)), [(0.095, -0.022), (0.10, 0.022)], 7, "rope")
yd.tube([TOP, (-4.4, 0.05, 2.35), (-6.3, 0.0, 0.95)], 0.014, 4, "rope", caps=False)
yd.box(TOP + Vector((0.10, 0, -0.32)), (0.09, 0.06, 0.16), "woodDark", (0, 0.1, 0), 0.004)
yd.tube([TOP + Vector((0, 0, -0.05)), TOP + Vector((0.10, 0, -0.28))], 0.012, 4, "rope", caps=False)
yd.tube([TOP + Vector((0.10, 0, -0.38)), TOP + Vector((0.12, 0, -1.02))], 0.011, 4, "rope", caps=False)
for s in (-1, 1):
    yd.tube([TOP + Vector((0.12, 0, -1.02)), TOP + Vector((0.12 + s * 0.42, 0, -1.32))], 0.010, 3, "rope", caps=False)
yd.box(TOP + Vector((0.12, 0, -1.35)), (1.45, 0.14, 0.045), "woodLight", (0, 0.05, 0), 0.005)
yd.bm.verts.ensure_lookup_table()
for v in yd.bm.verts[k0:]:  # поворот на бік і зсув ліворуч від борту
    x, y, z = v.co
    v.co = (0.9 + (y - 0.1) * 0.9, 3.0 - (x + 2.35) * 0.62, z + 0.03)
# стос дощок, козли з недопиляною дошкою, тирса
for lay in range(5):
    for i in range(4 - lay // 2):
        yd.box((-2.7 + rnd.uniform(-0.08, 0.08), -3.05 + (i - 1.5) * 0.17, 0.80 + lay * 0.055), (1.75 + rnd.uniform(-0.18, 0.1), 0.15, 0.042), rnd.choice(["woodLight", "wood", "woodLight"]), (0, 0, rnd.uniform(-0.03, 0.03)), 0.005)
for x in (-3.3, -2.15):
    yd.box((x, -3.05, 0.73), (0.10, 0.78, 0.09), "woodDark", j=0.005)
for x in (-1.15, -0.35):
    for s in (-1, 1):
        yd.beam((x, -2.75 + s * 0.16, 0.45), (x, -2.75 - s * 0.05, 1.02), 0.04, 0.05, "wood", 0.004, up=(1, 0, 0))
yd.box((-0.75, -2.75, 0.955), (1.55, 0.17, 0.045), "woodLight", (0, 0, 0.03), 0.004)
yd.prism([(-0.55, 1.0), (-0.27, 1.13), (-0.25, 1.09), (-0.50, 0.965)], -2.755, -1.915, "iron")
yd.box((-0.22, -2.75, 1.13), (0.09, 0.025, 0.07), "wood", (0, -0.6, 0), 0.003)
for i in range(16):
    yd.box((-0.7 + rnd.uniform(-0.45, 0.45), -2.75 + rnd.uniform(-0.35, 0.35), shore(-0.7, -2.75) + 0.03), (0.06, 0.028, 0.012), "woodLight", (rnd.random(), rnd.random(), rnd.random() * 6))
# казан зі смолою
px_, py_ = -3.85, 1.2  # біля корми: вогонь освітлює транець
pz = shore(px_, py_)
for i in range(3):
    an = i * 2.09
    yd.beam((px_ + 0.24 * math.cos(an), py_ + 0.24 * math.sin(an), pz - 0.05), (px_, py_, pz + 0.92), 0.028, 0.028, "iron")
yd.lathe((px_, py_, pz + 0.24), [(0.07, 0), (0.16, 0.06), (0.18, 0.16), (0.155, 0.22), (0.13, 0.20)], 8, "cat")
yd.tube([(px_, py_, pz + 0.9), (px_, py_, pz + 0.46)], 0.008, 3, "iron", caps=False)
for i in range(5):
    an = i * 1.26
    yd.lathe((px_ + 0.05 * math.cos(an), py_ + 0.05 * math.sin(an), pz + 0.02), [(0.035, 0), (0.028, 0.08), (0.004, 0.17 + 0.03 * (i % 2))], 4, "lamp")
    yd.beam((px_ + 0.17 * math.cos(an), py_ + 0.17 * math.sin(an), pz + 0.02), (px_ - 0.03 * math.cos(an), py_ - 0.03 * math.sin(an), pz + 0.06), 0.035, 0.035, "woodDark", 0.004)
for (bx, by, bs) in ((-3.1, 3.1, 1.15), (-2.8, 3.36, 1.0), (0.2, -2.5, 0.95)):
    barrel(yd, (bx, by, shore(bx, by) - 0.02), bs)
# повітка для інструментів
hx, hy = -2.9, 4.9
hz = shore(hx, hy) - 0.05
for sx in (-0.8, 0.8):
    for sy in (-0.55, 0.55):
        yd.beam((hx + sx, hy + sy, hz - 0.1), (hx + sx, hy + sy, hz + (1.35 if sx < 0 else 1.7)), 0.085, 0.085, "woodDark", 0.006, up=(1, 0, 0))
for i in range(11):
    yd.box((hx - 0.84, hy - 0.55 + i * 0.11, hz + 0.65), (0.03, 0.10, 1.3), rnd.choice(["wood", "woodDark"]), j=0.005)
for i in range(13):
    for s in (-0.55, 0.55):
        if i < 9:
            yd.box((hx - 0.72 + i * 0.13, hy + s, hz + 0.62), (0.115, 0.03, 1.2 + i * 0.03), rnd.choice(["wood", "woodDark", "wood"]), j=0.005)
    yd.beam((hx - 1.05, hy - 0.72 + i * 0.12, hz + 1.30 + rnd.uniform(0, 0.02)), (hx + 1.10, hy - 0.72 + i * 0.12, hz + 1.80 + rnd.uniform(0, 0.02)), 0.125, 0.05, "thatch" if rnd.random() < 0.8 else "woodLight", 0.008)
yd.box((hx, hy, hz + 0.62), (1.3, 0.55, 0.05), "woodLight", j=0.004)
for i, m in enumerate(("iron", "rust", "clay", "iron")):
    yd.box((hx - 0.45 + i * 0.28, hy, hz + 0.70), (0.10, 0.22, 0.10), m, (0, 0, i * 0.7), 0.006)
# ліхтар корабельні: з дальнього боку носа, щоб стовп не затуляв човен
yd.tube([(1.95, 1.42, -0.1), (1.93, 1.42, 1.5), (1.90, 1.42, 2.45)], [0.05, 0.042, 0.032], 6, "woodDark", 0.06)
yd.beam((1.90, 1.55, 2.38), (1.88, 0.80, 2.47), 0.035, 0.045, "woodDark", 0.004)
yd.beam((1.91, 1.42, 2.08), (1.89, 1.06, 2.43), 0.026, 0.026, "woodDark", 0.003)
yd.tube([(1.88, 0.86, 2.45), (1.88, 0.86, 2.30)], 0.008, 3, "iron", caps=False)
lantern(yd, (1.88, 0.86, 2.13), 1.25)
parts["yard"] = yd
marks["yard"] = dict(lamp=(1.88, 0.86, 2.13), slope=0.19, top=0.70, topX=-2.6, fire=(px_, py_, round(pz + 0.34, 3)))

sh = Part("shores")  # підпори, які вибивають перед спуском
for x in (-1.5, -0.35, 0.8):
    for s in (-1, 1):
        sh.beam((x + rnd.uniform(-0.05, 0.05), s * 1.38, slip(x) - 0.08), (x, s * 0.80, slip(x) + 0.72), 0.065, 0.07, "woodLight", 0.005, up=(1, 0, 0))
        sh.box((x, s * 1.39, slip(x) - 0.06), (0.18, 0.12, 0.06), "woodDark", j=0.005)
parts["shores"] = sh

pn = Part("pine")
pn.tube([(0, 0, -0.1), (0.02, 0, 0.7), (0, 0, 2.5)], [0.075, 0.055, 0.015], 5, "woodDark", 0.08)
for lay in range(6):
    z, r = 0.45 + lay * 0.34, 0.66 * (1 - lay / 6.6)
    k = 7
    tip = pn.bm.verts.new((0.02, 0, z + 0.62))
    ring = [pn.bm.verts.new((math.cos(an) * r * j, math.sin(an) * r * j, z - 0.10 * (j - 0.8) + rnd.uniform(-0.05, 0.05)))
            for an, j in ((2 * math.pi * (i + 0.5 * lay) / (2 * k), rnd.uniform(0.92, 1.12) if i % 2 else rnd.uniform(0.58, 0.74)) for i in range(2 * k))]
    low = pn.bm.verts.new((0, 0, z + 0.10))
    for i in range(2 * k):
        n2 = (i + 1) % (2 * k)
        pn.face((ring[i], ring[n2], tip), "weed" if (i + lay) % 3 else "moss")
        pn.face((ring[n2], ring[i], low), "rockDark")
parts["pine"] = pn


def cliff(name, w, hgt, dep, seed, slant):
    """Стіна фіорду: рвані уступи, що відступають назад."""
    r = __import__("random").Random(seed)
    c = Part(name)
    nx, nz = 16, 9
    ph = [r.uniform(0, 6) for _ in range(4)]
    grid = []
    for k in range(nz + 1):
        row = []
        t = k / nz
        for i in range(nx + 1):
            u = i / nx
            crest = 0.55 + 0.45 * (u if slant > 0 else 1 - u) + 0.16 * math.sin(u * 9 + ph[0]) + 0.09 * math.sin(u * 21 + ph[1])
            z = -1.2 + (hgt * crest + 1.2) * t
            step = math.floor(t * 4 + 0.35 * math.sin(u * 7 + ph[2])) / 4
            y = dep * (0.35 * t + 0.65 * step) + 0.5 * math.sin(u * 13 + ph[3]) + r.uniform(-0.25, 0.25)
            row.append(((u - 0.5) * w + r.uniform(-0.25, 0.25), y, z + r.uniform(-0.15, 0.15) * (k > 0)))
        grid.append(row)
    c.sheet(grid, lambda k, i: "moss" if k in (3, 6) and r.random() < 0.6 else ("rockDark" if r.random() < 0.45 else "rock"), flip=True)
    return c


parts["cliffA"] = cliff("cliffA", 15, 7.5, 5, 4, -1)
parts["cliffB"] = cliff("cliffB", 18, 9.5, 6, 9, 1)

# ---------- Кістка: череп, зяброва кришка, щелепа ----------
from mathutils.geometry import delaunay_2d_cdt  # noqa: E402


def inside(pt, poly):
    r, n2 = False, len(poly)
    for i in range(n2):
        (x0, y0), (x1, y1) = poly[i], poly[(i + 1) % n2]
        if (y0 > pt[1]) != (y1 > pt[1]) and pt[0] < (x1 - x0) * (pt[1] - y0) / (y1 - y0) + x0:
            r = not r
    return r


def relief(part, contour, bumps, edge, mat, hole=None, base=0.0, sides=(-1, 1), socket=None, thick=None):
    """Рубана кістка: контур, усередині вершини з висотою; дві дзеркальні половини."""
    pts = [Vector(c) for c in contour] + [Vector(b[:2]) for b in bumps] + [Vector(h) for h in (hole or [])]
    hs = [edge] * len(contour) + [b[2] for b in bumps] + ([socket[0]] * len(hole) if hole else [])
    nC, nB = len(contour), len(bumps)
    ed = [(i, (i + 1) % nC) for i in range(nC)] + [(nC + nB + i, nC + nB + (i + 1) % len(hole)) for i in range(len(hole or []))]
    v2, _, faces, orig, *_ = delaunay_2d_cdt(pts, ed, [], 1, 1e-5)
    for s in sides:
        vs = [part.bm.verts.new((v.x, -s * (base + hs[orig[i][0]]), v.y)) for i, v in enumerate(v2)]
        back = [part.bm.verts.new((v.x, -s * (base - thick), v.y)) for v in v2] if thick else None
        for f in faces:
            cx = sum((v2[i] for i in f), Vector((0, 0))) / len(f)
            if hole and inside(cx, hole):
                continue
            part.face([vs[i] for i in (f if s > 0 else f[::-1])], mat)
            if back:
                part.face([back[i] for i in (f[::-1] if s > 0 else f)], mat)
        if back:
            for i in range(nC):
                part.face((vs[i], vs[(i + 1) % nC], back[(i + 1) % nC], back[i]), mat)
        if hole:
            m0 = nC + nB
            c0 = sum((Vector(h) for h in hole), Vector((0, 0))) / len(hole)
            inn = [part.bm.verts.new((c0.x + (h[0] - c0.x) * 0.66, -s * socket[1], c0.y + (h[1] - c0.y) * 0.66)) for h in hole]
            for i in range(len(hole)):
                part.face((vs[m0 + i], vs[m0 + (i + 1) % len(hole)], inn[(i + 1) % len(hole)], inn[i]), mat)
            part.face(inn, "beacon")
    if len(sides) == 2 and not thick:  # ребро між половинами
        f = [part.bm.verts.new((x, -edge, z)) for x, z in contour]
        b2 = [part.bm.verts.new((x, edge, z)) for x, z in contour]
        for i in range(nC):
            part.face((f[i], f[(i + 1) % nC], b2[(i + 1) % nC], b2[i]), mat)


SKULL = [(0.0, 0.13), (-0.08, 0.27), (-0.22, 0.375), (-0.38, 0.365), (-0.50, 0.275), (-0.60, 0.235), (-0.74, 0.13), (-0.90, 0.02), (-0.99, -0.07), (-0.965, -0.125),
         (-0.84, -0.10), (-0.70, -0.105), (-0.56, -0.13), (-0.44, -0.165), (-0.35, -0.235), (-0.22, -0.33), (-0.08, -0.33), (0.02, -0.20), (0.045, -0.02)]
BUMPS = [(-0.40, 0.235, 0.165), (-0.54, 0.185, 0.14), (-0.21, 0.25, 0.135), (-0.10, 0.12, 0.145), (-0.30, 0.045, 0.175), (-0.68, 0.06, 0.115), (-0.84, -0.03, 0.085),
         (-0.58, -0.045, 0.14), (-0.40, -0.06, 0.17), (-0.20, -0.09, 0.16), (-0.27, -0.19, 0.145), (-0.12, -0.23, 0.13), (-0.03, -0.06, 0.13)]
EYE = [(-0.565, 0.075), (-0.51, 0.155), (-0.43, 0.155), (-0.375, 0.085), (-0.42, 0.005), (-0.505, -0.005)]
GILL = [(-0.23, 0.105), (-0.11, 0.165), (0.03, 0.10), (0.11, -0.03), (0.085, -0.17), (-0.02, -0.315), (-0.16, -0.30), (-0.255, -0.17), (-0.185, -0.03)]
JAW = [(-1.0, -0.165), (-0.90, -0.155), (-0.70, -0.175), (-0.53, -0.21), (-0.39, -0.285), (-0.31, -0.33), (-0.33, -0.40), (-0.50, -0.385), (-0.72, -0.325), (-0.90, -0.26), (-1.03, -0.22)]
sk = Part("skull")
relief(sk, SKULL, BUMPS, 0.045, "bone", EYE, socket=(0.15, 0.06))
relief(sk, GILL, [(-0.08, -0.05, 0.035), (0.0, 0.03, 0.03), (-0.13, 0.06, 0.03), (0.0, -0.16, 0.025), (-0.13, -0.19, 0.028)], 0.012, "bone", base=0.17, thick=0.02)
for i in range(6):
    x = -0.93 + i * 0.075
    zt = -0.10 - 0.05 * max(0, i - 3) * 0.3
    for s in (-1, 1):
        sk.lathe((x, s * (0.035 + 0.006 * i), zt + 0.01), [(0.019, 0.0), (0.012, -0.035), (0.001, -0.075 - 0.02 * (i % 2))], 4, "bone")
parts["skull"] = sk
jw = Part("jaw")
OJ = (-0.33, -0.33)
relief(jw, [(x - OJ[0], z - OJ[1]) for x, z in JAW], [(-0.35 + 0.0, 0.07, 0.085), (-0.12, 0.0, 0.10), (-0.55, 0.115, 0.07)], 0.04, "bone")
for i in range(5):
    x = -0.93 + i * 0.09
    for s in (-1, 1):
        jw.lathe((x - OJ[0], s * (0.03 + 0.007 * i), -0.165 - i * 0.012 - OJ[1]), [(0.02, 0.0), (0.012, 0.035), (0.001, 0.08 + 0.02 * (i % 2))], 4, "bone")
parts["jaw"] = jw
marks["skull"] = dict(jaw=(OJ[0], 0, OJ[1]), eye=(-0.47, -0.16, 0.08))
flat2d = dict(skull=SKULL, eye=EYE, gill=GILL, jaw=JAW)

# ---------- Печемо, пакуємо ----------
out, total = {}, 0
objs = {}
for name, part in parts.items():
    ob = part.object(fix_normals=name not in ("shore", "cliffA", "cliffB"))
    bake_ao(ob, 1.6 if name.startswith("cliff") else 0.45, 48)
    out[name] = pack(ob)
    total += out[name]["t"]
    objs[name] = ob
marks3 = {k: {n: ([round(v[0], 4), round(v[2], 4), round(-v[1], 4)] if isinstance(v, tuple) else v) for n, v in d.items()} for k, d in marks.items()}
with open(a.out, "w") as f:
    f.write("// Створено blender/make_world.py. Не правити руками.\n")
    f.write("export const MATERIALS = " + json.dumps(__import__("kit").PALETTE) + " as const\n")
    f.write("export const MARKS = " + json.dumps(marks3) + " as const\n")
    f.write("export const MODELS: Record<string, { v: number; t: number; d: string }> = " + json.dumps(out, separators=(",", ":")) + "\n")
with open(Path(a.out).parent.parent / "head2d.ts", "w") as f:  # контури голови для SVG
    f.write("// Створено blender/make_world.py. Не правити руками.\nexport const HEAD2D: Record<'skull' | 'eye' | 'gill' | 'jaw', [number, number][]> = " + json.dumps(flat2d) + "\n")
print({k: v["t"] for k, v in out.items()}, "разом трикутників:", total)
