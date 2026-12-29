// ArcadeSim: DOM-free arcade tennis simulation (see docs/ARCADE.md sections 2 and 3, and "SIM notes" at its end).
// Swing timing decides direction; players run automatically; the AI plays by the same rules.
import { COURT, PHYSICS, SURFACES } from '../../../src/config.js';
import { stepBall, simulateTrajectory, createBall, topspinOf } from './flight.js';
import { Match } from '../../../src/game/match.js';
import { RNG } from '../../../src/game/rng.js';
import { makeK, applyTuning } from './tuning.js';
import { STROKES, DROP_POWER, LOB_EL, strokeParams, solveLaunch, scatterLaunch, inCourt, inServiceBox, clamp, lerp } from './shot.js';
import { AIBrain } from './ai.js';

const G = PHYSICS.gravity;
const H = 1 / PHYSICS.simHz;           // logic step (s)
const HALF = COURT.halfLength;
const KMH = 3.6;
const RPM_ = Math.PI / 30;
const EMPTY_PRED = { path: [], landing: null, contact: null };
const sgn = (x) => (x < 0 ? -1 : 1);
const PLAN_DT = 1 / 240;

export const DEFAULT_LOOK = null;

function mkAnim() {
  return {
    name: 'ready', shot: null, side: null, phase: 0, gait: 0, strideLen: 0.5, dir: { x: 0, z: 0 }, face: { x: 0, z: -1 },
    speed: 0, accel: 0, contact: null, reachT: 0, emote: null, prep: 0,
  };
}

export class ArcadeSim2 {
  constructor(opts = {}) {
    this.surface = opts.surface || 'hard';
    this.surf = SURFACES[this.surface];
    this.K = makeK(opts.tuning || {});
    this.ft = { liftGain: this.K.liftGain, kickGain: this.K.kickGain, skidGain: this.K.skidGain, sideKick: this.K.sideKick, bounce: this.K.BOUNCE };   // flight gains (live)
    this.timeScale = opts.timeScale ?? this.K.timeScale ?? 0.8;
    this.seed = opts.seed ?? 1;
    this.rng = new RNG(this.seed);
    this._rngH = { gauss: (mu, sd) => mu + sd * clamp(this.rng.gauss(0, 1), -this.K.HUMAN_TRUNC, this.K.HUMAN_TRUNC) };      // humans: no freak misses
    this.timing = { ...this.K.TIMING, ...(opts.timing || {}) };
    this.time = 0;
    this.paused = false;
    this._acc = 0;
    this._rt = 0; this._rtHist = []; this._heldAt = -9;                 // real clock (s) and (real, sim) pairs: swing ages stay exact through a contact slow-down
    this.events = [];
    this.match = new Match(opts.format || {}, opts.firstServer ?? 0);
    this.b = createBall({ pos: { x: 0, y: 1, z: 0 } });
    this._hist = { n: 0, head: 0, t: new Float64Array(128), d: new Float64Array(128 * 6) };
    this._env = { surf: this.surf, surfKey: this.surface, rng: this.rng, events: [], tune: this.ft };
    this.lab = false;
    this.rl = { live: false, hitter: 0, serve: false, shots: 0, lastHitTime: 0, cord: false, valid: false, firstBounce: false, crossed: false };
    this.sv = { stage: 'wait' };
    this.faultCount = 0;
    this._planId = 0;
    this.ballAttach = null;
    this.phase = 'serve-prep';
    this.phaseEnd = 0;
    this.lastShot = null;
    this.stats = {};
    for (const k of ['points', 'winners', 'unforced', 'forced', 'aces', 'doubleFaults', 'firstServes', 'firstServesIn',
      'netApproaches', 'netPoints', 'netPointsWon', 'serviceWinners', 'returnErrors']) this.stats[k] = [0, 0];
    this.stats.rallies = [];
    this._pointInfo = null;

    const cfg = opts.players || [{ human: true, hand: 'R', name: '你' }, { human: false, hand: 'R', name: 'AI', ai: { level: 0.5, style: 'baseliner' } }];
    this.P = [0, 1].map((i) => this._mkPlayer(i, cfg[i] || {}));
    this.brains = this.P.map((p, i) => (p.human ? null : new AIBrain(this, i, cfg[i].ai || {})));
    this.humanIdx = this.P.findIndex((p) => p.human);

    this._buildState();
    this._beginPoint(true);
    this._sync();
  }

  // ------------------------------------------------------------------ construction helpers
  _mkPlayer(i, c) {
    const facing = i === 0 ? 1 : -1;
    const hand = c.hand === 'L' ? 'L' : 'R';
    return {
      i, facing, hand, handX: (hand === 'R' ? 1 : -1) * facing, human: !!c.human, name: c.name || (c.human ? '你' : 'AI'), look: c.look,
      pos: { x: 0, z: facing * this.K.BASE_Z }, vel: { x: 0, z: 0 }, y: 0, vy: 0,
      zone: 'base', wantNet: false, deep: false, stamina: 1, set: 1,
      lagMs: c.lagMs !== undefined ? clamp(c.lagMs, 0, 200) : (c.remote ? 90 : 0), lagInit: c.lagMs !== undefined || !!c.remote,
      biasOn: !!c.remote, biasMs: c.biasMs !== undefined ? c.biasMs : (c.remote ? this.K.BIAS0 : 0), biasN: c.biasMs !== undefined ? 12 : 0, preUntil: -9, preAt: -9, holdLeft: 0,
      plan: null, recover: { x: 0, z: facing * this.K.BASE_Z }, reactUntil: 0, splitUntil: 0,
      sw: null, cooldown: 0, walkTo: null, hold: null, acc: { x: 0, z: 0 }, fhBias: c.fhBias ?? (c.sided ? 0 : 1), sided: !!c.sided, aggr: c.aggr ?? undefined, pred: null,
      reaction: this.K.HUMAN_REACTION, perceive: 0.25,
      faceAng: Math.atan2(0, -facing * 0 - facing) , gait: 0, dirv: { x: 0, z: -facing }, prevSpeed: 0, accel: 0,
      anim: mkAnim(), lastQ: 1, lastSet: 1, netThisPoint: false, approachThisPoint: false, serveAnim: null,
    };
  }

  _buildState() {
    const b = this.b;
    this.state = {
      time: 0, timeScale: this.timeScale, surface: this.surface,
      ball: { pos: b.pos, vel: b.vel, spin: b.spin, visible: true, inPlay: false, bounces: 0, lastHitBy: null, attach: null },
      players: this.P.map((p) => ({
        pos: p.pos, vel: p.vel, y: 0, hand: p.hand, isHuman: p.human, name: p.name, look: p.look,
        zone: p.zone, stamina: 1, set: 1, anim: p.anim, racketTip: null,
      })),
      match: {
        phase: this.phase, server: 0, serveCourt: 'deuce', faultCount: 0, points: [0, 0], games: [0, 0], sets: [], setsWon: [0, 0],
        isTiebreak: false, pointText: '0-0', winner: null, stats: this.stats,
      },
      rally: { shots: 0, lastHitTime: 0 },
      hint: { i: Math.max(0, this.humanIdx), contactIn: null, side: 'fh', canServe: false, tossUp: false, text: '' },
      lastShot: null,
    };
  }

  // ------------------------------------------------------------------ public API

  pause(v = true) { this.paused = !!v; }
  drainEvents() { const e = this.events; this.events = []; return e; }
  emit(e) { this.events.push(e); }
  /** The person holding the phone says which hand he plays with. */
  setHand(i, hand) {
    const p = this.P[i], h = hand === 'L' ? 'L' : 'R'; if (!p || p.hand === h) return false;
    p.hand = h; p.handX = (h === 'R' ? 1 : -1) * p.facing; if (this.state.players[i]) this.state.players[i].hand = h;
    if (p.plan && !p.plan.swing) this._planFor(p, null);
    return true;
  }
  /** Set the estimated phone latency (ms) of player i (the swing ring then closes one lag early). Normally learned from ageMs. */
  setLag(i, ms) { const p = this.P[i]; p.lagMs = clamp(ms, 0, 200); p.lagInit = true; }
  _win(src) { const K = this.K; return src === 'remote' ? K.REMOTE : { T_MISS: K.T_MISS, T_MISS_LATE: K.T_MISS_LATE, T_PERFECT: K.T_PERFECT }; }
  /** Full-window width for a swing at timing t (early swings and late swings have different scales: a late swing is judged tighter). */
  _tf(t, p) { return p && p.biasOn ? this.K.T_FULL_PHONE : t < 0 ? this.K.T_FULL_EARLY : this.K.T_FULL_LATE; }
  _lagSim(p) { return p.lagMs / 1000 * this.timeScale; }
  _noteLag(p, src, ageMs) {
    if (src !== 'remote') return;
    p.lagMs = clamp(0.8 * p.lagMs + 0.2 * clamp(ageMs, 0, 200), 0, 200);
  }
  // ---- learned rhythm offset of a phone player (see tuning.js BIAS0)
  _biasSim(p) { return p.biasOn ? p.biasMs / 1000 * this.timeScale : 0; }
  /** Set the rhythm offset (real ms) of player i, e.g. from the lab's rhythm calibration. weight = how many swings it counts for. */
  setBias(i, ms, weight = 20) { const p = this.P[i]; p.biasOn = true; p.biasMs = clamp(ms, this.K.BIAS_MIN, this.K.BIAS_MAX); p.biasN = weight; }
  _learnBias(p, tSim, power) {
    if (!p.biasOn || !this.K.BIAS_ADAPT) return;
    const r = tSim / this.timeScale * 1000;                                        // residual (real ms) of this swing
    if (r < -160 && power < this.K.BACK_POWER) return;                             // a weak early swing is a backswing, not a habit
    if (Math.abs(r) > 300) return;                                                 // not a rhythm error
    p.biasMs = clamp(p.biasMs + this.K.BIAS_ADAPT * Math.max(0.02, 1 / (p.biasN + 4)) * clamp(r, -120, 120), this.K.BIAS_MIN, this.K.BIAS_MAX);
    p.biasN++;
  }
  /** The phone has seen the beginning of a swing (~100 ms before its peak): the player gets ready, and time slows down if the ball is already there. */
  swingPre(i) {
    const p = this.P[i]; if (this.paused || !p) return false;
    p.preUntil = this._rt + 0.28; p.preAt = this._rt;
    this.emit({ type: 'swingpre', by: i });
    return true;
  }
  /** The swing on record was probably the backswing and the phone has since announced another one: wait for it (a deliberately late stroke arrives after tHit). */
  /** A lob is still above the racket: the swing waits for it (it is falling, so this takes a moment only). */
  _tooHigh(p, pl) { if (pl.over) return false; return (pl.kind === 'smash' || this.b.pos.y > this.K.REACH_Y + 0.2) && this.b.vel.y < 0 && this.b.pos.y > this.K.SMASH_HIT_Y && this.time < pl.tContact + 0.6; }
  /** Overhead: the first moment from now on at which a jump gets the racket to the ball (no waiting for it to drop), or null if it never comes into reach. */
  _smashAt(p, pl) {
    const pr = p.pred; if (!pr || !pr.path) return null; const K = this.K, b0 = this.b.bounces;
    for (const s of pr.path) {
      const t = pr.t0 + s.t; if (t < this.time - 1e-6) continue; if (s.b > b0 + (pl.pre ? 0 : 1)) break;
      if (s.y > K.SMASH_HIT_Y || s.y < 1.9 || Math.sign(s.z) !== p.facing || Math.abs(s.z) < 0.7) continue;
      const left = Math.max(0, t - this.time), f = p.facing, dx = s.x - p.pos.x, dz = (s.z - p.pos.z) * -f - 0.3, far = Math.max(0, Math.hypot(dx, Math.min(0, dz + 0.3) + Math.max(0, dz - 0.6)) - left * K.VMAX * 0.55);
      if (far <= K.SMASH_NOW_R) return { t, s };
    }
    return null;
  }
  _strokeComing(p, pl) {
    return p.preAt > pl.swingRt + 0.02 && this._rt < p.preUntil && this.time < pl.tContact + this._biasSim(p) + this.K.REMOTE.T_MISS_LATE;
  }
  _holdRate(realDt) {
    for (const p of this.P) {
      const pl = p.plan;
      if (!p.human || !pl || pl.swing || pl.expired || p.holdLeft <= 0 || this._rt > p.preUntil || this.phase !== 'rally') continue;
      const fwd = (this.b.pos.z - p.pos.z) * -p.facing;
      if (this.time < pl.tContact || fwd > this.K.HOLD_FWD || fwd < -2.5) continue;
      p.holdLeft -= realDt * (pl.kind === 'volley' ? 1 / this.K.VOLLEY_WINDOW ** 2 : 1); this._heldAt = this._rt;
      return this.K.HOLD_RATE;
    }
    return 1;
  }
  _simAt(rt) {
    const h = this._rtHist;
    for (let k = h.length - 1; k > 0; k--) if (h[k - 1][0] <= rt) { const a = h[k - 1], b = h[k], u = b[0] > a[0] ? (rt - a[0]) / (b[0] - a[0]) : 1; return a[1] + (b[1] - a[1]) * clamp(u, 0, 1); }
    return h.length ? h[0][1] : this.time;
  }
  setNet(i, v) { this._setNet(this.P[i], !!v); }
  toggleNet(i) { this._setNet(this.P[i], !this.P[i].wantNet); }

  step(realDt) {
    if (this.paused) return;
    const dt = Math.min(Math.max(realDt, 0), 0.25);
    this._rt += dt;
    this._acc += dt * this.timeScale * this._holdRate(dt);
    let n = 0;
    while (this._acc >= H - 1e-12 && n < 60) { this._acc -= H; this._update(H); n++; }
    if (n === 60) this._acc = 0;
    this._rtHist.push([this._rt, this.time + this._acc]); if (this._rtHist.length > 120) this._rtHist.shift();
    this._sync();
  }

  // ------------------------------------------------------------------ engine v2 API (ENGINE2 section 1)
  /** Live tuning (lab sliders): flat keys of tuning.js (nested objects merged), physics gains (liftGain, kickGain, skidGain, sideKick, ...) and timeScale. */
  setTuning(t = {}) {
    applyTuning(this.K, t);
    const K = this.K, f = this.ft;
    f.liftGain = K.liftGain; f.kickGain = K.kickGain; f.skidGain = K.skidGain; f.sideKick = K.sideKick; f.bounce = K.BOUNCE;
    if (t.timeScale !== undefined) this.timeScale = clamp(+t.timeScale || 0.8, 0.1, 3);
    this.K.timeScale = this.timeScale;
    for (const br of this.brains) if (br) br.configure(this);
  }
  getTuning() { const o = {}; for (const [k, v] of Object.entries(this.K)) if (typeof v !== 'function') o[k] = (v && typeof v === 'object') ? JSON.parse(JSON.stringify(v)) : v; o.timeScale = this.timeScale; return o; }

