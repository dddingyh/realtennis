// Racket lab: pose stream shape / rate from synthetic traces, frame conversion, recenter maths, PoseTrack. Run: node tests/racket_pose.test.mjs
import { createArcadeGesture } from '../cartoon/src/controller/arcade_gesture.js';
import { PhoneSim, genSwingTrace } from '../src/controller/simtrace.js';
import { sanitize } from '../src/net/protocol.js';
import { qrot, qmul, qyaw, headingOf, recenterFix, applyYaw, pitchDeg, PoseTrack, qnormalize, DEG } from '../cartoon/src/racketlab/racketmath.js';
let failures = 0;
const check = (name, ok, info = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${info}`); };

// the app's streaming loop (cartoon/src/controller/app.js streamPose): rate-limited to ~60 Hz
function stream(samples, g, clockOffset = 0) {
  const out = [];
  for (const s of samples) { g.push(s); const p = g.poseIfDue(60); if (!p) continue; out.push({ t: 'pose', q: p.q, w: p.w, a: p.a, ts: p.ts + clockOffset }); }
  return out;
}

// ---------------------------------------------------------------- 1. stream shape and rate
for (const hz of [60, 100, 200]) {
  const { samples } = genSwingTrace({ shot: 'topspin', side: 'fh', hz, seed: 5, restMs: 500, tailMs: 500 });
  const g = createArcadeGesture({ hand: 'R' });
  const msgs = stream(samples, g);
  const dur = (samples[samples.length - 1].t - samples[0].t) / 1000, rate = msgs.length / dur;
  check(`pose stream @${hz} Hz sensor: ~60 msgs/s (never above 67)`, rate >= 55 && rate <= 67, `(${rate.toFixed(1)}/s, ${msgs.length} msgs)`);
  const ok = msgs.every((m) => { const s = sanitize(JSON.parse(JSON.stringify(m))); return s && s.t === 'pose' && s.q.length === 4 && s.w.length === 3 && s.a.length === 3 && Math.abs(Math.hypot(...s.q) - 1) < 2e-3; });
  check(`pose messages survive JSON + sanitize, unit quaternions @${hz} Hz`, ok);
  check('pose timestamps strictly increasing', msgs.every((m, i) => i === 0 || m.ts > msgs[i - 1].ts));
  check('pose message is small (< 200 bytes)', JSON.stringify(msgs[10]).length < 200, `(${JSON.stringify(msgs[10]).length} B)`);
}
{
  const g = createArcadeGesture({ hand: 'R' });
  check('pose() is null before the first sample', g.pose() === null && g.recenter() === false);
}

// ---------------------------------------------------------------- 2. frame conversion: the phone's ready pose (head forward + 30 deg up) must come out as forward = -z, up = +y
for (const hand of ['R', 'L']) {
  const sim = new PhoneSim({ hand, hz: 60, seed: 3, noise: 1 }), g = createArcadeGesture({ hand });
  for (const s of sim.advance(1500)) g.push(s);
  g.recenter();
  const p = g.pose(), ax = qrot(qnormalize(p.q), [0, 1, 0]), n = qrot(qnormalize(p.q), [0, 0, 1]);
  check(`${hand}: racket axis after recenter points forward (-z) and 30 deg up`, Math.abs(ax[0]) < 0.06 && Math.abs(ax[1] - 0.5) < 0.06 && ax[2] < -0.82, JSON.stringify(ax.map((x) => +x.toFixed(2))));
  check(`${hand}: heading is 0 after recenter, pitch ~30 deg`, Math.abs(headingOf(qnormalize(p.q)) / DEG) < 4 && Math.abs(pitchDeg(qnormalize(p.q)) - 30) < 4);
  const am = [0, 0, 0]; let na = 0; for (const s of sim.advance(400)) { g.push(s); const a = g.pose().a; for (let k = 0; k < 3; k++) am[k] += a[k]; na++; }
  check(`${hand}: mean gravity-removed acceleration ~0 at rest`, Math.hypot(...am) / na < 0.5, `(${(Math.hypot(...am) / na).toFixed(2)} m/s2)`);
  // a forehand moves the racket head to the player's left of the body? just check that the head sweeps through a big yaw and comes back
  const tr = genSwingTrace({ shot: 'flat', side: 'fh', hand, hz: 60, seed: 4 }); const g2 = createArcadeGesture({ hand }); const hs = [];
  for (const s of tr.samples.slice(0, 60)) g2.push(s); g2.recenter();
  for (const s of tr.samples.slice(60)) { g2.push(s); const q = g2.pose().q; const h = headingOf(qnormalize(q)); if (h !== null) hs.push(h / DEG); }
  check(`${hand}: heading sweeps > 90 deg across a swing and returns near 0`, Math.max(...hs) - Math.min(...hs) > 90 && Math.abs(hs[hs.length - 1]) < 25, `(range ${(Math.max(...hs) - Math.min(...hs)).toFixed(0)}, end ${hs[hs.length - 1].toFixed(0)})`);
}

// ---------------------------------------------------------------- 3. recenter maths (pure)
{
  let bad = 0, n = 0;
  const base = qnormalize([0.3, 0.1, -0.2, 0.9]);
  for (let a = -170; a <= 170; a += 20) {
    const q = qmul(qyaw(a * DEG), qnormalize([0.2, 0, 0, 1]));                    // some pitched pose yawed by a
    const fixed = applyYaw(recenterFix(q), q); n++;
    if (Math.abs(headingOf(fixed)) > 1e-6) bad++;
    if (Math.abs(pitchDeg(fixed) - pitchDeg(q)) > 1e-6) bad++;                     // yaw only: pitch untouched
  }
  check('recenterFix: heading -> 0 for every yaw, pitch unchanged', bad === 0, `(${n} poses)`);
  check('recenterFix: idempotent', Math.abs(recenterFix(applyYaw(recenterFix(base), base))) < 1e-9);
  const up = qnormalize([-0.7071, 0, 0, 0.7071]);                                   // racket pointing straight up/down: heading undefined -> uses the face normal or 0
  check('recenterFix: never NaN', Number.isFinite(recenterFix(up)));
  // wrapper recenter: yaw-only too
  const sim = new PhoneSim({ hand: 'R', hz: 60, seed: 3 }), g = createArcadeGesture({ hand: 'R' });
  for (const s of sim.advance(1000)) g.push(s);
  const before = pitchDeg(qnormalize(g.pose().q)); g.recenter(); const after = pitchDeg(qnormalize(g.pose().q));
  check('phone-side recenter keeps pitch', Math.abs(before - after) < 0.2, `(${before.toFixed(1)} -> ${after.toFixed(1)})`);
}

// ---------------------------------------------------------------- 4. PoseTrack
{
  const tr = new PoseTrack(), q = [0, 0, 0, 1];
  for (let i = 0; i < 90; i++) tr.add({ t: 'pose', q, w: [0, 0, 0], a: [0, i < 30 ? 6 : 0, 0], ts: i * 16.7 }, i * 16.7, i * 16.7 + 12);
  check('PoseTrack fps counts the last second', tr.fps >= 58 && tr.fps <= 62, `(${tr.fps})`);
  check('PoseTrack age = arrival - sample time', Math.abs(tr.lastAge - 12) < 1e-6);
  check('PoseTrack leaky velocity rises with upward acceleration, then decays', tr.items[29].v[1] > 1.2 && tr.items[89].v[1] < tr.items[29].v[1] * 0.3);
  check('PoseTrack head point is 0.5 m along the racket axis from the hand', Math.abs(tr.last.head[2] - tr.hand[2]) < 1e-9 && Math.abs(tr.last.head[1] - tr.hand[1] - 0.5) < 1e-9);
  tr.rawLast = qnormalize(qmul(qyaw(0.8), [0, 0, 0, 1])); check('PoseTrack.recenter stores a yaw fix', tr.recenter() && Math.abs(Math.abs(tr.fix) - 0.8) < 1e-6);
}
console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED'); process.exit(failures ? 1 : 0);
