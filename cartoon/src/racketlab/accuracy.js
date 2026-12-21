// Accuracy test of the racket lab: prompts the user for a sequence of strokes, records what the detector said and builds the
// confusion tables. DOM-free (Node-testable).
import { SHOT_CN, SIDE_CN } from './racketmath.js';

export const STEPS = Object.freeze([
  { id: 'topspin', label: '上旋', hint: '由低向高、向前上方挥', kind: 'shot', shot: 'topspin' },
  { id: 'flat', label: '平击', hint: '水平快速挥过去', kind: 'shot', shot: 'flat' },
  { id: 'slice', label: '切削', hint: '由高向低、向前下方切', kind: 'shot', shot: 'slice' },
  { id: 'lob', label: '挑高', hint: '从下往上大幅度捞', kind: 'shot', shot: 'lob' },
  { id: 'fh', label: '正手', hint: '像打正手一样挥（任意球路）', kind: 'side', side: 'fh' },
  { id: 'bh', label: '反手', hint: '像打反手一样挥（任意球路）', kind: 'side', side: 'bh' },
]);
export const SHOTS = ['topspin', 'flat', 'slice', 'lob'];

export class AccuracyTest {
  // settleMs: swings arriving this soon after a recorded one are ignored (follow-through / double reports)
  constructor({ rounds = 2, settleMs = 900, timeoutMs = 12000 } = {}) { this.rounds = rounds; this.settleMs = settleMs; this.timeoutMs = timeoutMs; this.reset(); }
  reset() { this.running = false; this.index = 0; this.items = []; this.startedAt = null; this.stepStart = 0; this.lastRecord = -1e9; this.finished = false; }
  get total() { return this.rounds * STEPS.length; }
  get step() { return this.running ? STEPS[this.index % STEPS.length] : null; }
  get round() { return Math.floor(this.index / STEPS.length) + 1; }
  start(now = 0, rounds = this.rounds) { this.reset(); this.rounds = rounds; this.running = true; this.startedAt = now; this.stepStart = now; }
  stop() { this.running = false; }
  _advance(now) { this.index++; this.stepStart = now; if (this.index >= this.total) { this.running = false; this.finished = true; } }
  // dbg: sanitized swingdbg message; now: host time (ms). Returns the recorded item, or null when ignored.
  onSwing(dbg, now) {
    if (!this.running || now - this.lastRecord < this.settleMs) return null;
    const st = this.step;
    const item = { step: st.id, round: this.round, expected: st.kind === 'shot' ? st.shot : st.side, kind: st.kind, shot: dbg.shot, side: dbg.side, power: dbg.power, conf: dbg.conf,
      speedDps: Math.round(dbg.speedDps), rise: dbg.rise, face: dbg.face, emitDelayMs: dbg.emitDelayMs, unsure: !!dbg.unsure, missed: false };
    item.ok = st.kind === 'shot' ? dbg.shot === st.shot : dbg.side === st.side;
    this.items.push(item); this.lastRecord = now; this._advance(now);
    return item;
  }
  skip(now = 0) {
    if (!this.running) return null;
    const st = this.step;
    const item = { step: st.id, round: this.round, expected: st.kind === 'shot' ? st.shot : st.side, kind: st.kind, shot: null, side: null, missed: true, ok: false };
    this.items.push(item); this.lastRecord = now; this._advance(now); return item;
  }
  tick(now) { if (this.running && now - this.stepStart > this.timeoutMs) return this.skip(now); return null; }
  // confusion[expectedShot][detectedShot | 'none']; sides[expectedSide][detectedSide | 'none']
  confusion() {
    const shots = Object.fromEntries(SHOTS.map((s) => [s, Object.fromEntries([...SHOTS, 'none'].map((t) => [t, 0]))]));
    const sides = { fh: { fh: 0, bh: 0, none: 0 }, bh: { fh: 0, bh: 0, none: 0 } };
    for (const it of this.items) {
      if (it.kind === 'shot') shots[it.expected][it.missed ? 'none' : it.shot]++;
      else sides[it.expected][it.missed ? 'none' : it.side]++;
    }
    return { shots, sides };
  }
  summary() {
    const c = this.confusion();
    const n = (o) => Object.values(o).reduce((a, b) => a + b, 0);
    const shotN = SHOTS.reduce((a, s) => a + n(c.shots[s]), 0), shotOk = SHOTS.reduce((a, s) => a + c.shots[s][s], 0);
    const sideN = n(c.sides.fh) + n(c.sides.bh), sideOk = c.sides.fh.fh + c.sides.bh.bh;
    const miss = this.items.filter((i) => i.missed).length;
    return { shotN, shotOk, shotAcc: shotN ? shotOk / shotN : null, sideN, sideOk, sideAcc: sideN ? sideOk / sideN : null, missed: miss, total: this.items.length };
  }
  toJSON(meta = {}) {
    return { kind: 'racket-lab-accuracy', version: 1, date: new Date().toISOString(), rounds: this.rounds, ...meta, summary: this.summary(), confusion: this.confusion(), items: this.items };
  }
}
export const labelOf = (id) => (SHOT_CN[id] || SIDE_CN[id] || id);
