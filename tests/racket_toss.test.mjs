// Serve toss (phone lift) detection vs swings vs walking; toss + swing sequencing; refractory reset. Run: node tests/racket_toss.test.mjs
// Traces come from our rigid-body model (src/controller/simtrace.js: PhoneSim.startLift / startSwing); real hands will differ.
import { createArcadeGesture, ARCADE } from '../cartoon/src/controller/arcade_gesture.js';
import { PhoneSim, genSwingTrace } from '../src/controller/simtrace.js';
let failures = 0;
const check = (name, ok, info = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${info}`); };
const mk = (hz, seed, noise = 2, arm = true) => { const sim = new PhoneSim({ hand: 'R', hz, seed, noise }), g = createArcadeGesture({ hand: 'R' }); g.armToss(arm); const ev = []; return { sim, g, ev, adv: (ms) => { for (const s of sim.advance(ms)) for (const e of g.push(s)) if (e.type !== 'pre' && e.type !== 'rej') ev.push(e); } }; };
const kinds = (ev, t) => ev.filter((e) => e.type === t);

// 1. a lift alone: exactly one toss, no swing, detected mid-lift
{
  let ok = 0, n = 0, swings = 0, late = [];
  for (const h of [0.25, 0.35, 0.5]) for (const hz of [60, 100]) for (let seed = 1; seed <= 4; seed++) {
    const t = mk(hz, seed); t.adv(1500); t.sim.startLift({ h, dur: 0.45 }); t.adv(3500); n++;
    if (kinds(t.ev, 'toss').length === 1) ok++; swings += kinds(t.ev, 'swing').length; const to = kinds(t.ev, 'toss')[0]; if (to) late.push(to.ts - 1500);
  }
  check('lift (25-50 cm in 0.45 s): exactly one toss', ok === n, `(${ok}/${n})`);
  check('lift: never produces a swing event', swings === 0, `(${swings})`);
  late.sort((a, b) => a - b);
  console.log(`  toss detected ${late[0].toFixed(0)}-${late[late.length - 1].toFixed(0)} ms after the lift started (median ${late[late.length >> 1].toFixed(0)})`);
  check('toss is detected early (< 250 ms after the lift starts)', late[late.length - 1] < 250);
  const tt = mk(60, 9); tt.adv(1500); tt.sim.startLift({ h: 0.15, dur: 0.4 }); tt.adv(3000);
  check('a tiny 15 cm lift is NOT a toss (use the tap area)', kinds(tt.ev, 'toss').length === 0);
}
// 2. disarmed: nothing is reported (the detector must not leak events outside the serve)
{
  const t = mk(60, 3, 2, false); t.adv(1500); t.sim.startLift({ h: 0.4 }); t.adv(3000);
  check('not armed -> no toss event', kinds(t.ev, 'toss').length === 0);
}
// 3. swings (all four shapes, both sides) never look like a toss, and are never suppressed
{
  let fp = 0, n = 0, missed = 0, sup = 0, seed = 100;
  for (const shot of ['topspin', 'flat', 'slice', 'lob']) for (const side of ['fh', 'bh']) for (const hz of [60, 100]) for (let k = 0; k < 5; k++) {
    const { samples } = genSwingTrace({ shot, side, hz, seed: ++seed, speed: 1, sloppy: 0.3, noise: 2 });
    const g = createArcadeGesture({ hand: 'R' }); g.armToss(true); const ev = []; for (const s of samples) ev.push(...g.push(s).filter((e) => e.type !== 'pre' && e.type !== 'rej')); n++;
    if (kinds(ev, 'toss').length) fp++; if (kinds(ev, 'swing').length !== 1) missed++; sup += g.stats.tossSuppressed;
  }
  check('swings while armed: false toss on <= 3% of swings', fp / n <= 0.03, `(${fp}/${n})`);
  check('swings while armed: every swing still detected exactly once, none suppressed', missed === 0 && sup === 0, `(missed ${missed}, suppressed ${sup})`);
}
// 4. walking / waggling while armed
{
  let fp = 0, runs = 0;
  for (const hz of [60, 100]) for (const cfg of [{ bob: 0.02, f: 1.8, sway: 6, arm: 5 }, { bob: 0.03, f: 2.2, sway: 9, arm: 9 }, { bob: 0.015, f: 1.5, sway: 12, arm: 4 }])
    for (const seed of [1, 2]) { const t = mk(hz, 70 + seed); t.adv(800); t.sim.setWalk(cfg); t.adv(10000); fp += t.ev.length; runs++; }
  check('walking with the phone while armed: no toss, no swing', fp === 0, `(${runs} runs of 10 s, ${fp} events)`);
  let wp = 0, wr = 0;
  for (const hz of [60, 100]) for (const [arm, f] of [[6, 2], [10, 2.5], [14, 2.5], [17, 2]]) { const t = mk(hz, 500 + wr); t.adv(800); t.sim.setWalk({ bob: 0.004, f, sway: arm * 0.6, swayF: f * 0.9, arm }); t.adv(8000); wp += t.ev.length; wr++; }
  check('wrist waggle while armed: no toss, no swing', wp === 0, `(${wr} runs, ${wp} events)`);
}
// 4b. slow re-grip tilts
{
  let tf = 0;
  for (const hz of [60, 100]) for (const [p, r] of [[-30, 0], [30, 0], [0, 35]]) { const t = mk(hz, 31); t.adv(1500); t.sim.setTilt(p, r); t.adv(2500); t.sim.setTilt(0, 0); t.adv(2500); tf += t.ev.length; }
  check('slow tilting while armed: no events', tf === 0, `(${tf})`);
}
// 5. toss followed by the hit swing: exactly one toss + one swing, and the swing keeps its type
{
  let n = 0, ok = 0, shapeOk = 0; const gaps = [];
  for (const shot of ['topspin', 'flat', 'slice']) for (const startAt of [1000, 1100]) for (const hz of [60, 100]) for (let seed = 1; seed <= 3; seed++) {
    const t = mk(hz, seed + 10); t.adv(1500);
    t.sim.startSwing({ shot, side: 'fh', speed: 1, sloppy: 0.2 }); t.adv(startAt);          // backswing already under way ...
    t.sim.startLift({ h: 0.35, dur: 0.45, hold: 0.3, ret: 0.7 }); t.adv(3500);               // ... when the hand rises (toss)
    const to = kinds(t.ev, 'toss'), sw = kinds(t.ev, 'swing'); n++;
    if (to.length === 1 && sw.length === 1) { ok++; const gap = sw[0].ts - to[0].ts; gaps.push(gap); if (sw[0].shot === shot) shapeOk++; }
  }
  gaps.sort((a, b) => a - b);
  console.log(`  toss -> swing gap ${gaps[0].toFixed(0)}..${gaps[gaps.length - 1].toFixed(0)} ms`);
  check('toss, then a swing 0.25-0.6 s later: exactly one toss + one swing', ok === n && gaps[0] >= 200 && gaps[gaps.length - 1] <= 650, `(${ok}/${n})`);
  check('the swing after a toss keeps its shape >= 55% (lift motion pollutes the path)', shapeOk / n >= 0.55, `(${shapeOk}/${n})`);
}
// 6. refractory: a swing leaves the recogniser in its 420 ms refractory period. A hit swing whose contact is 0.3 s after the previous
//    peak (rally / re-toss) is swallowed unless the period is cleared; a detected toss clears it.
{
  const A = genSwingTrace({ shot: 'flat', side: 'fh', hz: 100, seed: 5, restMs: 800, tailMs: 100 }), B = genSwingTrace({ shot: 'flat', side: 'fh', hz: 100, seed: 6, restMs: 800, tailMs: 600 });
  const TA = A.truth.contactT, TB = B.truth.contactT, cut = TA + 100;
  const a = A.samples.filter((s) => s.t <= cut);
  const b = B.samples.filter((s) => s.t >= TB - 300).map((s) => ({ ...s, t: s.t - (TB - 300) + cut + 10 }));       // B's contact lands ~210 ms after the cut = 310 ms after A's
  const run = (clearAtCut) => {
    const g = createArcadeGesture({ hand: 'R', reopen: false, seq: false }); const ev = [];
    for (const s of a) ev.push(...g.push(s).filter((e) => e.type !== 'pre' && e.type !== 'rej'));
    if (clearAtCut) g.rec.clearRefractory();
    for (const s of b) ev.push(...g.push(s).filter((e) => e.type !== 'pre' && e.type !== 'rej'));
    return kinds(ev, 'swing').length;
  };
  const without = run(false), withClear = run(true);
  console.log(`  swing, then a second contact 0.31 s after the first peak: ${without} event(s) with the refractory period, ${withClear} after clearRefractory()`);
  check('setup: refractory really swallows a swing 0.3 s after another', without === 1);
  check('clearRefractory() lets the hit swing through', withClear === 2);
  let cleared = 0; const t = mk(60, 3); const orig = t.g.rec.clearRefractory; t.g.rec.clearRefractory = () => { cleared++; return orig(); };
  t.adv(1500); t.sim.startLift({ h: 0.4 }); t.adv(1500);
  check('a detected toss clears the refractory period by itself', cleared === 1);
}
console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED'); process.exit(failures ? 1 : 0);
