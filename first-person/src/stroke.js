// One stroke, driven by the player's own hand. DOM-free, tested in node (tests/fp_stroke.test.mjs).
//
// Input: the heading of the racket (deg, + = to the right; for a phone relative to where the player holds it while waiting) at display rate. Output: where on a real stroke the player is right now:
//   side  'fh' | 'bh' of the picture,   ph  time axis of the stroke poses: 0 ready, BACK = complete take-back, 0.5 contact, END = finish over the shoulder, 1 ready again
//   fire  once, at the moment the racket comes through: { side, power, rise, head, early }
// Waiting and taking back, the racket is where the hand is: heading 0 = in front, 88 deg (phone 105) = complete take-back, right and left, at any time, ball or no ball. An incoming ball only adds
// a small first shoulder turn. The take-back is read from the turn itself and never mistaken for a stroke: a stroke needs speed TOWARD the net side after a take-back (or a ball that is there).
// If the hand is ahead of the ball the racket waits just behind the contact, if it stops early the stroke is finished naturally.
export const BACK = 0.27, WAIT = 0.462, HIT = 0.5, END = 0.86;
const wrap = (a) => ((a + 180) % 360 + 360) % 360 - 180, clamp = (x, a, b) => Math.max(a, Math.min(b, x)), sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, lerp = (a, b, t) => a + (b - a) * t;
export const STROKE = { full: 88, fullPhone: 105, go: 260, wMin: 430, goBack: 14, before: 70, autoFrom: 1.35, autoTo: 0.35, auto: 0, autoKeys: 0.96, finish: 0.44, recover: 0.36, late: 45, reach: 0.60 };

