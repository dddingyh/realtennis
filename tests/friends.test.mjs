// "Hand the phone to a friend": many different players, no calibration, no recording, first ball counts. Run: node tests/friends.test.mjs  (~40 s)
import { makeStroke } from './real_strokes.mjs';
import { record, rng } from './real_motion.mjs';
import { createArcadeGesture, toSwingMessage } from '../cartoon/src/controller/arcade_gesture.js';
import { RemoteAdapter } from '../cartoon/src/input/remote.js';
import { ArcadeSim } from '../cartoon/src/engine/sim.js';
import { sanitize } from '../src/net/protocol.js';
let failures = 0; const check = (n, ok, i = '') => { if (!ok) failures++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}  (${i})`); };
/** A random person: size of the racket head drop, how the phone is held, tempo, speed, rhythm, hand, phone. */
export function friend(id) { const r = rng(id * 101 + 7); return { id, hand: r.u() < 0.15 ? 'L' : 'R', speed: r.r(0.5, 1.3), hz: r.u() < 0.5 ? 60 : 100, ios: r.u() < 0.5, natural: r.r(70, 260), sigma: r.r(50, 100), net: r.r(25, 90), dirNoise: r.r(6, 12), style: { drop: r.r(0.45, 1.15), roll: r.r(-12, 12), el: r.r(-14, 12), tempo: r.r(0.8, 1.25), back: r.r(0.5, 1.1) }, sloppy: r.r(0.8, 1.7) }; }
export function visit(f, { n = 16, mode = 'swing' } = {}) {
  const r = rng(f.id * 7 + 3), mk = () => new ArcadeSim({ seed: f.id, timeScale: 0.8, players: [{ human: true, remote: true, hand: f.hand }, { human: true }] }), sim = mk(), probe = mk();
  const g = createArcadeGesture({ hand: f.hand, accSign: f.ios ? -1 : 1 }), ad = new RemoteAdapter(sim, 0, null, { aimMode: mode });
  const plan = Array.from({ length: n }, () => { const ball = { from: { x: r.r(-1.5, 1.5), z: -11.5 }, target: { x: r.r(-2, 2), z: r.r(8, 9.8) }, kmh: r.r(80, 96), topRpm: 2300, shot: 'topspin' }; probe.debugPlace(0, 0, 12.6); probe.feed(ball); let c = 0; while (!probe.P[0].plan && c++ < 200) probe.step(1 / 240);
    const u = r.u(); return { ball, side: probe.P[0].plan.side, inR: (probe.P[0].plan.tContact - probe.time) / 0.8 + c / 240, want: Math.floor(r.u() * 3) - 1, shot: u < 0.5 ? 'topspin' : u < 0.7 ? 'flat' : u < 0.88 ? 'slice' : 'lob' }; });
  const { samples, truth } = record(plan.map((p, k) => makeStroke({ seed: f.id * 1000 + k, side: p.side, shot: p.shot, hand: f.hand, speed: f.speed * r.r(0.9, 1.1), style: f.style, sloppy: f.sloppy, dir: -p.want * 25 + f.dirNoise * r.n() })), { seed: f.id, ios: f.ios, hz: f.hz, gapS: 2.6 });
  const feeds = truth.map((t, k) => t.t / 1000 - plan[k].inR - f.natural / 1000 + r.n() * f.sigma / 1000), out = plan.map((p, k) => ({ ...p, f: f.id, t: truth[k].t, hit: null, land: null })), q = []; let si = 0, cur = -1, now = 0; const dt = 1 / 240, end = truth[n - 1].t / 1000 + 2.5;
  while (now < end) { now += dt;
    while (cur + 1 < n && now >= feeds[cur + 1]) { cur++; sim.debugPlace(0, 0, 12.6); sim.feed(plan[cur].ball); sim.drainEvents(); }
    while (si < samples.length && samples[si].t <= now * 1000) { const s = samples[si++]; for (const e of g.push(s)) { const m = e.type === 'swing' ? toSwingMessage(e) : e.type === 'pre' ? { t: 'swingpre', ts: e.ts } : null; if (m) q.push({ at: now + (f.net + 12 * r.u()) / 1000, m: sanitize(m) }); } }
    while (q.length && now >= q[0].at) { const m = q.shift().m; m.ageMs = now * 1000 - m.ts; ad.handle(m); }
    sim.step(dt); const ev = sim.drainEvents(); ad.notify(ev, sim.state);
    if (cur >= 0) for (const e of ev) { const o = out[cur]; if (e.type === 'hit' && e.by === 0 && !o.hit) o.hit = e; else if (o.hit && !o.land && e.type === 'net' && !e.cord) o.net = true; else if (o.hit && !o.land && e.type === 'bounce') o.land = { x: e.pos.x, in: e.in && e.pos.z < 0 }; } }
  return out;
}
if (process.argv[1].endsWith('friends.test.mjs')) {
  const N = 40, P = Array.from({ length: N }, (_, k) => friend(k + 1)), all = P.flatMap((f) => visit(f)), pct = (f, A) => 100 * A.filter(f).length / Math.max(1, A.length), H = all.filter((o) => o.hit), got = (o) => o.hit.req, conf = {};
  for (const o of H) { const k = `${o.shot}->${got(o)}`; conf[k] = (conf[k] || 0) + 1; }
  console.log(`${N} different players, 16 balls each, nothing set up\n  ${JSON.stringify(conf)}`);
  const per = P.map((f) => pct((o) => o.hit, all.filter((o) => o.f === f.id))), dr = H.filter((o) => o.shot === 'topspin' || o.shot === 'flat'), LR = all.filter((o) => o.want && o.land), later = P.flatMap((f) => all.filter((o) => o.f === f.id).slice(5)).filter((o) => o.want && o.land);
  check('balls hit >= 95%, worst player >= 80%', pct((o) => o.hit, all) >= 95 && Math.min(...per) >= 80, `${pct((o) => o.hit, all).toFixed(0)}%, worst ${Math.min(...per).toFixed(0)}%`);
  check('first three balls hit >= 90%', pct((o) => o.hit, P.flatMap((f) => all.filter((o) => o.f === f.id).slice(0, 3))) >= 90, pct((o) => o.hit, P.flatMap((f) => all.filter((o) => o.f === f.id).slice(0, 3))).toFixed(0) + '%');
  check('in >= 88%', pct((o) => o.land && o.land.in, all) >= 88, pct((o) => o.land && o.land.in, all).toFixed(0) + '%');
  check('forehand / backhand >= 97%', pct((o) => o.hit.meta.side === o.side, H) >= 97, pct((o) => o.hit.meta.side === o.side, H).toFixed(0) + '%');
  check('an ordinary drive is almost never taken for a slice or a lob (<= 4%)', pct((o) => got(o) === 'slice' || got(o) === 'lob', dr) <= 4, pct((o) => got(o) === 'slice' || got(o) === 'lob', dr).toFixed(1) + '%');
  for (const s of ['slice', 'lob']) check(`a deliberate ${s} is recognised >= 80%`, pct((o) => got(o) === s, H.filter((o) => o.shot === s)) >= 80, pct((o) => got(o) === s, H.filter((o) => o.shot === s)).toFixed(0) + '%');
  check('left / right as swung: about 3 in 4 from the first ball, no worse later', pct((o) => o.land.x * o.want > 0, LR) >= 74 && pct((o) => o.land.x * o.want > 0, later) >= 76, `${pct((o) => o.land.x * o.want > 0, LR).toFixed(0)}% / ${pct((o) => o.land.x * o.want > 0, later).toFixed(0)}%`);
  { const sim = new ArcadeSim({ seed: 1, players: [{ human: true, remote: true, hand: 'R' }, { human: true }] }), ad = new RemoteAdapter(sim, 0, null, {}); sim.feed({ target: { x: 2.5, z: 9 }, kmh: 88 }); while (!sim.P[0].plan) sim.step(1 / 120); const a = sim.P[0].plan.side; ad.handle({ t: 'hello', hand: 'L' }); sim.step(1 / 120); const b = sim.P[0].plan.side; check('a left-hander who says so on the phone plays left-handed', a === 'fh' && b === 'bh' && sim.state.players[0].hand === 'L', `${a} -> ${b}`); }
  console.log(failures ? `${failures} FAILED` : 'ALL PASSED'); process.exit(failures ? 1 : 0);
}
