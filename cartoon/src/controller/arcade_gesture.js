// Arcade swing detector for the cartoon-version phone controller. DOM-free (runs in Node for tests).
//
// Wraps the proven recognizer in src/controller/gesture.js (orientation fusion, swing window, peak, features) and
// adapts it to the arcade game, where the phone only has to report WHEN a swing happened, HOW HARD and its SHAPE:
//   * lower, casual-friendly thresholds (+ a "shake guard" so waving / fidgeting / walking does not count),
//   * short refractory period,
//   * emits as soon as the peak is confirmed (|omega| fell to dropFrac * peak, ~30 ms after the peak; was ~50 ms before the 2026-12 pass),
//   * contact timestamp = parabolically interpolated peak of |angular velocity| (`ts`, phone clock, ms),
//   * power from the peak angular speed with a generous mapping,
//   * shape (topspin / flat / slice / lob) from the swing-path elevation ("rise"), deterministic thresholds, no hysteresis;
//     whenever the features are unreliable the shot defaults to topspin.
// No calibration is needed. Output events: {type:'swing', shot, side, power, conf, ts, speedDps, lift, spin, ...diagnostics}.
import { createRecognizer } from '../../../src/controller/gesture.js';
import { classifyPath, GRID_MS, GRID_N } from '../input/stroke.js';

export const ARCADE = Object.freeze({
  // recognizer options (see gesture.js DEFAULTS)
  startDps: 150, endDps: 90, minPeakDps: 320, decisionMs: 12, dropFrac: 0.85, forceMult: 2.5, refractoryMs: 420, preRollMs: 120, quietAbortMs: 220,
  rejectDps: 260,         // unrecognised peaks above this are reported as {type:'rej'}
  onsetDps: 230,          // |omega| that announces a swing (swingpre)
  // power mapping: peak |omega| (deg/s) -> 0..1, generous for casual swings
  powerLoDps: 280, powerHiDps: 950, powerGamma: 0.75, powerMin: 0.12,
  // shape thresholds (hand-path elevation `rise`, deg; `face` = hitting-face elevation, deg)
  sliceRise: -11,       // rise below this: clearly downward swing = slice (natural drives of real players are often slightly downward)
  sliceRiseOpen: -6, sliceFace: 12,   // ... or a slightly downward one with a clearly open face
  levelRise: 8.5,       // rise below this (and >= sliceRise): level swing = flat if fast enough, else topspin
  flatMinDps: 520,      // "level + fast"
  lobScore: 30, lobRise: 18,   // rise + 0.3*face above this (and rise itself above lobRise) = lob: an unmistakable upward scoop
  lobFaceW: 0.3,
  minVh: 0.45,          // m/s of horizontal hand speed needed for a trustworthy path elevation
  unsurePeakDps: 340,   // weaker swings: features are noise-dominated -> topspin
  // shake guard: >= shakeCount local maxima of |omega| above shakeDps within the shakeWindow before the peak = waving
  shakeDps: 200, shakeCount: 3, shakeFromMs: 1400, shakeToMs: 300, shakeDominance: 2, shakeRestDps: 60, shakeRestMs: 60, shakeRatio: 0,   // a rest (|omega| < shakeRestDps for shakeRestMs) ends a waving train: the swing after a pause is not waving.
  // shakeRatio: only maxima >= this fraction of the swing's own peak count
  // serve toss = an upward lift of the phone (only evaluated while armToss(true)); see TossDetector below
  tossVz: 0.6,          // m/s: high-passed, leaky-integrated vertical hand speed that counts as a lift
  tossVzSoft: 0.34,    // m/s: ... when the racket head also pitches up by tossPitchDeg
  tossPitchDeg: 20,
  tossVertDominance: 1.2,   // vertical hand speed must exceed this x the horizontal hand speed
  tossMaxDps: 240,      // a lift is slow in rotation: any |omega| above this in the last tossQuietMs means "swinging", not lifting
  tossQuietMs: 250, tossLeakS: 0.5, tossBiasS: 0.6, tossCooldownMs: 1200,
  tossSuppressBefore: 500, tossSuppressAfter: 150,   // swings whose contact is this close to a detected toss are lift artefacts
});

