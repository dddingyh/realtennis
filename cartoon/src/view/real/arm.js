// Anatomical arm solver: given where the hand must hold the racket (or simply be), finds an elbow position and a hand roll that a human arm can do.
// Pure maths (no three.js), all in character space (x = left, y = up, z = forward).
//
// Free variables: psi = swivel of the elbow around the shoulder-wrist line (measured from the previous frame), and the roll of the hand around the racket handle. Both are carried
// from frame to frame with limited speed, so the arm never flips. The cost keeps every joint inside its range:
//   shoulder: axial rotation of the upper arm (neutral = elbow flexes forward with the arm held out), forearm: pronation, wrist: bend.
const D = Math.PI / 180, clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mad = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const perp = (v, ax) => mad(v, ax, -dot(v, ax));
/** rotate v around unit axis k by angle a */
export const rot = (v, k, a) => { const c = Math.cos(a), s = Math.sin(a), d = dot(k, v) * (1 - c), x = cross(k, v); return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d]; };
/** v carried along by the smallest rotation that takes unit a to unit b */
export const carry = (v, a, b) => { const x = cross(a, b), s = Math.hypot(...x), c = dot(a, b); if (s < 1e-7) return c > 0 ? v.slice() : mad(v, a, -2 * dot(v, a)); return rot(v, [x[0] / s, x[1] / s, x[2] / s], Math.atan2(s, c)); };
/** signed angle from a to b around unit axis k */
export const ang = (a, b, k) => Math.atan2(dot(cross(a, b), k), dot(a, b));
const over = (x, lim) => { const e = Math.max(0, Math.abs(x) - lim); return e * e * 14; };

