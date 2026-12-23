// Body motion of the athletes: whole-body key poses of real tennis strokes, blended with footwork. Pure maths (no three.js).
//
// Stroke space: s = toward the hitting side (forehand: racket-arm side, backhand: the other side), u = up from the shoulder line, f = toward the net.
// Channels of a key: coil = shoulders turned toward the hitting side (deg), hip = pelvis turn (deg), low = knee bend (m), shift = weight toward the net (m),
//   H = racket hand, A = racket axis (hand -> tip), O = other hand (null = both hands on the grip), tilt = trunk bent forward (deg).
// Dimensions come from the athlete's own skeleton (athlete.js); these are the defaults of a 1.85 m player.
export const DIM = { hip: 0.94, thigh: 0.45, shin: 0.43, ankle: 0.09, spine: 0.46, shoulderX: 0.19, hipX: 0.09, upper: 0.29, fore: 0.33, sweet: 0.5, neck: 0.1, head: 0.14 };
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x), lerp = (a, b, t) => a + (b - a) * t, D2R = Math.PI / 180;
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const k = (t, coil, hip, low, shift, H, A, O, tilt = 8) => ({ t, v: [coil, hip, low, shift, ...H, ...A, ...(O || H), tilt, O ? 0 : 1] });
const READY = [12, 6, 0.07, 0, 0.1, -0.33, 0.36, -0.42, 0.72, 0.5, -0.1, -0.2, 0.46, 14, 0];
const R0 = { t: 0, v: READY }, R1 = { t: 1, v: READY };
export const STROKE_KEYS = {
  fh_topspin: [R0,
    k(0.16, 82, 48, 0.1, -0.08, [0.56, 0.06, -0.12], [0.1, 0.9, -0.42], [0.3, -0.06, 0.42]),
    k(0.3, 80, 40, 0.15, -0.08, [0.6, -0.36, -0.34], [0.3, -0.1, -0.95], [-0.16, -0.02, 0.52], 12),
    k(0.4, 50, 12, 0.13, 0.02, [0.6, -0.52, -0.06], [0.5, -0.52, -0.7], [-0.4, -0.08, 0.42], 12),
    k(0.5, 10, -8, 0.06, 0.1, [0.42, -0.3, 0.42], [0.9, -0.08, 0.42], [-0.36, -0.12, 0.26], 8),
    k(0.6, -26, -18, 0.03, 0.14, [0.08, 0.04, 0.6], [0.32, 0.66, 0.68], [-0.34, -0.14, 0.2], 6),
    k(0.72, -62, -28, 0.03, 0.14, [-0.24, 0.2, 0.36], [-0.62, 0.66, -0.1], [-0.26, 0.0, 0.26], 6),
    k(0.84, -76, -32, 0.05, 0.12, [-0.26, 0.17, 0.16], [-0.45, 0.02, -0.9], [-0.2, 0.04, 0.26], 8), R1],
  fh_flat: [R0,
    k(0.16, 80, 46, 0.1, -0.08, [0.56, 0.04, -0.12], [0.12, 0.88, -0.45], [0.3, -0.06, 0.42]),
    k(0.3, 78, 38, 0.12, -0.07, [0.62, -0.2, -0.32], [0.35, 0.12, -0.93], [-0.16, -0.02, 0.52], 10),
    k(0.4, 48, 10, 0.1, 0.03, [0.6, -0.32, -0.04], [0.58, -0.2, -0.78], [-0.4, -0.08, 0.42], 10),
    k(0.5, 8, -8, 0.06, 0.11, [0.42, -0.24, 0.42], [0.9, 0.02, 0.42], [-0.36, -0.12, 0.26], 8),
    k(0.6, -26, -16, 0.04, 0.16, [0.12, -0.1, 0.66], [0.38, 0.34, 0.86], [-0.34, -0.14, 0.2], 8),
    k(0.74, -58, -26, 0.04, 0.15, [-0.26, 0.04, 0.44], [-0.66, 0.5, 0.3], [-0.26, 0.0, 0.26], 8),
    k(0.86, -68, -30, 0.05, 0.12, [-0.3, 0.06, 0.26], [-0.7, 0.2, -0.6], [-0.2, 0.0, 0.26], 8), R1],
  fh_slice: [R0,
    k(0.16, 76, 44, 0.06, -0.08, [0.5, 0.24, -0.08], [0.05, 0.95, -0.3], [0.24, 0.0, 0.42]),
    k(0.32, 74, 38, 0.07, -0.06, [0.5, 0.26, -0.14], [0.1, 0.93, -0.36], [-0.14, 0.0, 0.5], 8),
    k(0.42, 46, 14, 0.1, 0.03, [0.52, 0.02, 0.12], [0.55, 0.72, -0.3], [-0.36, -0.06, 0.4], 10),
    k(0.5, 18, 0, 0.11, 0.1, [0.4, -0.22, 0.42], [0.86, 0.36, 0.36], [-0.38, -0.08, 0.2], 12),
    k(0.62, -12, -10, 0.12, 0.18, [0.14, -0.42, 0.66], [0.4, 0.3, 0.86], [-0.36, -0.1, 0.12], 16),
    k(0.8, -26, -14, 0.1, 0.16, [-0.08, -0.4, 0.6], [0.0, 0.5, 0.86], [-0.3, -0.16, 0.16], 14), R1],
  fh_lob: [R0,
    k(0.16, 72, 42, 0.12, -0.08, [0.5, -0.12, -0.12], [0.2, 0.7, -0.66], [0.26, -0.06, 0.42]),
    k(0.32, 70, 34, 0.2, -0.06, [0.54, -0.5, -0.24], [0.3, -0.4, -0.86], [-0.14, -0.04, 0.5], 16),
    k(0.42, 40, 8, 0.2, 0.03, [0.5, -0.6, 0.04], [0.6, -0.66, -0.45], [-0.36, -0.08, 0.42], 16),
    k(0.5, 10, -6, 0.12, 0.08, [0.38, -0.42, 0.4], [0.84, -0.32, 0.42], [-0.36, -0.1, 0.24], 10),
    k(0.62, -14, -12, 0.02, 0.1, [0.12, 0.2, 0.52], [0.3, 0.92, 0.24], [-0.32, -0.12, 0.2], 0),
    k(0.8, -34, -18, 0.02, 0.08, [-0.06, 0.52, 0.28], [-0.2, 0.96, -0.2], [-0.26, -0.1, 0.24], -4), R1],
  bh_topspin: [R0,
    k(0.16, 84, 54, 0.1, -0.08, [0.3, -0.14, 0.06], [0.5, 0.78, -0.4], null),
    k(0.3, 84, 48, 0.15, -0.08, [0.36, -0.42, -0.1], [0.4, -0.2, -0.9], null, 14),
    k(0.4, 54, 18, 0.13, 0.02, [0.34, -0.52, 0.12], [0.66, -0.5, -0.56], null, 14),
    k(0.5, 16, -4, 0.06, 0.1, [0.22, -0.34, 0.42], [0.92, -0.08, 0.38], null, 8),
    k(0.6, -18, -14, 0.03, 0.14, [-0.04, 0.0, 0.54], [0.4, 0.6, 0.7], null, 6),
    k(0.72, -50, -26, 0.03, 0.14, [-0.26, 0.18, 0.34], [-0.5, 0.76, 0.0], null, 6),
    k(0.84, -62, -30, 0.05, 0.12, [-0.27, 0.18, 0.18], [-0.36, 0.16, -0.92], null, 8), R1],
  bh_slice: [R0,
    k(0.16, 86, 54, 0.06, -0.08, [0.2, 0.18, 0.08], [0.42, 0.84, -0.34], [0.42, 0.28, -0.04]),
    k(0.32, 88, 52, 0.08, -0.06, [0.22, 0.22, 0.02], [0.4, 0.82, -0.42], [0.42, 0.3, -0.12], 8),
    k(0.42, 70, 34, 0.11, 0.03, [0.2, 0.0, 0.26], [0.74, 0.56, -0.36], [0.42, 0.04, -0.12], 12),
    k(0.5, 46, 22, 0.12, 0.1, [0.12, -0.24, 0.46], [0.9, 0.3, 0.32], [0.44, -0.16, -0.16], 14),
    k(0.62, 32, 14, 0.13, 0.18, [-0.26, -0.3, 0.6], [0.14, 0.42, 0.9], [0.46, -0.12, -0.24], 16),
    k(0.8, 24, 10, 0.1, 0.16, [-0.42, -0.2, 0.44], [-0.3, 0.6, 0.74], [0.42, -0.14, -0.2], 12), R1],
  fh_volley: [R0,
    k(0.2, 42, 24, 0.12, -0.02, [0.42, 0.02, 0.12], [0.3, 0.94, 0.08], [-0.2, -0.04, 0.44], 12),
    k(0.4, 36, 18, 0.13, 0.05, [0.44, -0.02, 0.24], [0.45, 0.87, 0.14], [-0.26, -0.06, 0.4], 14),
    k(0.5, 18, 6, 0.13, 0.14, [0.38, -0.1, 0.46], [0.74, 0.6, 0.3], [-0.3, -0.08, 0.3], 16),
    k(0.64, 4, 0, 0.12, 0.2, [0.22, -0.18, 0.6], [0.55, 0.7, 0.46], [-0.3, -0.1, 0.22], 16), R1],
  bh_volley: [R0,
    k(0.2, 54, 30, 0.12, -0.02, [0.14, 0.04, 0.18], [0.5, 0.86, 0.0], [0.34, 0.12, 0.08], 12),
    k(0.4, 48, 26, 0.13, 0.05, [0.16, 0.0, 0.28], [0.6, 0.78, 0.1], [0.36, 0.04, 0.02], 14),
    k(0.5, 32, 14, 0.13, 0.14, [0.1, -0.1, 0.48], [0.8, 0.54, 0.28], [0.38, -0.12, -0.04], 16),
    k(0.64, 20, 8, 0.12, 0.2, [-0.06, -0.18, 0.6], [0.55, 0.66, 0.5], [0.4, -0.14, -0.1], 16), R1],
  smash: [R0,
    k(0.14, 70, 44, 0.06, -0.06, [0.44, 0.1, -0.14], [0.14, 0.96, 0.1], [-0.1, 0.44, 0.34], -4),
    k(0.3, 74, 44, 0.12, -0.08, [0.42, 0.16, -0.2], [0.02, 0.94, 0.2], [-0.12, 0.5, 0.2], -10),
    k(0.4, 48, 18, 0.05, -0.02, [0.26, 0.12, -0.26], [0.16, -0.95, -0.2], [-0.24, 0.3, 0.3], -6),
    k(0.5, 4, -6, 0, 0.08, [0.18, 0.5, 0.16], [-0.06, 0.97, 0.22], [-0.24, -0.1, 0.2], 4),
    k(0.6, -28, -18, 0.06, 0.16, [-0.02, 0.06, 0.58], [-0.12, -0.18, 0.97], [-0.18, -0.2, 0.12], 24),
    k(0.74, -52, -28, 0.12, 0.18, [-0.36, -0.44, 0.32], [-0.5, -0.72, 0.1], [-0.12, -0.22, 0.14], 30),
    k(0.86, -46, -24, 0.1, 0.14, [-0.34, -0.42, 0.22], [-0.5, -0.66, -0.4], [-0.12, -0.24, 0.2], 24), R1],
};
STROKE_KEYS.bh_flat = STROKE_KEYS.bh_topspin; STROKE_KEYS.bh_lob = STROKE_KEYS.bh_topspin;
// serve: toss 0..1 (1 = ball at contact height), then the hit from the smash keys (0.5 -> 1)
const SERVE_KEYS = [
  k(0, 34, 22, 0.02, -0.02, [0.1, -0.3, 0.36], [-0.1, 0.36, 0.92], [-0.02, -0.24, 0.42], 8),
  k(0.18, 40, 26, 0.06, -0.06, [0.24, -0.5, 0.1], [0.3, -0.7, 0.64], [-0.04, -0.42, 0.34], 12),
  k(0.36, 56, 34, 0.08, -0.04, [0.5, -0.3, -0.24], [0.5, 0.1, -0.84], [-0.06, 0.4, 0.36], 0),
  k(0.56, 74, 42, 0.16, 0.0, [0.44, 0.04, -0.2], [0.12, 0.94, 0.18], [-0.08, 0.56, 0.2], -12),
  k(0.74, 72, 36, 0.15, 0.04, [0.42, 0.16, -0.2], [0.04, 0.9, 0.3], [-0.1, 0.5, 0.2], -12),
  k(0.9, 52, 20, 0.05, 0.07, [0.26, 0.12, -0.26], [0.16, -0.95, -0.2], [-0.2, 0.4, 0.26], -9),
  k(1, 26, 4, 0.0, 0.08, [0.24, 0.36, -0.06], [0.1, 0.2, -0.97], [-0.24, 0.14, 0.26], -4)];

