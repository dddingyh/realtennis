// Control pass (docs/CONTROL.md): can a person who WATCHES the screen and swings a phone actually place the ball, and do weak balls get punished?
// Run: node tests/control.mjs   (~40 s)
import { mkLab, playBall, mkRng, mean, sd, PLAYER } from './phone_model.mjs';
import { Bot } from './engine_compete.mjs';
import { ArcadeSim } from '../cartoon/src/engine/sim.js';
import { check, finish, f1, f2 } from './engine_util.mjs';

const easy = (r) => ({ from: { x: r.range(-2, 2), z: -11.5 }, target: { x: r.range(-1.8, 1.8), z: r.range(8, 10) }, kmh: r.range(80, 105), topRpm: 2300, shot: 'topspin' });
const wide = (r) => ({ from: { x: r.range(-1.5, 1.5), z: -11.5 }, target: { x: (r.next() < 0.5 ? -1 : 1) * r.range(3.1, 3.9), z: r.range(8, 10.5) }, kmh: r.range(90, 115), topRpm: 2300, shot: 'topspin' });

/** A session of balls; every ball the player wants left / middle / right at random. */
export function session(pm, { n = 45, ball = easy, sw = {}, I = 110, seeds = [3, 4, 5], skip = 8 } = {}) {
  const by = { L: [], M: [], R: [] }, bias = [];
  for (const s0 of seeds) {
    const rng = mkRng(s0), sim = mkLab(s0);
    for (let k = 0; k < n; k++) {
      sim.debugPlace(0, 0, 12.6);
      const c = 'LMR'[rng.int(3)];
      const r = playBall(sim, rng, ball(rng), 0, { ...pm, wantFn: (side) => (c === 'M' ? 0 : (c === 'L') === (side === 'fh') ? -I : I) }, sw);
      if (k >= skip) by[c].push(r);
    }
    bias.push(sim.P[0].biasMs);
  }
  const all = [...by.L, ...by.M, ...by.R], N = all.length, rate = (f) => 100 * all.filter(f).length / N;
  const lr = [...by.L.filter((r) => r.land).map((r) => r.land.x < 0), ...by.R.filter((r) => r.land).map((r) => r.land.x > 0)];
  const xs = (c) => by[c].filter((r) => r.land).map((r) => r.land.x);
  return { good: rate((r) => r.good), miss: rate((r) => r.missed), out: rate((r) => r.land && !r.land.in), save: rate((r) => r.hit && r.hit.save), dir: 100 * mean(lr.map(Number)), L: mean(xs('L')), M: mean(xs('M')), R: mean(xs('R')), fwd: mean(all.filter((r) => r.hit).map((r) => r.hit.contact.fwd)), bias, all };
}
const show = (n, r) => console.log(`  ${n.padEnd(34)} in ${f1(r.good)}%  miss ${f1(r.miss)}%  out ${f1(r.out)}%  save ${f1(r.save)}%  right side ${f1(r.dir)}%  L/M/R ${f1(r.L)}/${f1(r.M)}/${f1(r.R)} m  contact ${f2(r.fwd)} m in front  rhythm ${r.bias.map((b) => b.toFixed(0)).join(',')} ms`);