export class Arm {
  /** rest: { side: +1 left / -1 right, lu, lf, hand: distance wrist -> grip centre, palm: grip offset in front of the palm } */
  constructor(o) { Object.assign(this, { hand: 0.09, palm: 0.022, tf0: 0 }, o); this.psi = null; this.dir = null; this.kp = null; this.hw = 0; }
  reset() { this.psi = null; this.dir = null; this.tu = undefined; this.tf = undefined; this.bend = null; }
  /** Neutral direction of the elbow hinge normal for an upper arm pointing along u: carried from the arm held out sideways and a little forward. */
  hinge0(u, cq) { const s = this.side, ref = nrm(this._r(cq, [0.80 * s, -0.10, 0.60])), n = nrm(this._r(cq, perp([0, -s, 0], nrm([0.80 * s, -0.10, 0.60])))); return nrm(perp(carry(n, ref, u), u)); }
  _r(b, v) { return [b[0][0] * v[0] + b[1][0] * v[1] + b[2][0] * v[2], b[0][1] * v[0] + b[1][1] * v[1] + b[2][1] * v[2], b[0][2] * v[0] + b[1][2] * v[1] + b[2][2] * v[2]]; }
  _eval(q, psi, kp, out) {
    const { S, T, axis, pole, cq, palmTo, palmW } = q, s = this.side; let fd = q.fd, k, pn, W, E, u, n, d;
    for (let it = 0; it < 2; it++) {
      if (axis) { const phi = clamp(Math.atan2(dot(fd, kp), dot(fd, axis)), 48 * D, 108 * D); k = nrm([axis[0] * Math.cos(phi) + kp[0] * Math.sin(phi), axis[1] * Math.cos(phi) + kp[1] * Math.sin(phi), axis[2] * Math.cos(phi) + kp[2] * Math.sin(phi)]); const across = nrm(perp(axis, k)); pn = cross(k, across); if (s < 0) pn = [-pn[0], -pn[1], -pn[2]]; W = mad(mad(T, k, -this.hand), pn, -this.palm); out.across = across; }
      else { k = fd; W = mad(T, k, -this.hand); }
      let v = sub(W, S); d = Math.hypot(...v); const L = (this.lu + this.lf) * 0.992; if (d > L) { v = v.map((x) => x * L / d); d = L; W = mad(S, v, 1); } const e = v.map((x) => x / d), x = clamp((this.lu ** 2 - this.lf ** 2 + d * d) / (2 * d), -this.lu, this.lu), h = Math.sqrt(Math.max(0, this.lu ** 2 - x * x));
      const pp = perp(pole, e); let p0 = perp(this.dir || pole, e); if (Math.hypot(...p0) < 0.02) p0 = perp([0.02, -1, -0.3], e); const dir = rot(nrm(p0), e, psi); out.dir = dir; out.pc = Math.hypot(...pp) - dot(dir, pp); E = mad(mad(S, e, x), dir, h); u = nrm(sub(E, S)); fd = nrm(sub(W, E)); n = nrm(cross(dir, e)); out.short = Math.max(0, Math.hypot(...sub(W, S)) - L);
    }
    out.n0 = null; // joint angles; with a (nearly) straight elbow the hinge has no visible direction: keep the shoulder relaxed and let the forearm turn
    const n0 = this.hinge0(u, cq); let tu = ang(n0, n, u); const el = Math.acos(clamp(dot(u, fd), -1, 1)), loose = 1 - sm(12 * D, 38 * D, el); if (loose > 0) { tu = lerp(tu, 0.8 * Math.sin(tu), loose); n = rot(n0, u, tu); }
    let tf = 0, wb = 0;
    if (axis) { const nf = n, pk = perp(carry(pn, k, fd), fd); tf = ang([s * nf[0], s * nf[1], s * nf[2]], pk, fd);           // neutral: palm faces inward, thumb up
      wb = Math.acos(clamp(dot(k, fd), -1, 1)); }
    out.E = E; out.W = W; out.u = u; out.f = fd; out.n = n; out.k = k; out.pn = pn; out.tu = tu; out.tf = tf; out.wb = wb; out.d = d; out.n0 = n0; out.el = el;
    let c = 0.22 * tu * tu + over(tu, 75 * D) + 1.6 * out.pc; if (axis) { c += 0.30 * tf * tf + over(tf, 70 * D) + 0.9 * wb * wb + over(wb, 40 * D); if (palmW > 0) c += palmW * (1 - dot(pn, palmTo)); }
    return c;
  }
  /**
   * First person: the racket is given by the player's hand and must not be argued with. No search, no limits that could make it jump: a continuous function of its input
   * (elbow toward the pole, fist around the handle in line with the forearm), so a quiet hand gives a quiet arm. Same result as solve().
   */
  follow(S, T, axis, pole, cq, dt = 1 / 60) {
    const s = this.side, A = axis && nrm(axis), q = { S, T, axis: A, pole: nrm(pole), cq, palmTo: null, palmW: 0, fd: this.fd || nrm(sub(T, S)) }, o = {}; this.dir = null; this.psi = 0;
    for (let i = 0; i < 4; i++) {
      let kp = null; if (A) { kp = perp(q.fd, A); const l = Math.hypot(...kp); if (l < 0.35) { const p = perp(this.kp || [0, -1, 0.3], A); kp = mad(kp, nrm(p), 0.35 - l); } kp = nrm(Math.hypot(...kp) < 1e-3 ? perp([0, -1, 0.3], A) : kp); }
      this._eval(q, 0, kp, o); this.kpNext = kp; if (Math.hypot(...sub(o.f, q.fd)) < 1e-5) break; q.fd = o.f;
    }
    this.fd = o.f; if (A) { const m = 1 - Math.exp(-30 * dt); this.kp = this.kp ? nrm(this.kp.map((x, i) => lerp(x, this.kpNext[i], m))) : this.kpNext; }
    const near = (v, last, r, lim) => { if (last === undefined) return clamp(v, -lim, lim); const d = wrap(v - last); return clamp(last + clamp(d, -r * dt, r * dt), -lim, lim); };
    o.tu = this.tu = near(o.tu, this.tu, 25, 1.75); o.tf = this.tf = A ? near(o.tf, this.tf, 30, 2.2) : near(this.tf0, this.tf, 12, 2.2); if (!A) { const pn = rot([s * o.n[0], s * o.n[1], s * o.n[2]], o.f, o.tf); o.k = o.f; o.pn = nrm(perp(pn, o.k)); }
    let c = cross(o.pn, o.k); o.across = [s * c[0], s * c[1], s * c[2]]; if (A && dot(o.across, A) < 0) { o.pn = o.pn.map((x) => -x); o.across = o.across.map((x) => -x); } o.A = A || o.across; o.off = 0; o.bend = null; this.bend = null; return o;
  }
  /**
   * S shoulder, T grip centre (or hand centre), axis racket direction or null, pole natural elbow direction, cq chest basis [x,y,z], palmTo / palmW preferred palm direction,
   * exact 0..1: how strictly the racket direction must be kept (1 at contact; elsewhere the joint limits win and the racket gives way).
   * Result: E, W, u, f, n (elbow, wrist, directions, hinge), k / across / pn (hand frame), A (racket direction the hand really holds), tu, tf, wb (joint angles).
   */
  solve(S, T, axis, pole, cq, palmTo = null, palmW = 0, dt = 1 / 60, exact = 0) {
    const q = { S, T, axis: axis && nrm(axis), pole: nrm(pole), cq, palmTo, palmW, fd: this.fd || nrm(sub(T, S)) }, a = this._a || (this._a = {}), first = this.psi === null;
    const base = () => { let kp = perp(q.fd, q.axis); const l = Math.hypot(...kp); if (l < 0.35 && this.kp) { const o = perp(this.kp, q.axis); kp = mad(kp, nrm(o), 0.35 - l); } if (Math.hypot(...kp) < 1e-3) kp = perp([0, -1, 0.3], q.axis); return nrm(kp); };
    const kp0 = axis ? base() : null, stay = first ? 0 : 0.2; let best = 1e9, bp = 0, bk = 0; const tryit = (p, r) => { const dp = first ? 0 : p, c = this._eval(q, p, axis ? rot(kp0, q.axis, r) : null, a) + stay * dp * dp + 0.15 * r * r; if (c < best) { best = c; bp = p; bk = r; } };
    for (let x = -9; x <= 9; x++) for (const r of axis ? [-0.7, 0, 0.7] : [0]) tryit(x * 18 * D, r);
    for (const st of [9, 4.5, 2.2, 1.1]) { const p = bp, r = bk; tryit(p + st * D, r); tryit(p - st * D, r); if (axis) { tryit(p, r + st * 2.4 * D); tryit(p, r - st * 2.4 * D); } }
    const lim = 2400 * D * dt; this.psi = first ? bp : clamp(wrap(bp), -lim, lim);
    const o = {}; o.cost = this._eval(q, this.psi, axis ? rot(kp0, q.axis, bk) : null, o); this.fd = o.f; this.dir = o.dir; const s = this.side;
    // shoulder rotation: limited speed, never the long way round
    if (!first && this.tu !== undefined) { const l = lerp(1300, 2600, 1 - Math.min(1, o.el / 0.7)) * D * dt, d = clamp(clamp(o.tu, -1.75, 1.75) - this.tu, -l, l), tu = this.tu + d, dt_ = wrap(tu - o.tu); if (Math.abs(dt_) > 1e-4) { o.n = rot(o.n0, o.u, tu); o.tf = wrap(o.tf + dt_ * dot(o.u, o.f) * 1); o.tu = tu; } } this.tu = o.tu; if (!axis) { o.tf = this.tf0; o.wb = 0; }
    // hand pose in joint space, limited in range and speed; the racket goes where the hand can take it
    let tf = clamp(first || this.tf === undefined ? o.tf : this.tf + wrap(o.tf - this.tf), -1.5, 1.5); const wb = Math.min(o.wb, lerp(0.8, 1.1, exact)); if (!first && this.tf !== undefined) { const l = lerp(1500, 2600, exact) * D * dt; tf = this.tf + clamp(tf - this.tf, -l, l); } this.tf = tf;
    const ax = axis ? cross(o.f, o.k) : [0, 0, 0], l = Math.hypot(...ax), bx = l > 1e-5 ? [ax[0] / l, ax[1] / l, ax[2] / l] : [1, 0, 0]; let bend = [bx[0] * wb, bx[1] * wb, bx[2] * wb];
    if (!first && this.bend) { const d = sub(bend, this.bend), m = Math.hypot(...d), lb = lerp(1200, 2600, exact) * D * dt; if (m > lb) bend = mad(this.bend, d, lb / m); } this.bend = bend; const bl = Math.hypot(...bend), bu = bl > 1e-5 ? [bend[0] / bl, bend[1] / bl, bend[2] / bl] : [1, 0, 0];
    const palm0 = rot([s * o.n[0], s * o.n[1], s * o.n[2]], o.f, tf); o.k = nrm(rot(o.f, bu, bl)); o.pn = nrm(perp(rot(palm0, bu, bl), o.k)); const c = cross(o.pn, o.k); o.across = [s * c[0], s * c[1], s * c[2]];
    if (!axis) { o.A = o.across; o.off = 0; return o; }
    const phi = clamp(Math.atan2(dot(q.axis, o.across), dot(q.axis, o.k)), 40 * D, 112 * D), cp = Math.cos(phi), sp = Math.sin(phi), A = [o.k[0] * cp + o.across[0] * sp, o.k[1] * cp + o.across[1] * sp, o.k[2] * cp + o.across[2] * sp];
    o.off = Math.acos(clamp(dot(A, q.axis), -1, 1)); o.A = nrm([lerp(A[0], q.axis[0], exact), lerp(A[1], q.axis[1], exact), lerp(A[2], q.axis[2], exact)]); o.tf = tf; o.wb = bl; this.kp = nrm(perp(o.k, q.axis)); return o;
  }
}
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, lerp = (a, b, t) => a + (b - a) * t, wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x));