  /** Context for the aim model of player i's next stroke: {side, C (contact point), loc (body frame), plan}. */
  _aimCtx(p) {
    const plan = p.plan && !p.plan.expired ? p.plan : null;
    const side = plan ? plan.side : 'fh';
    if (plan) {
      const C = plan.P, loc = this._local(p, side, plan.stand, C);
      return { side, C, loc, plan };
    }
    const hs = this._hs(p, side), K = this.K;
    const C = { x: p.pos.x + hs * K.IDEAL_LAT[side], y: 1.0, z: p.pos.z - p.facing * K.IDEAL_FWD };
    return { side, C, loc: { fwd: K.IDEAL_FWD, lat: K.IDEAL_LAT[side], h: 1.0 }, plan: null };
  }
  /** Timing offset (ms, sim time; negative = early) that sends the next ball of player i toward world x = aimX
   *  (depth line `depthZ` = |z| of the landing, default 2.2 m inside the baseline). Uses the planned contact point: geometry matters. */
  timingForAim(i, aimX, depthZ) {
    const p = this.P[i], ctx = this._aimCtx(p);
    const tz = -p.facing * (depthZ ?? (HALF - 2.2));
    const psi = clamp(this._psiForTarget(p, ctx.side, ctx.C, p.human ? this._unassist(aimX) : aimX, tz), -this.K.PSI_MAX, this.K.PSI_MAX);
    return this._timingForPsi(p, ctx.side, ctx.loc, psi, ctx.C, tz) * 1000;
  }
  /** Where a swing with timing offset tOffsetMs would aim for the current plan (no side effects). */
  aimPreview(i, tOffsetMs = 0, o = {}) {
    const p = this.P[i], K = this.K, ctx = this._aimCtx(p);
    if (!ctx.plan && !(this.phase === 'rally')) return null;
    const tz = -p.facing * (o.depthZ ?? (HALF - 2.2));
    const tS = tOffsetMs / 1000;
    const parts = this._psiParts(p, ctx.side, ctx.loc, tS, ctx.C, tz);      // (direction = timing + footwork error; a late ball's extra depth does not count)
    const tg = this._targetFromPsi(p, ctx.side, ctx.C, parts.psi, tz);
    const kindKey = o.shot === 'slice' ? 'slice' : o.shot === 'lob' ? 'lob' : o.shot === 'flat' ? 'flat' : 'topspin';
    const sw = this._sideSpin(p, kindKey, parts.psi, o.power ?? 0.6);
    return { x: p.human ? this._assist(tg.x) : tg.x, z: tz, psi: parts.psi, psiT: parts.psiT, psiF: parts.psiF, psiL: parts.psiL, psiC: parts.psiC, side: ctx.side, curveSign: -Math.sign(sw) * p.facing, sideRpm: sw / RPM_,
      inCourt: inCourt(p.human ? this._assist(tg.x) : tg.x, tz), contact: { x: ctx.C.x, y: ctx.C.y, z: ctx.C.z } };
  }
  /** Prediction of the ball coming to player i: {path:[{x,y,z,t}], landing, contact:{x,y,z,t,side,kind}|null}; cached per plan. */
  predict(i) { const p = this.P[i]; return p.pred || EMPTY_PRED; }
  /** Lab ball machine: launch from the far side {from:{x,z,y?}, target:{x,z}, kmh, topRpm, sideRpm, shot} into the human's half. No scoring. */
  feed(o = {}) {
    const shot = o.shot || 'topspin';
    const def = { topspin: 2500, flat: 500, slice: -2200, lob: 1200 }[shot] ?? 2500;
    this.lab = true;
    const from = { x: o.from?.x ?? 0, y: o.from?.y ?? 1.0, z: o.from?.z ?? -12.4 };
    const target = { x: o.target?.x ?? 0, z: o.target?.z ?? 9.5 };
    const sol = this.debugFeed(1, { from, target, speedKmh: o.kmh ?? 100, topRpm: o.topRpm ?? def, sideRpm: o.sideRpm ?? 0, el: shot === 'lob' ? (o.el ?? 0.9) : o.el, clear: o.clear ?? 0.35, shots: 2 });
    return { landing: sol.landing, netClear: sol.netClear, curveM: sol.curveM, speedKmh: sol.speed * KMH, ok: sol.ok };
  }

  /** Serve: timing offset (ms from the apex) for a target x in the receiving box. */
  serveTimingForAim(i, x) {
    const box = this._serveGeom(this.P[i]);
    const aim = clamp((x - box.cx) / box.half, -1, 1);
    return aim * p_handX(this.P[i]) * this.K.T_FULL * 1000;
  }


  // ------------------------------------------------------------------ test / tooling hooks (not used by the game)
  /** Put player i at (x,z) in a zone, standing still. */
  debugPlace(i, x, z, zone = 'base') {
    const p = this.P[i];
    p.pos.x = x; p.pos.z = z; p.vel.x = 0; p.vel.z = 0; p.acc.x = p.acc.z = 0; p.zone = zone; p.wantNet = zone === 'net' || zone === 'toNet';
    p.plan = null; p.sw = null; p.cooldown = 0; p.walkTo = null; p.hold = null;
    p.recover = { x, z };
  }
  /** Start a rally ball as if `hitter` had just hit it: o = {from?, target?, speedKmh?, topRpm?, clear?, el?}. */
  debugFeed(hitter, o = {}) {
    const p = this.P[hitter], f = p.facing;
    const from = o.from || { x: p.pos.x, y: o.y ?? 1.0, z: f * 12.4 };
    const target = o.target || { x: 0, z: -f * (HALF - 2) };
    const spec = { pos: from, target, speed: (o.speedKmh ?? 100) / KMH, top: (o.topRpm ?? 2500) * Math.PI / 30, side: (o.sideRpm ?? 0) * Math.PI / 30, surface: this.surface, clear: o.clear ?? 0.4, tune: this.ft };
    if (o.el !== undefined) spec.elevation = o.el;
    const sol = solveLaunch(spec);
    for (const q of this.P) { q.plan = null; q.sw = null; q.cooldown = 0; q.walkTo = null; q.hold = null; }
    this.phase = 'rally'; this.sv = { stage: 'hit' }; this.ballAttach = null;
    const b = this.b;
    b.pos.x = from.x; b.pos.y = from.y; b.pos.z = from.z;
    b.vel.x = sol.vel.x; b.vel.y = sol.vel.y; b.vel.z = sol.vel.z;
    b.spin.x = sol.spin.x; b.spin.y = sol.spin.y; b.spin.z = sol.spin.z;
    b.bounces = 0; b.rolling = false; b.netHit = false;
    this.rl = { live: true, hitter, serve: false, shots: o.shots ?? 2, lastHitTime: this.time, cord: false, valid: false, firstBounce: false, crossed: false, returned: true, boxSign: 0, recvInfeasible: false };
    this._pushHist();
    this._afterHit(p, sol.landing || target);
    this._sync();
    return sol;
  }

  // ------------------------------------------------------------------ swing entry
  swing(i, o = {}) {
    if (this.paused) return false;
    const p = this.P[i];
    const src = o.source || 'keyboard';
    const age = clamp((o.ageMs || 0) / 1000, 0, 0.6) * this.timeScale;
    const ts = this._rt - this._heldAt < 1 ? this._simAt(this._rt - clamp((o.ageMs || 0) / 1000, 0, 0.6)) : this.time - age;
    if (src === 'remote' && !p.lagInit) { p.lagInit = true; p.lagMs = 90; if (!p.biasOn) { p.biasOn = true; p.biasMs = this.K.BIAS0; } }      // first phone swing: assume a typical latency
    const lagUsed = this._lagSim(p);                                              // judged with the estimate known BEFORE this swing
    this._noteLag(p, src, o.ageMs || 0);
    this._lagUsed = lagUsed;
    if (this.phase === 'serving') return this._serveSwing(p, o, ts, src);
    if (this.phase === 'serve-prep' && src === 'remote' && p.i === this.match.server) { this._tossQueued = this.time; return true; }   // phone swing a hair before the toss is possible: toss as soon as it is
    if (this.phase !== 'rally') return false;
    const plan = p.plan;
    const power = clamp(o.power ?? 0.6, 0, 1);
    let redo = false;
    if (plan && plan.swing && !plan.resolved) {
      // this ball already has its swing (buffered until contact). On the phone the first one may have been the BACKSWING: a later,
      // comparable swing is the real stroke and takes its place.
      const pv = plan.swing;
      if (src !== 'remote' || pv.src !== 'remote' || ts - pv.ts < 0.07 || !(o.supersede || power >= 0.8 * pv.power)) return true;
      redo = true;
    } else if (this.time - (p.lastSwingAt ?? -9) < 0.08) return false;              // only a double trigger of the same swing is dropped
    const req = (o.shot === 'topspin' || o.shot === 'flat' || o.shot === 'slice' || o.shot === 'lob') ? o.shot : 'topspin';
    const win = this._win(src);
    if (!plan || plan.expired) { this._airSwing(p, req, 'noball', src === 'remote'); return true; }      // on the phone this is usually the recovery after a stroke or an early backswing: shown, but not reported as a miss
    const t = ts - (plan.tContact - lagUsed + this._biasSim(p) * (src === 'remote' ? 1 : 0)) - (o.habitMs || 0) / 1000 * this.timeScale;       // ideal swing moment = natural contact - latency + the player's own rhythm (habitMs: how late he usually is; judged only, never moves the ball or the player)
    const kind0 = this._kindFor(plan, req), over = kind0 === 'smash' && t < win.T_PERFECT && t > -this.K.SMASH_EARLY ? this._smashAt(p, plan) : null;      // overhead: hit it as soon as it can be reached
    if (!over && src === 'remote' && t < -win.T_MISS) { plan.tooEarly = req; p.lastSwingAt = this.time; return true; }      // most likely a backswing: the character winds up; it only counts as a miss if nothing follows
    if (!over && (t < -win.T_MISS || t > win.T_MISS_LATE)) { this._airSwing(p, req, t < 0 ? 'early' : 'late'); return true; }
    // the phone thinks this was only the take-back / loop (slower than usual, or turning the other way): give the stroke a moment to follow
    const prep = src === 'remote' && !o.sure && !!(o.prep || ((o.side === 'fh' || o.side === 'bh') && o.side !== plan.side && !redo));
    // first person: the player has to choose the right side of the body himself
    const wrong = p.sided && !over && kind0 !== 'smash' && (src !== 'remote' || o.sure) && (o.side === 'fh' || o.side === 'bh') && o.side !== plan.side;
    plan.swing = { wrong, side: o.side, ts, t: over ? Math.max(t, -win.T_PERFECT) : t, shot: req, power, src, win, prep, form: Number.isFinite(o.form) ? clamp(o.form, 0, 1) : null, dirX: Number.isFinite(o.dirX) ? clamp(o.dirX, -this.K.AIM_MAX, this.K.AIM_MAX) : null, meta: o.meta };
    const kind = this._kindFor(plan, req);
    // a phone swing this early is probably the backswing (or a very early stroke): wait for the moment an on-time swing would arrive
    const wait = src === 'remote' && !o.sure && t < -this.K.BACK_T * (power < 0.4 ? 0.65 : 1) ? this._biasSim(p) + (power < this.K.BACK_POWER ? this.K.BACK_WAIT : 0.06) : 0;
    plan.tHit = plan.tContact + wait; plan.swingRt = wait || prep ? this._rt : Infinity;
    if (prep) plan.tHit = Math.max(plan.tHit, Math.min(this.time + this.K.PREP_WAIT, plan.tContact + this._biasSim(p) + 0.2));
    if (over) {
      plan.over = true; plan.tHit = Math.max(over.t, this.time); plan.swingRt = Infinity; plan.kind = 'smash'; plan.side = 'fh';
      plan.P = { x: over.s.x, y: over.s.y, z: over.s.z }; plan.stand = plan.standTrue = this._standFor(p, 'fh', plan.P, 'smash'); plan.pub.kind = 'smash'; plan.pub.side = 'fh'; plan.pub.contact = { ...plan.P };
    }
    const tr = Math.max(this.time, plan.tHit);
    // The character starts to swing NOW (time-warped so the racket meets the ball at tr): wind-up shown from the moment the swing arrives.
    p.sw = { tr, kind, shot: kind === 'volley' || kind === 'smash' ? kind : req, side: plan.side, dpre: clamp(tr - this.time + 0.1, 0.1, 0.9), done: false, whiff: false, t0: redo && p.sw ? p.sw.t0 : this.time };
    p.lastSwingAt = this.time;
    if (!redo) this.emit({ type: 'swingstart', by: p.i, shot: p.sw.shot, side: plan.side, air: false, lead: Math.max(0, tr - this.time) / this.timeScale });
    if (tr <= this.time + 1e-9 && !this._tooHigh(p, plan)) this._resolve(p);
    return true;
  }

  _airSwing(p, req, reason, quiet = false) {
    const plan = p.plan;
    const side = plan ? plan.side : 'fh';
    p.sw = { tr: this.time + 0.16, kind: req, shot: req, side, dpre: 0.16, done: false, whiff: true, t0: this.time };
    p.lastSwingAt = this.time;
    p.cooldown = 0;
    this.emit({ type: 'swingstart', by: p.i, shot: req, side, air: true, lead: 0.16 / this.timeScale });
    if (!quiet) this.emit({ type: 'whiff', by: p.i, reason });
  }

  _kindFor(plan, req) {
    const y = plan.P.y, z = Math.abs(plan.P.z);
    if (plan.kind === 'smash') return 'smash';                                    // a ball overhead is smashed, whatever the swing looked like
    if (req === 'lob') return 'lob';
    if (plan.bounces === 0 && y >= 2.05 && z <= 9.8) return 'smash';
    if (plan.bounces === 0 && z <= (this.K.VOLLEY_FIRST ? 9 : 7.6)) return 'volley';
    return req;
  }

  // ------------------------------------------------------------------ net rush
  _setNet(p, v) {
    p.wantNet = v;
    const z = Math.abs(p.pos.z);
    if (v) {
      if (p.zone === 'base' || p.zone === 'toBase') { this._zone(p, 'toNet'); if (this.K.VOLLEY_FIRST && this.phase === 'rally' && p.plan && !p.plan.swing && p.plan.tContact - this.time > 0.35) this._planFor(p, null); if (this.phase === 'rally' || this.phase === 'serving') { this._noteApproach(p); p.stamina = clamp(p.stamina - this.K.STAMINA.rush, 0, 1); } }
    } else if (p.zone === 'net' || p.zone === 'toNet') this._zone(p, 'toBase');
    p.recover = this._home(p);
    if (z > 99) p.recover = this._home(p);
  }
  _zone(p, z) {
    if (p.zone === z) return;
    p.zone = z;
    this.emit({ type: 'zone', by: p.i, zone: z });
  }
  _noteApproach(p) {
    if (!p.approachThisPoint) { p.approachThisPoint = true; this.stats.netApproaches[p.i]++; }
  }

  /** Home / recovery position: the bisector of the opponent's possible reply angles (sidelines of my side) seen from where my
   *  ball lands (classic positioning); at the net the same at the volley depth. A wide angle therefore forces a long recovery. */
  _home(p, landing = null) {
    const K = this.K, opp = this.P[1 - p.i], f = p.facing;
    const net = p.zone === 'net' || p.zone === 'toNet';
    const zH = net ? K.NET_Z : (p.deep ? K.BACK_Z : K.BASE_Z);
    const L = landing ? { x: landing.x, z: landing.z } : { x: opp.pos.x, z: opp.pos.z };
    const W = K.REPLY_W, dz = Math.abs(f * zH - L.z) + 0.01;
    const dA = Math.hypot(-W - L.x, dz), dB = Math.hypot(W - L.x, dz);
    const X = -W + 2 * W * dA / (dA + dB);
    const lim = net ? 1.7 : 1.5;
    return { x: clamp(X * K.BISECT_GAIN, -lim, lim), z: f * zH };
  }

