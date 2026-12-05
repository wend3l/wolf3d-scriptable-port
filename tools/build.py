#!/usr/bin/env python3
"""Assemble the Scriptable script (.scriptable) from src/.

  python3 tools/build.py                 # public build: Relay Station demo only, no game data
  python3 tools/build.py --wl6 ~/WOLF3D  # PERSONAL build with data files you own

A personal build embeds the MAPHEAD/GAMEMAPS/VSWAP/AUDIOHED/AUDIOT/VGAHEAD/
VGADICT/VGAGRAPH files found in the folder you point it at. If they come from
the commercial game, the output contains copyrighted data: it is for your own
devices only and must not be shared, uploaded or attached to a release.
Personal builds are written to personal/, which is git-ignored. Nothing is downloaded.
"""
import argparse, base64, hashlib, json, os, re, struct, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VERSION = "0.1.2"
REPO_URL = "https://github.com/wend3l/wolf3d-scriptable-port"
OPL_SHA256 = "af2b209d3016c8d925b4ace28d8b814883b5fbc184c301329b3454e9d65480af"
ENGINE_ORDER = ["wolf", "random", "angle", "math", "input", "sound", "menu", "file", "game", "player",
                "sprites", "powerups", "ai", "actorai", "actors", "actstat", "weapon", "doors", "pushwall",
                "areas", "level", "raycaster", "renderer"]
DATA_NAMES = ["MAPHEAD", "GAMEMAPS", "VSWAP", "AUDIOHED", "AUDIOT", "VGAHEAD", "VGADICT", "VGAGRAPH"]
MAX_FILE = 8_000_000


def sha256(b):
    return hashlib.sha256(b).hexdigest()


def read(rel, mode="r"):
    with open(os.path.join(ROOT, rel), mode) as f:
        return f.read()


def b64(b):
    return base64.b64encode(b).decode("ascii")


