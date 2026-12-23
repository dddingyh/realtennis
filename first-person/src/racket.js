// The player's racket, seen from very close: moulded frame with paint, bumper and grommet strip, throat with open bridge, 16x19 woven strings, wrapped grip,
// open for the athlete's hand to close around.
// Local frame = phone frame: x across the face, y grip -> tip (origin = middle of the hand), z = face normal. Metres, real size.
import * as THREE from 'three';

export const RACKET = { sweet: 0.46, tip: 0.605, butt: -0.082, cy: 0.437, rx: 0.1345, ry: 0.1735 };      // sweet spot, ends, centre and half axes of the frame's centre line
const V = THREE.Vector3, PI = Math.PI, clamp = (x, a, b) => Math.max(a, Math.min(b, x)), sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const { cy, rx, ry } = RACKET;
/** egg-shaped head outline, a = 0 at the tip, clockwise */
const head = (a, k = 0) => { const c = Math.cos(a), s = Math.sin(a), w = 1 - 0.045 * (1 - c) * 0.5 - 0.03 * Math.max(0, -c) ** 2; return new V((rx + k) * s * w, cy + (ry + k) * c, 0); };

/** Sweep a closed (n, z) profile along a flat curve (all normals lie in the string plane). prof(u) -> [[n, z], ...], uv: u along, v around. */
function sweep(pts, prof, { closed = false, uLen = 1 } = {}) {
  const N = pts.length, P = [], U = [], I = []; let M = 0, len = 0; const L = [0]; for (let i = 1; i < N; i++) { len += pts[i].distanceTo(pts[i - 1]); L.push(len); }
  for (let i = 0; i < N; i++) { const a = pts[closed ? (i - 1 + N - 1) % (N - 1) : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % (N - 1) : Math.min(N - 1, i + 1)], t = b.clone().sub(a).normalize(), nx = t.y, ny = -t.x, Q = prof(i / (N - 1)); M = Q.length; for (let j = 0; j <= M; j++) { const [n, z] = Q[j % M]; P.push(pts[i].x + nx * n, pts[i].y + ny * n, pts[i].z + z); U.push(L[i] / len * uLen, j / M); } }
  for (let i = 0; i < N - 1; i++) for (let j = 0; j < M; j++) { const a = i * (M + 1) + j, b = a + M + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); const n = g.attributes.normal, fix = (a, b) => { const x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1; for (const k of [a, b]) n.setXYZ(k, x / l, y / l, z / l); };
  for (let i = 0; i < N; i++) fix(i * (M + 1), i * (M + 1) + M); if (closed) for (let j = 0; j <= M; j++) fix(j, (N - 1) * (M + 1) + j); return g;
}
/** beam section: rounded, w = half width in the string plane, h = half height across it, groove = string channel on the outside */
const beam = (w, h, groove = 0, e = 2.7, m = 28) => Array.from({ length: m }, (_, i) => { const a = i / m * 2 * PI, c = Math.cos(a), s = Math.sin(a), q = (x) => Math.sign(x) * Math.abs(x) ** (2 / e); let n = w * q(c); const z = h * q(s); if (groove && c > 0.5) n -= groove * Math.exp(-((z / (h * 0.26)) ** 2)); return [n, z]; });

