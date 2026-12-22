// A real person's backswing is often as fast as a gentle swing. The stroke that counts must be the forward swing. Run: node tests/backswing.test.mjs
import { createArcadeGesture } from '../cartoon/src/controller/arcade_gesture.js';
import { PhoneSim, SWING_PROFILE } from '../src/controller/simtrace.js';
let failures = 0; const check = (n, ok, i = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n} ${i}`); };
const pct = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1) + 0.5))]; };
function rally({ maxDps, S, hz, seed, gcfg = {}, sides = ['fh', 'bh', 'fh', 'fh', 'bh', 'fh'] }) {
  const sim = new PhoneSim({ hand: 'R', hz, seed, noise: 2 }), g = createArcadeGesture({ hand: 'R', ...gcfg }), ev = [], pre = [];
  const adv = (ms) => { for (const s of sim.advance(ms)) for (const e of g.push(s)) (e.type === 'swing' ? ev : e.type === 'pre' ? pre : []).push({ ...e, at: s.t }); };
  adv(1200); let t = sim.startSwing({ shot: 'topspin', side: sides[0], speed: 1, sloppy: 0.2 }); const tr = [t];
  for (let k = 1; k < sides.length; k++) {
    while (!(t.contactT && sim.tick > t.contactT + 40 && sim.script && (sim.tick - sim.script.t0) / 1000 > sim.script.prep + sim.script.hold + sim.script.D)) adv(5);
    const delta = (sim.tick - t.contactT) / 1000, hold = 0.06, dc = sim.script.D * SWING_PROFILE.tPk;
    t = sim.startSwing({ shot: ['topspin', 'flat', 'slice'][k % 3], side: sides[k], speed: 1, sloppy: 0.2, chain: true, prepS: Math.max(0.05, S - delta - hold - dc), chainMaxDps: maxDps }); tr.push(t);
  }
  while (sim.busy) adv(50); adv(1500);
  let det = 0, last = 0; const lead = [];
  for (const x of tr) {
    if (ev.some((e) => Math.abs(e.ts - x.contactT) < 90)) det++;
    const near = ev.filter((e) => e.ts > x.contactT - 700 && e.ts < x.contactT + 90); if (near.length && Math.abs(near[near.length - 1].ts - x.contactT) < 90) last++;
    const p = pre.filter((e) => e.at < x.contactT + 20 && e.at > x.contactT - 350); if (p.length) lead.push(x.contactT - p[p.length - 1].at);
  }
  return { rej: g.stats.shakeRejected, det, last, n: tr.length, extra: ev.length - det, lead };
}
const T = {};
for (const [name, gcfg] of [['before', { reopen: false, seq: false }], ['now', {}]]) for (const maxDps of [450, 700, 900]) {
  const r = T[name + maxDps] = { det: 0, n: 0, extra: 0, lead: [] };
  for (const S of [0.9, 1.2]) for (const hz of [60, 100]) for (const seed of [1, 2, 3, 4]) { const q = rally({ maxDps, S, hz, seed, gcfg }); r.det += q.det; r.n += q.n; r.extra += q.extra; r.rej = (r.rej || 0) + q.rej; r.lead.push(...q.lead); }
  console.log(`  ${name.padEnd(7)} backswing up to ${maxDps} deg/s: real strokes detected ${r.det}/${r.n}, backswing events ${r.extra}, shake-guard rejections ${r.rej}, onset ${pct(r.lead, 0.5)?.toFixed(0)} ms before the peak (p10 ${pct(r.lead, 0.1)?.toFixed(0)})`);
}
for (const [m, q] of [[450, 97], [700, 97], [900, 94]]) check(`backswing up to ${m} deg/s: >= ${q}% of the real strokes are detected`, T['now' + m].det >= q / 100 * T['now' + m].n, `${T['now' + m].det}/${T['now' + m].n} (before ${T['before' + m].det})`);
check('the onset message leaves at least 45 ms before the peak in the median', pct(T.now700.lead, 0.5) >= 45, `${pct(T.now700.lead, 0.5).toFixed(0)} ms`);
console.log(failures ? `${failures} FAILED` : 'ALL PASSED'); process.exit(failures ? 1 : 0);
