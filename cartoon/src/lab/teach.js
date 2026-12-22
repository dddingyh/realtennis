// "Teach it my strokes": the player performs each stroke a few times; the recordings become the personal model (input/stroke.js). DOM-free.
import { pathFeatures } from '../input/stroke.js';
export const LESSONS = [
  { shot: 'topspin', side: 'fh', name: '正手上旋', how: '拉拍 → 拍头下沉 → 从下往上刷' },
  { shot: 'flat', side: 'fh', name: '正手平击', how: '拉拍 → 平平地往前打穿' },
  { shot: 'slice', side: 'fh', name: '正手切削', how: '拍子举高 → 从上往下切' },
  { shot: 'topspin', side: 'bh', name: '反手上旋', how: '往左后方拉拍 → 拍头下沉 → 往上刷' },
  { shot: 'slice', side: 'bh', name: '反手切削', how: '左肩上方举高 → 从上往下切' },
  { shot: 'lob', side: 'fh', name: '正手挑高', how: '拍头放低、拍面朝上 → 往上捞' },
  { shot: 'smash', side: 'fh', name: '高压', how: '举过头顶 → 往下扣' },
];
const QUIET = 0.75;                       // s without a further movement: the stroke is over
export class Teach {
  constructor(times = 4) { this.times = times; this.active = false; this.samples = []; }
  start() { this.active = true; this.i = 0; this.k = 0; this.samples = []; this.best = null; this.since = 0; this.last = null; this.hold = 0; }
  stop() { this.active = false; this.best = null; }
  get lesson() { return this.active ? LESSONS[this.i] : null; }
  /** Next stroke type without recording this one (e.g. the player does not use it). */
  skip() { if (!this.active) return; this.samples = this.samples.filter((s) => !(s.shot === this.lesson.shot && s.wantSide === this.lesson.side)); this._next(); }
  undo() { if (this.active && this.k > 0) { this.samples.pop(); this.k--; this.last = null; } }
  onSwing(m) { if (!this.active || !m.path || this.hold > 0) return; if (!this.best || m.supersede || (m.speedDps || 0) >= (this.best.speedDps || 0)) this.best = m; this.since = 0; }
  _next() { this.i++; this.k = 0; this.best = null; if (this.i >= LESSONS.length) this.active = false; }
  /** Returns a recording when one has just been completed. */
  tick(dt) {
    if (!this.active) return null;
    if (this.hold > 0) this.hold -= dt;
    if (!this.best) return null;
    this.since += dt; if (this.since < QUIET) return null;
    const m = this.best, L = this.lesson; this.best = null; this.hold = 0.35;
    const s = { shot: L.shot, wantSide: L.side, side: m.side, path: m.path, rise: m.rise ?? null, face: m.face ?? null, dps: Math.round(m.speedDps || 0), grip: m.grip || null, got: m.overhead ? 'smash' : m.shot };
    this.samples.push(s); this.last = s; this.k++;
    if (this.k >= this.times) this._next();
    return s;
  }
}
/** One line about what the swing did. */
export function describe(path) {
  const f = pathFeatures(path);
  return `拉拍 ${Math.max(0, f.back)}° · 拍头下沉 ${Math.max(0, f.drop)}° · ${f.rise >= f.fall ? `向上 ${f.rise}°` : `向下 ${f.fall}°`}`;
}
export const packPath = (p) => p.map((q) => q.join(',')).join(';');

/** Racket head path seen from the player's side and from above (drawn from the orientation, the phone cannot measure its position). */
export function drawPath(cv, path, { side = 'fh', title = '' } = {}) {
  const g = cv.getContext('2d'), W = cv.width, H = cv.height, D = Math.PI / 180, n = path.length - 1; g.fillStyle = '#0c1117'; g.fillRect(0, 0, W, H);
  const f = pathFeatures(path); let lo = n; for (let i = n; i >= Math.max(0, n - 10); i--) if (path[i][1] < path[lo][1]) lo = i; let bk = lo; for (let i = lo; i >= 0; i--) if (path[i][0] < path[bk][0]) bk = i;
  const m = side === 'bh' ? -1 : 1, P = path.map(([h, e]) => { const a = (h - 72) * D, arm = (h * 0.55 - 40) * D, l = [Math.cos(e * D) * Math.sin(-a), Math.cos(e * D) * Math.cos(a), Math.sin(e * D)]; return { r: m * (0.42 * Math.sin(-arm) + 0.6 * l[0]), f: 0.42 * Math.cos(arm) + 0.6 * l[1], u: 0.25 * l[2] + 0.6 * l[2] }; });
  const half = W / 2, pad = 34, ext = (k) => { const v = P.map((p) => p[k]); return [Math.min(...v), Math.max(...v)]; }, R = ext('r'), F = ext('f'), U = ext('u'), mid = (e) => (e[0] + e[1]) / 2;
  const S = Math.min((half - 2 * pad) / Math.max(0.6, R[1] - R[0], F[1] - F[0]), (H - 2 * pad) / Math.max(0.6, U[1] - U[0], F[1] - F[0]));
  const view = (x0, X, Y, label, a, b) => {
    g.fillStyle = '#8b99a8'; g.font = '20px system-ui'; g.fillText(label, x0 + 8, 22); g.fillText(a, x0 + 8, H - 8); g.fillText(b, x0 + half - g.measureText(b).width - 8, H - 8); g.lineCap = 'round';
    for (let i = 1; i <= n; i++) { g.strokeStyle = i <= bk ? '#5b7fa6' : i <= lo ? '#ffc857' : '#66d98a'; g.lineWidth = 3 + 5 * (i / n); g.beginPath(); g.moveTo(X(P[i - 1]), Y(P[i - 1])); g.lineTo(X(P[i]), Y(P[i])); g.stroke(); }
    g.fillStyle = '#fff'; g.beginPath(); g.arc(X(P[n]), Y(P[n]), 9, 0, 7); g.fill(); };
  const cy = H / 2; view(0, (p) => half * 0.5 + (p.f - mid(F)) * S, (p) => cy - (p.u - mid(U)) * S, '侧面看', '后', '前 →'); view(half, (p) => half * 1.5 + (p.r - mid(R)) * S, (p) => cy - (p.f - mid(F)) * S, '俯视（上=前）', '左', '右');
  g.strokeStyle = '#2a3644'; g.lineWidth = 1; g.beginPath(); g.moveTo(half, 4); g.lineTo(half, H - 4); g.stroke(); if (title) { g.fillStyle = '#e6edf3'; g.font = 'bold 12px system-ui'; g.fillText(title, half - g.measureText(title).width / 2, 13); }
  return f;
}
