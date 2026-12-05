#!/usr/bin/env python3
"""Draw the original "Field Radio" console skin (portrait + landscape).

The case is plain SVG drawn from the shapes below; buttons are live HTML
elements styled in src/page/skin.css (that is where the pressed states live).
Output: src/assets/skins/field-portrait.svg, field-landscape.svg, frames.json.
CC0-1.0, see src/assets/ART-LICENSE.md.
"""
import json, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "src", "assets", "skins")

OLIVE, OLIVE_D, SAND, ORANGE, INK = "#6b6f4a", "#4a4d33", "#d9cfae", "#ff7f20", "#22241a"


def case(w, h, screen, pad, grille, label_at):
    sx, sy, sw, sh = screen
    px, py, pw, ph = pad
    gx, gy, gw, gh = grille
    lx, ly = label_at
    holes = "".join(f'<circle cx="{gx + 8 + c * 14}" cy="{gy + 8 + r * 14}" r="3.6" fill="{OLIVE_D}"/>'
                    for r in range(int(gh // 14)) for c in range(int(gw // 14)))
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">
<defs>
 <linearGradient id="body" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7b7f57"/><stop offset="1" stop-color="{OLIVE}"/></linearGradient>
 <pattern id="grain" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 6L6 0" stroke="#5d6141" stroke-width=".7"/></pattern>
</defs>
<rect width="{w}" height="{h}" fill="#000"/>
<rect x="4" y="4" width="{w - 8}" height="{h - 8}" rx="34" fill="url(#body)" stroke="{OLIVE_D}" stroke-width="4"/>
<rect x="14" y="14" width="{w - 28}" height="{h - 28}" rx="26" fill="url(#grain)" opacity=".5"/>
<rect x="{sx - 14}" y="{sy - 30}" width="{sw + 28}" height="{sh + 44}" rx="14" fill="{SAND}" stroke="#a89f80" stroke-width="2"/>
<rect x="{sx - 4}" y="{sy - 4}" width="{sw + 8}" height="{sh + 8}" rx="6" fill="{INK}"/>
<text x="{sx - 2}" y="{sy - 12}" font-family="Courier New, monospace" font-weight="700" font-size="11" letter-spacing="2" fill="#4d4a3a">FIELD RADIO  &#183;  PR-1</text>
<circle cx="{sx + sw - 6}" cy="{sy - 16}" r="5" fill="{ORANGE}"/><circle cx="{sx + sw - 6}" cy="{sy - 16}" r="2" fill="#ffe1bf"/>
<circle cx="{px + pw / 2}" cy="{py + ph / 2}" r="{pw / 2 + 10}" fill="{OLIVE_D}" opacity=".55"/>
<path d="M{px + pw * .36} {py} h{pw * .28} v{ph * .36} h{pw * .36} v{ph * .28} h-{pw * .36} v{ph * .36} h-{pw * .28} v-{ph * .36} h-{pw * .36} v-{ph * .28} h{pw * .36} z" fill="#2c2e22" stroke="#15160f" stroke-width="3"/>
{holes}
<text x="{lx}" y="{ly}" font-family="Courier New, monospace" font-weight="700" font-size="11" letter-spacing="1.2" fill="{SAND}">WOLF3D SCRIPTABLE PORT</text>
<rect x="{w / 2 - 26}" y="{h - 16}" width="52" height="5" rx="2.5" fill="{OLIVE_D}"/>
</svg>
'''


def main():
    os.makedirs(OUT, exist_ok=True)
    # Hit boxes keep at least 32 px of design-space gap (24 px on a 375x667 screen
    # after the skin is scaled to fit). The d-pad stays on the left. Action buttons
    # sit in a 2x2 on the right, with RUN in the lower-right next to FIRE and USE,
    # never beside the d-pad.
    P = {"w": 375, "h": 812, "screen": [28, 91, 320, 240], "pad": [24, 520, 150, 150],
         "buttons": [
             ["x", "Z", [206, 520, 60, 60]], ["a", "X", [298, 520, 60, 60]],
             ["b", "SPACE", [206, 612, 60, 60]], ["y", "SHIFT", [298, 612, 60, 60]],
             ["l1", "STRAFE_L", [24, 450, 60, 38]], ["l2", "1", [116, 450, 60, 38]],
             ["r2", "2", [208, 450, 60, 38]], ["r1", "STRAFE_R", [300, 450, 60, 38]],
             ["l3", "PREV", [28, 704, 56, 38]], ["select", "FLOORS", [116, 704, 56, 38]],
             ["start", "PAUSE", [204, 704, 56, 38]], ["r3", "NEXT", [292, 704, 56, 38]],
             ["menu", "OPTIONS", [24, 350, 60, 32]], ["plain", "KEYBOARD", [291, 350, 60, 32]]],
         "arrows": {}}
    L = {"w": 812, "h": 375, "screen": [246, 30, 320, 240], "pad": [44, 150, 150, 150],
         "buttons": [
             ["x", "Z", [640, 149, 60, 60]], ["a", "X", [732, 149, 60, 60]],
             ["b", "SPACE", [640, 241, 60, 60]], ["y", "SHIFT", [732, 241, 60, 60]],
             ["l1", "STRAFE_L", [44, 79, 60, 38]], ["l2", "1", [136, 79, 60, 38]],
             ["r2", "2", [640, 79, 60, 38]], ["r1", "STRAFE_R", [732, 79, 60, 38]],
             ["l3", "PREV", [44, 333, 60, 34]], ["select", "FLOORS", [246, 333, 56, 34]],
             ["menu", "OPTIONS", [334, 333, 56, 34]], ["start", "PAUSE", [422, 333, 56, 34]],
             ["plain", "KEYBOARD", [510, 333, 56, 34]], ["r3", "NEXT", [732, 333, 60, 34]]],
         "arrows": {}}
    open(os.path.join(OUT, "field-portrait.svg"), "w").write(case(375, 812, P["screen"], P["pad"], [116, 350, 143, 32], (28, 420)))
    open(os.path.join(OUT, "field-landscape.svg"), "w").write(case(812, 375, L["screen"], L["pad"], [44, 110, 0, 0], (316, 300)))
    json.dump({"portrait": P, "landscape": L}, open(os.path.join(OUT, "frames.json"), "w"), indent=1)
    print("wrote", OUT)


if __name__ == "__main__":
    main()
