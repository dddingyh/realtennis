// First-person picture: eyes, body turn and racket. The player's body itself is never drawn.
//
// One idea carries everything: the racket is held by an arm that turns with the body. Its heading (from the phone, the mouse or the keys) is the turn of the
// body; the hand travels on an arc around the shoulder and the view follows a part of that turn. Two corrections make it play well:
//   wait  a stroke recognised or begun before the ball is there is held just behind the contact point and goes through together with the ball
//   meet  around the contact the strings are led exactly onto the ball
import * as THREE from 'three';
import { buildRacket, buildHand, RACKET } from './racket.js';
import { FP } from './tuning.js';

const D = Math.PI / 180, V = THREE.Vector3, Q = THREE.Quaternion, clamp = (x, a, b) => Math.max(a, Math.min(b, x)), sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, soft = (x, m) => m * Math.tanh(x / m), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), Y = new V(0, 1, 0);

export class FirstPersonView {
  constructor(camera, scene) {
    this.cam = camera; this.root = new THREE.Group(); scene.add(this.root); this.kit = buildRacket(); this.root.add(this.kit.group); this.root.scale.setScalar(FP.scale); this.hand = null; this.side = null;
    this.eye = new V(0, FP.eye, 12.6); this.yaw = 0; this.pitch = -0.03; this.kick = 0; this.t = 0; this.step = 0; this.fresh = true; this.az = 0.35; this.shown = 0.35; this.q = new Q(); this.lastLive = 0.35; this.swungAt = -9; this.hit = null; this.shake_ = 0; this.stringT = 9; this.aspect = 16 / 9;
    this.v1 = new V(); this.v2 = new V(); this.v3 = new V(); this.q1 = new Q(); this.q2 = new Q(); this.m = new THREE.Matrix4(); this.sweet = new V(); this.debug = {};
  }
  async setHand(side) { if (this.side === side) return; this.side = side; const h = await buildHand({ side }); if (this.side !== side) { h.dispose(); return; } if (this.hand) { this.kit.group.remove(this.hand.group); this.hand.dispose(); } this.hand = h; this.kit.group.add(h.group); }
  snap() { this.fresh = true; }
  shake(a) { this.shake_ = Math.max(this.shake_, a); }
  /** The player's stroke met the ball: pos = contact point in the world, power 0..1. */
  onHit(pos, power, target, side) { this.hit = { t: 0, pos: new V(pos.x, pos.y, pos.z), target, side }; this.kick = 0.4 + 0.6 * power; this.stringT = 0; }

