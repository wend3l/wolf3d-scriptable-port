# Changelog

## 0.1.2 - 2026-12-05

First release.

- Runs Wolf3D Browser (GPL) as a single imported script in the Scriptable app on iPhone and iPad.
- Includes one original demo floor, Relay Station, with procedurally generated art (CC0).
- Adds the original Field Radio skin (CC0), with pressed states and well-spaced controls, plus a plain layout.
- Loads your own `.WL6` data files through the document picker, converting them on the device. `tools/build.py --wl6` makes personal builds.
- Plays AdLib music through a reproducible Nuked-OPL3 WebAssembly build, with its LGPL source included.
- Save slots, an autosave when Scriptable goes to the background, and a home screen widget that opens the game.
- Uses a strict Content Security Policy, safe-area padding, and confirmations before New Game and Return to title.
- `tools/verify.py` checks every build for commercial game data.