  // ------------------------------------------------------------------ ball history
  _pushHist() {
    const h = this._hist, b = this.b;
    const k = h.head;
    h.t[k] = this.time;
    const o = k * 6;
    h.d[o] = b.pos.x; h.d[o + 1] = b.pos.y; h.d[o + 2] = b.pos.z; h.d[o + 3] = b.vel.x; h.d[o + 4] = b.vel.y; h.d[o + 5] = b.vel.z;
    h.head = (k + 1) & 127;
    if (h.n < 128) h.n++;
  }
  /** Ball state at sim time tb (interpolated from the short history). */
  _ballAt(tb) {
    const h = this._hist, b = this.b;
    const cur = () => ({ pos: { ...b.pos }, vel: { ...b.vel }, spin: b.spin, t: this.time });
    if (tb >= this.time - 1e-9 || h.n < 2) return cur();
    let c = 0;
    for (; c < h.n; c++) { const k = (h.head - 1 - c) & 127; if (h.t[k] <= tb) break; }
    if (c >= h.n) c = h.n - 1;                       // older than the history: oldest sample
    const kp = (h.head - 1 - c) & 127, o = kp * 6;
    const t0 = h.t[kp];
    let o2, t1, nx, ny, nz, nvx, nvy, nvz;
    if (c === 0) { t1 = this.time; nx = b.pos.x; ny = b.pos.y; nz = b.pos.z; nvx = b.vel.x; nvy = b.vel.y; nvz = b.vel.z; }
    else { const kn = (h.head - c) & 127; o2 = kn * 6; t1 = h.t[kn]; nx = h.d[o2]; ny = h.d[o2 + 1]; nz = h.d[o2 + 2]; nvx = h.d[o2 + 3]; nvy = h.d[o2 + 4]; nvz = h.d[o2 + 5]; }
    const u = t1 > t0 ? clamp((tb - t0) / (t1 - t0), 0, 1) : 0;
    return {
      pos: { x: lerp(h.d[o], nx, u), y: lerp(h.d[o + 1], ny, u), z: lerp(h.d[o + 2], nz, u) },
      vel: { x: lerp(h.d[o + 3], nvx, u), y: lerp(h.d[o + 4], nvy, u), z: lerp(h.d[o + 5], nvz, u) },
      spin: b.spin, t: tb,
    };
  }

  // ------------------------------------------------------------------ main update
  _update(h) {
    this.time += h;
    const ph = this.phase;
    if (ph === 'serve-prep') {
      if (this._loose) { this._ballPhysics(h); if (this.time >= this._loose) this._holdBall(); }
      if (this.time >= this.phaseEnd && (!this.K.PLAY_OUT || this.time > this.phaseEnd + 2.5 || this.P.every((p) => !p.walkTo || Math.hypot(p.walkTo.x - p.pos.x, p.walkTo.z - p.pos.z) < 0.12))) this._enterServing();
    } else if (ph === 'serving') {
      this._serveUpdate();
    } else if (ph === 'rally') {
      this._ballPhysics(h);
      this._rallyChecks();
    } else if (ph === 'point-over' || ph === 'changeover') {
      this._ballPhysics(h);                      // the ball bounces and rolls on until it lies still
      if (this.time >= this.phaseEnd) {
        if (ph === 'point-over' && this._pendingChangeover) { this._pendingChangeover = false; this.phase = 'changeover'; this.phaseEnd = this.time + this.timing.changeover; this.emit({ type: 'phase', phase: 'changeover' }); }
        else this._beginPoint(false);
      }
    }
    this._pushHist();
    for (const p of this.P) this._updatePlayer(p, h);
    for (const br of this.brains) if (br) br.tick(this);
    for (const p of this.P) {
      const pl = p.plan;
      if (pl) {
        if (!pl.sideLocked && this.time >= pl.tContact - this.K.LOCK_TIME) { pl.sideLocked = true; pl.pub.sideLocked = true; }
        if (!pl.snap && this.time >= pl.tContact) this._snapPlan(p);
        if (pl.swing && !pl.resolved && this.time >= (pl.tHit ?? pl.tContact) - 1e-9 && !this._strokeComing(p, pl) && !this._tooHigh(p, pl)) this._resolve(p);
        else if (p.human && !pl.swing && pl.kind === 'smash' && !pl.bounces && this.b.bounces === 0 && this.time > pl.tContact + 0.14 + (p.biasOn ? this._biasSim(p) : 0) && this.b.pos.y < 2.3) { p.declined = this.rl.shots; this._planFor(p, null); if (!p.plan) p.recover = this._home(p); }      // not smashed: fall back and play it after the bounce
        else if (!pl.swing && this.time > pl.tContact + Math.max(0.32, p.biasOn ? this._biasSim(p) + this.K.REMOTE.T_MISS_LATE : 0)) { if (pl.tooEarly) this._airSwing(p, pl.tooEarly, 'early'); pl.expired = true; p.plan = null; p.recover = this._home(p); }
      }
    }
  }

  _snapPlan(p) {
    const pl = p.plan;
    pl.snap = { pos: { x: p.pos.x, z: p.pos.z }, vel: { x: p.vel.x, z: p.vel.z }, stamina: p.stamina, set: p.set };
  }

  // ------------------------------------------------------------------ ball physics
  _ballPhysics(h) {
    const b = this.b, ev = this._env.events;
    const n = 2, dt = h / n;
    for (let k = 0; k < n; k++) {
      stepBall(b, dt, this._env); if (!this.rl.live || this.rl.out) this._walls(b);
      if (ev.length) { for (const e of ev) this._ballEvent(e); ev.length = 0; }
    }
  }
  /** A ball that is out of play stays in the stadium: it comes back from the boards. */
  _walls(b) {
    for (const [c, m] of [['x', 10.5], ['z', 18.5]]) if (Math.abs(b.pos[c]) > m) { b.pos[c] = sgn(b.pos[c]) * m; if (b.vel[c] * b.pos[c] > 0) { const v = Math.abs(b.vel[c]); b.vel[c] *= -0.42; b.spin.x *= 0.3; b.spin.z *= 0.3; if (v > 3) this.emit({ type: 'wall', pos: { x: b.pos.x, y: b.pos.y, z: b.pos.z }, speed: v }); } }
  }

  _ballEvent(e) {
    const rl = this.rl, b = this.b;
    if (e.type === 'netcross') { rl.crossed = true; return; }
    if (e.type === 'net') {
      this.emit({ type: 'net', pos: { x: e.x, y: e.y, z: e.z }, cord: !!e.cord });
      if (e.cord) { rl.cord = true; return; }
      if (this.phase === 'rally' && rl.live) {
        if (rl.serve && !rl.returned) this._serveFault('net');
        else this._pointFromError(rl.hitter, 'net');
      }
      return;
    }
    if (e.type === 'bounce') {
      const inn = inCourt(e.x, e.z); this._bounceT = this.time;
      this.emit({ type: 'bounce', pos: { x: e.x, y: 0, z: e.z }, in: inn });
      if (this.phase !== 'rally' || !rl.live) return;
      const landSide = e.z > 0 ? 0 : 1;
      const opp = 1 - rl.hitter;
      if (rl.out) { if (rl.outHit || b.bounces >= 2) this._finishOut(); return; }
      if (b.bounces === 1) {
        if (rl.serve && !rl.returned) {
          const ok = landSide === opp && inServiceBox(e.x, e.z, rl.boxSign, e.z > 0 ? 1 : -1);
          if (!ok && this.K.PLAY_OUT && landSide === opp && this.P[opp].human) { this._callOut('fault'); return; }
          if (!ok) { this._serveFault(landSide === rl.hitter ? 'net' : 'out'); return; }
          if (rl.cord) { this._serveLet(); return; }
          rl.valid = true;
          if (rl.first) this.stats.firstServesIn[rl.hitter]++;
          this._replanAtBounce();
          return;
        }
        if (landSide === rl.hitter) { this._pointFromError(rl.hitter, 'net'); return; }
        if (!inn && this.K.PLAY_OUT) { this._callOut('out'); return; }
        if (!inn) { this.emit({ type: 'call', text: 'OUT' }); this._pointFromError(rl.hitter, 'out'); return; }
        rl.valid = true;
        this._replanAtBounce();
        return;
      }
      if (rl.valid) this._pointWonUnreturned(rl.hitter);
      else this._pointFromError(rl.hitter, 'net');
    }
  }

  /** The ball landed out: the call comes now, but nobody freezes. The receiver may still knock it back; the point is written down when the ball is gone. */
  _callOut(kind) {
    const rl = this.rl, rec = this.P[1 - rl.hitter]; rl.out = kind; rl.outBy = rl.hitter; rl.outAt = this.time;
    this.emit({ type: 'call', text: kind === 'out' ? 'OUT' : this.faultCount ? 'DOUBLE FAULT' : 'FAULT' });
    if (rec.human) this._replanAtBounce(); else rec.plan = null;
  }
  _finishOut() {
    const rl = this.rl, kind = rl.out; rl.out = null; if (kind === 'fault') this._serveFault('out', true); else this._pointFromError(rl.outBy, 'out');
  }

  _replanAtBounce() {
    const rec = this.P[1 - this.rl.hitter];
    if (rec.plan && !rec.plan.swing) this._planFor(rec, rec.plan);
  }

  _rallyChecks() {
    const rl = this.rl, b = this.b;
    if (!rl.live) return;
    if (rl.out) { const pl = this.P[1 - rl.outBy].plan; if (b.rolling || this.time - rl.outAt > (pl && !pl.expired ? 1.5 : 0.5)) this._finishOut(); return; }
    if (b.rolling && rl.valid) { this._pointWonUnreturned(rl.hitter); return; }
    if (this.time - rl.lastHitTime > 9) {
      if (rl.valid) this._pointWonUnreturned(rl.hitter); else this._pointFromError(rl.hitter, 'out');
      return;
    }
    // ball left the world without a bounce (cannot normally happen) -> out
    if (Math.abs(b.pos.z) > 40 || Math.abs(b.pos.x) > 40) this._pointFromError(rl.hitter, 'out');
  }

  // ------------------------------------------------------------------ point flow
  _enterServing() {
    this.phase = 'serving';
    this.sv = { stage: 'wait' };
    for (const p of this.P) { if (p.walkTo) { p.pos.x = p.walkTo.x; p.pos.z = p.walkTo.z; p.vel.x = p.vel.z = 0; p.walkTo = null; } }
    this.emit({ type: 'phase', phase: 'serving' });
    if (this._tossQueued !== undefined && this.time - this._tossQueued < 1.6) this.serveToss(this.match.server);
    this._tossQueued = undefined;
  }

  _serveGeom(srv) {
    const m = this.match;
    const deuce = m.serveCourt === 'deuce';
    const sx = (deuce ? 1 : -1) * srv.facing;          // server's x side
    const boxSign = -sx;
    return { sx, boxSign, cx: boxSign * 2.06, half: 1.62, side: -srv.facing };
  }

  _servePositions() {
    const m = this.match, srv = this.P[m.server], rec = this.P[1 - m.server];
    const g = this._serveGeom(srv);
    return {
      srv: { x: g.sx * 0.95, z: srv.facing * (HALF + 0.55) },
      rec: { x: g.boxSign * 1.7, z: rec.facing * (HALF + 0.9) },
    };
  }

  _beginPoint(first) {
    const m = this.match;
    this.faultCount = 0; this.edge = 0;
    this.rl = { live: false, hitter: m.server, serve: false, shots: 0, lastHitTime: this.time, cord: false, valid: false, firstBounce: false, crossed: false };
    for (const p of this.P) {
      p.plan = null; p.sw = null; p.cooldown = 0; p.wantNet = false; p.deep = false; p.serveJump = null; p.y = 0; p.hold = null; p.netThisPoint = false; p.approachThisPoint = false;
      p.zone = 'base'; p.anim.emote = null; p.splitUntil = 0;
    }
    const pos = this._servePositions();
    this.P[m.server].walkTo = pos.srv; this.P[1 - m.server].walkTo = pos.rec;
    if (first) for (const p of this.P) { const w = p.walkTo; p.pos.x = w.x; p.pos.z = w.z; p.walkTo = null; }
    this._pendingChangeover = false;
    this.phase = 'serve-prep';
    this.phaseEnd = this.time + this.timing.prep;
    this.sv = { stage: 'wait' };
    this._holdBall();
    this._pointInfo = { netPlayers: [false, false] };
    this.emit({ type: 'phase', phase: 'serve-prep' });
  }

  _retryServe() {
    this.phase = 'serve-prep';
    this.phaseEnd = this.time + (this.K.PLAY_OUT ? Math.max(1.5, this.timing.serveRetry) : this.timing.serveRetry);
    this.sv = { stage: 'wait' };
    this.rl = { live: false, hitter: this.match.server, serve: false, shots: 0, lastHitTime: this.time, cord: false, valid: false, firstBounce: false, crossed: false };
    for (const p of this.P) { p.plan = null; p.sw = null; p.cooldown = 0; p.reactUntil = 0; p.serveJump = null; p.y = 0; }
    if (this.K.PLAY_OUT) this._loose = this.time + 0.95; else this._holdBall();      // the faulty ball rolls away before the next one is in the hand
    this.emit({ type: 'phase', phase: 'serve-prep' });
  }

  _holdBall() {
    const srv = this.P[this.match.server];
    const b = this.b; this._loose = 0;
    b.vel.x = b.vel.y = b.vel.z = 0; b.spin.x = b.spin.y = b.spin.z = 0; b.bounces = 0; b.rolling = false; b.netHit = false;
    this._tossPoint(srv, 0);
    this.ballAttach = { player: srv.i, hand: 'toss' };
    this.ballLive = false;
  }

  /** Tossing-hand position (world) for raise progress u in 0..1 (u=1 is the release point). */
  _tossPoint(srv, u) {
    const e = 1 - (1 - u) * (1 - u);
    const x = srv.pos.x - srv.handX * 0.22;
    const z = srv.pos.z - srv.facing * this.K.SERVE.releaseFwd;
    this.b.pos.x = x; this.b.pos.z = z; this.b.pos.y = lerp(0.95, this.K.SERVE.releaseY, e);
  }

  _pointFromError(loser, reason) {
    if (this.phase !== 'rally') return;
    const rl = this.rl;
    const q = this.lastShot && this.lastShot.by === loser ? this.lastShot : null;
    const forced = q ? (q.pressure < 0.78) : false;
    this._endPoint(1 - loser, reason, forced ? 'forced' : 'unforced');
  }

  _pointWonUnreturned(hitter) {
    if (this.phase !== 'rally') return;
    const rl = this.rl, rec = this.P[1 - hitter];
    const m = rec.lastPlanMargin;
    const unreachable = m === undefined || m < 0.04;
    if (rl.serve && !rl.returned) {
      if (unreachable) {
        this.stats.aces[hitter]++;
        this.emit({ type: 'big', kind: 'ace' });
        this._endPoint(hitter, 'ace', 'winner');
      } else this._endPoint(hitter, 'service-winner', 'unforced');
      return;
    }
    if (unreachable) this._endPoint(hitter, 'winner', 'winner');
    else this._endPoint(hitter, 'error', 'unforced');          // the other player had time but did not (or could not) hit it
  }

