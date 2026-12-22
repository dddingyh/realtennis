// Recording the player's own strokes in the browser: lab + phone page, realistic strokes through the real recogniser. ~90 s.
// Usage: node tests/teach_e2e.mjs [outDir]
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), out = process.argv[2] || '/tmp/teach_e2e'; mkdirSync(out, { recursive: true });
const PORT = 8243, base = `http://127.0.0.1:${PORT}`, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' }); await sleep(800);
let failures = 0; const check = (n, ok, i = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n} ${i}`); };
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } }), errors = [];
  const watch = (p, t) => { p.on('pageerror', (e) => errors.push(`${t}: ${e}`)); p.on('console', (m) => { if (m.type() === 'error') errors.push(`${t}: ${m.text()}`); }); };
  const lab = await ctx.newPage(); watch(lab, 'lab'); await lab.goto(`${base}/cartoon/lab.html?local=1&mode=drill&phone=1`);
  await lab.waitForFunction(() => window.__lab && window.__lab.host && window.__lab.host.roomCode);
  const room = await lab.evaluate(() => window.__lab.host.roomCode), ph = await ctx.newPage(); watch(ph, 'phone'); await ph.setViewportSize({ width: 390, height: 844 });
  await ph.goto(`${base}/cartoon/controller.html?room=${room}&local=1&sim=1`); await ph.waitForFunction(() => document.getElementById('conn-text').textContent.includes('已连接'));
  await ph.click('#btn-start'); await ph.click('#s-hand [data-hand="R"]'); await ph.click('#btn-warm-go'); await ph.waitForSelector('#s-play:not([hidden])'); await lab.bringToFront();
  const strokes = (list, seed) => ph.evaluate(async ([base, list, seed]) => { const { makeStroke } = await import(base + '/tests/real_strokes.mjs'), { record } = await import(base + '/tests/real_motion.mjs'); const { samples } = record(list.map((x, k) => makeStroke({ ...x, seed: seed + k, style: { drop: 0.5 } })), { seed, gapS: 0.35 }); window.__ctl.play(samples); return samples[samples.length - 1].t; }, [base, list, seed]);
  await lab.click('#btnTeach'); await lab.evaluate(() => { window.__lab.teach.times = 3; });
  const lessons = await lab.evaluate(async () => (await import('./src/lab/teach.js')).LESSONS);
  const len = await strokes(lessons.flatMap((l) => Array(3).fill({ shot: l.shot, side: l.side })), 400);
  await sleep(13000); await lab.screenshot({ path: `${out}/1-teach.png` });
  await lab.waitForFunction(() => !window.__lab.teach.active, null, { timeout: len + 8000 });
  const r = await lab.evaluate(() => { const t = { ...window.__lab.teachReport }; t.bytes = JSON.stringify(t).length; delete t.samples; return t; }); console.log('      ', JSON.stringify(r));
  check('21 strokes recorded, forehand / backhand right', r.n === 21 && r.side >= 95, `${r.n}, ${r.side}%`); check('self-test of the personal model >= 85%', Math.max(r.own, r.rule) >= 85, `${r.own}% (rules ${r.rule}%)`);
  check('recordings are stored and in use', await lab.evaluate(() => JSON.parse(localStorage.getItem('realtennis.strokes')).length === 21 && window.__lab.remote.model.size === 21 && !window.__lab.remote.mute));
  await sleep(400); await lab.screenshot({ path: `${out}/2-done.png` });
  await lab.evaluate(() => { window.__shots = []; const m = window.__lab.remote, h = m.sim.swing.bind(m.sim); m.sim.swing = (i, o) => { window.__shots.push([o.side, o.shot, o.meta.by]); return h(i, o); }; });
  const l2 = await strokes([{ shot: 'slice', side: 'bh' }, { shot: 'topspin', side: 'fh' }], 900); await sleep(l2 + 700);
  const live = await lab.evaluate(() => window.__shots); check('live strokes use the model', live.some((x) => x[0] === 'bh' && x[1] === 'slice') && live[live.length - 1][1] === 'topspin', JSON.stringify(live)); await lab.screenshot({ path: `${out}/3-live.png` });
  check('no page errors', errors.length === 0, errors.slice(0, 5).join(' | '));
} finally { await browser.close(); srv.kill(); }
console.log(failures ? `${failures} FAILED` : 'ALL PASSED'); process.exit(failures ? 1 : 0);
