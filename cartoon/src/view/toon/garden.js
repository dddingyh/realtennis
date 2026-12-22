// "Seaside garden" tennis club: a clean, soft 3D-cartoon stage around a real-size court. Original design, procedural.
// Same interface as view/venue.js: group, crowd {applause, ovation, startWave}, addMark, setBoard, setLed, update, dispose.
import * as THREE from 'three';
import { COURT } from '../../../../src/config.js';
import { canvasTex, mulberry32 } from '../gfx.js';
import { soft, shade } from './mats.js';
export const SUN = new THREE.Vector3(0.55, 0.72, 0.36).normalize();
export const THEMES = {
  hard: { court: '#4f93d8', court2: '#4589cf', out: '#6cc3a4', out2: '#63b999', line: '#ffffff', wall: '#2f6fb3', dust: '#dce9f2', mark: '#2f6fae', ground: '#8fd08a', name: '海湾花园球场' },
  clay: { court: '#e08a5c', court2: '#d98254', out: '#cf7549', out2: '#c86e43', line: '#fff6ea', wall: '#2f7d66', dust: '#f0a67e', mark: '#b5623a', ground: '#93cf86', name: '红土花园球场' },
  grass: { court: '#8bcf6e', court2: '#7cc261', out: '#6db458', out2: '#66ab52', line: '#ffffff', wall: '#3b6fb0', dust: '#bfe39d', mark: '#5b9a45', ground: '#84c878', name: '青草花园球场' },
};
const BX = 10.6, BZ = 18.6, lerp = (a, b, t) => a + (b - a) * t;
function courtTex(th, surface) {
  const P = 56, W = Math.round(BX * 2 * P), H = Math.round(BZ * 2 * P), rnd = mulberry32(5);
  return canvasTex(W, H, (g) => {
    const X = (x) => (x + BX) * P, Z = (z) => (z + BZ) * P, hl = COURT.halfLength, dw = COURT.doublesHalfWidth, sw = COURT.singlesHalfWidth, sl = COURT.serviceLineDist;
    g.fillStyle = th.out; g.fillRect(0, 0, W, H); if (surface === 'grass') for (let i = 0; i < 16; i++) if (i % 2) { g.fillStyle = th.out2; g.fillRect(0, i * H / 16, W, H / 16); }
    g.fillStyle = th.court; g.fillRect(X(-dw), Z(-hl), dw * 2 * P, hl * 2 * P);
    if (surface === 'grass') for (let i = 0; i < 12; i++) if (i % 2) { g.fillStyle = th.court2; g.fillRect(X(-dw + i * dw / 6), Z(-hl), dw / 6 * P, hl * 2 * P); }
    for (let i = 0; i < 260; i++) { const x = rnd() * W, y = rnd() * H, r = 30 + rnd() * 120, q = g.createRadialGradient(x, y, 0, x, y, r), c = rnd() < 0.5 ? '255,255,255' : '10,30,60'; q.addColorStop(0, `rgba(${c},0.022)`); q.addColorStop(1, `rgba(${c},0)`); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); }           // soft paint variation
    for (let i = 0; i < (surface === 'hard' ? 9000 : 26000); i++) { g.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,20,40,0.05)'; const s = surface === 'grass' ? 1.2 : 1.6; g.fillRect(rnd() * W, rnd() * H, s, surface === 'grass' ? 5 : s); }
    if (surface !== 'hard') for (const z of [-hl, hl]) { const q = g.createRadialGradient(X(0), Z(z), 0, X(0), Z(z), 3.2 * P); q.addColorStop(0, surface === 'grass' ? 'rgba(214,190,120,0.38)' : 'rgba(255,214,180,0.22)'); q.addColorStop(1, 'rgba(214,190,120,0)'); g.fillStyle = q; g.save(); g.translate(X(0), Z(z)); g.scale(1, 0.42); g.translate(-X(0), -Z(z)); g.fillRect(0, Z(z) - 4 * P, W, 8 * P); g.restore(); }
    g.fillStyle = th.line; const ln = (x0, z0, x1, z1, w = 0.075) => { const a = Math.min(x0, x1) - w / 2, b = Math.max(x0, x1) + w / 2, c = Math.min(z0, z1) - w / 2, d = Math.max(z0, z1) + w / 2; g.fillRect(X(a), Z(c), (b - a) * P, (d - c) * P); };
    for (const s of [-1, 1]) { ln(-dw, s * hl, dw, s * hl, 0.11); ln(s * dw, -hl, s * dw, hl); ln(s * sw, -hl, s * sw, hl); ln(-sw, s * sl, sw, s * sl); ln(0, s * hl, 0, s * (hl - 0.25)); } ln(0, -sl, 0, sl);
  });
}
/** Merge coloured parts into one mesh (vertex colours). */
class Kit {
  constructor() { this.P = []; this.N = []; this.C = []; this.I = []; this.n = 0; this.c = new THREE.Color(); }
  add(g, color, x = 0, y = 0, z = 0, { ry = 0, rx = 0, rz = 0, s = 1, sx = 1, sy = 1, sz = 1 } = {}) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(s * sx, s * sy, s * sz)), q = g.clone().applyMatrix4(m); this.c.set(color); const p = q.attributes.position, nn = q.attributes.normal;
    for (let i = 0; i < p.count; i++) { this.P.push(p.getX(i), p.getY(i), p.getZ(i)); this.N.push(nn.getX(i), nn.getY(i), nn.getZ(i)); this.C.push(this.c.r, this.c.g, this.c.b); } if (q.index) for (let i = 0; i < q.index.count; i++) this.I.push(q.index.getX(i) + this.n); else for (let i = 0; i < p.count; i++) this.I.push(i + this.n); this.n += p.count; q.dispose(); return this;
  }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3)); g.setIndex(this.I); return g; }
}
/** Box with rounded edges. */
function rbox(w, h, d, r = 0.08, seg = 2) { const g = new THREE.BoxGeometry(w, h, d, seg + 1, seg + 1, seg + 1), p = g.attributes.position, v = new THREE.Vector3(), c = new THREE.Vector3(), n = g.attributes.normal; r = Math.min(r, w / 2, h / 2, d / 2); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const f = (x, H) => { const u = x / H; return Math.sign(u) * (Math.abs(u) > 0.99 ? H : Math.min(H, H - r + r * Math.abs(u) * 0.0 + (Math.abs(u) - 0.5) * 0)); }; void f; c.set(THREE.MathUtils.clamp(v.x, -w / 2 + r, w / 2 - r), THREE.MathUtils.clamp(v.y, -h / 2 + r, h / 2 - r), THREE.MathUtils.clamp(v.z, -d / 2 + r, d / 2 - r)); v.sub(c); if (v.lengthSq() > 1e-10) { v.normalize(); n.setXYZ(i, v.x, v.y, v.z); c.addScaledVector(v, r); } p.setXYZ(i, c.x, c.y, c.z); } return g; }
const S = (r, a = 18, b = 14) => new THREE.SphereGeometry(r, a, b), CY = (a, b, h, n = 16) => new THREE.CylinderGeometry(a, b, h, n), CO = (r, h, n = 20) => new THREE.ConeGeometry(r, h, n);

