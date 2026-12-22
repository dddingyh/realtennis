// Closed loop with a realistic three-phase swing (tests/real_motion.mjs): browser sensor events -> recogniser -> network delay -> engine.
// The question that matters: does the ball get hit, by the stroke (not the take-back), on the right side, in the intended direction?
// Run: node tests/real_swing.test.mjs [repo root to test, default this one]
import { makeSwing, record, rng } from './real_motion.mjs';
const root = process.argv[2] ? new URL('file://' + process.argv[2] + '/') : new URL('../', import.meta.url);
const { createArcadeGesture, toSwingMessage } = await import(new URL('cartoon/src/controller/arcade_gesture.js', root));
const { RemoteAdapter } = await import(new URL('cartoon/src/input/remote.js', root));
const { ArcadeSim } = await import(new URL('cartoon/src/engine/sim.js', root));
const { sanitize } = await import(new URL('src/net/protocol.js', root));
let failures = 0; const check = (n, ok, i = '') => { if (!ok) failures++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}  (${i})`); };

export function session({ seed = 1, n = 30, calib = 12, ios = false, hz = 60, speed = 1, sigma = 70, natural = 170, net = 40, shot = null, loop = true, mode = 'swing', dirNoise = 8 } = {}) {
  const r = rng(seed * 7 + 1), mk = () => new ArcadeSim({ seed, timeScale: 0.8, players: [{ human: true, remote: true }, { human: true }] });
  const sim = mk(), probe = mk(), g = createArcadeGesture({ hand: 'R', accSign: ios ? -1 : 1 }), ad = new RemoteAdapter(sim, 0, null, { aimMode: mode });
  const plan = []; for (let k = 0; k < n; k++) { const x = r.r(-1.8, 1.8), ball = { from: { x: r.r(-1.5, 1.5), z: -11.5 }, target: { x, z: r.r(8.2, 9.6) }, kmh: r.r(80, 94), topRpm: 2300, shot: 'topspin' };
    probe.debugPlace(0, 0, 12.6); probe.feed(ball); let c = 0; while (!probe.P[0].plan && c++ < 200) probe.step(1 / 240); const inR = (probe.P[0].plan.tContact - probe.time) / 0.8 + c / 240, side = probe.P[0].plan.side;
    const w = k < calib ? 0 : [-1, 0, 1][Math.floor(r.u() * 3)];
    plan.push({ ball, side, w, inR, want: w, shot: shot || ['topspin', 'flat', 'topspin', 'slice'][k % 4] }); }
  const { samples, truth } = record(plan.map((p, k) => makeSwing({ seed: seed * 1000 + k, side: p.side, shot: p.shot, dir: -p.w * 25 + dirNoise * r.n() * (k < calib ? 0.7 : 1), speed: speed * r.r(0.92, 1.08), loop })), { seed, ios, hz, gapS: 1.4 });
  const feeds = truth.map((t, k) => t.t / 1000 - plan[k].inR - natural / 1000 + r.n() * sigma / 1000), q = [], out = plan.map((p, k) => ({ ...p, truth: truth[k], hit: null, land: null, whiff: null }));
  let si = 0, cur = -1, now = 0; const dt = 1 / 240, end = truth[n - 1].t / 1000 + 2.5;
  while (now < end) {
    now += dt;
    while (cur + 1 < n && now >= feeds[cur + 1]) { cur++; sim.debugPlace(0, 0, 12.6); ad.tracker && ad.tracker.setStraight && ad.tracker.setStraight(cur < calib); sim.feed(plan[cur].ball); sim.drainEvents(); }
    while (si < samples.length && samples[si].t <= now * 1000) { const s = samples[si++]; for (const e of g.push(s)) { const m = e.type === 'swing' ? toSwingMessage(e) : e.type === 'pre' ? { t: 'swingpre', ts: e.ts } : null; if (m) q.push({ at: now + (net + 12 * r.u()) / 1000, m: sanitize(m) }); } }
    while (q.length && now >= q[0].at) { const m = q.shift().m; m.ageMs = now * 1000 - m.ts; ad.handle(m); }
    sim.step(dt); const ev = sim.drainEvents(); ad.notify(ev, sim.state);
    if (cur >= 0) for (const e of ev) { const o = out[cur]; if (e.type === 'hit' && e.by === 0 && !o.hit) { o.hit = e; o.main = e.meta ? Math.abs(e.meta.ts - o.truth.t) < 60 : null; } else if (e.type === 'whiff' && e.by === 0) o.whiff = e.reason; else if (o.hit && !o.land && e.type === 'bounce') o.land = { x: e.pos.x, in: e.in && e.pos.z < 0 }; }
  }
  const S = out.slice(calib), pct = (f, A = S) => 100 * A.filter(f).length / Math.max(1, A.length), H = S.filter((o) => o.hit), LR = S.filter((o) => o.want && o.land);
  return { out, hit: pct((o) => o.hit), main: pct((o) => o.main, H), good: pct((o) => o.land && o.land.in), save: pct((o) => o.hit && o.hit.save), shot: pct((o) => (o.hit.req || o.hit.shot) === o.shot, H), dir: pct((o) => o.land.x * o.want > 0, LR), side: pct((o) => o.hit.meta && o.hit.meta.side === o.side, H), bias: sim.P[0].biasMs, q: H.reduce((a, o) => a + o.hit.quality, 0) / (H.length || 1), calibHit: pct((o) => o.hit, out.slice(0, calib)) };
}
const rows = {}; const show = (k, o) => { const R = [1, 2, 3].map((s) => session({ seed: s, ...o })), m = (f) => R.reduce((a, r) => a + r[f], 0) / R.length; const r = rows[k] = Object.fromEntries(['hit', 'main', 'good', 'save', 'shot', 'dir', 'side', 'bias', 'q'].map((f) => [f, m(f)])); console.log(`  ${k.padEnd(30)} ball hit ${r.hit.toFixed(0)}%  by the real stroke ${r.main.toFixed(0)}%  in ${r.good.toFixed(0)}%  saves ${r.save.toFixed(0)}%  shot type ${r.shot.toFixed(0)}%  fh/bh ${r.side.toFixed(0)}%  left/right ${r.dir.toFixed(0)}%  rhythm ${r.bias.toFixed(0)} ms  q ${r.q.toFixed(2)}`); };
console.log('three-phase swing through the whole chain');
show('recorded player, Android', {}); show('recorded player, iPhone', { ios: true }); show('gentler (0.7)', { speed: 0.7 }); show('harder (1.25), 100 Hz', { speed: 1.25, hz: 100 }); show('no loop', { loop: false }); show('irregular timing (110 ms)', { sigma: 110 }); show('timing mode', { mode: 'timing' });
for (const [k, r] of Object.entries(rows)) check(`${k}: >= 95% of the balls are hit, >= 90% by the real stroke`, r.hit >= 95 && r.main >= 90, `${r.hit.toFixed(0)}% / ${r.main.toFixed(0)}%`);
for (const [k, r] of Object.entries(rows)) if (k !== 'timing mode') check(`${k}: direction >= 85%, shot type >= 80%, in >= 85%`, r.dir >= 85 && r.shot >= 80 && r.good >= 85, `${r.dir.toFixed(0)}% / ${r.shot.toFixed(0)}% / ${r.good.toFixed(0)}%`);
console.log(failures ? `${failures} FAILED` : 'ALL PASSED'); process.exit(failures ? 1 : 0);
