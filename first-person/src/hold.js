// The racket in the picture IS the player's racket: direction, tip height and face come 1:1 from the phone at every moment, waiting, taking back, swinging, finishing.
// This module only finds where hand, body and eyes belong to that direction. DOM-free (tests/fp_hold.test.mjs). Eye space: x right, y up, z ahead (m); angles in deg, + = right.
//
// Ready position (coaching references in docs/FIRST_PERSON.md): racket in front of the body, tip forward, free hand at the throat. Turning takes both hands to the side; forehand: the free hand
// lets go, backhand: it slides down to the grip. Players point the racket up to 200 deg around the body, more than a screen can show: far angles are compressed (span), near ones are exact.
const D = Math.PI / 180, clamp = (x, a, b) => Math.max(a, Math.min(b, x)), sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, lerp = (a, b, t) => a + (b - a) * t, wrap = (a) => ((a + 180) % 360 + 360) % 360 - 180;
const nrm = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); }, dir = (az, el) => [Math.sin(az * D) * Math.cos(el * D), Math.sin(el * D), Math.cos(az * D) * Math.cos(el * D)];
const rotY = (v, a) => { const c = Math.cos(a * D), s = Math.sin(a * D); return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c]; }, mix = (a, b, t) => nrm(a.map((x, i) => lerp(x, b[i], t)));
export const HOLD = { span: 105, finish: 62, low: 30, rest: -20, contact: 82, sweet: 0.552 };
// keys and mouse have no racket in the hand: the same movement as a script over the phase of the stroke, [phase, heading, tip height]
const SCRIPT = [[0, -20, 32], [0.10, 30, 42], [0.20, 72, 44], [0.27, 98, 34], [0.34, 104, 4], [0.42, 100, -24], [0.5, 82, -10], [0.58, 36, 18], [0.68, -20, 46], [0.86, -60, 36], [1, -20, 32]];
export function script(ph) { let i = 0; while (i < SCRIPT.length - 2 && SCRIPT[i + 1][0] <= ph) i++; const a = SCRIPT[i], b = SCRIPT[i + 1], u = sm(0, 1, (ph - a[0]) / (b[0] - a[0])); return [lerp(a[1], b[1], u), lerp(a[2], b[2], u)]; }
/** real heading (0 = where the player waits) -> heading on the screen */
export const shown = (rel, o = HOLD) => o.span * Math.tanh(rel / o.span) + o.rest * Math.exp(-((rel / 45) ** 2));

