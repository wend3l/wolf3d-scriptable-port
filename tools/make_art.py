#!/usr/bin/env python3
"""Generate the original demo art (walls, sentry robot, items, arc blaster).

Everything is drawn procedurally from the shapes in this file with a fixed seed,
so the output is reproducible and its provenance is this script alone.
Released under CC0-1.0 (see src/assets/ART-LICENSE.md).

  python3 tools/make_art.py            # writes src/pocket/art.js
  python3 tools/make_art.py --png DIR  # also writes the PNGs for inspection
"""
import argparse, base64, io, json, os, random
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
S = 64


def png(im):
    b = io.BytesIO(); im.save(b, "PNG", optimize=True)
    return "data:image/png;base64," + base64.b64encode(b.getvalue()).decode()


def shade(c, k):
    return tuple(max(0, min(255, int(v * k))) for v in c[:3]) + ((c[3],) if len(c) == 4 else ())


def noise(im, rng, amt=10):
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            p = px[x, y]
            if len(p) == 4 and p[3] == 0:
                continue
            d = rng.randint(-amt, amt)
            px[x, y] = tuple(max(0, min(255, v + d)) for v in p[:3]) + tuple(p[3:])


# ---- walls (index pairs: even = lit side, odd = shaded side) -------------------
def concrete(rng, base=(150, 142, 120)):
    im = Image.new("RGB", (S, S), base); d = ImageDraw.Draw(im)
    for row in range(4):  # large poured panels, staggered
        y = row * 16
        off = 0 if row % 2 == 0 else 21
        d.line([(0, y), (S, y)], fill=shade(base, .62))
        for x in range(off, S + 42, 42):
            d.line([(x % S, y), (x % S, y + 15)], fill=shade(base, .62))
        d.line([(0, y + 1), (S, y + 1)], fill=shade(base, 1.12))
    noise(im, rng, 9)
    for _ in range(10):  # tie holes
        x, y = rng.randrange(3, 61), rng.randrange(3, 61)
        d.point((x, y), fill=shade(base, .45))
    return im


def vent(rng):
    im = concrete(rng); d = ImageDraw.Draw(im)
    d.rectangle([14, 18, 49, 45], fill=(70, 74, 70), outline=(40, 42, 40))
    for y in range(21, 44, 4):
        d.line([(17, y), (46, y)], fill=(30, 32, 30)); d.line([(17, y + 1), (46, y + 1)], fill=(110, 114, 104))
    return im


def lamp(rng):
    im = concrete(rng); d = ImageDraw.Draw(im)
    d.rectangle([22, 10, 41, 27], fill=(60, 58, 52), outline=(30, 30, 26))
    d.ellipse([25, 13, 38, 24], fill=(255, 150, 40), outline=(160, 80, 10))
    d.ellipse([28, 15, 33, 19], fill=(255, 230, 170))
    d.rectangle([28, 27, 35, 50], fill=(96, 92, 82))
    return im


def switch(rng, on):
    im = Image.new("RGB", (S, S), (92, 104, 96)); d = ImageDraw.Draw(im)
    for x in range(0, S, 16):
        d.line([(x, 0), (x, S)], fill=(62, 70, 64))
    noise(im, rng, 6)
    d.rectangle([16, 12, 47, 51], fill=(46, 50, 46), outline=(20, 22, 20))
    d.rectangle([20, 16, 43, 23], fill=(255, 128, 32) if on else (90, 50, 20))
    d.rectangle([28, 28, 35, 46], fill=(28, 28, 26))
    y = 30 if on else 40
    d.rectangle([24, y, 39, y + 5], fill=(214, 204, 176), outline=(120, 112, 90))
    return im