  _endPoint(winner, reason, cls) {
    if (this.phase !== 'rally' && this.phase !== 'serving') return;
    if (this.lab) {                                        // lab ball machine: the point ends without scoring
      this.emit({ type: 'point', winner: null, reason, shots: this.rl.shots, cls, lab: true, by: winner });
      this.rl.live = false;
      for (const p of this.P) p.plan = null;
      return;
    }
    const m = this.match, rl = this.rl, S = this.stats;
    const loserIdx = 1 - winner;
    S.points[winner]++;
    if (cls === 'winner' && reason !== 'ace') S.winners[winner]++;
    else if (cls === 'forced') S.forced[loserIdx]++;
    else if (cls === 'unforced') S.unforced[loserIdx]++;
    if (reason === 'double-fault') S.doubleFaults[loserIdx]++;
    for (const p of this.P) if (p.netThisPoint || p.approachThisPoint) { S.netPoints[p.i]++; if (winner === p.i) S.netPointsWon[p.i]++; }
    if (reason === 'service-winner') S.returnErrors[loserIdx]++;
    S.rallies.push(rl.shots);
    const serverBefore = m.server;
    const res = m.pointWon(winner);
    this.rl.live = false;
    this.phase = res.matchWon ? 'match-over' : 'point-over';
    this.phaseEnd = this.time + (res.matchWon ? this.timing.matchOver : this.timing.pointOver);
    this._pendingChangeover = !!res.changeover && !res.matchWon;
    this.emit({ type: 'point', winner, reason, shots: rl.shots, cls });
    const text = res.gameWon ? (res.setWon ? res.text : 'GAME') : m.pointText;
    this.emit({ type: 'score', text: res.gameWon ? res.text : m.pointText, games: m.games.slice(), points: m.points.slice(), pointText: m.pointText, gameWon: res.gameWon, setWon: res.setWon });
    if (reason === 'ace') { /* big emitted earlier */ }
    else if (rl.shots >= 12) this.emit({ type: 'big', kind: 'longrally' });
    else if (cls === 'winner' && !rl.serve) this.emit({ type: 'big', kind: 'winner' });
    if (res.gameWon && winner !== serverBefore) this.emit({ type: 'big', kind: 'break' });
    if (res.setWon) this.emit({ type: 'big', kind: 'set' });
    if (res.matchWon) this.emit({ type: 'big', kind: 'match' });
    this.emit({ type: 'phase', phase: this.phase });
    // reactions
    const w = this.P[winner], l = this.P[loserIdx];
    w.hold = { name: 'celebrate', until: this.time + 1.3 }; l.hold = { name: 'dejected', until: this.time + 1.3 };
    w.anim.emote = 'happy'; l.anim.emote = 'frustrated';
    w.plan = null; l.plan = null;
    w.walkTo = null; l.walkTo = null;
    if (!res.matchWon) {
      const pos = this._servePositions();
      this.P[m.server].walkTo = pos.srv; this.P[1 - m.server].walkTo = pos.rec;
      this.P[m.server].walkAt = this.P[1 - m.server].walkAt = this.time + (this.K.PLAY_OUT ? 0.7 : 1.0);
    }
  }

  // ------------------------------------------------------------------ serve
  _serveFault(why, called = false) {
    if (this.phase !== 'rally') return;
    const m = this.match, srvIdx = m.server;
    this.faultCount++;
    m.faultCount = this.faultCount;
    this.rl.live = false;
    if (this.faultCount >= 2) {
      if (!called) this.emit({ type: 'call', text: 'DOUBLE FAULT' });
      this._endPoint(1 - srvIdx, 'double-fault', 'unforced');
    } else {
      if (!called) this.emit({ type: 'call', text: 'FAULT' });
      this._retryServe();
    }
  }
  _serveLet() {
    this.emit({ type: 'call', text: 'LET' });
    this.rl.live = false;
    this._retryServe();
  }

  _serveUpdate() {
    const sv = this.sv, srv = this.P[this.match.server], b = this.b;
    if (sv.stage === 'wait') { this._tossPoint(srv, 0); return; }
    if (sv.stage === 'raise') {
      const u = clamp((this.time - sv.t0) / this.K.SERVE.raise, 0, 1);
      this._tossPoint(srv, u);
      if (u >= 1) {
        sv.stage = 'flight';
        this.ballAttach = null;
        b.vel.x = b.vel.z = 0; b.vel.y = sv.vy0;
        if (sv.pending) { const q = sv.pending; sv.pending = null; this._lagUsed = q.lag; this._serveHit(srv, q.o, q.ts, q.src); }     // the hit swing arrived during the toss: it hits at the release
      }
      return;
    }
    if (sv.stage === 'flight') {
      const tau = this.time - sv.tRel;
      b.pos.x = sv.x0 + sv.vx * tau; b.pos.z = sv.z0 + sv.vz * tau;
      b.pos.y = this.K.SERVE.releaseY + sv.vy0 * tau - 0.5 * G * tau * tau;
      b.vel.y = sv.vy0 - G * tau; b.vel.x = sv.vx; b.vel.z = sv.vz;
      const q = sv.swing;
      if (q && this.time >= q.at - 1e-9 && !(srv.preAt > q.rt + 0.02 && this._rt < srv.preUntil && b.pos.y > 1.9)) { sv.swing = null; this._lagUsed = q.lag - this._biasSim(srv); this._serveHit(srv, q.o, q.ts, q.src); return; }
      if (this.time > sv.tApex + this.K.SERVE.catchAfter || (this.time > sv.tApex && b.pos.y < this.K.SERVE.catchY)) {
        // toss wasted: catch it, re-toss without penalty
        this.sv = { stage: 'wait' };
        srv.serveJump = null; srv.y = 0; srv.walkTo = this._servePositions().srv;
        this.srvAnimReset(srv);
        this._holdBall();
        this.emit({ type: 'whiff', by: srv.i, reason: 'toss' });
      }
    }
  }
  srvAnimReset(p) { p.serveAnim = null; }

  _serveSwing(p, o, ts, src) {
    const m = this.match;
    if (p.i !== m.server) return false;
    const sv = this.sv;
    if (sv.stage === 'wait') return this.serveToss(p.i);
    if (src === 'remote') {
      // toss and hit are two movements: whatever still belongs to the tossing arm is ignored, the hit waits for the ball to come down
      if (sv.stage !== 'flight' || this.time < sv.tRel + this.K.SERVE.tossQuiet) return true;
      const q = sv.swing;
      if (q && !(o.supersede || (o.power ?? 0.6) >= 0.8 * (q.o.power ?? 0.6))) return true;
      const early = ts < sv.tIdeal - 0.12;
      sv.swing = { o, ts, src, lag: this._lagUsed, rt: this._rt, at: Math.max(this.time + (o.prep ? this.K.PREP_WAIT : 0), early ? sv.tIdeal - 0.1 + this._biasSim(p) : 0) };
      if (!q) this.emit({ type: 'swingstart', by: p.i, shot: 'serve', side: 'fh', air: false, lead: Math.max(0, sv.swing.at - this.time) / this.timeScale });
      return true;
    }
    if (sv.stage === 'raise') { if (!sv.pending) sv.pending = { o, ts, src, lag: this._lagUsed }; return true; }      // buffered: hits at the release
    if (sv.stage !== 'flight') return false;
    return this._serveHit(p, o, ts, src);
  }

  /** Toss the ball (phone lift / `btn toss` / any first swing). Returns true when a toss was started. */
  serveToss(i = this.match.server) {
    if (this.paused || this.phase !== 'serving' || i !== this.match.server) { if (this.phase === 'serve-prep' && i === this.match.server) this._tossQueued = this.time; return false; }
    const p = this.P[i], sv = this.sv;
    if (sv.stage !== 'wait') return false;
    sv.stage = 'raise'; sv.t0 = this.time;
    sv.tRel = this.time + this.K.SERVE.raise;
    sv.vy0 = Math.sqrt(2 * G * (this.K.SERVE.apexY - this.K.SERVE.releaseY));
    sv.tApex = sv.tRel + sv.vy0 / G;
    const J = this.K.SERVE;
    // ideal contact: slightly after the apex on the way down, at J.contactY (reachable with the jump)
    sv.tIdeal = sv.tApex + Math.sqrt(2 * (J.apexY - J.contactY) / G);
    sv.jumpT0 = sv.tIdeal - J.jumpLead;
    sv.x0 = p.pos.x - p.handX * 0.22; sv.z0 = p.pos.z - p.facing * J.releaseFwd;
    const dT = sv.tIdeal - sv.tRel;
    const xc = p.pos.x + p.handX * J.contactLat;
    const zc = p.pos.z - p.facing * (this._serveStep(J.jumpLead) + J.contactFwd);       // 0.35-0.55 m in front of the feet at contact
    sv.vx = (xc - sv.x0) / dT; sv.vz = (zc - sv.z0) / dT;
    sv.pending = null; sv.swing = null;
    p.serveJump = { t0: sv.jumpT0, z0: p.pos.z };
    p.serveAnim = { t0: this.time, hit: null, contact: { lat: J.contactLat, fwd: J.contactFwd, h: J.contactY } };
    this.emit({ type: 'toss', by: p.i });
    return true;
  }

  /** forward step (m, toward the net) of the server during the serve jump, tau seconds after take-off */
  _serveStep(tau) { const u = clamp(tau / this.K.SERVE.stepTime, 0, 1); return this.K.SERVE.stepIn * u * u * (3 - 2 * u); }
  _serveJumpY(tau) {
    const L = this.K.SERVE.jumpLead, v = (this.K.SERVE.jumpY + 0.5 * G * L * L) / L;
    return tau <= 0 ? 0 : Math.max(0, v * tau - 0.5 * G * tau * tau);
  }

  _serveHit(p, o, ts, src) {
    const sv = this.sv, m = this.match;
    const first = this.faultCount === 0;
    const win = this._win(src);
    const t = ts - (sv.tIdeal - this._lagUsed);
    const power = clamp(o.power ?? 0.75, 0, 1);
    const g = this._serveGeom(p);
    const stats = this.stats;
    if (first) { stats.firstServes[p.i]++; }
    const tau = this.time - sv.tRel;          // the ball is hit where it really is now (timing was judged at ts): no teleport
    const pos = { x: sv.x0 + sv.vx * tau, y: this.K.SERVE.releaseY + sv.vy0 * tau - 0.5 * G * tau * tau, z: sv.z0 + sv.vz * tau };
    const now = this.time;
    p.serveAnim.hit = ts;
    this.emit({ type: 'swingstart', by: p.i, shot: 'serve', side: 'fh', air: false, lead: 0 });
    const at = Math.abs(t);
    const label = at <= win.T_PERFECT ? 'perfect' : at > this.K.T_FULL ? 'wide' : t < 0 ? 'early' : 'late';
    const fT = at <= win.T_PERFECT ? 1 : Math.max(0.3, 1 - 0.62 * Math.pow(Math.min(1.3, (at - win.T_PERFECT) / (this.K.SERVE.tSlow - win.T_PERFECT)), 1.1));
    const stamF = 0.92 + 0.08 * p.stamina;
    const dirT = clamp(t / this.K.T_FULL, -1, 1);
    const mis = clamp((at - this.K.T_FULL) / Math.max(0.05, this.K.SERVE.tSlow - this.K.T_FULL), 0, 1);     // badly mistimed: less placed, aimed more safely into the box
    const aim = dirT * p.handX * (1 - 0.45 * mis);
    const aimC = clamp(aim, -1, 1);
    let tx = g.cx + aimC * g.half * 0.86 * (1 - 0.3 * mis);
    if (Number.isFinite(o.aimX)) tx = g.cx + clamp(o.aimX, -1.5, 1.5) * p.facing * (this.K.SERVE_SWING ? 1.93 : g.half * 0.86 * (1 - 0.3 * mis));      // first person: the ball goes where the racket was swung to; beyond 1 it misses the box
    else if (Math.abs(aim) > 1) tx = g.cx + sgn(aim) * (g.half + (Math.abs(aim) - 1) * 3);
    const fHs = 1 - 0.55 * clamp((Math.abs(pos.y - this.K.SERVE.contactY) - 0.25) / 0.6, 0, 1);   // contact more than 0.25 m off the ideal height: weak serve
    const power1 = first ? power : Math.min(power, 0.62);
    const mis0 = clamp(at / this.K.SERVE.tSlow, 0, 1);                                               // mistimed: aim deeper inside the box
    const dm = first ? lerp(1.35, 0.55, power) : lerp(1.7, 1.15, power);
    const tz = g.side * (COURT.serviceLineDist - dm - 0.65 * (1 - fT * fHs) * mis0);
    // serve types: flat (default first serve), slice (bends toward the wide side), kick (topspin + sidespin: high, jumps wide; default second serve)
    const stype = o.shot === 'slice' ? 'slice' : (o.shot === 'topspin' || o.shot === 'kick') ? 'kick' : o.shot === 'flat' ? 'flat' : (first ? 'flat' : 'kick');
    const sv0 = stype === 'flat' ? (first ? lerp(p.human ? this.K.SERVE_V[0] : 104, p.human ? this.K.SERVE_V[1] : 160, power) : lerp(90, 124, power1))
      : stype === 'slice' ? (first ? lerp(96, 148, power) : lerp(84, 116, power1)) : (first ? lerp(88, 128, power) : lerp(84, 114, power1));
    const own = this.K.SERVE_SWING && p.human && Number.isFinite(o.aimX);
    let speed = sv0 * (own ? 0.68 + 0.32 * fT * fHs : 0.8 + 0.2 * fT * fHs) * stamF * this.K.ballSpeedScale * this.K.SERVE_PACE * (p.human ? 1 : this.K.AI_SERVE) / KMH;
    const top = (stype === 'flat' ? (first ? 650 : 1500) : stype === 'slice' ? -400 : 3300) * Math.PI / 30 * this.K.spinScale;
    const sideSv = (stype === 'slice' ? 1700 : stype === 'kick' ? 1250 : 0) * this.K.sideScale * (0.75 + 0.25 * power) * Math.PI / 30 * (-g.boxSign * p.facing);   // bends toward the wide side
    const q = clamp(fT * stamF * fHs, 0, 1);
    const risk = first ? (0.7 + 0.6 * power) : 0.55;
    const wild = 1 + (p.human ? this.K.SERVE_RISK : 0) * power * clamp((at - win.T_PERFECT) / 0.12, 0, 1);
    const sd = (0.2 + 1.1 * Math.pow(1 - q, 1.3)) * risk * wild;
    const sl = (0.12 + 0.9 * Math.pow(1 - q, 1.3)) * risk * wild;
    const sol = solveLaunch({ pos, target: { x: tx, z: tz }, speed, top, side: sideSv, surface: this.surface, clear: first ? 0.14 : 0.32, tune: this.ft });
    const sc = scatterLaunch(sol, own ? sd * 0.7 : sd, own ? sl * 0.5 : sl, this.rng);
    if (own) { const e = sgn(t) * Math.max(0, at - win.T_PERFECT); sc.vel.y -= clamp(e * (e < 0 ? 15 : 5), -1.6, 1.2) * (0.45 + 0.55 * power); }      // met too early: the racket still looks up, the ball flies long; too late: down into the net
    // apply
    const b = this.b;
    b.pos.x = pos.x; b.pos.y = pos.y; b.pos.z = pos.z;
    b.vel.x = sc.vel.x; b.vel.y = sc.vel.y; b.vel.z = sc.vel.z;
    b.spin.x = sc.spin.x; b.spin.y = sc.spin.y; b.spin.z = sc.spin.z;
    b.bounces = 0; b.rolling = false; b.netHit = false;
    this.phase = 'rally';
    this.sv.stage = 'hit';
    this.ballAttach = null;
    this.rl = {
      live: true, hitter: p.i, serve: true, shots: 1, lastHitTime: now, cord: false, valid: false, firstBounce: false, crossed: false,
      boxSign: g.boxSign, returned: false, recvInfeasible: false, first,
    };
    const spd = Math.hypot(sc.vel.x, sc.vel.y, sc.vel.z) * KMH;
    const shot = { by: p.i, shot: stype === 'kick' ? 'topspin' : stype, serveType: stype, topRpm: top / RPM_, sideRpm: sideSv / RPM_, curveM: sol.curveM, netClear: sol.netClear, contact: { fwd: 0, lat: 0, h: pos.y }, face: 0, dirChange: 0,
      bounceApex: sol.bounceApex, side: 'fh', timing: label, timingMs: Math.round(t * 1000), dir: clamp(t / this.K.T_FULL, -1, 1),
      aim: clamp(aim, -1, 1), power, quality: q, setv: 1, speedKmh: spd, spinRpm: Math.abs(top) * 30 / Math.PI, target: { x: tx, z: tz }, mishit: label === 'wide' ? 'wide' : null, serve: true, first };
    this.lastShot = shot;
    p.lastQ = q;
    p.serveAnim.contactPos = pos;
    p.serveAnim.contact = { lat: (pos.x - p.pos.x) * p.handX, fwd: (pos.z - p.pos.z) * -p.facing, h: pos.y };
    this.emit({ type: 'hit', by: p.i, shot: shot.shot, side: 'fh', timing: label, timingMs: shot.timingMs, dir: shot.dir, aim: shot.aim, power, quality: q, speedKmh: spd,
      pos: { x: pos.x, y: pos.y, z: pos.z }, serve: true, target: shot.target, mishit: shot.mishit, first, serveType: stype, topRpm: shot.topRpm, sideRpm: shot.sideRpm, curveM: shot.curveM, contact: shot.contact, face: 0, dirChange: 0, netClear: shot.netClear, bounceApex: shot.bounceApex });
    this._afterHit(p, null);
    if (p.wantNet) { this._zone(p, 'toNet'); this._noteApproach(p); }
    return true;
  }

