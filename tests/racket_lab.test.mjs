// Racket lab: protocol additions (pose / swingdbg / mode / btn toss+recenter, old messages unchanged) and the accuracy-test logic.
// Run: node tests/racket_lab.test.mjs
import { sanitize } from '../src/net/protocol.js';
import { AccuracyTest, STEPS } from '../cartoon/src/racketlab/accuracy.js';
let failures = 0;
const check = (name, ok, info = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${info}`); };
const J = (m) => sanitize(JSON.parse(JSON.stringify(m)));

// ---- protocol
let s = J({ t: 'pose', q: [0, 0, 0, 1], w: [10, -20, 30], a: [0.1, 9, -3], ts: 1234.5 });
check('pose passes with q/w/a/ts', s && s.t === 'pose' && s.q.length === 4 && s.w[1] === -20 && s.a[1] === 9 && s.ts === 1234.5);
check('pose with a bad quaternion is rejected', J({ t: 'pose', q: [0, 0, 1], w: [0, 0, 0], a: [0, 0, 0] }) === null && J({ t: 'pose', q: [0, 0, 'x', 1] }) === null && J({ t: 'pose' }) === null);
s = J({ t: 'pose', q: [5, 0, 0, 1], w: [1e9, 0, 0], a: [NaN, 0, 0], ts: 1 });
check('pose values are clamped; non-finite a -> zeros', s.q[0] === 1 && s.w[0] === 20000 && s.a[0] === 0, JSON.stringify(s));
s = J({ t: 'swingdbg', shot: 'topspin', rawShot: 'flat', side: 'fh', power: 0.7, conf: 0.9, speedDps: 640, rise: 12.3, face: -4, emitDelayMs: 31, unsure: false, ts: 99, seq: 4 });
check('swingdbg keeps all fields', s && s.shot === 'topspin' && s.rawShot === 'flat' && s.side === 'fh' && s.speedDps === 640 && s.rise === 12.3 && s.emitDelayMs === 31 && s.seq === 4 && s.unsure === false);
s = J({ t: 'swingdbg', shot: 5, side: 'zz', power: 9, conf: -1 });
check('swingdbg junk is neutralised', s && s.shot === '' && s.side === '' && s.power === 1 && s.conf === 0);
check('mode', J({ t: 'mode', pose: true }).pose === true && J({ t: 'mode', pose: 0 }).pose === false && J({ t: 'mode' }).pose === false);
check('btn toss / recenter accepted', J({ t: 'btn', id: 'toss' }).id === 'toss' && J({ t: 'btn', id: 'recenter' }).id === 'recenter');
check('unknown btn id still rejected', J({ t: 'btn', id: 'format-disk' }) === null);
check('old btn ids unchanged', J({ t: 'btn', id: 'net', value: 'toggle' }).value === 'toggle' && J({ t: 'btn', id: 'serve' }).id === 'serve' && J({ t: 'btn', id: 'pause' }).id === 'pause');
check('old swing / tilt / hello / state / fb still pass', J({ t: 'swing', shot: 'flat', side: 'fh', power: 0.5, ts: 1 }).shot === 'flat' && J({ t: 'tilt', x: 2, z: 0 }).x === 1 &&
  J({ t: 'hello', v: 1, hand: 'L' }).hand === 'L' && J({ t: 'state', phase: 'serving', youServe: true, tossUp: true }).tossUp === true && J({ t: 'fb', timing: 'perfect' }).timing === 'perfect');

// ---- accuracy test
{
  const t = new AccuracyTest({ rounds: 2 });
  check('idle before start', !t.running && t.step === null && t.total === 12);
  t.start(0, 1);
  const order = []; let now = 1000;
  const ans = { topspin: ['topspin', 'fh'], flat: ['flat', 'fh'], slice: ['topspin', 'fh'] /* wrong on purpose */, lob: ['lob', 'fh'], fh: ['flat', 'fh'], bh: ['flat', 'fh'] /* wrong side */ };
  while (t.running) { const st = t.step; order.push(st.id); const [shot, side] = ans[st.id]; t.onSwing({ shot, side, power: 0.6, conf: 0.9, speedDps: 600, rise: 5, face: 0, emitDelayMs: 30, unsure: false }, now); now += 1500; }
  check('prompts run in the documented order', order.join() === 'topspin,flat,slice,lob,fh,bh', order.join());
  check('finished after one round', t.finished && !t.running && t.items.length === 6);
  const c = t.confusion(), sm = t.summary();
  check('confusion: slice answered as topspin', c.shots.slice.topspin === 1 && c.shots.slice.slice === 0 && c.shots.topspin.topspin === 1);
  check('side confusion: backhand prompt answered fh', c.sides.bh.fh === 1 && c.sides.fh.fh === 1);
  check('summary: shot 3/4, side 1/2', sm.shotOk === 3 && sm.shotN === 4 && sm.sideOk === 1 && sm.sideN === 2 && sm.missed === 0);
  const j = JSON.parse(JSON.stringify(t.toJSON({ ua: 'x' })));
  check('toJSON: items + confusion + summary + meta', j.items.length === 6 && j.confusion.shots.flat.flat === 1 && j.summary.shotN === 4 && j.ua === 'x' && j.kind === 'racket-lab-accuracy');
}
{
  const t = new AccuracyTest({ rounds: 1, settleMs: 900, timeoutMs: 5000 }); t.start(0, 1);
  const sw = { shot: 'topspin', side: 'fh', power: 0.5, conf: 0.5, speedDps: 500 };
  check('first swing recorded', !!t.onSwing(sw, 100));
  check('a swing within the settle window (follow-through / duplicate) is ignored', t.onSwing(sw, 600) === null && t.items.length === 1);
  check('skip records a miss', t.skip(2000).missed === true && t.items.length === 2);
  check('timeout records a miss', t.tick(2000 + 5100) && t.items.length === 3 && t.items[2].missed);
  t.onSwing(sw, 9000); t.onSwing(sw, 11000); t.onSwing(sw, 13000);
  check('misses appear in the none column', t.confusion().shots.flat.none === 1 && t.confusion().shots.slice.none === 1 && t.summary().missed === 2);
  check('stop() ends a run', (() => { const u = new AccuracyTest(); u.start(0); u.stop(); return !u.running; })());
  check('STEPS list is the six prompts', STEPS.map((x) => x.label).join() === '上旋,平击,切削,挑高,正手,反手');
}
console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED'); process.exit(failures ? 1 : 0);
