// 3D-cartoon tennis player, about four and a half heads tall: smooth bending limbs, clean clothes, simple friendly face, sculpted hair volumes.
// Original design, everything procedural. createCharacter(look) -> { object3d, update(playerState, dtReal, ctx), setLook, dispose }.
import * as THREE from 'three';
import { soft, shade } from './mats.js';
import { Motion, DIM } from './moves.js';

export const DEFAULT_LOOKS = [
  { id: 'nova', name: '小诺', skin: '#f3c4a0', hair: '#5a3826', shirt: '#ff6b57', trim: '#ffffff', shorts: '#2f4a78', shoes: '#ffffff', accent: '#ffd15c', hairStyle: 'swept', headwear: 'band', racket: '#ff6b57' },
  { id: 'mika', name: '米卡', skin: '#f7d3b8', hair: '#e0a458', shirt: '#5cc6b8', trim: '#ffffff', shorts: '#ffffff', shoes: '#ff9a8a', accent: '#ff9a8a', hairStyle: 'pony', headwear: 'visor', skirt: true, racket: '#5cc6b8' },
  { id: 'theo', name: '阿特', skin: '#8d5a3c', hair: '#2a1d18', shirt: '#ffc845', trim: '#2f3d66', shorts: '#2f3d66', shoes: '#ffffff', accent: '#ff7a59', hairStyle: 'curly', racket: '#ffc845' },
  { id: 'lin', name: '小林', skin: '#f5cda9', hair: '#23242c', shirt: '#f7f7f4', trim: '#4a7dd6', shorts: '#4a7dd6', shoes: '#4a7dd6', accent: '#4a7dd6', hairStyle: 'short', racket: '#4a7dd6' },
  { id: 'rosa', name: '罗莎', skin: '#c98b62', hair: '#3b2219', shirt: '#b07be0', trim: '#ffffff', shorts: '#6a4aa8', shoes: '#ffe27a', accent: '#ffe27a', hairStyle: 'bun', skirt: true, racket: '#b07be0' },
  { id: 'finn', name: '芬恩', skin: '#f8d8c2', hair: '#d9703a', shirt: '#4fa36a', trim: '#f5edd6', shorts: '#f5edd6', shoes: '#ffffff', accent: '#4fa36a', hairStyle: 'swept', headwear: 'cap', racket: '#4fa36a' },
  { id: 'yuki', name: '小雪', skin: '#fbe0cf', hair: '#3c4a6b', shirt: '#ff93b5', trim: '#ffffff', shorts: '#ffffff', shoes: '#ffffff', accent: '#7fb7ff', hairStyle: 'bob', skirt: true, racket: '#ff93b5' },
  { id: 'kofi', name: '科菲', skin: '#6b4230', hair: '#1c1512', shirt: '#3f8fd9', trim: '#ffffff', shorts: '#1f2f4d', shoes: '#ff7a59', accent: '#ffffff', hairStyle: 'buzz', headwear: 'band', racket: '#ff7a59' },
];
const BASE = { ...DEFAULT_LOOKS[0], headwear: 'none', skirt: false };
const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.max(a, Math.min(b, x)), sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** A tube with rounded ends that bends smoothly through a joint. rad(t) -> radius for t in 0..1 along the limb; range = part of the limb it covers. */
class Limb {
  constructor(mat, rad, { rings = 14, seg = 14, from = 0, to = 1, capA = true, capB = true, bend = 0.34 } = {}) {
    this.rad = rad; this.R = rings; this.S = seg; this.from = from; this.to = to; this.bend = bend; this.capA = capA ? 3 : 0; this.capB = capB ? 3 : 0; this.n = rings + this.capA + this.capB;
    const g = this.geo = new THREE.BufferGeometry(); this.p = new Float32Array(this.n * (seg + 1) * 3); this.q = new Float32Array(this.p.length);
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(this.q, 3).setUsage(THREE.DynamicDrawUsage));
    const ix = []; for (let i = 0; i < this.n - 1; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; ix.push(a, a + 1, b, b, a + 1, b + 1); } g.setIndex(ix); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 50);
    this.mesh = new THREE.Mesh(g, mat); this.mesh.castShadow = true; this.mesh.frustumCulled = false;
  }
  update(a, b, c) {
    const { p, q, S, R, n, capA, capB } = this, l1 = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1e-5, l2 = Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]) || 1e-5, L = l1 + l2, k = this.bend * Math.min(l1, l2);
    const at = (t, o) => { let s = t * L; const e = s - l1;                                    // straight - quadratic corner - straight
      if (e < -k) { const u = s / l1; for (let i = 0; i < 3; i++) o[i] = a[i] + (b[i] - a[i]) * u; } else if (e > k) { const u = e / l2; for (let i = 0; i < 3; i++) o[i] = b[i] + (c[i] - b[i]) * u; }
      else { const u = (e + k) / (2 * k), w = 1 - u; for (let i = 0; i < 3; i++) { const P = b[i] + (a[i] - b[i]) * k / l1, Q = b[i] + (c[i] - b[i]) * k / l2; o[i] = w * w * P + 2 * w * u * b[i] + u * u * Q; } } return o; };
    const C = [0, 0, 0], D = [0, 0, 0], T = [0, 0, 0], U = this.U || (this.U = [0, 0, 0]); let V = [0, 0, 0], first = true, v = 0;
    for (let i = 0; i < n; i++) {
      let t, r, off = 0, slope = 0;
      if (i < capA) { const w = (i + 0.02) / capA * Math.PI / 2; t = this.from; r = this.rad(0) * Math.sin(w); off = -this.rad(0) * Math.cos(w); slope = -Math.cos(w); }
      else if (i >= capA + R) { const w = (n - 1 - i + 0.02) / capB * Math.PI / 2; t = this.to; r = this.rad(1) * Math.sin(w); off = this.rad(1) * Math.cos(w); slope = Math.cos(w); }
      else { const u = (i - capA) / (R - 1); t = lerp(this.from, this.to, u); r = this.rad(u); }
      at(clamp(t - 0.012, 0, 1), C); at(clamp(t + 0.012, 0, 1), D); for (let q2 = 0; q2 < 3; q2++) T[q2] = D[q2] - C[q2]; const tl = Math.hypot(...T) || 1; T[0] /= tl; T[1] /= tl; T[2] /= tl; at(t, C);
      if (first) { const ref = Math.abs(T[2]) < 0.85 ? [0, 0, 1] : [1, 0, 0]; U[0] = ref[0]; U[1] = ref[1]; U[2] = ref[2]; first = false; }
      const d = U[0] * T[0] + U[1] * T[1] + U[2] * T[2]; U[0] -= d * T[0]; U[1] -= d * T[1]; U[2] -= d * T[2]; const ul = Math.hypot(...U) || 1; U[0] /= ul; U[1] /= ul; U[2] /= ul;
      V = [T[1] * U[2] - T[2] * U[1], T[2] * U[0] - T[0] * U[2], T[0] * U[1] - T[1] * U[0]];
      for (let j = 0; j <= S; j++, v += 3) { const w = j / S * Math.PI * 2, cs = Math.cos(w), sn = Math.sin(w), nx = U[0] * cs + V[0] * sn, ny = U[1] * cs + V[1] * sn, nz = U[2] * cs + V[2] * sn, m = Math.sqrt(Math.max(0, 1 - slope * slope));
        p[v] = C[0] + nx * r + T[0] * off; p[v + 1] = C[1] + ny * r + T[1] * off; p[v + 2] = C[2] + nz * r + T[2] * off; q[v] = nx * m + T[0] * slope; q[v + 1] = ny * m + T[1] * slope; q[v + 2] = nz * m + T[2] * slope; }
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.normal.needsUpdate = true;
  }
}
/** Trunk: elliptical rings from the hem to the neck, twisted between pelvis and shoulders. prof: [height 0..1, half width, half depth, twist 0..1] */
class Trunk {
  constructor(mat, prof, seg = 22) {
    this.prof = prof; this.S = seg; const n = prof.length, g = this.geo = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * (seg + 1) * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * (seg + 1) * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const ix = []; for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; ix.push(a, b, a + 1, b, b + 1, a + 1); } g.setIndex(ix); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 50);
    this.mesh = new THREE.Mesh(g, mat); this.mesh.castShadow = true; this.mesh.frustumCulled = false;
  }
  /** skirt: {x, z, rx, rz} = where the thighs are; the cloth opens and swings with them. */
  update(o, skirt = null) {
    const { prof, S } = this, P = this.geo.attributes.position.array, Q = this.geo.attributes.normal.array, a = o.pelvis, b = o.chest, n = prof.length; let v = 0;
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz), ux = dx / L, uy = dy / L, uz = dz / L;
    for (let i = 0; i < n; i++) {
      let [h, rx, rz, tw] = prof[i], cx = a[0] + dx * h, cy = a[1] + dy * h, cz = a[2] + dz * h; if (h < 0) { cx = a[0]; cz = a[2]; cy = a[1] + L * h; }
      if (skirt && h < -0.08) { const w = sm(-0.08, -0.5, h); rx = Math.max(rx, lerp(rx, skirt.rx, w)); rz = Math.max(rz, lerp(rz, skirt.rz, w)); cx += skirt.x * w; cz += skirt.z * w; }
      const y = skirt && h < -0.08 ? lerp(o.pelvisYaw, 0, sm(-0.08, -0.5, h)) : lerp(o.pelvisYaw, o.chestYaw, tw), up = sm(0, 0.5, h), c = Math.cos(y), s = Math.sin(y);
      const X = [c, 0, -s], tx = ux * up, tz = uz * up, ty = 1 - up + uy * up;                                               // ring plane follows the bent spine
      const d = X[0] * tx + X[2] * tz, ax = [X[0] - d * tx, -d * ty, X[2] - d * tz], al = Math.hypot(...ax); ax[0] /= al; ax[1] /= al; ax[2] /= al; const az = [ax[1] * tz - ax[2] * ty, ax[2] * tx - ax[0] * tz, ax[0] * ty - ax[1] * tx];
      const p0 = prof[Math.max(0, i - 1)], p1 = prof[Math.min(n - 1, i + 1)], sl = -((p1[1] + p1[2]) - (p0[1] + p0[2])) * 0.5 / Math.max(0.02, (p1[0] - p0[0]) * L);
      for (let j = 0; j <= S; j++, v += 3) { const w = j / S * Math.PI * 2, cs = Math.cos(w), sn = Math.sin(w), ex = Math.sign(cs) * Math.pow(Math.abs(cs), 0.86) * rx, ez = Math.sign(sn) * Math.pow(Math.abs(sn), 0.86) * rz;
        P[v] = cx + ax[0] * ex + az[0] * ez; P[v + 1] = cy + ax[1] * ex + az[1] * ez; P[v + 2] = cz + ax[2] * ex + az[2] * ez;
        let nx = ax[0] * cs / rx + az[0] * sn / rz, ny = ax[1] * cs / rx + az[1] * sn / rz, nz = ax[2] * cs / rx + az[2] * sn / rz; const l = Math.hypot(nx, ny, nz); nx = nx / l + tx * sl; ny = ny / l + ty * sl; nz = nz / l + tz * sl; const m = Math.hypot(nx, ny, nz); Q[v] = nx / m; Q[v + 1] = ny / m; Q[v + 2] = nz / m; }
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.normal.needsUpdate = true;
  }
}
const ball = (r, w = 24, h = 18) => new THREE.SphereGeometry(r, w, h);
function deform(g, f) { const p = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); f(v); p.setXYZ(i, v.x, v.y, v.z); } g.computeVertexNormals(); return g; }
function profile(rad) { const n = rad.length - 1; return (t) => { const x = clamp(t, 0, 1) * n, i = Math.min(n - 1, Math.floor(x)), u = x - i; return lerp(rad[i], rad[i + 1], u * u * (3 - 2 * u)); }; }