def door(rng, accent=(255, 128, 32), locked=False):
    im = Image.new("RGB", (S, S), (118, 126, 112)); d = ImageDraw.Draw(im)
    noise(im, rng, 6)
    d.rectangle([0, 0, 63, 63], outline=(60, 64, 58))
    for y in (6, 57):
        for x in range(4, 60, 8):
            d.rectangle([x, y - 1, x + 1, y], fill=(70, 74, 68))
    for i in range(-64, 64, 12):  # hazard band
        d.polygon([(i, 26), (i + 6, 26), (i + 14, 37), (i + 8, 37)], fill=accent)
    d.rectangle([0, 25, 63, 25], fill=(40, 40, 36)); d.rectangle([0, 38, 63, 38], fill=(40, 40, 36))
    d.rectangle([0, 26, 63, 37], outline=None)
    if locked:
        d.rectangle([26, 44, 37, 53], fill=(30, 30, 28)); d.ellipse([29, 46, 34, 51], fill=accent)
    return im


def door_side(rng):
    im = Image.new("RGB", (S, S), (84, 88, 80)); d = ImageDraw.Draw(im)
    for x in range(8, S, 16):
        d.rectangle([x, 0, x + 3, 63], fill=(60, 62, 58))
    noise(im, rng, 5)
    return im


# ---- sprites (64x64, transparent) ------------------------------------------------
def canvas():
    return Image.new("RGBA", (S, S), (0, 0, 0, 0))


def sentry(frame):
    """An original boxy patrol robot on treads with one round optic."""
    im = canvas(); d = ImageDraw.Draw(im)
    bob = (0, 1, 0, 0)[frame]
    body, dark, glow = (196, 170, 108, 255), (120, 100, 60, 255), (60, 230, 220, 255)
    d.rounded_rectangle([18, 52, 46, 61], 3, fill=(52, 52, 50, 255))  # treads
    for x in range(20, 46, 5):
        d.rectangle([x, 54 + (frame % 2), x + 2, 59], fill=(90, 90, 86, 255))
    d.rectangle([28, 46, 36, 52], fill=dark)
    d.rounded_rectangle([17, 22 + bob, 47, 47 + bob], 5, fill=body, outline=dark)
    d.rectangle([21, 38 + bob, 43, 41 + bob], fill=dark)
    d.ellipse([25, 26 + bob, 39, 38 + bob], fill=(30, 34, 36, 255), outline=dark)
    d.ellipse([29, 29 + bob, 35, 35 + bob], fill=glow)
    d.line([(32, 22 + bob), (32, 13 + bob)], fill=dark, width=2)
    d.ellipse([29, 10 + bob, 35, 16 + bob], fill=(255, 128, 32, 255))
    if frame == 3:  # firing: side emitter flashes
        d.rectangle([47, 31, 55, 35], fill=dark)
        d.polygon([(55, 28), (63, 33), (55, 38)], fill=(255, 236, 140, 255))
    else:
        d.rectangle([47, 31, 52, 35], fill=dark)
    return im


def wreck():
    im = canvas(); d = ImageDraw.Draw(im)
    d.rounded_rectangle([12, 52, 52, 61], 3, fill=(52, 52, 50, 255))
    d.polygon([(14, 52), (30, 42), (50, 46), (48, 54)], fill=(150, 128, 80, 255), outline=(90, 74, 44, 255))
    d.ellipse([36, 44, 44, 52], fill=(30, 34, 36, 255))
    for x, y in ((22, 40), (27, 36), (34, 38)):
        d.ellipse([x, y, x + 3, y + 3], fill=(120, 120, 118, 200))
    return im


def medkit():
    im = canvas(); d = ImageDraw.Draw(im)
    d.rounded_rectangle([18, 44, 46, 61], 3, fill=(236, 236, 226, 255), outline=(120, 120, 110, 255))
    d.rectangle([28, 41, 36, 44], fill=(120, 120, 110, 255))
    d.rectangle([30, 47, 34, 58], fill=(40, 170, 90, 255)); d.rectangle([26, 51, 38, 54], fill=(40, 170, 90, 255))
    return im


def cell():
    im = canvas(); d = ImageDraw.Draw(im)
    d.rounded_rectangle([22, 42, 42, 61], 2, fill=(60, 70, 80, 255), outline=(30, 34, 40, 255))
    d.rectangle([28, 39, 36, 42], fill=(160, 160, 150, 255))
    d.polygon([(34, 45), (27, 53), (32, 53), (29, 59), (37, 50), (32, 50)], fill=(255, 210, 60, 255))
    return im