  // ------------------------------------------------------------------ after a hit: plan the opponent, recovery
  _afterHit(p, landing) {
    const opp = this.P[1 - p.i];
    const rl = this.rl;
    p.plan = null; if (rl.outHit) { opp.plan = null; p.recover = this._home(p); return; }
    opp.splitUntil = this.time + 0.16;
    opp.reactUntil = this.time + opp.reaction;
    if (landing && !rl.serve) {
      const nm = p.zone === 'toNet' || p.zone === 'net' ? this.K.PRESSURE_NET : 1;      // pressure counts double behind a ball you follow to the net
      // a deep / wide / fast ball takes the opponent's time away (he reads it later and is stretched); a short soft one gives it back
      const speedK = this.lastShot ? this.lastShot.speedKmh : 100;
      const stretch = clamp(Math.abs(landing.x - opp.pos.x) / 3.2, 0, 1);
      const deep = clamp((2.6 - (HALF - Math.abs(landing.z))) / 2.6, 0, 1);
      const gp = 0.6 * stretch + 0.25 * deep + 0.15 * clamp((speedK - 95) / 45, 0, 1);
      opp.reactUntil += this.K.PRESSURE_REACT * nm * (gp - 0.35);
      opp.incomingGp = gp * nm; const D = this.K.DOMINANCE;
      if (D) {      // advantage grows from stroke to stroke and is lost with a loose one
        const good = this.lastShot && !this.lastShot.save ? clamp((this.lastShot.quality - 0.6) / 0.3, 0, 1) * clamp((gp - 0.22) / 0.4, 0, 1) : 0;
        if (p.human) { this.edge = clamp((this.edge || 0) * 0.92 + 0.42 * good - (good < 0.12 ? 0.22 : 0), 0, 1); opp.reactUntil += D * (0.42 * Math.max(0, gp - 0.3) + 0.34 * this.edge); opp.incomingGp = Math.min(1.1, gp * (1 + 0.35 * D * this.edge)); }
        else this.edge = clamp((this.edge || 0) - 0.30 * good, 0, 1);
        this.emit({ type: 'edge', value: this.edge, by: p.i });
      }
    } else {
      opp.incomingGp = 0; const sv = rl.serve && this.lastShot;
      if (sv && sv.serve && this.K.SERVE_REACT && !opp.human) {      // a fast, clean serve near a line takes the receiver's time and quality, a soft one is an invitation
        const hard = clamp((sv.speedKmh - 128) / 50, 0, 1) * clamp(sv.quality, 0, 1) * (0.55 + 0.45 * Math.min(1, Math.abs(sv.target.x - this._serveGeom(p).cx) / 1.4)); opp.reactUntil += this.K.SERVE_REACT * hard; opp.incomingGp = 0.95 * hard;
      }
    }
    p.recover = this._home(p, landing);
    opp.holdLeft = this.K.HOLD_MAX; opp.preUntil = -9;
    const ls = this.lastShot;
    opp.chance = !!(rl.serve && ls && ls.serve && p.human && ls.speedKmh < this.K.SERVE_WEAK) || !!(landing && !rl.serve && ls && (ls.save || (Math.abs(landing.z) < 7.4 && ls.speedKmh < 88 && Math.abs(landing.z) > 4)));      // weak, short ball: attack it
    p.chance = false;
    if (opp.chance) this.emit({ type: 'chance', for: opp.i });
    this._planFor(opp, null);
    if (rl.serve && opp.plan === null) rl.recvInfeasible = false;
    if (rl.serve) rl.recvInfeasible = !opp.plan || opp.plan.margin < 0;
  }

  _catchUp(dt) {
    const n = Math.round(dt / (H / 2));
    const ev = this._env.events;
    for (let k = 0; k < n; k++) {
      stepBall(this.b, H / 2, this._env);
      if (ev.length) { for (const e of ev) this._ballEvent(e); ev.length = 0; }
      if (this.phase !== 'rally') break;
    }
  }

  // ------------------------------------------------------------------ intercept planning
  _vmaxOf(p) { return this.K.VMAX * (0.72 + 0.28 * p.stamina); }
  _moveTime(p, d, tx, tz) {
    const back = d > 0.01 ? Math.max(0, tz * p.facing) / d : 0;                       // share of the run that goes away from the net (backpedalling is slower)
    const vm = (p.float && back < 0.2 ? Math.max(this._vmaxOf(p), this.K.RUSH_VMAX * 0.95) : this._vmaxOf(p)) * (1 - (1 - this.K.BACKRUN) * back), a = this.K.ACC, bdec = this.K.DEC;
    let t;
    const dEq = vm * vm * 0.5 * (1 / a + 1 / bdec);
    if (d < dEq) { const v = Math.sqrt(2 * d / (1 / a + 1 / bdec)); t = v / a + v / bdec; }
    else t = vm / a + vm / bdec + (d - dEq) / vm;
    // moving the wrong way costs braking time
    if (d > 0.01) {
      const dot = (p.vel.x * tx + p.vel.z * tz) / d;
      if (dot < 0) t += -dot / a * 1.2;
    }
    return t;
  }

  _standFor(p, side, P, kind) {
    const f = p.facing;
    let x, z;
    if (kind === 'smash') { x = P.x - p.handX * 0.15; z = P.z + f * 0.3; }
    else {
      const s = side === 'fh' ? 1 : -1;
      x = P.x - s * p.handX * this.K.IDEAL_LAT[side];
      z = P.z + f * (kind === 'volley' && this.K.IDEAL_FWD_V || this.K.IDEAL_FWD);
    }
    x = clamp(x, -7, 7);
    const az = Math.max(0.9, Math.abs(z));
    return { x, z: f * Math.min(az, 17.5) };
  }

  _planFor(p, old) {
    const b = this.b, rl = this.rl, K = this.K;
    if (!rl.live || rl.hitter === p.i) { p.plan = null; p.pred = null; return; }
    if (this.lab && p.i === 1) { p.plan = null; p.pred = null; return; }          // lab: the far side is only the ball machine
    const pred = simulateTrajectory(b, { surface: this.surface, dt: PLAN_DT, path: true, pathDt: 1 / 60, stopAfterBounces: 2, maxTime: 3.6, tuning: this.ft });
    p.plan = null;
    p.lastPlanMargin = undefined;
    p.pred = { path: pred.path, landing: pred.landing, contact: null, t0: this.time };            // path[k].t is relative to t0 (sim time)
    if (pred.hitNet) return;
    const f = p.facing; let goesOut = false;
    const b0 = b.bounces;
    if (b0 === 0 && pred.landing) {
      const L = pred.landing;
      if (Math.sign(L.z) !== f) return;                                   // lands on the other side -> net error, leave it
      if (rl.serve && !rl.returned) { if (!inServiceBox(L.x, L.z, rl.boxSign, f)) { if (!K.PLAY_OUT || !p.human) return; } }
      else if (!inCourt(L.x, L.z)) { if (!K.PLAY_OUT) return; goesOut = true; }      // going out: let it go, or run for it and see
    } else if (b0 === 0 && !pred.landing) return;
    const netMode = p.zone === 'net' || p.zone === 'toNet';
    // a floating ball (high and slow) is an invitation: run up and put it away, out of the air if possible
    if (b0 === 0 && !rl.serve) { let top = 0; for (const s of pred.path) { if (s.b) break; if (s.y > top) top = s.y; } p.float = top > K.FLOAT_Y && pred.landing && Math.hypot(b.vel.x, b.vel.z) < K.FLOAT_V; } else if (b0 === 0) p.float = false;
    const attack = p.chance || p.float, noSmash = p.declined === rl.shots;
    const cands = [];
    const kLate = p.biasOn ? Math.max(0, Math.round(this._biasSim(p) * 0.85 * 60)) : 0;
    const path = pred.path;
    const tNow = this.time;
    for (let k = 1; k < path.length; k++) {
      const s = path[k];
      if (Math.sign(s.z) !== f) continue;
      const az = Math.abs(s.z);
      if (az < 0.7 || az > HALF + 4.3 || Math.abs(s.x) > 7.5) continue;
      const nb = s.b - b0;                                              // bounces on my side so far at this sample
      if (nb >= 2) break;
      if (b0 >= 1 && nb >= 1) break;
      // a phone swing reaches the engine one rhythm offset later: judge height and side where the ball will really be met
      let m = s;
      if (kLate) { m = path[Math.min(k + kLate, path.length - 1)]; if (m.b !== s.b || k + kLate >= path.length) { if (nb >= 1 || b0 >= 1) continue; m = s; } }
      const y = m.y;
      let kind = null, comfort = 0;
      if (nb === 0 && b0 === 0) {
        if (y >= 2.0 && y <= K.SMASH_Y && az <= 10.4) { if (noSmash) continue; kind = 'smash'; comfort = 1; }
        else if (netMode && az <= (K.VOLLEY_FIRST ? 8.8 : 7.4) && y >= (K.VOLLEY_FIRST ? 0.3 : 0.45) && y <= 2.0) { kind = 'volley'; comfort = y >= 0.65 && y <= 2.0 ? 1 : 0.5; }
      } else if (b0 === 0 ? nb === 1 : true) {
        if (!noSmash && y >= 1.95 && y <= K.SMASH_Y && az <= 10.5 && s.vy < 0) { kind = 'smash'; comfort = 0.9; }        // a high bounce comes down overhead
        else if (y >= 0.6 && y <= 1.6) { kind = 'ground'; comfort = 1; }
        else if (y >= 0.32 && y <= 2.15) { kind = 'ground'; comfort = 0.4; }
        else if (y >= 0.2 && y <= 2.3) { kind = 'ground'; comfort = 0.2; }
      }
      if (!kind) continue;
      cands.push({ k, s, m, kind, comfort, t: tNow + s.t });
    }
    if (!cands.length) return;
    const rtRemain = Math.max(0, p.reactUntil - tNow);
    const fhBias = p.fhBias ?? 1, aggr = p.aggr ?? K.AGGRESSION;
    const evalSide = (c, side) => {
      const P = { x: c.m.x, y: c.m.y, z: p.sided ? c.m.z : c.s.z };      // first person: stand so that the ball is in front of the body when the stroke really arrives
      const stand = this._standFor(p, side, P, c.kind);
      const dx = stand.x - p.pos.x, dz = stand.z - p.pos.z, d = Math.hypot(dx, dz);
      const need = rtRemain + this._moveTime(p, d, dx, dz) + K.SETUP_TIME;
      return { side, stand, d, margin: (c.t - tNow) - need, P };
    };
    const lockedSide = old && old.sideLocked && old.kind !== 'smash' ? old.side : null;
    // side choice (ENGINE2 section 4): the shorter, more comfortable move wins, ties toward the forehand; a ball close on the
    // backhand side is run around when there is time (inside-out / inside-in); before the lock the old side is kept unless infeasible.
    const evalCand = (c) => {
      if (c.kind === 'smash') return evalSide(c, 'fh');
      if (lockedSide) return evalSide(c, lockedSide);
      const eF = evalSide(c, 'fh'), eB = evalSide(c, 'bh');
      const cost = (e) => e.d - (e.side === 'fh' ? K.FH_PREF * fhBias : 0);
      let pick = cost(eF) <= cost(eB) ? eF : eB;
      const latBall = (c.s.x - p.pos.x) * p.handX;                      // + = ball on my forehand side
      if (pick === eB && latBall < 0 && latBall > -K.RUN_AROUND * fhBias && eF.margin >= K.RUN_SPARE) pick = eF;
      if (old && old.kind !== 'smash') {
        const eo = old.side === 'fh' ? eF : eB, en = old.side === 'fh' ? eB : eF;
        if (eo.margin >= -0.04 && cost(eo) - cost(en) < 0.7) pick = eo;
      }
      return pick;
    };
    let chosen = null;
    // sticky: keep the old contact time if still feasible
    if (old) {
      let bestd = 1e9;
      for (const c of cands) {
        const e = evalCand(c);
        const dd = Math.abs(c.t - old.tContact);
        if (dd < 0.09 && e.margin >= -K.SETUP_TIME - 0.03 && dd < bestd) { bestd = dd; chosen = { c, e }; }
      }
    }
    if (!chosen) {
      for (const c of cands) {                       // overhead balls are smashed as soon as they are reachable
        if (c.kind !== 'smash') continue;
        const e = evalCand(c);
        if (e.margin >= (attack ? 0 : 0.1)) { chosen = { c, e }; break; }
      }
    }
    if (!chosen && netMode) {
      // a net player takes the ball out of the air at a good volley position (~4.4 m from the net), set and balanced
      let bd = 1e9;
      for (const c of cands) {
        if (c.kind !== 'volley' || c.comfort < 1) continue;
        const e = evalCand(c);
        const d = e.d + 0.2 * Math.abs(Math.abs(c.s.z) - 4.4);
        if (e.margin >= 0.18 && d < bd) { bd = d; chosen = { c, e }; }
      }
    }
    if (!chosen && netMode && K.VOLLEY_FIRST) {
      // at the net (or on the way there) the ball is not left to bounce: the first height and place where it can be met at all, a half-prepared volley is the risk of the game
      let bs = -1e9; for (const c of cands) { if (c.kind !== 'volley') continue; const e = evalCand(c); if (e.margin < -0.06) continue; const sc = Math.min(e.margin, 0.25) * 2 - Math.max(0, 0.9 - c.m.y) - (c.comfort < 1 ? 0.2 : 0) - 0.10 * Math.max(0, Math.abs(c.s.z) - 4.2) - 0.9 * Math.max(0, Math.abs(e.stand.z) - Math.abs(p.pos.z) + 0.2); if (sc > bs) { bs = sc; chosen = { c, e }; } }
    }
    if (!chosen) {
      // intercept choice: among the reachable contact points take the most comfortable one (height 0.8-1.25 m), at the preferred
      // depth for this player's aggression (on the rise inside the baseline vs dropping back), with enough time to settle
      const zPref = attack || (netMode && K.VOLLEY_FIRST) ? 7.5 : lerp(K.Z_BACK, K.Z_FRONT, aggr), tK = attack || (netMode && K.VOLLEY_FIRST) ? 0.9 : 0;          // a weak ball: step in and take it early, before the opponent has recovered
      for (const pass of [K.MARGIN_MIN, 0.0]) {
        let bs = -1e9;
        for (const c of cands) {
          if (c.comfort < 1 && pass > 0) continue;
          const e = evalCand(c);
          if (e.margin < pass + (c.kind === 'volley' && pass > 0 ? 0.2 : 0)) continue;
          const y = c.m.y, hdev = Math.max(0, K.HIT_Y[0] - y, y - K.HIT_Y[1]);
          const sc = -3 * hdev - 0.22 * Math.abs(Math.abs(c.s.z) - zPref) + Math.min(e.margin, 0.35) - (c.comfort < 1 ? 0.5 : 0) - tK * (c.t - tNow);
          if (sc > bs) { bs = sc; chosen = { c, e }; }
        }
        if (chosen) break;
      }
    }
    if (!chosen) {
      // nothing reachable: choose the candidate with the best margin (smallest lateness)
      let bm = -1e9;
      for (const c of cands) {
        const e = evalCand(c);
        const sc = e.margin - (1 - c.comfort) * 0.05;
        if (sc > bm) { bm = sc; chosen = { c, e }; }
      }
      if (!chosen) return;
    }
    const { c, e } = chosen;
    const noisy = !old && b0 === 0;
    const sig = p.perceive;
    const stand = noisy
      ? { x: e.stand.x + this.rng.gauss(0, sig * 0.5), z: e.stand.z + this.rng.gauss(0, sig * 0.7) }
      : e.stand;
    if (noisy) { stand.z = f * Math.max(0.9, Math.abs(stand.z)); }
    const locked = !!(old && (old.sideLocked || old.side === e.side));
    p.plan = {
      tContact: c.t, P: e.P, vel: { x: c.s.vx, y: c.s.vy, z: c.s.vz }, side: e.side, kind: c.kind, bounces: c.s.b === b0 && b0 === 0 ? 0 : 1, pre: c.s.b === b0,
      stand, standTrue: e.stand, margin: e.margin, inSpeed: Math.hypot(c.s.vx, c.s.vy, c.s.vz),
      swing: null, resolved: false, snap: null, expired: false, id: ++this._planId, sideLocked: locked, pub: null, out: goesOut,
    };
    p.plan.pub = { side: e.side, sideLocked: locked, kind: c.kind, tContact: c.t, contact: { x: e.P.x, y: e.P.y, z: e.P.z } };
    p.pred.contact = { x: e.P.x, y: e.P.y, z: e.P.z, t: c.s.t, side: e.side, kind: c.kind };
    p.lastPlanMargin = e.margin;
    if (rl.serve && !rl.returned) rl.recvInfeasible = e.margin < 0;
  }