// ---- head: x left, y up, z forward; origin = centre
const HR = DIM.head;
function headGeo() { return deform(ball(1, 36, 28), (v) => { const y = v.y; const jaw = sm(0.15, -0.95, y); v.x *= HR * (0.98 - 0.2 * jaw); v.z = v.z * HR * (0.98 - 0.12 * jaw) + (v.z > 0 ? 0.012 * jaw : 0.01); v.y = y * HR * 1.06; }); }
/** Hair shell: outside the head where there is hair, inside it (hidden) elsewhere; line(az) = hairline height for an azimuth (0 = front). */
function hairShell(line, vol, { back = 1, top = 1 } = {}) {
  return deform(ball(1, 48, 34), (v) => { const az = Math.atan2(v.x, v.z), y = v.y, k = sm(line(az) - 0.1, line(az) + 0.1, y), r = lerp(0.9, 1.055 + vol * (0.55 + 0.45 * sm(-0.6, 0.9, y)), k); v.x *= HR * 0.99 * r; v.z *= HR * 0.99 * r * (v.z < 0 ? back : 1); v.y *= HR * 1.06 * lerp(0.92, 1.05 + vol * top, k); });
}
const lock = (g, x, y, z, rx, ry, rz, sx, sy, sz) => { const s = ball(1, 14, 10); s.scale(sx, sy, sz); const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)); m.setPosition(x, y, z); s.applyMatrix4(m); g.push(s); };
function merge(list) { let n = 0, m = 0; for (const g of list) { n += g.attributes.position.count; m += g.index.count; } const P = new Float32Array(n * 3), N = new Float32Array(n * 3), I = new Uint32Array(m); let a = 0, b = 0; for (const g of list) { P.set(g.attributes.position.array, a * 3); N.set(g.attributes.normal.array, a * 3); for (let i = 0; i < g.index.count; i++) I[b + i] = g.index.array[i] + a; a += g.attributes.position.count; b += g.index.count; g.dispose(); } const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(P, 3)); o.setAttribute('normal', new THREE.BufferAttribute(N, 3)); o.setIndex(new THREE.BufferAttribute(I, 1)); return o; }
const HAIR = {
  short: () => { const g = [hairShell((a) => { const f = Math.abs(a); return f < 1.0 ? 0.42 - 0.06 * Math.cos(a * 3) : lerp(0.42, -0.32, sm(1.0, 1.7, f)); }, 0.07)]; for (let i = -2; i <= 2; i++) lock(g, i * 0.05 + 0.01, HR * 0.66 - Math.abs(i) * 0.008, HR * 0.8, 0.5, i * 0.25, -0.35, 0.034, 0.05, 0.026); return g; },
  swept: () => { const g = [hairShell((a) => { const f = Math.abs(a); return f < 1.0 ? 0.5 + 0.1 * Math.sin(a * 1.5) : lerp(0.5, -0.38, sm(1.0, 1.75, f)); }, 0.1, { top: 1.3 })]; for (let i = 0; i < 6; i++) { const u = i / 5; lock(g, lerp(0.12, -0.11, u), HR * (0.92 + 0.14 * Math.sin(u * 2.4)), HR * (0.62 - 0.16 * u), 0.35, 0.2, 0.9 - 0.5 * u, 0.045, 0.085 - 0.02 * u, 0.045); } return g; },
  buzz: () => [hairShell((a) => { const f = Math.abs(a); return f < 1.0 ? 0.5 : lerp(0.5, -0.2, sm(1.0, 1.6, f)); }, 0.0)],
  curly: () => { const g = [hairShell((a) => { const f = Math.abs(a); return f < 1.0 ? 0.46 : lerp(0.46, -0.25, sm(1.0, 1.7, f)); }, 0.1)]; for (let i = 0; i < 70; i++) { const y = 1 - (i + 0.5) / 70 * 1.25, a = i * 2.39996, r = Math.sqrt(Math.max(0, 1 - y * y)), z = r * Math.cos(a), x = r * Math.sin(a); if (z > 0.35 && y < 0.55) continue; if (y < -0.05 && z > -0.1) continue; const q = HR * 1.13; lock(g, x * q, y * q * 1.06, z * q, 0, 0, 0, 0.043, 0.043, 0.043); } return g; },
  bob: () => { const g = [hairShell((a) => { const f = Math.abs(a); return f < 0.75 ? 0.3 - 0.05 * Math.cos(a * 4) : lerp(0.3, -0.98, sm(0.75, 1.15, f)); }, 0.13, { back: 1.06 })]; for (const s of [-1, 1]) lock(g, s * HR * 0.98, -HR * 0.5, 0.01, 0.1, 0, s * 0.1, 0.05, 0.13, 0.085); lock(g, 0, -HR * 0.55, -HR * 0.72, 0, 0, 0, 0.16, 0.12, 0.08); return g; },
  pony: () => { const g = [hairShell((a) => { const f = Math.abs(a); return f < 0.95 ? 0.4 + 0.1 * Math.abs(Math.sin(a)) : lerp(0.44, -0.45, sm(0.95, 1.8, f)); }, 0.07)]; for (const s of [-1, 1]) lock(g, s * HR * 0.93, -HR * 0.05, HR * 0.42, 0, 0, s * 0.12, 0.02, 0.085, 0.024); lock(g, 0.05, HR * 0.72, HR * 0.72, 0.6, 0.3, 0.9, 0.035, 0.09, 0.03); return g; },
  bun: () => { const g = [hairShell((a) => { const f = Math.abs(a); return f < 0.95 ? 0.46 : lerp(0.46, -0.4, sm(0.95, 1.8, f)); }, 0.05)]; lock(g, 0, HR * 1.12, -HR * 0.55, 0, 0, 0, 0.092, 0.085, 0.092); return g; },
};
function racketParts() {
  const f = []; const oval = new THREE.CatmullRomCurve3(Array.from({ length: 24 }, (_, i) => { const a = i / 24 * Math.PI * 2; return new THREE.Vector3(Math.sin(a) * 0.128, 0.5 + Math.cos(a) * 0.168, 0); }), true); f.push(new THREE.TubeGeometry(oval, 48, 0.0125, 10, true));
  for (const s of [-1, 1]) f.push(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0.17, 0), new THREE.Vector3(s * 0.03, 0.27, 0), new THREE.Vector3(s * 0.085, 0.372, 0)), 10, 0.012, 8)); f.push(new THREE.CylinderGeometry(0.0135, 0.015, 0.12, 12).translate(0, 0.13, 0));
  const grip = new THREE.CylinderGeometry(0.017, 0.0185, 0.2, 12).translate(0, 0, 0); const st = []; for (let i = -5; i <= 5; i++) { const x = i * 0.0215, h = 0.16 * Math.sqrt(Math.max(0, 1 - (x / 0.122) ** 2)); st.push(new THREE.BoxGeometry(0.0022, h * 2, 0.0022).translate(x, 0.5, 0)); } for (let i = -7; i <= 7; i++) { const y = i * 0.0215, w = 0.122 * Math.sqrt(Math.max(0, 1 - (y / 0.162) ** 2)); st.push(new THREE.BoxGeometry(w * 2, 0.0022, 0.0022).translate(0, 0.5 + y, 0)); }
  return { frame: merge(f), grip, strings: merge(st) };
}
const TRAIL = 18;

