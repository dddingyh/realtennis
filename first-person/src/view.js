// First-person picture: calm eyes, the player's own arms and a detailed racket.
//
// The player's own turn drives a real stroke at every moment (stroke.js): turning to the side is the take-back, coming through is the swing, and the strings meet the ball exactly.
// The view turns to the side where the ball is played, so ball and racket are beside the player, as on a court.
import * as THREE from 'three';
import { createCharacter } from '../../cartoon/src/view/real/athlete.js';
import { qrot } from '../../cartoon/src/racketlab/racketmath.js';
import { StrokeTracker } from './stroke.js';
import { Hold } from './hold.js';
import { buildRacket, RACKET } from './racket.js';
import { FP_KEYS } from './strokes.js';
import { FP } from './tuning.js';
import { tossPose, TOSS } from './tosshand.js';

const D = Math.PI / 180, V = THREE.Vector3, clamp = (x, a, b) => Math.max(a, Math.min(b, x)), sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), REACH = 1.10, UP = new THREE.Vector3(0, 1, 0);
const LOOK = { id: 'self', body: 'm1', skin: '#dba67f', hair: '#4a3222', shirt: '#f2f4f7', trim: '#1b2a49', shorts: '#1b2a49', shoes: '#ffffff', accent: '#f2f4f7', racket: '#111111' };

/** Sleeve: from the upper arm to the player's own shoulder under the camera, so that the arm always belongs to somebody. Unit length along +y, hem at 0. */
function sleeve() {
  const rings = 26, seg = 30, P = [], I = []; for (let i = 0; i <= rings; i++) { const t = i / rings, r = 0.0585 + 0.016 * t - 0.004 * Math.exp(-t * 26); for (let j = 0; j <= seg; j++) { const a = j / seg * Math.PI * 2, f = 1 + 0.035 * Math.sin(a * 3 + t * 7) * Math.sin(t * 9 + a) + 0.03 * Math.sin(a * 2 - t * 15); P.push(Math.cos(a) * r * f, t, Math.sin(a) * r * f); if (i < rings && j < seg) { const k = i * (seg + 1) + j; I.push(k, k + seg + 1, k + 1, k + 1, k + seg + 1, k + seg + 2); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); const G = new THREE.Group(), m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: LOOK.shirt, roughness: 0.92, side: THREE.DoubleSide })), rim = new THREE.Mesh(new THREE.TorusGeometry(0.0555, 0.0034, 8, 36).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: LOOK.trim, roughness: 0.9 })), dark = new THREE.Mesh(new THREE.CircleGeometry(0.054, 30).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#4a4f58', side: THREE.DoubleSide })); dark.position.y = 0.012; m.castShadow = true; m.frustumCulled = rim.frustumCulled = dark.frustumCulled = false; G.add(m, rim, dark); G.body = m; return G;
}

