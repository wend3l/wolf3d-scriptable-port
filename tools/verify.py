#!/usr/bin/env python3
"""Check that no retail game data (or superseded art) is in the repo or a public build.

  python3 tools/verify.py                      # scan the repo tree and release/
  python3 tools/verify.py path/to/file ...     # scan specific files

Fails (exit 1) when any file, embedded base64 blob or decoded image matches a
fingerprint in tools/retail-fingerprints.json, when retail-only phrases appear,
when a retail data file (*.WL6/*.WL1, VSWAP, ...) is present, or when the public
build is malformed (JSON keys, ASCII-only page, CSP, pinned OPL hash).
personal/ is skipped on purpose: personal builds contain your own data.
"""
import base64, hashlib, io, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FP = json.load(open(os.path.join(ROOT, "tools", "retail-fingerprints.json")))
SALT = FP["salt"].encode()
RAW, PIX, PHR = set(FP["raw"]), set(FP["pixels"]), set(FP["phrases"])
SKIP_DIRS = {".git", "personal", "node_modules", "__pycache__", "downloads"}
DATA_NAME = re.compile(r"^(MAPHEAD|GAMEMAPS|VSWAP|AUDIOHED|AUDIOT|VGAHEAD|VGADICT|VGAGRAPH|CONFIG|GAMEPAL)\.(WL6|WL1|SOD|SDM)$", re.I)
B64 = re.compile(rb"[A-Za-z0-9+/]{64,}={0,2}")
try:
    from PIL import Image
except ImportError:
    Image = None

H = lambda b: hashlib.sha256(SALT + b).hexdigest()
problems = []


def check_blob(b, where):
    if H(b) in RAW:
        problems.append(f"{where}: matches a retail/superseded asset fingerprint")
        return
    if Image and (b[:8] == b"\x89PNG\r\n\x1a\n" or b[:4] == b"RIFF"):
        try:
            im = Image.open(io.BytesIO(b)).convert("RGBA")
            if H(im.tobytes() + str(im.size).encode()) in PIX:
                problems.append(f"{where}: image pixels match a retail/superseded image")
        except Exception:
            pass


def check_text(t, where):
    w = re.findall(r"[a-z0-9]+", t.lower().replace("\u2019", "'").replace("'", ""))
    for k in range(2, 8):
        for i in range(len(w) - k + 1):
            if H(" ".join(w[i:i + k]).encode()) in PHR:
                problems.append(f"{where}: contains a retail-only phrase ({k} words at word {i})")
                return


def scan(path):
    rel = os.path.relpath(path, ROOT)
    if DATA_NAME.match(os.path.basename(path)):
        problems.append(f"{rel}: looks like a game data file; never commit or release these")
    b = open(path, "rb").read()
    if path.endswith(".png") and any(t in b for t in (b"tEXt", b"iTXt", b"zTXt")):
        problems.append(f"{rel}: PNG carries text metadata; strip it")
    check_blob(b, rel)
    for m in B64.finditer(b):
        s = m.group(0)
        try:
            check_blob(base64.b64decode(s[: len(s) - len(s) % 4]), rel + f" @ {m.start()}")
        except Exception:
            pass
    if path.endswith(".scriptable"):
        doc = json.loads(b)
        if set(doc) != {"always_run_in_app", "icon", "name", "script", "share_sheet_inputs"}:
            problems.append(f"{rel}: unexpected .scriptable keys {sorted(doc)}")
        if not b.isascii():
            problems.append(f"{rel}: not ASCII")
        if "Wolfenstein" in doc["name"]:
            problems.append(f"{rel}: product name must not use the trademark")
        check_text(doc["script"], rel)
    elif path.endswith((".html", ".js", ".md", ".css", ".svg", ".json", ".py", ".txt", ".yml")) and len(b) < 30_000_000:
        if not rel.startswith("tools/retail-fingerprints") and not rel.startswith("upstream/"):
            check_text(b.decode("utf-8", "replace"), rel)
    if path.endswith(".page.html") and "release" in rel:
        t = b.decode("ascii", "replace")
        if not b.isascii():
            problems.append(f"{rel}: page is not ASCII-only")
        for need in ("form-action 'none'", "base-uri 'none'", "connect-src 'none'"):
            if need not in t:
                problems.append(f"{rel}: CSP lacks {need}")
        if "data-user-file=" in t and "<!--pocket-user-files-->" not in t:
            problems.append(f"{rel}: public build contains user data blocks")


def main():
    targets = sys.argv[1:]
    if not targets:
        for d, dirs, files in os.walk(ROOT):
            dirs[:] = [x for x in dirs if x not in SKIP_DIRS]
            targets += [os.path.join(d, f) for f in files]
    for t in targets:
        scan(t)
    opl = open(os.path.join(ROOT, "src/opl/pocket_opl.wasm"), "rb").read()
    if hashlib.sha256(opl).hexdigest() != "af2b209d3016c8d925b4ace28d8b814883b5fbc184c301329b3454e9d65480af":
        problems.append("src/opl/pocket_opl.wasm differs from the reproducible build")
    if problems:
        print("FAIL")
        for p in problems[:200]:
            print("  " + p)
        sys.exit(1)
    print(f"OK: {len(targets)} files scanned against {len(RAW)} asset, {len(PIX)} image and {len(PHR)} phrase fingerprints")


if __name__ == "__main__":
    main()