const DEG = Math.PI / 180;
const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
// quaternions here are [w, x, y, z] (as in gesture.js); the wire format is [x, y, z, w]
const qmul = (a, b) => [
  a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]];
export function qrotVec(q, v) {
  const u = [q[1], q[2], q[3]], c1 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const t = [2 * c1[0], 2 * c1[1], 2 * c1[2]];
  const c2 = [u[1] * t[2] - u[2] * t[1], u[2] * t[0] - u[0] * t[2], u[0] * t[1] - u[1] * t[0]];
  return [v[0] + q[0] * t[0] + c2[0], v[1] + q[0] * t[1] + c2[1], v[2] + q[0] * t[2] + c2[2]];
}
const Q_ZUP_TO_YUP = [Math.SQRT1_2, -Math.SQRT1_2, 0, 0];     // (x,y,z)_zup -> (x,z,-y)_yup : y up, forward (+y_zup) = -z (three.js camera forward)
export const yawQuat = (a) => [Math.cos(a / 2), 0, 0, Math.sin(a / 2)];
// z-up world (yaw-rotated by `yaw` rad) -> y-up world vector
export function toYUp(v, yaw = 0) { const c = Math.cos(yaw), s = Math.sin(yaw); return [c * v[0] - s * v[1], v[2], -(s * v[0] + c * v[1])]; }
// heading (rad, in the z-up world) of the racket: horizontal direction of the head axis (device +y); falls back to the face normal
export function headingOf(q) {
  for (const ax of [[0, 1, 0], [0, 0, -1]]) { const h = qrotVec(q, ax); if (Math.hypot(h[0], h[1]) > 0.35) return Math.atan2(h[1], h[0]); }
  return null;
}
const r2 = (x) => Math.round(x * 100) / 100;

// peak angular speed (deg/s) -> power 0..1. 320 dps (lazy wrist swing) ~0.20, 500 ~0.45, 700 ~0.70, 950+ = 1.
// `ref` = the player's usual top speed (learned): his normal stroke is ~0.7, so there is room for softer and harder ones.
export function powerFromPeak(peakDps, c = ARCADE, ref = 0) {
  const hi = Math.max(c.powerHiDps, 1.45 * (ref || 0));
  const u = clamp((peakDps - c.powerLoDps) / (hi - c.powerLoDps), 0, 1);
  return r2(clamp(Math.pow(u, c.powerGamma), c.powerMin, 1));
}

// Deterministic shape rule from the swing features. Returns {shot, unsure, margin} (margin = distance in deg to the
// nearest decision boundary; small margin = low confidence).
export function classifyShape({ rise, face = 0, peak, vH }, c = ARCADE) {
  if (![rise, peak].every(Number.isFinite) || peak < c.unsurePeakDps || !(vH >= c.minVh)) return { shot: 'topspin', unsure: true, margin: 0 };
  const lob = rise + c.lobFaceW * (Number.isFinite(face) ? face : 0);
  if (lob >= c.lobScore && rise >= c.lobRise) return { shot: 'lob', unsure: false, margin: lob - c.lobScore };
  if (rise < c.sliceRise) return { shot: 'slice', unsure: false, margin: c.sliceRise - rise };
  if (rise < c.sliceRiseOpen && face > c.sliceFace) return { shot: 'slice', unsure: false, margin: Math.min(c.sliceRiseOpen - rise, face - c.sliceFace) };
  if (rise < c.levelRise) {
    if (peak >= c.flatMinDps) return { shot: 'flat', unsure: false, margin: Math.min(rise - c.sliceRise, c.levelRise - rise) };
    return { shot: 'topspin', unsure: true, margin: c.levelRise - rise };      // level but gentle: default drive
  }
  return { shot: 'topspin', unsure: false, margin: Math.max(0, Math.min(rise - c.levelRise, c.lobScore - lob)) };
}

