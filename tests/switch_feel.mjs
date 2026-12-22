// Switch-Sports-like feel: immediate swing animation, forgiving windows, serve flow, no swallowed swings, calibration, strategy.
// Run: node tests/switch_feel.mjs      (about 25 s)
import { ArcadeSim } from '../cartoon/src/engine/sim.js';
import { RemoteAdapter } from '../cartoon/src/input/remote.js';
import { compete, duel } from './engine_compete.mjs';
import { mkSim, stepOnce, stepTo, stepWhile, flush, swingAt, check, finish, mean, f1, f2, H } from './engine_util.mjs';
import { HALF } from './engine_util.mjs';

const T0 = Date.now();
const feed = (o = {}) => {
  const sim = mkSim({ seed: o.seed ?? 7, timeScale: 1 });
  sim.setLag(0, o.lag ?? 0); sim.debugPlace(0, 0, 12.65);
  sim.debugFeed(1, { target: { x: o.x ?? 1.2, z: HALF - 3.2 }, speedKmh: 98, y: 1.0 });
  return sim;
};

// ---------------------------------------------------------------- 1. immediate swing animation
console.log('1. the character swings the instant a swing arrives (time-warped to meet the ball)');
{
  const offs = [-380, -300, -200, -100, -40, 0, 60, 140, 220];
  let animOk = 0, evOk = 0, hits = 0, early = [];
  for (const off of offs) {
    const sim = feed({ seed: 11 });
    stepWhile(sim, () => !sim.P[0].plan);
    const pl = sim.P[0].plan;
    stepWhile(sim, () => sim.time < pl.tContact + off / 1000 - 1e-9);
    flush(sim);
    const lastBefore = sim.lastShot;
    sim.swing(0, { shot: 'topspin', power: 0.6 });
    const ev = sim.drainEvents(); for (const e of ev) sim.log.push(e);
    stepOnce(sim);
    const a = sim.state.players[0].anim;
    if (a.name === 'swing') animOk++;
    if (ev.some((e) => e.type === 'swingstart' && e.by === 0 && typeof e.shot === 'string' && (e.side === 'fh' || e.side === 'bh'))) evOk++;
    if (off < -150) early.push(a.phase);
    stepWhile(sim, () => sim.lastShot === lastBefore && sim.time < pl.tContact + 0.8, 3000);
    if (sim.lastShot !== lastBefore) hits++;
  }
  check('every swing (early .. late) starts the swing animation within one frame', animOk === offs.length, `${animOk}/${offs.length}`);
  check('...and emits swingstart {by, shot, side}', evOk === offs.length, `${evOk}/${offs.length}`);
  check('all of those swings connect (nothing in -380..+220 ms is a whiff)', hits === offs.length, `${hits}/${offs.length}`);
  // time-warp: an early swing winds up and meets the ball at contact (racket phase 0.5 at contact), no teleport
  const sim = feed({ seed: 11 });
  stepWhile(sim, () => !sim.P[0].plan); const pl = sim.P[0].plan;
  stepWhile(sim, () => sim.time < pl.tContact - 0.3);
  sim.swing(0, { shot: 'topspin', power: 0.6 }); flush(sim);
  const ph = [];
  while (sim.time < pl.tContact + 0.02) { stepOnce(sim); ph.push(sim.state.players[0].anim.phase); }
  const mono = ph.every((v, k) => k === 0 || v >= ph[k - 1] - 1e-6);
  check('a swing 300 ms before contact: phase rises monotonically and reaches ~0.5 at contact', mono && ph[0] < 0.4 && Math.abs(ph[ph.length - 1] - 0.5) < 0.12, `first ${f2(ph[0])} -> last ${f2(ph[ph.length - 1])}`);
  // air swing
  const s2 = mkSim({ seed: 3, timeScale: 1 }); stepWhile(s2, () => s2.phase !== 'serving'); s2.swing(0, {}); stepWhile(s2, () => s2.phase !== 'rally' || !s2.rl.live, 4000);
  const s3 = mkSim({ seed: 3, timeScale: 1 }); s3.debugPlace(0, 0, 12.65); s3.step(0.05); s3.drainEvents();
  s3.phase = 'rally'; s3.P[0].plan = null;
  s3.swing(0, { shot: 'flat' }); const e3 = s3.drainEvents(); s3.step(0.02);
  check('a swing with no ball coming is a visible air swing (swingstart air:true, anim swing, whiff noball)', e3.some((e) => e.type === 'swingstart' && e.air) && e3.some((e) => e.type === 'whiff' && e.reason === 'noball') && s3.state.players[0].anim.name === 'swing');
}

