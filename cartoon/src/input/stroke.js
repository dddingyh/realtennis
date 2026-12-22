// Stroke recognition from the WHOLE swing, not from one instant. DOM-free, used by the phone (default rules) and by the host (personal model).
//
// A phone cannot measure its position (integrating acceleration drifts within a second, and a hard swing clips the sensor), but it knows its
// orientation at every moment, and a tennis stroke is mostly rotation: take-back, racket head drop, forward swing. So the path is described by the
// orientation of the racket on a fixed time grid ending at contact:
//   [heading, elevation, roll] in whole degrees, GRID_N points, GRID_MS apart; heading is relative to contact and mirrored so that the forward swing
//   always turns to + (forehand and backhand look alike; `side` keeps them apart). elevation = racket head above (+) / below (-) the hand,
//   roll = opening of the hitting face (+ = open / upward).
export const GRID_MS = 40, GRID_N = 21;
export const KINDS = { topspin: '上旋', flat: '平击', slice: '切削', lob: '挑高', smash: '高压' };
const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
const DEG = Math.PI / 180;

/** Named properties of a path (all in degrees / ms). */
export function pathFeatures(path) {
  const n = path.length - 1, psi = path.map((p) => p[0]), el = path.map((p) => p[1]), roll = path.map((p) => p[2]);
  let iBack = n; for (let i = n; i >= 0; i--) if (psi[i] < psi[iBack]) iBack = i;                          // farthest point of the take-back
  // racket head: highest point before the forward swing, lowest point between it and contact
  let iHi = 0; for (let i = 0; i <= n; i++) if (el[i] > el[iHi]) iHi = i;
  const from = Math.max(0, n - 10); let iLo = n; for (let i = n; i >= from; i--) if (el[i] < el[iLo]) iLo = i;
  let iTop = n; for (let i = n; i >= from; i--) if (el[i] > el[iTop]) iTop = i;
  // slope of the racket-head path through the hitting zone (last ~80 ms): vertical against horizontal travel
  const k = Math.max(0, n - 2), dEl = el[n] - el[k], dPsi = (psi[n] - psi[k]) * Math.cos(0.5 * (el[n] + el[k]) * DEG);
  const slope = Math.atan2(dEl, Math.abs(dPsi) + 1e-6) / DEG;
  return {
    back: Math.round(psi[n] - psi[iBack]), backMs: (n - iBack) * GRID_MS,                                        // size of the take-back
    high: el[iHi], drop: Math.max(...el.slice(0, iLo + 1)) - el[iLo], low: el[iLo], rise: el[n] - el[iLo], fall: el[iTop] - el[n],  // racket head: drop, climb into / fall onto the ball
    contact: el[n], slope: Math.round(slope), face: roll[n], turn: roll[n] - roll[Math.max(0, n - 3)],
  };
}

/** Default rules. rise / face = instantaneous path elevation and face tilt at contact from the recogniser. */
export function classifyPath(path, { rise = null, face = null } = {}) {
  const f = pathFeatures(path);
  const slope = rise === null ? f.slope : 0.5 * f.slope + 0.5 * rise, fc = face === null ? f.face : face;
  // overhead: racket prepared high, still above the hand at contact, coming down steeply
  if (f.high > 58 && f.contact > 12 && slope < -42) return { shot: 'smash', f, slope, margin: 10 };
  // arm stroke: the racket head hardly tilts, the whole hand travels up / down -> the measured hand path decides
  const tail = path.map((p) => p[1]);
  if (rise !== null && Math.max(...tail) - Math.min(...tail) < 26) {
    if (fc > 13 && rise + 0.3 * fc > 28) return { shot: 'lob', f, slope: rise, arm: true, margin: 5 };
    if (rise < -9 || (rise < -4 && fc > 12)) return { shot: 'slice', f, slope: rise, arm: true, margin: Math.max(1, -7 - rise) };
    if (rise > 8.5) return { shot: 'topspin', f, slope: rise, arm: true, margin: rise - 8.5 };
    return { shot: 'flat', f, slope: rise, arm: true, margin: Math.min(rise + 9, 8.5 - rise) };
  }
  const net = clamp(f.rise - f.fall, -40, 40);                                                                 // + = low to high (racket head drop), - = high to low
  const s = slope + 0.25 * net;
  if ((s > 30 && fc > 13) || s > 56) return { shot: 'lob', f, slope, margin: Math.min(20, Math.abs(s - 30)) };       // scooped up with an open face
  if (s < -10 || (s < -4 && fc > 12)) return { shot: 'slice', f, slope, margin: Math.max(1, -8 - s) };              // high to low
  if (s > 15) return { shot: 'topspin', f, slope, margin: s - 15 };                                                // low to high
  return { shot: 'flat', f, slope, margin: Math.min(s + 10, 15 - s) };
}

// ---------------------------------------------------------------- personal model: the player's own recorded strokes
/** Distance between two paths (deg), aligned at contact; the last 400 ms count most, small shifts in tempo are forgiven (banded DTW). */
export function pathDistance(a, b) {
  const n = a.length, W = 2, INF = 1e9;
  const cost = (i, j) => { const w = i > n - 11 ? 1 : 0.35, p = a[i], q = b[j]; return w * Math.sqrt(0.35 * (p[0] - q[0]) ** 2 + 1.6 * (p[1] - q[1]) ** 2 + 0.5 * (p[2] - q[2]) ** 2); };
  let prev = Array(n + 1).fill(INF); prev[n] = 0;                                                             // from contact backwards
  for (let i = n - 1; i >= 0; i--) {
    const cur = Array(n + 1).fill(INF);
    for (let j = Math.min(n - 1, i + W); j >= Math.max(0, i - W); j--) cur[j] = cost(i, j) + Math.min(prev[j + 1], prev[j] + 3, cur[j + 1] + 3);
    prev = cur;
  }
  let best = INF; for (let j = 0; j <= W; j++) best = Math.min(best, prev[j]);
  return best / n;
}
export class StrokeModel {
  /** samples: [{shot, side, path, rise, face}] recorded by the player */
  constructor(samples = []) { this.samples = samples; }
  get size() { return this.samples.length; }
  /** Shots of this side that have at least 3 recordings. */
  _pool(side, skip) { const c = {}; const s = this.samples.filter((x, i) => i !== skip && x.side === side); for (const x of s) c[x.shot] = (c[x.shot] || 0) + 1; return s.filter((x) => c[x.shot] >= (skip === undefined ? 3 : 2)); }
  classify(side, path, skip) {
    const pool = this._pool(side, skip), by = {};
    for (const x of pool) (by[x.shot] ??= []).push(pathDistance(path, x.path));
    const rank = Object.entries(by).map(([shot, d]) => { d.sort((a, b) => a - b); return [shot, 0.6 * d[0] + 0.4 * (d[1] ?? d[0])]; }).sort((a, b) => a[1] - b[1]);
    if (rank.length < 2) return null;                                                                        // nothing to choose between
    return { shot: rank[0][0], d: rank[0][1], margin: rank[1][1] / (rank[0][1] + 1e-6), known: Object.keys(by) };
  }
  /** Honest self-test: every recording is classified by the others. Returns {rule, own, n, table}. */
  evaluate() {
    let own = 0, rule = 0, n = 0, sideOk = 0; const table = {};
    this.samples.forEach((s, i) => {
      n++; if (s.side === s.wantSide || !s.wantSide) sideOk++;
      const r = classifyPath(s.path, s).shot, o = this.classify(s.side, s.path, i);
      if (r === s.shot) rule++; const got = o ? o.shot : r; if (got === s.shot) own++;
      const t = (table[(s.wantSide || s.side) + ' ' + s.shot] ??= {}); t[got] = (t[got] || 0) + 1;
    });
    return { n, own: n ? own / n : 0, rule: n ? rule / n : 0, side: n ? sideOk / n : 0, table };
  }
  /** Final decision for a live swing: the personal model where it is clear and has proved better than the rules, else the rules. */
  decide(side, path, info = {}) {
    const r = classifyPath(path, info);
    if (this._use === undefined) { const e = this.evaluate(); this._use = e.n >= 9 && e.own >= e.rule - 0.02; }
    if (!this._use) return { ...r, by: 'rule' };
    const o = this.classify(side, path);
    if (!o || o.margin < 1.08 || o.d > 45 || (!o.known.includes(r.shot) && o.d > 22)) return { ...r, by: 'rule' };      // unclear, unlike anything recorded, or a stroke that was never recorded
    return { ...r, shot: o.shot, by: 'own', margin: o.margin };
  }
}

// ---------------------------------------------------------------- storage (this browser only; shared by the lab and the game)
const KEY = 'realtennis.strokes';
export function loadStrokes() { try { const s = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(s) ? s.filter((x) => x && Array.isArray(x.path) && x.path.length === GRID_N) : []; } catch (e) { return []; } }
export function saveStrokes(samples) { try { if (samples && samples.length) localStorage.setItem(KEY, JSON.stringify(samples)); else localStorage.removeItem(KEY); } catch (e) { /* private mode */ } }

// ---------------------------------------------------------------- form: how complete was the swing? (take-back -> racket head drop -> through the ball)
const ramp = (x, a, b) => clamp((x - a) / (b - a), 0, 1);
/** {score 0..1, tip}: tip names the part that was missing most (null when everything was there). */
export function strokeForm(path, shot) {
  if (!path) return { score: 0.6, tip: null };
  const f = pathFeatures(path), back = ramp(f.back, 30, 85), parts = [[0.4, back, '拉拍再大一点']];
  if (shot === 'slice') parts.push([0.35, ramp(f.fall, 8, 32), '拍子先举高，再往下切'], [0.25, ramp(-f.slope, 2, 14), '从上往下切得更明显']);
  else if (shot === 'smash') parts.push([0.4, ramp(f.high, 30, 62), '先把拍子举过头顶'], [0.2, ramp(-f.slope, 10, 45), '往下扣']);
  else if (shot === 'flat') { parts[0][0] = 0.5; parts.push([0.4, ramp(f.drop, 12, 34), '拍头先放低一点'], [0.1, ramp(Math.abs(f.slope), 45, 20), '平着往前打穿']); }
  else parts.push([0.35, ramp(f.drop, 10, 45), '拍头先下沉'], [0.25, ramp(f.rise, 4, 24), '从下往上刷']);
  const score = parts.reduce((a, p) => a + p[0] * p[1], 0), worst = parts.map((p) => [p[0] * (1 - p[1]), p[2]]).sort((a, b) => b[0] - a[0])[0];
  return { score, tip: worst[0] > 0.12 ? worst[1] : null };
}