  // ------------------------------------------------------------------ hit resolution
  _local(p, side, snapPos, bp) {
    const s = side === 'fh' ? 1 : -1;
    return { lat: s * (bp.x - snapPos.x) * p.handX, fwd: (bp.z - snapPos.z) * -p.facing, h: bp.y };
  }

  // ------------------------------------------------------------------ contact point -> face angle -> direction (ENGINE2 section 3.2)
  /** World x sign of the stroke's hitting side (fh: racket-arm side; bh: the other side). */
  _hs(p, side) { return (side === 'fh' ? 1 : -1) * p.handX; }
  /** Face yaw parts (deg, + = pulled across the body) from timing t (s), and the contact in the body frame loc {fwd, lat}. */
  _psiParts(p, side, loc, t, C, tz, cache = {}) {
    const K = this.K;
    const x = clamp(-t / this._tf(t, p), -K.PSI_T_CLAMP, K.PSI_T_CLAMP), ax = Math.abs(x);
    const psiT = this._gT(C, tz) * (x < 0 ? -1 : 1) * (K.PSI_CURVE * ax + (1 - K.PSI_CURVE) * ax * ax);     // gentle near perfect timing, steeper toward the window edge
    const psiF = K.G_F * (loc.fwd - K.IDEAL_FWD);
    const psiL = K.G_L * (loc.lat - K.IDEAL_LAT[side]);
    const psiC = this._psiBias(p, side, C, tz);
    cache.psiT = psiT; cache.psiF = psiF; cache.psiL = psiL; cache.psiC = psiC;
    cache.psi = clamp(psiT + psiF + psiL + psiC, -K.PSI_MAX, K.PSI_MAX);
    return cache;
  }
  /** Timing -> angle gain: the shorter the distance to the target depth (volleys), the more angle per ms, so that a timing offset
   *  gives a similar lateral displacement at the target. */
  _gT(C, tz) {
    const K = this.K, d = Math.max(6, Math.abs(tz - C.z));
    return K.G_T * clamp(Math.pow(K.PSI_REF_DIST / d, K.PSI_DIST_EXP), 0.75, 2.0);
  }
  /** Neutral court-aware bias (deg): from a wide contact the neutral swing points back toward the court (G_C = 0 -> pure body axis). */
  _psiBias(p, side, C, tz) {
    const dz = Math.max(4, Math.abs(tz - C.z));
    return this.K.G_C * Math.atan(Math.abs(C.x) / dz) * 180 / Math.PI * this._hs(p, side) * (C.x < 0 ? -1 : 1);
  }
  /** Where the ray from contact point C at face yaw psi (deg) meets the depth line z = tz. */
  _targetFromPsi(p, side, C, psi, tz) {
    const a = psi * Math.PI / 180, hs = this._hs(p, side);
    const dx = -hs * Math.sin(a), dz = -p.facing * Math.cos(a);
    const s = Math.max(0.5, (tz - C.z) / dz);
    return { x: C.x + dx * s, z: tz, dx, dz };
  }
  /** Aim assist (humans): timing picks left / middle / right; the target saturates softly at AIM_LIMIT, inside the sideline. */
  _assist(x) {
    const K = this.K, L = K.AIM_LIMIT, u = Math.abs(x) * K.AIM_GAIN / L, k = 0.5;
    const y = u <= k ? u : k + (1 - k) * Math.tanh((u - k) / (1 - k));
    return lerp(x, (x < 0 ? -1 : 1) * y * L, K.AIM_ASSIST);
  }
  /** Hitting very hard while badly timed: sometimes the ball sails a little past the line the player was aiming at - never to the other side. */
  _overhit(sol, tx, tz, g) {
    if (g <= 0 || !this.rng.chance(this.K.RISK_P * g)) return sol;
    const o = { ...sol }, over = this.rng.range(0.25, 1.1);
    if (Math.abs(tx) > 1.3 && Math.abs(sol.hz) > 0.3) {
      const a = -Math.sign(tx) * (COURT.singlesHalfWidth - Math.abs(tx) + over) / (sol.hz * sol.D), c = Math.cos(a), s = Math.sin(a);
      o.hx = sol.hx * c - sol.hz * s; o.hz = sol.hx * s + sol.hz * c;
    } else if (sol.fixedEl) o.speed = sol.speed + (HALF - Math.abs(tz) + over) / sol.slope;
    else o.el = sol.el + (HALF - Math.abs(tz) + over) / sol.slope;
    return o;
  }
  _unassist(x) {
    if (Math.abs(x) >= Math.abs(this._assist(this.K.TX_MAX))) return Math.sign(x) * this.K.TX_MAX;
    let lo = 0, hi = this.K.TX_MAX; const ax = Math.abs(x);
    for (let k = 0; k < 24; k++) { const m = 0.5 * (lo + hi); if (this._assist(m) < ax) lo = m; else hi = m; }
    return (x < 0 ? -1 : 1) * hi;
  }
  /** Inverse: face yaw (deg) that sends the ball from C toward (tx, tz). */
  _psiForTarget(p, side, C, tx, tz) {
    const hs = this._hs(p, side);
    return Math.atan2(-hs * (tx - C.x), Math.max(0.3, -p.facing * (tz - C.z))) * 180 / Math.PI;
  }
  /** Timing offset (s) that gives face yaw `psi` at contact geometry `loc` (inverse of _psiParts). A late swing meets the ball
   *  deeper (fwd shrinks by vIn * t), which is accounted for with a short fixed-point iteration. */
  _timingForPsi(p, side, loc, psi, C, tz) {
    const K = this.K, a = K.PSI_CURVE;
    const psiT = psi - K.G_F * (loc.fwd - K.IDEAL_FWD) - K.G_L * (loc.lat - K.IDEAL_LAT[side]) - this._psiBias(p, side, C, tz);
    const y = Math.abs(psiT) / this._gT(C, tz);                               // invert y = a x + (1-a) x^2
    const x = Math.min((1 - a) < 1e-6 ? y / a : (-a + Math.sqrt(a * a + 4 * (1 - a) * y)) / (2 * (1 - a)), K.PSI_T_CLAMP);
    return psiT >= 0 ? -x * this._tf(-1, p) : x * this._tf(1, p);
  }
  /** Signed sidespin (rad/s about the vertical axis) for a stroke: topspin-like strokes hook toward the non-hitting side
   *  (forehand) / hitting side (backhand) = world -handX; slice-like carve the other way (+handX). */
  _sideSpin(p, kindKey, psi, power = 0.6) {
    const K = this.K;
    const base = K.SIDE_RPM[kindKey] || 0;
    if (!base) return 0;
    const mag = base * (K.SIDE_K0 + K.SIDE_K1 * Math.abs(psi) / 30) * K.sideScale * (0.6 + 0.4 * power) * RPM_;
    const sliceLike = kindKey === 'slice' || kindKey === 'volley';
    const bs = (sliceLike ? 1 : -1) * p.handX;                     // world x sign the ball bends toward (travelling toward the opponent)
    return -bs * p.facing * mag;
  }

