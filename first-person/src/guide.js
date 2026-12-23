// First person: a ring in the air where the ball will be met. It closes on the ball's size at the moment to hit; its colour names the side.
import * as THREE from 'three';
export const SIDE_COLOR = { fh: '#d9f24a', bh: '#59c8ff', smash: '#ff9b52' };
export class ContactGuide {
  constructor() {
    this.group = new THREE.Group(); this.group.visible = false; const mat = (o) => new THREE.MeshBasicMaterial({ transparent: true, opacity: o, side: THREE.DoubleSide, depthWrite: false, depthTest: false, toneMapped: false });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.965, 1, 72), mat(0.85)); this.core = new THREE.Mesh(new THREE.RingGeometry(0.105, 0.125, 48), mat(0.95)); this.group.add(this.ring, this.core); this.ring.renderOrder = this.core.renderOrder = 7; this.p = new THREE.Vector3(); this.id = null; this.a = 0;
  }
  update(dt, state, i, cam) {
    const pl = state && state.players[i].plan, swung = state && state.players[i].anim.name === 'swing', t = pl ? pl.tContact - state.time : 9, on = pl && t < 1.35 && t > -0.12 && !swung; this.a += ((on ? 1 : 0) - this.a) * (1 - Math.exp(-14 * dt)); this.group.visible = this.a > 0.02; if (!this.group.visible) { this.id = null; return; }
    if (pl) { const c = pl.contact; if (this.id === null) this.p.set(c.x, c.y, c.z); else this.p.lerp(this._t.set(c.x, c.y, c.z), 1 - Math.exp(-12 * dt)); this.id = 1; const col = SIDE_COLOR[pl.kind === 'smash' ? 'smash' : pl.side]; this.ring.material.color.set(col); this.core.material.color.set(col); this.ring.scale.setScalar(0.125 + 0.62 * Math.max(0, t)); }
    this.group.position.copy(this.p); this.group.quaternion.copy(cam.quaternion); this.ring.material.opacity = 0.8 * this.a; this.core.material.opacity = 0.9 * this.a;
  }
}
ContactGuide.prototype._t = new THREE.Vector3();
