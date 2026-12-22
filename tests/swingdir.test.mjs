// Swing-direction control, honest bounces, a slice that matters, weak backswings. Run: node tests/swingdir.test.mjs  (~10 s)
import { mkLab, playBall, mkRng, mean, PLAYER } from './phone_model.mjs';
import { AimTracker } from '../cartoon/src/input/aim.js';
import { ArcadeSim } from '../cartoon/src/engine/sim.js';
import { check, finish, f1, f2 } from './engine_util.mjs';
const easy = (r) => ({ from: { x: r.range(-2, 2), z: -11.5 }, target: { x: r.range(-1.8, 1.8), z: r.range(8, 10) }, kmh: r.range(80, 105), topRpm: 2300, shot: 'topspin' });
const deg = 180 / Math.PI;

console.log('1. the bounce keeps the ball on its line');
{ let rev = 0, n = 0, worst = 0;
  for (const shot of ['topspin', 'flat', 'slice']) for (const power of [0.45, 1]) for (const dirX of [-1, 1]) for (let s = 0; s < 6; s++) {
    const sim = mkLab(s + 1), rng = mkRng(s + 5); sim.debugPlace(0, 0, 12.6); sim.feed(easy(rng)); sim.setBias(0, 0); sim.setLag(0, 0);
    while (!sim.P[0].plan) sim.step(1 / 240); while (sim.time < sim.P[0].plan.tContact) sim.step(1 / 480);
    sim.drainEvents(); sim.swing(0, { shot, power, ageMs: 0, source: 'remote', dirX }); let hit = false, v = null, g = 0;
    while (g++ < 1500) { v = { ...sim.b.vel }; sim.step(1 / 240); const ev = sim.drainEvents(); if (ev.some((e) => e.type === 'hit')) hit = true; if (hit && ev.some((e) => e.type === 'bounce')) { const a = Math.atan2(v.x, -v.z) * deg, b = Math.atan2(sim.b.vel.x, -sim.b.vel.z) * deg; n++; worst = Math.max(worst, Math.abs(b - a)); if (Math.abs(a) > 1.5 && a * b < 0) rev++; break; } if (hit && ev.some((e) => e.type === 'net')) break; }
  }
  check('no ball jumps back across its own line; sideways kick <= 2.5 deg', n >= 60 && rev === 0 && worst <= 2.5, `${rev}/${n}, worst ${f1(worst)} deg`); }

console.log('2. swing direction decides left / right, timing does not');
{ const pm = { ...PLAYER, sigmaMs: 80 }; let ok = 0, n = 0, inn = 0; const xs = { '-1': [], 0: [], 1: [] };
  for (const seed of [1, 2, 3]) { const sim = mkLab(seed), rng = mkRng(seed); for (let k = 0; k < 36; k++) { sim.debugPlace(0, 0, 12.6); const w = k % 3 - 1; const real = sim.swing; sim.swing = (i, o) => real.call(sim, i, { ...o, dirX: w }); const r = playBall(sim, rng, easy(rng), 0, pm); delete sim.swing; if (k < 5) continue; n++; if (r.good) inn++; if (r.land) { xs[w].push(r.land.x); if (w === 0 ? Math.abs(r.land.x) < 1.6 : r.land.x * w > 0.7) ok++; } } }
  check('80 ms of timing noise: >= 90% land where the swing pointed, >= 92% in', ok / n >= 0.9 && inn / n >= 0.92, `${f1(100 * ok / n)}% / ${f1(100 * inn / n)}%, L/M/R ${f1(mean(xs[-1]))}/${f1(mean(xs[0]))}/${f1(mean(xs[1]))} m`);
}

console.log('3. the centre line follows the player');
{ const run = (drift, sd, calib, biased) => { let opp = 0, side = 0, lr = 0; for (let s = 1; s <= 12; s++) { const rng = mkRng(s * 77), T = new AimTracker(), base = rng.range(-180, 180), off = rng.range(120, 200); for (let k = 0; k < 40; k++) { const w = k < 12 ? 0 : rng.pick(biased ? [-1, -1, -1, 0, 1] : [-1, 0, 1]), sd2 = rng.next() < 0.7 ? 'fh' : 'bh', ts = k * 3000; const m = { head: base + (sd2 === 'bh' ? off : 0) - w * 25 + rng.gauss(0, sd) + drift * ts / 1000, side: sd2, ts, epoch: 1 }; T.setStraight(calib && k < 12); const a = T.aim(m); if (k >= 12 && w && a !== null) { lr++; if (a * w > 0) side++; if (a * w < -0.5) opp++; } T.learn(m); } } return { side: 100 * side / lr, opp: 100 * opp / lr }; };
  for (const [nm, a] of [['steady gyro', [0, 10, true, false]], ['drift 0.8 deg/s', [0.8, 10, true, false]], ['drift, aims left 3 times out of 5', [-0.8, 10, true, true]], ['no calibration', [0.5, 10, false, false]]]) { const r = run(...a); check(`${nm}: left / right recognised >= 88%, opposite <= 5%`, r.side >= 88 && r.opp <= 5, `${f1(r.side)}% / ${f1(r.opp)}%`); }
  const T = new AimTracker(); for (let k = 0; k < 5; k++) T.learn({ head: 170, side: 'fh', ts: k * 1000, epoch: 1 }); check('works across the +-180 deg seam; left is negative', T.aim({ head: -170, side: 'fh', ts: 5000, epoch: 1 }) < -0.6, f2(T.aim({ head: -170, side: 'fh', ts: 5000, epoch: 1 }))); check('a new yaw frame (sensor restart) forgets the centre', T.aim({ head: 10, side: 'fh', ts: 6000, epoch: 2 }) === null); }