// ---------------------------------------------------------------- 2. forgiving windows
console.log('2. almost every reasonable swing returns the ball');
{
  const offs = [-400, -320, -250, -180, -120, -60, 0, 60, 120, 180, 240];
  const rows = [];
  for (const [label, src, lag] of [['keyboard', 'keyboard', 0], ['phone (lag 90 ms)', 'remote', 90]]) {
    let ok = 0, n = 0, qs = [];
    for (const off of offs) for (let s = 0; s < 3; s++) {
      const sim = feed({ seed: 20 + s, x: [-1.5, 0.5, 2.2][s], lag });
      const r = swingAt(sim, 0, off - lag, { source: src, ageMs: src === 'remote' ? lag : 0, power: 0.6 });      // offsets relative to the ideal swing moment (contact - lag)
      n++; if (r && r.hit) { ok++; qs.push([off, r.hit.quality]); }
    }
    rows.push(`${label}: ${ok}/${n} returned`);
    check(`${label}: swings from -400 to +240 ms around the ideal moment are all returned`, ok / n >= 0.97, `${ok}/${n}`);
    const near = qs.filter(([o]) => Math.abs(o) <= 60), far = qs.filter(([o]) => Math.abs(o) >= 240);
    check(`${label}: mistimes cost pace/quality before they cost a miss`, mean(far.map((x) => x[1])) < mean(near.map((x) => x[1])) - 0.05, `q near ${f2(mean(near.map((x) => x[1])))} vs far ${f2(mean(far.map((x) => x[1])))}`);
  }
  const sim = feed({ seed: 9 }); const r = swingAt(sim, 0, -520, { power: 0.6 });
  check('only a clearly-off swing (-520 ms) is a whiff', r && !r.hit);
}

