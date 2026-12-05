#!/usr/bin/env node
// Runs the launcher from a built .scriptable under a minimal mock of the
// Scriptable API, so its file handling can be tested off-device.
//   node tools/launcher_harness.js <file.scriptable> <workdir> [app|widget|shortcut] [alertChoices] [pickedFiles...]
// alertChoices is a comma list answered in order (e.g. "2,0": "Import my data files...", then "Done").
// The HTML handed to WebView.loadFile is copied to <workdir>/loaded.html. The mock page
// answers one save request, so the per-slot save files can be checked too.
const fs = require('fs'), path = require('path');
const [, , scriptable, work, mode = 'app', choices = '0', ...picked] = process.argv;
const docs = path.join(work, 'docs'), tmp = path.join(work, 'tmp');
fs.mkdirSync(docs, {recursive: true}); fs.mkdirSync(tmp, {recursive: true});
const doc = JSON.parse(fs.readFileSync(scriptable, 'utf8'));
const selfPath = path.join(work, doc.name + '.js');
fs.writeFileSync(selfPath, doc.script);
const log = (...a) => console.log('[harness]', ...a);
const answers = choices.split(',').map(Number);
class Data {
  constructor(buf) { this.buf = buf; }
  static fromFile(p) { return new Data(fs.readFileSync(p)); }
  toBase64String() { return this.buf.toString('base64'); }
}
const FM = {
  documentsDirectory: () => docs, temporaryDirectory: () => tmp,
  joinPath: (a, b) => path.join(a, b), fileExists: p => fs.existsSync(p),
  createDirectory: p => fs.mkdirSync(p, {recursive: true}), listContents: p => fs.readdirSync(p),
  fileName: (p, ext) => ext ? path.basename(p) : path.basename(p, path.extname(p)),
  readString: p => fs.readFileSync(p, 'utf8'), writeString: (p, s) => fs.writeFileSync(p, s),
  read: p => new Data(fs.readFileSync(p)), write: (p, d) => fs.writeFileSync(p, d.buf),
  move: (a, b) => fs.renameSync(a, b),
  remove: p => fs.rmSync(p, {force: true, recursive: true}), isFileStoredIniCloud: () => false, isFileDownloaded: () => true,
  modificationDate: p => fs.statSync(p).mtime,
};
let saveServed = false;
const g = {
  FileManager: {local: () => FM, iCloud: () => { throw new Error('no iCloud in harness'); }},
  Data,
  module: {filename: selfPath, exports: {}},
  config: {runsInWidget: mode === 'widget', runsInApp: mode === 'app'},
  args: {queryParameters: {}, shortcutParameter: null},
  Script: {complete: () => log('Script.complete()'), setWidget: w => log('Script.setWidget', JSON.stringify(w.items), 'url=' + w.url), name: () => doc.name},
  Timer: {schedule: (ms, rep, cb) => { const t = rep ? setInterval(cb, ms) : setTimeout(cb, ms); return {invalidate: () => clearInterval(t)}; }},
  Alert: class { constructor() { this.actions = []; } addAction(a) { this.actions.push(a); } addDestructiveAction(a) { this.actions.push(a); }
    addCancelAction(a) { this.cancel = a; }
    async presentAlert() { const c = answers.length ? answers.shift() : 0; log('Alert:', this.title, '|', this.actions.join(' / '), '| ->', this.actions[c] || 'cancel'); if (this.message) log('   ', this.message.replace(/\n+/g, ' ')); return c; } },
  DocumentPicker: {open: async () => { const p = picked.splice(0); log('DocumentPicker.open ->', p.map(x => path.basename(x)).join(', ') || '(cancelled)'); return p; }},
  WebView: class {
    async loadFile(p) { fs.copyFileSync(p, path.join(work, 'loaded.html')); log('WebView.loadFile', fs.statSync(p).size, 'bytes'); }
    async loadHTML(h) { log('WebView.loadHTML', h.length, 'chars'); }
    present() { log('WebView.present (first)'); return new Promise(r => setTimeout(r, 2500)); }
    async evaluateJavaScript(js) {
      if (js.includes('PocketReady')) return true;
      if (js.includes('takeWrite') && !saveServed) { saveServed = true;
        return JSON.stringify({w: JSON.stringify({r: 1, files: {'prefs.json': '{"prefs":{"skin":"field"},"scores":[]}', 'slot-3.json': '{"mode":"classic","floor":0}', '../evil.json': 'x'}}), c: null}); }
      return null;
    } },
  ListWidget: class { constructor() { this.items = []; } addText(t) { this.items.push(t); return {}; } addSpacer() {} },
  Color: class { constructor(c) { this.c = c; } },
  Font: {boldMonospacedSystemFont: () => ({}), mediumMonospacedSystemFont: () => ({}), systemFont: () => ({})},
  URLScheme: {forRunningScript: () => 'scriptable:///run/' + encodeURIComponent(doc.name)},
};
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
new AsyncFunction(...Object.keys(g), doc.script)(...Object.values(g)).then(() => {
  const d = path.join(docs, 'Wolf3DScriptablePort');
  const list = p => fs.existsSync(p) ? fs.readdirSync(p).sort().join(', ') : '(none)';
  log('Wolf3DScriptablePort/ =', list(d));
  log('Wolf3DScriptablePort/data/ =', list(path.join(d, 'data')));
  const loaded = path.join(work, 'loaded.html');
  if (fs.existsSync(loaded)) log('user data blocks in page:', (fs.readFileSync(loaded, 'utf8').match(/data-user-file="/g) || []).length);
  log('temp files left:', fs.readdirSync(tmp).length);
}).catch(e => { console.error('launcher threw:', e); process.exit(1); });