export function createCharacter(look, opts = {}) {
  void opts; let L = { ...BASE, ...(look || {}) };
  const object3d = new THREE.Group(); object3d.name = 'Player3D'; const mot = new Motion(); let parts = null, last = null, blink = 2, mood = 'calm', moodT = 0;
  const own = []; const M = (c, o) => { const m = soft(c, o); own.push(m); return m; };
  const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _m = new THREE.Matrix4();
  const mesh = (g, m, cast = true) => { const q = new THREE.Mesh(g, m); q.castShadow = cast; q.frustumCulled = false; return q; };

  function build() {
    dispose(); const rig = new THREE.Group(); object3d.add(rig);
    const skin = M(L.skin, { rim: 0.32 }), shirt = M(L.shirt), trim = M(L.trim), shorts = M(L.shorts), hair = M(L.hair, { rim: 0.4, gloss: 0.8 }), shoe = M(L.shoes), sole = M('#f2f2f2'), accent = M(L.accent), sock = M('#ffffff');
    const P = parts = { rig, arm: [], sleeve: [], cuff: [], leg: [], pant: [], sock: [], hand: [], shoe: [] };
    // trunk
    const f = L.skirt; P.trunk = new Trunk(shirt, [[-0.1, 0.05, 0.05, 0], [-0.095, 0.15, 0.118, 0], [-0.06, 0.156, 0.123, 0.02], [0.1, 0.142, 0.112, 0.12], [0.34, f ? 0.126 : 0.134, 0.103, 0.36], [0.58, f ? 0.142 : 0.152, 0.111, 0.68], [0.78, f ? 0.166 : 0.178, 0.115, 0.9], [0.9, f ? 0.176 : 0.19, 0.106, 1], [0.98, f ? 0.158 : 0.17, 0.092, 1], [1.05, 0.105, 0.077, 1], [1.095, 0.06, 0.062, 1]]);
    P.hem = new Trunk(trim, [[-0.098, 0.1525, 0.1205, 0], [-0.055, 0.158, 0.125, 0.02], [-0.03, 0.1555, 0.123, 0.03]]); P.collar = new Trunk(trim, [[1.045, 0.098, 0.079, 1], [1.075, 0.074, 0.068, 1], [1.1, 0.062, 0.064, 1], [1.115, 0.05, 0.056, 1]], 18);
    P.hips = new Trunk(shorts, f ? [[-0.52, 0.2, 0.19, 0], [-0.46, 0.196, 0.186, 0], [-0.33, 0.182, 0.165, 0], [-0.2, 0.164, 0.138, 0], [-0.08, 0.146, 0.114, 0], [0.05, 0.13, 0.1, 0]] : [[-0.27, 0.03, 0.05, 0], [-0.25, 0.09, 0.085, 0], [-0.19, 0.142, 0.115, 0], [-0.1, 0.15, 0.119, 0], [0.05, 0.13, 0.1, 0]]);
    if (f) { P.hips.mesh.material.side = THREE.DoubleSide; P.skirtHem = new Trunk(accent, [[-0.525, 0.203, 0.193, 0], [-0.485, 0.2, 0.19, 0]]); }
    P.neck = new Limb(skin, () => 0.052, { rings: 5, seg: 12 });
    for (let i = 0; i < 2; i++) {
      P.arm[i] = new Limb(skin, profile([0.05, 0.047, 0.043, 0.041, 0.034, 0.03]), { from: 0.3, rings: 12 }); P.sleeve[i] = new Limb(shirt, profile([0.062, 0.064, 0.062, 0.066]), { to: 0.38, rings: 7, capB: false }); P.cuff[i] = new Limb(trim, () => 0.0675, { from: 0.35, to: 0.385, rings: 3, capA: false, capB: false });
      P.leg[i] = new Limb(skin, profile([0.078, 0.068, 0.056, 0.057, 0.05, 0.037]), { from: 0.2, rings: 14 }); if (!f) P.pant[i] = new Limb(shorts, profile([0.09, 0.093, 0.093, 0.1]), { to: 0.42, rings: 8, capB: false }); else P.pant[i] = new Limb(shorts, () => 0.082, { to: 0.2, rings: 5 });
      P.sock[i] = new Limb(sock, profile([0.044, 0.0425, 0.042]), { from: 0.83, to: 1, rings: 4, capA: false });
      const hg = new THREE.Group(); const palm = mesh(deform(ball(1, 18, 14), (v) => { v.x *= 0.03; v.y *= 0.05; v.z *= 0.044; }), skin), th = mesh(deform(ball(1, 12, 10), (v) => { v.x *= 0.0145; v.y *= 0.032; v.z *= 0.0145; }), skin); th.position.set(0.018, 0.012, 0.036); th.rotation.x = 0.7; hg.add(palm, th); P.hand[i] = hg;
      const sg = new THREE.Group(), up = mesh(deform(ball(1, 24, 18), (v) => { const z = v.z; v.y = v.y > 0 ? v.y * (0.062 - 0.026 * sm(-0.1, 0.9, z)) : v.y * 0.03; v.x *= 0.05 + 0.007 * sm(-0.4, 0.6, z); v.z = z * 0.118 + 0.038; }), shoe), so = mesh(deform(ball(1, 24, 10), (v) => { v.y *= 0.016; v.x *= 0.055 + 0.005 * sm(-0.4, 0.6, v.z); v.z = v.z * 0.124 + 0.04; }), sole), ac = mesh(deform(ball(1, 14, 10), (v) => { v.x *= 0.057; v.y *= 0.014; v.z *= 0.03; }), accent); up.position.y = -0.04; so.position.y = -0.06; ac.position.set(0, -0.03, 0.02); sg.add(up, so, ac); P.shoe[i] = sg;
      rig.add(P.arm[i].mesh, P.sleeve[i].mesh, P.cuff[i].mesh, P.leg[i].mesh, P.pant[i].mesh, P.sock[i].mesh, hg, sg);
    }
    rig.add(P.trunk.mesh, P.hem.mesh, P.collar.mesh, P.hips.mesh, P.neck.mesh); if (P.skirtHem) rig.add(P.skirtHem.mesh);
    // head
    const H = P.head = new THREE.Group(); H.add(mesh(headGeo(), skin)); for (const s of [-1, 1]) { const e = mesh(deform(ball(1, 14, 12), (v) => { v.x *= 0.022; v.y *= 0.043; v.z *= 0.03; }), skin); e.position.set(s * HR * 0.97, -0.012, -0.005); e.rotation.y = s * 0.35; H.add(e); }
    const nose = mesh(deform(ball(1, 14, 12), (v) => { v.x *= 0.017; v.y *= 0.015; v.z *= 0.018; }), M(shade(L.skin, 0.97), { rim: 0.2 }), false); nose.position.set(0, -0.032, HR * 0.985); H.add(nose);
    const dark = new THREE.MeshBasicMaterial({ color: '#2b211f' }), white = new THREE.MeshBasicMaterial({ color: '#ffffff' }), lip = new THREE.MeshBasicMaterial({ color: shade(L.skin, 0.5) }), inside = new THREE.MeshBasicMaterial({ color: '#7a2f35' }), brow = M(shade(L.hair, 0.8), { rim: 0 }), blush = new THREE.MeshBasicMaterial({ color: '#ff8f7d', transparent: true, opacity: 0.26, depthWrite: false }); own.push(dark, white, lip, inside, blush);
    P.eye = []; P.brow = []; const onFace = (o, x, y, lift = 0) => { const X = x / HR, Y = y / (HR * 1.06), z = Math.sqrt(Math.max(0.05, 1 - X * X - Y * Y)) * HR * 0.985 + lift; o.position.set(x, y, z); o.rotation.set(-Y * 0.8, X * 0.95, 0); H.add(o); return o; };
    for (const s of [-1, 1]) {
      const e = new THREE.Group(), pu = mesh(deform(ball(1, 18, 14), (v) => { v.x *= 0.0245; v.y *= 0.039; v.z *= 0.009; }), dark, false), hi = mesh(ball(0.0095, 10, 8), white, false), h2 = mesh(ball(0.005, 8, 6), white, false); hi.position.set(0.007, 0.015, 0.0065); h2.position.set(-0.007, -0.014, 0.0075); e.add(pu, hi, h2); P.eye.push(onFace(e, s * 0.068, 0.006, -0.001));
      const b = mesh(new THREE.CapsuleGeometry(0.0065, 0.04, 4, 8).rotateZ(Math.PI / 2), brow, false); b.userData.s = s; P.brow.push(onFace(b, s * 0.07, 0.06, 0.003)); const c = mesh(new THREE.CircleGeometry(0.03, 20), blush, false); onFace(c, s * 0.108, -0.05, 0.007);
    }
    P.smile = mesh(new THREE.TorusGeometry(0.03, 0.0042, 6, 16, Math.PI * 0.8).rotateZ(Math.PI * 1.1), lip, false); onFace(P.smile, 0, -0.068, 0.0015); P.mouth = mesh(new THREE.CircleGeometry(0.026, 22), inside, false); onFace(P.mouth, 0, -0.088, 0.0035);
    if (HAIR[L.hairStyle]) H.add(mesh(merge(HAIR[L.hairStyle]()), hair)); if (L.hairStyle === 'pony') { P.tail = new Limb(hair, profile([0.03, 0.058, 0.055, 0.04, 0.012]), { rings: 12, bend: 0.8 }); rig.add(P.tail.mesh); P.tailV = [[0, 0, 0], [0, 0, 0]]; const tie = mesh(new THREE.TorusGeometry(0.03, 0.012, 8, 16), accent); tie.position.set(0, HR * 0.5, -HR * 1.1); tie.rotation.x = 0.9; H.add(tie); }
    if (L.headwear === 'band') { const b = mesh(new THREE.TorusGeometry(HR * 1.075, 0.017, 10, 40).rotateX(Math.PI / 2), accent); b.scale.set(1, 1.7, 1.02); b.position.y = HR * 0.5; b.rotation.x = -0.12; b.scale.x *= 0.93; b.scale.z *= 0.93; H.add(b); }
    if (L.headwear === 'cap' || L.headwear === 'visor') { const cm = accent, br = mesh(deform(ball(1, 28, 12), (v) => { const z = v.z; v.y = v.y * 0.011 - 0.02 * v.x * v.x; v.x *= HR * 0.86; v.z = z * 0.12; }), cm); br.position.set(0, HR * 0.52, HR * 1.12); br.rotation.x = 0.16; H.add(br);
      if (L.headwear === 'cap') { const c = mesh(deform(ball(1, 36, 22), (v) => { const k = sm(0.3, 0.42, v.y); v.x *= HR * lerp(0.9, 1.15, k); v.z *= HR * lerp(0.9, 1.17, k); v.y *= HR * lerp(0.9, 1.22, k); }), cm); H.add(c); const bt = mesh(ball(0.014, 10, 8), trim); bt.position.y = HR * 1.23; H.add(bt); } else { const b = mesh(new THREE.TorusGeometry(HR * 1.06, 0.018, 10, 40).rotateX(Math.PI / 2), cm); b.scale.set(0.95, 1.5, 0.97); b.position.y = HR * 0.48; b.rotation.x = -0.05; H.add(b); } }
    rig.add(H);
    // racket + swing trail
    const R = P.racket = new THREE.Group(), rk = racketParts(); R.add(mesh(rk.frame, M(L.racket, { gloss: 1.4 })), mesh(rk.grip, M('#2e2e36')), mesh(rk.strings, M('#fbfbf5', { rim: 0 }), false)); rig.add(R); own.push(rk.frame, rk.grip, rk.strings);
    const tg = P.tg = new THREE.BufferGeometry(); P.tp = new Float32Array(TRAIL * 6); P.tc = new Float32Array(TRAIL * 8).fill(1); tg.setAttribute('position', new THREE.BufferAttribute(P.tp, 3).setUsage(THREE.DynamicDrawUsage)); tg.setAttribute('color', new THREE.BufferAttribute(P.tc, 4).setUsage(THREE.DynamicDrawUsage)); const ti = []; for (let i = 0; i < TRAIL - 1; i++) ti.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); tg.setIndex(ti); tg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 50); const tm = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }); P.trail = new THREE.Mesh(tg, tm); P.trail.frustumCulled = false; P.trail.renderOrder = 4; rig.add(P.trail); own.push(tg, tm); P.hist = [];
  }
  function dispose() { if (parts) { parts.rig.traverse((q) => { if (q.geometry) q.geometry.dispose(); }); object3d.remove(parts.rig); } for (const m of own) m.dispose(); own.length = 0; parts = null; }

  const axes = (o, A, N) => { _y.set(A[0], A[1], A[2]).normalize(); _z.set(N[0], N[1], N[2]); _z.addScaledVector(_y, -_z.dot(_y)).normalize(); _x.crossVectors(_y, _z); _m.makeBasis(_x, _y, _z); o.quaternion.setFromRotationMatrix(_m); };
  function face(ps, o, dt) {
    const P = parts, n = ps.anim.name; let want = 'calm'; if (n === 'swing' && o.phase > 0.36 && o.phase < 0.75 || n === 'serve') want = 'effort'; else if (n === 'celebrate') want = 'happy'; else if (n === 'dejected') want = 'sad'; else if (o.speed > 3) want = 'focus';
    if (want !== mood && (moodT > 0.12 || want === 'effort')) { mood = want; moodT = 0; } moodT += dt; blink -= dt; if (blink < -0.13) blink = 1.8 + Math.random() * 3; const bl = blink < 0 ? Math.max(0.08, Math.abs(blink + 0.065) / 0.065) : 1;
    const open = mood === 'happy' ? 0.35 : mood === 'effort' ? 0.72 : mood === 'sad' ? 0.7 : 1; for (const e of P.eye) e.scale.y = lerp(e.scale.y, open * bl, 1 - Math.exp(-40 * dt));
    for (const b of P.brow) { const s = b.userData.s, a = mood === 'effort' || mood === 'focus' ? -0.32 : mood === 'sad' ? 0.35 : 0.06, y = 0.06 + (mood === 'happy' ? 0.01 : mood === 'effort' ? -0.008 : 0); b.rotation.z = lerp(b.rotation.z, -s * a, 0.3); b.position.y = lerp(b.position.y, y, 0.3); }
    const mo = mood === 'effort' ? 0.8 : mood === 'happy' ? 1 : 0; P.mouth.scale.set(mood === 'happy' ? 1.1 : 0.72, Math.max(0.001, lerp(P.mouth.scale.y, mo * 0.85, 0.35)), 1); P.mouth.visible = P.mouth.scale.y > 0.06; P.smile.visible = !P.mouth.visible; P.smile.scale.set(mood === 'focus' ? 0.6 : 1, mood === 'sad' ? -0.8 : mood === 'focus' ? 0.25 : 1, 1); P.smile.position.y = mood === 'sad' ? -0.095 : -0.068;
  }
  const api = {
    object3d, get look() { return L; }, motion: mot,
    update(ps, dt, ctx = {}) {
      last = ps; const o = mot.update(ps, Math.max(1e-4, dt), { ball: ctx.ballPos, plan: !!ps.plan || (ps.anim.prep || 0) > 0 }), P = parts, dom = ps.hand === 'L' ? 1 : -1;
      object3d.position.set(ps.pos.x, 0, ps.pos.z); object3d.rotation.y = mot.yaw;
      P.trunk.update(o); P.hem.update(o); P.collar.update(o); let sk = null; if (P.skirtHem) { const q = [0, 1].map((i) => [lerp(o.hipJ[i][0], o.knee[i][0], 0.52), lerp(o.hipJ[i][2], o.knee[i][2], 0.52)]); const mx = (q[0][0] + q[1][0]) / 2, mz = (q[0][1] + q[1][1]) / 2; sk = { x: mx - o.pelvis[0], z: mz - o.pelvis[2], rx: Math.abs(q[0][0] - q[1][0]) / 2 + 0.125, rz: Math.abs(q[0][1] - q[1][1]) / 2 + 0.135 }; P.sk = P.sk || { ...sk }; for (const c in sk) P.sk[c] += (sk[c] - P.sk[c]) * (1 - Math.exp(-16 * dt)); sk = P.sk; P.skirtHem.update(o, sk); } P.hips.update(o, sk);
      P.neck.update([o.chest[0], o.chest[1] - 0.02, o.chest[2]], [o.chest[0], o.chest[1] + 0.04, o.chest[2] + 0.005], [o.head[0], o.head[1] - HR * 0.75, o.head[2] - 0.02]);
      for (let i = 0; i < 2; i++) {
        P.arm[i].update(o.sh[i], o.el[i], o.hand[i]); P.sleeve[i].update(o.sh[i], o.el[i], o.hand[i]); P.cuff[i].update(o.sh[i], o.el[i], o.hand[i]); P.leg[i].update(o.hipJ[i], o.knee[i], o.foot[i]); P.pant[i].update(o.hipJ[i], o.knee[i], o.foot[i]); P.sock[i].update(o.hipJ[i], o.knee[i], o.foot[i]);
        const h = o.hand[i], e = o.el[i], g = P.hand[i], fw = [h[0] - e[0], h[1] - e[1], h[2] - e[2]], fl = Math.hypot(...fw) || 1; g.position.set(h[0] + fw[0] / fl * 0.02, h[1] + fw[1] / fl * 0.02, h[2] + fw[2] / fl * 0.02); axes(g, i === 0 || o.two > 0.5 ? [lerp(fw[0] / fl, o.racketA[0], 0.35), lerp(fw[1] / fl, o.racketA[1], 0.35), lerp(fw[2] / fl, o.racketA[2], 0.35)] : fw, [0.2, 0.15, 1]);
        const s = P.shoe[i], ft = o.foot[i]; s.position.set(ft[0], ft[1], ft[2]); s.rotation.set(o.footPitch[i], o.footYaw[i], 0, 'YXZ');
      }
      P.head.position.set(o.head[0], o.head[1], o.head[2]); P.head.rotation.set(-o.headPitch + o.tilt * 0.25, o.headYaw, 0, 'YXZ');
      P.racket.position.set(o.hand[0][0], o.hand[0][1], o.hand[0][2]); axes(P.racket, o.racketA, o.racketN);
      if (P.tail) { const y = o.headYaw, a = [o.head[0] - Math.sin(y) * HR * 1.1, o.head[1] + HR * 0.5, o.head[2] - Math.cos(y) * HR * 1.1], V = P.tailV, wantB = [a[0] - Math.sin(y) * 0.12, a[1] - 0.05, a[2] - Math.cos(y) * 0.12], wantC = [a[0] - Math.sin(y) * 0.14, a[1] - 0.27, a[2] - Math.cos(y) * 0.14]; const w = [ps.pos.x, ps.pos.z]; const dx = P.lp ? w[0] - P.lp[0] : 0, dz = P.lp ? w[1] - P.lp[1] : 0; P.lp = w; const lx = mot._local({ x: dx, z: dz }, 0), lz = mot._local({ x: dx, z: dz }, 1); for (let i = 0; i < 2; i++) { const W = i ? wantC : wantB, k = 1 - Math.exp(-(i ? 9 : 16) * dt); for (let q = 0; q < 3; q++) { if (!P.ti) V[i][q] = W[q]; V[i][q] -= q === 0 ? lx : q === 2 ? lz : 0; V[i][q] += (W[q] - V[i][q]) * k; } } P.ti = true; P.tail.update(a, V[0], V[1]); }
      // swing trail: only while the racket is fast, around and after contact
      const A = o.racketA, Hh = o.hand[0], tip = [Hh[0] + A[0] * 0.66, Hh[1] + A[1] * 0.66, Hh[2] + A[2] * 0.66], mid = [Hh[0] + A[0] * 0.36, Hh[1] + A[1] * 0.36, Hh[2] + A[2] * 0.36], fast = (ps.anim.name === 'swing' || ps.anim.name === 'serve') && o.phase > 0.33 && o.phase < 0.78 ? 1 : 0;
      P.hist.unshift([tip, mid, fast]); if (P.hist.length > TRAIL) P.hist.pop(); for (let i = 0; i < TRAIL; i++) { const q = P.hist[Math.min(i, P.hist.length - 1)]; for (let c = 0; c < 3; c++) { P.tp[i * 6 + c] = q[0][c]; P.tp[i * 6 + 3 + c] = q[1][c]; } const al = q[2] * Math.pow(1 - i / (TRAIL - 1), 1.6) * 0.5; P.tc[i * 8 + 3] = al; P.tc[i * 8 + 7] = al * 0.15; } P.tg.attributes.position.needsUpdate = true; P.tg.attributes.color.needsUpdate = true;
      face(ps, mot, dt); api.dom = dom;
    },
    setLook(n) { L = { ...BASE, ...(n || {}) }; build(); if (last) api.update(last, 0.016); },
    /** World position of the ball in the tossing hand / of the racket's sweet spot. */
    anchor(kind, out = new THREE.Vector3()) { const o = mot.out; if (kind === 'toss') out.set(o.hand[1][0], o.hand[1][1] + 0.075, o.hand[1][2] + 0.02); else out.set(o.hand[0][0] + o.racketA[0] * DIM.sweet, o.hand[0][1] + o.racketA[1] * DIM.sweet, o.hand[0][2] + o.racketA[2] * DIM.sweet); return out.applyAxisAngle(_y.set(0, 1, 0), mot.yaw).add(_x.set(object3d.position.x, 0, object3d.position.z)); },
    dispose() { dispose(); object3d.removeFromParent(); },
  };
  build(); return api;
}
export function getHandWorldPosition(ch, kind, out) { return ch.anchor(kind, out); }