def crate():
    im = canvas(); d = ImageDraw.Draw(im)
    d.rectangle([16, 38, 48, 61], fill=(150, 112, 64, 255), outline=(90, 64, 34, 255))
    for y in (45, 53):
        d.line([(16, y), (48, y)], fill=(110, 80, 44, 255))
    d.line([(16, 38), (48, 61)], fill=(110, 80, 44, 255), width=2)
    d.rectangle([28, 47, 36, 51], fill=(70, 70, 70, 255))
    return im


def blaster(frame):
    """First-person arc blaster: a squat device with a coil, no hand drawn."""
    im = canvas(); d = ImageDraw.Draw(im)
    kick = (0, 3, 2, 1, 0)[frame]
    y = 40 + kick
    d.polygon([(22, 63), (26, y + 6), (38, y + 6), (42, 63)], fill=(70, 76, 72, 255), outline=(30, 32, 30, 255))
    d.rounded_rectangle([25, y - 4, 39, y + 8], 3, fill=(196, 170, 108, 255), outline=(110, 92, 54, 255))
    for i in range(3):
        d.line([(26, y + i * 3), (38, y + i * 3)], fill=(255, 128, 32, 255))
    d.rectangle([30, y - 10, 34, y - 4], fill=(50, 54, 52, 255))
    if frame in (1, 2):
        r = 9 if frame == 1 else 6
        d.ellipse([32 - r, y - 12 - r, 32 + r, y - 12 + r], fill=(140, 240, 255, 230))
        d.ellipse([32 - r // 2, y - 12 - r // 2, 32 + r // 2, y - 12 + r // 2], fill=(255, 255, 255, 255))
    return im


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--png"); a = ap.parse_args()
    rng = random.Random(20261205)
    walls = {}
    def pair(i, im):
        walls[i] = im; walls[i + 1] = Image.eval(im, lambda v: int(v * .72))
    pair(0, concrete(rng)); pair(2, vent(rng)); pair(4, lamp(rng))
    walls[40] = switch(rng, False); walls[41] = Image.eval(switch(rng, False), lambda v: int(v * .72))
    walls[42] = switch(rng, True); walls[43] = Image.eval(switch(rng, True), lambda v: int(v * .72))
    pair(98, door(rng)); pair(100, door_side(rng)); pair(102, door(rng, (60, 200, 220))); pair(104, door(rng, (240, 200, 60), locked=True))
    art = {"walls": {str(k): png(v) for k, v in sorted(walls.items())},
           "guard": [png(sentry(i)) for i in range(4)], "down": png(wreck()), "med": png(medkit()),
           "ammo": png(cell()), "crate": png(crate()), "weapon": [png(blaster(i)) for i in range(5)]}
    out = os.path.join(ROOT, "src", "pocket", "art.js")
    with open(out, "w") as f:
        f.write("// Demo art generated by tools/make_art.py (procedural, CC0-1.0). Do not edit by hand.\n")
        f.write("const art=" + json.dumps(art, separators=(",", ":")) + ";\n")
    if a.png:
        os.makedirs(a.png, exist_ok=True)
        sheet = Image.new("RGBA", (12 * 68, 3 * 68), (24, 26, 24, 255))
        items = list(walls.values()) + [sentry(i) for i in range(4)] + [wreck(), medkit(), cell(), crate()] + [blaster(i) for i in range(5)]
        for i, im in enumerate(items):
            sheet.alpha_composite(im.convert("RGBA"), ((i % 12) * 68 + 2, (i // 12) * 68 + 2))
        sheet = sheet.resize((sheet.width * 2, sheet.height * 2), Image.NEAREST)
        sheet.save(os.path.join(a.png, "demo-art-sheet.png"))
    print("wrote", os.path.relpath(out, ROOT), os.path.getsize(out), "bytes")


if __name__ == "__main__":
    main()
