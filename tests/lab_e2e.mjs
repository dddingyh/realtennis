// Lab with the real phone page (synthetic IMU -> real recogniser -> BroadcastChannel -> RemoteAdapter -> engine): calibration, direction drill, rally.
// Usage: node tests/lab_e2e.mjs [outDir]
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), out = process.argv[2] || '/tmp/lab_e2e'; mkdirSync(out, { recursive: true });
const PORT = 8241, base = `http://127.0.0.1:${PORT}`, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' }); await sleep(800);
let failures = 0; const check = (n, ok, i = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n} ${i}`); };
const SW = { shot: 'topspin', sloppy: 0, chain: true, prepS: 0.45, chainMaxDps: 480 };      // a short, brisk backswing: the ball only flies ~1.6 s, a leisurely one could never be early
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } }), errors = [];
  const watch = (p, t) => { p.on('pageerror', (e) => errors.push(`${t}: ${e}`)); p.on('console', (m) => { if (m.type() === 'error') errors.push(`${t}: ${m.text()}`); }); };
  const lab = await ctx.newPage(); watch(lab, 'lab');
  await lab.goto(`${base}/cartoon/lab.html?local=1&mode=drill&phone=1`);
  await lab.waitForFunction(() => window.__lab && window.__lab.host && window.__lab.host.roomCode);
  await lab.evaluate(() => { window.__lab.startDrill('calib'); });
  check('calibration refuses to start without a phone', await lab.evaluate(() => !window.__lab.drill.active));
  const room = await lab.evaluate(() => window.__lab.host.roomCode);
  const ph = await ctx.newPage(); watch(ph, 'phone'); await ph.setViewportSize({ width: 390, height: 844 });
  await ph.goto(`${base}/cartoon/controller.html?room=${room}&local=1&sim=1`);
  await ph.waitForFunction(() => document.getElementById('conn-text').textContent.includes('已连接'));
  await ph.click('#btn-start'); await ph.click('#s-hand [data-hand="R"]'); await ph.click('#btn-warm-go'); await ph.waitForSelector('#s-play:not([hidden])');
  await lab.bringToFront(); await sleep(500);
  // how long from "start swinging" to the arrival of the message?
  // (the brisk backswing is itself reported as a swing: the LAST message of a movement is the stroke)
  const idle = () => ph.waitForFunction(() => !window.__ctl.phoneSim.busy, null, { timeout: 8000 });
  await lab.evaluate(() => { const r = window.__lab.remote, h = r._swing.bind(r); window.__at = []; r._swing = (m) => { window.__at.push(Date.now()); (window.__age = window.__age || []).push(m.ageMs); h(m); }; });
  const lead = []; let msgs = 0;
  for (let k = 0; k < 4; k++) { await idle(); await sleep(450); await lab.evaluate(() => { window.__at.length = 0; }); const t0 = Date.now(); await ph.evaluate((o) => window.__ctl.swing(o), SW); await idle(); const at = await lab.evaluate(() => window.__at); msgs += at.length; lead.push(at.length ? at[at.length - 1] - t0 : NaN); }
  check('every movement reached the lab', lead.every(Number.isFinite)); lead.sort((a, b) => a - b); const L = 0.5 * (lead[1] + lead[2]); console.log('      movement start -> stroke message:', lead.join(', '), `ms (${msgs} messages for 4 movements)`);
  /** Plays until the drill ends. yawOf(want) = where the racket points at contact (forehand: + = further left), natural = this person's rhythm relative to the engine's raw ideal (real ms). */
  const play = async (natural, yawOf) => {
    let key = -1; const t0 = Date.now();
    while (Date.now() - t0 < 200000) {
      const s = await lab.evaluate(() => { const l = window.__lab, p = l.sim.P[0], h = l.sim.state.hint; const c = l.drill.cue(); return { on: l.drill.active, fed: l.drill.fed, cur: !!l.drill.cur, cIn: p.plan && !p.plan.swing && h.contactIn != null ? h.contactIn * 1000 - p.biasMs : null, when: c && c.when, want: c && c.want }; });
      if (!s.on) return true;
      if (s.cur && s.cIn !== null && s.fed !== key && s.cIn + natural <= L) { key = s.fed; await ph.evaluate((o) => window.__ctl.swing(o), { ...SW, contactYaw: yawOf(s.want) }); }
      await sleep(6);
    }
    return false;
  };
  await lab.evaluate(() => { window.__lab.startDrill('calib'); window.__lab.drill.count = 7; }); await sleep(400); await lab.screenshot({ path: `${out}/1-calib.png` });
  const NAT = 230; check('calibration runs to the end', await play(NAT, () => 0));
  const r1 = await lab.evaluate(() => ({ ...window.__lab.drill.result, shots: window.__lab.drill.result.shots.map((s) => [s.timing, s.whiff]) })); console.log('      ', JSON.stringify(r1));
  const age = await lab.evaluate(() => { const a = window.__age.slice().sort((x, y) => x - y); return a[a.length >> 1]; });
  check('rhythm measured = arrival offset minus the reported message age (within 60 ms)', r1.ok && Math.abs(r1.biasMs - (NAT - age)) < 60, `${r1.biasMs} vs ${(NAT - age).toFixed(0)} ms`);
  check('rhythm stored for the next session', await lab.evaluate(() => JSON.parse(localStorage.getItem('realtennis.rhythm2')).calibrated === true));
  await lab.screenshot({ path: `${out}/2-calib-done.png` });
  await lab.evaluate(() => { window.__lab.startDrill('aim'); window.__lab.drill.count = 12; });
  check('a new sim starts from the stored rhythm', await lab.evaluate(() => Math.abs(window.__lab.sim.P[0].biasMs - JSON.parse(localStorage.getItem('realtennis.rhythm2')).ms) < 2));
  setTimeout(() => lab.screenshot({ path: `${out}/3-aim.png` }).catch(() => {}), 6500);
  check('direction drill runs to the end', await play(NAT, (w) => (w === 'L' ? 25 : w === 'R' ? -25 : 0)));
  const r2 = await lab.evaluate(() => { const r = { ...window.__lab.drill.result }; r.log = r.shots[1].log; r.bytes = JSON.stringify(window.__lab.drill.result).length; r.tr = window.__lab.tracker.x; r.shots = r.shots.map((s) => `${s.want}:${s.x}(${s.dirX})`).join(' '); return r; }); console.log('      ', JSON.stringify(r2));
  check('swing-direction drill: in >= 85%, right side >= 85%', r2.mode === 'swing' && r2.inPct >= 85 && r2.sidePct >= 85, `${r2.inPct}% / ${r2.sidePct}%`);
  await sleep(300); await lab.screenshot({ path: `${out}/4-aim-done.png` });
  check('every ball carries the phone log', await lab.evaluate(() => window.__lab.drill.result.shots.every((s) => s.log.some((m) => m[0] === 's' && Number.isFinite(m[7])))));
  // the other lab modes still work
  for (const m of ['machine', 'demo', 'rally']) { await lab.evaluate((m) => window.__lab.setMode(m), m); await sleep(2000); }
  await lab.screenshot({ path: `${out}/5-rally.png` });
  // the game
  const g = await ctx.newPage(); watch(g, 'game'); await g.goto(`${base}/cartoon/index.html`); await sleep(3500); await g.screenshot({ path: `${out}/6-game.png` });
  check('no page errors', errors.length === 0, errors.slice(0, 5).join(' | '));
} finally { await browser.close(); srv.kill(); }
console.log(failures ? `${failures} FAILED` : 'ALL PASSED'); process.exit(failures ? 1 : 0);