export class StrokeTracker {
  constructor(o = {}) { this.o = { ...STROKE, ...o }; this.state = 'ready'; this.ph = 0; this.side = 'fh'; this.back = 0; this.a = 0; this.v = 0; this.top = 0; this.t = 0; this.hist = []; this.g = 0; this.armed = true; this.hw = 1; this.rp = 0; this.kicked = null; }
  /** Heading of the last 0.1 s, weighted with the speed: the heading of one moment scatters by 31 to 38 deg from stroke to stroke, this by 25. */
  _head() { let a = 0, w = 0; for (const [t, az, el, v] of this.hist) if (t > this.t - 0.105) { const q = v * v * Math.max(0.02, Math.cos(el / 57.3)); a += az * q; w += q; } return w > 0 ? a / w : this.headAt; }
  /** Keys and mouse: the stroke is played for the player. */
  kick(side) { this.side = side; this.kicked = { t: 0 }; this.state = 'forward'; this.top = Math.max(this.top, 80); this.from = Math.max(this.ph, 0.18); this.fired = true; this.ac = 10; this.peak = 0; }
  /** The engine says: strings and ball have met. */
  hit() { if (this.state !== 'forward') { this.state = 'forward'; this.fired = true; this.ac = this.a; } this.ph = HIT; this.state = 'through'; this.tt = -1e-9; this.a0 = null; }
  /** az heading (deg) or null, el elevation (deg), w angular speed of the racket (deg/s) or null, R = +1 right-hander, plan { side, tc (s to the contact), swing } or null */
  update(dt, { az, el = 0, w = null, R = 1, plan = null, learn = false, still = false }) {
    const o = this.o; if (!Number.isFinite(az)) az = null; if (!Number.isFinite(el)) el = 0; if (!Number.isFinite(w)) w = null; this.t += dt; const live = az !== null, up = Math.cos(el / 57.3);
    if (live) {
      // a racket that points (almost) straight up has no heading, and passing overhead turns the heading by 180 deg: such frames carry no speed
      const d = this.az === undefined || this.az === null ? 0 : wrap(az - this.az), okv = up > 0.45 && (this.up || 0) > 0.45; this.del = (this.del || 0) + ((dt > 0 && this.elev !== undefined ? (el - this.elev) / dt : 0) - (this.del || 0)) * (1 - Math.exp(-dt / 0.03)); this.elev = el;      // tip still rising = the racket is on its way over the head, not yet a stroke
      this.az = az; this.up = up; const vr = dt > 0 && okv ? d / dt : 0; this.vr = (this.vr || 0) + (vr - (this.vr || 0)) * (1 - Math.exp(-dt / 0.022));
      if (learn) {
        // the middle is where the player holds the racket while waiting (not where the screen is): learned while it is quiet and no stroke is near
        if (this.c === undefined) this.c = az; this.since = this.state === 'ready' ? (this.since ?? 9) + dt : 0; const e = wrap(az - this.c);
        if (!still && this.since > 0.6 && up > 0.35 && (w ?? Math.abs(vr)) < 85 && (!plan || plan.tc > 1.0)) { this.quiet = Math.min(12, (this.quiet || 0) + dt); if (el > -35 && el < 72) { this.far = Math.abs(e) > 40 ? (this.far || 0) + dt : 0; this.c = wrap(this.c + e * (1 - Math.exp(-dt / (this.far > 0.7 ? 0.45 : 0.35 + 0.25 * this.quiet)))); } }      // fast at first, then calm: the middle must not wander with every way of standing around
        let r = wrap(az - this.c); if (this.state === 'ready' && Number.isFinite(this.rel) && Math.abs(r) > 140 && Math.abs(wrap(r - this.rel)) < 60 && Math.abs(this.rel) < 215) r = this.rel + wrap(r - this.rel); const sd = plan ? (plan.side === 'fh' ? R : -R) : 0;
        if (this.state !== 'ready') { while (r - this.rel > 180) r -= 360; while (r - this.rel < -180) r += 360; } else if (sd > 0 && r < -105) r += 360; else if (sd < 0 && r > 105) r -= 360;      // far behind the back belongs to the side of the ball
        az = r;
      }
      this.rel = az; this.hist.push([this.t, az, el, w ?? Math.abs(vr)]); while (this.hist.length > 90) this.hist.shift();
    } else { this.vr = 0; this.az = null; }
    const sg = (side) => (side === 'fh' ? 1 : -1) * R; let fire = null;
    if (this.state === 'ready') {
      const h = live ? az * R : 0, sp = Math.abs(this.vr || 0);      // + = forehand side
      // after a stroke the hand is still on the other side: it leads again as soon as it is back in front, rests, or belongs to the next ball
      if (!this.armed) { this.tr = (this.tr || 0) + dt; this.still = sp < 60 ? (this.still || 0) + dt : 0; if (!live || Math.abs(h) < 35 || (plan && plan.tc < 1.1 && (plan.side === 'fh') === h > 0)) this.armed = true; }
      const lead = this.armed || this.still > 0.35 || this.tr > 1.2 ? 1 : 0; this.hw += clamp(lead - this.hw, -dt / 0.2, dt / 0.2); let hb = clamp(h / (learn ? o.fullPhone : o.full), -1, 1) * this.hw * sm(0.30, 0.62, live ? up : 1); if (plan && hb && (hb > 0) !== (plan.side === 'fh')) hb *= lerp(0.45, 1, sm(0.75, 1.2, plan.tc));
      const au = plan ? (plan.side === 'fh' ? 1 : -1) * (live && learn ? o.auto : o.autoKeys) * sm(o.autoFrom, o.autoTo, plan.tc) : 0, goal = hb + au * (1 - Math.min(1, Math.abs(hb)));
      this.g += clamp((goal - this.g) * (1 - Math.exp(-(live ? 26 : 12) * dt)), -11 * dt, 11 * dt); const side = this.g >= 0 ? 'fh' : 'bh'; if (side !== this.side) { this.side = side; this.top = 0; } const s = sg(this.side), a = this.a = live ? h * (side === 'fh' ? 1 : -1) : 0, v = this.v = live ? this.vr * s : 0;
      this.top = this.hw < 0.5 ? 0 : up < 0.45 ? this.top : Math.max(a, this.top - 45 * dt); this.back = Math.abs(this.g); this.ph = BACK * this.back;
      // forward?
      if (live && this.armed && up > 0.45 && (w === null || w > o.wMin) && !(learn && el > 40 && this.del > 40) && v < -o.go && this.top - a > o.goBack && (this.top > 32 || (plan && plan.tc < 0.5))) { this.state = 'forward'; this.fired = false; this.ac = clamp(this.top - o.before, -12, 80); this.from = Math.max(0.16, this.ph); this.peak = 0; this.over = 0; this.tf = 0; this.e0 = el; this.a1 = a; }
    } else if (this.state === 'forward') {
      const s = sg(this.side), a = this.a = live ? az * s : 0, v = this.v = live ? this.vr * s : 0; let k; this.tf = (this.tf || 0) + dt;
      if (this.kicked) { this.kicked.t += dt; k = clamp(this.kicked.t / 0.13, 0, 1); k = k * k * (2 - k) * 1; } else k = clamp((this.top - a) / Math.max(20, this.top - this.ac), 0, 1); this.kNow = k;
      const sp = this.hist.length ? this.hist[this.hist.length - 1][3] : 0; if (sp > this.peak) { this.peak = sp; this.headAt = az; }
      if (!this.fired && live && k >= 1) { this.over += dt; if (sp < 0.96 * this.peak || this.over > 0.030) { this.fired = true; const n = this.hist.length, b = this.hist[Math.max(0, n - 6)], c = this.hist[n - 1], dz = Math.abs(c[1] - b[1]) || 1; if (plan && !plan.swing && plan.tc < o.reach) { if (learn) this.c = wrap(this.c + clamp(0.22 * (this.headAt - sg(this.side) * 58), -9, 9)); fire = { side: this.side, speed: this.peak, rise: Math.atan2(c[2] - b[2], dz) * 57.3, head: this._head() }; } this.free = !fire; } }
      if (plan && !plan.swing && this.fired && !this.free) this.waitT = (this.waitT || 0) + dt; else this.waitT = 0; if (this.waitT > 0.25) this.free = true;      // the engine did not take it
      const cap = plan && plan.tc > -0.40 && (plan.swing || (this.fired && !this.free) || (plan.tc < 0.45 && plan.tc > 0)) ? WAIT : HIT; const goal = Math.min(cap, lerp(this.from, HIT, k)); this.ph += clamp(goal - this.ph, 0, 9 * dt) * 1; this.ph = Math.max(this.ph, Math.min(goal, this.ph + 5 * dt));
      if (this.ph >= HIT - 1e-6 && cap === HIT && (this.fired || !live)) { this.state = 'through'; this.tt = 0; this.a0 = a; }
      else if (!this.kicked && live && !this.fired && v > 120 && this.tf > 0.05) { this.state = 'ready'; this.back = Math.min(1, this.ph / BACK); this.g = this.back * (this.side === 'fh' ? 1 : -1); this.top = a; }                                       // changed his mind: back again
      else if (this.tf > 0.9 && (!plan || plan.tc < -0.4 || !plan.swing)) { this.state = 'through'; this.tt = 0; this.a0 = a; }
    } else if (this.state === 'through') {
      const s = sg(this.side), a = this.a = live ? az * s : this.a; this.v = live ? this.vr * s : 0; if (this.a0 === null) this.a0 = a; else this.tt += dt; this.kicked = null; const own = live ? clamp((this.a0 - a) / 95, 0, 1) : 0, time = clamp(this.tt / o.finish, 0, 1), u = Math.max(time, Math.min(own, time + 0.35)); this.ph = Math.max(this.ph, Math.min(HIT + (END - HIT) * (1 - (1 - u) ** 1.5), HIT + 2.6 * Math.max(0, this.tt))); if (u >= 1) { this.state = 'recover'; this.tt = 0; this.rp = 0; this.aEnd = Math.max(60, -a); }
    } else {      // back to the front together with the hand; by itself when the next ball comes or the hand rests
      this.tt += dt; const a = this.a = live ? az * sg(this.side) : 0; this.v = 0; const q = !live || this.tt > 0.6 || (plan && plan.tc < 1.2) ? 1 : clamp(1 - (-a - 25) / (this.aEnd - 25), 0, 1); this.rp += clamp(q - this.rp, 0, dt / o.recover); this.ph = END + (1 - END) * sm(0, 1, this.rp);
      if (this.rp >= 1) { this.state = 'ready'; this.ph = 0; this.back = 0; this.g = 0; this.top = 0; this.armed = false; this.hw = 0; this.tr = 0; this.still = 0; this.fired = false; this.tf = 0; }
    }
    return { side: this.side, ph: this.ph, state: this.state, swinging: this.state !== 'ready', back: this.back, fire, rel: this.rel ?? 0, k: this.kNow ?? 0 };
  }
}

/** Direction in which the racket head goes through an overhead contact (deg, + = right, 0 = straight ahead). h: [t (s), heading from the middle, tip height, deg/s], newest last. */
export function swingHeading(h, win = 0.09) {
  const v = (q) => { const a = q[1] / 57.29578, e = q[2] / 57.29578; return [Math.sin(a) * Math.cos(e), Math.cos(a) * Math.cos(e)]; }; let x = 0, z = 0; if (h.length < 3) return null; const t1 = h[h.length - 1][0];
  for (let i = 1; i < h.length; i++) if (h[i][0] >= t1 - win) { const a = v(h[i - 1]), b = v(h[i]), w = h[i][3] || 1; x += (b[0] - a[0]) * w; z += (b[1] - a[1]) * w; } if (Math.hypot(x, z) < 1e-6) return null;
  return z > 0 ? Math.atan2(x, z) * 57.29578 : null;
}
