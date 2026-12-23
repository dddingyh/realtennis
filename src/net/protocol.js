// Protocol helpers shared by host and controller (pure functions, Node-testable).
import { SHOT_TYPES, SIDES, PROTOCOL_VERSION } from '../config.js';

export { PROTOCOL_VERSION };
// 31 unambiguous characters (no 0 O 1 I L). 31^6 ~ 8.9e8 codes.
export const ROOM_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LEN = 6;

export function makeRoomCode(rand = Math.random) {
  let s = '';
  for (let i = 0; i < ROOM_CODE_LEN; i++) s += ROOM_ALPHABET[Math.floor(rand() * ROOM_ALPHABET.length) % ROOM_ALPHABET.length];
  return s;
}
// Accepts user input / URL parameter; maps look-alikes (O->0 is not valid either, so just uppercase + strip).
export function normalizeRoomCode(s) {
  const c = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (c.length !== ROOM_CODE_LEN) return null;
  for (const ch of c) if (!ROOM_ALPHABET.includes(ch)) return null;
  return c;
}

const ZONES = ['base', 'net', 'toNet', 'toBase'];
const FB_TIMINGS = ['early', 'perfect', 'late', 'wide', 'whiff'];
const FB_SHOTS = ['flat', 'topspin', 'slice', 'lob', 'volley', 'smash', 'serve'];
const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
const num = (x, d = 0) => (Number.isFinite(x) ? x : d);
const optNum = (x, lo, hi) => (Number.isFinite(x) ? clamp(x, lo, hi) : undefined);

// Validate + normalize an incoming message from the untrusted other end. Returns null if unusable.
export function sanitize(m) {
  if (!m || typeof m !== 'object' || typeof m.t !== 'string') return null;
  switch (m.t) {
    case 'hello': return { t: 'hello', v: num(m.v, 1), hand: m.hand === 'L' ? 'L' : 'R', ua: String(m.ua || '').slice(0, 200), calibrated: !!m.calibrated };
    case 'tilt': return { t: 'tilt', x: clamp(num(m.x), -1, 1), z: clamp(num(m.z), -1, 1), ts: num(m.ts) };
    case 'swing':
      if (!SHOT_TYPES.includes(m.shot)) return null;
      return { t: 'swing', shot: m.shot, side: SIDES.includes(m.side) ? m.side : 'auto', power: clamp(num(m.power, 0.5), 0, 1),
        conf: clamp(num(m.conf, 1), 0, 1), ts: num(m.ts), feat: m.feat && typeof m.feat === 'object' ? m.feat : undefined,
        // analog fields (DESIGN.md 6.2); absent / non-numeric -> undefined so old controllers still work
        aimX: optNum(m.aimX, -1, 1), lift: optNum(m.lift, 0, 1), spin: optNum(m.spin, -1, 1), exec: optNum(m.exec, 0, 1),
        speedDps: optNum(m.speedDps, 0, 5000), supersede: m.supersede === true ? true : undefined, prep: m.prep === true ? true : undefined, ref: optNum(m.ref, 0, 5000),
        // headings in the phone's own yaw frame (deg) + path / face elevation: swing direction and lab diagnostics
        rise: optNum(m.rise, -90, 90), face: optNum(m.face, -90, 90), head: optNum(m.head, -720, 720), headA: optNum(m.headA, -720, 720), headE: optNum(m.headE, -720, 720), vdir: optNum(m.vdir, -720, 720), epoch: optNum(m.epoch, 0, 1e6), rev: optNum(m.rev, 0, 1e6),      // rev: recogniser revision of the phone page (a cached old page has none)
        grip: Array.isArray(m.grip) && m.grip.length === 3 && m.grip.every(Number.isFinite) ? m.grip.map((x) => clamp(x, -1, 1)) : undefined,
        overhead: m.overhead === true ? true : undefined,
        path: Array.isArray(m.path) && m.path.length <= 40 && m.path.every((p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite)) ? m.path.map((p) => p.map((x) => clamp(Math.round(x), -720, 720))) : undefined };
    case 'swingpre': return { t: 'swingpre', ts: num(m.ts) };      // the beginning of a swing (~100 ms before its peak)
    case 'swingrej': return { t: 'swingrej', ts: num(m.ts), speedDps: clamp(num(m.speedDps), 0, 20000), why: ['weak', 'busy', 'shake'].includes(m.why) ? m.why : '' };   // a movement that was NOT taken for a swing (diagnostics)
    case 'btn': {
      const ids = ['serve', 'pause', 'resume', 'shotOverride', 'net', 'toss', 'recenter'];   // toss = serve lift / 抛球 tap; recenter = 重置方向 (racket lab)   // 'net' = arcade one-button net rush (value true|false|'toggle')
      if (!ids.includes(m.id)) return null;
      if (m.id === 'net') return { t: 'btn', id: 'net', value: m.value === true || m.value === false ? m.value : 'toggle' };
      return { t: 'btn', id: m.id, value: m.value };
    }
    case 'pose': {      // racket lab: fused phone orientation, ~60 Hz on the unreliable channel
      const v3 = (a, lim) => (Array.isArray(a) && a.length === 3 && a.every(Number.isFinite) ? a.map((x) => clamp(x, -lim, lim)) : null);
      if (!Array.isArray(m.q) || m.q.length !== 4 || !m.q.every(Number.isFinite)) return null;
      return { t: 'pose', q: m.q.map((x) => clamp(x, -1, 1)), w: v3(m.w, 20000) || [0, 0, 0], a: v3(m.a, 400) || [0, 0, 0], ts: num(m.ts) };
    }
    case 'swingdbg': {  // racket lab: diagnostics of every detected swing
      const str = (x, n = 12) => (typeof x === 'string' ? x.slice(0, n) : '');
      return { t: 'swingdbg', shot: str(m.shot), rawShot: str(m.rawShot), side: SIDES.includes(m.side) ? m.side : '', power: clamp(num(m.power), 0, 1), conf: clamp(num(m.conf), 0, 1),
        speedDps: clamp(num(m.speedDps), 0, 20000), rise: optNum(m.rise, -180, 180), face: optNum(m.face, -180, 180), emitDelayMs: optNum(m.emitDelayMs, 0, 5000),
        unsure: !!m.unsure, ts: num(m.ts), seq: num(m.seq) };
    }
    case 'mode': return { t: 'mode', pose: !!m.pose, game: !!m.game };      // game: the first-person game wants the orientation, not the lab
    case 'ping': return { t: 'ping', id: num(m.id), ts: num(m.ts) };
    case 'pong': return { t: 'pong', id: num(m.id), ts: num(m.ts), phoneTs: m.phoneTs === undefined ? undefined : num(m.phoneTs), hostTs: m.hostTs === undefined ? undefined : num(m.hostTs) };
    case 'welcome': return { t: 'welcome', v: num(m.v, 1), player: num(m.player, 0) };
    case 'state': return { t: 'state', phase: String(m.phase || ''), pointText: String(m.pointText || ''), server: num(m.server, 0), youServe: !!m.youServe,
      // arcade additions (optional; the pixel controller ignores them)
      zone: ZONES.includes(m.zone) ? m.zone : '', tossUp: !!m.tossUp, canServe: !!m.canServe, paused: !!m.paused };
    case 'fb': // arcade swing feedback (host -> phone), one per human hit / whiff
      return { t: 'fb', timing: FB_TIMINGS.includes(m.timing) ? m.timing : '', timingMs: clamp(num(m.timingMs), -2000, 2000),
        shot: FB_SHOTS.includes(m.shot) ? m.shot : '', quality: clamp(num(m.quality, 0.5), 0, 1), dir: clamp(num(m.dir), -1, 1),
        side: SIDES.includes(m.side) ? m.side : '', serve: !!m.serve, mishit: typeof m.mishit === 'string' ? m.mishit.slice(0, 24) : '',
        speedKmh: optNum(m.speedKmh, 0, 400), form: optNum(m.form, 0, 100), tip: typeof m.tip === 'string' ? m.tip.slice(0, 24) : undefined };
    case 'haptic': return { t: 'haptic', pattern: Array.isArray(m.pattern) ? m.pattern.slice(0, 12).map((x) => clamp(num(x), 0, 1000)) : [] };
    default: return null;
  }
}

