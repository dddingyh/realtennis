// End-to-end test of the racket pose lab (Playwright, headless chromium, software WebGL).
//   host  : cartoon/racket.html?local=1
//   phone : cartoon/controller.html?room=..&local=1&sim=1   (synthetic IMU through the real recogniser, pose streaming, lift detector)
// Usage: node tests/racket_e2e.mjs [outDir]     env: PORT (default 8280; reuses a running server, otherwise starts one)
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv[2] || '/tmp/claude-0/s/149171968735/scratchpad/rlab';
mkdirSync(out, { recursive: true });
const PORT = Number(process.env.PORT || 8280), base = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let srv = null;
try { const r = await fetch(`${base}/cartoon/racket.html`); if (!r.ok) throw new Error(); console.log(`(reusing server on :${PORT})`); }
catch (e) { srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' }); await sleep(800); }
let failures = 0;
const check = (n, ok, info = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n} ${info}`); };
const idle = (page) => page.waitForFunction(() => window.__ctl.phoneSim && !window.__ctl.phoneSim.busy, null, { timeout: 8000 }).catch(() => {});
const poll = async (page, fn, arg, timeout = 8000) => { try { await page.waitForFunction(fn, arg, { timeout }); return true; } catch (e) { return false; } };

let browser;
try {
  browser = await chromium.launch();
  const errors = [];
  const watch = (page, tag) => { page.on('pageerror', (e) => errors.push(`${tag}: ${e}`)); page.on('console', (m) => { if (m.type() === 'error') errors.push(`${tag}: console ${m.text()}`); }); };
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 1 });
  const lab = await ctx.newPage(); watch(lab, 'lab');
  await lab.goto(`${base}/cartoon/racket.html?local=1`);
  await lab.waitForFunction(() => window.__lab && window.__lab.host.roomCode);
  const room = await lab.evaluate(() => window.__lab.host.roomCode);
  check('lab page loads, WebGL scene created', await lab.evaluate(() => !!window.__lab.scene));
  check('QR drawn', await poll(lab, () => { const c = document.getElementById('qr'); return c.width > 40; }, null, 4000));
  await lab.screenshot({ path: `${out}/01_waiting.png` });

  const phone = await ctx.newPage(); watch(phone, 'phone');
  await phone.setViewportSize({ width: 390, height: 844 });
  await phone.goto(`${base}/cartoon/controller.html?room=${room}&local=1&sim=1`);
  await phone.waitForFunction(() => window.__ctl);
  check('lab shows phone connected', await poll(lab, () => window.__lab.connected, null, 8000));
  await phone.click('#btn-start');
  await phone.waitForSelector('#s-hand:not([hidden])', { timeout: 5000 });
  await phone.click('#s-hand [data-hand="R"]');
  await phone.waitForSelector('#s-warm:not([hidden])', { timeout: 5000 });
  await phone.click('#btn-warm-skip');
  check('phone: pose streaming indicator visible', await poll(phone, () => !document.getElementById('posebar').hidden && window.__ctl.S.pose, null, 4000));
  check('lab receives pose packets', await poll(lab, () => window.__lab.track.count > 90, null, 6000), `(${await lab.evaluate(() => window.__lab.track.count)})`);
  const fps = await lab.evaluate(() => window.__lab.track.fps);
  check('pose rate roughly 60 Hz', fps >= 40 && fps <= 75, `(${fps}/s)`);
  const age = await lab.evaluate(() => window.__lab.track.ageEma);
  check('pose age (latency) small in local mode', age !== null && age < 150, `(${age && age.toFixed(0)} ms)`);

  // --- racket follows the phone: quaternion changes during a swing, and the trail has speed
  const q0 = await lab.evaluate(() => window.__lab.scene.racketQuat);
  await phone.evaluate(() => window.__ctl.swing({ shot: 'topspin', side: 'fh' }));
  let maxW = 0, qMoved = 0;
  for (let i = 0; i < 40; i++) { await sleep(50); const r = await lab.evaluate(() => ({ q: window.__lab.scene.racketQuat, w: window.__lab.track.last.wmag })); maxW = Math.max(maxW, r.w); qMoved = Math.max(qMoved, 2 * Math.acos(Math.min(1, Math.abs(r.q.reduce((a, x, k) => a + x * q0[k], 0)))) * 180 / Math.PI); if (i === 12) await lab.screenshot({ path: `${out}/02_swinging.png` }); }
  check('racket rotates with the phone during a swing', qMoved > 40, `(max ${qMoved.toFixed(0)} deg from rest, peak |w| ${maxW.toFixed(0)} deg/s)`);
  check('swing logged with type + side', await poll(lab, () => window.__lab.swings.length >= 1, null, 4000));
  await sleep(1500);
  await lab.screenshot({ path: `${out}/03_ghost.png` });
  check('ghost of the last swing is shown', await lab.evaluate(() => window.__lab.scene.ghostVisible));

  // --- each shot type through the real pipeline
  const got = [];
  for (const [shot, side] of [['flat', 'fh'], ['slice', 'bh'], ['lob', 'fh'], ['topspin', 'bh']]) {
    await idle(phone);
    const n0 = await lab.evaluate(() => window.__lab.swings.length);
    await phone.evaluate(([s, d]) => window.__ctl.swing({ shot: s, side: d }), [shot, side]);
    await poll(lab, (n) => window.__lab.swings.length > n, n0, 5000);
    const s = await lab.evaluate(() => { const a = window.__lab.swings; return a[a.length - 1]; });
    got.push(`${shot}/${side}->${s.shot}/${s.side}`);
    await sleep(300);
  }
  console.log('  detected:', got.join('  '));
  check('log rows rendered', (await lab.locator('#log-body tr').count()) >= 5);
  check('charts drawn (canvas has pixels)', await lab.evaluate(() => { const c = document.getElementById('ch-w'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n > 500; }));

  // --- lift -> toss counted, no swing generated
  await idle(phone); await sleep(1500);
  const sw0 = await lab.evaluate(() => window.__lab.swings.length), t0 = await lab.evaluate(() => window.__lab.counters.tosses);
  await phone.evaluate(() => window.__ctl.lift({ h: 0.35, dur: 0.45 }));
  check('phone lift -> btn toss reaches the lab', await poll(lab, (n) => window.__lab.counters.tosses > n, t0, 4000));
  await sleep(2500);
  check('the lift produced no swing', (await lab.evaluate(() => window.__lab.swings.length)) === sw0);

  // --- serve, Switch style: state says "your serve, ball not up" -> prompt + lift arms; toss tap; then the hit swing is never swallowed
  await lab.evaluate(() => window.__lab.host.send({ t: 'mode', pose: false }));
  check('pose off hides the phone indicator', await poll(phone, () => document.getElementById('posebar').hidden, null, 3000));
  await lab.evaluate(() => window.__lab.host.send({ t: 'state', phase: 'serving', youServe: true, tossUp: false, canServe: true, server: 0, pointText: '0-0', zone: 'base', paused: false }));
  check('serve prompt: 抬手抛球', await poll(phone, () => /抬手抛球/.test(document.getElementById('serve-prompt').textContent) && !document.getElementById('serve-prompt').hidden, null, 3000));
  check('lift detector armed only while the toss is accepted', await phone.evaluate(() => window.__ctl.gesture.tossArmed));
  await idle(phone); await sleep(1600);
  await phone.screenshot({ path: `${out}/08_phone_serve.png` });
  let tA = await lab.evaluate(() => window.__lab.counters.tosses);
  await phone.evaluate(() => window.__ctl.lift({ h: 0.35, dur: 0.45 }));
  check('serve: lifting the phone sends btn toss', await poll(lab, (n) => window.__lab.counters.tosses > n, tA, 4000));
  check('lift detector disarms after the toss', !(await phone.evaluate(() => window.__ctl.gesture.tossArmed)));
  await lab.evaluate(() => window.__lab.host.send({ t: 'state', phase: 'serving', youServe: true, tossUp: true, canServe: true, server: 0, pointText: '0-0', zone: 'base', paused: false }));
  check('after the toss: 球到最高点时挥拍', await poll(phone, () => /最高点/.test(document.getElementById('serve-prompt').textContent), null, 3000));
  await phone.screenshot({ path: `${out}/09_phone_toss_up.png` });
  const m0 = await lab.evaluate(() => window.__lab.counters.swingMsgs);
  await idle(phone); await phone.evaluate(() => window.__ctl.swing({ shot: 'flat', side: 'fh', speed: 1.3 }));
  check('hit swing after the toss reaches the host', await poll(lab, (n) => window.__lab.counters.swingMsgs > n, m0, 5000));
  await idle(phone); await sleep(1000);
  await lab.evaluate(() => window.__lab.host.send({ t: 'state', phase: 'serving', youServe: true, tossUp: false, canServe: true, server: 0, pointText: '15-0', zone: 'base', paused: false }));
  await sleep(1700);   // toss cooldown, then the big 抛球 tap area works too
  tA = await lab.evaluate(() => window.__lab.counters.tosses);
  await phone.click('#serve-prompt', { force: true });
  check('serve: tapping the big 抛球 area sends btn toss', await poll(lab, (n) => window.__lab.counters.tosses > n, tA, 3000));
  await lab.evaluate(() => window.__lab.host.send({ t: 'state', phase: 'rally', youServe: false, tossUp: false, canServe: false, server: 1, pointText: '15-0', zone: 'base', paused: false }));
  await lab.evaluate(() => window.__lab.host.send({ t: 'mode', pose: true }));
  await poll(phone, () => window.__ctl.S.pose, null, 3000);

  // --- recenter (host button + phone button)
  await lab.click('#btn-recenter'); await sleep(300);
  const h1 = await lab.evaluate(() => window.__lab.track.fix);
  check('host 重置方向 sets a yaw correction', Number.isFinite(h1));
  const c0 = await lab.evaluate(() => window.__lab.counters.recenters);
  await phone.screenshot({ path: `${out}/07_phone_play.png` });
  await phone.click('#btn-recenter');
  check('phone 重置方向 reaches the lab', await poll(lab, (n) => window.__lab.counters.recenters > n, c0, 3000));

  // --- accuracy test: do what the prompt says
  await lab.selectOption('#acc-rounds', '1');
  await lab.click('#acc-start');
  for (let i = 0; i < 6; i++) {
    const label = await lab.evaluate(() => document.getElementById('prompt-main').textContent);
    const map = { 上旋: ['topspin', 'fh'], 平击: ['flat', 'fh'], 切削: ['slice', 'fh'], 挑高: ['lob', 'fh'], 正手: ['topspin', 'fh'], 反手: ['flat', 'bh'] };
    const key = Object.keys(map).find((k) => label.includes(k));
    if (!key) { check('prompt text', false, label); break; }
    await idle(phone);
    const n0 = await lab.evaluate(() => window.__lab.test.items.length);
    await phone.evaluate(([s, d]) => window.__ctl.swing({ shot: s, side: d }), map[key]);
    await poll(lab, (n) => window.__lab.test.items.length > n, n0, 6000);
    await sleep(1200);
  }
  const sum = await lab.evaluate(() => window.__lab.test.summary());
  console.log('  accuracy summary', JSON.stringify(sum));
  check('accuracy test recorded 6 results and finished', sum.total === 6 && (await lab.evaluate(() => window.__lab.test.finished)));
  check('accuracy test: shot accuracy >= 50% on the synthetic swings', sum.shotAcc >= 0.5, `(${sum.shotOk}/${sum.shotN})`);
  check('confusion table rendered', (await lab.locator('#acc-tables table').count()) === 2);
  const json = await lab.evaluate(() => JSON.stringify(window.__lab.testJson()));
  const parsed = JSON.parse(json);
  check('result JSON has items + confusion', parsed.items.length === 6 && !!parsed.confusion.shots.topspin && parsed.kind === 'racket-lab-accuracy');
  await lab.screenshot({ path: `${out}/04_accuracy.png`, fullPage: true });
  await lab.click('#cams [data-cam="side"]'); await sleep(900);
  await phone.evaluate(() => window.__ctl.swing({ shot: 'flat', side: 'fh' })); await sleep(900);
  await lab.screenshot({ path: `${out}/05_side.png` });
  await lab.click('#cams [data-cam="top"]'); await sleep(900);
  await lab.screenshot({ path: `${out}/06_top.png` });
  await phone.screenshot({ path: `${out}/07_phone.png` });

  check('no page errors', errors.length === 0, errors.slice(0, 4).join(' | '));
} catch (e) { failures++; console.log('FAIL  exception', e && e.stack || e); }
finally { if (browser) await browser.close(); if (srv) srv.kill(); }
console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED'); process.exit(failures ? 1 : 0);
