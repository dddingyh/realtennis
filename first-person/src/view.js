// First-person picture: calm eyes, the player's own arms and a detailed racket.
//
// Between the balls the racket follows the player's own movement one to one. When a ball comes, that movement drives a real stroke: turning to the side is the take-back,
// the swing runs drop -> contact -> finish over the shoulder in time with the engine, and the strings meet the ball exactly.
import * as THREE from 'three';
import { createCharacter } from '../../cartoon/src/view/real/athlete.js';
import { qrot } from '../../cartoon/src/racketlab/racketmath.js';
import { buildRacket, RACKET } from './racket.js';
import { FP_KEYS } from './strokes.js';
import { FP } from './tuning.js';

const D = Math.PI / 180, V = THREE.Vector3, clamp = (x, a, b) => Math.max(a, Math.min(b, x)), sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), REACH = 1.10, UP = new THREE.Vector3(0, 1, 0);
const LOOK = { id: 'self', body: 'm1', skin: '#dba67f', hair: '#4a3222', shirt: '#f2f4f7', trim: '#1b2a49', shorts: '#1b2a49', shoes: '#ffffff', accent: '#f2f4f7', racket: '#111111' };

/** Sleeve: from the upper arm to the player's own shoulder under the camera, so that the arm always belongs to somebody. Unit length along +y, hem at 0. */
function sleeve() {
  const rings = 26, seg = 30, P = [], I = []; for (let i = 0; i <= rings; i++) { const t = i / rings, r = 0.0585 + 0.016 * t - 0.004 * Math.exp(-t * 26); for (let j = 0; j <= seg; j++) { const a = j / seg * Math.PI * 2, f = 1 + 0.035 * Math.sin(a * 3 + t * 7) * Math.sin(t * 9 + a) + 0.03 * Math.sin(a * 2 - t * 15); P.push(Math.cos(a) * r * f, t, Math.sin(a) * r * f); if (i < rings && j < seg) { const k = i * (seg + 1) + j; I.push(k, k + seg + 1, k + 1, k + 1, k + seg + 1, k + seg + 2); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); const G = new THREE.Group(), m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: LOOK.shirt, roughness: 0.92, side: THREE.DoubleSide })), rim = new THREE.Mesh(new THREE.TorusGeometry(0.0555, 0.0034, 8, 36).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: LOOK.trim, roughness: 0.9 })), dark = new THREE.Mesh(new THREE.CircleGeometry(0.054, 30).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#4a4f58', side: THREE.DoubleSide })); dark.position.y = 0.012; m.castShadow = true; m.frustumCulled = rim.frustumCulled = dark.frustumCulled = false; G.add(m, rim, dark); G.body = m; return G;
}

export class FirstPersonView {
  constructor(camera, scene) {
    this.cam = camera; this.scene = scene; this.kit = buildRacket(); this.kit.group.scale.setScalar(FP.scale); this.arms = createCharacter(LOOK, { arms: true, keys: FP_KEYS, racket: this.kit.group, sweet: RACKET.sweet * FP.scale }); scene.add(this.arms.object3d); this.ready = this.arms.ready; this.sleeves = { R: sleeve(), L: sleeve() }; scene.add(this.sleeves.R, this.sleeves.L); this.a = new V(); this.b = new V(); this.d = new V();
    this.eye = new V(0, FP.eye, 12.2); this.body = new V(); this.sweet = new V(); this.yaw = 0; this.pitch = -0.04; this.fresh = true; this.aspect = 16 / 9; this.az = 0.3; this.back = 0; this.over = 0; this.throat = 1; this.liveW = 1; this.shake_ = 0; this.t = 0; this.hit = null; this.stringT = 9; this.C = new V(); this.debug = {}; this.q = new THREE.Quaternion();
  }
  snap() { this.fresh = true; }
  shake(a) { this.shake_ = Math.max(this.shake_, a); }
  onHit(pos, power) { this.hit = { t: 0, pos: new V(pos.x, pos.y, pos.z) }; this.power = power; this.stringT = 0; }
  /** hand that holds the ball before the toss (world) */
  toss(out) { this.arms.anchor('toss', out); out.y += this.off || 0; return out; }

