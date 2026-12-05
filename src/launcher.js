// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: deep-green; icon-glyph: gamepad;
//
// Wolf3D Scriptable Port {{VERSION}} ({{EDITION}})
// A DOM raycaster built on the GPL Wolf3D Browser source. It can load your own
// Wolfenstein 3D data files; none are included. Unofficial fan project, not
// affiliated with or endorsed by id Software, ZeniMax Media or Bethesda.
// Source code, licenses and build tools: {{REPO_URL}}
// This program is free software under the GNU GPL v2 or later (see LICENSE).
//
// Layout: the game page is stored in one comment at the end of this file. The
// launcher reads its own file, takes the page out of that comment, writes it to
// a temporary file and shows it with WebView.loadFile.
{{PERSONAL_WARNING}}
const BUILD = {{BUILD_JSON}};
const APP_TITLE = "Wolf3D Scriptable Port";

const fm = FileManager.local();
const dir = fm.joinPath(fm.documentsDirectory(), "Wolf3DScriptablePort");
const dataDir = fm.joinPath(dir, "data");
const settingsPath = fm.joinPath(dir, "settings.json");
const SLOT_COUNT = 10;
const MAX_FILE = 8000000;
const DATA_NAMES = ["MAPHEAD", "GAMEMAPS", "VSWAP", "AUDIOHED", "AUDIOT", "VGAHEAD", "VGADICT", "VGAGRAPH"];
const SAVE_NAME = /^(prefs|slot-(10|[1-9]))\.json$/;

function ensureDir(p) { try { if (!fm.fileExists(p)) fm.createDirectory(p, true); } catch (_) {} }
function readJSON(path) {
  try { if (fm.fileExists(path)) return JSON.parse(fm.readString(path)); } catch (_) {}
  return null;
}
// Write through a temporary file so an interrupted write never leaves half a file.
function writeAtomic(path, text) {
  ensureDir(dir);
  const tmp = path + ".tmp";
  fm.writeString(tmp, text);
  if (fm.fileExists(path)) fm.remove(path);
  fm.move(tmp, path);
}
function sleepResolve(ms, value) {
  return new Promise(resolve => { try { Timer.schedule(ms, false, () => resolve(value)); } catch (_) { resolve(value); } });
}
// evaluateJavaScript can hang once the WebView is gone; never wait forever.
function withTimeout(promise, ms) { return Promise.race([promise, sleepResolve(ms, "__timeout__")]); }
async function say(title, message) {
  const a = new Alert(); a.title = title; a.message = message; a.addAction("OK");
  await a.presentAlert();
}

async function runWidget() {
  const w = new ListWidget();
  w.backgroundColor = new Color("#4a4d33");
  w.url = URLScheme.forRunningScript();
  const t = w.addText("WOLF3D SCRIPTABLE PORT");
  t.textColor = new Color("#ff7f20"); t.font = Font.boldMonospacedSystemFont(13);
  w.addSpacer(4);
  const s = w.addText("Tap to play"); s.textColor = new Color("#d9cfae"); s.font = Font.mediumMonospacedSystemFont(11);
  Script.setWidget(w);
}