  _resolve(p) {
    const K = this.K;
    const plan = p.plan, sw = plan.swing;
    plan.resolved = true;
    if (sw.src === 'remote' && !sw.prep) this._learnBias(p, sw.t, sw.power);
    if (p.sided && (sw.side === 'fh' || sw.side === 'bh') && sw.side !== plan.side && plan.kind !== 'smash') sw.wrong = true;
    if (sw.prep && sw.meta && sw.meta.side !== plan.side) { sw.shot = 'topspin'; if (sw.dirX !== null) sw.dirX = 0; }      // only a take-back was seen: play a plain, central ball
    // The ball is struck where it really is NOW (after an early swing was buffered, or a late / remote swing arrived);
    // only the timing t (judged at the swing's own time, ageMs compensated) is historical. No rewind of the ball => no teleport.
    const snap = { pos: p.pos, vel: p.vel, stamina: p.stamina };
    let tb = this.time;
    if (K.REWIND && p.human && sw.src === 'remote') { const lim = Math.max(tb - K.REWIND, (this._bounceT ?? -9) + 0.02), fwd = (q) => (q.pos.z - p.pos.z) * -p.facing; while (tb - 1 / 240 > lim && fwd(this._ballAt(tb)) < K.REWIND_FWD) tb -= 1 / 240; }
    const B = this._ballAt(tb);
    const kind = this._kindFor(plan, sw.shot);
    const side = plan.side;
    const loc = this._local(p, side, snap.pos, B.pos);
    const vfwd0 = snap.vel.z * -p.facing;                                       // + = running toward the net
    const spd = Math.hypot(snap.vel.x, snap.vel.z);
    const spdEff = Math.hypot(snap.vel.x, vfwd0 > 0 ? vfwd0 * 0.3 : vfwd0 * 1.3);   // stepping into the ball is cheap, backing off is not
    const maxR = K.REACH[side] + K.LUNGE * clamp(spd / 6, 0, 1);
    const reachY = kind === 'smash' ? K.SMASH_Y : K.REACH_Y;
    p.sw.done = false;
    const over = Math.max(loc.lat - maxR - 0.12, -0.45 - loc.lat, 0);              // metres beyond the normal reach (stretched or jammed)
    const fwdMin = K.FWD_WHIFF - (p.biasOn ? 1.0 : 0);
    if (over > (kind === 'smash' ? K.SMASH_REACH : K.SAVE_REACH) || B.pos.y > reachY + 0.25 || loc.fwd < fwdMin || loc.fwd > 2.4) {
      p.sw.whiff = true; p.cooldown = 0.35;
      this.emit({ type: 'whiff', by: p.i, reason: loc.fwd < fwdMin ? 'late' : 'reach' });
      p.plan = null;
      return;
    }
    const t = sw.t;
    const at = Math.abs(t) / (kind === 'volley' ? K.VOLLEY_WINDOW : 1);
    const tF = this._tf(t, p), tM = t < 0 ? K.T_MISS : K.T_MISS_LATE;
    const uW = clamp((at - tF) / (tM - tF), 0, 1);
    const win = sw.win;
    const label = at <= win.T_PERFECT ? 'perfect' : at > tF ? 'wide' : t < 0 ? 'early' : 'late';
    const rd = Math.hypot(snap.pos.x - plan.standTrue.x, snap.pos.z - plan.standTrue.z);
    const reachT = clamp((loc.lat - 1.0) / Math.max(0.1, maxR - 1.0), 0, 1);
    const vf = (snap.vel.z * -p.facing);
    const back = vf < -1.5 ? clamp((-vf - 1.5) / 2.5, 0, 1) * 0.6 : 0;
    const setv = clamp(1 - 0.5 * clamp(spdEff / (K.VMAX * 0.9), 0, 1) - 0.35 * clamp(rd / 1.1, 0, 1) - 0.5 * reachT - back, 0, 1);
    const vIn = Math.hypot(B.vel.x, B.vel.y, B.vel.z);
    const vInH = Math.hypot(B.vel.x, B.vel.z) + 1e-9;
    const fPace = clamp(1 - (side === 'bh' ? K.PACE_PEN_BH : K.PACE_PEN_FH) * Math.max(0, vIn - 22), 0.55, 1);
    const y = B.pos.y;
    let fH = 1;
    const lo = kind === 'volley' ? 0.7 : 0.6, hi = kind === 'volley' ? 1.9 : kind === 'smash' ? 3.35 : p.chance || p.float ? 2.2 : 1.45;      // a high, weak ball inside the court is there to be put away
    if (y < lo) fH = 1 - 0.4 * clamp((lo - y) / 0.4, 0, 1);
    else if (y > hi) fH = 1 - 0.3 * clamp((y - hi) / 1.0, 0, 1);
    // heavy incoming topspin kick above the shoulder is hard to handle (slice / lob much less so)
    const topIn = topspinOf(this.b.spin, B.vel.x / vInH, B.vel.z / vInH);
    const fSpin = 1 - K.SPIN_IN_K * clamp(topIn / 300, 0, 1.2) * clamp((y - 1.2) / 0.7, 0, 1) * (sw.shot === 'slice' || kind === 'lob' ? 0.35 : 1);
    // a skidding slice: low and dead, the reply has to be lifted (another slice copes best)
    const lowSlice = kind === 'volley' || kind === 'smash' ? 0 : clamp(-(this.lastShot && this.lastShot.by !== p.i && this.b.bounces > 0 ? this.lastShot.topRpm : 0) / 1900, 0, 1) * clamp((0.85 - y) / 0.45, 0, 1) * (sw.shot === 'slice' ? 0.45 : 1);
    const fLow = 1 - K.SLICE_IN_Q * lowSlice;
    const fS = 0.92 + 0.08 * snap.stamina;
    let fT;
    if (at <= win.T_PERFECT) fT = 1;
    else if (at <= tF) fT = lerp(1, 0.88, (at - win.T_PERFECT) / (tF - win.T_PERFECT));
    else fT = 0.88 - 0.4 * clamp((at - tF) / (tM - tF), 0, 1);
    const fGp = Math.max(0.15, 1 - K.PRESSURE_Q * Math.max(0, (p.incomingGp || 0) - 0.3) / 0.7);     // cramped by a deep / wide / fast incoming ball
    const fwdQ = loc.fwd + (p.biasOn ? 0.6 : 0);                                              // a phone swing always meets the ball a little deeper (transmission time): not the player's fault
    const fLate = fwdQ >= K.FWD_CLEAN ? 1 : 1 - 0.55 * clamp((K.FWD_CLEAN - fwdQ) / (K.FWD_CLEAN - K.FWD_WHIFF), 0, 1);   // contact far behind the ideal point (late swing)
    let q = clamp(fGp * fLate * (0.1 + 0.9 * setv) * fPace * fH * fS * fT * fSpin * fLow * (sw.form === null || sw.form === undefined ? 1 : lerp(K.FORM_Q[0], K.FORM_Q[1], sw.form)), 0, 1);
    if (sw.wrong) q = Math.min(q, 0.12);
    const mishit = sw.wrong ? 'side' : label === 'wide' ? 'wide' : (fwdQ < K.FWD_CLEAN ? 'frame' : (reachT > 0.8 ? 'stretch' : null));
    // ---- shot spec: type, pace, spin, depth
    const power = sw.power;
    const fOpp = -p.facing;                                   // sign of the opponent's half (z)
    let shotName = kind, params, tz, top, speed, clear, elevation, kindKey;
    // desperate save: out of normal reach, or a really bad stroke -> a slow, short, high ball the opponent can attack (instead of an error)
    const save = kind !== 'smash' && (sw.wrong || over > 0 || (q < K.SAVE_Q && kind !== 'volley'));
    const sev = save ? clamp(Math.max(over > 0 ? 0.35 + 0.65 * over / K.SAVE_REACH : 0, (K.SAVE_Q - q) / K.SAVE_Q * 0.7), 0, 1) : 0;
    const isDrop = (kind === 'slice' || kind === 'volley') && power <= DROP_POWER;
    const sideF = (side === 'fh' ? K.FH_POWER : K.BH_POWER) * K.ballSpeedScale * (p.human ? 1 + K.CLEAN_PACE * clamp((q - 0.72) / 0.2, 0, 1) * clamp((power - 0.35) / 0.4, 0, 1) : K.AI_PACE);
    const topF = (side === 'fh' ? 1.10 : 1.0) * (reachT > 0.6 ? 0.8 : 1) * K.spinScale;
    if (save) {
      // a real blocked ball: it keeps some of the pace, travels in a moderate arc and lands short; only the worst ones pop up
      tz = fOpp * lerp(K.SAVE_Z[0], K.SAVE_Z[1], sev);
      top = 350 * RPM_; elevation = (lerp(K.SAVE_EL[0], K.SAVE_EL[1], sev * sev) + this.rng.range(-1.5, 2.5)) * Math.PI / 180;
      speed = 18; clear = 0.3; kindKey = 'lob'; shotName = sw.shot === 'slice' ? 'slice' : sw.shot === 'lob' ? 'lob' : 'topspin';
    } else if (kind === 'lob') {
      params = strokeParams('topspin', 0.4);
      tz = fOpp * (HALF - lerp(2.2, 1.0, power));
      top = 1000 * RPM_ * topF;
      elevation = lerp(LOB_EL[0], LOB_EL[1], power);
      speed = 20; clear = 0.2; kindKey = 'lob';
    } else {
      const key = kind === 'smash' ? 'smash' : kind === 'volley' ? 'volley' : STROKES[kind] ? kind : 'topspin';
      params = strokeParams(key, power);
      top = params.top * (params.top > 0 ? topF : 1);
      clear = params.clear; kindKey = key;
      if (isDrop) {
        const dd = lerp(1.7, 3.4, power / DROP_POWER);
        tz = fOpp * dd;
        params.speed = lerp(9, 15, power / DROP_POWER);
        clear = 0.2;
        top = -2500 * RPM_;
        shotName = kind === 'volley' ? 'volley' : 'slice';
        kindKey = 'slice';
      } else {
        tz = fOpp * (HALF - params.mIn);
        shotName = key;
      }
      speed = params.speed * (0.8 + 0.2 * q) * (isDrop ? 1 : sideF);
      if (!isDrop) speed += (kind === 'volley' ? 0.26 : 0.1) * Math.max(0, vIn - 12);
      if (p.chance && !isDrop) speed *= 1 + K.CHANCE_PACE * clamp((power - 0.45) / 0.35, 0, 1);
      if (kind === 'volley' && !isDrop) speed *= lerp(1, K.VOLLEY_PACE, clamp((power - 0.3) / 0.4, 0, 1));
      speed *= 1 - K.SLICE_IN_V * lowSlice;
      if (sw.form !== null && sw.form !== undefined && !isDrop) { speed *= lerp(K.FORM_V[0], K.FORM_V[1], sw.form); top *= lerp(K.FORM_SPIN[0], K.FORM_SPIN[1], sw.form); }
      if (label === 'wide') speed *= 1 - 0.2 * uW;
      speed = Math.max(speed, 8);
    }
    // ---- direction from the contact point (section 3.2)
    const locD = this._local(p, side, snap.pos, plan.P);       // body vs the PLANNED contact: footwork / set error, not the late ball's extra depth
    const parts = this._psiParts(p, side, locD, t, B.pos, tz);
    let psi = parts.psi;
    if (kind === 'volley' && setv >= 0.8 && !isDrop) psi = clamp(psi * 1.2, -K.PSI_MAX, K.PSI_MAX);    // a set volley opens sharper angles
    const byDir = sw.dirX !== null && sw.dirX !== undefined;                                      // swing-direction control: the timing only decides the quality
    if (byDir) psi = clamp(this._psiForTarget(p, side, B.pos, sw.dirX * K.AIM_SWING_X * p.facing, tz), -K.PSI_MAX, K.PSI_MAX);
    const tg = byDir ? { x: sw.dirX * K.AIM_SWING_X * p.facing } : this._targetFromPsi(p, side, B.pos, psi, tz);
    let tx = clamp(tg.x, -K.TX_MAX, K.TX_MAX);
    if (kind === 'lob') tx = clamp(tx, -K.TX_MAX, K.TX_MAX) * 0.9;
    if (isDrop) tx *= 0.8;
    if (p.human && !byDir) tx = this._assist(tx);
    if (save) tx = clamp(tx * 0.6, -2.3, 2.3);
    const aim = clamp(tx / K.AIM_X, -1, 1);
    const sideW = this._sideSpin(p, kindKey, psi, power) * (isDrop ? 0.4 : 1);
    const spec = { pos: B.pos, target: { x: tx, z: tz }, speed, top, side: sideW, surface: this.surface, clear, tune: this.ft };
    if (elevation !== undefined) spec.elevation = elevation;
    const sol = solveLaunch(spec);
    // ---- direction-change risk: reply against a fast ball along a different line (classic rule: rally cross-court)
    const cosA = clamp((-B.vel.x * sol.hx - B.vel.z * sol.hz) / vInH, -1, 1);
    const dirChange = Math.acos(cosA) * 180 / Math.PI;
    const dirK = 1 + K.DIR_CHANGE_K * Math.pow(clamp(dirChange / 45, 0, 1.6), 0.8) * clamp(vInH / 30, 0.4, 1.3);
    // ---- scatter
    const edge = clamp(1 - Math.min(COURT.singlesHalfWidth - Math.abs(tx), isDrop ? 3 : Math.abs(tz) > 0 ? HALF - Math.abs(tz) : 3) / 2.2, 0, 1);
    // threading a passing shot past a set net player is hard (lobs are the answer); a net player caught in transit is not a problem
    const oppP = this.P[1 - p.i];
    const netPres = (kind !== 'lob' && (oppP.zone === 'net' || (oppP.zone === 'toNet' && Math.abs(oppP.pos.z) < 7.5))) ? 1 + K.NET_PRESSURE * Math.pow(oppP.set, 2) : 1;
    const gamble = p.human && !save && (kind !== 'lob') ? clamp((power - K.RISK_POWER) / (1 - K.RISK_POWER), 0, 1) * clamp((0.75 - q) / 0.45, 0, 1) : 0;
    const pw = (0.72 + 0.56 * power) * netPres * dirK * K.SCATTER;
    const kScale = kind === 'smash' ? 1.15 : kind === 'volley' ? (0.5 + 3.2 * (1 - setv)) * K.VOLLEY_SCATTER : kind === 'lob' ? 0.9 : 1;
    const sd = (0.16 + 1.9 * Math.pow(1 - q, 1.3)) * pw * (1 + 0.45 * edge) * kScale + (label === 'wide' ? 0.9 * uW : 0);
    const sl = (0.2 + 2.2 * Math.pow(1 - q, 1.3)) * pw * (1 + (p.human && K.DOMINANCE ? 3 : 1.5) * edge) * kScale + (label === 'wide' ? 0.7 * uW : 0);
    const sCl = (0.06 + 0.6 * Math.pow(1 - q, 1.2)) * pw * kScale + (label === 'wide' ? 0.2 * uW : 0);
    const sc = save ? scatterLaunch(sol, 0.35 + 0.35 * sev, 0.4 + 0.4 * sev, this.rng, 0) : scatterLaunch(this._overhit(sol, tx, tz, gamble), sd, sl, p.human && kind !== 'volley' ? this._rngH : this.rng, sCl);
    // ---- apply to the ball
    const b = this.b;
    b.pos.x = B.pos.x; b.pos.y = Math.max(0.06, B.pos.y); b.pos.z = B.pos.z;
    b.vel.x = sc.vel.x; b.vel.y = sc.vel.y; b.vel.z = sc.vel.z;
    b.spin.x = sc.spin.x; b.spin.y = sc.spin.y; b.spin.z = sc.spin.z;
    b.bounces = 0; b.rolling = false; b.netHit = false;
    const rl = this.rl;
    this.rl = {
      live: true, hitter: p.i, serve: false, shots: rl.shots + 1, lastHitTime: tb, cord: false, valid: false, firstBounce: false, crossed: false,
      returned: true, boxSign: 0, recvInfeasible: false,
    };
    if (rl.out) Object.assign(this.rl, { out: rl.out, outBy: rl.outBy, outAt: tb, outHit: true, shots: rl.shots });      // knocked back after the call: does not count
    const speedKmh = Math.hypot(sc.vel.x, sc.vel.y, sc.vel.z) * KMH;
    const contact = { fwd: loc.fwd, lat: loc.lat, h: B.pos.y };
    const extra = {
      topRpm: top / RPM_, sideRpm: sideW / RPM_, curveM: sol.curveM, contact, face: psi, dirChange, dirK, netClear: sol.netClear,
      bounceApex: sol.bounceApex, psi: parts, save, sev, dirX: byDir ? sw.dirX : null, meta: sw.meta, req: sw.shot,
    };
    const shot = {
      by: p.i, shot: shotName, side, timing: label, timingMs: Math.round(t * 1000), dir: clamp(t / tF, -1, 1), aim,
      power, quality: q, setv, pressure: setv * fPace, speedKmh, spinRpm: Math.abs(top) / RPM_, target: { x: tx, z: tz }, mishit, pos: { x: B.pos.x, y: B.pos.y, z: B.pos.z }, ...extra,
    };
    this.lastShot = shot;
    p.lastQ = q; p.lastSet = setv;
    p.sw.shot = shotName; p.sw.kind = kind;
    p.sw.contact = { lat: loc.lat, fwd: loc.fwd, h: B.pos.y };
    if (kind === 'smash') { p.vy = 3.4; }
    this.emit({
      type: 'hit', by: p.i, shot: shotName, side, timing: label, timingMs: shot.timingMs, dir: shot.dir, aim: shot.aim, power, quality: q, setv,
      speedKmh, pos: { x: B.pos.x, y: B.pos.y, z: B.pos.z }, mishit, target: shot.target, ...(rl.out ? { dead: true } : null), ...extra,
    });
    const now = this.time;
    if (now - tb > 1e-6) this._catchUp(now - tb);
    if (Math.abs(snap.pos.z) <= K.NET_ARRIVE + 0.5) p.netThisPoint = true;
    if (Math.abs(snap.pos.z) > HALF - 0.3 && p.wantNet && !K.VOLLEY_FIRST) this._setNet(p, false);
    p.deep = Math.abs(snap.pos.z) > K.BASE_Z + 0.8 && q < 0.6;
    p.staggerUntil = save ? this.time + K.SAVE_STAGGER * (0.35 + 0.65 * sev) : 0;
    p.plan = null;
    p.cooldown = 0.25;
    this._afterHit(p, sol.landing || { x: tx, z: tz });
  }