class Crowd {
  constructor(seats) {
    this.group = new THREE.Group(); const n = this.n = seats.length, rnd = mulberry32(21), body = new THREE.CapsuleGeometry(0.2, 0.26, 3, 10), head = S(0.165, 12, 8), hair = S(0.178, 10, 7); hair.translate(0, 0.022, -0.018);
    const M = () => soft('#ffffff', { rim: 0.22 }); this.mats = [M(), M(), M()]; this.body = new THREE.InstancedMesh(body, this.mats[0], n); this.head = new THREE.InstancedMesh(head, this.mats[1], n); this.hair = new THREE.InstancedMesh(hair, this.mats[2], n); this.geos = [body, head, hair];
    const cl = ['#ff8a70', '#ffd15c', '#7fc8f0', '#ffffff', '#8bd3a8', '#f7a8c4', '#b79be8', '#5f8fd6', '#ffb067'], sk = ['#f5cda9', '#e8b48c', '#c98b62', '#8d5a3c', '#fbe0cf'], hr = ['#3b2a22', '#6a4226', '#23242c', '#d9a35a', '#c9643a', '#e9e2d4'], c = new THREE.Color(); this.s = seats.map((q) => ({ ...q, ph: rnd() * 6.28, e: 0.6 + rnd() * 0.8 }));
    for (let i = 0; i < n; i++) { this.body.setColorAt(i, c.set(cl[(rnd() * cl.length) | 0])); this.head.setColorAt(i, c.set(sk[(rnd() * sk.length) | 0])); this.hair.setColorAt(i, c.set(hr[(rnd() * hr.length) | 0])); } for (const m of [this.body, this.head, this.hair]) { m.frustumCulled = false; m.receiveShadow = true; this.group.add(m); }
    this.t = 0; this.cheer = 0; this.wave = -1; this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._p = new THREE.Vector3(); this._o = new THREE.Vector3(1, 1, 1); this.look = 0; this.acc = 1; this.update(0.016, null);
  }
  applause(k = 1, s = 2) { this.cheer = Math.max(this.cheer, k * Math.min(1.6, s * 0.5)); } ovation(k = 1) { this.cheer = Math.max(this.cheer, 1.2 + k); } startWave() { this.wave = 0; }
  update(dt, ball) {
    this.t += dt; this.cheer = Math.max(0, this.cheer - dt * 0.55); if (this.wave >= 0) { this.wave += dt * 9; if (this.wave > 60) this.wave = -1; } this.acc += dt; if (this.acc < 1 / 30) return; this.acc = 0; const k = Math.min(1, this.cheer);
    for (let i = 0; i < this.n; i++) { const q = this.s[i], w = this.wave >= 0 ? Math.max(0, 1 - Math.abs(q.x + q.z * 0.6 + 26 - this.wave) / 3) : 0, hop = k * q.e * Math.abs(Math.sin(this.t * 7.5 + q.ph)) * 0.2 + w * 0.32, br = 0.012 * Math.sin(this.t * 1.8 + q.ph); let ty = q.ry; if (ball) { let d = Math.atan2(ball.x - q.x, ball.z - q.z) - q.ry; d = Math.atan2(Math.sin(d), Math.cos(d)); ty += Math.max(-0.8, Math.min(0.8, d)); }
      this._q.setFromEuler(this._e.set(0, q.ry, k * 0.08 * Math.sin(this.t * 7.5 + q.ph))); this._m.compose(this._p.set(q.x, q.y + 0.34 + hop + br, q.z), this._q, this._o); this.body.setMatrixAt(i, this._m); this._q.setFromEuler(this._e.set(0, ty, 0)); this._m.compose(this._p.set(q.x, q.y + 0.86 + hop + br * 1.6, q.z), this._q, this._o); this.head.setMatrixAt(i, this._m); this.hair.setMatrixAt(i, this._m); }
    this.body.instanceMatrix.needsUpdate = this.head.instanceMatrix.needsUpdate = this.hair.instanceMatrix.needsUpdate = true;
  }
  dispose() { for (const g of this.geos) g.dispose(); for (const m of this.mats) m.dispose(); }
}

