// Wolf3D Scriptable Port: runtime reader for Wolfenstein 3D data files the player owns.
// Copyright (C) 2026 Wolf3D Scriptable Port contributors. GPL-2.0-or-later.
//
// Nothing from the retail game ships with this project. When the player loads
// their own MAPHEAD / GAMEMAPS / VSWAP / AUDIOHED / AUDIOT / VGAHEAD / VGADICT /
// VGAGRAPH files (.WL6), this module converts them on the device into the
// in-memory `classic` object the UI expects. Format knowledge and the chunk
// numbers below come from GPL-2.0-or-later sources only: id Software's
// Wolf3D-iOS release (wolfextractor: wolf_def.h, wolf_pm.c, wolf_gfx.c,
// wolf_aud.c, wolf_map.c, wolf_pal.c by Michael Liebscher). See NOTICE.md.
window.PocketData = (() => {
  'use strict';
  // Palette and per-floor ceiling colour indices: wolf_pal.c / wolf_map.c (GPL).
  const PAL = window.PocketPalette;
  const CEILING_WL6 = window.PocketCeiling;
  const FLOOR_INDEX = 0x19;
  // VGAGRAPH chunk numbers (wolf_def.h, GPL): WL6 and WL1 editions.
  const PICS = {
    WL6: {status: 86, title: 87, credits: 89, options: 10, cursor: 11, loading: 134,
      digits: [98, 99, 100, 101, 102, 103, 104, 105, 106, 107, 108], weapons: [91, 92, 93, 94],
      keys: [95, 96, 97], episodes: [30, 31, 32, 33, 34, 35], faces: [109, 112, 115, 118, 121, 124, 127, 130]},
    WL1: {status: 98, title: 99, credits: 101, options: 22, cursor: 23, loading: 146,
      digits: [110, 111, 112, 113, 114, 115, 116, 117, 118, 119, 120], weapons: [103, 104, 105, 106],
      keys: [107, 108, 109], episodes: [42], faces: [121, 124, 127, 130, 133, 136, 139, 142]},
  };
  const STARTMUSIC = 261; // wolf_aud.c: WL6_STARTMUSIC - 1
  const rgb = i => [PAL[i * 3], PAL[i * 3 + 1], PAL[i * 3 + 2]].map(v => Math.round(v * 255 / 63));
  const u16 = (d, o) => d[o] | (d[o + 1] << 8);
  const s16 = (d, o) => (u16(d, o) << 16) >> 16;
  const u32 = (d, o) => (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0;
  const b64 = a => { let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); };
  const tick = () => new Promise(r => setTimeout(r, 0));

  function toPNG(w, h, pixels /* Int16Array of palette indices, -1 = transparent */) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d'), img = ctx.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      const p = pixels[i]; if (p < 0) continue;
      const [r, g, b] = rgb(p); img.data.set([r, g, b, 255], i * 4);
    }
    ctx.putImageData(img, 0, 0);
    return c.toDataURL('image/png');
  }

  // ---- VSWAP: walls (64x64, column-major), sprites (compiled posts), digitized sounds
  function readVSWAP(d) {
    const chunks = u16(d, 0), spriteStart = u16(d, 2), soundStart = u16(d, 4);
    if (!chunks || spriteStart > chunks || soundStart > chunks || 6 + chunks * 6 > d.length) throw Error('VSWAP header is not valid');
    const off = i => u32(d, 6 + i * 4), len = i => u16(d, 6 + chunks * 4 + i * 2);
    const chunk = i => d.subarray(off(i), off(i) + len(i));
    return {chunks, spriteStart, soundStart, off, len, chunk};
  }
  function wallPNG(c) {
    const px = new Int16Array(4096).fill(-1);
    for (let x = 0; x < 64; x++) for (let y = 0; y < 64; y++) { const i = x * 64 + y; if (i < c.length) px[y * 64 + x] = c[i]; }
    return toPNG(64, 64, px);
  }
  function spritePNG(c) {
    const px = new Int16Array(4096).fill(-1);
    if (c.length < 4) return toPNG(64, 64, px);
    const left = u16(c, 0), right = u16(c, 2);
    for (let x = left; x <= right && x < 64; x++) {
      let cmd = u16(c, 4 + (x - left) * 2);
      for (let guard = 0; guard < 64 && cmd + 6 <= c.length; guard++) {
        const end = u16(c, cmd) >> 1; if (!end) break;
        const top = s16(c, cmd + 2), start = u16(c, cmd + 4) >> 1;
        for (let y = start; y < end && y < 64; y++) { const src = top + y; if (src >= 0 && src < c.length) px[y * 64 + x] = c[src]; }
        cmd += 6;
      }
    }
    return toPNG(64, 64, px);
  }
  function sounds(v, d) {
    const info = v.chunk(v.chunks - 1), out = {};
    const n = Math.floor(info.length / 4);
    for (let i = 0; i < n; i++) {
      const page = u16(info, i * 4), length = u16(info, i * 4 + 2);
      if (v.soundStart + page >= v.chunks - 1 || !length) continue;
      const buf = new Uint8Array(length); let got = 0;
      for (let p = v.soundStart + page; got < length && p < v.chunks - 1; p++) {
        const c = v.chunk(p); const take = Math.min(c.length, length - got);
        buf.set(c.subarray(0, take), got); got += take;
      }
      out[i] = b64(buf.subarray(0, got));
    }
    return out;
  }

  // ---- AUDIOT: AdLib music (IMF register/value/delay records)
  function music(head, data) {
    const out = {};
    const n = Math.floor(head.length / 4) - 1;
    for (let i = STARTMUSIC; i < n; i++) {
      const a = u32(head, i * 4), b = u32(head, i * 4 + 4);
      if (b <= a + 2 || b > data.length) continue;
      const c = data.subarray(a, b), size = u16(c, 0);
      const body = c.subarray(2, 2 + Math.min(size, c.length - 2));
      out[i - STARTMUSIC] = b64(body.subarray(0, body.length & ~3));
    }
    return out;
  }

  // ---- VGAGRAPH: Huffman-compressed planar pictures
  function vga(head, dict, graph, edition) {
    const nodes = []; for (let i = 0; i < 255; i++) nodes.push([u16(dict, i * 4), u16(dict, i * 4 + 2)]);
    const n = Math.floor(head.length / 3), offs = [];
    for (let i = 0; i < n; i++) { const o = head[i * 3] | (head[i * 3 + 1] << 8) | (head[i * 3 + 2] << 16); offs.push(o === 0xffffff ? -1 : o); }
    function expand(i) {
      const pos = offs[i]; if (pos < 0) return null;
      let next = -1; for (let j = i + 1; j < n; j++) if (offs[j] >= 0) { next = offs[j]; break; }
      const src = graph.subarray(pos + 4, next < 0 ? graph.length : next), size = u32(graph, pos);
      if (size > 1 << 20) throw Error('VGAGRAPH chunk too large');
      const out = new Uint8Array(size); let o = 0, node = 254;
      for (let k = 0; k < src.length && o < size; k++) {
        let byte = src[k];
        for (let bit = 0; bit < 8 && o < size; bit++) {
          const v = nodes[node][byte & 1]; byte >>= 1;
          if (v < 256) { out[o++] = v; node = 254; } else node = v - 256;
        }
      }
      return out;
    }
    const table = expand(0), sizes = [];
    for (let i = 0; i + 3 < table.length; i += 4) sizes.push([u16(table, i), u16(table, i + 2)]);
    const map = PICS[edition], startPics = 3;
    function pic(chunkNo) {
      const sz = sizes[chunkNo - startPics]; if (!sz) return null;
      const [w, h] = sz; const d = expand(chunkNo); if (!d || !w || !h || w > 320 || h > 200) return null;
      const q = w >> 2, plane = q * h, px = new Int16Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px[y * w + x] = d[(x & 3) * plane + y * q + (x >> 2)];
      return toPNG(w, h, px);
    }
    const res = {};
    for (const [k, v] of Object.entries(map)) res[k] = Array.isArray(v) ? v.map(pic) : pic(v);
    return res;
  }

  function edition(files) {
    const names = Object.keys(files);
    return names.some(n => /\.WL1$/i.test(n)) ? 'WL1' : 'WL6';
  }
  function find(files, base) {
    const k = Object.keys(files).find(n => n.toUpperCase().replace(/\.WL[16]$/, '') === base);
    return k ? files[k] : null;
  }

  // files: {"MAPHEAD.WL6": Uint8Array, ...}. Returns the `classic` object.
  async function build(files, progress = () => {}) {
    const ed = edition(files);
    const maphead = find(files, 'MAPHEAD'), gamemaps = find(files, 'GAMEMAPS');
    if (!maphead || !gamemaps) throw Error('MAPHEAD and GAMEMAPS are required');
    const classic = {edition: ed, maphead: b64(maphead), gamemaps: b64(gamemaps), walls: {}, sprites: {}, sfx: {}, music: {},
      musicFormat: 'imf', opl: window.PocketOPL || null, vga: {}, ceiling: [], floor: rgb(FLOOR_INDEX)};
    for (let i = 0; i < 60; i++) classic.ceiling.push(rgb((CEILING_WL6[i] ?? CEILING_WL6[0]) & 0xff));
    const vs = find(files, 'VSWAP');
    if (vs) {
      progress('Reading walls');
      const v = readVSWAP(vs);
      for (let i = 0; i < v.spriteStart; i++) { if (v.len(i)) classic.walls[i] = wallPNG(v.chunk(i)); if (!(i & 15)) await tick(); }
      const names = Object.entries(Wolf).filter(([k, x]) => /^(SPR_|MACHINEGUNATK)/.test(k) && Number.isInteger(x));
      const byValue = {}; for (const [k, x] of names) if (!(x in byValue)) byValue[x] = k;
      const count = v.soundStart - v.spriteStart;
      // Sprite numbering matches the engine only for the full 436-sprite WL6 set.
      if (ed === 'WL6' && count === 436) {
        progress('Reading sprites');
        for (let k = 0; k < count; k++) { const nm = byValue[k]; if (nm && v.len(v.spriteStart + k)) classic.sprites[nm] = spritePNG(v.chunk(v.spriteStart + k)); if (!(k & 15)) await tick(); }
      }
      progress('Reading sounds');
      classic.sfx = sounds(v, vs);
    }
    const ah = find(files, 'AUDIOHED'), at = find(files, 'AUDIOT');
    if (ah && at) { progress('Reading music'); classic.music = music(ah, at); }
    const vh = find(files, 'VGAHEAD'), vd = find(files, 'VGADICT'), vg = find(files, 'VGAGRAPH');
    if (vh && vd && vg) { progress('Reading pictures'); try { classic.vga = vga(vh, vd, vg, ed); } catch (e) { classic.vga = {}; } }
    return classic;
  }
  // Read files the launcher injected as <script type="text/plain" data-name=...> blocks.
  function injected() {
    const els = document.querySelectorAll('script[data-user-file]');
    if (!els.length) return null;
    const files = {};
    for (const el of els) {
      const t = el.textContent.trim(); const bin = atob(t), a = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
      files[el.dataset.userFile] = a; el.textContent = '';
    }
    return files;
  }
  return {build, injected, PICS};
})();