  // ------------------------------------------------------------------ players
  _updatePlayer(p, h) {
    const time = this.time;
    const ph = this.phase;
    const a = p.anim;
    if (p.cooldown > 0) p.cooldown -= h;
    if (p.hold && time >= p.hold.until) { p.hold = null; a.emote = null; }
    if (p.walkAt && time >= p.walkAt) p.walkAt = 0;
    // ---- choose the movement target
    let target = null, vcap = this._vmaxOf(p), kind = 'idle', arriveBy = 0;
    const live = ph === 'rally';
    if (ph === 'serve-prep' || ph === 'serving') {
      if (p.walkTo) { target = p.walkTo; vcap = this.K.WALK_SPEED; kind = 'walk'; }
    } else if (ph === 'point-over' || ph === 'changeover') {
      if (p.walkTo && !p.walkAt) { target = p.walkTo; vcap = this.K.WALK_SPEED; kind = 'walk'; }
    } else if (live) {
      const pl = p.plan;
      if (pl && !pl.expired) {
        if (pl.margin < 0.04 && time > pl.tContact - 0.6) vcap *= this.K.SAVE_DASH;      // last-moment sprint for a ball that is barely reachable
        if (time >= p.reactUntil) { target = pl.stand; arriveBy = pl.tContact - this.K.SETUP_TIME; kind = 'chase'; }
        if (time > pl.tContact + (p.biasOn ? this._biasSim(p) + 0.04 : 0) && !pl.swing) { target = this._standFor(p, pl.side, this.b.pos, pl.kind); arriveBy = 0; vcap *= 1.15; kind = 'chase'; }
      } else {
        target = time < (p.staggerUntil || 0) ? null : p.recover; kind = 'recover';
        if (p.zone === 'toNet') vcap = this.K.RUSH_VMAX; else if (p.zone === 'toBase') vcap = this._vmaxOf(p) * 0.92; else vcap *= this.K.RECOVER_SPEED;
        if (p.zone === 'toNet' || p.zone === 'net') { p.recover = this._home(p); target = p.recover; }
      }
      if ((p.zone === 'toNet' || (p.float && target && (target.z - p.pos.z) * p.facing < -0.5)) && kind === 'chase') vcap = Math.max(vcap, this.K.RUSH_VMAX * 0.95);
    }
    // ---- zone transitions
    const az = Math.abs(p.pos.z);
    if (p.zone === 'toNet' && az <= this.K.NET_ARRIVE) this._zone(p, 'net');
    else if (p.zone === 'toBase' && az >= HALF - 1.2) this._zone(p, 'base');
    // ---- serve jump: leaves the ground ~0.16 s before the ideal contact, steps into the court, lands ~0.3 s after it
    if (p.serveJump) {
      const sj = p.serveJump, tau = time - sj.t0;
      const L = this.K.SERVE.jumpLead, vJ = (this.K.SERVE.jumpY + 0.5 * G * L * L) / L;
      if (tau > 2 * vJ / G + 0.02) { p.serveJump = null; p.y = 0; p.vy = 0; p.vel.z = 0; }
      else if (tau >= 0) {
        const z1 = sj.z0 - p.facing * this._serveStep(tau);
        p.vel.z = (z1 - p.pos.z) / h; p.vel.x = 0;
        p.pos.z = z1; p.y = this._serveJumpY(tau); p.vy = 0;
        this._animate(p, h, Math.abs(p.vel.z), 'idle', time);
        return;
      }
    }
    // ---- integrate
    let dx = 0, dz = 0, dist = 0, dvx = 0, dvz = 0;
    if (target) {
      dx = target.x - p.pos.x; dz = target.z - p.pos.z; dist = Math.hypot(dx, dz);
      if (dist > 1e-4) {
        let vd = Math.min(vcap, Math.sqrt(2 * this.K.DEC * this.K.BRAKE_K * Math.max(dist - 0.02, 0)));
        if (arriveBy) {
          const tl = arriveBy - time;
          if (tl > 0.03) vd = Math.min(vd, Math.max(1.25 * dist / tl, 0.9));
        }
        let ux = dx / dist, uz = dz / dist;
        vd *= 1 - (1 - this.K.BACKRUN) * Math.max(0, uz * p.facing);
        let vx = ux * vd, vz = uz * vd;
        if (p.zone === 'net') vx *= this.K.NET_LATERAL;
        dvx = vx; dvz = vz;
      }
    }
    const curS = Math.hypot(p.vel.x, p.vel.z);
    const desS = Math.hypot(dvx, dvz);
    // jerk-limited S-curve: wanted acceleration = velocity error / tau, magnitude-limited (ACC / DEC), then slewed by JERK
    const aMax = desS < curS ? this.K.DEC : (p.zone === 'toNet' ? this.K.RUSH_ACC : this.K.ACC);
    let ax = (dvx - p.vel.x) / this.K.TAU_V, az2 = (dvz - p.vel.z) / this.K.TAU_V;
    const am = Math.hypot(ax, az2);
    if (am > aMax) { ax *= aMax / am; az2 *= aMax / am; }
    let jx = ax - p.acc.x, jz = az2 - p.acc.z;
    const jm = Math.hypot(jx, jz), jl = this.K.JERK * h;
    if (jm > jl) { jx *= jl / jm; jz *= jl / jm; }
    p.acc.x += jx; p.acc.z += jz;
    p.vel.x += p.acc.x * h; p.vel.z += p.acc.z * h;
    if (!target || (dist < 0.03 && Math.hypot(p.vel.x, p.vel.z) < 0.4)) {
      if (!target && curS < 0.05) { p.vel.x = 0; p.vel.z = 0; p.acc.x = p.acc.z = 0; }
      if (target && dist < 0.03) { p.vel.x = 0; p.vel.z = 0; p.acc.x = p.acc.z = 0; p.pos.x = target.x; p.pos.z = target.z; }
    }
    const sp = Math.hypot(p.vel.x, p.vel.z);
    p.pos.x += p.vel.x * h; p.pos.z += p.vel.z * h;
    if (sgn(p.pos.z) !== p.facing || Math.abs(p.pos.z) < 0.8) p.pos.z = p.facing * 0.8;
    p.pos.x = clamp(p.pos.x, -9, 9); p.pos.z = clamp(p.pos.z, -19, 19);
    // jump (smash / serve)
    if (!p.serveJump && (p.vy !== 0 || p.y > 0)) { p.vy -= G * h; p.y += p.vy * h; if (p.y <= 0) { p.y = 0; p.vy = 0; } }
    // ---- stamina
    const r = sp / this.K.VMAX;
    if (live && sp > 1) p.stamina = clamp(p.stamina - (this.K.STAMINA.drain * Math.max(0, r - 0.45) * 1.8 + this.K.STAMINA.jog * r) * h, 0, 1);
    else p.stamina = clamp(p.stamina + (live ? this.K.STAMINA.rest : this.K.STAMINA.between * 0.3) * h, 0, 1);
    // ---- set (settled-ness)
    if (live && p.plan && !p.plan.expired) {
      const rd = Math.hypot(p.pos.x - p.plan.standTrue.x, p.pos.z - p.plan.standTrue.z);
      p.set = clamp(1 - 0.38 * clamp(sp / 6, 0, 1) - 0.3 * clamp(rd / 1.6, 0, 1), 0, 1);
    } else p.set = clamp(1 - 0.35 * clamp(sp / 6, 0, 1), 0, 1);
    this._animate(p, h, sp, kind, time);
  }

  _animate(p, h, sp, kind, time) {
    const FOLLOW = 0.38 / (this.K.PACE || 1);                                       // follow-through (s)
    const a = p.anim;
    const acc = (sp - p.prevSpeed) / h;
    p.prevSpeed = sp;
    p.accel = p.accel * 0.85 + clamp(acc / this.K.ACC, -1, 1) * 0.15;
    // direction / face
    if (sp > 0.3) { p.dirv.x = p.vel.x / sp; p.dirv.z = p.vel.z / sp; }
    const fwdZ = -p.facing;
    const along = p.dirv.z * fwdZ;
    let tx = 0, tz = fwdZ;
    if (sp > 3.4 && along > -0.2) { const wgt = clamp((sp - 3.0) / 3, 0, 0.75); tx = p.dirv.x * wgt; tz = fwdZ * (1 - wgt) + p.dirv.z * wgt; }
    if (this.phase === 'serve-prep' || this.phase === 'serving') { tz = fwdZ; tx = 0; }
    if (p.hold && p.hold.name === 'celebrate') { tx = 0; tz = fwdZ; }
    const targetAng = Math.atan2(tx, tz);
    let d = targetAng - p.faceAng;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    const maxTurn = 14 * h;
    p.faceAng += clamp(d, -maxTurn, maxTurn);
    a.face.x = Math.sin(p.faceAng); a.face.z = Math.cos(p.faceAng);
    a.dir.x = p.dirv.x; a.dir.z = p.dirv.z;
    a.speed = clamp(sp / this.K.VMAX, 0, 1.2);
    a.accel = clamp(p.accel, -1, 1);
    // gait advances with distance
    const stride = sp < 0.2 ? 0.5 : lerp(0.45, 1.65, clamp((sp - 0.4) / 5.4, 0, 1));
    a.strideLen = stride;
    if (sp > 0.15) p.gait = (p.gait + sp * h / stride) % 1;
    a.gait = p.gait;
    // swing / serve animation
    const sw = p.sw;
    let name = null, phase = 0;
    if (this.sv && p.serveAnim && (this.phase === 'serving' || (this.phase === 'rally' && this.sv.stage === 'hit' && p.serveAnim.hit !== null))) {
      const sa = p.serveAnim;
      if (sa.hit === null && this.sv.stage !== 'wait') {
        name = 'toss';
        phase = clamp((time - this.sv.t0) / (this.sv.tIdeal - this.sv.t0), 0, 1);
      } else if (sa.hit !== null) {
        const u = (time - sa.hit) / 0.55;
        if (u < 1) { name = 'serve'; phase = 0.65 + 0.35 * clamp(u, 0, 1); }
        else p.serveAnim = null;
      }
    }
    if (!name && sw) {
      if (time <= sw.tr + FOLLOW) {
        if (time >= sw.tr - sw.dpre) {
          name = 'swing';
          if (time < sw.tr) {
            const u = clamp((time - (sw.tr - sw.dpre)) / sw.dpre, 0, 1);
            const p0 = 0.5 - 0.42 * clamp(sw.dpre / 0.3, 0.25, 1);
            phase = p0 + (0.5 - p0) * (sw.dpre > 0.3 ? Math.pow(u, 1.5) : u);   // long lead: wind up, then accelerate into the ball
          } else phase = 0.5 + 0.5 * clamp((time - sw.tr) / FOLLOW, 0, 1);
        }
      } else { sw.done = true; p.sw = null; }
    }
    if (!name) {
      if (time < p.splitUntil && this.phase === 'rally') { name = 'split'; phase = 1 - (p.splitUntil - time) / 0.16; if (p.y < 0.05) p.y = 0.05 * Math.sin(Math.PI * clamp(phase, 0, 1)); }
      else if (p.hold) name = p.hold.name;
      else if (this.phase === 'serve-prep' || this.phase === 'serving' || this.phase === 'point-over' || this.phase === 'changeover') name = sp > 0.35 ? 'walk' : 'ready';
      else if (sp > 2.2 && p.accel < -0.45 && kind !== 'recover') name = 'brake';
      else if (sp > 3.2) name = along < -0.45 ? 'backpedal' : 'run';
      else if (sp > 0.9) name = along < -0.5 ? 'backpedal' : 'shuffle';
      else name = 'ready';
    }
    a.name = name; a.phase = phase;
    if (name === 'swing' && sw) { a.shot = sw.shot === 'topspin' || sw.shot === 'flat' || sw.shot === 'slice' || sw.shot === 'lob' || sw.shot === 'volley' || sw.shot === 'smash' ? sw.shot : 'topspin'; a.side = sw.side; }
    else if (name === 'serve') { a.shot = 'flat'; a.side = 'fh'; }
    else if (name === 'toss') { a.shot = null; a.side = null; }
    else { a.shot = null; a.side = null; }
    // contact / prep
    const pl = p.plan;
    if ((name === 'toss' || name === 'serve') && p.serveAnim && p.serveAnim.contact) {
      const sc = p.serveAnim.contact;
      a.contact = (name === 'toss' && p.serveJump) ? { lat: sc.lat, fwd: sc.fwd - 0, h: sc.h } : sc;
    } else if (name === 'swing' && sw && sw.contact) a.contact = sw.contact;
    else if (pl && !pl.expired) {
      const loc = this._local(p, pl.side, p.pos, pl.P);
      a.contact = { lat: loc.lat, fwd: loc.fwd, h: loc.h };
    } else if (name !== 'swing') a.contact = null;
    a.reachT = pl && !pl.expired && a.contact ? clamp((a.contact.lat - 1.0) / 0.55, 0, 1) : (a.contact && name === 'swing' ? clamp((a.contact.lat - 1.0) / 0.55, 0, 1) : 0);
    if (pl && !pl.expired && !pl.swing && this.phase === 'rally') a.prep = p.preUntil > this._rt || pl.tooEarly ? 1 : clamp(1 - (pl.tContact - time) / 0.35, 0, 1); else a.prep = 0;
    if (a.side === null && pl && !pl.expired) a.nextSide = pl.side; else a.nextSide = a.side;
  }

  // ------------------------------------------------------------------ state sync
  _sync() {
    const s = this.state, m = this.match;
    s.time = this.time; s.timeScale = this.timeScale;
    const b = this.b, sb = s.ball;
    sb.visible = true; sb.inPlay = this.phase === 'rally' && this.rl.live; sb.bounces = b.bounces;
    sb.lastHitBy = this.rl.live || this.phase !== 'serve-prep' ? this.rl.hitter : null;
    sb.attach = this.ballAttach || null;
    sb.pos = b.pos; sb.vel = b.vel; sb.spin = b.spin;
    for (let i = 0; i < 2; i++) {
      const p = this.P[i], sp = s.players[i];
      sp.lagMs = p.lagMs; sp.biasMs = p.biasOn ? p.biasMs : 0; sp.y = p.y; sp.zone = p.zone; sp.stamina = p.stamina; sp.set = p.set;
      sp.racketTip = this._racketTip(p);
      sp.plan = p.plan && !p.plan.expired ? p.plan.pub : null;
    }
    const sm = s.match;
    sm.phase = this.phase; sm.server = m.server; sm.serveCourt = m.serveCourt; sm.faultCount = this.faultCount;
    sm.points = m.points; sm.games = m.games; sm.sets = m.sets; sm.setsWon = m.setsWon; sm.isTiebreak = m.isTiebreak;
    sm.pointText = m.pointText; sm.winner = m.winner;
    s.rally.shots = this.rl.shots; s.rally.lastHitTime = this.rl.lastHitTime;
    s.lastShot = this.lastShot;
    // hint
    const hi = this.humanIdx < 0 ? 0 : this.humanIdx, hp = this.P[hi], H_ = s.hint;
    H_.i = hi; H_.contactIn = null; H_.canServe = false; H_.tossUp = false; H_.text = ''; H_.chance = false;
    H_.side = hp.plan ? hp.plan.side : (hp.anim.side || 'fh');
    H_.sideLocked = hp.plan ? !!hp.plan.sideLocked : false;
    if (this.phase === 'serving' && m.server === hi) {
      if (this.sv.stage === 'wait') { H_.canServe = true; H_.text = '① 抛球'; }
      else if (this.sv.stage === 'raise') { H_.tossUp = true; H_.canServe = true; H_.contactIn = Math.max(0, (this.sv.tIdeal - this._lagSim(hp) - this.time) / this.timeScale); H_.text = '② 球落到头顶时击球'; }
      else if (this.sv.stage === 'flight') { H_.tossUp = true; H_.canServe = true; H_.contactIn = Math.max(0, (this.sv.tIdeal - this._lagSim(hp) - this.time) / this.timeScale); H_.text = '② 球落到头顶时击球'; }
    } else if (this.phase === 'serve-prep' && m.server === hi) { H_.text = '准备发球'; }
    else if (this.phase === 'rally' && hp.plan && !hp.plan.swing && !hp.plan.expired && this.time <= hp.plan.tContact + 0.3 + this._biasSim(hp)) {
      H_.contactIn = (hp.plan.tContact - this._lagSim(hp) + this._biasSim(hp) - this.time) / this.timeScale;
      H_.chance = !!hp.chance;
      H_.text = hp.plan.kind === 'smash' ? '扣杀!' : hp.plan.kind === 'volley' ? '截击' : (hp.plan.side === 'fh' ? '正手' : '反手');
    }
  }

  _racketTip(p) {
    const a = p.anim;
    if (a.name !== 'swing' && a.name !== 'serve') return null;
    let c = null;
    if (a.name === 'serve') { const pc = p.serveAnim && p.serveAnim.contactPos; if (pc) c = pc; }
    else if (p.sw && p.sw.contact) c = { x: p.pos.x + (p.sw.side === 'fh' ? 1 : -1) * p.handX * p.sw.contact.lat, y: p.sw.contact.h, z: p.pos.z - p.facing * p.sw.contact.fwd };
    else if (p.plan) c = p.plan.P;
    if (!c) return null;
    const k = (a.phase - 0.5) * 1.6;
    return { x: c.x - p.handX * k * 0.6 * (a.name === 'swing' && p.sw && p.sw.side === 'bh' ? -1 : 1), y: c.y + Math.abs(k) * 0.2, z: c.z + p.facing * k * 0.3 };
  }
}

function p_handX(p) { return p.handX; }
