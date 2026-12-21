// Pure maths + data model of the racket pose lab (DOM-free, Node-testable).
// Pose frame (same as the {t:'pose'} message): y up, forward = -z, x = right. Quaternions are [x, y, z, w] and rotate
// device-frame vectors into that world: device x = across the face, device y = racket axis (grip -> head), device z = face normal (out of the screen).
export const DEG = Math.PI / 180;
export const RACKET = Object.freeze({ length: 0.685, grip: 0.18, throat: 0.28, headCenter: 0.525, headRx: 0.13, headRy: 0.16, sweet: 0.5 });

export const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export function qrot(q, v) {
  const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}
export const qyaw = (a) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)];            // rotation about world up
export function qnormalize(q) { const n = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / n, q[1] / n, q[2] / n, q[3] / n]; }

// Heading of the racket in the horizontal plane: 0 = pointing forward (-z), + = towards the player's right (+x), radians.
// Uses the racket axis; when it points (almost) straight up / down, the face normal is used instead. null when undefined.
export function headingOf(q) {
  for (const ax of [[0, 1, 0], [0, 0, -1]]) {
    const h = qrot(q, ax);
    if (Math.hypot(h[0], h[2]) > 0.35) return Math.atan2(h[0], -h[2]);
  }
  return null;
}
// Yaw correction that makes the current heading "forward": apply as qmul(qyaw(fix), q). Returns 0 when undefined.
export function recenterFix(q) { const h = headingOf(q); return h === null ? 0 : h; }
export const applyYaw = (fix, q) => qmul(qyaw(fix), q);

// Position of a point on the racket (racket-local y metres from the grip) given the hand position.
export function racketPoint(q, hand, y, x = 0, z = 0) { const v = qrot(q, [x, y, z]); return [hand[0] + v[0], hand[1] + v[1], hand[2] + v[2]]; }
// Racket pitch above the horizon (deg) and face elevation (deg): handy read-outs.
export function pitchDeg(q) { return Math.asin(Math.max(-1, Math.min(1, qrot(q, [0, 1, 0])[1]))) / DEG; }
export function faceDeg(q) { return Math.asin(Math.max(-1, Math.min(1, qrot(q, [0, 0, 1])[1]))) / DEG; }

// Colour of the trail by head speed (m/s): blue -> cyan -> yellow -> red.
export function speedColor(v, vMax = 8) {
  const u = Math.max(0, Math.min(1, v / vMax)), stops = [[0, [0.25, 0.45, 1]], [0.35, [0.1, 0.9, 0.95]], [0.7, [1, 0.9, 0.2]], [1, [1, 0.25, 0.2]]];
  for (let i = 1; i < stops.length; i++) if (u <= stops[i][0]) {
    const [u0, c0] = stops[i - 1], [u1, c1] = stops[i], k = (u - u0) / (u1 - u0);
    return [c0[0] + (c1[0] - c0[0]) * k, c0[1] + (c1[1] - c0[1]) * k, c0[2] + (c1[2] - c0[2]) * k];
  }
  return stops[3][1];
}

export const SHOT_CN = { topspin: '上旋', flat: '平击', slice: '切削', lob: '挑高' };
export const SIDE_CN = { fh: '正手', bh: '反手' };
export const SHOT_COLOR = { topspin: '#ff9f43', flat: '#54a0ff', slice: '#5fd38d', lob: '#c78bff' };

// Ring buffer of pose samples on the HOST timeline (ms): {t, q (yaw-fixed), w:[x,y,z] deg/s, a, wmag, head:[x,y,z]}.
export class PoseTrack {
  constructor({ keepMs = 6000, hand = [0.22, 1.05, 0] } = {}) {
    this.keepMs = keepMs; this.hand = hand; this.items = []; this.fix = 0; this.rawLast = null;
    this.v = [0, 0, 0];                 // leaky hand-velocity estimate (m/s), world y-up
    this.arrivals = [];                 // host arrival times (ms) for the fps estimate
    this.ageEma = null; this.lastAge = null; this.count = 0;
  }
  recenter() { if (!this.rawLast) return false; this.fix = recenterFix(this.rawLast); this.clearTrail = true; return true; }
  // m: sanitized pose message; te: host-timeline time of the sample; tArrive: host arrival time (both ms)
  add(m, te, tArrive) {
    const q = applyYaw(this.fix, qnormalize(m.q));
    this.rawLast = qnormalize(m.q);
    const fixRot = (v) => qrot(qyaw(this.fix), v);
    const w = fixRot(m.w), a = fixRot(m.a);
    const prev = this.items[this.items.length - 1];
    const dt = prev ? Math.max(0, Math.min(0.1, (te - prev.t) / 1000)) : 0;
    if (dt > 0) {            // leaky integration of the (gravity-free) world acceleration: a rough, drift-free hand-speed estimate
      const k = Math.exp(-dt / 0.35);
      this.v = [(this.v[0] + a[0] * dt) * k, (this.v[1] + a[1] * dt) * k, (this.v[2] + a[2] * dt) * k];
    }
    const item = { t: te, q, w, a, wmag: Math.hypot(w[0], w[1], w[2]), v: this.v.slice(), head: racketPoint(q, this.hand, RACKET.sweet), tip: racketPoint(q, this.hand, RACKET.length), throat: racketPoint(q, this.hand, RACKET.throat) };
    item.headSpeed = prev && dt > 0 ? Math.hypot(item.head[0] - prev.head[0], item.head[1] - prev.head[1], item.head[2] - prev.head[2]) / dt : 0;
    this.items.push(item); this.count++;
    while (this.items.length && te - this.items[0].t > this.keepMs) this.items.shift();
    this.arrivals.push(tArrive); while (this.arrivals.length && tArrive - this.arrivals[0] > 1000) this.arrivals.shift();
    const age = tArrive - te; this.lastAge = age; this.ageEma = this.ageEma === null ? age : this.ageEma + (age - this.ageEma) * 0.1;
    return item;
  }
  get fps() { return this.arrivals.length; }                          // packets in the last second
  get last() { return this.items[this.items.length - 1] || null; }
  // items with te in [t0, t1]
  slice(t0, t1) { return this.items.filter((i) => i.t >= t0 && i.t <= t1); }
  // vertical rise angle (deg) of the leaky hand velocity: > 0 = moving up
  riseDeg() { const v = this.v, h = Math.hypot(v[0], v[2]); return Math.abs(v[1]) + h < 0.4 ? 0 : Math.atan2(v[1], Math.max(h, 0.3)) / DEG; }
}
