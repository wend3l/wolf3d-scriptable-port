#!/bin/sh
# Rebuild src/opl/pocket_opl.wasm from Nuked-OPL3 (LGPL-2.1-or-later) and the
# small wrapper src/opl/pocket_opl.c. Reproducible with the pinned zig release:
#   python3 -m pip install ziglang==0.17.1   (provides `python3 -m ziglang cc`)
# Upstream: https://github.com/nukeykt/Nuked-OPL3 @ 765ec962e473aeb767e4cba74ffdc8f588ffbfe8 (v1.8)
set -eu
cd "$(dirname "$0")/.."
ZIGCC=${ZIGCC:-"python3 -m ziglang cc"}
$ZIGCC --target=wasm32-freestanding -O2 -nostdlib -ffreestanding -fno-builtin \
  -Isrc/opl/shim -Ithird_party/nuked-opl3 \
  -Wl,--no-entry -Wl,--export-memory -Wl,--strip-all \
  -o src/opl/pocket_opl.wasm src/opl/pocket_opl.c third_party/nuked-opl3/opl3.c
sha256sum src/opl/pocket_opl.wasm