// ---------------------------------------------------------------- 3. serve flow
console.log('3. serve: toss (lift / btn toss / first swing), hit swing, catch-and-retoss');
const toServing = (seed = 1) => { const sim = mkSim({ seed, timeScale: 1 }); stepWhile(sim, () => sim.phase !== 'serving'); return sim; };
{
  const sim = toServing();
  check('state.hint.canServe in the toss stage, tossUp false, text prompts the toss', sim.state.hint.canServe === true && sim.state.hint.tossUp === false && /抛球/.test(sim.state.hint.text));
  check('serveToss(i) tosses without a swing', sim.serveToss(sim.match.server) === true && sim.sv.stage === 'raise');
  flush(sim); stepOnce(sim);
  check('after the toss: tossUp true, canServe true, contactIn counts down', sim.state.hint.tossUp && sim.state.hint.canServe && sim.state.hint.contactIn > 0.3, f2(sim.state.hint.contactIn));
  check('a second serveToss is ignored', sim.serveToss(sim.match.server) === false);
  const s2 = toServing(2); s2.swing(s2.match.server, {});
  check('a swing before any toss still tosses (compatibility)', s2.sv.stage === 'raise' && s2.drainEvents().some((e) => e.type === 'toss'));
  const s3 = toServing(3); s3.serveToss(s3.match.server); stepOnce(s3); s3.swing(s3.match.server, { power: 0.8 }); flush(s3);
  stepWhile(s3, () => s3.phase === 'serving', 400);
  check('a hit swing that arrives during the toss is buffered and hits at the release (not swallowed)', s3.phase === 'rally' && s3.rl.serve && !!s3.lastShot, s3.lastShot ? `${f1(s3.lastShot.speedKmh)} km/h, ${s3.lastShot.timingMs} ms` : '-');
  // hit at -300..+300 ms around the apex
  const offs = [-300, -200, -100, 0, 100, 200, 300], res = [];
  for (const off of offs) {
    let inn = 0, n = 0, spd = [];
    for (let s = 0; s < 24; s++) {
      const sm = toServing(100 + s); const srv = sm.match.server;
      sm.serveToss(srv); stepWhile(sm, () => sm.sv.stage !== 'flight');
      stepTo(sm, sm.sv.tIdeal + off / 1000);
      const hitsBefore = sm.stats.firstServes[srv];
      sm.swing(srv, { power: 0.9 }); flush(sm);
      spd.push(sm.lastShot.speedKmh);
      stepWhile(sm, () => sm.phase === 'rally' && sm.faultCount === 0 && !sm.log.some((e) => e.type === 'bounce'), 800);
      const b = sm.log.find((e) => e.type === 'bounce');
      n++; if (sm.faultCount === 0 && b && b.in) inn++;
    }
    res.push({ off, rate: inn / n, kmh: mean(spd) });
  }
  console.log('   hit at apex +ms:  ' + res.map((r) => String(r.off).padStart(6)).join(' '));
  console.log('   serve in %:       ' + res.map((r) => (100 * r.rate).toFixed(0).padStart(6)).join(' '));
  console.log('   first serve km/h: ' + res.map((r) => f1(r.kmh).padStart(6)).join(' '));
  check('hit anywhere from -300 to +300 ms around the contact height: in-rate >= 70 % everywhere, >= 80 % near it', res.every((r) => r.rate >= 0.7) && res.filter((r) => Math.abs(r.off) <= 100).every((r) => r.rate >= 0.8), res.map((r) => (100 * r.rate).toFixed(0)).join('/'));
  const top = Math.max(...res.map((r) => r.kmh));
  check('the fastest serve is at the contact height; earlier / later are slower', res.filter((r) => Math.abs(r.off) <= 100).some((r) => r.kmh >= top - 1) && res[0].kmh < top - 10 && res[res.length - 1].kmh < top - 6, f1(top));
  // timing still picks wide vs T
  const xs = [-100, 0, 120].map((off) => { const sm = toServing(7); const srv = sm.match.server; sm.serveToss(srv); stepWhile(sm, () => sm.sv.stage !== 'flight'); stepTo(sm, sm.sv.tIdeal + off / 1000); sm.swing(srv, { power: 0.9 }); flush(sm); return Math.abs(sm.lastShot.target.x - sm._serveGeom(sm.P[srv]).cx); });
  check('serve timing still chooses the placement (early .. late spans T <-> wide)', Math.max(...xs) - Math.min(...xs) > 0.7, xs.map(f2).join(' / '));
  // no hit: caught + re-tossed, no fault
  const sc = toServing(5); const srv = sc.match.server; sc.serveToss(srv);
  stepWhile(sc, () => sc.sv.stage !== 'flight'); const tAp = sc.sv.tApex;
  stepWhile(sc, () => sc.sv.stage === 'flight', 2000);
  const caught = sc.log.find((e) => e.type === 'whiff' && e.reason === 'toss');
  check('no hit after the apex: the ball is caught (whiff reason toss), stage back to wait, no fault', !!caught && sc.sv.stage === 'wait' && sc.faultCount === 0 && !sc.log.some((e) => e.type === 'call'), `caught ${f2(sc.time - tAp)} s after the apex`);
  check('...within ~1 s of the apex', sc.time - tAp <= 1.05);
  stepOnce(sc);
  check('...and the server can toss and hit again at once', sc.state.hint.canServe && !sc.state.hint.tossUp && sc.serveToss(srv) && (stepWhile(sc, () => sc.sv.stage !== 'flight'), sc.swing(srv, {}), sc.phase === 'rally'));
  // remote adapter
  const sr = toServing(6); const sent = []; const host = { send: (m) => { sent.push(m); return true; } };
  const ra = new RemoteAdapter(sr, sr.humanIdx ?? 0, host); sr.humanIdx = sr.match.server;
  const ra2 = new RemoteAdapter(sr, sr.match.server, host);
  ra2.handle({ t: 'btn', id: 'toss' }); sr.step(0.02); ra2.notify(sr.drainEvents(), sr.state);
  check('RemoteAdapter maps btn toss to sim.serveToss', sr.sv.stage === 'raise' || sr.sv.stage === 'flight');
  check('phone state carries tossUp / canServe', sent.some((m) => m.t === 'state' && m.tossUp === true && m.canServe === true));
  const sq = mkSim({ seed: 8, timeScale: 1 }); const rq = new RemoteAdapter(sq, sq.match.server, host);
  stepWhile(sq, () => sq.phase !== 'serve-prep', 10); rq.handle({ t: 'swing', shot: 'topspin', power: 0.7, ageMs: 80 });
  stepWhile(sq, () => sq.phase !== 'serving', 400);
  check('a phone swing during the serve preparation is not swallowed: it tosses as soon as the server may', sq.sv.stage === 'raise');
}