// The wire message for a detected swing. `clockOffsetMs` = (phone performance.now()) - (sensor sample timeline).
export function toSwingMessage(ev, { clockOffsetMs = 0, adjustMs = 0, override = null } = {}) {
  const forced = !!override && override !== ev.shot;
  return {
    t: 'swing', rev: 3, shot: override || ev.shot, side: ev.side, power: ev.power, conf: override ? 1 : ev.conf,
    ts: ev.ts + clockOffsetMs - adjustMs, speedDps: ev.speedDps, supersede: ev.supersede ? true : undefined, prep: ev.prep ? true : undefined, ref: ev.ref || undefined,
    // a forced shot type: let the game use that type's own lift / spin instead of the measured ones
    rise: ev.rise, face: ev.face, head: ev.head, headA: ev.headA, headE: ev.headE, vdir: ev.vdir, epoch: ev.epoch, grip: ev.grip || undefined, path: ev.path || undefined, overhead: ev.overhead || undefined,      // swing direction + diagnostics
    lift: forced ? undefined : ev.lift, spin: forced ? undefined : ev.spin,
  };
}

// Upward-lift (serve toss) detector. DOM-free. Fed once per fused sample with the vertical world acceleration (gravity removed),
// |omega| (deg/s) and the head elevation (deg). Returns true on the sample where a lift is recognised.
//   vz   = leaky integral of the high-passed vertical acceleration (the slow mean is removed, so a small tilt error that leaks
//          gravity into the "linear" acceleration does not count as a lift),
//   gate = no |omega| above tossMaxDps in the last tossQuietMs (a swing is mostly rotation; a lift is mostly translation).
export class TossDetector {
  constructor(c = ARCADE) { this.c = c; this.reset(); }
  reset() { this.vz = 0; this.vh = 0; this.bias = 0; this.biasH = [0, 0]; this.lastT = null; this.wHist = []; this.eHist = []; this.cool = -Infinity; this.armed = false; this.last = null; }
  arm(on) { this.armed = !!on; if (!on) this.vz = 0; }
  push(t, a, w, elevDeg) {
    const c = this.c, az = a[2];
    const dt = this.lastT === null ? 0 : clamp((t - this.lastT) / 1000, 0, 0.1); this.lastT = t;
    if (dt > 0) {
      const kb = 1 - Math.exp(-dt / c.tossBiasS), kl = Math.exp(-dt / c.tossLeakS);
      this.bias += (az - this.bias) * kb;
      this.vz = (this.vz + (az - this.bias) * dt) * kl;
      this.biasH[0] += (a[0] - this.biasH[0]) * kb; this.biasH[1] += (a[1] - this.biasH[1]) * kb;
      this.vx = ((this.vx || 0) + (a[0] - this.biasH[0]) * dt) * kl; this.vy = ((this.vy || 0) + (a[1] - this.biasH[1]) * dt) * kl;
      this.vh = Math.hypot(this.vx, this.vy);
    }
    this.wHist.push([t, w]); this.eHist.push([t, elevDeg]);
    while (this.wHist.length && t - this.wHist[0][0] > c.tossQuietMs) this.wHist.shift();
    while (this.eHist.length && t - this.eHist[0][0] > 400) this.eHist.shift();
    if (!this.armed || t < this.cool) return false;
    let wMax = 0; for (const h of this.wHist) wMax = Math.max(wMax, h[1]);
    if (wMax > c.tossMaxDps) return false;
    let eMin = Infinity; for (const h of this.eHist) eMin = Math.min(eMin, h[1]);
    const pitchUp = elevDeg - eMin;
    if (this.vz < c.tossVertDominance * this.vh) return false;       // an upward SWING moves forward too; a lift is (nearly) pure vertical
    if (this.vz >= c.tossVz || (this.vz >= c.tossVzSoft && pitchUp >= c.tossPitchDeg)) {
      this.cool = t + c.tossCooldownMs; this.armed = false; this.last = { t, vz: this.vz, pitchUp }; this.vz = 0;
      return true;
    }
    return false;
  }
}