  /** live = { q } of the input layer or null, me / opp / ball = engine state, plan = the engine's internal plan of the player, ts = time scale */
  update(dt, { live, me, opp, ball, plan, time, ts, serving, anim, tossAt = null }) {
    this.plan_ = plan; const { v1, v2, v3, q1, q2 } = this, R = me.hand === 'L' ? -1 : 1; this.t += dt; if (this.hit) { this.hit.t += dt; if (this.hit.t > FP.leave * 3) this.hit = null; }
    // ---- where the player's racket points
    if (live) { q1.set(...live.q); v1.set(0, 1, 0).applyQuaternion(q1); const hz = Math.hypot(v1.x, v1.z); if (hz > 0.22) { const h = Math.atan2(v1.x, -v1.z), d = wrap(h - this.lastLive); this.lastLive = clamp(this.lastLive + d * sm(0.22, 0.5, hz), -2.9, 2.9); } this.liveQ = (this.liveQ || new Q()).copy(q1); this.liveEl = Math.asin(clamp(v1.y, -1, 1)); }
    if (!this.liveQ) return this._camera(dt, me, opp, ball, serving);
    const az = this.lastLive, vel = dt > 0 ? (az - (this.prevAz ?? az)) / dt : 0; this.prevAz = az; this.vel = (this.vel || 0) + (vel - (this.vel || 0)) * (1 - Math.exp(-dt / 0.03));
    // ---- a stroke ahead of the ball waits for it
    let want = az, waits = false; const pl = plan && !plan.resolved && !serving && plan.kind !== 'smash' ? plan : null;
    if (pl) { const s = (pl.side === 'fh' ? 1 : -1) * R, tc = ((pl.swing ? pl.tHit ?? pl.tContact : pl.tContact) - time) / ts; if (this.vel * s < -4.2) this.swungAt = this.t; const begun = pl.swing || this.t - this.swungAt < 0.55;
      if (begun && tc < 0.75 && tc > -0.3) { const C = this._contactAz(pl.P, me), gate = C + s * FP.waitTurn * D * sm(0, FP.wait, tc) + s * 0.10; if (want * s < gate * s) { want = gate; waits = true; } } }
    const tau = this.hit && this.hit.t < 0.35 || (this.waited && !waits) ? FP.catchUp : waits ? 0.045 : FP.smooth; if (waits) this.waited = true; else if (Math.abs(want - this.az) < 0.12) this.waited = false; this.az += (want - this.az) * (1 - Math.exp(-dt / tau));
    // ---- body turn shown, hand on its arc, racket direction
    const b = soft(this.az, FP.turnMax * D), side = Math.abs(Math.sin(b)); this.body = b; const face = this.yawBase || 0; this._camera(dt, me, opp, ball, serving);
    const arm = FP.armFront + (FP.armSide - FP.armFront) * side, el = this.liveEl || 0, P = FP.pivot; v1.set(R * P[0] + arm * Math.sin(b * 0.80), P[1] + FP.lift * Math.sin(el) + 0.05 * side, P[2] - arm * Math.cos(b * 0.80)); if (serving || anim === 'toss' || anim === 'serve') v1.y += 0.10 * sm(0.5, 1.2, el);
    v1.applyAxisAngle(Y, -face * 0.55); { const h = Math.hypot(v1.x, v1.z), a = Math.atan2(v1.x, -v1.z), rel = wrap(a - this.yaw), lim = FP.inView * D, k = Math.abs(rel) > lim * 0.6 ? Math.sign(rel) * (lim * 0.6 + soft(Math.abs(rel) - lim * 0.6, lim * 0.4)) : rel; v1.x = Math.sin(this.yaw + k) * h; v1.z = -Math.cos(this.yaw + k) * h; } q2.setFromAxisAngle(Y, -(soft(this.az, 125 * D) - az) - face * 0.55).multiply(this.liveQ); if (this.fresh2 !== true) { this.q.copy(q2); this.fresh2 = true; } this.q.slerp(q2, 1 - Math.exp(-dt / (this.hit && this.hit.t < 0.3 ? 0.035 : FP.smooth)));
    const G = v2.copy(this.eye).add(v1), q = q1.copy(this.q);
    // ---- the strings meet the ball
    let w = 0, B = null, T = null; if (this.hit) { w = 1 - sm(0, FP.leave, this.hit.t); B = v3.copy(this.hit.pos); if (ball) B.lerp(this.m2 = (this.m2 || new V()).set(ball.pos.x, ball.pos.y, ball.pos.z), clamp(this.hit.t / 0.03, 0, 0.4)); T = this.hit.target; } else if (plan && plan.swing && !plan.resolved) { const tc = ((plan.tHit ?? plan.tContact) - time) / ts; if (tc < FP.meet && tc > -0.12) { w = sm(FP.meet, 0.0, Math.max(0, tc)); B = v3.set(plan.P.x, plan.P.y, plan.P.z); if (ball && tc < 0.03) B.set(ball.pos.x, ball.pos.y, ball.pos.z); } }
    else if (serving === 'flight' && tossAt !== null && ball) { const tc = (tossAt - time) / ts; this.reach = (this.reach || 0) + ((tc < 0.30 && tc > -0.22 ? 1 : 0) - (this.reach || 0)) * (1 - Math.exp(-dt / 0.075)); w = 0.92 * this.reach; B = v3.set(ball.pos.x, Math.min(ball.pos.y, this.eye.y + 1.5), ball.pos.z); } else this.reach = 0;      // serve: the arm goes up to the falling ball
    if (w > 0.001 && B) {
      const sd = this.hit ? this.hit.side : plan && plan.side, s = (sd === 'bh' ? -1 : 1) * R, high = B.y > this.eye.y + 0.35, dy = clamp((B.y - (this.eye.y - 0.62)) * 0.55, -0.42, 0.5), ax = high ? new V(-0.10 * R, 0.95, -0.24).normalize() : new V(s * Math.cos(FP.hitTurn * D), dy, -Math.sin(FP.hitTurn * D)).normalize();
      const n = new V(T ? clamp((T.x - B.x) / 24, -0.45, 0.45) : 0, high ? -0.16 : 0.05, -1); n.addScaledVector(ax, -n.dot(ax)).normalize(); const cur = new V(0, 0, 1).applyQuaternion(q); if (cur.dot(n) < 0) n.negate(); const x = new V().crossVectors(ax, n); this.m.makeBasis(x, ax, n); const qc = new Q().setFromRotationMatrix(this.m); q.slerp(qc, w); const Gc = B.clone().addScaledVector(v1.set(0, 1, 0).applyQuaternion(q), -RACKET.sweet * FP.scale).addScaledVector(new V(0, 0, 1).applyQuaternion(q), (n.z < 0 ? -1 : 1) * 0.03); G.lerp(Gc, w);
    }
    // ---- recoil and string vibration
    this.stringT += dt; const st = this.stringT; if (st < 0.25) G.addScaledVector(v1.set(0, 0, 1), 0.030 * Math.exp(-st / 0.05) * Math.sin(Math.min(Math.PI, st / 0.045 * Math.PI))); this.kit.bed.position.z = st < 0.3 ? 0.0032 * Math.exp(-st / 0.06) * Math.sin(st * 420) : 0;
    this.root.position.copy(G); this.root.quaternion.copy(q); this.sweet.set(0, RACKET.sweet * FP.scale, 0).applyQuaternion(q).add(G); this.debug = { az: az / D, shown: this.az / D, w, waits };
  }
  _contactAz(P, me) { return clamp(Math.atan2(P.x - this.eye.x, Math.max(0.35, this.eye.z - P.z)), -1.35, 1.35) + 0 * me.pos.x; }