function canvas(w, h, draw, srgb = true) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }
const F = '"Helvetica Neue", Helvetica, Arial, sans-serif';
/** paint of the hoop: u = around the head from the tip, v = around the section (0 = outside, .25 = front, .5 = inside, .75 = back) */
const hoopPaint = (base, accent) => canvas(4096, 256, (g, W, H) => {
  g.fillStyle = base; g.fillRect(0, 0, W, H); const q = g.createLinearGradient(0, 0, W, 0); for (const [x, a] of [[0, 0.0], [0.28, 0], [0.4, 0.9], [0.6, 0.9], [0.72, 0], [1, 0]]) q.addColorStop(x, accent + Math.round(a * 255).toString(16).padStart(2, '0')); void q;
  for (const s of [0, 1]) { const y0 = s ? H * 0.60 : H * 0.10, h = H * 0.30; g.fillStyle = accent; for (const x of [0.315, 0.62]) { g.beginPath(); g.moveTo(W * x, y0); g.lineTo(W * (x + 0.065), y0); g.lineTo(W * (x + 0.058), y0 + h); g.lineTo(W * (x - 0.007), y0 + h); g.fill(); } g.fillStyle = 'rgba(255,255,255,.9)'; for (const x of [0.300, 0.692]) g.fillRect(W * x, y0, W * 0.004, h);
    g.save(); g.font = `800 ${H * 0.155}px ${F}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(255,255,255,.94)'; for (const [x, t] of [[0.215, 'ALDER PRO 98'], [0.785, 'HARBOR']]) { g.save(); g.translate(W * x, y0 + h * 0.5); if (s) g.scale(1, -1); try { g.letterSpacing = '8px'; } catch (e) { /* optional */ } g.fillText(t, 0, 0); g.restore(); } g.restore(); }
  g.globalAlpha = 0.05; g.fillStyle = '#fff'; for (let i = 0; i < 5200; i++) g.fillRect(Math.random() * W, Math.random() * H, 1.5, 1.5);
});
const shaftPaint = (base, accent) => canvas(1024, 256, (g, W, H) => { g.fillStyle = base; g.fillRect(0, 0, W, H); for (const y0 of [H * 0.10, H * 0.60]) { g.fillStyle = accent; g.beginPath(); g.moveTo(W * 0.10, y0); g.lineTo(W * 0.46, y0); g.lineTo(W * 0.40, y0 + H * 0.30); g.lineTo(W * 0.04, y0 + H * 0.30); g.fill(); g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(W * 0.49, y0, W * 0.012, H * 0.3); } });
/** overgrip: a band wound around the handle, with its overlap edge and tiny perforations */
function gripMaps() {
  const W = 512, H = 1024, turns = 7.4, hgt = new Float32Array(W * H), col = canvas(W, H, (g) => { const im = g.createImageData(W, H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = (y / H * turns + x / W) % 1, edge = Math.exp(-(((p - 0.02) / 0.022) ** 2)), wear = 0.93 + 0.07 * Math.sin(x * 0.05 + y * 0.013) * Math.sin(y * 0.021), dot = ((x % 32) - 16) ** 2 + ((y % 32) - 16) ** 2 < 5 ? 0.82 : 1, k = (1 - 0.42 * edge) * wear * dot, i = (y * W + x) * 4; hgt[y * W + x] = p * 1.0 - (dot < 1 ? 0.25 : 0) + Math.random() * 0.05; im.data[i] = 238 * k; im.data[i + 1] = 238 * k; im.data[i + 2] = 233 * k; im.data[i + 3] = 255; } g.putImageData(im, 0, 0); });
  const bump = canvas(W, H, (g) => { const im = g.createImageData(W, H); for (let i = 0; i < W * H; i++) { const v = clamp(hgt[i], 0, 1) * 255; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; } g.putImageData(im, 0, 0); }, false); return { col, bump };
}

/** inside half-chord of the head at x (vertical string) or y (horizontal string) */
function chord() { const O = Array.from({ length: 721 }, (_, i) => head(i / 720 * 2 * PI, -0.0055)); return { v: (x) => { let lo = 9, hi = -9; for (let i = 0; i < 720; i++) { const a = O[i], b = O[i + 1]; if ((a.x - x) * (b.x - x) <= 0) { const y = a.y + (b.y - a.y) * ((x - a.x) / ((b.x - a.x) || 1e-9)); lo = Math.min(lo, y); hi = Math.max(hi, y); } } return [lo, hi]; }, h: (y) => { let lo = 9, hi = -9; for (let i = 0; i < 720; i++) { const a = O[i], b = O[i + 1]; if ((a.y - y) * (b.y - y) <= 0) { const x = a.x + (b.x - a.x) * ((y - a.y) / ((b.y - a.y) || 1e-9)); lo = Math.min(lo, x); hi = Math.max(hi, x); } } return [lo, hi]; } }; }
function strings() {
  const mx = [], cyy = []; for (let i = 0; i < 16; i++) { const u = (i - 7.5) / 7.5; mx.push(Math.sign(u) * (Math.abs(u) * 0.088 + Math.abs(u) ** 2.4 * 0.027)); } for (let i = 0; i < 19; i++) { const u = (i - 9) / 9; cyy.push(cy + 0.004 + Math.sign(u) * (Math.abs(u) * 0.112 + Math.abs(u) ** 2.2 * 0.040)); }
  const C = chord(), P = [], N = [], I = [], R = 0.00082, seg = 6, add = (pts, horiz) => { const n = pts.length, o = P.length / 3; for (let i = 0; i < n; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], t = b.clone().sub(a).normalize(), s = horiz ? new V(0, 1, 0) : new V(1, 0, 0), q = new V().crossVectors(t, s); for (let j = 0; j < seg; j++) { const c = Math.cos(j / seg * 2 * PI), d = Math.sin(j / seg * 2 * PI), x = s.x * c + q.x * d, y = s.y * c + q.y * d, z = s.z * c + q.z * d; P.push(pts[i].x + x * R, pts[i].y + y * R, pts[i].z + z * R); N.push(x, y, z); if (i < n - 1) { const k = o + i * seg + j, l = o + i * seg + (j + 1) % seg; I.push(k, l, k + seg, l, l + seg, k + seg); } } } };
  mx.forEach((x, i) => { const [lo, hi] = C.v(x), pts = [new V(x, lo, 0)]; cyy.forEach((y, k) => { if (y > lo + 0.004 && y < hi - 0.004) pts.push(new V(x, y, ((i + k) % 2 ? 1 : -1) * R * 0.95)); }); pts.push(new V(x, hi, 0)); add(fine(pts), false); });
  cyy.forEach((y, k) => { const [lo, hi] = C.h(y), pts = [new V(lo, y, 0)]; mx.forEach((x, i) => { if (x > lo + 0.004 && x < hi - 0.004) pts.push(new V(x, y, ((i + k) % 2 ? -1 : 1) * R * 0.95)); }); pts.push(new V(hi, y, 0)); add(fine(pts), true); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); return g;
}
const fine = (p) => { const o = []; for (let i = 0; i < p.length - 1; i++) { const a = p[i], b = p[i + 1]; o.push(a.clone()); for (const t of [0.25, 0.5, 0.75]) { const u = t * t * (3 - 2 * t), q = a.clone().lerp(b, t); q.z = a.z + (b.z - a.z) * u; o.push(q); } } o.push(p[p.length - 1].clone()); return o; };

export function buildRacket({ base = '#14181f', accent = '#d9f24a', grip = '#ffffff', string = '#f3f0dc' } = {}) {
  const G = new THREE.Group(), own = [], keep = (x) => (own.push(x), x), add = (g, m, sh = true) => { const q = new THREE.Mesh(keep(g), m); q.castShadow = sh; q.receiveShadow = true; q.frustumCulled = false; G.add(q); return q; };
  const lacquer = (map) => keep(new THREE.MeshPhysicalMaterial({ map: keep(map), roughness: 0.42, metalness: 0.12, clearcoat: 0.9, clearcoatRoughness: 0.16 })), rubber = keep(new THREE.MeshStandardMaterial({ color: '#0c0d10', roughness: 0.78 }));
  const ring = Array.from({ length: 181 }, (_, i) => head(i / 180 * 2 * PI)); add(sweep(ring, (u) => { const c = Math.cos(u * 2 * PI); return beam(0.0058 + 0.0007 * Math.max(0, -c), 0.0112 + 0.0010 * Math.abs(Math.sin(u * 2 * PI)), 0.0016); }, { closed: true }), lacquer(hoopPaint(base, accent)));
  // bumper guard over the tip, grommet strip in the channel
  const bump = Array.from({ length: 91 }, (_, i) => head((i / 90 - 0.5) * 2.75, 0.0053)); add(sweep(bump, (u) => { const k = sm(0, 0.05, u) * sm(1, 0.95, u); return beam(0.0022 * k + 0.0002, 0.0104 * k + 0.001, 0, 3.4, 18); }), rubber); const gr = Array.from({ length: 141 }, (_, i) => head(0.2 + i / 140 * (2 * PI - 0.4), 0.0040)); add(sweep(gr, () => beam(0.0012, 0.0024, 0, 2, 10)), rubber, false); add(sweep(ring.map((p, i) => head(i / 180 * 2 * PI, -0.0056)), () => beam(0.0007, 0.0021, 0, 2, 8), { closed: true }), rubber, false);
  // throat: two shafts leave the hoop tangentially and merge above the handle
  const shaftMat = lacquer(shaftPaint(base, accent)); for (const s of [-1, 1]) { const a = 2.52, p = head(a), q = [p, new V(0.0605, 0.272, 0), new V(0.0400, 0.222, 0), new V(0.0232, 0.176, 0), new V(0.0142, 0.138, 0), new V(0.0098, 0.104, 0)].map((v) => new V(v.x * s, v.y, 0)); if (s < 0) q.reverse(); add(sweep(new THREE.CatmullRomCurve3(q).getPoints(56), (u) => { const k = s > 0 ? u : 1 - u; return beam(0.0062 + 0.0016 * sm(0.4, 1, k), 0.0114 + 0.0014 * sm(0.3, 0.7, k), 0, 2.9); }), shaftMat); }
  // handle: octagon under the overgrip, rubber collar, flared butt cap with a medallion
  const oct = (r, x) => { const g = new THREE.CylinderGeometry(r[0], r[1], x[1] - x[0], 40, 12); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), l = Math.hypot(p.getX(i), p.getZ(i)), k = (a + PI * 2) % (PI / 4) - PI / 8, f = l < 1e-6 ? 0 : 0.35 + 0.65 * Math.cos(PI / 8) / Math.cos(k) / 0.96; p.setX(i, p.getX(i) * f * 0.92); p.setZ(i, p.getZ(i) * f * 1.06); } g.computeVertexNormals(); g.translate(0, (x[0] + x[1]) / 2, 0); return g; };
  const gm = gripMaps(); keep(gm.col); keep(gm.bump); add(oct([0.0158, 0.0166], [-0.072, 0.112]), keep(new THREE.MeshStandardMaterial({ color: grip, map: gm.col, bumpMap: gm.bump, bumpScale: 2.2, roughness: 0.92 }))); add(oct([0.0166, 0.0176], [0.104, 0.122]), rubber); add(oct([0.0176, 0.0200], [-0.084, -0.068]), rubber); const cap = add(new THREE.CylinderGeometry(0.0125, 0.0125, 0.0015, 32), keep(new THREE.MeshStandardMaterial({ color: accent, roughness: 0.4 })), false); cap.position.y = -0.0845;
  const sg = keep(strings()), st = keep(new THREE.MeshPhysicalMaterial({ color: string, roughness: 0.32, transmission: 0, clearcoat: 0.5 })); const bed = new THREE.Mesh(sg, st); bed.castShadow = true; bed.frustumCulled = false; G.add(bed);
  const damp = add(new THREE.CapsuleGeometry(0.0062, 0.010, 6, 14).rotateZ(PI / 2).scale(1, 1, 0.62), keep(new THREE.MeshStandardMaterial({ color: accent, roughness: 0.6 }))); damp.position.set(0, cy - ry + 0.0165, 0);
  return { group: G, bed, dispose() { for (const o of own) o.dispose(); } };
}
