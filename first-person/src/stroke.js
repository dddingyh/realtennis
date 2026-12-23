// One stroke, driven by the player's own hand. DOM-free, tested in node (tests/fp_stroke.test.mjs).
//
// Input: the heading of the racket (deg, + = to the right of straight ahead) at display rate. Output: where on a real stroke the player is right now:
//   side  'fh' | 'bh' of the picture,   ph  time axis of the stroke poses: 0 ready, BACK = complete take-back, 0.5 contact, END = finish over the shoulder, 1 ready again
//   fire  once, at the moment the racket comes through: { side, power, rise, head, early }
// The take-back is read from the turn itself and never mistaken for a stroke: a stroke needs speed TOWARD the net side after a take-back (or a ball that is there).
// If the hand is ahead of the ball the racket waits just behind the contact, if it stops early the stroke is finished naturally.
export const BACK = 0.27, WAIT = 0.462, HIT = 0.5, END = 0.86;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, lerp = (a, b, t) => a + (b - a) * t;
export const STROKE = { full: 85, go: 260, goBack: 14, before: 70, autoFrom: 1.35, autoTo: 0.55, auto: 0.85, finish: 0.36, recover: 0.30, late: 45, reach: 0.60 };

export class StrokeTracker {
  constructor(o = {}) { this.o = { ...STROKE, ...o }; this.state = 'ready'; this.ph = 0; this.side = 'fh'; this.back = 0; this.a = 0; this.v = 0; this.top = 0; this.t = 0; this.hist = []; this.rest = 0; this.kicked = null; }
  /** Keys and mouse: the stroke is played for the player. */
  kick(side) { this.side = side; this.kicked = { t: 0 }; this.state = 'forward'; this.top = Math.max(this.top, 80); this.from = Math.max(this.ph, 0.18); this.fired = true; this.ac = 10; this.peak = 0; }
  /** The engine says: strings and ball have met. */
  hit() { if (this.state !== 'forward') { this.state = 'forward'; this.fired = true; this.ac = this.a; } this.ph = HIT; this.state = 'through'; this.tt = -1e-9; this.a0 = null; }
  /** az heading (deg) or null, el elevation (deg), w angular speed of the racket (deg/s) or null, R = +1 right-hander, plan { side, tc (s to the contact), swing } or null */
  update(dt, { az, el = 0, w = null, R = 1, plan = null }) {
    const o = this.o; if (!Number.isFinite(az)) az = null; if (!Number.isFinite(el)) el = 0; if (!Number.isFinite(w)) w = null; this.t += dt; const live = az !== null; if (live) { if (this.az === undefined || this.az === null) this.az = az; const d = clamp(az - this.az, -180, 180); this.az = az; const vr = dt > 0 ? d / dt : 0; this.vr = (this.vr || 0) + (vr - (this.vr || 0)) * (1 - Math.exp(-dt / 0.022)); this.hist.push([this.t, az, el, w ?? Math.abs(vr)]); while (this.hist.length > 90) this.hist.shift(); }
    else { this.vr = 0; this.az = null; }
    const sg = (side) => (side === 'fh' ? 1 : -1) * R; let fire = null;
    if (this.state === 'ready') {
      // which side: the ball's, unless the hand has clearly gone to the other one; without a ball the hand's
      const h = live ? az : 0, own = Math.abs(h) > 28 && this.rest <= 0 ? ((h > 0) === (R > 0) ? 'fh' : 'bh') : null, want = plan ? (own && own !== plan.side && Math.abs(h) > 45 ? own : plan.side) : own || this.side;
      if (want !== this.side) { if (this.ph < 0.05) { this.side = want; this.top = 0; } } const s = sg(this.side), a = this.a = live ? h * s : 0, v = this.v = live ? this.vr * s : 0;
      if (this.rest > 0) { this.rest -= dt; if (!live || Math.abs(h) < 30 || (plan && plan.tc < 0.9)) this.rest = Math.min(this.rest, 0); }
      this.top = this.rest > 0 ? 0 : Math.max(a, this.top - 45 * dt);
      const mine = this.rest > 0 || want !== this.side ? 0 : clamp(a / o.full, 0, 1), auto = plan && want === this.side && plan.side === this.side ? o.auto * sm(o.autoFrom, o.autoTo, plan.tc) + (1 - o.auto) * sm(0.5, 0.25, plan.tc) : 0, goal = Math.max(mine, auto); this.back += (goal - this.back) * (1 - Math.exp(-(goal > this.back ? 15 : 9) * dt)); this.ph = BACK * this.back;
      // forward?
      if (live && this.rest <= 0 && v < -o.go && this.top - a > o.goBack && (this.top > 32 || (plan && plan.tc < 0.5))) { this.state = 'forward'; this.fired = false; this.ac = clamp(this.top - o.before, -12, 80); this.from = Math.max(0.16, this.ph); this.peak = 0; this.over = 0; this.tf = 0; this.e0 = el; this.a1 = a; }
    } else if (this.state === 'forward') {
      const s = sg(this.side), a = this.a = live ? az * s : 0, v = this.v = live ? this.vr * s : 0; let k; this.tf = (this.tf || 0) + dt;
      if (this.kicked) { this.kicked.t += dt; k = clamp(this.kicked.t / 0.13, 0, 1); k = k * k * (2 - k) * 1; } else k = clamp((this.top - a) / Math.max(20, this.top - this.ac), 0, 1);
      const sp = this.hist.length ? this.hist[this.hist.length - 1][3] : 0; if (sp > this.peak) { this.peak = sp; this.headAt = az; }
      if (!this.fired && live && k >= 1) { this.over += dt; if (sp < 0.96 * this.peak || this.over > 0.030) { this.fired = true; const n = this.hist.length, b = this.hist[Math.max(0, n - 6)], c = this.hist[n - 1], dz = Math.abs(c[1] - b[1]) || 1; if (plan && !plan.swing && plan.tc < o.reach) fire = { side: this.side, speed: this.peak, rise: Math.atan2(c[2] - b[2], dz) * 57.3, head: this.headAt }; this.free = !fire; } }
      if (plan && !plan.swing && this.fired && !this.free) this.waitT = (this.waitT || 0) + dt; else this.waitT = 0; if (this.waitT > 0.25) this.free = true;      // the engine did not take it
      const cap = plan && plan.tc > -0.40 && (plan.swing || (this.fired && !this.free) || (plan.tc < 0.45 && plan.tc > 0)) ? WAIT : HIT; const goal = Math.min(cap, lerp(this.from, HIT, k)); this.ph += clamp(goal - this.ph, 0, 9 * dt) * 1; this.ph = Math.max(this.ph, Math.min(goal, this.ph + 5 * dt));
      if (this.ph >= HIT - 1e-6 && cap === HIT && (this.fired || !live)) { this.state = 'through'; this.tt = 0; this.a0 = a; }
      else if (!this.kicked && live && !this.fired && v > 120 && this.tf > 0.05) { this.state = 'ready'; this.back = this.ph / BACK; this.top = a; }                                       // changed his mind: back again
      else if (this.tf > 0.9 && (!plan || plan.tc < -0.4 || !plan.swing)) { this.state = 'through'; this.tt = 0; this.a0 = a; }
    } else if (this.state === 'through') {
      const s = sg(this.side), a = this.a = live ? az * s : this.a; this.v = live ? this.vr * s : 0; if (this.a0 === null) this.a0 = a; else this.tt += dt; this.kicked = null; const own = live ? clamp((this.a0 - a) / 95, 0, 1) : 0, time = clamp(this.tt / o.finish, 0, 1), u = Math.max(time, Math.min(own, time + 0.35)); this.ph = Math.max(this.ph, Math.min(HIT + (END - HIT) * (1 - (1 - u) ** 1.5), HIT + 2.6 * Math.max(0, this.tt))); if (u >= 1) { this.state = 'recover'; this.tt = 0; }
    } else { this.tt += dt; this.a = live ? az * sg(this.side) : 0; this.v = 0; this.ph = END + (1 - END) * sm(0, 1, this.tt / o.recover); if (this.tt >= o.recover) { this.state = 'ready'; this.ph = 0; this.back = 0; this.top = 0; this.rest = 1.1; this.fired = false; this.tf = 0; } }
    return { side: this.side, ph: this.ph, state: this.state, swinging: this.state !== 'ready', back: this.back, fire };
  }
}
