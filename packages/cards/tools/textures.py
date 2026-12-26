"""Малює фактури карток у src/looks/. Запускати лише тоді, коли треба змінити малюнок: python3 tools/textures.py"""
import math, random
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).parent.parent / "src" / "looks"


def bark():  # риски кори: темні й світлі поверх будь-якого кольору, 1 точка малюнка = 3 px
    r = random.Random(11); im = Image.new("RGBA", (160, 21)); d = ImageDraw.Draw(im)
    for _ in range(40):
        x, y, n = r.randrange(160), r.randrange(4, 18), 2 + r.randrange(7)
        c = (0, 0, 0, 92) if r.random() < .56 else (255, 226, 190, 30)
        for i in range(n): im.putpixel(((x + i) % 160, y), c)
    im.save(OUT / "bark.png", optimize=True)


def moss(name, density, tall, seed):
    r = random.Random(seed); im = Image.new("RGBA", (160, 9))
    A, B, C = (150, 182, 98, 255), (98, 131, 72, 255), (62, 88, 53, 255)
    run = 0
    for x in range(160):
        if run <= 0: run = r.randrange(3, 14) * (1 if r.random() < density else -1)
        on = run > 0; run += -1 if on else 1
        if not on:
            if run == 0: run = 0
            continue
        k = 1 + r.randrange(tall); top = 1 if r.random() < .4 else 2
        for y in range(top, min(9, top + k + 1)): im.putpixel((x, y), B)
        if r.random() < .6: im.putpixel((x, top), A)
        if k > 2 and r.random() < .6: im.putpixel((x, min(8, top + k)), C)
    im.save(OUT / f"{name}.png", optimize=True)


def weed():  # звисає під колодою
    r = random.Random(12); im = Image.new("RGBA", (160, 4)); x = 3
    while x < 158:
        k = 1 + r.randrange(4)
        for y in range(k): im.putpixel((x, y), (62, 88, 53, 255) if y % 2 else (98, 131, 72, 255))
        x += 2 + r.randrange(9)
    im.save(OUT / "weed.png", optimize=True)


def shells():
    r = random.Random(5); im = Image.new("RGBA", (160, 4)); x = 9
    while x < 154:
        for (a, b, c) in [(0, 1, (201, 193, 170, 255)), (1, 0, (225, 218, 196, 255)), (1, 1, (201, 193, 170, 255)), (2, 1, (160, 152, 130, 255)), (0, 2, (160, 152, 130, 255)), (1, 2, (120, 112, 94, 255)), (2, 2, (120, 112, 94, 255))]:
            im.putpixel((x + a, b), c)
        x += 7 + r.randrange(34)
    im.save(OUT / "shells.png", optimize=True)


def wood():
    r = random.Random(3); S = 2; W, H = 420 * S, 180 * S
    im = Image.new("RGB", (W, H), (169, 131, 90)); d = ImageDraw.Draw(im, "RGBA")
    for y in range(-4, 184, 2):
        c = (58, 36, 20) if r.random() > .5 else (222, 178, 124); a = int(255 * (.05 + r.random() * .13)); x = 0; up = [(0, y * S)]
        while x < 420:
            x += 20 + r.random() * 40
            up.append((x * S, (y + math.sin(x * .02 + y * .07) * 3 + r.random() * 1.4) * S))
        d.polygon(up + [(W, (y + 2) * S), (0, (y + 1.6) * S)], fill=(*c, a))
    for (x, y) in [(92, 48), (310, 128)]:
        for k in range(9, 0, -1):
            d.ellipse([(x - k * 2.8) * S, (y - k * 1.1) * S, (x + k * 2.8) * S, (y + k * 1.1) * S], fill=(66, 40, 22, 50) if k % 2 else (176, 134, 92, 128))
    im.resize((420, 180), Image.LANCZOS).save(OUT / "wood.webp", quality=82, method=6)


def fibre():
    r = random.Random(4); S = 3; n = 260 * S; im = Image.new("RGBA", (n, n), (120, 100, 70, 0)); d = ImageDraw.Draw(im)
    for _ in range(420):
        c = (60, 48, 30) if r.random() > .5 else (255, 255, 255); x, y = r.random() * 260, r.random() * 260
        d.line([(x * S, y * S), ((x + (r.random() - .5) * 26) * S, (y + (r.random() - .5) * 12) * S)], fill=(*c, int(255 * (.05 + r.random() * .08))), width=S)
    im.resize((260, 260), Image.LANCZOS).save(OUT / "fibre.webp", quality=40, alpha_quality=50, method=6)


bark(); moss("moss-1", .42, 2, 21); moss("moss-2", .8, 3, 8); weed(); shells(); wood(); fibre()
for f in sorted(OUT.glob("*.*p*")): print(f.name, f.stat().st_size)