// ---------------------------------------------------------------- 4. nothing swallowed
console.log('4. no swing swallowed');
{
  let swings = 0, starts = 0;
  const sim = mkSim({ seed: 31, timeScale: 1 }); sim.setLag(0, 60);
  const gaps = [0.1, 0.14, 0.2, 0.3, 0.12, 0.5, 0.16];
  for (let k = 0; k < 25; k++) {
    stepWhile(sim, () => sim.phase !== 'rally', 4000);
    sim.debugFeed(1, { target: { x: (k % 3 - 1) * 1.5, z: HALF - 3.2 }, speedKmh: 95, y: 1.0 });
    stepWhile(sim, () => !sim.P[0].plan, 600);
    if (!sim.P[0].plan) continue;
    const tc = sim.P[0].plan.tContact;
    // swing 1 hits; swing 2 follows `gap` after the contact (the follow-through is still on screen): it must show a swing too
    const gap = gaps[k % gaps.length];
    for (const [when, label] of [[tc - 0.2, 'hit'], [tc + gap, 'next']]) {
      stepTo(sim, when); flush(sim);
      const before = sim.log.length; swings++;
      sim.swing(0, { shot: 'topspin', power: 0.6, source: 'remote', ageMs: 60 });
      flush(sim);
      if (sim.log.slice(before).some((e) => e.type === 'swingstart')) starts++;
    }
    stepWhile(sim, () => sim.time < tc + 0.7, 1500);
  }
  check('every swing produces a swing animation event, also 100-500 ms after the previous one', starts === swings, `${starts}/${swings}`);
  const hitsN = sim.log.filter((e) => e.type === 'hit' && e.by === 0).length;
  check('a swing right after a hit does not disturb the rally', hitsN >= 20, `${hitsN}/25 balls returned`);
}

// ---------------------------------------------------------------- 5. calibration and strategy
console.log('5. calibration: casual player (sigma 70 ms, reaction 120 ms) vs AI level');
{
  const target = { 0.2: 66, 0.5: 52, 0.8: 39 }, res = {};
  const N = { 0.2: 12, 0.5: 20, 0.8: 12 };
  console.log('   AI level   bot pts%  (target)   mean rally   points');
  for (const lv of [0.2, 0.5, 0.8]) {
    const R = compete({ kind: 'tactical', level: lv, n: N[lv], seedBase: 200 + Math.round(lv * 10) });
    res[lv] = R;
    console.log(`   ${lv.toFixed(2).padStart(7)}   ${f1(100 * R.won / R.pts).padStart(7)}   ${String(target[lv]).padStart(6)}   ${f2(R.rally / R.pts).padStart(9)}   ${R.pts}`);
  }
  for (const lv of [0.2, 0.5, 0.8]) { const R = res[lv], p = 100 * R.won / R.pts, ci = 196 * Math.sqrt(p / 100 * (1 - p / 100) / R.pts); check(`level ${lv}: the casual bot wins about ${target[lv]} % of the points`, Math.abs(p - target[lv]) <= 8 + 0.5 * ci, `${f1(p)} +-${f1(ci)}`); }
  const rl = res[0.5].rally / res[0.5].pts;
  check('mean rally at level 0.5 is 6-10 shots', rl >= 6 && rl <= 10, f2(rl));
  const M = 22;
  const dA = duel('xcourtChange', 'changeAll', M, 3), dB = duel('wideOpen', 'middle', M, 5);
  const sh = (d) => 100 * d.wonA / d.pts;
  console.log(`   cross-court + change on short balls vs change every ball: ${f1(sh(dA))}% (${dA.pts} pts)   pull wide then open court vs middle: ${f1(sh(dB))}% (${dB.pts} pts)`);
  check('strategy: cross-court (change direction only on short balls) beats changing direction every ball', sh(dA) >= 56, f1(sh(dA)));
  check('strategy: pull wide then open court beats hitting to the middle', sh(dB) >= 51, f1(sh(dB)));
}
console.log(`\n(switch feel tests took ${((Date.now() - T0) / 1000).toFixed(1)} s)`);
finish();
