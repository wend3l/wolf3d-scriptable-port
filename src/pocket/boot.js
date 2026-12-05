// Wolf3D Scriptable Port boot. Copyright (C) 2026 Wolf3D Scriptable Port contributors. GPL-2.0-or-later.
(async () => {
  const msg = t => { const m = document.getElementById('bootMsg'); if (m) m.textContent = t; };
  let dataError = null;
  try {
    const files = PocketData.injected();
    if (files) {
      msg('Converting your game data...');
      classic = await PocketData.build(files, t => msg(t + '...'));
    }
  } catch (e) { classic = null; dataError = String(e && e.message || e); }
  try {
    Pocket.boot(); DosUI.boot();
    let native = null;
    try { native = JSON.parse(document.getElementById('pocket-native-state').textContent); } catch (_) {}
    if (native && native.native) DosUI.restoreStore(native.store || null);
    window.PocketNative = {
      takeWrite: () => DosUI.takeWrite(),
      writeResult: (r, ok, failed) => DosUI.writeResult(r, ok, failed),
      flush: () => { try { document.dispatchEvent(new Event('visibilitychange')); } catch (_) {} return DosUI.takeWrite(); },
    };
    window.PocketReady = true;
    document.getElementById('bootSplash').remove();
    if (dataError) Pocket.toast('Could not read your files: ' + dataError);
    else if (classic) Pocket.toast('Your game data is loaded');
  } catch (e) {
    window.PocketBootError = String(e && e.message || e);
    msg('Could not start: ' + window.PocketBootError);
  }
})();