export class FirstPersonView {
  constructor(camera, scene) {
    this.cam = camera; this.scene = scene; this.kit = buildRacket(); this.kit.group.scale.setScalar(FP.scale); this.arms = createCharacter(LOOK, { arms: true, keys: FP_KEYS, racket: this.kit.group, sweet: RACKET.sweet * FP.scale }); this.free = createCharacter({ ...LOOK, id: 'toss' }, { arms: true, keys: FP_KEYS }); this.free.object3d.visible = false; scene.add(this.arms.object3d, this.free.object3d); this.serveState = null; this.ready = Promise.all([this.arms.ready, this.free.ready]); this.sleeves = { R: sleeve(), L: sleeve() }; scene.add(this.sleeves.R, this.sleeves.L); this.a = new V(); this.b = new V(); this.d = new V();
    this.eye = new V(0, FP.eye, 12.2); this.body = new V(); this.sweet = new V(); this.yaw = 0; this.pitch = -0.04; this.fresh = true; this.aspect = 16 / 9; this.grip = 0; this.gripN = 0; this.onGrip = null; this.stroke = new StrokeTracker(); this.hold = new Hold({ sweet: RACKET.sweet * FP.scale }); this.onFire = null; this.shot = 'topspin'; this.st = null; this.over = 0; this.throat = 1; this.liveW = 1; this.shake_ = 0; this.t = 0; this.hit = null; this.stringT = 9; this.C = new V(); this.debug = {}; this.q = new THREE.Quaternion();
  }
  snap() { this.fresh = true; }
  shake(a) { this.shake_ = Math.max(this.shake_, a); }
  /** angle of the strings as a line (mod 180 deg) */
  _learnGrip(roll, gain) { const d = ((roll - this.grip + 90) % 180 + 180) % 180 - 90; this.grip = ((this.grip + d * gain) % 180 + 180) % 180; this.gripN++; if (this.onGrip) this.onGrip(this.grip); }
  /** Button on the phone: this is how I hold it while waiting (tip forward, strings upright). */
  calibrate() { if (this.roll !== null) { this.gripN = 0; this._learnGrip(this.roll, 1); this.gripN = 0; } this.stroke.c = undefined; this.stroke.quiet = 0; this.stroke.rel = undefined; }
  /** A new match: nothing of the last one stays. */
  reset() { this.last = null; this.wasOwn = undefined; this.stroke = new StrokeTracker(); this.hold = new Hold({ sweet: RACKET.sweet * FP.scale }); this.st = null; this.hit = null; this.keep = this.keepP = undefined; this.vy = this.vp = 0; this.fresh = true; }
  /** The strings met the ball. ground: a ground stroke or volley (not a serve or smash). */
  onHit(pos, power, ground) { this.hit = { t: 0, pos: new V(pos.x, pos.y, pos.z) }; this.power = power; this.stringT = 0; if (ground) this.stroke.hit(); }
  /** hand that holds the ball before the toss (world) */
  toss(out) { const s = this.serveState && this.serveState(), p = s && tossPose(s.me, s.sv, s.time, s.k); return p && p.ball ? out.set(...p.ball) : out.set(this.eye.x, 1, this.eye.z); }