/** Monotone cubic interpolation of a key list at time t into out. */
export function sample(keys, t, out) {
  const n = keys.length; let i = 0; while (i < n - 2 && t > keys[i + 1].t) i++;
  const a = keys[Math.max(0, i - 1)], b = keys[i], c = keys[i + 1], d = keys[Math.min(n - 1, i + 2)], h = c.t - b.t, x = clamp((t - b.t) / h, 0, 1), x2 = x * x, x3 = x2 * x;
  for (let q = 0; q < b.v.length; q++) {
    const s1 = (c.v[q] - b.v[q]) / h, s0 = b.t > a.t ? (b.v[q] - a.v[q]) / (b.t - a.t) : s1, s2 = d.t > c.t ? (d.v[q] - c.v[q]) / (d.t - c.t) : s1;
    const m = (p, r) => (p * r <= 0 ? 0 : (2 * p * r) / (p + r)), m0 = m(s0, s1), m1 = m(s1, s2);
    out[q] = (2 * x3 - 3 * x2 + 1) * b.v[q] + (x3 - 2 * x2 + x) * h * m0 + (3 * x2 - 2 * x3) * c.v[q] + (x3 - x2) * h * m1;
  }
  return out;
}
const N = READY.length;
const nrm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; v[0] /= l; v[1] /= l; v[2] /= l; return v; };
/** Two-bone IK: joint position between a and c (lengths l1, l2), bent toward pole. c is pulled in when out of reach. */
export function ik(a, c, l1, l2, pole, out) {
  let dx = c[0] - a[0], dy = c[1] - a[1], dz = c[2] - a[2], d = Math.hypot(dx, dy, dz) || 1e-6; const L = (l1 + l2) * 0.995;
  if (d > L) { const r = L / d; c[0] = a[0] + dx * r; c[1] = a[1] + dy * r; c[2] = a[2] + dz * r; dx *= r; dy *= r; dz *= r; d = L; }
  const x = clamp((l1 * l1 - l2 * l2 + d * d) / (2 * d), -l1, l1), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), ux = dx / d, uy = dy / d, uz = dz / d, p = pole[0] * ux + pole[1] * uy + pole[2] * uz;
  const q = nrm([pole[0] - p * ux, pole[1] - p * uy, pole[2] - p * uz]);
  out[0] = a[0] + ux * x + q[0] * h; out[1] = a[1] + uy * x + q[1] * h; out[2] = a[2] + uz * x + q[2] * h; return out;
}