export function createArcadeGesture(opts = {}) {
  const c = { ...ARCADE, ...opts };
  const ro = {
    startDps: c.startDps, endDps: c.endDps, minPeakDps: c.minPeakDps, decisionMs: c.decisionMs,
    refractoryMs: c.refractoryMs, dropFrac: c.dropFrac, forceMult: c.forceMult, preRollMs: c.preRollMs, quietAbortMs: c.quietAbortMs,
  };
  for (const k of ['hand', 'accSign', 'rotUnit', 'calibration']) if (opts[k] !== undefined) ro[k] = opts[k];   // undefined would override the recogniser defaults
  ro.seq = c.seq !== false; ro.reopen = c.reopen !== false; ro.ref = opts.ref; ro.path = c.path === false ? null : { n: GRID_N, ms: GRID_MS };
  const rec = createRecognizer(ro);
  // swing onset: |omega| rises through onsetDps -> {type:'pre'}: the game can react ~100 ms before the peak is known
  // (in a flowing swing the racket head drop runs straight into the stroke: any clear dip followed by a new rise counts)
  let onPk = 0, onLow = 0, lastPre = -Infinity;
  function onset(t, w) {
    if (onPk) { onPk = Math.max(onPk, w); if (w < 0.8 * onPk) { onPk = 0; onLow = w; } return false; }
    onLow = Math.min(onLow, w);
    if (w > c.onsetDps && w > 1.15 * onLow + 40 && t - lastPre > 70) { onPk = w; lastPre = t; return true; }
    return false;
  }
  const maxima = [];                       // {t, w}: peaks of |omega| above shakeDps that were followed by a drop to 60 %
  let restFrom = null;
  let pk = { w: 0, t: 0 };                 // candidate peak being tracked
  let lastT = 0;
  // peaks of |omega| that never became a swing (diagnostics for the lab: "I swung and nothing happened")
  const pend = [];
  const stats = { swings: 0, shakeRejected: 0, delays: [], tosses: 0, tossSuppressed: 0 };
  const tossDet = new TossDetector(c);
  let lastSwingTs = -Infinity;
  let yawOff = 0, tossT = -Infinity;

  function trackMaxima(s) {
    if (!s.rot) return;
    const w = Math.hypot(s.rot.alpha || 0, s.rot.beta || 0, s.rot.gamma || 0);   // deg/s (rad/s devices simply never trip this)
    if (w >= pk.w) { pk.w = w; pk.t = s.t; }
    else if (w < 0.6 * pk.w) {                                    // dropped enough: the candidate is a real, separate peak
      if (pk.w >= c.shakeDps) maxima.push({ t: pk.t, w: pk.w });
      if (pk.w >= c.rejectDps) pend.push({ t: pk.t, w: pk.w, why: pk.w < c.minPeakDps ? 'weak' : 'busy' });
      pk = { w, t: s.t };
    }
    while (maxima.length && s.t - maxima[0].t > 3000) maxima.shift();
    if (w < c.shakeRestDps) { if (restFrom === null) restFrom = s.t; else if (s.t - restFrom >= c.shakeRestMs) { maxima.length = 0; pk = { w, t: s.t }; } }
    else restFrom = null;
  }

  function push(s) {
    lastT = s.t;
    trackMaxima(s);
    const out = [];
    const recEv = rec.push(s);
    const cur = rec.current();
    if (cur && onset(cur.t, cur.w)) out.push({ type: 'pre', ts: cur.t });
    if (cur && tossDet.push(cur.t, cur.lw, cur.w, Math.asin(clamp(qrotVec(cur.q, [0, 1, 0])[2], -1, 1)) / DEG)) {
      tossT = cur.t; stats.tosses++;
      rec.clearRefractory();                      // a toss is not a swing and must never delay the swing that follows it
      out.push({ type: 'toss', ts: cur.t, vz: r2(tossDet.last.vz), pitchUp: r2(tossDet.last.pitchUp) });
    }
    for (const ev of recEv) {
      if (ev.type !== 'swing') continue;
      if (ev.ts >= tossT - c.tossSuppressBefore && ev.ts <= tossT + c.tossSuppressAfter) { stats.tossSuppressed++; continue; }   // lift artefact
      // shake guard
      const near = maxima.filter((m) => m.t >= ev.ts - c.shakeFromMs && m.t <= ev.ts - c.shakeToMs && m.w >= c.shakeRatio * ev.speedDps).map((m) => m.w).sort((a, b) => a - b);
      // waving = a train of similar peaks; a decisive swing (>= shakeDominance x the median of the earlier peaks, e.g. a swing between
      // a gentle backswing and follow-through of a rally) is not
      if (near.length >= c.shakeCount && ev.speedDps < c.shakeDominance * near[near.length >> 1]) { stats.shakeRejected++; const q = pend.find((m) => Math.abs(m.t - ev.ts) < 90); if (q) q.why = 'shake'; else pend.push({ t: ev.ts, w: ev.speedDps, why: 'shake' }); continue; }
      for (let k = pend.length - 1; k >= 0; k--) if (Math.abs(pend[k].t - ev.ts) < 90) pend.splice(k, 1);
      lastSwingTs = ev.ts;
      const f = ev.feat || {};
      const cl = f.path && f.peak >= c.unsurePeakDps ? { unsure: false, ...classifyPath(f.path, { rise: f.tipRise, face: f.tipFace, peak: f.peak }) } : classifyShape({ rise: f.tipRise, face: f.tipFace, peak: f.peak, vH: 1 }, c);
      const overhead = cl.shot === 'smash'; if (overhead) cl.shot = 'flat';
      const sideConf = clamp(Math.abs(f.yaw || 0) / ((f.peak || 1) + 1e-9), 0, 1);
      const conf = r2(cl.unsure ? 0.35 : clamp(0.55 + cl.margin / 12, 0.55, 1) * Math.sqrt(Math.max(sideConf, 0.25)));
      const swing = {
        type: 'swing', shot: cl.shot, side: ev.side, power: powerFromPeak(ev.speedDps, c, ev.ref), prep: !!ev.prep, ref: ev.ref, conf, ts: ev.ts,
        speedDps: ev.speedDps, lift: ev.lift, spin: ev.spin, supersede: !!ev.supersede,
        // diagnostics (not sent): path elevation, face elevation, recogniser's own opinion, delay between peak and emit
        rise: f.tipRise, face: f.tipFace, head: f.head, headA: f.headA, headE: f.headE, vdir: f.vdir, epoch: f.epoch, grip: f.grip, path: f.path, overhead, unsure: cl.unsure, rawShot: ev.shot, emitDelayMs: Math.max(0, r2(s.t - ev.ts)),
      };
      stats.swings++; stats.delays.push(swing.emitDelayMs);
      out.push(swing);
    }
    while (pend.length && s.t - pend[0].t > 350) { const m = pend.shift(); if (Math.abs(m.t - lastSwingTs) > 90) out.push({ type: 'rej', ts: m.t, speedDps: Math.round(m.w), why: m.why }); }
    return out;
  }

  // Latest pose in the wire format used by {t:'pose'}: y-up world, forward = -z, yaw zero = last recenter().
  //   q [x,y,z,w] device->world, w deg/s (world), a m/s2 (world, gravity removed), ts = sample time (ms, phone clock before clockOffset)
  function pose() {
    const cur = rec.current(); if (!cur) return null;
    const qa = qmul(Q_ZUP_TO_YUP, qmul(yawQuat(yawOff), cur.q));
    const k = 1 / DEG, wv = toYUp(cur.ww, yawOff), av = toYUp(cur.lw, yawOff);
    const rd = (x, n) => Math.round(x * n) / n;
    return { q: [rd(qa[1], 1e4), rd(qa[2], 1e4), rd(qa[3], 1e4), rd(qa[0], 1e4)], w: wv.map((x) => rd(x * k, 10)), a: av.map((x) => rd(x, 100)), ts: cur.t };
  }
  // Rate-limited pose (poseHz, default 60): returns a pose when one is due, else null. Works for sensors at 50-250 Hz.
  let poseNext = -Infinity;
  function poseIfDue(hz = 60) {
    const cur = rec.current(); if (!cur || cur.t < poseNext - 4) return null;
    const p = pose(); if (!p) return null;
    poseNext = Math.max((poseNext === -Infinity ? cur.t : poseNext) + 1000 / hz, cur.t - 8);
    return p;
  }
  // Make the current racket heading "forward" (yaw only; roll / pitch untouched). Returns false when the heading is undefined.
  function recenter() {
    const cur = rec.current(); if (!cur) return false;
    const h = headingOf(cur.q); if (h === null) return false;
    yawOff = Math.PI / 2 - h;
    return true;
  }
  return {
    push, rec, stats, pose, poseIfDue, recenter,
    armToss(on) { tossDet.arm(on); },
    get tossArmed() { return tossDet.armed; },
    get yawOffset() { return yawOff; },
    setHand(h) { rec.setHand(h); },
    reset() { rec.reset(); maxima.length = 0; pk = { w: 0, t: 0 }; pend.length = 0; tossDet.reset(); },
    config: c,
    get lastSampleT() { return lastT; },
  };
}