  _camera(dt, me, opp, ball, serving) {
    const e = this.eye, sp = Math.hypot(me.vel.x, me.vel.z); this.step += sp * dt * 2.3; const bob = 0.018 * Math.min(1, sp / 4), ty = FP.eye + (me.y || 0) + Math.sin(this.step * 2) * bob;
    const over = serving || (this.plan_ && this.plan_.kind === 'smash') ? 1 : 0; this.over = (this.over || 0) + (over - (this.over || 0)) * (1 - Math.exp(-4 * dt)); const ez = me.pos.z - FP.ahead + (FP.ahead - FP.aheadUp) * this.over;
    const inPlay = ball && ball.visible !== false && !ball.attach && (ball.inPlay || serving === 'flight'), near0 = inPlay ? 1 - sm(1.2, 5, Math.hypot(ball.pos.x - e.x, ball.pos.z - e.z)) : 0, crouch = inPlay ? 0.22 * near0 * clamp(1.05 - ball.pos.y, 0, 0.8) : 0;
    if (this.fresh) { e.set(me.pos.x, ty, ez); this.yaw = 0; this.pitch = -0.03; this.fresh = false; } const kx = 1 - Math.exp(-dt / 0.045); e.x += (me.pos.x - e.x) * kx; e.z += (ez - e.z) * kx; e.y += (ty - crouch - e.y) * (1 - Math.exp(-dt / 0.10));
    // eyes on the ball, otherwise on the opponent
    const T = inPlay && ball.pos.z < e.z + 0.6 ? ball.pos : { x: opp.pos.x * 0.75, y: 1.15, z: opp.pos.z }, dx = T.x - e.x, dz = Math.max(0.5, e.z - T.z), h = Math.hypot(dx, dz), base = clamp(Math.atan2(dx, dz), -0.95, 0.95) * (FP.gazeX - 0.18 * near0), pitch = clamp(Math.atan2(T.y - e.y, Math.max(0.8, h)), -FP.gazeDown * D, FP.gazeUp * D) - 0.02;
    this.yawBase = (this.yawBase || 0) + (base - (this.yawBase || 0)) * (1 - Math.exp(-7.5 * dt)); const yaw = this.yawBase + soft(this.body || 0, 1.5) * FP.turnView, lim = 4.6 * dt; this.yaw += clamp((yaw - this.yaw) * (1 - Math.exp(-14 * dt)), -lim, lim); this.pitch += clamp((pitch - this.pitch) * (1 - Math.exp(-8 * dt)), -lim, lim);
    this.kick *= Math.exp(-dt / 0.07); this.shake_ = Math.max(0, this.shake_ - dt * 3); const j = 0.004 * this.shake_ * this.shake_, c = this.cam, y = this.yaw + Math.sin(this.t * 67) * j, p = this.pitch + Math.sin(this.t * 81) * j + 0.010 * this.kick;
    c.position.copy(e); c.rotation.set(p, -y, -(this.body || 0) * 0.030, 'YXZ'); const far = inPlay ? sm(8, 17, h) : 0.5, f = (this.aspect < 1.5 ? FP.fov + 8 : FP.fov) - (FP.fov - FP.fovFar) * far; this.fov = (this.fov || f) + (f - (this.fov || f)) * (1 - Math.exp(-2.6 * dt)); if (Math.abs(c.fov - this.fov) > 0.005 || c.near !== 0.03) { c.fov = this.fov; c.near = 0.03; c.updateProjectionMatrix(); }
  }
}
