// A swing the way a real player did it (peak rates and spacing taken from a recorded lab session): an unhurried take-back (~400 deg/s), a fast
// loop behind the body (~1000 deg/s) and the stroke itself (~1500 deg/s) only ~0.2 s after the loop, all in one flowing movement.
// Samples follow the W3C / Chromium / WebKit convention: rotationRate alpha = x axis, beta = y axis, gamma = z axis (deg/s).
const D = Math.PI / 180, G = 9.81;
export function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; const u = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; return { u, r: (a, b) => a + (b - a) * u(), n: () => Math.sqrt(-2 * Math.log(u() + 1e-12)) * Math.cos(2 * Math.PI * u()) }; }
const mj = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (10 - 15 * x + 6 * x * x));
const norm = (v) => { const n = Math.hypot(...v); return v.map((x) => x / n); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** shot: path of the stroke phase; side fh|bh; dir: deg, + = racket turned further to the player's left at contact; speed: 1 = the recorded player */
export function makeSwing({ shot = 'topspin', side = 'fh', dir = 0, speed = 1, seed = 1, loop = true, hand = 'R' } = {}) {
  const r = rng(seed), m = ((side === 'fh') === (hand === 'R') ? 1 : -1), j = (x, k = 0.1) => x * r.r(1 - k, 1 + k);
  const up = { topspin: 55, flat: 4, slice: -55, lob: 105 }[shot] + r.n() * 4, face = { topspin: -8, flat: 2, slice: 20, lob: 38 }[shot] + r.n() * 4;
  const Dm = j(0.23) / speed, sweep = j(shot === 'lob' ? 125 : 175);                              // stroke: yaw sweep (deg), duration
  const tC = 1.6, gap = j(0.21, 0.15);                                                         // contact, spacing loop -> stroke
  const loopYaw = loop ? j(70) : 0, loopEl = loop ? j(48) * (shot === 'slice' ? 1 : -1) * 0.6 : 0, loopRoll = loop ? j(60) : 0;
  const back = sweep / 2 + 6 - loopYaw;                                                        // take-back so that the racket points sideways at contact
  const seg = [                                                                                   // [centre time, duration, d yaw, d elevation, d roll]
    [tC - gap - j(0.42), 0.42, -m * back, up > 0 ? -10 : 18, 0], [tC - gap, j(0.24), -m * loopYaw, loopEl, loopRoll],
    [tC, Dm, m * sweep, up, -loopRoll + 0], [tC + 0.19, 0.24, m * 48, up * 0.2, -18], [tC + 1.0, 0.9, 0, 0, 0]];
  for (const k of [2, 3, 4]) seg[4][k] = -seg.slice(0, 4).reduce((a, q) => a + q[k], 0);                    // back to the ready pose
  const sum = (k, t) => seg.reduce((a, s) => a + s[k] * mj((t - s[0]) / s[1] + 0.5), 0);
  const back2 = -seg.slice(0, 3).reduce((a, s, i) => a + (i < 2 ? s[3] : s[3] / 2), 0);
  const roll0 = sum(4, tC);
  const ph = [r.u() * 6, r.u() * 6];
  // (everything starts from and returns to one ready pose: a gyro only sees motion, a pose that jumps between swings would look like drift)
  const ramp = (t) => mj((t - tC + 0.95) / 0.6) - mj((t - tC - 0.55) / 0.9);
  const pose = (t) => {                                                                          // racket axis l (device y), face normal n (device z)
    const psi = 90 * D + (sum(2, t) + dir * ramp(t)) * D       + 0.0015 * Math.sin(50 * t + ph[0]), th = (12 + back2 * ramp(t) + sum(3, t)) * D + 0.0015 * Math.sin(43 * t + ph[1]);
    const l = [Math.cos(th) * Math.cos(psi), Math.cos(th) * Math.sin(psi), Math.sin(th)], side0 = [-Math.sin(psi), Math.cos(psi), 0].map((x) => x * m);
    const e = ((face - roll0) * ramp(t) + sum(4, t)) * D, w = cross(l, side0), upv = w[2] >= 0 ? w : w.map((x) => -x);
    const n0 = side0.map((x, i) => x * Math.cos(e) + upv[i] * Math.sin(e)), dt = n0[0] * l[0] + n0[1] * l[1] + n0[2] * l[2], n = norm(n0.map((x, i) => m * (x - dt * l[i])));                        // a backhand hits with the other face: the phone is not flipped in the hand
    const zero = [0.15 * Math.cos(90 * D + sum(2, t) * D * 0.3), 0.15, 1.2];
    return { x: cross(l, n), y: l, z: n, p: l.map((v, i) => zero[i] + v * 0.45) };
  };
  return { pose, tC, tEnd: tC + 1.7, side, shot, dir };
}
/** Browser events for a list of swings played one after another. opts: hz, ios (gravity / acceleration reported with the opposite sign), clip (m/s2), bias (deg/s) */
export function record(swings, { hz = 60, ios = false, clip = 78, noise = 1, seed = 1, bias = 0.3, gapS = 1.2 } = {}) {
  const r = rng(seed + 999), out = [], truth = [], b = [r.n() * bias, r.n() * bias, r.n() * bias], sg = ios ? -1 : 1; let t0 = 0;
  for (const s of swings) {
    const h = 0.001, len = s.tEnd + gapS; let peak = 0, tp = 0;
    const at = (t) => {
      const A = s.pose(t - h), B = s.pose(t), C = s.pose(t + h), dl = ['x', 'y', 'z'].map((k) => C[k].map((v, i) => (v - A[k][i]) / (2 * h)));
      const w = [0, 0, 0]; ['x', 'y', 'z'].forEach((k, q) => { const c = cross(B[k], dl[q]); for (let i = 0; i < 3; i++) w[i] += c[i] / 2; });                              // world angular velocity
      const dot = (a, c) => a[0] * c[0] + a[1] * c[1] + a[2] * c[2], acc = B.p.map((v, i) => (A.p[i] - 2 * v + C.p[i]) / (h * h)), tot = [acc[0], acc[1], acc[2] + G];
      return { w: [dot(w, B.x), dot(w, B.y), dot(w, B.z)].map((v) => v / D), g: [dot(tot, B.x), dot(tot, B.y), dot(tot, B.z)] };
    };
    for (let t = s.tC - 0.08; t < s.tC + 0.08; t += 0.002) { const m = Math.hypot(...at(t).w); if (m > peak) { peak = m; tp = t; } }
    truth.push({ t: (t0 + tp) * 1000, peak, side: s.side, shot: s.shot, dir: s.dir });
    for (let t = 0.01; t < len; t += 1 / hz) {
      const q = at(t), rot = q.w.map((v, i) => v + b[i] * noise + r.n() * 0.6 * noise), a = q.g.map((v) => sg * Math.max(-clip, Math.min(clip, v + r.n() * 0.06 * noise)));
      out.push({ t: (t0 + t) * 1000 + (r.u() - 0.5) * noise, acc: null, accG: { x: a[0], y: a[1], z: a[2] }, rot: { alpha: rot[0], beta: rot[1], gamma: rot[2] } });
    }
    t0 += len;
  }
  return { samples: out, truth };
}
