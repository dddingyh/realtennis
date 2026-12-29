// Swing direction -> aim. The phone does not know where the screen is and its yaw drifts (gyro bias, typically 0.1 - 1 deg/s), so every stroke is
// compared with the player's OWN recent strokes on the same side: racket turned further left than usual = ball to the left. DOM-free.
//   state: centre heading of forehands, of backhands, and the common drift rate - a 3-state Kalman filter.
//   Strokes are aimed, so a stroke is explained as left / centre / right (soft assignment) before it corrects the centre.
const wrap = (a) => ((a + 180) % 360 + 360) % 360 - 180;
const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
export const AIM_SPAN = 25;        // deg from the centre that count as "all the way to the side"
const SIGMA = 11, SIGMA_RATE = 1.0, Q_C = 0.8, Q_R = 0.02;     // stroke noise (deg), prior drift (deg/s), process noise per sqrt(s)

export class AimTracker {
  /** prior: { fh, bh, sd }: headings of a straight stroke when they are known (first person: the racket points to the side when the strings look to the net) */
  constructor({ span = AIM_SPAN, feature = 'head', prior = null } = {}) { this.prior = prior; this.span = span; this.feature = feature; this.straight = false; this.reset(); }
  reset() { this.x = [0, 0, 0]; this.P = [[1e4, 0, 0], [0, 1e4, 0], [0, 0, SIGMA_RATE ** 2]]; this.n = { fh: 0, bh: 0 }; this.t = null; this.epoch = null; const q = this.prior; if (q) { this.x = [q.fh, q.bh, 0]; this.P = [[q.sd ** 2, 0, 0], [0, q.sd ** 2, 0], [0, 0, 0.01]]; this.n = { fh: 1, bh: 1 }; } }
  /** While true (rhythm calibration: "just swing"), every stroke counts as a straight one. */
  setStraight(v) { this.straight = !!v; }
  get ready() { return this.n.fh + this.n.bh >= 3; }
  _k(m) { return Number.isFinite(m[this.feature]) ? (m.side === 'fh' ? 0 : m.side === 'bh' ? 1 : -1) : -1; }
  _centre(k, ts) { return this.x[k] + this.x[2] * this._dt(ts); }
  _dt(ts) { return this.t === null || !Number.isFinite(ts) ? 0 : clamp((ts - this.t) / 1000, 0, 60); }
  _frame(m) { if (m.epoch !== undefined && m.epoch !== this.epoch) { if (this.epoch !== null) this.reset(); this.epoch = m.epoch; } }
  /** Aim of a swing message: -1 = full left .. +1 = full right on the player's screen; null = unknown (no heading, or first stroke on this side). */
  aim(m, soft = false) {
    this._frame(m);
    const k = this._k(m); if (k < 0 || !this.n[m.side]) return null;
    const v = -wrap(m[this.feature] - this._centre(k, m.ts)) / this.span, a = Math.abs(v); if (soft) return Math.sign(v) * (a < 0.8 ? a : 0.8 + 0.36 * (1 - Math.exp(-(a - 0.8) / 0.36)));      // soft: very wide swings end just outside the line
    return clamp(v, -1, 1);      // headings grow counter-clockwise = to the left
  }
  /** Learn from a movement that really was a stroke (not from backswings). */
  learn(m) {
    this._frame(m);
    const k = this._k(m); if (k < 0) return;
    const dt = this._dt(m.ts), P = this.P, x = this.x;
    if (Number.isFinite(m.ts)) this.t = Math.max(this.t ?? -Infinity, m.ts);
    // predict: centres move with the drift rate
    x[0] += x[2] * dt; x[1] += x[2] * dt;
    const F = [[1, 0, dt], [0, 1, dt], [0, 0, 1]], FP = F.map((r) => [0, 1, 2].map((j) => r[0] * P[0][j] + r[1] * P[1][j] + r[2] * P[2][j]));
    const N = FP.map((r) => F.map((f) => r[0] * f[0] + r[1] * f[1] + r[2] * f[2]));
    const qc = Q_C * Q_C * dt; N[0][0] += qc; N[1][1] += qc; N[0][1] += 0.8 * qc; N[1][0] += 0.8 * qc; N[2][2] += Q_R * Q_R * dt;
    const h = m[this.feature];
    if (!this.n[m.side]) x[k] = h;
    this.n[m.side]++;
    let e = wrap(h - x[k]), R = SIGMA * SIGMA;
    if (!this.straight) {
      const V = N[k][k] + R, S = this.span, cls = [[-S, 0.3], [0, 0.4], [S, 0.3]].map(([c, p]) => [c, p * Math.exp(-0.5 * (e - c) ** 2 / V)]);
      const W = cls.reduce((a, c) => a + c[1], 0) + 1e-12, mu = cls.reduce((a, c) => a + c[0] * c[1], 0) / W, v = cls.reduce((a, c) => a + (c[0] - mu) ** 2 * c[1], 0) / W;
      e -= mu; R += v;
    }
    e = clamp(e, -40, 40);
    const V = N[k][k] + R, K = [N[0][k] / V, N[1][k] / V, N[2][k] / V], row = N[k].slice();
    for (let i = 0; i < 3; i++) { x[i] += K[i] * e; for (let j = 0; j < 3; j++) P[i][j] = N[i][j] - K[i] * row[j]; }
    x[2] = clamp(x[2], -3, 3); x[0] = wrap(x[0]); x[1] = wrap(x[1]);
  }
}
