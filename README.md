# Wolf3D Scriptable Port (iOS)

An unofficial port of Wolfenstein 3D for the [Scriptable](https://scriptable.app) app on iPhone and iPad.

> Unofficial fan project. Not affiliated with, endorsed by or sponsored by id Software, ZeniMax Media, Bethesda or Microsoft. This is not an official port. Wolfenstein is a trademark of its owner. This project does not use official logos, fonts or wordmarks.

The port runs entirely inside Scriptable as a single imported script. It is built on the GPL **Wolf3D Browser** engine source that id Software released, and it comes with one original test floor, **Relay Station**, plus original art and an original console skin.

You can also **load your own Wolfenstein 3D data files** (the `.WL6` files from a copy you bought).
No game data from any commercial game is included in this repository or its releases.

![Field Radio skin, portrait](docs/previews/gameplay-portrait-pressed.png)

## Install

1. Download `wolf3d-scriptable-port.scriptable` from the Releases page (or build it, below).
2. Open it on your device and choose **Scriptable** in the share sheet; Scriptable imports it as a script.
3. Run **Wolf3D Scriptable Port** inside Scriptable. The first run asks which game data to use.

## Play the demo

Pick **Play the demo**. Relay Station is a single original floor: find the exit switch behind the metal door.
Controls on the Field Radio skin: d-pad to move/turn, FIRE, USE (doors and switches), RUN, STRAFE,
SIDE buttons to sidestep, WPN buttons to change weapon, the gear for Options, FLR to choose a floor,
the pause button, and PLAIN to switch to the plain layout.

## Use your own Wolfenstein 3D data (personal use only)

If you own Wolfenstein 3D, you can play its floors with this engine on your own device.
Buy it from an official store, for example [Steam](https://store.steampowered.com/app/2270/Wolfenstein_3D/)
or [GOG](https://www.gog.com/en/game/wolfenstein_3d_and_spear_of_destiny).

**On the device (recommended).** Copy these files from your installation to the Files app:
`MAPHEAD.WL6`, `GAMEMAPS.WL6`, `VSWAP.WL6`, `AUDIOHED.WL6`, `AUDIOT.WL6`, `VGAHEAD.WL6`, `VGADICT.WL6`,
`VGAGRAPH.WL6`. Run the script, choose **Import my data files...**, and pick them (you can pick several at once
and come back for more). They are copied to *Files > On My iPhone > Scriptable > Wolf3DScriptablePort/data* and are
converted in memory every time you play. Nothing is uploaded anywhere. To change data later, use
**Options > Game data... > Choose game data at next launch**, or run the script with the `data=choose` query parameter.
MAPHEAD and GAMEMAPS alone are enough to play the floors with the demo art. Shareware `.WL1` files can be imported
for maps and walls; the full WL6 set is the tested path.

**Personal build on a computer.**

```sh
python3 tools/build.py --wl6 /path/to/your/WOLF3D
```

This writes `personal/wolf3d-scriptable-port-personal.scriptable` with your files embedded.
**That file contains copyrighted game data. Keep it on your own devices; do not share, upload or attach it
to issues or releases.** `personal/`, `*.WL6` and `*.WL1` are git-ignored.

This repository will never contain or link to copies of commercial game data, and issues or pull requests
that include such data will be closed.

## Saves

Saving works in games that use your own data. Each slot is its own file, `slot-1.json` to `slot-10.json`,
next to `prefs.json` in *Scriptable/Wolf3DScriptablePort*. Slot 10 is the automatic save taken when Scriptable goes
to the background. Files are written through a temporary file, so an interrupted write never corrupts a slot.

## Build

```sh
python3 tools/make_art.py        # original demo art -> src/pocket/art.js (procedural, CC0)
python3 tools/make_skin.py       # Field Radio skin SVGs + frames.json (CC0)
python3 tools/build.py           # release/wolf3d-scriptable-port.scriptable
python3 tools/verify.py          # fails if any retail asset, phrase or data file is present
python3 tools/check_skin_gaps.py  # fails if Field Radio hit areas sit closer than 24 px
sh tools/check_patches.sh        # patches/ + upstream/ reproduce src/engine/ exactly
sh tools/build_opl.sh            # rebuild the Nuked-OPL3 WebAssembly (needs ziglang 0.17.1)
```

Tests: `node tools/smoke_test.js <page.html> <outdir>` (headless Chrome; needs `puppeteer-core`),
`node tools/launcher_harness.js <file.scriptable> <workdir> app 1,0 <files...>` (mock Scriptable API), and
`python3 tools/make_test_data.py tests/synthetic-wl6`, which writes a **synthetic** data set in the WL6 file
formats (no game content) for testing the import path.

## Layout

| Path | What |
| --- | --- |
| `src/launcher.js` | Scriptable launcher: shows a loading screen, imports data files, saves, widget |
| `src/shell.html`, `src/page/` | Page template, styles, body markup, Field Radio skin CSS |
| `src/engine/` | Wolf3D Browser engine files (GPL-2.0-or-later), 6 of them modified |
| `upstream/wolf3d-browser/` + `patches/` | Pinned upstream files and the exact patches |
| `src/pocket/` | App UI, the data-file reader, palette tables, boot code, generated demo art |
| `src/opl/`, `third_party/nuked-opl3/` | AdLib synth: Nuked-OPL3 (LGPL-2.1-or-later) and its wrapper |
| `src/assets/skins/` | Field Radio skin (CC0) |
| `docs/previews/` | Screenshots |

## License

GPL-2.0-or-later for the program (see `LICENSE`). Third-party parts and their licenses are listed in `NOTICE.md`.
Demo art and the skin are CC0-1.0 (`src/assets/ART-LICENSE.md`).