export class Hold {
  constructor(o = {}) { this.o = { ...HOLD, ...o }; this.psi = null; this.th = this.o.rest; this.el = 30; this.two = 0; this.throat = 1; this.A = dir(this.o.rest, 30); this.N = [1, 0, 0]; this.w = 0; this.body = 0; }
  /**
   * S: result of StrokeTracker.update plus rel (heading of the racket relative to the middle) and k (progress of the forward swing 0..1); live: { a, n } racket axis and face normal in eye space, or null;
   * ball: the free hand holds the ball (before the serve); cam: where the eyes look (deg);
   * plan: { side, tc, swing } or null; C: where the strings should meet the ball (eye space) or null; hit: s since the contact or null; R: +1 right-hander
   */
  update(dt, { S, live = null, plan = null, C = null, hit = null, R = 1, oneHand = false, cam = 0, ball = false }) {
    if (!Number.isFinite(cam)) cam = 0; if (live && !live.a.concat(live.n).every(Number.isFinite)) live = null; if (!Number.isFinite(this.th + this.el + this.w + (this.psi ?? 0))) { this.th = this.o.rest; this.el = 30; this.w = 0; this.psi = null; }      // one bad number must not stay
    const o = this.o, swinging = S.state !== 'ready', after = S.state === 'through' || S.state === 'recover', sg = (S.side === 'fh' ? 1 : -1) * R; let A, N, el, az;
    const early = plan && S.state === 'forward' && hit === null && plan.tc > -0.35;
    if (live) {
      let a = live.a, n = live.n; el = Math.asin(clamp(a[1], -1, 1)) / D; const raw = Math.atan2(a[0], a[2]) / D; az = shown(S.rel, o);
      if (after) az = sg * Math.max(sg * az, -o.finish);                                         // follow-through: over the other shoulder, still in the picture
      if (early) az = sg * Math.max(sg * az, o.contact - 14 + 26 * sm(0.03, 0.14, plan.tc));      // ahead of the ball: the racket does not pass the contact without it
      const want = wrap(az - raw); this.psi = this.psi === null ? want : this.psi + wrap(want - this.psi) * (1 - Math.exp(-(swinging ? 34 : 13) * dt)); a = rotY(a, this.psi); n = rotY(n, this.psi);
      // a tip that hangs far down would leave the picture: compressed below the horizon
      if (el < 0) { const e2 = -o.low * Math.tanh(-el / o.low), h = Math.hypot(a[0], a[2]) || 1, c = Math.cos(e2 * D); a = [a[0] / h * c, Math.sin(e2 * D), a[2] / h * c]; el = e2; }
      A = a; N = n;
    } else {
      this.psi = null; const [h, e] = script(S.ph), s = S.ph < 0.02 || S.ph > 0.97 ? R : sg, u = sm(0, 0.10, S.ph) * (1 - sm(0.86, 1, S.ph)); az = lerp(o.rest * R, h * sg, u) * 1; void s; el = e; if (early) az = sg * Math.max(sg * az, o.contact - 14); A = dir(az, el); N = dir(az - 90, 0);
    }
    // the eyes need a moment to turn: until then racket and hand wait at the edge of the picture
    if (!swinging) { const a0 = Math.atan2(A[0], A[2]) / D, a1 = clamp(a0, cam - 56, cam + 56); if (a1 !== a0) { A = rotY(A, a1 - a0); N = rotY(N, a1 - a0); } }
    // ---- the strings meet the ball: only in the moment around the contact
    let w = hit !== null ? 1 - sm(0.02, 0.10, hit) : early && plan.tc < 0.25 ? 0.85 * sm(0.4, 1, S.k ?? (S.ph - 0.27) / 0.2) : 0; if (!C) w = 0; this.w += (w - this.w) * (1 - Math.exp(-(w > this.w ? 70 : 60) * dt)); if (hit !== null && hit < 0.017 && C) this.w = 1; w = this.w;
    if (w > 0.01 && C) { const ec = clamp(Math.asin(clamp((C[1] + 0.34) / o.sweet, -0.6, 0.5)) / D, -34, 28), azc = sg * (o.contact + (early ? 22 * sm(0.03, 0.14, plan.tc) : 0)), Ac = dir(azc, ec), Nc = dir(azc - 90 * sg, -4); if (N[0] * Nc[0] + N[1] * Nc[1] + N[2] * Nc[2] < 0) N = N.map((x) => -x); A = mix(A, Ac, w); N = mix(N, Nc, w); }
    const nd = A[0] * N[0] + A[1] * N[1] + A[2] * N[2]; N = nrm(N.map((x, i) => x - nd * A[i])); this.A = A; this.N = N;
    // ---- body: follows the heading; while the racket passes overhead the heading says nothing
    const cf = clamp((Math.cos(el * D) - 0.12) / 0.35, 0, 1), th = Math.atan2(A[0], A[2]) / D; this.th += clamp(th - this.th, -90, 90) * (1 - Math.exp(-(swinging ? 34 : 18) * cf * dt)); this.el += (el - this.el) * (1 - Math.exp(-22 * dt));
    const t = this.th * R, side = sm(20, 90, Math.abs(t)), up = Math.sin(this.el * D), fin = after ? sm(0, 55, -t * sg * R) : 0;      // t: + = forehand side
    const lim = after ? 30 : 34, phi = R * clamp(R * (t >= 0 ? 0.70 : 0.66) * t, cam - lim, cam + lim), r = (t >= 0 ? lerp(0.45, 0.55, side) : lerp(0.45, 0.53, side)) - 0.05 * Math.max(0, up); let H = [R * Math.sin(phi * D) * r + 0.05 * R * (1 - side), -0.42 + 0.17 * up + (t >= 0 ? 0.05 : 0) * side + 0.13 * fin, Math.max(0.20, Math.cos(phi * D) * r)];
    if (w > 0.01 && C) H = H.map((x, i) => lerp(x, C[i] - A[i] * o.sweet, w)); this.H = H;
    // ---- hands
    const bh = !oneHand && !ball && (swinging ? S.side === 'bh' : t < -38 || (plan && plan.side === 'bh' && t < -24)) ? 1 : 0, thr = !swinging && !bh && t < 34 ? 1 : 0; this.two += (bh - this.two) * (1 - Math.exp(-16 * dt)); this.throat += (thr - this.throat) * (1 - Math.exp(-(thr ? 9 : 14) * dt));
    this.body = clamp(this.th / 88, -1.1, 1.1); return { A, N, H, O: ball ? [-0.13 * R, -0.36, 0.50] : [-0.30 * R, -0.86, 0.10], two: this.two, throat: this.throat, coil: this.th * (after ? 0.45 : 0.72) * (1 - 0.7 * w), hip: this.th * 0.3 * (1 - 0.7 * w), body: this.body, w };
  }
}
