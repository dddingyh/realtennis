// Ball of the 3D-cartoon view: a real felt ball with its seam, turning about its true spin axis (slowed down so that the eye can follow),
// plus two orbiting arrows and a trail whose colour tells the spin: orange = topspin, blue = slice / backspin, white = flat.
import * as THREE from 'three';
import { BallView } from '../ball.js';
import { canvasTex } from '../gfx.js';
import { soft } from './mats.js';
export const SPIN_COL = { top: [1, 0.56, 0.2], back: [0.3, 0.68, 1], flat: [1, 1, 0.86] };
function seamTex() {
  const pts = []; for (let i = 0; i < 260; i++) { const t = i / 260 * Math.PI * 2, a = 0.75, b = 0.25, v = new THREE.Vector3(a * Math.cos(t) + b * Math.cos(3 * t), a * Math.sin(t) - b * Math.sin(3 * t), 2 * Math.sqrt(a * b) * Math.sin(2 * t) * 0.5 * 1.15); pts.push(v.normalize()); }
  return canvasTex(256, 128, (g, W, H) => { const im = g.createImageData(W, H), d = im.data, v = new THREE.Vector3(); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const th = (y + 0.5) / H * Math.PI, ph = (x + 0.5) / W * Math.PI * 2; v.set(-Math.cos(ph) * Math.sin(th), Math.cos(th), Math.sin(ph) * Math.sin(th)); let m = -1; for (const p of pts) { const q = p.dot(v); if (q > m) m = q; } const a = Math.acos(Math.min(1, m)), k = 1 - THREE.MathUtils.smoothstep(a, 0.1, 0.15), n = (Math.random() - 0.5) * 10, i = (y * W + x) * 4; d[i] = THREE.MathUtils.lerp(214 + n, 255, k); d[i + 1] = THREE.MathUtils.lerp(236 + n, 255, k); d[i + 2] = THREE.MathUtils.lerp(64 + n, 248, k); d[i + 3] = 255; } g.putImageData(im, 0, 0); }, { aniso: false });
}
function arrowGeo() {                                        // a tapering arc with a head, in the xy plane around z (turning = +)
  const P = [], I = [], N = 22, span = 1.75; for (let i = 0; i <= N; i++) { const u = i / N, a = u * span, w = 0.27 * u, z = 0; for (const s of [-1, 1]) P.push(Math.cos(a) * (1.62 + s * w * 0.5), Math.sin(a) * (1.62 + s * w * 0.5), z); if (i < N) { const k = i * 2; I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } } const b = P.length / 3; for (const [r, a] of [[1.62 - 0.33, span], [1.62 + 0.33, span], [1.62, span + 0.46]]) P.push(Math.cos(a) * r, Math.sin(a) * r, 0); I.push(b, b + 1, b + 2); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); return g;
}
export class Ball3D extends BallView {
  constructor() {
    super(); this.pivot.visible = false; this.felt = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 20), soft('#ffffff', { map: seamTex(), rim: 0.5, wrap: 0.6 })); this.felt.castShadow = true; this.group.add(this.felt);
    this.spinG = new THREE.Group(); this.arrowM = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }); const ag = arrowGeo(); for (let i = 0; i < 2; i++) { const m = new THREE.Mesh(ag, this.arrowM); m.rotation.z = i * Math.PI; m.renderOrder = 7; this.spinG.add(m); } this.group.add(this.spinG);
    this.turn = 0; this.kind = 'flat'; this.off = new THREE.Vector3(); this.pos = new THREE.Vector3(); this.held = false; this.showSpin = true; this._ax = new THREE.Vector3(0, 0, 1); this._qa = new THREE.Quaternion(); this._qb = new THREE.Quaternion(); this._vd = new THREE.Vector3(); this._tr = new THREE.Vector3(); this.col = [1, 1, 0.86]; this.glow.material.opacity = 0.3;
  }
  /** anchor: world position of the tossing hand while the ball is held (or null). */
  update(dt, state, camera, surface, anchor = null) {
    const b = state.ball; if (!b || b.visible === false) { super.update(dt, state, camera, surface); this.felt.visible = this.spinG.visible = false; return; } this.felt.visible = true;
    if (b.attach && anchor) { this.off.set(anchor.x - b.pos.x, anchor.y - b.pos.y, anchor.z - b.pos.z); this.held = true; } else { if (this.held) { this.held = false; this.trailValid = 0; } this.off.multiplyScalar(Math.exp(-9 * dt)); if (this.off.lengthSq() < 1e-5) this.off.set(0, 0, 0); }
    const real = b.pos, p = this.pos.set(real.x + this.off.x, real.y + this.off.y, real.z + this.off.z); b.pos = p; super.update(dt, state, camera, surface); b.pos = real; this.pivot.visible = false;
    const cam = camera.position, dist = Math.hypot(p.x - cam.x, p.y - cam.y, p.z - cam.z), r = b.attach ? 0.034 + 0.0030 * dist : 0.042 + 0.0045 * dist; this.felt.position.copy(p); const v = b.vel, sp = Math.hypot(v.x, v.y, v.z), q = this.squash;
    // stretch along the flight / squash on the bounce, applied in world space around the rotating ball
    const st = 1 + Math.min(0.3, sp * 0.006) + this.stretchT * 0.18; this.felt.scale.set(r * (1 + 0.32 * q), r * (1 - 0.42 * q), r * (1 + 0.32 * q)); void st;
    const w = b.spin || { x: 0, y: 0, z: 0 }, m = Math.hypot(w.x, w.y, w.z), vis = m > 4 ? 4 + 11 * Math.tanh(m / 230) : 0;
    if (vis && !b.attach) { this._ax.set(w.x / m, w.y / m, w.z / m); this._qa.setFromAxisAngle(this._ax, vis * dt); this.felt.quaternion.premultiply(this._qa); this.turn += vis * dt; }
    const vh = Math.hypot(v.x, v.z) + 1e-6, top = (w.x * v.z - w.z * v.x) / vh, rpm = top * 9.549; this.kind = b.attach || sp < 3 ? 'flat' : rpm > 1300 ? 'top' : rpm < -700 ? 'back' : 'flat'; const c = SPIN_COL[this.kind]; for (let i = 0; i < 3; i++) this.col[i] += (c[i] - this.col[i]) * (1 - Math.exp(-14 * dt));
    const on = this.showSpin && this.kind !== 'flat' && !b.attach && b.inPlay !== false; this.arrowM.opacity += ((on ? 1 : 0) - this.arrowM.opacity) * (1 - Math.exp(-12 * dt)); this.spinG.visible = this.arrowM.opacity > 0.02; this.arrowM.color.setRGB(this.col[0], this.col[1], this.col[2]);
    if (this.spinG.visible) { this.spinG.position.copy(p); this.spinG.scale.setScalar(r * 1.16); this._qa.setFromUnitVectors(this._vd.set(0, 0, 1), this._ax); this._qb.setFromAxisAngle(this._vd, this.turn % (Math.PI * 2)); this.spinG.quaternion.copy(this._qa).multiply(this._qb);
      // seen edge-on the arrows would be a line: tip the plane toward the camera a little
      this._tr.set(cam.x - p.x, cam.y - p.y, cam.z - p.z).normalize(); const d = this._tr.dot(this._ax); if (Math.abs(d) < 0.75) { const s = d < 0 ? -1 : 1, axis = this._vd.crossVectors(this._ax, this._tr).normalize(), ang = (Math.acos(Math.min(1, Math.abs(d))) - Math.acos(0.75)); this._qa.setFromAxisAngle(axis, s > 0 ? ang : -ang); this.spinG.quaternion.premultiply(this._qa); } }
    this.glow.material.color.setRGB(Math.min(1, this.col[0] + 0.2), Math.min(1, this.col[1] + 0.25), this.col[2]); this.glow.material.opacity = b.attach ? 0 : 0.13; this.glow.scale.setScalar(r * 3.4);
    const T = this.tCol; for (let i = 0; i < T.length; i += 4) { T[i] = this.col[0]; T[i + 1] = this.col[1]; T[i + 2] = this.col[2]; T[i + 3] *= 1.15; } this.trail.geometry.attributes.color.needsUpdate = true;
  }
}
