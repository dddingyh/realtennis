// First-person control. Everything here answers one question: where does the player's own racket point right now?
//   live(now) -> { q:[x,y,z,w], speed } or null.   Frame: x right, y up, forward = -z; q turns racket space (x across the face, y grip -> tip, z out of the strings) into it.
// Desktop: the mouse carries the racket around the body, a quick flick is the stroke (its direction decides forehand / backhand, its slope the spin).
//          With the keys alone the racket is moved for the player: back when the ball comes, through when a key is pressed.
// Phone:   the fused orientation stream ({t:'pose'}) turns the racket one to one.
import { qmul, qrot, qyaw, qnormalize, headingOf } from '../../cartoon/src/racketlab/racketmath.js';

export const FP_HELP = [
  { keys: '鼠标', text: '左右移动 = 把球拍带到身体两侧，快速甩过去 = 挥拍' },
  { keys: '→ / D', text: '右侧击球（右手持拍 = 正手）' }, { keys: '← / A', text: '左侧击球（反手）' },
  { keys: 'Shift', text: '同时按住 = 切削' }, { keys: '↓ / S', text: '同时按住 = 挑高' }, { keys: 'W / ↑', text: '上网 / 回底线' }, { keys: '空格', text: '发球 / 高压' }, { keys: 'Esc / P', text: '暂停' },
];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), D = Math.PI / 180;
/** Racket orientation from heading (rad, + = right), elevation and roll of the face. The face looks across the body's turn, as in a real stroke. */
export function qFrom(az, el, roll = null) {
  if (roll === null) { const u = clamp((Math.abs(az) - 0.25) / 0.95, 0, 1); roll = (az < 0 ? 1 : -1) * 0.95 * (1 - u * u * (3 - 2 * u)); }      // in front of the body the face is turned toward the eyes, beside it toward the net
  const qx = (a) => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)], qy = (a) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)];
  return qmul(qmul(qyaw(-az), qx(el - Math.PI / 2)), qy(Math.PI / 2 + roll));
}

/** Racket orientation from the phone. The heading has no absolute reference: it starts where the phone points, and slowly settles while it is held still. */
export class PhoneRacket {
  constructor() { this.q = null; this.fix = null; this.at = -1e9; this.last = null; }
  recenter() { this.fix = null; }
  add(m, now) {
    const q = qnormalize(m.q), h = headingOf(q), w = Math.hypot(...(m.w || [0, 0, 0])), dt = clamp((now - this.at) / 1000, 0, 0.1); this.at = now;
    if (this.fix === null && h !== null) this.fix = h;
    if (h !== null && this.fix !== null) { const e = Math.atan2(Math.sin(h - this.fix), Math.cos(h - this.fix)); if (w < 45 && Math.abs(e) < 0.7) this.fix += e * (1 - Math.exp(-0.35 * dt)); }
    this.q = qmul(qyaw(this.fix || 0), q);
  }
  live(now) { return !this.q || now - this.at > 600 ? null : { q: this.q, axis: qrot(this.q, [0, 1, 0]) }; }
}