def js_ascii(s):
    """Make JavaScript source ASCII-only: non-ASCII only occurs inside string literals."""
    return "".join(c if ord(c) < 0x80 else "".join("\\u%04x" % u for u in struct.unpack(
        "<%dH" % (len(c.encode("utf-16-le")) // 2), c.encode("utf-16-le"))) for c in s)


def html_ascii(s):
    return "".join(c if ord(c) < 0x80 else "&#x%x;" % ord(c) for c in s)


def css_ascii(s):
    return "".join(c if ord(c) < 0x80 else "\\%x " % ord(c) for c in s)


def escape_payload(s):
    """Reversible ASCII-only escaping that can live inside a /* */ comment."""
    s = s.replace("~", "~0").replace("*/", "~1")
    assert all(ord(c) < 0x80 for c in s)
    return s


def js_length(s):
    return len(s.encode("utf-16-le")) // 2


def fill(template, values):
    for k, v in values.items():
        token = "{{" + k + "}}"
        if token not in template:
            raise SystemExit(f"error: placeholder {token} not found")
        template = template.replace(token, v)
    return template


def no_script_close(name, s):
    if re.search(r"</script", s, re.I):
        raise SystemExit(f"error: {name} contains </script")
    return s


def user_files(folder):
    found = {}
    for f in sorted(os.listdir(folder)):
        m = re.fullmatch(r"([A-Za-z]+)\.(WL6|WL1)", f, re.I)
        if m and m.group(1).upper() in DATA_NAMES:
            b = open(os.path.join(folder, f), "rb").read()
            if len(b) > MAX_FILE:
                raise SystemExit(f"error: {f} is larger than {MAX_FILE} bytes")
            found[f.upper()] = b
    names = set(found)
    if not any({"MAPHEAD." + e, "GAMEMAPS." + e} <= names for e in ("WL6", "WL1")):
        raise SystemExit("error: the folder needs at least MAPHEAD and GAMEMAPS (.WL6 or .WL1)")
    return found


def skins():
    frames = json.loads(read("src/assets/skins/frames.json"))
    def uri(p):
        return "data:image/svg+xml;base64," + b64(read(p, "rb"))
    p, l = frames["portrait"], frames["landscape"]
    land = dict(l, image=uri("src/assets/skins/field-landscape.svg"))
    return {"field": dict(p, name="Field Radio", image=uri("src/assets/skins/field-portrait.svg"), landscape=land)}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--wl6", metavar="DIR", help="build a PERSONAL copy with data files you own (never redistribute it)")
    ap.add_argument("--out", help="output .scriptable path")
    a = ap.parse_args()

    opl = read("src/opl/pocket_opl.wasm", "rb")
    if sha256(opl) != OPL_SHA256:
        raise SystemExit("error: src/opl/pocket_opl.wasm does not match the pinned reproducible build (tools/build_opl.sh)")

    personal = bool(a.wl6)
    files = user_files(os.path.expanduser(a.wl6)) if personal else {}
    if personal:
        out = a.out or os.path.join(ROOT, "personal", "wolf3d-scriptable-port-personal.scriptable")
        edition = "PERSONAL BUILD"
        label, note = "YOUR DATA FILES", "Personal build - keep it to yourself"
    else:
        out = a.out or os.path.join(ROOT, "release", "wolf3d-scriptable-port.scriptable")
        edition = "demo edition"
        label, note = "RELAY STATION DEMO", "Original test map - load your own data in Options"

    engine = "\n".join("<script>\n" + no_script_close(n, js_ascii(read(f"src/engine/{n}.js"))) + "\n</script>" for n in ENGINE_ORDER)
    user_blocks = "\n".join(f'<script type="text/plain" data-user-file="{n}">{b64(b)}</script>' for n, b in files.items())
    build_info = {"version": VERSION, "personal": personal, "oplSha256": OPL_SHA256}
    page = fill(read("src/shell.html"), {
        "STYLE": css_ascii(read("src/page/style.css")),
        "SKIN_CSS": css_ascii(read("src/page/skin.css")),
        "BODY": html_ascii(fill(read("src/page/body.html"), {"VERSION": "v" + VERSION, "EDITION_LABEL": label, "EDITION_NOTE": note})),
        "USER_FILES": user_blocks or "<!--pocket-user-files-->",
        "JQUERY": no_script_close("jquery", read("src/vendor/jquery-3.7.1.min.js").strip()),
        "ENGINE": engine,
        "PALETTE": read("src/pocket/palette.js"),
        "ART": read("src/pocket/art.js"),
        "SKINS_JSON": json.dumps(skins(), separators=(",", ":")),
        "OPL_B64": b64(opl),
        "BUILD_INFO": json.dumps(build_info),
        "POCKET": no_script_close("pocket", js_ascii(read("src/pocket/pocket.js"))),
        "WL6DATA": no_script_close("wl6data", js_ascii(read("src/pocket/wl6data.js"))),
        "BOOT": no_script_close("boot", js_ascii(read("src/pocket/boot.js"))),
    })
    if any(ord(c) > 0x7e and c not in "\n\t" for c in page):
        bad = sorted({c for c in page if ord(c) > 0x7e and c not in "\n\t"})
        raise SystemExit(f"error: page is not ASCII-only: {bad[:10]}")

    warning = ""
    if personal:
        warning = ("// *** PERSONAL BUILD: this file contains data files you supplied. ***\n"
                   "// *** If they come from the commercial game, do NOT share, upload or redistribute this file. ***")
    launcher = fill(read("src/launcher.js"), {
        "VERSION": VERSION, "EDITION": edition, "REPO_URL": REPO_URL, "PERSONAL_WARNING": warning,
        "BUILD_JSON": json.dumps({"version": VERSION, "pageLength": js_length(page), "personal": personal}),
    })
    if any(ord(c) > 0x7e and c not in "\n" for c in launcher):
        raise SystemExit("error: launcher must stay ASCII")
    payload = escape_payload(page)
    assert "*/" not in payload
    script = launcher + "\n/*WOLF3DSP-PAYLOAD-BEGIN\n" + payload + "\nWOLF3DSP-PAYLOAD-END*/\n"
    doc = {"always_run_in_app": True, "icon": {"color": "deep-green", "glyph": "gamepad"},
           "name": "Wolf3D Scriptable Port (Personal)" if personal else "Wolf3D Scriptable Port",
           "script": script, "share_sheet_inputs": []}
    os.makedirs(os.path.dirname(out), exist_ok=True)
    blob = json.dumps(doc, ensure_ascii=True).encode("ascii")
    with open(out, "wb") as f:
        f.write(blob)
    digest = sha256(blob)
    with open(out + ".sha256", "w") as f:
        f.write(f"{digest}  {os.path.basename(out)}\n")
    with open(os.path.splitext(out)[0] + ".page.html", "w", encoding="ascii") as f:
        f.write(page)
    print(f"wrote {os.path.relpath(out, ROOT)}  {len(blob):,} bytes  sha256 {digest}")
    if personal:
        print("NOTE: personal build. If the data files are commercial, keep this file to yourself.")


if __name__ == "__main__":
    main()
