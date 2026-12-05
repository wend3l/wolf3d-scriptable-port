#!/usr/bin/env python3
"""Fail if Field Radio control hit areas are closer than the minimum on-screen gap.

The skin is designed at 375x812 (portrait) and 812x375 (landscape) and scaled
uniformly to fit the web view, matching src/pocket/pocket.js (ManicSkin.fit).
The d-pad counts as one control; its four arrow buttons may sit against each other.

  python3 tools/check_skin_gaps.py
"""
import json, math, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MIN_GAP = 24  # CSS pixels of dead space between hit boxes, at every listed size
# Design pixels needed so a 375x667 fit (scale 667/812) still leaves 24 px on screen.
VIEWPORTS = [
    ("portrait", 375, 667),
    ("portrait", 390, 844),
    ("portrait", 430, 932),
    ("landscape", 667, 375),
    ("landscape", 844, 390),
    ("landscape", 932, 430),
]


def signed_gap(a, b):
    """Distance between two axis-aligned boxes. Negative if they overlap."""
    ax, ay, aw, ah = a
    bx, by, bw, bh = b
    dx = max(bx - (ax + aw), ax - (bx + bw))
    dy = max(by - (ay + ah), ay - (by + bh))
    if dx < 0 and dy < 0:
        return -min(-dx, -dy)
    if dx < 0:
        return dy
    if dy < 0:
        return dx
    return math.hypot(dx, dy)


def scale_for(view, W, H):
    # Mirrors ManicSkin.fit: one uniform scale, centred. Landscape may zoom a
    # little further so the outermost control sits near the edge.
    scale = min(W / view["w"], H / view["h"])
    if view["w"] > view["h"]:
        boxes = [view["screen"], view["pad"], *[b[2] for b in view["buttons"]]]
        lo = min(r[0] for r in boxes)
        hi = max(r[0] + r[2] for r in boxes)
        trim = max(0, min(lo, view["w"] - hi) - 4)
        scale = max(scale, min(H / view["h"], W / (view["w"] - 2 * trim)))
    return scale


def controls(view):
    out = {"dpad": tuple(view["pad"])}
    for name, action, box in view["buttons"]:
        out[f"{name}/{action}"] = tuple(box)
    return out


def main():
    frames = json.loads(open(os.path.join(ROOT, "src/assets/skins/frames.json")).read())
    worst = []
    failed = False
    for orient, W, H in VIEWPORTS:
        view = frames[orient]
        scale = scale_for(view, W, H)
        items = controls(view)
        names = list(items)
        gaps = []
        for i, a in enumerate(names):
            for b in names[i + 1 :]:
                design = signed_gap(items[a], items[b])
                on_screen = design * scale
                gaps.append((on_screen, design, a, b))
        gaps.sort()
        lo = gaps[0]
        worst.append((W, H, orient, scale, lo[0], lo[2], lo[3]))
        print(f"{orient:10} {W}x{H}  scale={scale:.4f}  min gap={lo[0]:.1f} px  ({lo[2]} / {lo[3]})")
        bad = [g for g in gaps if g[0] < MIN_GAP]
        if bad:
            failed = True
            for on_screen, design, a, b in bad:
                print(f"    FAIL  {on_screen:.1f} px ({design:.1f} design)  {a}  {b}")
    if failed:
        print(f"\nHit areas must be at least {MIN_GAP} px apart at every listed size.")
        return 1
    print(f"\nOK: every pair is at least {MIN_GAP} px apart (closest {min(w[4] for w in worst):.1f} px).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
