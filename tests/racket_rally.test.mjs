// Rally rhythm (swings 0.8-1.5 s apart, back-to-back strokes) + peak->emit delay before/after. Run: node tests/racket_rally.test.mjs
// Synthetic traces: PhoneSim chained swings (each backswing starts from the previous follow-through, backswing peak speed capped at chainMaxDps).
import { createArcadeGesture } from '../cartoon/src/controller/arcade_gesture.js';
import { PhoneSim, SWING_PROFILE, genSwingTrace } from '../src/controller/simtrace.js';
let failures = 0;
const check = (name, ok, info = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${info}`); };
const pct = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1) + 0.5))]; };

// n strokes whose CONTACTS are S seconds apart (as far as the backswing speed cap allows)
function rally({ S, maxDps, n = 6, hz = 60, seed = 1, gcfg = {}, sides = ['fh', 'fh', 'bh', 'fh', 'bh', 'fh'], shots = ['topspin', 'flat', 'slice', 'topspin', 'flat', 'lob'] }) {
  const sim = new PhoneSim({ hand: 'R', hz, seed, noise: 2 }), g = createArcadeGesture({ hand: 'R', ...gcfg }), ev = [];
  const adv = (ms) => { for (const s of sim.advance(ms)) for (const e of g.push(s)) if (e.type === 'swing') ev.push(e); };
  adv(1200);
  let t = sim.startSwing({ shot: shots[0], side: sides[0], speed: 1.0, sloppy: 0.2 }); const truths = [t];
  for (let k = 1; k < n; k++) {
    while (!(t.contactT && sim.tick > t.contactT + 40 && sim.script && (sim.tick - sim.script.t0) / 1000 > sim.script.prep + sim.script.hold + sim.script.D)) adv(5);
    const delta = (sim.tick - t.contactT) / 1000, hold = 0.1, dc = sim.script.D * SWING_PROFILE.tPk;
    t = sim.startSwing({ shot: shots[k], side: sides[k], speed: 1.0, sloppy: 0.2, chain: true, prepS: Math.max(0.05, S - delta - hold - dc), chainMaxDps: maxDps }); truths.push(t);
  }
  while (sim.busy) adv(50); adv(1500);
  const used = new Set(); let det = 0;
  for (const tr of truths) { const i = ev.findIndex((e, j) => !used.has(j) && Math.abs(e.ts - tr.contactT) < 120); if (i >= 0) { used.add(i); det++; } }
  return { det, n, extra: ev.length - det, rej: g.stats.shakeRejected, gaps: truths.slice(1).map((x, i) => x.contactT - truths[i].contactT) };
}

const rows = [];
const FH = ['fh', 'fh', 'fh', 'fh', 'fh', 'fh'];
for (const [label, gcfg, sides] of [['now, fh-only', {}, FH], ['now, fh/bh mix', {}, undefined], ['before, fh-only', { shakeRestMs: 1e9 }, FH]]) {
  for (const maxDps of [300, 450]) for (const S of [1.0, 1.5]) {
    let det = 0, n = 0, extra = 0, rej = 0; const gaps = [];
    for (const seed of [1, 2, 3]) for (const hz of [60, 100]) { const r = rally({ S, maxDps, seed, hz, gcfg, sides }); det += r.det; n += r.n; extra += r.extra; rej += r.rej; gaps.push(...r.gaps); }
    rows.push({ label, maxDps, S, det, n, extra, rej, gap: pct(gaps, 0.5) });
    console.log(`  ${label.padEnd(16)} backswing<=${maxDps} dps  target spacing ${S.toFixed(1)} s (median realised ${(pct(gaps, 0.5) / 1000).toFixed(2)} s): detected ${det}/${n}, extra events ${extra}, shake-guard rejections ${rej}`);
  }
}
const now = rows.filter((r) => r.label.startsWith('now')), before = rows.filter((r) => r.label.startsWith('before'));
const nowFh = rows.filter((r) => r.label === 'now, fh-only');
const tot = (rs) => [rs.reduce((a, r) => a + r.det, 0), rs.reduce((a, r) => a + r.n, 0)];
console.log(`  TOTAL now ${tot(now).join('/')}  before ${tot(before).join('/')}`);
check('rally rhythm (contacts 1.15-1.6 s apart, back-to-back strokes): >= 99% of swings detected', tot(now)[0] / tot(now)[1] >= 0.99, `(${tot(now).join('/')})`);
check('rally rhythm, forehand rally with backswing up to 450 dps (realised ~1.15-1.2 s): all detected, <= 1 phantom swing in 144', tot(nowFh)[0] === tot(nowFh)[1] && nowFh.reduce((a, r) => a + r.extra, 0) <= 1, `(${tot(nowFh).join('/')}, ${nowFh.reduce((a, r) => a + r.extra, 0)} phantom)`);
console.log('  known limit: a mixed fh/bh rally squeezed to ~1.28 s needs backswings > 320 deg/s; one such backswing (1 of 72) is itself reported as a weak swing and its refractory period then swallows the real one');
check('regression guard: without the "rest ends a waving train" rule second swings were being swallowed', tot(before)[0] < tot(before)[1] * 0.8, `(${tot(before).join('/')})`);
check('realised contact spacings reach <= 1.3 s (fastest the backswing cap allows)', rows.some((r) => r.gap <= 1300));

// ---- peak -> emit delay, before vs after (decisionMs 20 / dropFrac .75 / forceMult 2.2 were the old settings)
const OLD = { decisionMs: 20, dropFrac: 0.75, forceMult: 2.2 }, NEW = {};
const res = {};
for (const [name, cfg] of [['before', OLD], ['after', NEW]]) {
  const r = { d60: [], d100: [], ok: 0, n: 0, ts: [], pk: [], typ: 0 }; let seed = 7000;
  for (const st of [{ sloppy: 0, speed: 1, noise: 1 }, { sloppy: 0.6, speed: 0.85, noise: 2 }, { sloppy: 0.3, speed: 1.4, noise: 4 }]) for (const hand of ['R', 'L']) for (const hz of [60, 100]) for (const shot of ['topspin', 'flat', 'slice', 'lob']) for (const side of ['fh', 'bh']) for (let k = 0; k < 2; k++) {
    const tr = genSwingTrace({ shot, side, hand, hz, seed: ++seed, ...st }); const g = createArcadeGesture({ hand, ...cfg }); const ev = []; for (const s of tr.samples) ev.push(...g.push(s)); r.n++;
    if (ev.length === 1) { r.ok++; (hz === 60 ? r.d60 : r.d100).push(ev[0].emitDelayMs); r.ts.push(Math.abs(ev[0].ts - tr.truth.contactT)); r.pk.push(ev[0].speedDps / tr.truth.peakDps); if (ev[0].shot === shot) r.typ++; }
  }
  res[name] = r;
  console.log(`  ${name.padEnd(6)}: exactly-once ${r.ok}/${r.n}, shape ${(100 * r.typ / r.ok).toFixed(1)}%  peak->emit @60 Hz median ${pct(r.d60, .5).toFixed(1)} p95 ${pct(r.d60, .95).toFixed(1)} ms | @100 Hz median ${pct(r.d100, .5).toFixed(1)} p95 ${pct(r.d100, .95).toFixed(1)} ms | ts err p95 ${pct(r.ts, .95).toFixed(1)} ms | measured/true peak p5 ${pct(r.pk, .05).toFixed(3)}`);
}
check('emit delay: median at least 12 ms lower than before', pct(res.before.d60, .5) - pct(res.after.d60, .5) >= 12 && pct(res.before.d100, .5) - pct(res.after.d100, .5) >= 12);
check('emit delay: p95 <= 45 ms at 60 and 100 Hz (also with 4x gyro noise)', pct(res.after.d60, .95) <= 45 && pct(res.after.d100, .95) <= 45);
check('faster emit costs nothing: detection, shape, timestamp, peak', res.after.ok === res.after.n && res.after.typ >= res.before.typ - 2 && pct(res.after.ts, .95) <= 6 && pct(res.after.pk, .05) >= 0.97);
console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED'); process.exit(failures ? 1 : 0);