export class Motion {
  /** keys: another set of stroke poses (first person draws its own) */
  constructor(dim = {}, keys = STROKE_KEYS) { this.keys = keys;
    this.D = { ...DIM, ...dim }; this.t2 = READY.slice(); this.t3 = READY.slice();
    this.v = READY.slice(); this.t = this.v.slice(); this.a = this.v.slice(); this.b = this.v.slice();
    this.yaw = null; this.time = 0; this.side = 1; this.legs = 0; this.w = 0; this.hop = 0; this.speed = 0; this.lean = 0;
    this.lastStroke = null; this.contactW = 0; this.stance = 0;
    // result, in the character's local frame (x = left, y = up, z = forward)
    this.out = { pelvis: [0, 0, 0], pelvisYaw: 0, chest: [0, 0, 0], chestYaw: 0, tilt: 0, bend: 0, head: [0, 0, 0], headYaw: 0, headPitch: 0,
      sh: [[0, 0, 0], [0, 0, 0]], el: [[0, 0, 0], [0, 0, 0]], hand: [[0, 0, 0], [0, 0, 0]], hipJ: [[0, 0, 0], [0, 0, 0]], knee: [[0, 0, 0], [0, 0, 0]], foot: [[0, 0, 0], [0, 0, 0]], footPitch: [0, 0], footYaw: [0, 0],
      pole: [[0, -1, 0], [0, -1, 0]], kpole: [[0, 0, 1], [0, 0, 1]], racketA: [0, 1, 0], racketN: [0, 0, 1], two: 0, phase: 0, stroke: null };
  }
  /**
   * ctx: { ball, plan } and for the first-person view: live {axis, n} = where the player's own racket points (body space), liveW = how strongly it leads (0..1),
   * back = progress of the take-back (0..1), throat = the free hand supports the racket (0..1).
   */
  update(ps, dt, ctx = {}) { const STROKE_KEYS = this.keys;
    const an = ps.anim, o = this.out, dom = ps.hand === 'L' ? 1 : -1, base = ps.pos.z > 0 ? Math.PI : 0;      // dom: x sign of the racket arm
    this.time += dt;
    const swing = an.name === 'swing', serve = an.name === 'serve', toss = an.name === 'toss', side = (an.side || an.nextSide) === 'bh' ? -1 : 1;
    // ---- which stroke
    let keys = null, ph = 0, prep = 0;
    if (swing) { const sh = an.shot || 'topspin'; keys = sh === 'smash' ? STROKE_KEYS.smash : STROKE_KEYS[`${side < 0 ? 'bh' : 'fh'}_${sh}`] || STROKE_KEYS.fh_topspin; ph = an.phase; this.side = sh === 'smash' ? 1 : side; }
    else if (serve) { keys = STROKE_KEYS.smash; ph = 0.5 + (an.phase - 0.65) / 0.35 * 0.5; this.side = 1; }
    else if (toss) { keys = SERVE_KEYS; ph = an.phase; this.side = 1; }
    else if (ctx.turn) { keys = STROKE_KEYS[side < 0 ? 'bh_topspin' : 'fh_topspin']; ph = 0.27 * ctx.back; this.side = side; }      // first person: the player's own turn, with or without a ball
    else if (an.contact && (an.prep > 0 || an.nextSide) && ctx.plan) {       // the ball is coming: turn and take the racket back early
      const high = an.contact.h > 2.05; keys = high ? STROKE_KEYS.smash : STROKE_KEYS[`${side < 0 ? 'bh' : 'fh'}_${an.contact.h < 0.5 ? 'slice' : 'topspin'}`];
      prep = Math.max(an.prep || 0, 0.55); ph = high ? 0.14 + 0.14 * (an.prep || 0) : 0.16 * prep + 0.02 * (an.prep || 0); if (ctx.back !== undefined) ph = (high ? 0.30 : 0.27) * ctx.back; this.side = high ? 1 : side;
    }
    const t = this.t;
    if (keys) { const w = swing || serve ? 1 : 0; sample(keys, ph, t); sample(keys, Math.min(1, ph + 0.05 * w), this.t2); sample(keys, Math.min(1, ph + 0.025 * w), this.t3); t[1] = this.t2[1]; t[2] = this.t2[2]; t[3] = this.t2[3]; t[0] = this.t3[0]; t[13] = this.t3[13]; } else for (let i = 0; i < N; i++) t[i] = READY[i];
    const s = dom * this.side;                                              // x sign of the hitting side
    const spd = ps.vel ? Math.hypot(ps.vel.x, ps.vel.z) : 0; this.speed += (spd - this.speed) * (1 - Math.exp(-10 * dt));
    const run = sm(0.6, 3.6, this.speed), gait = (an.gait || 0) * Math.PI * 2;
    if (!keys) {                                                            // running / waiting: arms swing lightly, racket held in front
      const sw = Math.sin(gait) * run; t[4] = lerp(0.1, 0.26, run); t[5] = lerp(-0.33, -0.3, run) + 0.05 * Math.abs(sw); t[6] = lerp(0.36, 0.22, run) + 0.16 * sw; t[7] = lerp(-0.42, -0.1, run); t[8] = 0.8; t[9] = 0.55;
      t[10] = lerp(-0.1, -0.27, run); t[11] = lerp(-0.2, -0.27, run); t[12] = lerp(0.46, 0.22, run) - 0.18 * sw; t[13] = 14 + 6 * run; t[0] = 12 * (1 - run) + 10 * sw; t[1] = 6 * (1 - run) - 6 * sw;
      if (an.name === 'walk') { t[2] = 0.015; t[13] = 4; }
      if (an.name === 'celebrate') { const j = Math.abs(Math.sin(this.time * 7)); t[2] = 0.05 - 0.05 * j; t[4] = 0.3; t[5] = 0.42 + 0.06 * j; t[6] = 0.1; t[7] = 0.1; t[8] = 0.98; t[9] = 0.1; t[10] = -0.32; t[11] = 0.44 + 0.06 * j; t[12] = 0.08; t[13] = -6; t[0] = t[1] = 0; }
      if (an.name === 'dejected') { t[2] = 0.04; t[13] = 26; t[4] = 0.2; t[5] = -0.52; t[6] = 0.12; t[7] = 0.1; t[8] = -0.9; t[9] = 0.4; t[10] = -0.2; t[11] = -0.52; t[12] = 0.1; }
    }
    const id = keys ? (swing || serve || toss ? 's' : 'p') : 'r';
    const kf = id === 's' ? (this.lastStroke === 's' ? 60 : 26) : id === 'p' ? (ctx.turn ? 45 : 11) : 9; const mix = 1 - Math.exp(-kf * dt); this.lastStroke = id;
    // the hitting side flips the meaning of the s axis: keep the pose continuous in body space
    if (this.prevS !== undefined && this.prevS !== s) for (const i of [0, 1, 4, 7, 10]) this.v[i] = -this.v[i]; this.prevS = s;
    for (let i = 0; i < N; i++) this.v[i] += (t[i] - this.v[i]) * mix;
    const v = this.v;
    if ((swing || id === 'p') && an.contact && keys !== STROKE_KEYS.smash) { const hi = clamp(an.contact.h - 1.15, -0.1, 0.8) * sm(0.16, 0.36, ph) * (1 - sm(0.56, 0.7, ph)); this.hi = (this.hi || 0) + (hi - (this.hi || 0)) * (1 - Math.exp(-40 * dt)); } else this.hi = (this.hi || 0) * Math.exp(-20 * dt);      // the swing path rises with the ball
    // ---- facing
    const ty = an.face && (an.face.x || an.face.z) ? Math.atan2(an.face.x, an.face.z) : base, want = swing || toss || serve ? base : ty;
    if (this.yaw === null) this.yaw = want; let dy = want - this.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI; this.yaw += dy * (1 - Math.exp(-12 * dt));
    // overhead: leave the ground early enough to meet a high ball
    const cq = an.contact, reach = 2.46, up = cq && (swing && an.shot === 'smash' || serve) ? Math.min(0.8, Math.max(0, cq.h - reach)) * sm(0.36, 0.5, ph) * (1 - sm(0.52, 0.8, ph)) : 0;
    this.lift = up > (this.lift || 0) ? up : (this.lift || 0) * Math.exp(-9 * dt);
    const jump = Math.max(0, ps.y || 0, this.lift);
    // ---- contact: the sweet spot meets the ball at phase 0.5
    const c = an.contact, cw = (swing || serve) && c ? sm(0.33, 0.49, ph) * (1 - sm(0.51, 0.63, ph)) : 0; this.contactW = cw;
    const dr = ctx.direct; let C = null; if (dr) this.contactW = 1;
    if (c && cw > 0 && !dr) { const ax = (an.shot === 'smash' || serve ? dom : s) * c.lat, az = c.fwd, r = base - this.yaw, cs = Math.cos(r), sn = Math.sin(r); C = [ax * cs + az * sn, c.h - jump, -ax * sn + az * cs]; }
    // ---- live racket (first person): the player's own racket direction turns the shoulders and carries the hand around the body
    const lv = ctx.live, lt = lv ? (ctx.liveW ?? 1) * (swing ? sm(0.86, 1, ph) : serve || toss ? 0 : 1) : 0, lw = this.live = (this.live || 0) + (lt - (this.live || 0)) * (1 - Math.exp(-(swing ? 30 : 12) * dt)); let La = null;
    if (lv && lw > 0.01) { La = lv.axis; const hz = Math.hypot(La[0], La[2]), az = Math.atan2(La[0], La[2]) * sm(0.15, 0.55, hz); this.az = this.az === undefined ? az : this.az + (az - this.az) * (1 - Math.exp(-40 * dt)); v[0] = lerp(v[0], s * clamp(this.az * 0.55 / D2R, -70, 70), lw); v[1] = lerp(v[1], s * clamp(this.az * 0.3 / D2R, -40, 40), lw); }
    // ---- trunk
    let low = v[2] + 0.02 * run, tilt = v[13], shiftX = 0, shiftZ = v[3];
    if (C) { const need = clamp(1.0 - C[1], 0, 0.75); low += cw * need * 0.36; tilt += cw * need * 34; const far = Math.abs(C[0]) - 0.95; if (far > 0) shiftX = Math.sign(C[0]) * Math.min(0.3, far) * cw; shiftZ += cw * clamp(C[2] - 0.62, -0.12, 0.25); }
    const bob = run * 0.035 * Math.cos(gait * 2) + (an.name === 'ready' || an.name === 'split' ? 0.012 * Math.sin(this.time * 5.2) : 0);
    const py = this.D.hip - low + bob;
    o.pelvis[0] = shiftX * 0.6; o.pelvis[1] = py + jump; o.pelvis[2] = shiftZ * 0.6;
    o.pelvisYaw = s * v[1] * D2R; o.chestYaw = s * v[0] * D2R; if (dr) { o.pelvisYaw = dr.hip; o.chestYaw = dr.coil; } o.tilt = tilt * D2R;
    const lx = an.dir && ps.vel ? this._local(an.dir, 0) : 0, lz = an.dir ? this._local(an.dir, 1) : 0; this.lean += ((run * (an.accel || 0)) - this.lean) * (1 - Math.exp(-8 * dt));
    const bx = shiftX * 0.5 + lx * run * 0.05, bz = Math.sin(o.tilt) * this.D.spine + lz * run * 0.05 + shiftZ * 0.4; o.bend = lx * run * 0.1;
    o.chest[0] = o.pelvis[0] + bx; o.chest[1] = o.pelvis[1] + Math.cos(o.tilt) * this.D.spine; o.chest[2] = o.pelvis[2] + bz;
    const cy = Math.cos(o.chestYaw), sy = Math.sin(o.chestYaw), sx = this.D.shoulderX, dip = clamp(v[5] + 0.1, -0.3, 0.6) * 0.1;
    const DI = 0, OI = 1;                                                   // index 0 = racket arm, 1 = other arm
    o.sh[DI][0] = o.chest[0] + dom * sx * cy; o.sh[DI][1] = o.chest[1] - 0.03 + dip; o.sh[DI][2] = o.chest[2] - dom * sx * sy;
    o.sh[OI][0] = o.chest[0] - dom * sx * cy; o.sh[OI][1] = o.chest[1] - 0.03 - dip * 0.4; o.sh[OI][2] = o.chest[2] + dom * sx * sy;
    // ---- racket
    const A = o.racketA; A[0] = s * v[7]; A[1] = v[8]; A[2] = v[9]; nrm(A);
    if (ctx.turn && !swing && ctx.lift) { A[1] += ctx.lift; nrm(A); v[5] += ctx.lift * 0.16; }      // the tip goes up and down with the player's own racket
    const H = o.hand[DI], sh0 = o.chest[1] - 0.03; H[0] = o.chest[0] * 0.7 + s * v[4]; H[1] = sh0 + v[5] + (this.hi > 0 ? Math.min(this.hi, Math.max(0, 0.12 - v[5])) : this.hi); H[2] = o.chest[2] * 0.7 + v[6];
    if (La && lw > 0.01) { const a = clamp(this.az, -1.7, 1.7) * 0.62, r = 0.54 - 0.08 * Math.abs(La[1]); H[0] = lerp(H[0], o.chest[0] * 0.7 + Math.sin(a) * r + dom * 0.12, lw); H[1] = lerp(H[1], sh0 - 0.22 + 0.16 * La[1], lw); H[2] = lerp(H[2], o.chest[2] * 0.7 + Math.max(0.10, Math.cos(a) * r), lw); for (let q = 0; q < 3; q++) A[q] = lerp(A[q], La[q], lw); nrm(A); }
    if (dr) for (let q = 0; q < 3; q++) { A[q] = dr.A[q]; H[q] = dr.H[q]; }      // first person: exactly the player's own racket
    if (C) {
      const hx = C[0] - A[0] * this.D.sweet, hy = C[1] + jump - A[1] * this.D.sweet, hz = C[2] - A[2] * this.D.sweet; H[0] = lerp(H[0], hx, cw); H[1] = lerp(H[1], hy, cw); H[2] = lerp(H[2], hz, cw);
      const S = o.sh[DI], L = (this.D.upper + this.D.fore) * 0.99, d = Math.hypot(H[0] - S[0], H[1] - S[1], H[2] - S[2]);
      if (d > L) { const r = L / d; H[0] = S[0] + (H[0] - S[0]) * r; H[1] = S[1] + (H[1] - S[1]) * r; H[2] = S[2] + (H[2] - S[2]) * r; const B = nrm([C[0] - H[0], C[1] + jump - H[1], C[2] - H[2]]); A[0] = lerp(A[0], B[0], cw); A[1] = lerp(A[1], B[1], cw); A[2] = lerp(A[2], B[2], cw); nrm(A); }
    }
    // face normal: perpendicular to the axis, toward the net around contact, else kept close to the previous one
    const wantN = lv && lv.n && lw > 0.5 ? lv.n : [0, 0.05, 1], dn = A[0] * wantN[0] + A[1] * wantN[1] + A[2] * wantN[2]; let nx = wantN[0] - dn * A[0], ny = wantN[1] - dn * A[1], nz = wantN[2] - dn * A[2]; const nl = Math.hypot(nx, ny, nz), Np = o.racketN;
    if (nl < 0.35) { const q = Np[0] * A[0] + Np[1] * A[1] + Np[2] * A[2]; nx = Np[0] - q * A[0]; ny = Np[1] - q * A[1]; nz = Np[2] - q * A[2]; }
    { const nn = nrm([nx, ny, nz]); if (nn[0] * Np[0] + nn[1] * Np[1] + nn[2] * Np[2] < 0 && cw < 0.3) { nn[0] = -nn[0]; nn[1] = -nn[1]; nn[2] = -nn[2]; } const m = 1 - Math.exp(-30 * dt); Np[0] += (nn[0] - Np[0]) * m; Np[1] += (nn[1] - Np[1]) * m; Np[2] += (nn[2] - Np[2]) * m; const q = Np[0] * A[0] + Np[1] * A[1] + Np[2] * A[2]; Np[0] -= q * A[0]; Np[1] -= q * A[1]; Np[2] -= q * A[2]; if (Math.hypot(...Np) < 0.05) { Np[0] = nn[0]; Np[1] = nn[1]; Np[2] = nn[2]; } nrm(Np); }
    if (dr) for (let q = 0; q < 3; q++) o.racketN[q] = dr.N[q];
    // ---- other hand
    const O = o.hand[OI]; let two = clamp(v[14], 0, 1) * (1 - lw); O[0] = o.chest[0] * 0.7 + s * v[10]; O[1] = sh0 + v[11]; O[2] = o.chest[2] * 0.7 + v[12];
    if (ctx.shift) { O[0] -= ctx.shift[0] * (1 - two); O[2] -= ctx.shift[1] * (1 - two); }      // first person: only the racket arm reaches for a far ball
    if (dr) { two = dr.two; for (let q = 0; q < 3; q++) O[q] = dr.O[q]; }
    if (two > 0.01) { O[0] = lerp(O[0], H[0] + A[0] * 0.09, two); O[1] = lerp(O[1], H[1] + A[1] * 0.09, two); O[2] = lerp(O[2], H[2] + A[2] * 0.09, two); } o.two = two;
    if (ctx.throat > 0.01) for (let q = 0; q < 3; q++) O[q] = lerp(O[q], H[q] + A[q] * 0.27, ctx.throat * (1 - two));
    if (toss && ph < 0.42 && ctx.ball) { /* the ball sits in this hand: athlete.js places it from the pose */ }
    const over = sm(0.0, 0.35, v[5]);
    o.pole[DI] = [dom * lerp(0.55, 1, over), lerp(-1, -0.2, over), lerp(-0.55, -0.5, over)]; ik(o.sh[DI], H, this.D.upper, this.D.fore, o.pole[DI], o.el[DI]);
    o.pole[OI] = [-dom * 0.7, -1, -0.4]; ik(o.sh[OI], O, this.D.upper, this.D.fore, o.pole[OI], o.el[OI]);
    if (two > 0.6) { const S = o.sh[OI], L = (this.D.upper + this.D.fore) * 0.99, d = Math.hypot(O[0] - S[0], O[1] - S[1], O[2] - S[2]); void d; void L; }
    // ---- head looks at the ball
    let hy = 0, hp = 0; if (ctx.ball) { const wx = ctx.ball.x - ps.pos.x, wz = ctx.ball.z - ps.pos.z, r = Math.atan2(wx, wz) - this.yaw; hy = clamp(Math.atan2(Math.sin(r), Math.cos(r)), -1.15, 1.15); hp = clamp(Math.atan2(ctx.ball.y - 1.62 - jump, Math.max(1.2, Math.hypot(wx, wz))), -0.55, 0.85); if (Math.abs(r) > 2 && Math.abs(Math.atan2(Math.sin(r), Math.cos(r))) > 1.7) hy *= 0.3; }
    if (an.name === 'dejected') hp = -0.5; if (an.name === 'celebrate') hp = 0.15;
    const hm = 1 - Math.exp(-12 * dt); o.headYaw += (hy - o.headYaw) * hm; o.headPitch += (hp - o.headPitch) * hm;
    o.head[0] = o.chest[0] + Math.sin(o.headYaw) * 0.01; o.head[1] = o.chest[1] + this.D.neck + this.D.head * 0.86; o.head[2] = o.chest[2] + Math.sin(o.tilt) * 0.12 + 0.02;
    // ---- legs
    const st = this.stance += ((keys ? 1 : 0) * (1 - run) - this.stance) * (1 - Math.exp(-10 * dt));
    const py2 = Math.cos(o.pelvisYaw), ps2 = Math.sin(o.pelvisYaw), str = (an.strideLen || 0.6);
    for (let i = 0; i < 2; i++) {
      const x = i === 0 ? dom : -dom, hj = o.hipJ[i], ft = o.foot[i]; hj[0] = o.pelvis[0] + x * this.D.hipX * py2; hj[1] = o.pelvis[1] - 0.02; hj[2] = o.pelvis[2] - x * this.D.hipX * ps2;
      const wide = lerp(0.2, 0.13, run), front = (x === s ? -0.17 : 0.2) * st, sw = x * lerp(wide, 0.23, st);
      let fx = sw, fz = front, fy = 0, fp = 0;
      if (run > 0.01 || this.speed > 0.15) {
        const u = ((an.gait || 0) + (i ? 0.5 : 0)) % 1, S = 0.4, amp = str * S * 0.5 * sm(0.1, 0.9, this.speed); let q, lift = 0;
        if (u < S) q = lerp(1, -1, u / S); else { const w = (u - S) / (1 - S); q = lerp(-1, 1, w * w * (3 - 2 * w)); lift = Math.sin(Math.PI * w); }
        fx += lx * q * amp; fz += lz * q * amp; fy = lift * lerp(0.05, 0.2, run); fp = u < S ? (q < -0.3 ? (-q - 0.3) * 0.7 * run : 0) : lift * 0.5 * run;
      }
      if (keys && x === s && this.side) { const f = sm(0.48, 0.66, swing || serve ? ph : 0) * st; fy += 0.03 * f; fp += 0.75 * f; fz += 0.06 * f; }      // the back foot comes up on its toe in the follow-through
      if (jump > 0.02) { fy += jump + (i ? 0.02 : 0.1) * sm(0.02, 0.2, jump); fp += 0.6 * sm(0.02, 0.2, jump); fx = lerp(fx, x * 0.12, 0.5); }
      ft[0] = fx; ft[1] = fy + this.D.ankle; ft[2] = fz; o.footPitch[i] = fp; o.footYaw[i] = lerp(x * 0.18, (x === s ? s * 0.7 : s * 0.25), st);
      const an2 = [ft[0], ft[1] + fp * 0.05, ft[2] - fp * 0.03]; ik(hj, an2, this.D.thigh, this.D.shin, (o.kpole[i] = [x * 0.2 + Math.sin(o.pelvisYaw) * 0.5, 0.1, 1]), o.knee[i]); ft[0] = an2[0]; ft[1] = an2[1]; ft[2] = an2[2];
    }
    o.live = lw; o.cw = cw; o.back = this.side < 0 && !!keys; o.phase = ph; o.stroke = keys && (swing || serve) ? (an.shot || 'serve') : null; o.mode = an.name;
    return o;
  }
  _local(d, z) { const c = Math.cos(this.yaw), s = Math.sin(this.yaw); return z ? d.x * s + d.z * c : d.x * c - d.z * s; }
}
