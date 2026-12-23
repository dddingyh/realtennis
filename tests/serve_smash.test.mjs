// Serve = two separate movements (toss, hit) with a realistic phone motion; overheads; full-swing scoring. Run: node tests/serve_smash.test.mjs
import { makeStroke } from './real_strokes.mjs';
import { record, rng } from './real_motion.mjs';
import { PhoneSim } from '../src/controller/simtrace.js';
import { createArcadeGesture, toSwingMessage } from '../cartoon/src/controller/arcade_gesture.js';
import { RemoteAdapter } from '../cartoon/src/input/remote.js';
import { strokeForm } from '../cartoon/src/input/stroke.js';
import { ArcadeSim } from '../cartoon/src/engine/sim.js';
import { sanitize } from '../src/net/protocol.js';
let failures = 0; const check = (n, ok, i = '') => { if (!ok) failures++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}  (${i})`); };
const newSim = (s, ai = false) => { const sim = new ArcadeSim({ seed: s, timeScale: 0.8, firstServer: 0, players: [{ human: true, remote: true }, ai ? { human: false, ai: { level: 0.5, style: 'baseliner' } } : { human: true }] }); while (sim.phase !== 'serving') sim.step(1 / 60); return sim; };
/** One serve: toss movement at t = 0.3 s, hit so that its peak comes `late` s after the ball is at contact height. Returns what happened. */
function serve(seed, { toss = 'lift', late = 0.17, speed = 1, shot = 'smash', hit = true } = {}) {
  const sim = newSim(seed), ad = new RemoteAdapter(sim, 0, null, { aimMode: 'swing' }), r = rng(seed * 3), q = [], ev = [], g = createArcadeGesture({ hand: 'R' });
  let samples, tossAt;
  if (toss === 'lift') { const ph = new PhoneSim({ hand: 'R', hz: 60, seed, noise: 1 }); samples = ph.advance(900); ph.startLift({ h: 0.4 }); samples.push(...ph.advance(1500)); tossAt = 1.05; }
  else { samples = record([makeStroke({ shot: 'lob', seed, speed: 0.55 })], { seed }).samples; tossAt = 1.2; }
  let now = 0, si = 0, hitS = null, hi = 0, base = 0; const dt = 1 / 240, out = { toss: null, hit: null, whiff: null, y: null, swings: 0 };
  g.armToss(true);
  while (now < 7) { now += dt;
    const feed = (s) => { for (const e of g.push(s)) { const m = e.type === 'toss' ? { t: 'btn', id: 'toss' } : e.type === 'swing' ? toSwingMessage(e) : e.type === 'pre' ? { t: 'swingpre', ts: e.ts } : null; if (m) q.push({ at: now + 0.05 + 0.01 * r.u(), m: sanitize(m) }); } };
    if (!hitS) { while (si < samples.length && samples[si].t <= now * 1000) feed(samples[si++]); } else while (hi < hitS.length && hitS[hi].t + base <= now * 1000) { const s = hitS[hi++]; feed({ ...s, t: s.t + base }); }
    while (q.length && now >= q[0].at) { const m = q.shift().m; m.ageMs = m.ts !== undefined ? now * 1000 - m.ts : 0; if (m.t === 'swing') out.swings++; ad.handle(m); }
    sim.step(dt); const e2 = sim.drainEvents(); ad.notify(e2, sim.state);
    for (const e of e2) { if (e.type === 'toss') { out.toss = now; g.armToss(false); if (hit) { const T = (sim.sv.tIdeal - sim.time) / 0.8 + now + late, R = record([makeStroke({ shot, seed: seed + 50, speed })], { seed: seed + 9 }); hitS = R.samples; base = T * 1000 - R.truth[0].t; hi = 0; while (hi < hitS.length && hitS[hi].t + base < now * 1000) hi++; } } else if (e.type === 'hit' && e.serve && !out.hit) { out.hit = now; out.y = e.pos.y; out.kmh = e.speedKmh; out.timing = e.timingMs; } else if (e.type === 'whiff') out.whiff = e.reason; else if (out.hit && !out.land && e.type === 'bounce') out.land = e; }
    if (out.land || (out.hit && now > out.hit + 2)) break; }
  void tossAt; return out;
}
console.log('1. serve: toss, then hit');
for (const [name, o] of [['lift, then overhead swing', {}], ['underhand swing as the toss', { toss: 'swing' }], ['slower arm', { speed: 0.7 }], ['forehand-like serve', { shot: 'topspin' }], ['early (0.1 s)', { late: 0.07 }], ['late (0.12 s)', { late: 0.29 }]]) {
  const R = Array.from({ length: 20 }, (_, s) => serve(s + 1, o)), H = R.filter((x) => x.hit), gap = H.map((x) => x.hit - x.toss).sort((a, b) => a - b), m = (f) => H.reduce((a, x) => a + f(x), 0) / H.length;
  check(`${name}: tossed >= 95%, hit by the second movement >= 95%`, R.filter((x) => x.toss).length >= 19 && H.length >= 19 && gap[0] > 0.75, `${R.filter((x) => x.toss).length}/20, ${H.length}/20, shortest toss-to-hit ${gap[0]?.toFixed(2)} s, contact ${m((x) => x.y).toFixed(2)} m, ${m((x) => x.kmh).toFixed(0)} km/h, in ${H.filter((x) => x.land && x.land.in).length}/${H.length}`);
}
{ const R = Array.from({ length: 20 }, (_, s) => serve(s + 1, { toss: s % 2 ? 'lift' : 'swing', hit: false })); check('the toss alone never hits the ball', R.every((x) => x.toss && !x.hit), `${R.filter((x) => x.hit).length} hits, ${R.filter((x) => x.whiff === 'toss').length} caught again`); }

console.log('2. overheads: every lob can be smashed');
for (const [nm, hz] of [['baseline', 12.6], ['mid court', 8], ['net', 3.2]]) { let ok = 0, sm = 0, inn = 0, n = 0; for (const tz of [5.6, 7.5, 9.5, 10.8]) for (let s = 1; s <= 15; s++) { const r = rng(s * 7), sim = new ArcadeSim({ seed: s, timeScale: 0.8, players: [{ human: true, remote: true }, { human: true }] }); sim.debugPlace(0, 0, hz, hz < 5 ? 'net' : 'base'); sim.feed({ from: { x: 0, z: -11.5 }, target: { x: r.r(-2.5, 2.5), z: tz }, kmh: 70, shot: 'lob', el: r.r(0.82, 1.1), topRpm: 800 }); const j = 0.136 + r.n() * 0.065; let sent = false, h = null, l = null; for (let k = 0; k < 1700 && !l; k++) { sim.step(1 / 240); const pl = sim.P[0].plan; if (pl && !sent && sim.time >= pl.tContact + j) { sent = true; sim.swing(0, { shot: r.u() < 0.5 ? 'flat' : 'topspin', power: 0.7, ageMs: 85, source: 'remote', side: 'fh', dirX: r.r(-0.8, 0.8) }); } for (const e of sim.drainEvents()) if (e.type === 'hit' && e.by === 0) h = e; else if (h && e.type === 'bounce') l = e; else if (e.type === 'point' && !h) l = {}; } n++; if (h) ok++; if (h && h.shot === 'smash') sm++; if (l && l.in) inn++; }
  check(`from the ${nm}: >= 95% hit, >= 85% as a smash, >= 85% in`, ok >= 0.95 * n && sm >= 0.85 * n && inn >= 0.85 * n, `${ok}/${n}, ${sm} smashes, ${inn} in`); }
console.log('2b. overheads are hit out of the air at once: a swing long before the ball has dropped still meets it, high up');
for (const src of ['keyboard', 'remote']) for (const lead of [0.7, 0.4, 0.2]) { let n = 0, ok = 0, inn = 0, y = 0; for (const tz of [5.5, 9]) for (let s = 1; s <= 10; s++) { const r = rng(s * 3), sim = new ArcadeSim({ seed: s, timeScale: 0.8, players: [{ human: true, remote: src === 'remote' }, { human: true }] }); sim.debugPlace(0, r.r(-1, 1), 3.2, 'net'); sim.feed({ from: { x: 0, z: -11.5 }, target: { x: r.r(-2, 2), z: tz }, kmh: 70, shot: 'lob', el: r.r(0.85, 1.1), topRpm: 800 }); let sent = false, h = null, end = ''; for (let k = 0; k < 1500 && !end; k++) { sim.step(1 / 240); const pl = sim.P[0].plan; if (pl && !sent && sim.time >= pl.tContact - lead) { sent = true; sim.swing(0, { shot: 'flat', power: 0.7, ageMs: src === 'remote' ? 85 : 0, source: src, dirX: 0.3 }); } for (const e of sim.drainEvents()) { if (e.type === 'hit' && e.by === 0) h = e; else if (h && e.type === 'bounce') end = e.in === false ? 'out' : 'in'; else if (e.type === 'whiff' && e.by === 0 && !h) end = 'whiff'; } } n++; if (h && h.shot === 'smash') { ok++; y += h.pos.y; } if (end === 'in') inn++; }
  check(`${src}, ${lead} s early: all smashed, above 2.9 m, >= 90% in`, ok === n && y / ok > 2.9 && inn >= 0.9 * n, `${ok}/${n}, ${(y / ok).toFixed(2)} m, ${inn} in`); }

console.log('3. full swing: form score and the professional style');
{ const score = (shot, style) => { const g = createArcadeGesture({ hand: 'R' }), ev = []; for (const s of record([makeStroke({ shot, seed: 4, sloppy: 0, style })]).samples) for (const e of g.push(s)) if (e.type === 'swing') ev.push(e); const e = ev[ev.length - 1]; return strokeForm(e.path, e.overhead ? 'smash' : e.shot); };
  for (const shot of ['topspin', 'slice', 'smash', 'flat']) { const f = score(shot, {}), p = score(shot, { back: 0.15, drop: 0.12 }); check(`${shot}: a complete swing scores high, a wrist flick low`, f.score >= 0.75 && p.score <= 0.55 && p.tip, `${f.score.toFixed(2)} vs ${p.score.toFixed(2)} (${p.tip})`); }
  const hit = (form) => { const sim = new ArcadeSim({ seed: 3, timeScale: 0.8, players: [{ human: true, remote: true }, { human: true }] }); sim.debugPlace(0, 0, 12.6); sim.setBias(0, 0); sim.setLag(0, 0); sim.feed({ target: { x: 1, z: 9 }, kmh: 88, shot: 'topspin' }); while (!sim.P[0].plan) sim.step(1 / 240); while (sim.time < sim.P[0].plan.tContact) sim.step(1 / 240); sim.swing(0, { shot: 'topspin', power: 0.7, ageMs: 0, source: 'remote', form }); return sim.lastShot; }, a = hit(1), b = hit(0.2), c = hit(undefined);
  check('pro: complete swing = faster, more spin; casual ignores it', a.speedKmh > b.speedKmh * 1.25 && a.spinRpm > b.spinRpm * 1.3 && c.speedKmh > b.speedKmh, `${a.speedKmh.toFixed(0)} / ${b.speedKmh.toFixed(0)} km/h, ${a.spinRpm.toFixed(0)} / ${b.spinRpm.toFixed(0)} rpm, casual ${c.speedKmh.toFixed(0)} km/h`); }
console.log(failures ? `${failures} FAILED` : 'ALL PASSED'); process.exit(failures ? 1 : 0);