export class Garden {
  constructor(surface) {
    this.surface = surface; this.th = THEMES[surface] || THEMES.hard; this.group = new THREE.Group(); this.own = []; this.t = 0; this.sway = []; this.boardKey = ''; this._ground(); this._net(); this._walls(); const seats = this._stands(); this._nature(); this._props(); this._sky(); this._marks(); this.crowd = new Crowd(seats); this.group.add(this.crowd.group);
  }
  _o(o) { this.own.push(o); return o; }
  mesh(g, m, { cast = false, recv = false } = {}) { const q = new THREE.Mesh(this._o(g), this._o(m)); q.castShadow = cast; q.receiveShadow = recv; this.group.add(q); return q; }
  kit(k, o = {}) { return this.mesh(k.geo(), soft('#ffffff', { vertexColors: true, rim: 0.2, ...(o.mat || {}) }), { cast: o.cast !== false, recv: o.recv !== false }); }
  _ground() {
    const tex = this._o(courtTex(this.th, this.surface)); const c = this.mesh(new THREE.PlaneGeometry(BX * 2, BZ * 2).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: tex }), { recv: true }); c.name = 'court';
    const g = this.mesh(new THREE.CircleGeometry(75, 64).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: this.th.ground }), { recv: true }); g.position.y = -0.05;
    const k = new Kit(); k.add(rbox(BX * 2 + 1.5, 0.06, BZ * 2 + 1.5, 0.03, 1), '#f3e9d6', 0, -0.035, 0); this.kit(k, { cast: false });
  }
  _net() {
    const w = COURT.doublesHalfWidth + 0.914, tex = this._o(canvasTex(1024, 96, (g, W, H) => { g.clearRect(0, 0, W, H); g.strokeStyle = 'rgba(30,46,70,0.62)'; g.lineWidth = 1.6; for (let x = 0; x < W; x += 7) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); } for (let y = 0; y < H; y += 7.4) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); } }));
    const hAt = (x) => lerp(0.914, 1.07, Math.min(1, Math.abs(x) / w) ** 1.6), g = new THREE.PlaneGeometry(w * 2, 1, 40, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) > 0 ? hAt(p.getX(i)) : 0.02); g.computeVertexNormals(); const n = this.mesh(g, new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false })); n.renderOrder = 1; this.netMesh = n;
    const pts = Array.from({ length: 21 }, (_, i) => { const x = lerp(-w, w, i / 20); return new THREE.Vector3(x, hAt(x) - 0.03, 0); }), band = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.036, 8); band.scale(1, 1, 0.55); const k = new Kit(); k.add(band, '#ffffff'); for (const s of [-1, 1]) { k.add(CY(0.055, 0.055, 1.12, 14), this.th.wall, s * w, 0.56, 0); k.add(S(0.075), '#ffd15c', s * w, 1.14, 0); } k.add(rbox(0.055, 0.9, 0.02, 0.008, 1), '#ffffff', 0, 0.45, 0); this.kit(k);
  }
  _walls() {
    const k = new Kit(), W = this.th.wall, X = BX + 0.55, Z = BZ + 0.55, panel = (x, z, len, ry) => { k.add(rbox(len, 1.0, 0.16, 0.06, 2), W, x, 0.5, z, { ry }); k.add(rbox(len + 0.02, 0.09, 0.22, 0.04, 1), '#ffffff', x, 1.03, z, { ry }); };
    for (let i = -2; i <= 2; i++) panel(i * 4.44, -Z, 4.38, 0); for (const s of [-1, 1]) for (let i = -3; i <= 3; i++) if (i !== 0 || s > 0) panel(s * X, i * 5.4, 5.3, Math.PI / 2);
    this.kit(k); const tx = this._o(canvasTex(2048, 128, (g, Wd, H) => { g.clearRect(0, 0, Wd, H); g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 66px system-ui, "PingFang SC", sans-serif'; g.fillText('SEASIDE GARDEN CUP', Wd / 2, H / 2 + 4); g.font = '600 46px system-ui, "PingFang SC", sans-serif'; for (const x of [0.12, 0.88]) g.fillText(this.th.name, Wd * x, H / 2 + 4); g.fillStyle = '#ffd15c'; for (const x of [0.27, 0.73]) { g.beginPath(); g.arc(Wd * x, H / 2, 17, 0, 7); g.fill(); g.strokeStyle = W; g.lineWidth = 4; for (const d of [-17, 17]) { g.beginPath(); g.arc(Wd * x + d * 1.25, H / 2, 17, 0, 7); g.save(); g.clip(); g.restore(); } } }));
    const t = this.mesh(new THREE.PlaneGeometry(21, 1.3), new THREE.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false })); t.position.set(0, 0.5, -Z + 0.095);
    // hedges behind the walls, with small flowers
    const h = new Kit(), rnd = mulberry32(8), G = ['#5fb56a', '#6cc074', '#55a862'], F = ['#ffffff', '#ffb3c7', '#ffd15c', '#ff8a70']; const hedge = (x, z) => { h.add(S(0.62, 12, 9), G[(rnd() * 3) | 0], x + (rnd() - 0.5) * 0.2, 0.72 + rnd() * 0.12, z + (rnd() - 0.5) * 0.2, { sy: 0.95 + rnd() * 0.25 }); for (let i = 0; i < 2; i++) { const a = rnd() * 6.28, e = 0.4 + rnd() * 0.9; h.add(S(0.06, 6, 5), F[(rnd() * 4) | 0], x + Math.cos(a) * Math.cos(e) * 0.6, 0.78 + Math.sin(e) * 0.62, z + Math.sin(a) * Math.cos(e) * 0.6); } }; for (let x = -10.8; x <= 10.8; x += 0.85) hedge(x, -Z - 0.85); this.kit(h);
  }
  _stands() {
    const k = new Kit(), seats = [], rnd = mulberry32(3), wood = '#f6ead2', ST = this.th.wall;
    const row = (cx, cz, len, dirx, dirz, ry, rows, y0 = 0.35) => { for (let r = 0; r < rows; r++) { const d = r * 0.95, y = y0 + r * 0.52, x = cx + dirx * d, z = cz + dirz * d; k.add(rbox(len, y + 0.1, 0.96, 0.07, 1), r % 2 ? '#ffffff' : wood, x, (y + 0.1) / 2 - 0.05, z, { ry }); k.add(rbox(len - 0.3, 0.09, 0.42, 0.04, 1), ST, x + dirx * 0.12, y + 0.14, z + dirz * 0.12, { ry }); const n = Math.floor((len - 0.7) / 0.62); for (let i = 0; i < n; i++) { if (rnd() < 0.14) continue; const u = (i - (n - 1) / 2) * 0.62 + (rnd() - 0.5) * 0.08; seats.push({ x: x + Math.cos(ry) * u + dirx * 0.1, y: y + 0.08, z: z - Math.sin(ry) * u + dirz * 0.1, ry: Math.atan2(-dirx, -dirz) }); } } };
    row(-6.6, -BZ - 3.1, 8.2, 0, -1, 0, 5); row(6.6, -BZ - 3.1, 8.2, 0, -1, 0, 5); for (const s of [-1, 1]) { row(s * (BX + 2.1), -8.6, 11.6, s, 0, Math.PI / 2, 5); row(s * (BX + 2.1), 5.8, 11.6, s, 0, Math.PI / 2, 5); }
    // striped sun sails over the side stands
    for (const s of [-1, 1]) for (const z of [-8.6, 5.8]) { const x = s * (BX + 4.6); for (let i = 0; i < 6; i++) k.add(rbox(5.4, 0.07, 2.02, 0.03, 1), i % 2 ? '#ffffff' : s > 0 ? '#ff9a7d' : '#ffd15c', x, 4.75, z - 5.05 + i * 2.02, { rz: s * 0.13 }); for (const q of [-5.6, 5.6]) for (const o of [-2.3, 2.5]) k.add(CY(0.055, 0.055, 4.9, 10), '#ffffff', x + s * o, 2.4, z + q); }
    this.kit(k); return seats;
  }
  _nature() {
    const rnd = mulberry32(12), k = new Kit(), G = ['#58b06a', '#66bd74', '#79c97c', '#4fa56a'], tree = (x, z, s) => { k.add(CY(0.13, 0.2, 1.9, 10), '#a9764f', x, 0.95 * s, z, { s }); const c = G[(rnd() * 4) | 0], c2 = shade(c, 1.08); for (const [a, b, d, r] of [[0, 2.7, 0, 1.15], [0.75, 2.25, 0.25, 0.8], [-0.72, 2.3, -0.1, 0.84], [0.1, 2.2, 0.75, 0.8], [0.0, 3.45, 0.05, 0.78], [0.15, 2.3, -0.75, 0.78]]) k.add(S(r, 12, 9), b > 3 ? c2 : c, x + a * s, b * s, z + d * s, { s }); };
    for (const [x, z, s] of [[-13.4, -26.5, 1.3], [-17.5, -23, 1.5], [13.6, -26.8, 1.35], [18.2, -23.6, 1.5], [-20.5, -16, 1.35], [20.8, -15.5, 1.4], [-21.5, -1.5, 1.5], [21.6, -1, 1.45], [-20.6, 13, 1.4], [20.8, 13.5, 1.5], [-1.4, -26.8, 1.0], [2.0, -27.3, 1.2], [-25, -26, 1.7], [25.5, -27, 1.7]]) tree(x, z, s);
    const cyp = (x, z, h) => { k.add(CO(0.62, h, 14), '#3f9563', x, h / 2 + 0.4, z); k.add(S(0.6, 12, 9), '#3f9563', x, 0.75, z); }; for (const x of [-10.4, 10.4]) { cyp(x, -22.2, 4.6); cyp(x * 1.13, -21.4, 3.7); }
    this.kit(k);
    // sea, islands, sails
    const sea = this.mesh(new THREE.PlaneGeometry(900, 420).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#59b9dd' })); sea.position.set(0, -2.2, -255); const sh = new Kit(); sh.add(new THREE.CylinderGeometry(76, 82, 2.6, 60), '#f3e2bd', 0, -1.45, 0); this.kit(sh, { cast: false });
    const far = new Kit(), isl = (x, z, r, h, c) => far.add(S(1, 26, 14), c, x, -3, z, { sx: r, sy: h, sz: r * 0.6 }); isl(-120, -330, 95, 30, '#9fcfc4'); isl(-40, -390, 120, 40, '#aed8d3'); isl(110, -350, 110, 34, '#9ccbc6'); isl(210, -310, 80, 25, '#94c6bd'); isl(-215, -300, 80, 22, '#93c5ba'); for (const [x, z, s] of [[-52, -150, 1], [30, -190, 1.25], [88, -160, 0.95], [-105, -200, 1.2]]) { far.add(rbox(7, 1.1, 2.4, 0.5, 2), '#ffffff', x, -1.6, z, { s }); far.add(CO(2.6, 8, 3), '#fff6e6', x + 0.4, 3.4 * s, z, { s, sz: 0.12, ry: 0.5 }); far.add(CO(1.6, 5.6, 3), '#ff9a7d', x - 2 * s, 2.4 * s, z, { s, sz: 0.12, ry: 0.5 }); }
    const f = this.mesh(far.geo(), new THREE.MeshLambertMaterial({ vertexColors: true })); f.frustumCulled = false;
  }
  _props() {
    const k = new Kit(), X = BX - 0.75; // umpire chair with an umpire, benches, parasols, ball baskets, planters
    { const x = -COURT.doublesHalfWidth - 1.75, w = '#ffffff'; for (const [a, b] of [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]]) k.add(CY(0.035, 0.045, 1.75, 8), w, x + a, 0.86, b, { rz: a * 0.12, rx: -b * 0.12 }); for (const y of [0.45, 0.95, 1.4]) k.add(rbox(0.72, 0.05, 0.08, 0.02, 1), w, x + 0.38, y, 0, { ry: Math.PI / 2 }); k.add(rbox(0.74, 0.09, 0.74, 0.04, 1), '#ffd15c', x, 1.75, 0); k.add(rbox(0.1, 0.8, 0.74, 0.05, 1), '#ffd15c', x - 0.34, 2.1, 0);
      k.add(new THREE.CapsuleGeometry(0.19, 0.3, 6, 14), '#2f4a78', x - 0.02, 2.13, 0); k.add(S(0.17), '#f5cda9', x + 0.02, 2.62, 0); k.add(S(0.182), '#6a4226', x - 0.005, 2.65, 0, { sy: 0.92 }); k.add(rbox(0.16, 0.12, 0.42, 0.05, 1), '#f7f7f4', x + 0.28, 1.88, 0); }
    for (const z of [-3.6, 3.6]) { const x = -X; k.add(rbox(0.55, 0.09, 2.5, 0.04, 1), '#ffffff', x, 0.45, z); for (const q of [-1, 1]) k.add(rbox(0.45, 0.42, 0.08, 0.03, 1), '#cfd8de', x, 0.21, z + q); k.add(rbox(0.42, 0.3, 0.62, 0.1, 2), z > 0 ? '#ff8a70' : '#5cc6b8', x, 0.65, z + 0.5); k.add(rbox(0.3, 0.05, 0.42, 0.02, 1), '#ffffff', x + 0.02, 0.52, z - 0.5); k.add(CY(0.035, 0.035, 2.7, 10), '#ffffff', x - 0.35, 1.35, z); for (let i = 0; i < 8; i++) { const g = new THREE.ConeGeometry(1.45, 0.55, 4, 1, true, i * Math.PI / 4, Math.PI / 4); k.add(g, i % 2 ? '#ffffff' : z > 0 ? '#ff8a70' : '#5cc6b8', x - 0.35, 2.75, z); } }
    for (const z of [-6.8, 6.8]) { k.add(CY(0.26, 0.2, 0.5, 16), '#ffffff', X, 0.25, z); for (let i = 0; i < 12; i++) k.add(S(0.075, 8, 6), '#dff25a', X + Math.cos(i * 2.4) * 0.14 * (i % 3) * 0.6, 0.5 + (i % 2) * 0.06, z + Math.sin(i * 2.4) * 0.14 * (i % 3) * 0.6); }
    for (const [x, z] of [[-X, -BZ + 1.2], [X, -BZ + 1.2]]) { k.add(CY(0.42, 0.32, 0.6, 18), '#e88a63', x, 0.3, z); k.add(S(0.5, 14, 11), '#5fb56a', x, 0.95, z); for (let i = 0; i < 8; i++) k.add(S(0.07, 7, 5), i % 2 ? '#ffb3c7' : '#ffffff', x + Math.cos(i * 0.8) * 0.4, 1.12 + (i % 3) * 0.07, z + Math.sin(i * 0.8) * 0.4); }
    this.kit(k);
    // bunting between tall poles behind the far court; it sways
    const b = new Kit(), col = ['#ff8a70', '#ffd15c', '#5cc6b8', '#7fb7ff', '#ffffff']; for (const [x0, x1, z, y] of [[-10.5, -3.4, -BZ - 1.9, 4.5], [3.4, 10.5, -BZ - 1.9, 4.5]]) { for (const x of [x0, x1]) b.add(CY(0.05, 0.06, y + 0.3, 10), '#ffffff', x, y / 2, z); const N = 13; for (let i = 0; i < N; i++) { const u = (i + 0.5) / N, x = lerp(x0, x1, u), yy = y - 0.55 * (1 - (2 * u - 1) ** 2); const g = new THREE.ConeGeometry(0.21, 0.4, 3); b.add(g, col[i % 5], x, yy - 0.2, z, { rx: Math.PI, sz: 0.12, ry: Math.PI / 6 }); } } this.kit(b);
    // scoreboard
    const c = this.boardC = document.createElement('canvas'); c.width = 768; c.height = 288; this.boardT = this._o(new THREE.CanvasTexture(c)); this.boardT.colorSpace = THREE.SRGBColorSpace; const s = new Kit(); s.add(rbox(5.4, 2.15, 0.25, 0.14, 3), '#ffffff', 0, 3.1, -BZ - 5.6); for (const x of [-1.9, 1.9]) s.add(CY(0.09, 0.1, 2.4, 10), '#ffffff', x, 1.1, -BZ - 5.6); this.kit(s); const p = this.mesh(new THREE.PlaneGeometry(5.05, 1.83), new THREE.MeshBasicMaterial({ map: this.boardT })); p.position.set(0, 3.1, -BZ - 5.46); this.setBoard({ names: ['你', '对手'], sets: [], games: [0, 0], points: ['0', '0'], server: 0, msg: '' });
  }
  _sky() {
    const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { sun: { value: SUN } }, vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }', fragmentShader: `varying vec3 d; uniform vec3 sun; void main(){ vec3 n = normalize(d); float h = clamp(n.y, -0.1, 1.0); vec3 c = mix(vec3(0.80,0.92,0.98), vec3(0.36,0.68,0.94), smoothstep(0.0, 0.5, h)); c = mix(c, vec3(1.0,0.95,0.84), 0.55 * smoothstep(0.16, -0.02, h)); c += vec3(1.0,0.9,0.7) * 0.22 * pow(max(dot(n, sun), 0.0), 10.0); gl_FragColor = vec4(c, 1.0); }` }); const s = this.mesh(new THREE.SphereGeometry(620, 32, 20), m); s.renderOrder = -10; s.frustumCulled = false;
    const k = new Kit(), rnd = mulberry32(44); this.clouds = []; for (let i = 0; i < 11; i++) { const c = new Kit(), n = 5 + ((rnd() * 4) | 0); for (let j = 0; j < n; j++) { const u = j / (n - 1) * 2 - 1; c.add(S(1, 14, 10), '#ffffff', u * 15, (1 - u * u) * 5 * (0.6 + rnd() * 0.6), (rnd() - 0.5) * 5, { sx: 7.5 - 2.5 * Math.abs(u), sy: 5.2 - 2 * Math.abs(u), sz: 5 }); } const q = this.mesh(c.geo(), new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#b9d6ea', emissiveIntensity: 0.45 })); q.position.set((rnd() - 0.5) * 620, 52 + rnd() * 95, -300 - rnd() * 190); q.scale.setScalar(0.8 + rnd() * 1.1); this.clouds.push(q); } void k;
  }
  _marks() { this.marks = []; this.mi = 0; const t = this._o(canvasTex(64, 64, (g) => { const q = g.createRadialGradient(32, 32, 4, 32, 32, 30); q.addColorStop(0, 'rgba(255,255,255,0.9)'); q.addColorStop(0.7, 'rgba(255,255,255,0.5)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); })); for (let i = 0; i < 14; i++) { const m = this.mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, color: this.th.mark, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); m.position.y = 0.006; m.visible = false; this.marks.push(m); } }
  addMark(x, z, sp = 20) { const m = this.marks[this.mi = (this.mi + 1) % this.marks.length]; m.position.x = x; m.position.z = z; m.scale.set(0.16, 1, 0.16 + Math.min(0.22, sp * 0.008)); m.visible = true; m.material.opacity = this.surface === 'hard' ? 0.35 : 0.6; }
  setLed() { /* no LED ribbon in the garden */ }
  setBoard(b) {
    const key = JSON.stringify(b); if (key === this.boardKey) return; this.boardKey = key; const c = this.boardC, g = c.getContext('2d'), W = c.width, H = c.height; g.fillStyle = '#254a78'; g.fillRect(0, 0, W, H); g.textBaseline = 'middle'; g.font = '700 58px system-ui, "PingFang SC", sans-serif';
    for (let i = 0; i < 2; i++) { const y = 62 + i * 92; g.fillStyle = i ? '#2d568a' : '#315d96'; g.beginPath(); g.roundRect(18, y - 40, W - 36, 80, 18); g.fill(); g.fillStyle = '#ffffff'; g.textAlign = 'left'; g.fillText(b.names[i], 78, y + 3); if (b.server === i) { g.fillStyle = '#e4f55e'; g.beginPath(); g.arc(48, y, 12, 0, 7); g.fill(); } g.textAlign = 'center'; let x = W - 70; g.fillStyle = '#ffd15c'; g.fillText(b.points[i], x, y + 3); x -= 110; g.fillStyle = '#ffffff'; g.fillText(b.games[i], x, y + 3); g.fillStyle = 'rgba(255,255,255,0.65)'; for (const s of [...(b.sets || [])].reverse()) { x -= 74; g.fillText(s[i], x, y + 3); } }
    g.fillStyle = 'rgba(255,255,255,0.8)'; g.font = '600 38px system-ui, "PingFang SC", sans-serif'; g.textAlign = 'center'; g.fillText(b.msg || this.th.name, W / 2, H - 42); this.boardT.needsUpdate = true;
  }
  update(dt, state) { this.t += dt; const b = state && state.ball && state.ball.pos; this.crowd.update(dt, b); for (let i = 0; i < this.clouds.length; i++) { const c = this.clouds[i]; c.position.x += dt * (0.6 + i * 0.08); if (c.position.x > 340) c.position.x = -340; } }
  dispose() { this.crowd.dispose(); for (const o of this.own) o.dispose && o.dispose(); }
}
