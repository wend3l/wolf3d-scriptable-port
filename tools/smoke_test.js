#!/usr/bin/env node
// Headless smoke test: boots the assembled page in Chrome, plays the demo and takes screenshots.
//   npm i puppeteer-core   (once), then:
//   CHROME=/usr/bin/google-chrome node tools/smoke_test.js release/wolf3d-scriptable-port.page.html docs/previews
// PREFIX=name- prefixes the screenshot names. EXPECT_DATA=1 requires user data to have loaded.
const path = require('path'), fs = require('fs'), puppeteer = require('puppeteer-core');
const file = process.argv[2] || 'release/wolf3d-scriptable-port.page.html';
const outDir = process.argv[3] || 'docs/previews';
const prefix = process.env.PREFIX || '';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  fs.mkdirSync(outDir, {recursive: true});
  const browser = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--allow-file-access-from-files']});
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  const portrait = {width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true};
  const landscape = {width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true};
  await page.setViewport(portrait);
  const shot = n => page.screenshot({path: path.join(outDir, prefix + n + '.png')});
  const t0 = Date.now();
  await page.goto('file://' + path.resolve(file), {waitUntil: 'domcontentloaded', timeout: 120000});
  if (!prefix) await shot('boot-loading');
  await page.waitForFunction('window.PocketReady===true', {timeout: 60000});
  const result = {bootMs: Date.now() - t0};
  await sleep(800);
  result.data = await page.evaluate(() => classic ? {edition: classic.edition, walls: Object.keys(classic.walls).length,
    sprites: Object.keys(classic.sprites).length, sfx: Object.keys(classic.sfx).length, music: Object.keys(classic.music).length,
    vga: Object.keys(classic.vga || {}).filter(k => classic.vga[k]).length} : null);
  await shot('title-portrait');
  // Start the demo (or the first floor of the player's data) through the UI.
  await page.evaluate(() => { const s = Pocket.status(); if (s.classic) Pocket.launch('classic', 0); else Pocket.launch('demo'); });
  await page.waitForFunction('Pocket.inspect() && Pocket.inspect().playing', {timeout: 20000});
  const before = await page.evaluate(() => Pocket.inspect());
  const hold = async (sel, ms) => {
    const el = await page.$(sel); const b = await el.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await sleep(ms); await page.mouse.up();
  };
  await page.evaluate(() => { Wolf.Input.setTouchKey('UP', true); });
  await sleep(1200);
  await page.evaluate(() => { Wolf.Input.setTouchKey('UP', false); });
  // Hold FIRE on the skin and screenshot while it is pressed.
  const fire = await page.$('.skin-key[data-manickey=a]');
  if (fire) {
    const b = await fire.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await sleep(350);
    result.firePressed = await page.evaluate(() => document.querySelector('.skin-key[data-manickey=a]').classList.contains('held'));
    await shot('gameplay-portrait-pressed');
    await page.mouse.up();
  } else await shot('gameplay-portrait-pressed');
  await sleep(400);
  const after = await page.evaluate(() => Pocket.inspect());
  result.moved = Math.hypot(after.x - before.x, after.y - before.y) > 0;
  result.ammoUsed = before.ammo - after.ammo;
  result.mode = after.mode;
  await page.setViewport(landscape); await sleep(1200);
  await shot('gameplay-landscape');
  await page.evaluate(() => DosUI.open()); await sleep(500);
  await shot('options-landscape');
  await page.setViewport(portrait); await sleep(900);
  await shot('options-portrait');
  await page.evaluate(() => { const b = [...document.querySelectorAll('#dosItems button')].find(x => x.textContent.includes('Game data')); b && b.click(); });
  await sleep(400);
  await shot('options-game-data');
  result.control = await page.evaluate(() => { const b = [...document.querySelectorAll('#dosItems button')].find(x => x.textContent.includes('next launch')); b && b.click(); return window.PocketControl || null; });
  await page.evaluate(() => DosUI.control('back'));
  await page.evaluate(() => DosUI.setSkin('dos')); await sleep(600);
  await shot('plain-layout-portrait');
  await page.evaluate(() => DosUI.setSkin('field')); await sleep(300);
  result.errors = errors.slice(-10);
  console.log(JSON.stringify(result, null, 1));
  await browser.close();
  const ok = result.moved && !errors.length && (!process.env.EXPECT_DATA || result.data);
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
