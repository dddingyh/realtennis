// Full tennis strokes as key poses (take-back, racket head drop / high preparation, contact, finish) joined by a C2 spline.
// Heading: 0 = racket points at the opponent, -90 = to the player's right (forehand contact zone); elevation: racket head above (+) the hand.
// Slices travel 15 - 25 deg downward (published backhand slice kinematics), topspin climbs steeply, flat ~10 - 15 deg.
import { rng } from './real_motion.mjs';
const D = Math.PI / 180;
const norm = (v) => { const n = Math.hypot(...v); return v.map((x) => x / n); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function spline(T, Y) {                                                                        // clamped cubic (zero speed at both ends)
  const n = T.length, a = [], b = [], c = [], d = [], h = (i) => T[i + 1] - T[i], M = [];
  for (let i = 0; i < n; i++) {
    if (i === 0) { a[0] = 0; b[0] = 2 * h(0); c[0] = h(0); d[0] = 6 * (Y[1] - Y[0]) / h(0); }
    else if (i === n - 1) { a[i] = h(i - 1); b[i] = 2 * h(i - 1); c[i] = 0; d[i] = -6 * (Y[i] - Y[i - 1]) / h(i - 1); }
    else { a[i] = h(i - 1); b[i] = 2 * (h(i - 1) + h(i)); c[i] = h(i); d[i] = 6 * ((Y[i + 1] - Y[i]) / h(i) - (Y[i] - Y[i - 1]) / h(i - 1)); }
  }
  for (let i = 1; i < n; i++) { const w = a[i] / b[i - 1]; b[i] -= w * c[i - 1]; d[i] -= w * d[i - 1]; }
  M[n - 1] = d[n - 1] / b[n - 1]; for (let i = n - 2; i >= 0; i--) M[i] = (d[i] - c[i] * M[i + 1]) / b[i];
  return (t) => { if (t <= T[0]) return Y[0]; if (t >= T[n - 1]) return Y[n - 1]; let i = 0; while (t > T[i + 1]) i++; const H = h(i), A = (T[i + 1] - t) / H, B = (t - T[i]) / H; return A * Y[i] + B * Y[i + 1] + ((A ** 3 - A) * M[i] + (B ** 3 - B) * M[i + 1]) * H * H / 6; };
}
// time (s, contact = 0), heading, elevation, face opening
const KEYS = {
  topspin: [[-0.62, -75, 42, 0], [-0.32, -150, 28, -10], [-0.15, -158, -24, -14], [0, -72, 2, -6], [0.11, 25, 44, -18], [0.27, 85, 38, -25]],
  flat: [[-0.62, -75, 38, 0], [-0.32, -148, 20, -4], [-0.15, -158, -4, -4], [0, -72, 3, 0], [0.11, 25, 14, -4], [0.27, 85, 32, -15]],
  slice: [[-0.62, -65, 48, 8], [-0.32, -128, 50, 16], [-0.15, -135, 38, 20], [0, -72, 12, 18], [0.11, 5, -14, 20], [0.27, 45, -8, 25]],
  lob: [[-0.62, -65, 25, 4], [-0.32, -128, 2, 12], [-0.15, -135, -40, 24], [0, -72, 4, 34], [0.12, -8, 58, 30], [0.3, 25, 68, 20]],
  smash: [[-0.62, -45, 62, 0], [-0.34, -70, 66, 0], [-0.16, -95, 25, 5], [0, -28, 68, 5], [0.1, 12, 8, 0], [0.26, 42, -40, 0]],
};
/** style: a player's own habits, e.g. {drop: .4, roll: 10, el: -10, tempo: 1.2} */
export function makeStroke({ shot = 'topspin', side = 'fh', dir = 0, speed = 1, seed = 1, hand = 'R', style = {}, sloppy = 1 } = {}) {
  const r = rng(seed), m = (side === 'fh') === (hand === 'R') ? 1 : -1, tC = 1.55, st = { drop: 1, roll: 0, el: 0, tempo: 1, back: 1, ...style }, sp = speed * (1 + 0.06 * sloppy * r.n());
  const K = KEYS[shot].map(([t, h, e, f]) => [tC + (t < 0 ? t / sp * st.tempo : t / sp), (-72 + (h + 72) * (h < -72 ? st.back : 1)) + dir * m + 5 * sloppy * r.n(), 3 + (e - 3) * st.drop + st.el + 4 * sloppy * r.n(), f + st.roll + 4 * sloppy * r.n()]);
  K.unshift([K[0][0] - 0.45, 0, 15, 0]); K.push([tC + 1.35, 0, 15, 0]);
  const T = K.map((k) => k[0]), S = [1, 2, 3].map((q) => spline(T, K.map((k) => k[q]))), ph = [r.u() * 6, r.u() * 6];
  const pose = (t) => {
    const psi = 90 * D + m * S[0](t) * D + 0.0015 * Math.sin(50 * t + ph[0]), th = S[1](t) * D + 0.0015 * Math.sin(43 * t + ph[1]), e = S[2](t) * D;
    const l = [Math.cos(th) * Math.cos(psi), Math.cos(th) * Math.sin(psi), Math.sin(th)], hz = [-Math.sin(psi) * m, Math.cos(psi) * m, 0], w = cross(l, hz), up = w[2] >= 0 ? w : w.map((x) => -x);
    const n = norm(hz.map((x, i) => m * (x * Math.cos(e) + up[i] * Math.sin(e)))), arm = 90 * D + m * S[0](t - 0.03) * D * 0.55;
    return { x: cross(l, n), y: l, z: n, p: [0.42 * Math.cos(arm) + 0.12 * l[0], 0.42 * Math.sin(arm) + 0.12 * l[1], 1.05 + 0.25 * Math.sin(th) + 0.12 * l[2]] };
  };
  return { pose, tC, tEnd: tC + 1.6, side, shot, dir };
}
export const STROKES = Object.keys(KEYS);