// Round-trip clock estimator. A side sends {t:'ping', id, ts: localNow}; the peer answers with its own clock
// (phoneTs / hostTs). offset = remoteClock - localClock, taken from the lowest-RTT recent sample.
export class ClockSync {
  constructor(keep = 8) { this.samples = []; this.keep = keep; this.rtt = null; this.offset = null; }
  addSample(sentLocal, recvLocal, remoteClock) {
    const rtt = recvLocal - sentLocal;
    if (!(rtt >= 0) || rtt > 5000) return;
    this.samples.push({ rtt, offset: remoteClock - (sentLocal + rtt / 2) });
    if (this.samples.length > this.keep) this.samples.shift();
    const sorted = this.samples.slice().sort((a, b) => a.rtt - b.rtt);
    const best = sorted.slice(0, Math.max(1, Math.ceil(sorted.length / 3)));
    this.offset = best.reduce((a, s) => a + s.offset, 0) / best.length;
    this.rtt = sorted[Math.floor((sorted.length - 1) / 2)].rtt;   // median RTT for display
  }
  get ready() { return this.offset !== null; }
  // remote timestamp -> local timeline
  toLocal(remoteTs) { return remoteTs - (this.offset || 0); }
  // age (ms) of an event stamped on the remote clock, evaluated at localNow. Falls back to rtt/2 when unsynced or implausible.
  ageOf(remoteTs, localNow, fallback = 30) {
    const oneWay = this.rtt !== null ? this.rtt / 2 : fallback;
    if (this.offset === null || !Number.isFinite(remoteTs)) return clamp(oneWay, 0, 400);
    const age = localNow - this.toLocal(remoteTs);
    if (age < -20 || age > 1500) return clamp(oneWay, 0, 400);
    return clamp(age, 0, 400);
  }
}

export function ewma(prev, x, a = 0.2) { return prev === null || prev === undefined ? x : prev + (x - prev) * a; }