  /** live = { q } of the input layer or null, me / opp / ball = engine state, plan = the engine's internal plan, serving = stage of the own serve or null */
  update(dt, { live, me, opp, ball, plan, time, ts, serving }) {
    this.t += dt; if (this.hit && (this.hit.t += dt) > 0.6) this.hit = null; const R = me.hand === 'L' ? -1 : 1, an = me.anim || { name: 'ready' };
    this._camera(dt, me, opp, ball, serving, plan, time, ts);
    // ---- the player's own racket: heading (rad, + = right) and direction in body space
    let axis = null, n = null; if (live) { const a = qrot(live.q, [0, 1, 0]), z = qrot(live.q, [0, 0, 1]); axis = [-a[0], a[1], -a[2]]; n = [-z[0], z[1], -z[2]]; if (n[2] < 0) n = n.map((x) => -x); const hz = Math.hypot(a[0], a[2]); if (hz > 0.22) this.az = clamp(this.az + wrap(Math.atan2(a[0], -a[2]) - this.az) * sm(0.22, 0.5, hz), -2.9, 2.9); }
    // ---- take-back: led by the player, a part of it happens by itself
    const pl = plan && !plan.resolved && !serving ? plan : null, s = pl ? (pl.kind === 'smash' ? 1 : pl.side === 'fh' ? 1 : -1) * R : 0, tc = pl ? (pl.tContact - time) / ts : 9, own = pl ? clamp(this.az * s / (FP.takeBack * D), -1, 1) : 0, auto = FP.autoBack * sm(1.05, 0.50, tc) + (1 - FP.autoBack) * sm(0.42, 0.20, tc);
    const back = pl ? Math.max(own, auto) : 0; this.back += (back - this.back) * (1 - Math.exp(-(back > this.back ? 11 : 6) * dt)); const wrong = pl && own < -0.55 && tc > 0.25;
    const lw = pl ? (wrong ? 0.8 : FP.lead + (1 - FP.lead) * sm(0.85, 1.25, tc)) : 1; this.liveW += (lw - this.liveW) * (1 - Math.exp(-9 * dt)); const free = an.name === 'swing' || serving || (pl && this.back > 0.55) ? 0 : pl && pl.side === 'bh' && this.back > 0.3 ? 0 : 1; this.throat += (free - this.throat) * (1 - Math.exp(-10 * dt));
    // ---- where the strings have to be: the planned contact, then the ball itself
    const C = this.C, tHit = pl && pl.swing ? ((pl.tHit ?? pl.tContact) - time) / ts : 9; let has = false; if (this.hit) { C.copy(this.hit.pos); has = true; } else if (serving === 'flight' && ball) { C.set(ball.pos.x, Math.min(ball.pos.y, 2.9), ball.pos.z); has = true; } else if (pl) { C.set(pl.P.x, pl.P.y, pl.P.z); if (tHit < 0.03 && ball) C.set(ball.pos.x, ball.pos.y, ball.pos.z); has = true; }
    const B = this.body, off = this.off = this.eye.y - 1.73 - FP.drop * (1 - this.over) + 0.06 * this.over; B.set(this.eye.x, 0, this.eye.z + FP.behind);
    if (has && (an.name === 'swing' || an.name === 'serve' || this.hit)) {      // step into balls that are out of reach (the arms move, the eyes stay)
      const w = this.hit ? 1 - sm(0.06, 0.35, this.hit.t) : sm(0.16, 0.0, Math.max(0, tHit)), hs = (an.name === 'serve' || an.shot === 'smash' ? 1 : an.side === 'bh' ? -1 : 1) * R, dx = C.x - (B.x + hs * 0.17), dy = C.y - off - 1.42, dz = C.z - (B.z - 0.10), d = Math.hypot(dx, dy, dz), e = Math.max(0, d - REACH) / d * w; B.x += dx * e; B.z += dz * e; this.offY = dy > 0 ? dy * e : 0;
    } else this.offY = 0;
    const sideS = an.side === 'bh' || (!an.side && pl && pl.side === 'bh') ? -1 : 1, smash = an.shot === 'smash' || (pl && pl.kind === 'smash'), hs = (serving || an.name === 'serve' || smash ? 1 : sideS) * R, block = pl && pl.swing && pl.swing.wrong;
    const ps = { hand: me.hand, pos: { x: B.x, z: B.z }, vel: { x: 0, z: 0 }, y: 0, plan: pl, anim: { ...an, name: ['swing', 'toss', 'serve'].includes(an.name) ? an.name : an.name === 'celebrate' || an.name === 'dejected' ? 'ready' : 'ready', shot: block ? 'volley' : an.shot, nextSide: pl ? pl.side : null, face: { x: 0, z: -1 }, dir: { x: 0, z: -1 }, gait: 0, accel: 0, contact: has ? { lat: hs * (C.x - B.x), fwd: B.z - C.z, h: C.y - off - this.offY } : null } };
    if (this.arms.near) this.arms.near.value = 0.20 + 0.06 * this.over;
    this.arms.update(ps, dt, { ballPos: ball ? ball.pos : null, live: axis ? { axis, n } : null, liveW: this.liveW, back: this.back, throat: this.throat }); this.arms.object3d.position.y = off + this.offY;
    for (const n of ['R', 'L']) {
      const g = this.sleeves[n], x = n === 'R' ? 1 : -1, E = this.arms.joint(`lowerarm01.${n}`, this.a), U = this.arms.joint(`upperarm01.${n}`, this.b), S = this.d.set(this.eye.x + x * (0.20 + 0.03 * this.over), this.eye.y - 0.40 + 0.06 * this.over, this.eye.z + 0.10); U.lerp(E, 0.62); S.sub(U); const l = S.length(); g.position.copy(U); g.quaternion.setFromUnitVectors(UP, S.multiplyScalar(1 / l)); g.body.scale.y = l; }
    // ---- strings vibrate after the hit
    this.stringT += dt; const st = this.stringT; this.kit.bed.position.z = st < 0.3 ? 0.0032 * Math.exp(-st / 0.06) * Math.sin(st * 420) : 0;
    this.kit.group.updateWorldMatrix(true, false); this.sweet.set(0, RACKET.sweet, 0).applyMatrix4(this.kit.group.matrixWorld); this.debug = { az: this.az / D, back: this.back, ph: an.phase || 0, name: an.name };
  }