  /** live = { q } of the input layer or null, me / opp / ball = engine state, plan = the engine's internal plan, serving = stage of the own serve or null */
  update(dt, { live, me, opp, ball, plan, time, ts, serving }) {
    this.t += dt; if (this.hit && (this.hit.t += dt) > 0.6) this.hit = null; const R = me.hand === 'L' ? -1 : 1, an = me.anim || { name: 'ready' };
    this._camera(dt, me, opp, ball, serving, plan, time, ts);
    // ---- the player's own racket and where it is on a real stroke
    let axis = null, n = null; this.roll = null; if (live) { const a = qrot(live.q, [0, 1, 0]), z = qrot(live.q, [0, 0, 1]); axis = [-a[0], a[1], -a[2]]; n = [-z[0], z[1], -z[2]]; const hz = Math.hypot(a[0], a[2]) || 1, sd = [-a[2] / hz, 0, a[0] / hz], upv = [sd[1] * a[2] - sd[2] * a[1], sd[2] * a[0] - sd[0] * a[2], sd[0] * a[1] - sd[1] * a[0]]; const r0 = Math.atan2(z[0] * upv[0] + z[1] * upv[1] + z[2] * upv[2], z[0] * sd[0] + z[2] * sd[2]) / D; this.roll = r0;
      // how the phone lies in the hand: at the contact the strings look to the net, so every stroke tells how far the phone is turned around the handle against the strings
      const c = Math.cos((r0 - this.grip) * D), s = Math.sin((r0 - this.grip) * D), m = sd.map((x, i) => x * c + upv[i] * s); n = [-m[0], m[1], -m[2]]; }
    this.waitT = serving === 'wait' ? (this.waitT || 0) + dt : 0;      // while the serve is being aimed, turning the racket is the aim and not a new middle
    const smash = (plan && plan.kind === 'smash') || an.shot === 'smash', own = (!serving || serving === 'wait') && an.name !== 'serve' && !smash, pl = plan && !plan.resolved && !serving ? plan : null, tc = pl ? ((pl.swing ? pl.tHit ?? pl.tContact : pl.tContact + (this.bias || 0)) - time) / ts : 9;
    const S = this.st = this.stroke.update(dt, { az: live?.az ?? null, el: live?.el ?? 0, w: live?.w ?? null, R, learn: !!live?.phone, plan: own && pl ? { side: pl.side, tc, swing: !!pl.swing } : null }); if (S.fire && this.roll !== null) this._learnGrip(this.roll, this.gripN < 2 ? 0.7 : 0.25); if (S.fire && this.onFire) this.shot = this.onFire(S.fire) || this.shot;
    const E = this.eye, rel = (p) => [p.x - E.x, p.y - E.y, E.z - p.z]; let V_ = null;
    // ---- where the strings have to be: the planned contact, then the ball itself
    const C = this.C, tHit = pl && pl.swing ? tc : 9; let has = false; if (this.hit) { C.copy(this.hit.pos); has = true; } else if (serving === 'flight' && ball) { C.set(ball.pos.x, Math.min(ball.pos.y, 2.9), ball.pos.z); has = true; } else if (pl) { C.set(pl.P.x, pl.P.y, pl.P.z); if (tHit < 0.03 && ball && !plan.resolved) C.set(ball.pos.x, ball.pos.y, ball.pos.z); has = true; }
    if (has && own) { const d = C.distanceTo(E); if (d > 1.9) C.sub(E).multiplyScalar(1.9 / d).add(E); }      // nobody reaches further, arm and racket together
    const B = this.body, off = this.off = this.eye.y - 1.73 - FP.drop * (1 - this.over) + 0.06 * this.over; B.set(this.eye.x, 0, this.eye.z + FP.behind);
    const stroke = own && S.swinging, name = stroke ? 'swing' : own ? 'ready' : an.name, side = own ? S.side : 'fh'; if (has && !own && (name === 'swing' || name === 'serve' || this.hit)) {      // step into balls that are out of reach (the arms move, the eyes stay)
      const w = this.hit ? 1 - sm(0.06, 0.35, this.hit.t) : sm(0.36, 0.48, own ? S.ph : an.phase || 0), hs = (side === 'bh' ? -1 : 1) * R, dx = C.x - (B.x + hs * 0.17), dy = C.y - off - 1.42, dz = C.z - (B.z - 0.10), d = Math.hypot(dx, dy, dz), e = Math.max(0, d - REACH) / d * w; B.x += dx * e; B.z += dz * e; this.offY = dy > 0 ? dy * e : 0;
    } else this.offY = 0;
    if (own) V_ = this.hold.update(dt, { S, R, plan: pl ? { side: pl.side, tc, swing: !!pl.swing } : null, C: has && (this.hit || (S.state === 'forward' && pl)) ? rel(C) : null, hit: this.hit ? this.hit.t : null, live: live?.phone ? { a: [-axis[0], axis[1], axis[2]], n: [-n[0], n[1], n[2]] } : null, oneHand: stroke && this.shot === 'slice', cam: this.yaw / D, ball: serving === 'wait' });
    // from the serve / overhead back into the player's own hand (and the other way) without a jump
    if (own !== this.wasOwn) { this.wasOwn = own; this.sw = this.last ? 0 : 9; this.from = this.last; } this.sw = (this.sw ?? 9) + dt; const bl = 1 - sm(0, 0.24, this.sw);
    if (V_ && bl > 0 && this.from) { const f = this.from, mixv = (a, b) => { const v = a.map((x, i) => x + (b[i] - x) * bl), l = Math.hypot(...v) || 1; return v.map((x) => x / l); }; V_.A = mixv(V_.A, f.A); const s = V_.N[0] * f.N[0] + V_.N[1] * f.N[1] + V_.N[2] * f.N[2] < 0 ? -1 : 1; V_.N = mixv(V_.N, f.N.map((x) => x * s)); const d = V_.N[0] * V_.A[0] + V_.N[1] * V_.A[1] + V_.N[2] * V_.A[2], q = V_.N.map((x, i) => x - d * V_.A[i]), l = Math.hypot(...q) || 1; V_.N = q.map((x) => x / l); V_.H = V_.H.map((x, i) => x + (f.H[i] - x) * bl); }
    const up = off + this.offY, toBody = (p) => [B.x - E.x - p[0], p[1] + E.y - up, p[2] + B.z - E.z], direct = V_ && { A: [-V_.A[0], V_.A[1], V_.A[2]], N: [-V_.N[0], V_.N[1], V_.N[2]], H: toBody(V_.H), O: toBody(V_.O), two: V_.two, coil: -V_.coil * D, hip: -V_.hip * D };
    const hs = (side === 'bh' ? -1 : 1) * R, C1 = has ? { lat: hs * (C.x - B.x), fwd: B.z - C.z, h: C.y - off - this.offY } : null, block = stroke && pl && pl.swing && pl.swing.wrong;
    const ps = { hand: me.hand, pos: { x: B.x, z: B.z }, vel: { x: 0, z: 0 }, y: 0, plan: pl, anim: { ...an, name: ['swing', 'toss', 'serve'].includes(name) ? name : 'ready', phase: stroke ? S.ph : an.phase, side, shot: stroke ? (block ? 'volley' : this.shot) : an.shot, prep: own ? 1 : an.prep, nextSide: own ? side : smash ? 'fh' : null, face: { x: 0, z: -1 }, dir: { x: 0, z: -1 }, gait: 0, accel: 0,
      contact: own && !stroke ? { lat: 0.8, fwd: 1, h: 1 } : C1 } }, back = own ? S.back : sm(0.9, 0.3, tc);
    if (this.arms.near) this.arms.near.value = 0.20 + 0.06 * this.over;
    this.arms.update(ps, dt, { ballPos: ball ? ball.pos : null, live: axis ? { axis, n } : null, liveW: 0, back, turn: own, direct, throat: V_ && !serving ? V_.throat : 0 }); this.arms.object3d.position.y = off + this.offY;
    if (V_) {      // the strings are where they have to be: if the arm is too short, the shoulder goes along
      const g = this.kit.group; g.updateWorldMatrix(true, false); g.getWorldPosition(this.a); this.a.set(E.x + V_.H[0] - this.a.x, E.y + V_.H[1] - this.a.y, E.z - V_.H[2] - this.a.z); if (this.a.length() < 2.8) this.arms.object3d.position.add(this.a); this.arms.object3d.updateMatrixWorld(true);
    }
    else if (bl > 0 && this.from) { const g = this.kit.group; g.updateWorldMatrix(true, false); g.getWorldPosition(this.a); const f = this.from.H; this.a.set(E.x + f[0] - this.a.x, E.y + f[1] - this.a.y, E.z - f[2] - this.a.z).multiplyScalar(bl); this.arms.object3d.position.add(this.a); this.arms.object3d.updateMatrixWorld(true); }
    { const g = this.kit.group; g.updateWorldMatrix(true, false); const e = g.matrixWorld.elements, u = (i) => { const l = Math.hypot(e[i], e[i + 1], e[i + 2]) || 1; return [e[i] / l, e[i + 1] / l, -e[i + 2] / l]; }; this.last = { H: [e[12] - E.x, e[13] - E.y, E.z - e[14]], A: u(4), N: u(8) }; }
    // ---- the other hand tosses: its own arm, on the same path as the ball
    const sv = this.serveState && this.serveState(), tp = sv && tossPose(sv.me, sv.sv, sv.time, sv.k), F = this.free, was = F.object3d.visible; F.object3d.visible = !!tp && tp.show > 0.01; if (F.object3d.visible) { const up = sm(1.45, 1.95, (tp.ball || tp.hand)[1]); F.cup({ ball: tp.ball || tp.hand, open: tp.open, under: TOSS.palm, k: [0.35 * R, 0.10 + 0.55 * up, -1], palm: [0.10 * R, 1, 0.12 + 0.5 * up] }, E.x - 0.05 * R, E.y - 1.74 + 0.05 * up, E.z - 0.02, me.hand, was ? dt : 0); if (F.hide) F.hide.value = -R * 1; if (F.near) F.near.value = 0.12; }
    const alone = F.object3d.visible || an.name === 'toss' || an.name === 'serve'; const idle = alone ? 1 : V_ && !serving ? 1 - Math.max(sm(0.1, 0.45, V_.two), sm(0.1, 0.45, V_.throat)) : 0; if (this.arms.hide) this.arms.hide.value = idle * R; const freeN = R > 0 ? 'L' : 'R', bands = (c, own1, free1) => { if (c.bands) for (const n of ['R', 'L']) if (c.bands[n]) c.bands[n].visible = n === freeN ? free1 : own1; }; bands(this.arms, true, idle < 0.5); bands(F, false, true);      // forehand: the free arm is not in the picture
    for (const n of ['R', 'L']) {
      const own_ = n === freeN && F.object3d.visible ? F : this.arms; this.sleeves[n].visible = own_ === F || !(n === freeN && idle > 0.5); const g = this.sleeves[n], x = n === 'R' ? 1 : -1, E = own_.joint(`lowerarm01.${n}`, this.a), U = own_.joint(`upperarm01.${n}`, this.b), S = this.d.set(this.eye.x + x * (0.20 + 0.03 * this.over), this.eye.y - 0.40 + 0.06 * this.over, this.eye.z + 0.10); if (own_ === F ? E.y > this.eye.y - 0.17 : an.name === 'toss' && !own) this.sleeves[n].visible = false; U.lerp(E, 0.62); S.sub(U); const l = S.length(); g.position.copy(U); g.quaternion.setFromUnitVectors(UP, S.multiplyScalar(1 / l)); g.body.scale.y = l; }
    // ---- strings vibrate after the hit
    this.stringT += dt; const st = this.stringT; this.kit.bed.position.z = st < 0.3 ? 0.0032 * Math.exp(-st / 0.06) * Math.sin(st * 420) : 0;
    this.kit.group.updateWorldMatrix(true, false); this.sweet.set(0, RACKET.sweet, 0).applyMatrix4(this.kit.group.matrixWorld); this.debug = { az: live?.az ?? 0, back: S.back, ph: own ? S.ph : an.phase || 0, name: own ? `${S.side} ${S.state}` : an.name };
  }