/** The compete bot, but on a phone: it swings at the ball it sees; the swing arrives late and its rhythm must be learned by the engine. */
export class PhoneBot extends Bot {
  constructor(sim, i, seed) { super(sim, i, 'tactical', seed, { sigma: 0 }); this.queue = []; this.pm = PLAYER; this.preT = 0; }
  tick(dt) {
    const sim = this.sim, i = this.i, real = sim.swing, p = sim.P[i], pl = p.plan;
    let cap = null;
    if (sim.phase === 'rally') sim.swing = (k, o) => { if (k === i) { cap = o; return true; } return real.call(sim, k, o); };
    super.tick(dt);
    delete sim.swing;
    if (this.sched && !this.sched.own && pl) {
      // the bot scheduled hint moment + intended offset; the hint contains the learned rhythm -> use the player's own visual moment instead
      const v = Math.max(5, Math.abs(pl.vel.z)), zc = (pl.P.z - pl.standTrue.z) * -p.facing;
      const own = (pl.kind === 'smash' ? 0.04 : (zc - this.pm.seeFwd) / v) / sim.timeScale * 1000 + this.pm.displayMs + p.lagMs;                   // real ms after the engine's raw ideal
      this.sched.own = true; this.sched.at += (own - p.biasMs + this.rng.gauss(0, this.pm.sigmaMs)) / 1000;
      this.preT = this.sched.at + (this.pm.netMs - this.pm.onsetMs) / 1000;
    }
    if (this.preT && this.real >= this.preT) { this.preT = 0; sim.swingPre(i); }
    if (cap) this.queue.push({ t: this.real + this.pm.netMs / 1000, o: cap });
    while (this.queue.length && this.real >= this.queue[0].t) sim.swing(i, { ...this.queue.shift().o, source: 'remote', ageMs: this.pm.netMs });
  }
}
export function phoneMatch(level, n, seed = 700) {
  const R = { pts: 0, won: 0, rally: 0, hits: 0, saves: 0, sp: 0, sw: 0, aiSp: 0, aiLost: 0, err: 0, whiff: 0, why: {} };
  for (let m = 0; m < n; m++) {
    const sim = new ArcadeSim({ seed: seed + m, timeScale: 0.8, format: { sets: 1, gamesPerSet: 3, tiebreak: true }, firstServer: m % 2,
      players: [{ human: true, remote: true }, { human: false, ai: { level, style: ['baseliner', 'attacker', 'netrusher', 'trickster'][m % 4] } }] });
    const bot = new PhoneBot(sim, 0, seed * 3 + m); let g = 0, sv = [0, 0];
    while (sim.phase !== 'match-over' && g++ < 180000) {
      bot.tick(1 / 60); sim.step(1 / 60);
      for (const e of sim.drainEvents()) {
        if (e.type === 'hit' && !e.serve) { if (e.by === 0) R.hits++; if (e.save) { sv[e.by] = 1; if (e.by === 0) R.saves++; } }
        else if (e.type === 'whiff' && e.by === 0 && e.reason !== 'toss') { R.whiff++; R.why[e.reason] = (R.why[e.reason] || 0) + 1; }
        else if (e.type === 'point') { R.pts++; if (e.winner === 0) R.won++; else if (e.reason === 'out' || e.reason === 'net') R.err++; if (sv[0]) { R.sp++; if (e.winner === 0) R.sw++; } if (sv[1]) { R.aiSp++; if (e.winner === 0) R.aiLost++; } sv = [0, 0]; }
      }
    }
    R.rally += sim.stats.rallies.reduce((a, b) => a + b, 0);
  }
  return R;
}

