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
      const tc = -off - x.t, r = T.update(1 / 60, { az: x.az, el: x.el, w: x.w, learn: true, plan: hit || tc > 1.4 || tc < -0.5 ? null : { side, tc, swing: at !== null } });
      if (r.fire) { at = x.t; if (r.fire.side !== side) wrong++; } if (x.t < -0.25 && r.ph > 0.3) early++; if (at === null && r.ph - last > 0.2) jump++; last = r.ph;
      if (at !== null && !hit && x.t >= Math.max(-off, at)) { hit = true; T.hit(); if (Math.abs(T.ph - HIT) > 1e-6) jump++; }
    }
    if (at !== null) { fired++; lag.push(at * 1000); }
  }
  lag.sort((a, b) => a - b); const m = lag[lag.length >> 1];
  ok(fired === n && !wrong && !early && !jump && Math.abs(m) < 40, `${side} ${loop ? 'with racket drop' : 'simple'} x${speed} ${name}: ${fired}/${n} seen, ${wrong} wrong side, ${early} take-backs taken for strokes, ${jump} jumps, ${m?.toFixed(0)} ms after the real contact`);
}
// The way a real player moved in the recordings: waits with the tip up and to the left of the screen, forehand take-back over the head (the heading flips there), backhand take-back far behind the back.
{
  const key = { fh: [[-1.4, -100, 25], [-0.45, -105, 30], [-0.22, -135, 52], [-0.13, -125, 80], [-0.09, 50, 72], [0.02, 48, 45], [0.12, 40, 25], [0.32, -170, 8], [0.5, -188, 8], [0.8, -185, 10], [1.3, -100, 25]], bh: [[-1.4, -100, 25], [-0.6, -95, 40], [-0.3, -140, 52], [-0.05, -210, 55], [0.05, -205, 40], [0.13, -160, 8], [0.25, -35, 2], [0.45, -15, 10], [0.8, -30, 15], [1.3, -100, 25]] };
  const at = (k, t) => { let i = 0; while (i < k.length - 2 && k[i + 1][0] < t) i++; const u = Math.max(0, Math.min(1, (t - k[i][0]) / (k[i + 1][0] - k[i][0]))), v = u * u * (3 - 2 * u), over = Math.abs(k[i + 1][1] - k[i][1]) > 150 && k[i][2] > 75; return [over ? (u < 0.5 ? k[i][1] : k[i + 1][1]) : k[i][1] + (k[i + 1][1] - k[i][1]) * v, k[i][2] + (k[i + 1][2] - k[i][2]) * v]; };
  const T = new StrokeTracker(); let n = 0, right = 0, shown = 0, good = 0, extra = 0, one = 0; const C = 137, dt = 1 / 60, ax = ([a, e]) => [Math.cos(e / 57.3) * Math.sin(a / 57.3), Math.sin(e / 57.3), Math.cos(e / 57.3) * Math.cos(a / 57.3)];
  for (const side of ['fh', 'bh', 'bh', 'fh', 'fh', 'bh']) { n++; let f = 0, hit = false, tf = 0; for (let t = -2.2; t < 1.5; t += dt) { const p = at(key[side], t), q = ax(p), b = ax(at(key[side], t - dt)), w = Math.acos(Math.min(1, q[0] * b[0] + q[1] * b[1] + q[2] * b[2])) * 57.3 / dt, tc = 0.17 - t, r = T.update(dt, { az: ((p[0] + C + 180) % 360 + 360) % 360 - 180, el: p[1], w, learn: true, plan: hit || tc > 1.4 || tc < -0.45 ? null : { side, tc, swing: f > 0 } }); if (r.fire) { f++; tf = t; if (r.fire.side === side) right++; } if (f && !hit) { hit = true; T.hit(); } if (tc < 0.7 && tc > 0.15 && !f) { shown++; if (r.side === side) good++; } one = Math.max(one, r.back); } if (f !== 1 || Math.abs(tf - 0.2) > 0.12) extra++; }
  ok(right === n && !extra && good === shown && one > 0.9, `phone zero anywhere, take-back over the head: ${right}/${n} strokes on the right side, ${extra} false or badly timed, ${(100 * good / shown).toFixed(0)} % of the take-back shown on the side of the ball`);
}
{ const T = new StrokeTracker(); let lo = 0, hi = 0; for (let i = 0; i < 240; i++) T.update(1 / 60, { az: 60, el: 20, w: 5, learn: true }); for (let i = 0; i < 360; i++) { const t = i / 60, r = T.update(1 / 60, { az: 60 + 100 * Math.sin(t * 2.1), el: 20, w: 210 * Math.abs(Math.cos(t * 2.1)), learn: true }), g = (r.side === 'fh' ? 1 : -1) * r.back; lo = Math.min(lo, g); hi = Math.max(hi, g); } ok(lo < -0.75 && hi > 0.75, `without a ball the racket follows the hand all the way to both sides (${lo.toFixed(2)} .. ${hi.toFixed(2)})`); }
{ const T = new StrokeTracker(); let f = 0; for (let i = 0; i < 600; i++) { const a = 35 * Math.sin(i / 60 * 2.2), r = T.update(1 / 60, { az: a, el: 10, w: 80, plan: { side: 'fh', tc: 2 - (i % 150) / 60, swing: false } }); if (r.fire) f++; } ok(!f, 'swaying with the racket while waiting is not a stroke'); }
{ const T = new StrokeTracker(); for (let i = 0; i < 30; i++) T.update(1 / 60, { az: i % 3 ? undefined : NaN, el: undefined, w: undefined }); const r = T.update(1 / 60, { az: 20, el: 5, w: 30 }); ok(Number.isFinite(r.ph + r.back + T.top), 'missing or invalid headings do no harm'); }
console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); process.exit(bad ? 1 : 0);
