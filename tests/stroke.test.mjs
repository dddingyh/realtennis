// Whole-swing recognition: full strokes (tests/real_strokes.mjs) through sensors and recogniser; default rules and the personal model.
// Run: node tests/stroke.test.mjs
import { makeStroke, STROKES } from './real_strokes.mjs';
import { record, rng } from './real_motion.mjs';
import { createArcadeGesture } from '../cartoon/src/controller/arcade_gesture.js';
import { StrokeModel, classifyPath, pathFeatures } from '../cartoon/src/input/stroke.js';
let failures = 0; const check = (n, ok, i = '') => { if (!ok) failures++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}  (${i})`); };
/** Plays a list of {shot, side} strokes in one session; returns the detected stroke for each (or null). */
export function play(list, { seed = 1, style = {}, speed = 1, hz = 60, ios = false, sloppy = 1 } = {}) {
  const r = rng(seed * 13 + 5), { samples, truth } = record(list.map((x, k) => makeStroke({ ...x, seed: seed * 1000 + k, style, speed: speed * r.r(0.9, 1.1), sloppy })), { seed, hz, ios, gapS: 0.8 });
  const g = createArcadeGesture({ hand: 'R', accSign: ios ? -1 : 1 }), ev = []; for (const x of samples) for (const e of g.push(x)) if (e.type === 'swing') ev.push(e);
  return truth.map((t, k) => { const near = ev.filter((e) => e.ts > t.t - 1000 && e.ts < t.t + 700), e = near[near.length - 1]; return e && Math.abs(e.ts - t.t) < 100 ? { want: list[k], shot: e.overhead ? 'smash' : e.shot, side: e.side, path: e.path, rise: e.rise, face: e.face } : null; });
}
const mix = (n, seed) => { const r = rng(seed), kinds = STROKES.flatMap((s) => (s === 'smash' ? [[s, 'fh']] : [[s, 'fh'], [s, 'bh']])); return Array.from({ length: n }, () => { const [shot, side] = kinds[Math.floor(r.u() * kinds.length)]; return { shot, side }; }); };

console.log('1. default rules');
for (const [name, o] of [['full swings, Android', {}], ['full swings, iPhone', { ios: true }], ['100 Hz, faster', { hz: 100, speed: 1.3 }], ['easy swings (0.6)', { speed: 0.6 }], ['sloppy', { sloppy: 1.8 }]]) {
  const list = [...mix(60, 1), ...mix(60, 2)], R = [...play(list.slice(0, 60), { ...o, seed: 3 }), ...play(list.slice(60), { ...o, seed: 4 })], H = R.filter(Boolean), conf = {};
  for (const x of H) if (x.shot !== x.want.shot) conf[`${x.want.side} ${x.want.shot}->${x.shot}`] = (conf[`${x.want.side} ${x.want.shot}->${x.shot}`] || 0) + 1;
  const a = H.filter((x) => x.shot === x.want.shot).length / H.length, s = H.filter((x) => x.side === x.want.side).length / H.length;
  check(`${name}: stroke found >= 98%, forehand / backhand >= 98%, type >= ${name === 'sloppy' ? 80 : 88}%`, H.length / R.length >= 0.98 && s >= 0.98 && a >= (name === 'sloppy' ? 0.8 : 0.88), `${H.length}/${R.length}, ${(100 * s).toFixed(0)}%, ${(100 * a).toFixed(0)}% ${JSON.stringify(conf)}`);
}
console.log('2. the parts of the swing are measured');
{ const one = (shot) => pathFeatures(play([{ shot, side: 'fh' }, { shot, side: 'fh' }], { seed: 8, sloppy: 0 })[1].path), t = one('topspin'), s = one('slice'), m = one('smash');
  check('topspin: take-back, racket head drop, climb into the ball', t.back > 60 && t.drop > 45 && t.rise > 20, JSON.stringify(t)); check('slice: prepared high, falls onto the ball', s.high > 40 && s.fall > 25 && s.rise < 8, JSON.stringify(s)); check('overhead: high preparation, steeply down', m.high > 58 && m.slope < -40, JSON.stringify(m)); }

console.log('3. personal model: players whose strokes do not look like the textbook');
for (const [name, style] of [['tiny racket head drop', { drop: 0.45 }], ['racket held 14 deg lower, face 12 deg open', { el: -14, roll: 12 }], ['short take-back, quick', { back: 0.5, tempo: 0.75 }], ['closed face, flat path', { drop: 0.6, roll: -12 }]]) {
  const kinds = [['topspin', 'fh'], ['flat', 'fh'], ['slice', 'fh'], ['topspin', 'bh'], ['slice', 'bh'], ['lob', 'fh']], teach = kinds.flatMap(([shot, side]) => Array(5).fill({ shot, side }));
  const M = new StrokeModel(play(teach, { seed: 21, style }).filter(Boolean).map((x) => ({ shot: x.want.shot, side: x.side, wantSide: x.want.side, path: x.path, rise: x.rise, face: x.face })));
  const r = rng(77), list = Array.from({ length: 72 }, () => { const [shot, side] = kinds[Math.floor(r.u() * kinds.length)]; return { shot, side }; }), T = play(list, { seed: 33, style }).filter(Boolean);
  const rule = T.filter((x) => classifyPath(x.path, x).shot === x.want.shot).length / T.length, own = T.filter((x) => M.decide(x.side, x.path, x).shot === x.want.shot).length / T.length, ev = M.evaluate();
  check(`${name}: with 5 recordings each >= 90%, never worse than the rules`, own >= 0.9 && own >= rule - 0.03, `rules ${(100 * rule).toFixed(0)}% -> own ${(100 * own).toFixed(0)}% (self-test said ${(100 * ev.own).toFixed(0)}%)`);
}
{ const M = new StrokeModel([]); const x = play([{ shot: 'slice', side: 'bh' }], { seed: 5 })[0]; check('without recordings the rules decide', M.decide(x.side, x.path, x).by === 'rule' && M.decide(x.side, x.path, x).shot === 'slice'); }
console.log(failures ? `${failures} FAILED` : 'ALL PASSED'); process.exit(failures ? 1 : 0);
