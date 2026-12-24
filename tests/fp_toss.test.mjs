// Ball and tossing hand belong together: the ball never leaves the palm before the release and starts exactly there. node tests/fp_toss.test.mjs
import { ArcadeSim } from '../cartoon/src/engine/sim.js'; import { tossPose } from '../first-person/src/tosshand.js';
let bad = 0; const ok = (c, m) => { console.log(`  ${c ? 'ok  ' : 'FAIL'} ${m}`); if (!c) bad++; };
for (const hand of ['R', 'L']) {
  const s = new ArcadeSim({ seed: 3, timeScale: 1, tuning: { SERVE: { raise: 0.36 } }, players: [{ human: true, hand }, { human: false, ai: { level: 0.3 } }] }), pose = () => tossPose(s.P[0], s.sv, s.time, s.K.SERVE); for (let i = 0; i < 4000 && !(s.phase === 'serving' && s.match.server === 0); i++) s.step(1 / 240);
  const w = pose(); ok(w.held && w.ball[1] > 1.3 && (w.ball[0] - s.P[0].pos.x) * (hand === 'R' ? 1 : -1) < -0.2, `${hand}: waits in the free hand, beside the racket`);
  s.serveToss(0); let last = pose().ball, vmax = 0, step = 0, v = 0; for (let i = 0; i < 200 && s.sv.stage === 'raise'; i++) { s.step(1 / 120); if (s.sv.stage !== "raise") break; const b = pose().ball, d = Math.hypot(...b.map((x, k) => x - last[k])); v = (b[1] - last[1]) * 120; step = Math.max(step, d); vmax = Math.max(vmax, v); last = b; }
  const p = s.b.pos, gap = Math.hypot(p.x - last[0], p.y - last[1], p.z - last[2]); ok(gap < 0.05, `${hand}: leaves the hand where the flight begins (${(gap * 100).toFixed(1)} cm)`); ok(Math.abs(v - s.b.vel.y) < 0.8, `${hand}: hand ${v.toFixed(1)} m/s, ball ${s.b.vel.y.toFixed(1)} m/s at the release`); ok(step < 0.055, `${hand}: no jumps`);
  const q = pose(); ok(!q.held && q.open === 1 && Math.abs(q.hand[1] - s.K.SERVE.releaseY) < 0.08, `${hand}: open hand stays up`);
}
console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); process.exit(bad ? 1 : 0);
