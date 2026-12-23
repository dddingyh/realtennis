// Remembers the last strokes exactly as they happened (own racket, picture, ball), so that they can be sent along when something feels wrong.
const KEEP = 14, r = (x, k = 0) => (Number.isFinite(x) ? +x.toFixed(k) : null);
export class Recorder {
  constructor() { this.list = []; this.buf = []; this.ev = []; this.last = -1; this.cur = null; }
  /** t real seconds; plan identity key; row = values of this frame */
  frame(t, key, row) { if (t - this.last < 0.030) return; this.last = t; this.buf.push([r(t * 1000), ...row]); while (this.buf.length && this.buf[0][0] < t * 1000 - 2600) this.buf.shift(); if (this.cur && t * 1000 > this.cur.until) this._close(); if (key && key !== this.key) { if (this.cur) this._close(); this.key = key; this.cur = { until: Infinity }; } else if (!key) { this.key = null; if (this.cur && this.cur.until === Infinity) this.cur.until = t * 1000 + 700; } }      // the numbers start again in every rally
  event(t, name, data = {}) { this.ev.push({ t: r(t * 1000), e: name, ...data }); if (this.ev.length > 400) this.ev.shift(); }
  _close() { const b = this.buf.slice(-80); if (b.length > 8) { const t0 = b[0][0]; this.list.push({ t0, rows: b.map((q) => [q[0] - t0, ...q.slice(1)]), ev: this.ev.filter((e) => e.t >= t0 && e.t <= b[b.length - 1][0]).map((e) => ({ ...e, t: e.t - t0 })) }); while (this.list.length > KEEP) this.list.shift(); } this.cur = null; }
  json(meta) { if (this.cur) this._close(); return JSON.stringify({ v: 3, page: 'first-person', cols: ['ms', 'az', 'el', 'dps', 'side', 'state', 'phase', 'viewYaw', 'viewPitch', 'ballX', 'ballY', 'ballZ', 'toContactMs', 'planSide', 'racketX', 'racketY', 'racketZ', 'middle', 'relAz', 'roll', 'shownAz', 'shownEl', 'timeRate'], note: 'ball / racket relative to the eye: x right, y up, z ahead (cm)', ...meta, strokes: this.list }); }
  get count() { return this.list.length; }
}