if (process.argv[1] && process.argv[1].endsWith('control.mjs')) {
  console.log('1. placement: a player who swings at the ball he sees, wants left / middle / right');
  const rows = {
    'casual (55 ms noise)': session(PLAYER), 'beginner (80 ms noise)': session({ ...PLAYER, sigmaMs: 80 }), 'slow TV (120 ms display delay)': session({ ...PLAYER, displayMs: 120 }),
    'always swings 90 ms early': session({ ...PLAYER, biasMs: -90 }), 'full power': session(PLAYER, { sw: { power: 0.95 } }), 'phone without swing onset': session({ ...PLAYER, onsetMs: 0 }),
  };
  for (const [k, r] of Object.entries(rows)) show(k, r);
  for (const [k, r] of Object.entries(rows)) check(`${k}: >= 88% of comfortable balls come back in, <= 3% missed`, r.good >= 88 && r.miss <= 3, `${f1(r.good)}% / ${f1(r.miss)}%`);
  check('casual player: >= 90% of deliberate left / right swings land on that side', rows['casual (55 ms noise)'].dir >= 90, f1(rows['casual (55 ms noise)'].dir));
  check('beginner / slow TV / early swinger: >= 82%', ['beginner (80 ms noise)', 'slow TV (120 ms display delay)', 'always swings 90 ms early'].every((k) => rows[k].dir >= 82));
  check('left and right are clearly apart (>= 3 m) and the middle stays in the middle (|x| <= 0.7)', rows['casual (55 ms noise)'].R - rows['casual (55 ms noise)'].L >= 3 && Math.abs(rows['casual (55 ms noise)'].M) <= 0.7);
  check('full power is a gamble: more errors than normal power', rows['full power'].out > rows['casual (55 ms noise)'].out + 1, `${f1(rows['full power'].out)}% vs ${f1(rows['casual (55 ms noise)'].out)}%`);
  { // a miss must be readable: on the side the player aimed at, not metres away
    const o = Object.values(rows).flatMap((r) => r.all).filter((r) => r.land && !r.land.in);
    const freak = o.filter((r) => (Math.abs(r.hit.target.x) > 1 && r.land.x * r.hit.target.x < 0) || Math.abs(r.land.x) > 6.4 || Math.abs(r.land.z) > 14);
    check('misses land just past the line the player aimed at (no freak shots)', freak.length === 0, `${o.length} misses, ${freak.length} freak`);
  }
  check('the swing onset keeps the contact in front of / beside the body', rows['casual (55 ms noise)'].fwd > rows['phone without swing onset'].fwd + 0.2 && rows['casual (55 ms noise)'].fwd > -0.35, `${f2(rows['casual (55 ms noise)'].fwd)} vs ${f2(rows['phone without swing onset'].fwd)} m`);

  console.log('2. balls that are hard to reach');
  const w = session(PLAYER, { ball: wide, n: 45 }); show('wide balls', w);
  const sv = w.all.filter((r) => r.hit && r.hit.save), svIn = sv.filter((r) => r.good);
  check('most wide balls still come back (>= 60%) and few are plain errors (<= 8% out)', w.good >= 60 && w.out <= 8, `${f1(w.good)}% / ${f1(w.out)}%`);
  check('they come back as weak, slow, high balls (saves)', sv.length >= 20 && mean(sv.map((r) => r.hit.speedKmh)) < 75 && svIn.length / sv.length > 0.9, `${sv.length} saves, ${f1(mean(sv.map((r) => r.hit.speedKmh)))} km/h, ${f1(100 * svIn.length / sv.length)}% in, ${f1(mean(svIn.map((r) => -r.land.z)))} m past the net`);

  console.log('3. backswing first, then the real swing (early / on time / late on purpose)');
  for (const off of [-0.13, 0, 0.13]) {
    let okT = 0, tot = 0;
    for (let s = 0; s < 40; s++) {
      const sim = mkLab(50 + s), rng = mkRng(s); sim.debugPlace(0, 0, 12.6); sim.setBias(0, 170);
      sim.feed(easy(rng)); while (!sim.P[0].plan) sim.step(1 / 96);
      const run = (rt) => { while (sim._rt < rt) sim.step(1 / 240); };
      const arrive = sim._rt + (sim.P[0].plan.tContact - sim.time) / 0.8 + 0.17 + off;                          // real time at which the stroke's message arrives
      const back = arrive - [0.34, 0.45, 0.6, 0.72][s % 4];
      run(back - 0.13); sim.swingPre(0); run(back); sim.swing(0, { shot: 'slice', power: 0.5, ageMs: 80, source: 'remote' });
      run(arrive - 0.12); sim.swingPre(0); run(arrive); sim.swing(0, { shot: 'topspin', power: 0.7, ageMs: 90, source: 'remote' }); tot++;
      for (let k = 0; k < 60 && (!sim.lastShot || sim.lastShot.by !== 0); k++) sim.step(1 / 96);
      const ls = sim.lastShot; if (ls && ls.by === 0 && ls.shot === 'topspin' && Math.abs(ls.timingMs / 0.8 - off * 1000) < 75) okT++; else if (process.env.DBG) console.log(s, s % 4, ls && [ls.by, ls.shot, ls.timingMs, ls.quality]);
    }
    check(`stroke ${off * 1000} ms: the forward swing counts, not the backswing`, okT >= tot * (off > 0 ? 0.85 : 0.95), `${okT}/${tot}`);          // late + a very quick backswing (0.34 s) cannot be told from an early stroke
  }

  console.log('4. matches against the AI, played on the modelled phone');
  const M = {};
  for (const lv of [0.2, 0.5, 0.8]) { const r = M[lv] = phoneMatch(lv, 12); console.log(`  AI ${lv}: player wins ${f1(100 * r.won / r.pts)}% of ${r.pts} points, rally ${f1(r.rally / r.pts)}, saves ${f1(100 * r.saves / r.hits)}% of his strokes; after a save he wins ${f1(100 * r.sw / r.sp)}%, after an AI save ${f1(100 * r.aiLost / r.aiSp)}%; own errors ${f1(100 * r.err / r.pts)}% of points, whiffs ${JSON.stringify(r.why)}`); }
  const pc = (r) => 100 * r.won / r.pts;
  check('levels: ~55-72 / 38-55 / 20-40 % of points', pc(M[0.2]) >= 53 && pc(M[0.2]) <= 74 && pc(M[0.5]) >= 36 && pc(M[0.5]) <= 57 && pc(M[0.8]) >= 18 && pc(M[0.8]) <= 42, [0.2, 0.5, 0.8].map((l) => f1(pc(M[l]))).join(' / '));
  check('rallies are 5-12 shots at 0.5', M[0.5].rally / M[0.5].pts >= 5 && M[0.5].rally / M[0.5].pts <= 12, f1(M[0.5].rally / M[0.5].pts));
  const S = [0.5, 0.8].reduce((a, l) => [a[0] + M[l].sw, a[1] + M[l].sp], [0, 0]);
  check('a save is a disadvantage but not lost: the saver wins 12-42% of those points (AI 0.5 / 0.8)', 100 * S[0] / S[1] >= 12 && 100 * S[0] / S[1] <= 42, f1(100 * S[0] / S[1]));
  finish();
}