console.log('4. a weak backswing 250 - 500 ms early never becomes the stroke (pattern of a real session; no onset message)');
for (const late of [0, 0.09]) { let ok = 0, n = 0, drift = 0;
  for (let s = 0; s < 40; s++) { const sim = mkLab(80 + s), rng = mkRng(s); sim.debugPlace(0, 0, 12.6); sim.setBias(0, 80); sim.feed(easy(rng)); while (!sim.P[0].plan) sim.step(1 / 96);
    const run = (rt) => { while (sim._rt < rt) sim.step(1 / 240); }, arrive = sim._rt + (sim.P[0].plan.tContact - sim.time) / 0.8 + 0.08 + late;
    run(arrive - [0.25, 0.32, 0.43, 0.5][s % 4]); sim.swing(0, { shot: 'topspin', power: [0.17, 0.28, 0.45, 0.5][s % 4], ageMs: 85, source: 'remote' });
    run(arrive); sim.swing(0, { shot: 'flat', power: 1, ageMs: 85, source: 'remote' }); n++; for (let k = 0; k < 60 && !(sim.lastShot && sim.lastShot.by === 0); k++) sim.step(1 / 96);
    if (sim.lastShot && sim.lastShot.by === 0 && sim.lastShot.power === 1) ok++; drift = Math.max(drift, Math.abs(sim.P[0].biasMs - 80)); }
  check(`real stroke ${late * 1000} ms late: it counts in >= 95%`, ok >= 0.95 * n, `${ok}/${n}, rhythm moved by <= ${f1(drift)} ms`); }
{ let hit = 0; for (let s = 0; s < 30; s++) { const sim = mkLab(s + 1), rng = mkRng(s); sim.debugPlace(0, 0, 12.6); const r = playBall(sim, rng, easy(rng), -230, { ...PLAYER, sigmaMs: 10, power: 0.4 }); if (r.hit) hit++; } check('a gentle, really early swing with nothing after it still returns the ball', hit >= 26, `${hit}/30`); }

console.log('5. a slice is slow, low and awkward for the opponent');
{ const R = {}; for (const shot of ['topspin', 'slice']) { const q = [], v = [], own = []; for (let m = 0; m < 6; m++) { const sim = new ArcadeSim({ seed: 40 + m, timeScale: 0.8, format: { sets: 1, gamesPerSet: 2, tiebreak: true }, players: [{ human: false, ai: { level: 0.7, style: 'baseliner' } }, { human: false, ai: { level: 0.6, style: 'baseliner' } }] }); const real = sim.swing.bind(sim); sim.swing = (i, o) => real(i, i === 0 && sim.phase === 'rally' ? { ...o, shot, power: 0.6 } : o); let mine = false, g = 0; while (sim.phase !== 'match-over' && g++ < 60000) { sim.step(1 / 60); for (const e of sim.drainEvents()) if (e.type === 'hit' && !e.serve) { if (e.by === 0) { mine = e.shot === shot; if (mine) own.push(e.speedKmh); } else if (mine) { q.push(e.quality); v.push(e.speedKmh); mine = false; } } else if (e.type === 'point') mine = false; } } R[shot] = { q: mean(q), v: mean(v), own: mean(own), n: q.length }; }
  check('slower than a topspin drive by >= 25%, and the reply is clearly worse', R.slice.own < 0.75 * R.topspin.own && R.slice.q < R.topspin.q - 0.1, `own ${f1(R.slice.own)} vs ${f1(R.topspin.own)} km/h; reply quality ${f2(R.slice.q)} vs ${f2(R.topspin.q)}, reply pace ${f1(R.slice.v)} vs ${f1(R.topspin.v)} km/h (n ${R.slice.n}/${R.topspin.n})`); }
finish();