const FLICK = 1.7, FLICK_FULL = 6.5;            // screen widths per second: slowest stroke, full power
export function attachFirstPerson(sim, i, { onPause } = {}) {
  const m = { x: 0.62, y: 0.62, vx: 0, vy: 0, t: 0, from: 0.62, run: 0, fired: -9, used: false }, held = new Set(), hand = () => sim.P ? sim.P[i].hand : 'R', now = () => performance.now() / 1000; let kick = null;
  const sideOf = (right) => (right === (hand() === 'R') ? 'fh' : 'bh'), serving = () => sim.phase === 'serving' || sim.phase === 'serve-prep';
  const hit = (o) => sim.swing(i, { ageMs: 0, source: 'keyboard', ...o });
  const shot = () => (held.has('ShiftLeft') || held.has('ShiftRight') ? 'slice' : held.has('ArrowDown') || held.has('KeyS') ? 'lob' : 'topspin');
  const key = (e) => {
    if (e.type === 'keyup') { held.delete(e.code); return; } if (e.repeat) { if (/^(Arrow|Space)/.test(e.code)) e.preventDefault(); return; } held.add(e.code); const c = e.code;
    if (c === 'ArrowLeft' || c === 'KeyA' || c === 'ArrowRight' || c === 'KeyD') { const right = c === 'ArrowRight' || c === 'KeyD'; hit({ shot: shot(), power: 0.72, side: serving() ? undefined : sideOf(right) }); kick = { right, t: now() }; e.preventDefault(); }
    else if (c === 'Space') { hit({ shot: 'flat', power: 0.8 }); e.preventDefault(); } else if (c === 'KeyW' || c === 'ArrowUp') { sim.toggleNet(i); e.preventDefault(); } else if (c === 'Escape' || c === 'KeyP') { if (onPause) onPause(); else sim.pause(!sim.paused); }
  };
  const move = (e) => {
    if (e.pointerType === 'touch') return; const x = e.clientX / innerWidth, y = e.clientY / innerWidth, t = now(), dt = Math.max(0.002, Math.min(0.08, t - m.t)), k = 1 - Math.exp(-dt / 0.018), vx = (x - m.x) / dt, vy = (y - m.y) / dt; m.used = true;
    if (Math.sign(vx) !== Math.sign(m.vx) || t - m.t > 0.08) m.from = m.x; m.vx += (vx - m.vx) * k; m.vy += (vy - m.vy) * k; m.x = x; m.y = y; m.t = t;
    const s = Math.abs(m.vx); if (s < FLICK || Math.abs(x - m.from) < 0.09 || t - m.fired < 0.4 || sim.paused) return;
    const side = sideOf(m.vx < 0), pl = sim.P && sim.P[i].plan;                 // the racket travels right to left = stroke from the right side
    if (!serving() && pl && !pl.swing && pl.kind !== 'smash' && pl.side !== side && pl.tContact - sim.time > 0.22) return;      // a quick take-back, not the stroke
    m.fired = t; const slope = -m.vy / s; hit({ shot: held.has('ArrowDown') || held.has('KeyS') ? 'lob' : slope < -0.35 || held.has('ShiftLeft') ? 'slice' : slope > 0.12 ? 'topspin' : 'flat', power: clamp(0.45 + 0.55 * (s - FLICK) / (FLICK_FULL - FLICK), 0.45, 1), side: serving() ? undefined : side });
  };
  const down = (e) => { if (e.pointerType !== 'touch' && serving() && !e.target.closest('button, .chip')) hit({ shot: 'flat', power: 0.8 }); };
  addEventListener('keydown', key); addEventListener('keyup', key); addEventListener('pointermove', move); addEventListener('pointerdown', down); const blur = () => held.clear(); addEventListener('blur', blur);
  const detach = () => { removeEventListener('keydown', key); removeEventListener('keyup', key); removeEventListener('pointermove', move); removeEventListener('pointerdown', down); removeEventListener('blur', blur); };
  // keys only: a simple arm that prepares and swings by itself
  const arm = { az: 0.35, el: 0.95, t: now() };
  const auto = () => {
    const t = now(), dt = Math.min(0.05, t - arm.t); arm.t = t; const P = sim.P[i], pl = P.plan, tc = pl ? (pl.tContact - sim.time) / sim.timeScale : 9, R = P.hand === 'R' ? 1 : -1; let az = 0.35 * R, el = 0.95, k = 7;
    if (kick && t - kick.t < 0.62) { const u = t - kick.t, s = kick.right ? 1 : -1; if (u < 0.40) { az = -1.35 * s; el = 0.15 + 0.85 * clamp((u - 0.10) / 0.24, 0, 1); k = 13; } else k = 6; }
    else if (pl && !pl.swing && tc < 1.25) { const s = (pl.side === 'fh' ? 1 : -1) * R; az = pl.kind === 'smash' ? 0.7 * R : 1.45 * s; el = pl.kind === 'smash' ? 1.25 : tc > 0.22 ? 0.72 : 0.12; k = 6; }
    const f = 1 - Math.exp(-k * dt); arm.az += (az - arm.az) * f; arm.el += (el - arm.el) * f; return { q: qFrom(arm.az, arm.el) };
  };
  detach.live = () => { if (!m.used) return auto(); return { q: qFrom(clamp((m.x - 0.5) * 250, -125, 125) * D, clamp((0.36 - m.y) * 190, -30, 75) * D) }; };
  detach.usesMouse = () => m.used; return detach;
}
