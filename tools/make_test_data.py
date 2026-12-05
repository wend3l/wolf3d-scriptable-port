#!/usr/bin/env python3
"""Write a tiny SYNTHETIC data set in the Wolfenstein 3D .WL6 file formats.

It contains nothing from the game: one 64x64 test floor, solid-colour walls,
blob sprites, two beeps, a few AdLib notes and flat-colour pictures. It exists
only to test the "load your own data files" path end to end.

  python3 tools/make_test_data.py tests/synthetic-wl6
"""
import os, struct, sys

TAG = 0xABCD


def plane_bytes(words):
    # RLEW with no runs (no word may equal the tag), then Carmack with no pointers.
    assert all(w != TAG and (w >> 8) not in (0xA7, 0xA8) for w in words)
    rlew = struct.pack("<H", len(words) * 2) + struct.pack("<%dH" % len(words), *words)
    return struct.pack("<H", len(rlew)) + rlew


def maps():
    W = 64
    p0 = [1] * (W * W); p1 = [0] * (W * W)
    for y in range(24, 40):
        for x in range(24, 40):
            p0[y * W + x] = 108  # floor area
    for x in range(26, 38, 3):
        p0[30 * W + x] = 3  # pillars
    p0[39 * W + 32] = 108; p0[40 * W + 32] = 90  # a door south
    for y in range(41, 46):
        p0[y * W + 32] = 108
    p0[46 * W + 32] = 21  # exit switch wall
    p1[34 * W + 32] = 19  # player start facing north
    p1[28 * W + 28] = 108  # a standing guard
    p1[33 * W + 35] = 49  # ammo item
    head = b"TED5v1.0"
    planes = [plane_bytes(p0), plane_bytes(p1), plane_bytes([0] * (W * W))]
    off = len(head); starts = []
    for p in planes:
        starts.append(off); off += len(p)
    hdr = struct.pack("<3I3H2H16s", *starts, *[len(p) for p in planes], W, W, b"TEST FLOOR".ljust(16, b"\0"))
    gamemaps = head + b"".join(planes) + hdr
    maphead = struct.pack("<H", TAG) + struct.pack("<100I", off, *([0] * 99))
    return maphead, gamemaps


