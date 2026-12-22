// Lab drills (DOM-free, tested by tests/drill.test.mjs):
//   'calib'  the player just swings when it feels right -> average offset -> sim.setBias
//   'aim'    the lab asks for left / middle / right -> how often does the ball go there, and why not
import { pathFeatures } from '../input/stroke.js';
const med = (a) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : 0.5 * (s[m - 1] + s[m]); };
const spread = (a) => { const m = med(a); return 1.48 * med(a.map((x) => Math.abs(x - m))); };
// mean without outliers: steadier than the median for ~12 swings, still immune to a stray one
const robust = (a) => { const m = med(a), w = Math.max(60, 2.2 * spread(a)), k = a.filter((x) => Math.abs(x - m) <= w); return k.reduce((x, y) => x + y, 0) / k.length; };
const pct = (n, d) => (d ? Math.round(100 * n / d) : 0);
export const WANT_CN = { L: '左', M: '中', R: '右' };
const AIM_X = { L: -2.2, M: 0, R: 2.2 };

export class Drill {
  constructor(rand = Math.random) { this.mode = 'timing';  this.rand = rand; this.kind = null; this.result = null; this.shots = []; }
  get active() { return !!this.kind; }
  start(kind, sim, count) {
    this.stop();
    this.kind = kind; this.sim = sim; this.count = count || (kind === 'calib' ? 12 : 18); this.shots = []; this.cur = null; this.result = null; this.fed = 0;
    this.adapt = sim.K ? sim.K.BIAS_ADAPT : 1;
    if (kind === 'calib') sim.setTuning({ BIAS_ADAPT: 0 });                      // measure against a fixed reference
    this.order = [];
  }
  stop() { if (this.kind && this.sim) this.sim.setTuning({ BIAS_ADAPT: this.adapt }); this.kind = null; this.cur = null; }
  _want() {
    if (!this.order.length) { this.order = ['L', 'M', 'R', 'L', 'R', 'M']; for (let k = 5; k > 0; k--) { const j = Math.floor(this.rand() * (k + 1)); [this.order[k], this.order[j]] = [this.order[j], this.order[k]]; } }
    return this.order.pop();
  }
  /** Next ball for sim.feed(); null when the drill is over. */
  next() {
    if (!this.kind) return null;
    if (this.cur) this._settle();
    if (!this.kind) return null;
    const r = this.rand;
    this.fed++;
    this.cur = { n: this.fed, want: this.kind === 'aim' ? this._want() : null, side: null, hit: false, timing: null, x: null, in: false, net: false, whiff: null, save: false, log: [] };
    return { from: { x: (r() * 2 - 1) * 1.5, z: -11.5 }, target: { x: (r() * 2 - 1) * 1.7, z: 8.2 + r() * 1.4 }, kmh: 80 + r() * 14, topRpm: 2300, shot: 'topspin' };
  }
  /** Advice for the current ball: which way to shift the swing, once the stroke side is known. */
  cue() {
    if (this.kind !== 'aim' || !this.cur) return null;
    const p = this.sim.P[0], pl = p.plan;
    if (pl && !this.cur.hit) this.cur.side = pl.side;
    const side = this.cur.side, w = this.cur.want;
    if (this.mode === 'swing') return { want: w, side, when: w === 'M' ? 'on' : null, swing: true };
    if (!side || w === 'M') return { want: w, side, when: w === 'M' ? 'on' : null };
    const left = (side === 'fh') === (p.hand !== 'L');                            // right-hander's forehand: early = left
    return { want: w, side, when: (w === 'L') === left ? 'early' : 'late' };
  }
  /** Everything the phone reported during this ball: [kind, ms from the ideal moment, deg/s, ...]. s = swing, p = onset, r = movement not taken for a swing. */
  onMotion(m, dirX) {
    const c = this.cur, p = this.sim && this.sim.P[0]; if (!c || c.log.length >= 14) return;
    if (p.plan) c.tIdeal = p.plan.tContact + this.sim._biasSim(p);
    const r = (x) => (Number.isFinite(x) ? Math.round(x) : null);
    const dt = c.tIdeal === undefined ? null : r(((this.sim.time - c.tIdeal) / this.sim.timeScale) * 1000 - (m.ageMs || 0) + p.lagMs);
    if (m.t === 'swing') c.log.push(['s', dt, r(m.speedDps), m.side, m.shot, r(m.rise), r(m.face), r(m.head), r(m.vdir), r(m.headA), r(m.headE), dirX === null ? null : +dirX.toFixed(2), (m.supersede ? 1 : 0) + (m.prep ? 2 : 0), r(m.ref), m.grip || null, m.path ? Object.values(pathFeatures(m.path)) : null]);
    else if (m.t === 'swingpre') c.log.push(['p', dt]);
    else if (m.t === 'swingrej') c.log.push(['r', dt, r(m.speedDps), m.why]);
  }
  /** Returns the finished ball ({...}) when this event completes it. */
  onEvent(e) {
    const c = this.cur; if (!c || !this.kind) return null;
    if (e.type === 'hit' && e.by === 0 && !c.hit) {
      const ts = this.sim.timeScale;
      Object.assign(c, { hit: true, side: e.side, timing: Math.round((e.timingMs || 0) / ts), shot: e.shot, power: +(e.power || 0).toFixed(2), save: !!e.save, req: e.req, dirX: Number.isFinite(e.dirX) ? +e.dirX.toFixed(2) : null, bias: Math.round(this.sim.P[0].biasMs), kmh: Math.round(e.speedKmh || 0) });
      if (this.kind === 'calib') return this._settle();
    } else if (e.type === 'whiff' && e.by === 0 && !c.hit) { c.whiff = e.reason; return this._settle(); }
    else if (c.hit && e.type === 'net' && !e.cord) { c.net = true; return this._settle(); }
    else if (c.hit && e.type === 'bounce') { c.x = +e.pos.x.toFixed(2); c.z = +e.pos.z.toFixed(2); c.in = !!e.in && e.pos.z < 0; return this._settle(); }
    else if (e.type === 'point') return this._settle();
    return null;
  }
  _settle() {
    const c = this.cur; this.cur = null; if (!c) return null;
    delete c.tIdeal; this.last = c;
    c.ok = this.kind === 'calib' ? c.hit : c.in && (c.want === 'M' ? Math.abs(c.x) <= 1.6 : c.want === 'L' ? c.x < -0.7 : c.x > 0.7);
    this.shots.push(c);
    const good = this.shots.filter((s) => s.hit).length;
    if (this.kind === 'calib' ? good >= this.count || this.fed >= this.count * 2 : this.fed >= this.count) this._finish();
    return c;
  }
  _finish() {
    const kind = this.kind, sim = this.sim, S = this.shots;
    if (kind === 'calib') {
      const v = S.filter((s) => s.hit).map((s) => s.bias + s.timing);
      const enough = v.length >= 5, ms = enough ? Math.round(robust(v)) : null;
      this.stop();
      if (enough) sim.setBias(0, ms, 20);
      this.result = { kind, ok: enough, biasMs: enough ? Math.round(sim.P[0].biasMs) : null, spreadMs: enough ? Math.round(spread(v)) : null, clipped: enough && Math.abs(sim.P[0].biasMs - ms) > 1, used: v.length, shots: S };
      return;
    }
    const hits = S.filter((s) => s.hit), land = hits.filter((s) => s.x !== null), lr = land.filter((s) => s.want !== 'M');
    const early = [], late = [];
    for (const s of hits) if (s.want !== 'M') ((s.want === 'L') === ((s.side === 'fh') === (sim.P[0].hand !== 'L')) ? early : late).push(s.timing);
    const mid = hits.filter((s) => s.want === 'M').map((s) => s.timing);
    const R = this.result = { kind, mode: this.mode, n: S.length, inPct: pct(S.filter((s) => s.in).length, S.length), sidePct: pct(lr.filter((s) => (s.want === 'L') === (s.x < 0)).length, lr.length), okPct: pct(S.filter((s) => s.ok).length, S.length),
      out: land.filter((s) => !s.in).length, net: S.filter((s) => s.net).length, miss: S.filter((s) => !s.hit).length, saves: hits.filter((s) => s.save).length,
      earlyMs: early.length ? Math.round(med(early)) : null, lateMs: late.length ? Math.round(med(late)) : null, midMs: mid.length ? Math.round(med(mid)) : null, biasMs: Math.round(sim.P[0].biasMs), shots: S };
    R.advice = this._advice(R, hits);
    this.stop();
  }
  _advice(R, hits) {
    if (R.mode === 'swing') {
      if (R.miss >= R.n * 0.25) return `有 ${R.miss} 球没打到，先复制数据，里面记录了手机当时的动作。`;
      const d = (w) => med(hits.filter((s) => s.want === w && s.dirX !== null).map((s) => s.dirX)), gap = d('R') - d('L');
      if (Number.isFinite(gap) && gap < 0.6) return '左右挥拍的朝向差别太小。往左时让拍面多转过去一点，往右时少转一点。';
      if (R.sidePct < 75) return '朝向有差别但不稳定。先重新做一次校准，再练一轮。';
      return R.out + R.net > R.n * 0.2 ? '方向对，但失误多：力度收一点。' : '方向和稳定性都不错，可以去对打了。';
    }
    if (R.miss >= R.n * 0.25) return `有 ${R.miss} 球没打到。先做一次节奏校准，再重练。`;
    const all = hits.map((s) => s.timing), sep = R.earlyMs !== null && R.lateMs !== null ? R.lateMs - R.earlyMs : null, m = med(all);
    if (Math.abs(R.midMs ?? m) > 70) return `想打中路时整体${(R.midMs ?? m) > 0 ? '偏晚' : '偏早'} ${Math.abs(R.midMs ?? m)} ms，建议重新做节奏校准。`;
    if (sep !== null && sep < 90) return `“早”和“晚”只差 ${sep} ms，球会挤在中间。想打两边时，早一点和晚一点要拉开（目标约 200 ms）。`;
    if (R.sidePct < 75) return '时机够开，但方向常打反：正手早挥往左、晚挥往右，反手相反（左手持拍再反过来）。';
    if (R.out + R.net > R.n * 0.2) return '方向对，但失误多：力度收一点，或把“方向辅助”调高。';
    return '方向和稳定性都不错，可以去对打了。';
  }
}
