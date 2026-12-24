// Competitive tuning of the first-person page: the players get to the ball, the net means volleys. node tests/rally.test.mjs
import { ArcadeSim } from '../cartoon/src/engine/sim.js'; import { realPace, RALLY } from '../cartoon/src/engine/tuning.js'; import { rng } from './real_motion.mjs';
let bad = 0; const ok = (c, m) => { console.log(`  ${c ? 'ok  ' : 'FAIL'} ${m}`); if (!c) bad++; }, med = (a) => a.sort((x, y) => x - y)[a.length >> 1];
function play(net, extra = RALLY) {
  const R = { hits: 0, reach: 0, v: [], net: 0, air: 0, srv: 0, ret: 0, pts: 0, won: 0 };
  for (let sd = 1; sd <= 5; sd++) {
    const r = rng(sd * 7 + 3), sim = new ArcadeSim({ seed: sd, timeScale: 1, tuning: { ...realPace(0.8), ...extra, BIAS_ADAPT: 0 }, format: { sets: 1, games: 4, tiebreak: true }, players: [{ human: true, sided: true, remote: true }, { human: false, ai: { level: 0.35 } }] }), p = sim.P[0]; p.biasOn = true; p.biasMs = 40; p.lagInit = true; p.lagMs = 45; let id, j = 0, last = null;
    for (let k = 0; k < 240 * 150 && sim.state.match.winner == null; k++) {
      sim.step(1 / 240); const pl = p.plan; if (sim.phase === 'serving' && sim.match.server === 0) { if (sim.sv.stage === 'wait') sim.serveToss(0); else if (sim.sv.stage === 'flight' && sim.time > sim.sv.tIdeal) sim.swing(0, { shot: 'flat', power: 0.7, source: 'keyboard' }); }
      if (net && sim.phase === 'rally' && sim.rl.shots >= 2 && p.zone === 'base') sim.setNet(0, true);
      if (pl && !pl.swing) { const n = Math.round(pl.tContact * 5); if (n !== id) { id = n; j = r.n() * 0.04; } if (sim.time >= pl.tContact + 0.095 + j) sim.swing(0, { shot: 'topspin', power: 0.62, ageMs: 45, source: 'remote', sure: true, habitMs: 55, side: pl.side, dirX: Math.max(-1, Math.min(1, r.n() * 0.5)) }); }
      for (const e of sim.drainEvents()) { if (e.type === 'hit') { if (e.serve) { if (e.by === 0) R.srv++; } else if (e.by === 0) { R.hits++; if (p.zone !== 'base') { R.net++; if (e.shot === 'volley' || e.shot === 'smash') R.air++; } } else { R.v.push(e.speedKmh); if (last && last.serve && last.by === 0) R.ret++; } last = e; } if (e.type === 'whiff' && e.by === 0 && e.reason === 'reach') R.reach++; if (e.type === 'point') { R.pts++; if (e.winner === 0) R.won++; } }
    }
  } return R;
}
const a = play(false), old = play(false, {}), n = play(true); ok(a.reach / a.hits < 0.02, `balls nobody can reach: ${(100 * a.reach / a.hits).toFixed(1)} % (before: ${(100 * old.reach / old.hits).toFixed(1)} %)`); ok(med(a.v) > 98 && med(a.v) > med(old.v) + 8, `pace of the opponent ${med(a.v).toFixed(0)} km/h (before: ${med(old.v).toFixed(0)})`); ok(a.ret / a.srv > 0.85, `the opponent returns ${(100 * a.ret / a.srv).toFixed(0)} % of the serves`); ok(n.air / n.net > 0.6, `at the net ${(100 * n.air / n.net).toFixed(0)} % of the balls are taken out of the air`); ok(n.won / n.pts > 0.35 && n.won / n.pts < 0.8, `coming in is neither a gift nor a mistake: ${(100 * n.won / n.pts).toFixed(0)} % of the points`);
console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); process.exit(bad ? 1 : 0);