  _camera(dt, me, opp, ball, serving, plan, time, ts) {
    const e = this.eye, inPlay = ball && ball.visible !== false && !ball.attach && (ball.inPlay || serving === 'flight'), over = serving || (plan && plan.kind === 'smash') ? 1 : 0; this.over += (over - this.over) * (1 - Math.exp(-3.5 * dt)); const ez = me.pos.z - FP.ahead + (FP.ahead - FP.aheadUp) * this.over;
    if (this.fresh) { e.set(me.pos.x, FP.eye, ez); this.yaw = 0; this.pitch = -FP.rest * D; this.fresh = false; } const kx = 1 - Math.exp(-dt / FP.footTime); e.x += (me.pos.x - e.x) * kx; e.z += (ez - e.z) * kx;
    // overhead: jump up to it
    const sm_ = plan && plan.kind === 'smash' && plan.swing ? plan : null, tj = sm_ ? ((sm_.tHit ?? sm_.tContact) - time) / ts : 9, up = sm_ ? clamp(sm_.P.y - FP.eye - 1.0, 0, 0.55) * sm(0.24, 0.02, tj) : this.hit && this.hit.pos.y > 2.4 && !serving ? clamp(this.hit.pos.y - FP.eye - 1.0, 0, 0.55) * (1 - sm(0.02, 0.34, this.hit.t)) : 0; this.jump = up;
    e.y += (FP.eye + Math.max(me.y || 0, up) - e.y) * (1 - Math.exp(-dt / (up > 0 ? 0.03 : 0.08)));
    this.looseT = ball && !ball.attach && !inPlay ? (this.looseT || 0) + dt : 0;      // out of play: the eyes follow the ball for a moment, as everybody does
    const tossing = serving === 'raise' ? this.toss(this.d) : null, T = tossing ? { x: tossing.x, y: tossing.y - 0.05 + 1.1 * sm(1.42, 1.95, tossing.y), z: tossing.z } : inPlay && ball.pos.z < e.z - 0.2 || (this.looseT > 0 && this.looseT < 1.5 && ball.pos.z < e.z - 1.5) ? ball.pos : { x: opp.pos.x * 0.6, y: 1.2, z: opp.pos.z }, dx = T.x - e.x, dz = Math.max(0.8, e.z - T.z), h = Math.hypot(dx, dz), high = T.y > e.y + 0.4 ? Math.atan2(T.y - e.y, h) * 0.92 : 0;
    // look at the ball, more and more at the place beside the body where it will be hit
    const pl = plan && !plan.resolved && !serving && plan.kind !== 'smash' ? plan : null, R = me.hand === 'L' ? -1 : 1; let dir = Math.atan2(dx, dz); if (pl) { const w = FP.toContact * sm(1.1, 0.25, (pl.tContact - time) / ts); dir += (Math.atan2(pl.P.x - e.x, Math.max(0.8, e.z - pl.P.z)) - dir) * w; this.keep = dir; this.keepT = 0; } else if (this.hit && this.keep !== undefined) { this.keepT += dt; dir += (this.keep - dir) * (1 - sm(0.12, 0.55, this.keepT)); }
    // the view turns with the body: out to the side with the take-back, through the contact, on to the other side with the follow-through
    const S = this.st, sg = S ? (S.side === 'fh' ? 1 : -1) * R : 1, dirY = FP.gazeMax * D * Math.tanh(dir * FP.gaze / (FP.gazeMax * D)), sB = pl ? (pl.side === 'fh' ? 1 : -1) * R : 0, pre = pl ? FP.turnAuto * sm(1.25, 0.6, (pl.tContact - time) / ts) : 0; let body = 0; const hb = this.hold.body || 0;
    if (S) body = S.state === 'through' || S.state === 'recover' ? 0 : hb; if (sB && body && Math.sign(body) !== sB) body *= 0.25;      // the eyes stay with the ball even when the racket is still on the other side
    if (pre && (!S || S.state === 'ready' || S.state === 'forward')) body = sB * Math.max(sB * body, pre); this.bt = (this.bt || 0) + (body - (this.bt || 0)) * (1 - Math.exp(-12 * dt)); body = this.bt;
    const over2 = S && S.swinging ? sm(0.52, 0.76, S.ph) * (1 - sm(0.88, 1, S.ph)) : 0, by = body * FP.turn * D * (1 - 0.5 * this.over), side_ = Math.sign(by) || 1, yaw = side_ * Math.max(side_ * by, side_ * dirY * (S && S.state !== 'ready' ? 1 - 0.7 * over2 : 1)) - sg * FP.through * D * over2, look = Math.atan2(T.y - e.y, h) * 0.42 - FP.rest * D * (1 - this.over); let pitch = high > 0.18 ? high : look; if (pl) { const d = Math.atan2(pl.P.y - e.y, Math.max(0.8, Math.hypot(pl.P.x - e.x, e.z - pl.P.z))) * 0.72, w = 0.85 * sm(0.6, 0.05, (pl.tContact - time) / ts); pitch += (Math.min(look, d) - pitch) * w; this.keepP = pitch; } else if (this.hit && this.keepP !== undefined && !this.over) pitch += (this.keepP - pitch) * (1 - sm(0.06, 0.40, this.hit.t)); pitch = clamp(pitch, -FP.gazeDown * D, FP.gazeUp * D);
    // critically damped: the head has weight, it never jerks
    const spring = (x, v, to, tau) => { const w = 2 / tau, a = (to - x) * w * w - 2 * w * v; const nv = v + a * dt; return [x + nv * dt, nv]; }; [this.yaw, this.vy = 0] = spring(this.yaw, this.vy || 0, yaw, FP.headTime * 2); [this.pitch, this.vp = 0] = spring(this.pitch, this.vp || 0, pitch, FP.headTime * (tossing ? 0.42 : high > 0.18 ? 1.0 : 1.8));
    if (!Number.isFinite(this.yaw + this.pitch + e.x + e.y + e.z)) { console.error('first person: invalid view, reset'); this.reset(); this.yaw = 0; this.pitch = -FP.rest * D; e.set(me.pos.x, FP.eye, me.pos.z); }      // one bad number must never leave an empty picture
    this.shake_ = Math.max(0, this.shake_ - dt * 4); const c = this.cam; c.position.copy(e); c.rotation.set(this.pitch, -this.yaw, 0, 'YXZ'); const nz = clamp((9.5 - Math.abs(me.pos.z)) / 4, 0, 1); this.netW = (this.netW || 0) + (nz - (this.netW || 0)) * (1 - Math.exp(-3 * dt)); const near = serving || this.hit ? 1 : pl ? sm(1.0, 0.30, (pl.tContact - time) / ts) : this.over; this.nearW = (this.nearW ?? 1) + (near - (this.nearW ?? 1)) * (1 - Math.exp(-(near > (this.nearW ?? 1) ? 7 : 3) * dt)); const f = (this.aspect < 1.5 ? FP.fov + 8 : FP.fov) + Math.max(FP.fovNear * this.nearW, FP.fovNet * this.netW); if (Math.abs(c.fov - f) > 0.005 || c.near !== 0.05) { c.fov = f; c.near = 0.05; c.updateProjectionMatrix(); }
  }
}
