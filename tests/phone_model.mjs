// A realistic model of a person playing with the phone while WATCHING the screen (not the sim's internal ideal moment).
//   display latency -> the player sees the ball `displayMs` late; he swings so that the racket would meet the ball he sees at
//   `seeFwd` metres in front of the body, plus his intended early/late offset, a personal rhythm bias and noise;
//   the swing message then needs `netMs` +- jitter to arrive (ageMs is known to the host up to a few ms).
import { ArcadeSim } from '../cartoon/src/engine/sim.js';
import { RNG } from '../src/game/rng.js';

export const PLAYER = { displayMs: 45, seeFwd: 0.7, biasMs: 0, sigmaMs: 55, netMs: 80, jitterMs: 15, power: 0.6, onsetMs: 95 };      // onsetMs: the phone announces the swing this long before its peak (swingpre)
export const H = 1 / 120;

export function mkLab(seed = 1, tuning = {}, o = {}) {
  return new ArcadeSim({ seed, timeScale: o.timeScale ?? 0.8, tuning, players: [{ human: true, hand: o.hand || 'R', name: 'A', remote: true }, { human: true, hand: 'R', name: 'M' }] });
}
/** Feed one ball and let the modelled person return it. intentMs = deliberate early(-)/late(+) offset in real ms.
 *  Returns {hit, land:{x,z,in}, net, whiff, plan} */
export function playBall(sim, rng, ball, intentMs, pm = PLAYER, sw = {}) {
  const ts = sim.timeScale;
  sim.feed(ball);
  const p = sim.P[0], ev = [];
  let tSwing = null, age = 0, sent = false, preAt = null, rt = 0, rArr = null;
  const out = { hit: null, land: null, net: false, whiff: null, side: null, margin: null, kind: null };
  let noise = rng.gauss(0, pm.sigmaMs) + pm.biasMs + intentMs, wanted = false;
  const t0 = sim.time;
  while (sim.time - t0 < 7) {
    const pl = p.plan;
    if (pl && !sent && rArr === null) {
      out.side = pl.side; out.margin = pl.margin; out.kind = pl.kind;
      if (pm.wantFn && !wanted) { wanted = true; noise += pm.wantFn(pl.side); }
      const v = Math.max(5, Math.abs(pl.vel.z));
      // moment (sim s) the REAL ball is seeFwd in front of the planned stand, seen displayMs later
      const zc = (pl.P.z - pl.standTrue.z) * -p.facing;                    // planned contact distance in front of the body
      tSwing = pl.tContact + (pl.kind === 'smash' ? 0.04 : (zc - pm.seeFwd) / v) + pm.displayMs / 1000 * ts + noise / 1000 * ts;
      if (!age) age = Math.max(10, pm.netMs + rng.gauss(0, pm.jitterMs));
      if (rArr === null && sim.time >= tSwing) rArr = rt + age / 1000;                      // the message travels in REAL time (the sim may be slowed meanwhile)
      if (preAt === null && pm.onsetMs && sim.time >= tSwing - (pm.onsetMs - pm.netMs) / 1000 * ts) { preAt = rt; if (sim.swingPre) sim.swingPre(0); }
    }
    if (rArr !== null && !sent && rt >= rArr) {
      sent = true;
      sim.swing(0, { shot: sw.shot || 'topspin', power: sw.power ?? pm.power, ageMs: age, source: 'remote', side: sw.side });
    }
    sim.step(H / ts); rt += H / ts;
    for (const e of sim.drainEvents()) {
      if (pm.onEvent) pm.onEvent(e);
      if (e.type === 'hit' && e.by === 0) out.hit = e;
      else if (e.type === 'whiff' && e.by === 0) out.whiff = e.reason;
      else if (out.hit && e.type === 'net' && !e.cord) out.net = true;
      else if (out.hit && e.type === 'bounce' && !out.land) out.land = { x: e.pos.x, z: e.pos.z, in: e.in };
      else if (e.type === 'point') ev.push(e);
    }
    if (out.land || out.net || ev.length) break;
  }
  out.missed = !out.hit;
  out.good = !!(out.land && out.land.in && out.land.z < 0 && !out.net);
  return out;
}
export const mkRng = (s) => new RNG(s);
export const mean = (a) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN;
export const sd = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };
