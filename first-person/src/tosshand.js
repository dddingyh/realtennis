// The hand that tosses the ball. Ball and hand come from the same path, so they can never come apart: waiting on the open palm, a small dip, up with growing speed, and the ball leaves
// the opened hand exactly at the place, time and speed with which the engine lets it fly. DOM-free (tests/fp_toss.test.mjs). World coordinates, metres; the player looks along -z.
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, lerp = (a, b, t) => a + (b - a) * t, G = 9.81;
export const TOSS = { side: 0.27, y: 1.40, ahead: 0.42, dip: 0.05, dipT: 0.10, follow: 0.12, stay: 0.42, gone: 0.85, palm: 0.043 };
/** me: { pos, hand }, sv: serve state of the engine, k: { raise, releaseY, apexY, releaseFwd }. Result: { ball, held, hand (place of a ball lying in the hand), open 0..1, show } */
export function tossPose(me, sv, time, k, o = TOSS) {
  const R = me.hand === 'L' ? -1 : 1, rest = [me.pos.x - o.side * R, o.y, me.pos.z - o.ahead], rel = [me.pos.x - 0.22 * R, k.releaseY, me.pos.z - k.releaseFwd], v = Math.sqrt(2 * G * (k.apexY - k.releaseY));
  if (sv.stage === 'raise') {
    const t = time - sv.t0, up = k.raise - o.dipT, low = o.y - o.dip; if (t < o.dipT) return { ball: [rest[0], o.y - o.dip * sm(0, o.dipT, t), rest[2]], held: true, open: 0, show: 1 };
    const w = clamp((t - o.dipT) / up, 0, 1), h = k.releaseY - low, p = Math.max(1.2, v * up / h);      // the hand is as fast as the ball when it lets go
    return { ball: [lerp(rest[0], rel[0], sm(0, 1, w)), low + h * Math.pow(w, p), lerp(rest[2], rel[2], sm(0, 1, w))], held: true, open: sm(0.75, 1, w), show: 1 };
  }
  if (sv.stage === 'flight') {
    const t = time - sv.tRel, d = sm(o.stay, o.gone, t); return { ball: null, held: false, hand: [rel[0] - 0.10 * R * d, rel[1] + o.follow * (1 - Math.exp(-v * t / o.follow)) - 1.0 * d, rel[2] + 0.12 * d], open: 1, show: 1 - sm(0.8, 1, d) };
  }
  return { ball: rest, held: true, open: 0, show: 1 };
}