// ---- your own game data ---------------------------------------------------------
function installedData() {
  const out = {};
  try {
    if (!fm.fileExists(dataDir)) return out;
    for (const name of fm.listContents(dataDir)) {
      const m = /^([A-Z]+)\.(WL6|WL1)$/.exec(name);
      if (m && DATA_NAMES.includes(m[1])) out[name] = fm.joinPath(dataDir, name);
    }
  } catch (_) {}
  return out;
}
function hasMaps(files) {
  const n = Object.keys(files);
  return ["WL6", "WL1"].some(e => n.includes("MAPHEAD." + e) && n.includes("GAMEMAPS." + e));
}
async function importFiles() {
  let copied = 0, skipped = [];
  for (;;) {
    let picked = [];
    try { picked = await DocumentPicker.open(["public.data"]); } catch (_) { break; }
    if (!picked || !picked.length) break;
    for (const path of picked) {
      const name = fm.fileName(path, true).toUpperCase();
      const m = /^([A-Z]+)\.(WL6|WL1)$/.exec(name);
      if (!m || !DATA_NAMES.includes(m[1])) { skipped.push(name); continue; }
      try {
        const data = fm.read(path);
        if (data.toBase64String().length > MAX_FILE * 4 / 3) { skipped.push(name + " (too large)"); continue; }
        ensureDir(dataDir);
        const dest = fm.joinPath(dataDir, name);
        if (fm.fileExists(dest)) fm.remove(dest);
        fm.write(dest, data);
        copied++;
      } catch (err) { skipped.push(name + " (" + String(err) + ")"); }
    }
    const have = installedData();
    const a = new Alert();
    a.title = "Copied " + copied + " file(s)";
    a.message = "Installed: " + (Object.keys(have).sort().join(", ") || "none") +
      (skipped.length ? "\n\nSkipped: " + skipped.join(", ") : "") +
      (hasMaps(have) ? "" : "\n\nMAPHEAD and GAMEMAPS are still needed.");
    a.addAction("Done"); a.addAction("Pick more files...");
    if ((await a.presentAlert()) !== 1) break;
  }
  return hasMaps(installedData());
}
async function chooseData(settings) {
  const have = installedData();
  const a = new Alert();
  a.title = "Choose game data";
  a.message = BUILD.personal
    ? "This personal build already contains your data files."
    : "The free Relay Station demo is built in.\n\nOwn Wolfenstein 3D (for example from Steam or GOG)? " +
      "Pick its data files: MAPHEAD, GAMEMAPS, VSWAP, AUDIOHED, AUDIOT, VGAHEAD, VGADICT and VGAGRAPH (.WL6). " +
      "They are copied to Files > Scriptable > Wolf3DScriptablePort/data and never leave this device.";
  const actions = [];
  a.addAction("Play the demo"); actions.push("demo");
  if (hasMaps(have)) { a.addAction("Play with my data files"); actions.push("custom"); }
  if (!BUILD.personal) { a.addAction("Import my data files..."); actions.push("pick"); }
  if (Object.keys(have).length) { a.addDestructiveAction("Remove my data files"); actions.push("remove"); }
  a.addCancelAction("Cancel");
  const i = await a.presentAlert();
  if (i < 0 || i >= actions.length) return false;
  const choice = actions[i];
  settings.askNext = false;
  if (choice === "demo") settings.data = "demo";
  if (choice === "custom") settings.data = "custom";
  if (choice === "remove") {
    try { fm.remove(dataDir); } catch (_) {}
    settings.data = "demo";
  }
  if (choice === "pick") settings.data = (await importFiles()) ? "custom" : "demo";
  try { writeAtomic(settingsPath, JSON.stringify(settings)); } catch (_) {}
  return true;
}

// ---- the page stored in this file's trailing comment ----------------------------
async function readPayload() {
  const BEGIN = "/*WOLF3DSP" + "-PAYLOAD-BEGIN\n", END = "\nWOLF3DSP" + "-PAYLOAD-END*/";
  const self = module.filename;
  let src = null, lastErr = null;
  const managers = [fm];
  try { managers.push(FileManager.iCloud()); } catch (_) {}
  for (const m of managers) {
    try {
      if (m.isFileStoredIniCloud(self) && !m.isFileDownloaded(self)) await m.downloadFileFromiCloud(self);
      src = m.readString(self);
      if (src) break;
    } catch (err) { lastErr = err; }
  }
  if (!src) throw new Error("could not read this script's own file (" + String(lastErr) + ")");
  const a = src.indexOf(BEGIN), b = src.lastIndexOf(END);
  if (a < 0 || b <= a) throw new Error("the game page is missing from this script. Re-import the .scriptable file.");
  let body = src.slice(a + BEGIN.length, b);
  src = null;
  // Reversible ASCII escaping: "~0" = "~", "~1" = "*" + "/", "~uXXXX" = UTF-16 unit.
  body = body.replace(/~(0|1|u[0-9a-f]{4})/g, (m, c) =>
    c === "0" ? "~" : c === "1" ? "*/" : String.fromCharCode(parseInt(c.slice(1), 16)));
  if (body.length !== BUILD.pageLength) throw new Error("the game page is damaged (length " + body.length + ", expected " + BUILD.pageLength + "). Re-import the .scriptable file.");
  return body;
}
function readStore() {
  const prefs = readJSON(fm.joinPath(dir, "prefs.json"));
  const slots = [];
  for (let i = 1; i <= SLOT_COUNT; i++) slots.push(readJSON(fm.joinPath(dir, "slot-" + i + ".json")));
  return (prefs || slots.some(Boolean)) ? {prefs: prefs || {}, slots} : null;
}
const SPLASH = '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">' +
  '<body style="margin:0;background:#1c1d14;color:#d9cfae;font:700 14px Courier New,monospace;letter-spacing:.12em;display:grid;place-items:center;height:100vh;text-align:center">' +
  '<div>WOLF3D SCRIPTABLE PORT<br><br><span id="m" style="font-size:11px;color:#8f8a70;letter-spacing:.04em">Opening the game page...</span></div>';