  _camera(dt, me, opp, ball, serving, plan, time, ts) {
    const e = this.eye, inPlay = ball && ball.visible !== false && !ball.attach && (ball.inPlay || serving === 'flight'), over = serving || (plan && plan.kind === 'smash') ? 1 : 0; this.over += (over - this.over) * (1 - Math.exp(-3.5 * dt)); const ez = me.pos.z - FP.ahead + (FP.ahead - FP.aheadUp) * this.over;
    if (this.fresh) { this.foot = me.pos.x; this.lean = this.leanZ = 0; this.footZ = ez; e.set(me.pos.x, FP.eye, ez); this.yaw = 0; this.pitch = -FP.rest * D; this.fresh = false; } const kx = 1 - Math.exp(-dt / FP.footTime), pl = plan && !serving && plan.kind !== 'smash' ? plan : null, sd = pl ? (pl.side === 'fh' ? 1 : -1) * (me.hand === 'L' ? -1 : 1) : 0, soon = pl ? sm(1.0, 0.35, (pl.tContact - time) / ts) : 0, s = pl ? sd * FP.toBall * (1 - soon) + clamp(pl.P.x - sd * FP.hitX - me.pos.x, -0.9, 0.9) * soon : 0; if (!this.hit || this.hit.t > 0.3) this.lean = (this.lean || 0) + (s - (this.lean || 0)) * (1 - Math.exp(-dt / 0.22)); this.foot = (this.foot ?? me.pos.x) + (me.pos.x - (this.foot ?? me.pos.x)) * kx; const zs = pl ? clamp(pl.P.z + FP.hitZ - ez, -0.35, 0.60) * soon : 0; if (!this.hit || this.hit.t > 0.3) this.leanZ = (this.leanZ || 0) + (zs - (this.leanZ || 0)) * (1 - Math.exp(-dt / 0.22)); e.x = this.foot + this.lean; this.footZ = (this.footZ ?? ez) + (ez - (this.footZ ?? ez)) * kx; e.z = this.footZ + this.leanZ; // overhead: jump up to it
    const sm_ = plan && plan.kind === 'smash' && plan.swing ? plan : null, tj = sm_ ? ((sm_.tHit ?? sm_.tContact) - time) / ts : 9, up = sm_ ? clamp(sm_.P.y - FP.eye - 1.0, 0, 0.55) * sm(0.24, 0.02, tj) : this.hit && this.hit.pos.y > 2.4 && !serving ? clamp(this.hit.pos.y - FP.eye - 1.0, 0, 0.55) * (1 - sm(0.02, 0.34, this.hit.t)) : 0; this.jump = up;
    e.y += (FP.eye + Math.max(me.y || 0, up) - e.y) * (1 - Math.exp(-dt / (up > 0 ? 0.03 : 0.08)));
    const T = inPlay && ball.pos.z < e.z - 0.2 ? ball.pos : { x: opp.pos.x * 0.6, y: 1.2, z: opp.pos.z }, dx = T.x - e.x, dz = Math.max(0.9, e.z - T.z), h = Math.hypot(dx, dz), yaw = FP.gazeMax * D * Math.tanh(Math.atan2(dx, dz) * FP.gazeX / (FP.gazeMax * D)), high = T.y > e.y + 0.4 ? Math.atan2(T.y - e.y, h) * 0.92 : 0, pitch = clamp(high > 0.18 ? high : Math.atan2(T.y - e.y, h) * 0.42 - FP.rest * D * (1 - this.over), -FP.gazeDown * D, FP.gazeUp * D);
    // critically damped: the head has weight, it never jerks
    const spring = (x, v, to, tau) => { const w = 2 / tau, a = (to - x) * w * w - 2 * w * v; const nv = v + a * dt; return [x + nv * dt, nv]; }; [this.yaw, this.vy = 0] = spring(this.yaw, this.vy || 0, yaw, FP.headTime * 2); [this.pitch, this.vp = 0] = spring(this.pitch, this.vp || 0, pitch, FP.headTime * (high > 0.18 ? 1.0 : 1.8));
    this.shake_ = Math.max(0, this.shake_ - dt * 4); const c = this.cam; c.position.copy(e); c.rotation.set(this.pitch, -this.yaw, 0, 'YXZ'); const f = this.aspect < 1.5 ? FP.fov + 8 : FP.fov; if (Math.abs(c.fov - f) > 0.005 || c.near !== 0.05) { c.fov = f; c.near = 0.05; c.updateProjectionMatrix(); }
  }
}