def vswap():
    walls = []
    for i in range(8):
        c = 16 + i * 8
        walls.append(bytes((c + ((x // 8 + y // 8) & 1) * 3) for x in range(64) for y in range(64)))
    sprites = []
    for k in range(436):  # a 16-pixel-wide blob, one post per column
        left, right = 24, 39
        n = right - left + 1
        ofs_table = 4 + n * 2
        data = bytearray(); cmds = bytearray(); ofs = []
        pix_base = ofs_table
        pixels = bytes([(40 + k) % 256] * 64)
        pix_off = pix_base
        cmd_base = pix_base + len(pixels)
        for x in range(n):
            ofs.append(cmd_base + len(cmds))
            top, end = 30, 62
            cmds += struct.pack("<HhH", end * 2, pix_off - 0 + 0 - 0, top * 2) + struct.pack("<H", 0)
        shape = struct.pack("<HH", left, right) + struct.pack("<%dH" % n, *ofs) + pixels + cmds
        sprites.append(bytes(shape))
    sounds = [bytes([128 + (40 if (i // 8) % 2 else -40) for i in range(1400)]), bytes([128 + (30 if (i // 5) % 2 else -30) for i in range(900)])]
    info = struct.pack("<HHHH", 0, len(sounds[0]), 1, len(sounds[1]))
    chunks = walls + sprites + sounds + [info]
    n = len(chunks); sprite_start = len(walls); sound_start = len(walls) + len(sprites)
    hdr_len = 6 + n * 6
    offs, pos = [], hdr_len
    for c in chunks:
        offs.append(pos); pos += len(c)
    return struct.pack("<3H", n, sprite_start, sound_start) + struct.pack("<%dI" % n, *offs) + \
        struct.pack("<%dH" % n, *[len(c) for c in chunks]) + b"".join(chunks)


def audio():
    imf = b""
    for note in range(8):  # a few square-ish notes on channel 0
        imf += struct.pack("<BBH", 0x20, 0x01, 0) + struct.pack("<BBH", 0x40, 0x10, 0) + struct.pack("<BBH", 0x60, 0xF0, 0)
        imf += struct.pack("<BBH", 0x80, 0x77, 0) + struct.pack("<BBH", 0xA0, 0x60 + note * 12, 0) + struct.pack("<BBH", 0xB0, 0x31, 140)
        imf += struct.pack("<BBH", 0xB0, 0x11, 30)
    chunks = [b""] * 261 + [struct.pack("<H", len(imf)) + imf] + [b""] * 26
    offs, pos = [], 0
    for c in chunks:
        offs.append(pos); pos += len(c)
    offs.append(pos)
    return struct.pack("<%dI" % len(offs), *offs), b"".join(chunks)


def vga():
    # Perfect Huffman tree: 255 internal nodes, every byte is an 8-bit code. Root is node 254.
    nodes = [None] * 255
    counter = [253]
    def build(depth, prefix):
        idx = 254 if depth == 0 else counter[0]
        if depth: counter[0] -= 1
        kids = []
        for bit in (0, 1):
            p = prefix | (bit << depth)
            kids.append(p if depth == 7 else 256 + build(depth + 1, p))
        nodes[idx] = kids
        return idx
    build(0, 0)
    codes = {}
    def walk(node, bits):
        for bit in (0, 1):
            v = nodes[node][bit]
            if v < 256: codes[v] = bits + [bit]
            else: walk(v - 256, bits + [bit])
    walk(254, [])
    def enc(data):
        bits = [b for x in data for b in codes[x]]
        out = bytearray((len(bits) + 7) // 8)
        for i, b in enumerate(bits):
            if b: out[i >> 3] |= 1 << (i & 7)
        return struct.pack("<I", len(data)) + bytes(out)
    sizes = {87: (320, 200), 89: (320, 200), 86: (320, 40), 10: (152, 48), 11: (24, 16), 134: (224, 48)}
    for c in range(98, 109): sizes[c] = (8, 16)
    for c in range(91, 95): sizes[c] = (48, 24)
    for c in range(95, 98): sizes[c] = (8, 16)
    for c in range(30, 36): sizes[c] = (48, 24)
    for c in range(109, 131): sizes[c] = (24, 32)
    npics = 135 - 3
    table = b"".join(struct.pack("<HH", *sizes.get(c, (8, 8))) for c in range(3, 3 + npics))
    chunks = [enc(table), b"", b""]
    for c in range(3, 3 + npics):
        w, h = sizes.get(c, (8, 8)); q = w // 4
        planar = bytearray(w * h)
        for y in range(h):
            for x in range(w):
                planar[(x & 3) * q * h + y * q + (x >> 2)] = (c * 7 + (x // 8) + (y // 8)) % 256
        chunks.append(enc(bytes(planar)))
    offs, pos, graph = [], 0, b""
    for ch in chunks:
        offs.append(pos if ch else 0xFFFFFF); graph += ch; pos += len(ch)
    offs.append(pos)
    head = b"".join(struct.pack("<I", o)[:3] for o in offs)
    dic = b"".join(struct.pack("<HH", *n) for n in nodes)
    return head, dic, graph


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else "tests/synthetic-wl6"
    os.makedirs(out, exist_ok=True)
    mh, gm = maps(); ah, at = audio(); vh, vd, vg = vga()
    for name, data in {"MAPHEAD": mh, "GAMEMAPS": gm, "VSWAP": vswap(), "AUDIOHED": ah, "AUDIOT": at,
                       "VGAHEAD": vh, "VGADICT": vd, "VGAGRAPH": vg}.items():
        open(os.path.join(out, name + ".WL6"), "wb").write(data)
    print("wrote synthetic data set to", out)


if __name__ == "__main__":
    main()