async function runApp() {
  ensureDir(dir);
  const settings = readJSON(settingsPath) || {};
  const qp = (args && args.queryParameters) || {};
  const wantChoice = !BUILD.personal && (settings.data === undefined || settings.askNext === true ||
    qp.data === "choose" || args.shortcutParameter === "choose");
  if (wantChoice && !(await chooseData(settings))) return;

  const page = new WebView();
  let tempFile = null, ticker = null, writing = null, saveError = null, stage = "showing the loading screen";

  async function pump(final) {
    const reply = await withTimeout(page.evaluateJavaScript(
      "window.PocketNative ? JSON.stringify({w: " + (final ? "window.PocketNative.flush()" : "window.PocketNative.takeWrite()") +
      ", c: window.PocketControl || null}) : null"), final ? 2500 : 4000);
    if (typeof reply !== "string" || reply === "__timeout__") return;
    let msg; try { msg = JSON.parse(reply); } catch (_) { return; }
    if (msg.c === "choose-data" && !settings.askNext) {
      settings.askNext = true; try { writeAtomic(settingsPath, JSON.stringify(settings)); } catch (_) {}
    }
    if (typeof msg.w !== "string") return;
    let rec; try { rec = JSON.parse(msg.w); } catch (_) { return; }
    const failed = [];
    for (const [name, text] of Object.entries(rec.files || {})) {
      if (!SAVE_NAME.test(name) || typeof text !== "string") continue;
      try { writeAtomic(fm.joinPath(dir, name), text); } catch (err) { failed.push(name); saveError = String(err); }
    }
    if (!failed.length) saveError = null;
    // A failed file is re-queued by the page and retried on the next tick.
    if (!final) await withTimeout(page.evaluateJavaScript(
      "window.PocketNative && window.PocketNative.writeResult(" + Number(rec.r) + "," + (failed.length === 0) + "," + JSON.stringify(failed) + ")"), 2000);
  }

  let shown = null;
  try {
    // Present first, so the player sees a loading screen while the big page is prepared.
    await page.loadHTML(SPLASH);
    shown = page.present(true);
    stage = "reading the game page";
    let html = await readPayload();
    const snapshot = JSON.stringify({native: true, store: readStore()}).replace(/</g, "\\u003c");
    const sentinel = '<script id="pocket-native-state" type="application/json">';
    html = html.replace(sentinel + "null", () => sentinel + snapshot);
    if (!BUILD.personal && settings.data === "custom") {
      stage = "loading your data files";
      const files = installedData();
      if (hasMaps(files)) {
        const blocks = Object.entries(files).map(([name, p]) =>
          '<script type="text/plain" data-user-file="' + name + '">' + Data.fromFile(p).toBase64String() + "</script>").join("\n");
        html = html.replace("<!--pocket-user-files-->", () => blocks);
      }
    }
    stage = "loading the game page";
    tempFile = fm.joinPath(fm.temporaryDirectory(), "wolf3d-scriptable-port-" + BUILD.version + ".html");
    try {
      fm.writeString(tempFile, html); html = null;
      await page.loadFile(tempFile);
    } catch (_) {
      if (html === null) html = fm.readString(tempFile);
      await page.loadHTML(html);
    }
    html = null;
    stage = "starting the game";
    // Launcher-side watchdog: report a page that never finishes booting.
    let ready = false;
    for (let i = 0; i < 60 && !ready; i++) {
      const r = await withTimeout(page.evaluateJavaScript("!!window.PocketReady"), 1500);
      ready = r === true;
      if (!ready) await sleepResolve(500);
    }
    if (!ready) {
      await withTimeout(page.evaluateJavaScript("(function(){var m=document.getElementById('bootMsg');if(m)m.textContent='The game did not start. ' + (window.PocketBootError||'Close this window and try again.');})()"), 1500);
    }
    try { ticker = Timer.schedule(700, true, () => { if (!writing) writing = pump(false).catch(() => {}).finally(() => { writing = null; }); }); } catch (_) {}
    await shown;
  } catch (err) {
    await say(APP_TITLE + " could not open", "Stopped while " + stage + ".\n\n" + String(err && err.message || err));
  } finally {
    if (ticker) ticker.invalidate();
    if (writing) await withTimeout(writing, 3000);
    try { await pump(true); } catch (err) { saveError = String(err); }
    if (saveError) await say("Progress may not be saved", "The last save could not be written to Files > Scriptable > Wolf3DScriptablePort: " + saveError);
    try { if (tempFile && fm.fileExists(tempFile)) fm.remove(tempFile); } catch (_) {}
  }
}

if (config.runsInWidget) {
  await runWidget();
} else if (!config.runsInApp) {
  // Siri, Shortcuts (without "Run in App") or the share sheet cannot show the game.
  await say(APP_TITLE, "Open Scriptable and run this script there to play.");
} else {
  await runApp();
}
Script.complete();
