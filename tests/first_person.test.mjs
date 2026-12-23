// First person: the player chooses the side; the racket follows the phone. Run: node tests/first_person.test.mjs
import { ArcadeSim } from '../cartoon/src/engine/sim.js'; import { PhoneRacket, qFrom } from '../first-person/src/input.js'; import { RemoteAdapter } from '../cartoon/src/input/remote.js'; import { rng } from './real_motion.mjs';
let bad = 0; const check = (n, c, d = '') => { console.log(`  ${c ? 'ok  ' : 'FAIL'} ${n}${d ? `  (${d})` : ''}`); if (!c) bad++; };
function feed(seed, pick, src = 'keyboard', back = false) {
  const r = rng(seed * 13), sim = new ArcadeSim({ seed, timeScale: 0.8, players: [{ human: true, sided: true, remote: src === 'remote' }, { human: true }] }); sim.debugPlace(0, 0, 12.6, 'base');
  sim.feed({ from: { x: r.r(-3, 3), z: -11.5 }, target: { x: r.r(-3.4, 3.4), z: r.r(8, 10.5) }, kmh: r.r(75, 100), topRpm: 2000 }); let st = 0, h = null, l = null, why = ''; const bias = src === 'remote' ? 0.136 : 0, other = (s) => (s === 'fh' ? 'bh' : 'fh');
  for (let k = 0; k < 1500 && !l; k++) { sim.step(1 / 240); const pl = sim.P[0].plan;
    if (pl && back && st === 0 && sim.time >= pl.tContact + bias - 0.33) { st = 1; sim.swing(0, { shot: 'topspin', power: 0.45, ageMs: 85, source: src, side: other(pl.side), dirX: 0 }); }
    if (pl && st < 2 && sim.time >= pl.tContact + bias) { st = 2; sim.swing(0, { shot: 'topspin', power: 0.7, ageMs: src === 'remote' ? 85 : 0, source: src, side: pick(pl.side), supersede: back, dirX: src === 'remote' ? 0.3 : undefined }); }
    for (const e of sim.drainEvents()) if (e.type === 'hit' && e.by === 0) h = e; else if (h && e.type === 'bounce') l = e; else if (e.type === 'whiff') why = e.reason; }
  return { h, l, why, side: h && h.side };
}
const N = 60, run = (...a) => Array.from({ length: N }, (_, s) => feed(s + 1, ...a)), avg = (R, f) => R.reduce((q, x) => q + f(x), 0) / R.length, same = (s) => s, opp = (s) => (s === 'fh' ? 'bh' : 'fh');
console.log('1. sides');
for (const src of ['keyboard', 'remote']) {
  const R = run(same, src), W = run(opp, src), hit = R.filter((x) => x.h), w = W.filter((x) => x.h), bh = hit.filter((x) => x.side === 'bh').length / hit.length;
  check(`${src}: right side is a normal stroke`, hit.length >= 0.95 * N && avg(hit, (x) => x.h.speedKmh) > 75 && hit.every((x) => x.h.mishit !== 'side'), `${hit.length}/${N}, ${avg(hit, (x) => x.h.speedKmh).toFixed(0)} km/h`);
  check(`${src}: both sides are needed (35-65 % backhands)`, bh >= 0.35 && bh <= 0.65, `${Math.round(100 * bh)} %`);
  check(`${src}: wrong side = only a weak block`, w.length >= 0.9 * N && w.every((x) => x.h.mishit === 'side' && x.h.quality <= 0.12) && avg(w, (x) => x.h.speedKmh) < 0.75 * avg(hit, (x) => x.h.speedKmh), `${w.length}/${N}, ${avg(w, (x) => x.h.speedKmh).toFixed(0)} km/h`);
}
{ const R = run(same, 'remote', true).filter((x) => x.h), ok = R.filter((x) => x.h.mishit !== 'side').length; check('phone: the take-back (seen as a swing to the other side) is not a wrong side', ok >= 0.95 * N, `${ok}/${N}`); }
console.log('2. phone racket');
{ const s = Math.SQRT1_2, yaw = (d, q) => { const a = d * Math.PI / 360, y = [0, Math.sin(a), 0, Math.cos(a)]; return [y[3] * q[0] + y[1] * q[2], y[3] * q[1] + y[1] * q[3], y[3] * q[2] - y[1] * q[0], y[3] * q[3] - y[1] * q[1]]; }, flat = [-s, 0, 0, s], p = new PhoneRacket();      // flat: racket axis points forward (-z)
  p.add({ q: yaw(40, flat), w: [0, 0, 0] }, 0); let a = p.live(1).axis; check('the first direction counts as forward', a[2] < -0.99 && Math.abs(a[0]) < 0.05, a.map((x) => x.toFixed(2)).join());
  p.add({ q: yaw(40 - 90, flat), w: [0, 500, 0] }, 16); a = p.live(17).axis; check('turned 90 deg to the right = on the right of the body', a[0] > 0.99, a.map((x) => x.toFixed(2)).join());
  p.add({ q: yaw(40, [0, 0, 0, 1]), w: [0, 0, 0] }, 32); a = p.live(33).axis; check('held upright = points up', a[1] > 0.99); check('no data for 0.6 s: gives up', p.live(1000) === null); }
{ const ax = (q, v) => { const [x, y, z, w] = q, t = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])]; return [v[0] + w * t[0] + y * t[2] - z * t[1], v[1] + w * t[1] + z * t[0] - x * t[2], v[2] + w * t[2] + x * t[1] - y * t[0]]; }, q = qFrom(1.4, 0.1), a = ax(q, [0, 1, 0]), n = ax(q, [0, 0, 1]); check('mouse racket: beside the body it points outward, strings toward the net', a[0] > 0.95 && Math.abs(n[2]) > 0.9, `${a.map((x) => x.toFixed(2))} / ${n.map((x) => x.toFixed(2))}`); }
{ const sent = [], seen = [], sim = new ArcadeSim({ seed: 1, players: [{ human: true, remote: true, sided: true }, { human: true }] }), r = new RemoteAdapter(sim, 0, { send: (m) => (sent.push(m), true) }); r.onPose = (m) => seen.push(m); r.handle({ t: 'hello', hand: 'R' }); r.handle({ t: 'pose', q: [0, 0, 0, 1], w: [0, 0, 0] }); check('the phone is asked for its orientation, and it arrives', sent.some((m) => m.t === 'mode' && m.pose) && seen.length === 1); }
console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); process.exit(bad ? 1 : 0);
