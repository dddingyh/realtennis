// Broadcast-style chase camera behind the near baseline with gentle follow, net zoom, serve framing, shake.
import * as THREE from 'three';

const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export class CameraRig {
  constructor(camera) {
    this.cam = camera;
    this.cfg = { z: 25.2, y: 6.7, fov: 32.5, lookZ: 1.2, lookY: 0.35 };
    this.s = { x: 0, y: this.cfg.y, z: this.cfg.z, fov: this.cfg.fov, lx: 0, ly: this.cfg.lookY, lz: this.cfg.lookZ, shake: 0, t: 0 };
    this.target = new THREE.Vector3();
    this.mode = 'menu';
    this.aspect = 16 / 9;
  }
  shake(a) { this.s.shake = Math.max(this.s.shake, a); }
  snap() { this.snapNext = true; }

  /** First person: eyes on the ball, the view turns a little with the shoulders. char = the player's own athlete. */
  first(dt, state, humanIdx, char) {
    const f = this.fp || (this.fp = { yaw: 0, pitch: 0, eye: new THREE.Vector3(), v: new THREE.Vector3(), on: false }), cam = this.cam, me = state.players[humanIdx], opp = state.players[1 - humanIdx], b = state.ball, ph = state.match && state.match.phase; char.eye(f.v);
    if (!f.on || f.eye.distanceTo(f.v) > 3) { f.eye.copy(f.v); f.on = true; f.yaw = f.pitch = 0; } const ke = 1 - Math.exp(-24 * dt); f.eye.x += (f.v.x - f.eye.x) * ke; f.eye.z += (f.v.z - f.eye.z) * ke; f.eye.y += (f.v.y - f.eye.y) * (1 - Math.exp(-9 * dt));
    const fz = me.pos.z > 0 ? -1 : 1, watch = b && b.visible !== false && !b.attach && (b.inPlay || ph === 'serving'), T = watch ? b.pos : { x: opp.pos.x * 0.7, y: 1.1, z: opp.pos.z };
    const dx = (T.x - f.eye.x) * -fz, dz = (T.z - f.eye.z) * fz, dy = T.y - f.eye.y, near = 1 - sstep(1.2, 5, Math.hypot(dx, dz));       // dx > 0 = to the player's right, dz > 0 = in front
    let yaw = clamp(Math.atan2(dx, Math.max(0.55, dz)), -0.95, 0.95) * (1 - 0.30 * near), pitch = clamp(Math.atan2(dy, Math.max(0.8, Math.hypot(dx, dz))), -0.72, 0.95) * (1 - 0.10 * near); yaw -= char.turn() * 0.20;
    const k = 1 - Math.exp(-8.5 * dt), lim = 4.2 * dt; f.yaw += clamp((yaw - f.yaw) * k, -lim, lim); f.pitch += clamp((pitch - 0.02 - f.pitch) * k, -lim, lim); this.s.shake = Math.max(0, this.s.shake - dt * 3.4); const a = this.s.shake * this.s.shake * 0.02, t = this.s.t += dt;
    cam.position.copy(f.eye); const cp = Math.cos(f.pitch), X = Math.sin(f.yaw + Math.sin(t * 61) * a) * cp * -fz, Z = Math.cos(f.yaw) * cp * fz; this.target.set(f.eye.x + X, f.eye.y + Math.sin(f.pitch + Math.sin(t * 73) * a), f.eye.z + Z); cam.up.set(0, 1, 0); cam.lookAt(this.target); cam.rotateZ(-char.turn() * 0.035);
    const far = sstep(9, 17, Math.hypot(dx, dz)) * (watch ? 1 : 0.6), tf = (this.aspect < 1.5 ? 70 : 62) - 8 * far; if (Math.abs(cam.fov - tf) > 0.01 || cam.near !== 0.06) { cam.fov = cam.near === 0.06 ? cam.fov + (tf - cam.fov) * (1 - Math.exp(-3 * dt)) : tf; cam.near = 0.06; cam.updateProjectionMatrix(); }
  }
  update(dt, state, humanIdx = 0) {
    if (this.fp && this.fp.on) { this.fp.on = false; this.snapNext = true; this.cam.near = 0.3; this.s.fov = 0; }
    const s = this.s, c = this.cfg; s.t += dt;
    let tx = 0, ty = c.y, tz = c.z, tf = c.fov, lx = 0, ly = c.lookY, lz = c.lookZ;
    if (this.mode === 'menu' || !state) {
      const t = s.t;
      tx = Math.sin(t * 0.17) * 4.5; ty = 5.6 + Math.sin(t * 0.11) * 0.5; tz = 21.5; lx = tx * 0.3; lz = -4; ly = 1.9; tf = 44;
    } else {
      const me = state.players[humanIdx];
      const ball = state.ball;
      const ballOn = ball && ball.visible !== false;
      const px = me ? me.pos.x : 0, pz = me ? me.pos.z : c.z;
      const bx = ballOn ? ball.pos.x : px;
      const netK = sstep(10.5, 4.5, pz);
      const backK = clamp(pz - 12.4, 0, 3);
      const focus = 0.5 * px + 0.22 * bx;
      tx = clamp(focus * 0.62, -3.3, 3.3);
      lx = clamp(focus * 0.5, -3.6, 3.6) * 0.8;
      tz = c.z - netK * 4.5; ty = c.y - netK * 0.4; tf = c.fov - netK * 3.5; lz = c.lookZ - netK * 6.0 + backK * 1.4;
      const ph = state.match && state.match.phase;
      if (ph === 'serve-prep' || ph === 'serving' || ph === 'changeover') {
        const mine = state.match.server === humanIdx;
        const k = ph === 'changeover' ? 0 : 1;
        if (mine) { tz -= 0.8 * k; ty -= 0.2 * k; tf -= 1.0 * k; lx = lx * 0.6; tx = tx * 0.7; }
        else { ty += 0.5 * k; tf += 0 * k; }
      }
      if (ph === 'match-over') { tx = Math.sin(s.t * 0.3) * 3.5; ty = c.y + 1.5; tf = c.fov + 3; }
    }
    // widen for narrow aspect ratios
    const asp = this.aspect;
    if (asp < 1.7) tf = (2 * Math.atan(Math.tan(tf * Math.PI / 360) * Math.pow(1.78 / Math.max(asp, 0.7), 0.75))) * 180 / Math.PI;
    const k = this.snapNext ? 1000 : 1; this.snapNext = false;
    s.x = damp(s.x, tx, 2.2 * k, dt); s.y = damp(s.y, ty, 1.5 * k, dt); s.z = damp(s.z, tz, 1.5 * k, dt);
    s.fov = damp(s.fov, tf, 2.0 * k, dt);
    s.lx = damp(s.lx, lx, 2.6 * k, dt); s.ly = damp(s.ly, ly, 2.0 * k, dt); s.lz = damp(s.lz, lz, 1.5 * k, dt);
    s.shake = Math.max(0, s.shake - dt * 2.4);
    const a = s.shake * s.shake, t = s.t;
    const cam = this.cam;
    cam.position.set(s.x + Math.sin(t * 61) * 0.06 * a, s.y + Math.sin(t * 73 + 1.3) * 0.05 * a, s.z + Math.sin(t * 53 + 2.1) * 0.05 * a);
    this.target.set(s.lx + Math.sin(t * 47) * 0.12 * a, s.ly, s.lz);
    cam.lookAt(this.target);
    if (Math.abs(cam.fov - s.fov) > 0.01) { cam.fov = s.fov; cam.updateProjectionMatrix(); }
  }
}
