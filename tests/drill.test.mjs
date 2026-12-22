// Lab drills driven by the modelled player. Run: node tests/drill.test.mjs
import { Drill } from '../cartoon/src/lab/drill.js';
import { mkLab, playBall, mkRng, PLAYER, mean } from './phone_model.mjs';
import { check, finish } from './engine_util.mjs';
function run(kind, sim, seed, pm) {
  const rng = mkRng(seed), d = new Drill(() => rng.next()); d.start(kind, sim);
  let g = 0;
  while (d.active && g++ < 60) {
    sim.debugPlace(0, 0, 12.6);
    const ball = d.next(); if (!ball) break;
    playBall(sim, rng, ball, 0, { ...pm, onEvent: (e) => d.onEvent(e), wantFn: kind === 'aim' ? () => { const c = d.cue(); return c.when === 'early' ? -110 : c.when === 'late' ? 110 : 0; } : null });
  }
  return d.result;
}
const midErr = (sim, pm, seed) => { const rng = mkRng(seed), t = []; sim.setTuning({ BIAS_ADAPT: 0 }); for (let k = 0; k < 30; k++) { sim.debugPlace(0, 0, 12.6); const r = playBall(sim, rng, { from: { x: 0, z: -11.5 }, target: { x: rng.range(-1.5, 1.5), z: 9 }, kmh: 88, topRpm: 2300, shot: 'topspin' }, 0, pm); if (r.hit) t.push(r.hit.timingMs / 0.8); } sim.setTuning({ BIAS_ADAPT: 1 }); return mean(t); };
for (const [name, pm] of [['typical', PLAYER], ['slow TV', { ...PLAYER, displayMs: 130 }], ['early swinger', { ...PLAYER, biasMs: -100 }], ['late swinger', { ...PLAYER, biasMs: 90 }]]) {
  const errs = [], before = midErr(mkLab(7), pm, 7);
  for (const s of [1, 2, 3, 4, 5]) { const sim = mkLab(s); const r = run('calib', sim, s, pm); check(`${name} #${s}: calibration finishes`, r && r.ok && sim.K.BIAS_ADAPT === 1, r ? `${r.biasMs} ms +-${r.spreadMs}, ${r.used} swings` : 'none'); errs.push(midErr(sim, pm, 50 + s)); }
  const worst = Math.max(...errs.map(Math.abs));
  check(`${name}: after calibration his natural swing is on time (|mean error| <= 45 ms)`, worst <= 45, `before ${before.toFixed(0)} ms, after ${errs.map((e) => e.toFixed(0)).join(', ')}`);
}
{ const sim = mkLab(9); run('calib', sim, 9, PLAYER); const r = run('aim', sim, 10, PLAYER); console.log('  ', JSON.stringify({ ...r, shots: r.shots.length })); check('aim drill: a player who follows the cues scores well', r.sidePct >= 85 && r.inPct >= 90 && r.n === 18); }
{ const sim = mkLab(9); run('calib', sim, 9, PLAYER); const rng = mkRng(3); const d = new Drill(() => rng.next()); d.start('aim', sim); while (d.active) { sim.debugPlace(0, 0, 12.6); playBall(sim, rng, d.next(), 0, { ...PLAYER, onEvent: (e) => d.onEvent(e) }); } check('aim drill: a player who never varies his timing is told so', /只差|打反/.test(d.result.advice), d.result.advice); }
{ // the stored rhythm survives the first phone swing
  const sim = mkLab(4); sim.setBias(0, 300, 12); playBall(sim, mkRng(1), { target: { x: 0, z: 9 }, kmh: 88, shot: 'topspin' }, 0, { ...PLAYER, sigmaMs: 0, biasMs: 100 }); check('a stored rhythm is not reset by the first swing', sim.P[0].biasMs > 260, sim.P[0].biasMs.toFixed(0)); }
finish();
