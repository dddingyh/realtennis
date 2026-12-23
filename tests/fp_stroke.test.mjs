// The stroke of the first-person racket, driven by player-like phone data (tests/real_motion.mjs): node tests/fp_stroke.test.mjs
import { makeSwing, record } from './real_motion.mjs';
import { createArcadeGesture } from '../cartoon/src/controller/arcade_gesture.js';
import { PhoneRacket } from '../first-person/src/input.js';
import { StrokeTracker, HIT } from '../first-person/src/stroke.js';
let bad = 0; const ok = (c, m) => { console.log(`  ${c ? 'ok  ' : 'FAIL'} ${m}`); if (!c) bad++; };
function stream(sw, seed) {
  const { samples, truth } = record([sw], { seed }), g = createArcadeGesture({ hand: 'R' }), pr = new PhoneRacket(), out = []; let first = false;
  for (const s of samples) { g.push(s); if (!first && s.t > 300) first = g.recenter(); const p = g.poseIfDue(60); if (p && first) { pr.add({ q: p.q, w: p.w }, s.t); const l = pr.live(s.t); out.push({ t: (s.t - truth[0].t) / 1000, az: l.az, el: l.el, w: l.w }); } } return out;
}
for (const side of ['fh', 'bh']) for (const loop of [true, false]) for (const speed of [1, 0.6]) for (const [name, off] of [['in time', 0], ['early', -0.15], ['late', 0.12]]) {
  let n = 0, fired = 0, wrong = 0, early = 0, jump = 0; const lag = [];
  for (let s = 1; s <= 20; s++) {
    const T = new StrokeTracker(); let at = null, hit = false, last = 0; n++;
    for (const x of stream(makeSwing({ side, shot: ['topspin', 'flat', 'slice'][s % 3], seed: s, loop, speed }), s)) {
      const tc = -off - x.t, r = T.update(1 / 60, { az: x.az, el: x.el, w: x.w, plan: hit || tc > 1.4 || tc < -0.5 ? null : { side, tc, swing: at !== null } });
      if (r.fire) { at = x.t; if (r.fire.side !== side) wrong++; } if (x.t < -0.25 && r.ph > 0.3) early++; if (at === null && r.ph - last > 0.2) jump++; last = r.ph;
      if (at !== null && !hit && x.t >= Math.max(-off, at)) { hit = true; T.hit(); if (Math.abs(T.ph - HIT) > 1e-6) jump++; }
    }
    if (at !== null) { fired++; lag.push(at * 1000); }
  }
  lag.sort((a, b) => a - b); const m = lag[lag.length >> 1];
  ok(fired === n && !wrong && !early && !jump && Math.abs(m) < 40, `${side} ${loop ? 'with racket drop' : 'simple'} x${speed} ${name}: ${fired}/${n} seen, ${wrong} wrong side, ${early} take-backs taken for strokes, ${jump} jumps, ${m?.toFixed(0)} ms after the real contact`);
}
{ const T = new StrokeTracker(); let f = 0; for (let i = 0; i < 600; i++) { const a = 35 * Math.sin(i / 60 * 2.2), r = T.update(1 / 60, { az: a, el: 10, w: 80, plan: { side: 'fh', tc: 2 - (i % 150) / 60, swing: false } }); if (r.fire) f++; } ok(!f, 'swaying with the racket while waiting is not a stroke'); }
{ const T = new StrokeTracker(); for (let i = 0; i < 30; i++) T.update(1 / 60, { az: i % 3 ? undefined : NaN, el: undefined, w: undefined }); const r = T.update(1 / 60, { az: 20, el: 5, w: 30 }); ok(Number.isFinite(r.ph + r.back + T.top), 'missing or invalid headings do no harm'); }
console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); process.exit(bad ? 1 : 0);
