// Realistic centre court seen from the broadcast position: worn court surface, padded walls, LED boards, full grandstands with real (baked) spectators, roof canopy.
// Interface: group, crowd {applause, ovation, startWave}, addMark, setBoard, setLed, update, dispose. All writing in the scene is Latin; the tournament and sponsors are invented.
import * as THREE from 'three';
import { mulberry32, canvasTex } from '../gfx.js';
import { skyMesh, SUN_DIR } from './sky.js';
import { createCharacter } from './athlete.js';
import { SIT } from './seat.js';

const UMPIRE_BODY = 'm1';      // the same file as the first player / the first-person arms: nothing extra to download
export const EVENT = 'HARBOR OPEN';
export const THEMES = {
  hard: { name: '港湾中心球场', en: 'CENTRE COURT', court: '#305f98', out: '#4f7f78', line: '#f4f6f6', wall: '#12305a', dust: '#cfdde8', mark: '#1b2c46', bounce: '#43698f', rough: 0.82 },
  clay: { name: '红土中心球场', en: 'CLAY COURT', court: '#b9603a', out: '#b05934', line: '#f3e9dd', wall: '#1c4a3c', dust: '#d08a62', mark: '#8d4526', bounce: '#a8623f', rough: 0.98 },
  grass: { name: '草地中心球场', en: 'GRASS COURT', court: '#5d8f3c', out: '#578838', line: '#f4f5ee', wall: '#173d2b', dust: '#a9bd84', mark: '#4a6b2c', bounce: '#6c8f4a', rough: 0.95 },
};
const BX = 10.6, BZ = 18.6, PPM = 64, F = '"Helvetica Neue", Helvetica, Arial, sans-serif', SPONSORS = ['VELTRA', 'NORDHAVEN', 'KESTREL AIR', 'ALDERE', 'MONTVALE'];
const hx = (c, k = 1) => { const q = new THREE.Color(c); return `rgb(${[q.r, q.g, q.b].map((v) => Math.round(255 * THREE.MathUtils.clamp(new THREE.Color().setRGB(v * k, 0, 0).convertLinearToSRGB().r, 0, 1))).join()})`; };

// ---------------------------------------------------------------- court
function courtTexture(surface, T) {
  const W = Math.round(BX * 2 * PPM), H = Math.round(BZ * 2 * PPM), rnd = mulberry32(surface.length * 97 + 5);
  return canvasTex(W, H, (g) => {
    const X = (m) => (m + BX) * PPM, Z = (m) => (m + BZ) * PPM, blot = (n, col, r0, r1, a, f) => { for (let i = 0; i < n; i++) { const [x, z] = f(), r = (r0 + rnd() * (r1 - r0)) * PPM, q = g.createRadialGradient(0, 0, 0, 0, 0, r); q.addColorStop(0, col); q.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); g.save(); g.translate(X(x), Z(z)); g.rotate(rnd() * 3); g.scale(1, 0.35 + rnd() * 0.65); g.globalAlpha = a * (0.4 + rnd() * 0.6); g.fillStyle = q; g.fillRect(-r, -r, 2 * r, 2 * r); g.restore(); } };
    g.fillStyle = hx(T.out); g.fillRect(0, 0, W, H); const any = () => [(rnd() * 2 - 1) * BX, (rnd() * 2 - 1) * BZ];
    if (surface !== 'clay') { g.fillStyle = hx(T.court); g.fillRect(X(-5.485), Z(-11.885), 10.97 * PPM, 23.77 * PPM); }
    if (surface === 'grass') for (let i = 0, z = -BZ; z < BZ; z += 1.05, i++) { g.fillStyle = i % 2 ? 'rgba(20,45,5,.075)' : 'rgba(225,240,160,.055)'; g.fillRect(0, Z(z), W, 1.05 * PPM); }
    blot(260, 'rgba(255,255,255,1)', 0.6, 2.6, surface === 'hard' ? 0.022 : 0.04, any); blot(260, 'rgba(0,0,0,1)', 0.6, 2.8, surface === 'hard' ? 0.028 : 0.05, any);
    // wear where people play
    const base = () => [(rnd() + rnd() + rnd() - 1.5) * 3.4, (rnd() < 0.5 ? -1 : 1) * (12.25 + (rnd() + rnd() - 1) * 1.1)];
    if (surface === 'grass') { blot(420, 'rgba(176,152,92,1)', 0.2, 0.75, 0.16, base); blot(90, 'rgba(176,152,92,1)', 0.2, 0.6, 0.08, () => [(rnd() * 2 - 1) * 3, (rnd() * 2 - 1) * 7]); }
    if (surface === 'clay') { blot(300, 'rgba(236,170,130,1)', 0.2, 0.9, 0.07, base); g.lineWidth = 1; for (let i = 0; i < 2400; i++) { const [x, z] = any(); g.strokeStyle = rnd() < 0.5 ? 'rgba(255,215,185,.09)' : 'rgba(80,25,5,.09)'; g.beginPath(); g.moveTo(X(x), Z(z)); g.quadraticCurveTo(X(x + 0.6), Z(z + 0.05), X(x + 1 + rnd()), Z(z + (rnd() - 0.5) * 0.3)); g.stroke(); } for (let i = 0; i < 260; i++) { const [x, z] = base(), a = (rnd() - 0.5) * 1.2, l = 0.15 + rnd() * 0.5; g.strokeStyle = rnd() < 0.5 ? 'rgba(90,35,12,.13)' : 'rgba(245,190,150,.11)'; g.lineWidth = 1.5 + rnd() * 3; g.lineCap = 'round'; g.beginPath(); g.moveTo(X(x), Z(z)); g.lineTo(X(x + Math.cos(a) * l), Z(z + Math.sin(a) * l)); g.stroke(); } }
    if (surface === 'hard') { blot(130, 'rgba(225,235,245,1)', 0.2, 0.8, 0.03, base); g.lineCap = 'round'; for (let i = 0; i < 230; i++) { const [x, z] = base(), a = (rnd() - 0.5) * 2.4, l = 0.05 + rnd() * 0.32; g.strokeStyle = `rgba(12,20,36,${0.03 + rnd() * 0.07})`; g.lineWidth = 1 + rnd() * 1.8; g.beginPath(); g.moveTo(X(x), Z(z)); g.lineTo(X(x + Math.cos(a) * l), Z(z + Math.sin(a) * l)); g.stroke(); } for (let i = 0; i < 240; i++) { const s = rnd() < 0.5 ? -1 : 1; g.fillStyle = `rgba(200,215,205,${0.02 + rnd() * 0.045})`; g.beginPath(); g.ellipse(X((rnd() * 2 - 1) * 4), Z(s * (4 + rnd() * 7.5)), 2.6, 3.8, 0, 0, 7); g.fill(); } }
    // event name painted behind the baselines
    for (const s of [-1, 1]) { g.save(); g.translate(X(0), Z(s * 15.7)); g.fillStyle = 'rgba(255,255,255,.80)'; g.font = `700 ${1.02 * PPM}px ${F}`; g.textAlign = 'center'; g.textBaseline = 'middle'; try { g.letterSpacing = `${0.22 * PPM}px`; } catch (e) { /* optional */ } if (surface === 'hard') g.fillText(EVENT, 0, 0); g.restore(); }
    // lines
    g.fillStyle = T.line; const L = (x0, z0, x1, z1) => g.fillRect(X(x0), Z(z0), (x1 - x0) * PPM, (z1 - z0) * PPM); g.globalAlpha = surface === 'hard' ? 0.97 : 0.9;
    for (const s of [-1, 1]) { L(s * 5.46 - 0.025, -11.885, s * 5.46 + 0.025, 11.885); L(s * 4.09 - 0.025, -11.885, s * 4.09 + 0.025, 11.885); L(-5.485, s * 11.835 - 0.05, 5.485, s * 11.835 + 0.05); L(-4.115, s * 6.375 - 0.025, 4.115, s * 6.375 + 0.025); L(-0.025, s * 11.785 - 0.1, 0.025, s * 11.785 + 0.05); } L(-0.025, -6.4, 0.025, 6.4); g.globalAlpha = 1;
    if (surface !== 'hard') blot(surface === 'grass' ? 200 : 160, surface === 'grass' ? 'rgba(150,140,80,1)' : 'rgba(178,92,56,1)', 0.05, 0.3, 0.3, () => { const s = rnd() < 0.5 ? -1 : 1; return [(rnd() * 2 - 1) * 4.6, s * (11.83 + (rnd() - 0.5) * 0.12)]; });
    // soft shade along the walls, under the net and furniture
    const sh = (x, y, w, h, x0, y0, x1, y1, a) => { const q = g.createLinearGradient(x0, y0, x1, y1); q.addColorStop(0, `rgba(0,0,0,${a})`); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(x, y, w, h); }; const d = 1.1 * PPM; sh(0, 0, W, d, 0, 0, 0, d, 0.42); sh(0, H - d, W, d, 0, H, 0, H - d, 0.42); sh(0, 0, d, H, 0, 0, d, 0, 0.42); sh(W - d, 0, d, H, W, 0, W - d, 0, 0.42); sh(X(-6.4), Z(-0.3), 12.8 * PPM, 0.3 * PPM, 0, Z(0), 0, Z(-0.3), 0.2); sh(X(-6.4), Z(0), 12.8 * PPM, 0.3 * PPM, 0, Z(0), 0, Z(0.3), 0.2);
  }, { aniso: true });
}
/** adds fine surface grain (asphalt grit, clay dust, grass blades) that fades with distance */
function grain(m, kind) {
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; float gh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float gn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(gh(i), gh(i+vec2(1,0)), f.x), mix(gh(i+vec2(0,1)), gh(i+vec2(1,1)), f.x), f.y); }')
      .replace('#include <color_fragment>', `#include <color_fragment>\n{ vec2 p = vWp.xz; float w = fwidth(p.x) + fwidth(p.y); float k1 = 1.0 - smoothstep(0.004, 0.03, w), k2 = 1.0 - smoothstep(0.02, 0.12, w); ${kind === 'grass' ? 'float g = (gn(p * vec2(190., 60.)) - .5) * .55 * k1 + (gn(p * vec2(40., 16.)) - .5) * .34 * k2;' : 'float g = (gn(p * 240.) - .5) * .26 * k1 + (gn(p * 38.) - .5) * .11 * k2;'} g += (gn(p * 2.3) - .5) * .05; diffuseColor.rgb *= 1.0 + g; }`);
  }; return m;
}
const netTex = () => canvasTex(512, 64, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(16,18,20,.92)'; g.lineWidth = 2.1; for (let x = 0; x <= w; x += 8) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } for (let y = 0; y <= h; y += 8) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } }, { repeat: true });

// ---------------------------------------------------------------- spectators: instanced sprites baked from the athletes' own meshes
const clampAbs = (x, m) => Math.max(-m, Math.min(m, x));
class Crowd {
  constructor(seats) {
    const g = new THREE.InstancedBufferGeometry(), n = seats.length; g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1.3333, 0, -0.5, 1.3333, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); const a = new Float32Array(n * 4), b = new Float32Array(n * 4), rnd = mulberry32(77);
    seats.forEach((s, i) => { a.set([s.x, s.y, s.z, s.ry], i * 4); b.set([Math.floor(rnd() * 12), rnd(), s.light, 0.94 + rnd() * 0.12], i * 4); }); g.setAttribute('aP', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('aQ', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = n;
    this.tex = new THREE.TextureLoader().load(new URL('../../../assets/athletes/crowd.webp', import.meta.url).href); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8; this.tex.premultiplyAlpha = true; this.u = { uCheer: { value: 0 }, uMap: { value: this.tex }, uDim: { value: new THREE.Color(1, 1, 1) } };
    // People sit still. After a big point some of them clap or stand up for a moment, each at their own time; nothing loops.
    this.mat = new THREE.ShaderMaterial({ uniforms: this.u, side: THREE.DoubleSide, alphaToCoverage: true, vertexShader: `attribute vec4 aP, aQ; uniform float uCheer; varying vec2 vUv; varying float vL; void main(){
      vec2 d = cameraPosition.xz - aP.xz; float cam = atan(d.x, d.y), rel = mod(cam - aP.w + 9.42478, 6.28318) - 3.14159, ar = abs(rel); float ang = ar < 0.44 ? 0. : ar < 1.31 ? 1. : ar < 2.3 ? 2. : 3.; float on = smoothstep(0.0, 0.18, uCheer - 0.25 - aQ.y * 0.75), up = on * step(0.62, aQ.y * 1.7 - floor(aQ.y * 1.7)), f = step(0.5, on);
      vec2 uv = uv; if (rel < 0.0) uv.x = 1.0 - uv.x; vUv = vec2((aQ.x + mix(0.01, 0.99, uv.x)) / 12.0, 1.0 - (f * 4.0 + ang + 1.0 - uv.y * 0.99) / 8.0); vec3 p = position * aQ.w; float c = cos(cam), n = sin(cam); vec3 wp = vec3(aP.x + p.x * c, aP.y + p.y + up * 0.30, aP.z - p.x * n); vL = aQ.z; gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0); }`,
      // soft focus and muted colours: the stands are the background, the court is the picture
      fragmentShader: `uniform sampler2D uMap; uniform vec3 uDim; varying vec2 vUv; varying float vL; void main(){ vec4 c = texture2D(uMap, vUv, 0.35); if (c.a < 0.12) discard; vec3 k = c.rgb / max(c.a, 0.12); k = mix(vec3(dot(k, vec3(0.3, 0.6, 0.1))), k, 0.80); gl_FragColor = vec4(k * vL * uDim, smoothstep(0.12, 0.62, c.a));\n#include <colorspace_fragment>\n}` });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.cheer = 0; this.hold = 0;
  }
  applause(a = 0.6, d = 3) { this.cheer = Math.max(this.cheer, a * 0.85); this.hold = Math.max(this.hold, d); } ovation(d = 0.5) { this.cheer = 1; this.hold = Math.max(this.hold, 1.5 + d * 2); } startWave() { /* people stay seated */ }
  update(dt) { if ((this.hold -= dt) < 0) this.cheer = 0; const c = this.u.uCheer; c.value += clampAbs(this.cheer - c.value, dt * 0.9); }
  dispose() { this.mesh.geometry.dispose(); this.mat.dispose(); this.tex.dispose(); }
}

// ---------------------------------------------------------------- stadium
const rows = (o) => Array.from({ length: o.n }, (_, i) => ({ d: o.d0 + i * o.run, y: o.y0 + i * o.rise }));
/** rounded rectangle at distance d outside the playing area, sampled about every `step` metres: {x, z, ry (facing the court), s} */
function ring(d, step, r0 = 0.02) {
  const hx_ = BX + d, hz = BZ + d, r = r0 + d, out = [], sx = hx_ - r, sz = hz - r, seg = [[sx, 2, [-sx, -hz], [1, 0], 0], [sz, 2, [hx_, -sz], [0, 1], -Math.PI / 2], [sx, 2, [sx, hz], [-1, 0], Math.PI], [sz, 2, [-hx_, sz], [0, -1], Math.PI / 2]], cs = [[sx, -sz, 0], [sx, sz, 1], [-sx, sz, 2], [-sx, -sz, 3]]; let s = 0;
  for (let k = 0; k < 4; k++) { const [l, , p, u, ry] = seg[k], L = 2 * l, n = Math.max(1, Math.round(L / step)); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n * L; out.push({ x: p[0] + u[0] * t, z: p[1] + u[1] * t, ry, s: s + t, k, u: t - l }); } s += L; const c = cs[k], A = Math.PI / 2 * r, m = Math.max(1, Math.round(A / step)); for (let i = 0; i < m; i++) { const a = -Math.PI / 2 + k * Math.PI / 2 + (i + 0.5) / m * Math.PI / 2; const x = Math.cos(a), z = Math.sin(a); out.push({ x: c[0] + x * r, z: c[1] + z * r, ry: Math.atan2(-x, -z), s: s + (i + 0.5) / m * A, k: k + 0.5, u: ((i + 0.5) / m - 0.5) * A }); } s += A; }
  return out;
}
/** strip lofted between two rings (d, y) -> indexed geometry */
function loft(list, { step = 1.2, flat = true } = {}) { const P = [], I = [], U = []; for (let r = 0; r < list.length - 1; r++) { const A = ring(Math.max(0, list[r].d), step), n = A.length, off = P.length / 3, at = (q, a) => { const e = q.d - Math.max(0, list[r].d); return [a.x - Math.sin(a.ry) * e, q.y, a.z - Math.cos(a.ry) * e]; }; for (let i = 0; i <= n; i++) { const a = A[i % n]; P.push(...at(list[r], a), ...at(list[r + 1], a)); U.push(i, 0, i, 1); if (i < n) { const k = off + i * 2; I.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); } } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); const q = flat ? g.toNonIndexed() : g; q.computeVertexNormals(); return q; }

export class Stadium {
  constructor(surface) {
    const T = this.T = THEMES[surface] || THEMES.hard, G = this.group = new THREE.Group(); G.name = 'Stadium'; this.own = []; this.t = 0; const own = (o) => { this.own.push(o); return o; }, std = (c, o = {}) => own(new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, ...o }));
    const mesh = (g, m, x = 0, y = 0, z = 0, sh = false, rec = true) => { const q = new THREE.Mesh(own(g), m); q.position.set(x, y, z); q.castShadow = sh; q.receiveShadow = rec; G.add(q); return q; }, box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    G.add(this.sky = skyMesh(600, 1, 1)); own(this.sky.geometry); own(this.sky.material);
    // court
    const ct = own(courtTexture(surface, T)); mesh(new THREE.PlaneGeometry(BX * 2, BZ * 2).rotateX(-Math.PI / 2), grain(own(new THREE.MeshStandardMaterial({ map: ct, roughness: T.rough })), surface));
    mesh(new THREE.CircleGeometry(260, 48).rotateX(-Math.PI / 2), std('#7d8478'), 0, -0.4, 0);
    // net: mesh, tape, centre strap, posts
    const nt = own(netTex()); nt.repeat.set(3, 1); const ng = new THREE.PlaneGeometry(12.8, 1, 40, 1), np = ng.attributes.position; for (let i = 0; i < np.count; i++) { const x = np.getX(i), top = 0.914 + 0.156 * Math.pow(Math.abs(x) / 6.4, 1.35); np.setY(i, np.getY(i) > 0 ? top - 0.03 : 0.02); } const netM = own(new THREE.MeshStandardMaterial({ map: nt, transparent: true, alphaTest: 0.08, side: THREE.DoubleSide, roughness: 1 })); mesh(ng, netM, 0, 0, 0, true, false);
    const tg = new THREE.PlaneGeometry(12.8, 1, 40, 1), tp = tg.attributes.position; for (let i = 0; i < tp.count; i++) { const x = tp.getX(i), top = 0.914 + 0.156 * Math.pow(Math.abs(x) / 6.4, 1.35); tp.setY(i, tp.getY(i) > 0 ? top + 0.004 : top - 0.062); } const white = std('#f4f5f5', { side: THREE.DoubleSide, roughness: 0.7 }); mesh(tg, white, 0, 0, 0.012, true); mesh(tg.clone(), white, 0, 0, -0.012); mesh(box(0.055, 0.87, 0.03), white, 0, 0.44, 0); const post = std('#1d2a3a', { roughness: 0.4, metalness: 0.4 }); for (const s of [-1, 1]) { mesh(new THREE.CylinderGeometry(0.042, 0.042, 1.09, 18), post, s * 6.42, 0.545, 0, true); mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 18), white, s * 6.42, 1.1, 0); }
    this.walls(mesh, std, own, T); const seats = this.stands(mesh, std, own, T); this.crowd = new Crowd(seats); G.add(this.crowd.mesh); this.furniture(mesh, std, own, box, T);
    // ball marks
    this.markN = 0; const mt = own(canvasTex(64, 64, (g) => { const q = g.createRadialGradient(32, 32, 4, 32, 32, 30); q.addColorStop(0, 'rgba(255,255,255,.95)'); q.addColorStop(0.6, 'rgba(255,255,255,.7)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); })); this.marks = new THREE.InstancedMesh(own(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), own(new THREE.MeshBasicMaterial({ map: mt, color: T.mark, transparent: true, opacity: surface === 'clay' ? 0.5 : 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })), 48); this.marks.count = 0; this.marks.frustumCulled = false; this.marks.renderOrder = 1; G.add(this.marks);
  }

  walls(mesh, std, own, T) {
    const H = 1.18, wallTex = (len, side) => own(canvasTex(2048, Math.max(64, Math.round(2048 * H / len)), (g, w, h) => {
      const m = w / len; g.fillStyle = T.wall; g.fillRect(0, 0, w, h); const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, 'rgba(255,255,255,.10)'); q.addColorStop(0.5, 'rgba(255,255,255,0)'); q.addColorStop(1, 'rgba(0,0,0,.30)'); g.fillStyle = q; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(0,0,0,.32)'; g.lineWidth = 1.5; for (let x = 0; x <= len; x += 2.35) { g.beginPath(); g.moveTo(x * m, 0); g.lineTo(x * m, h); g.stroke(); }
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; const word = (s, x, sz, a = 0.94) => { g.globalAlpha = a; g.font = `700 ${sz * m}px ${F}`; try { g.letterSpacing = `${sz * m * 0.10}px`; } catch (e) { /* optional */ } g.fillText(s, x * m, h * 0.52); g.globalAlpha = 1; };
      if (side) { const n = Math.round(len / 7.4); for (let i = 0; i < n; i++) word(i % 2 ? EVENT : SPONSORS[(i / 2) % 5 | 0], (i + 0.5) * len / n, 0.42); } else { word(EVENT, len / 2, 0.46); word(SPONSORS[0], len / 2 - 4.35, 0.30); word(SPONSORS[1], len / 2 + 4.35, 0.30); }
    }));
    const put = (len, side, x, z, ry) => { const q = mesh(new THREE.PlaneGeometry(len, H), std('#ffffff', { map: wallTex(len, side), roughness: 0.75 }), x, H / 2, z); q.rotation.y = ry; }; put(BX * 2, false, 0, -BZ, 0); put(BX * 2, false, 0, BZ, Math.PI); put(BZ * 2, true, -BX, 0, Math.PI / 2); put(BZ * 2, true, BX, 0, -Math.PI / 2);
    const cap = std('#e6eaee', { roughness: 0.5 }); for (const [w, d, x, z] of [[BX * 2 + 0.3, 0.16, 0, -BZ - 0.05], [BX * 2 + 0.3, 0.16, 0, BZ + 0.05], [0.16, BZ * 2 + 0.3, -BX - 0.05, 0], [0.16, BZ * 2 + 0.3, BX + 0.05, 0]]) mesh(new THREE.BoxGeometry(w, 0.06, d), cap, x, H + 0.02, z);
  }

  stands(mesh, std, own, T) {
    const low = rows({ n: 15, d0: 1.0, y0: 1.0, run: 0.84, rise: 0.43 }), yL = 1.0 + 15 * 0.43, dL = 1.0 + 15 * 0.84, up = rows({ n: 15, d0: dL - 1.2, y0: yL + 3.1, run: 0.84, rise: 0.56 }), conc = std('#a9adb1', { roughness: 0.95, side: THREE.DoubleSide }), dark = std('#3d444d', { side: THREE.DoubleSide }), steps = (R, rise) => { const l = [{ d: R[0].d - 0.35, y: R[0].y - (R === low ? 0.4 : 0) }]; for (const r of R) l.push({ d: r.d - 0.35, y: r.y }, { d: r.d + 0.49, y: r.y }); l.push({ d: R[R.length - 1].d + 0.49, y: R[R.length - 1].y + rise * 2 }); return l; };
    this.dim = [[conc, conc.color.clone()], [dark, dark.color.clone()]]; mesh(loft([{ d: 0, y: 0.95 }, { d: 0.7, y: 0.95 }]), conc); mesh(loft(steps(low, 0.43)), conc); mesh(loft(steps(up, 0.56)), conc);
    // seats and people
    const seats = [], empty = [], rnd = mulberry32(2024), S = SUN_DIR, shade = (x, y, z, ry, upper, i) => { const facing = Math.sin(ry) * S.x + Math.cos(ry) * S.z; let l = 0.74 + 0.42 * Math.max(0, facing) - 0.10 * Math.max(0, -facing); if (upper) l *= i > 7 ? 0.62 : 0.86; else if (i > 12) l *= 0.62; return l * (0.95 + rnd() * 0.1); };
    for (const [R, u] of [[low, 0], [up, 1]]) R.forEach((r, i) => { for (const p of ring(r.d, 0.56)) { if (p.z > 14 && !u && i > 1 && Math.abs(p.x) < 15 && p.z > 21) continue; const ph = p.k % 1 ? Math.abs(p.u) : Math.abs(((p.u + 400) % 8) - 4); if (ph < 0.56) continue; const x = p.x, z = p.z, l = shade(x, r.y, z, p.ry, u, i); if (rnd() < (u ? 0.80 : 0.93)) seats.push({ x, y: r.y - 0.02, z, ry: p.ry + (rnd() - 0.5) * 0.35, light: l }); else empty.push([x, r.y, z, p.ry]); } });
    const sg = new THREE.BufferGeometry(); { const a = new THREE.BoxGeometry(0.46, 0.05, 0.42).translate(0, 0.42, 0.02), b = new THREE.BoxGeometry(0.46, 0.44, 0.05).translate(0, 0.66, -0.2), P = [], N = []; for (const q of [a.toNonIndexed(), b.toNonIndexed()]) { P.push(...q.attributes.position.array); N.push(...q.attributes.normal.array); } sg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); sg.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); a.dispose(); b.dispose(); } const seatM = std(T.wall, { roughness: 0.55 }), im = new THREE.InstancedMesh(own(sg), seatM, empty.length), M = new THREE.Matrix4(); empty.forEach((e, i) => im.setMatrixAt(i, M.makeRotationY(e[3]).setPosition(e[0], e[1], e[2]))); this.dim.push([seatM, seatM.color.clone()]); im.receiveShadow = true; im.frustumCulled = false; this.group.add(im);
    // aisle steps are lighter; rail in front of the first row; glass and LED ribbon on the balcony
    const rail = std('#dfe4e8', { metalness: 0.6, roughness: 0.35, side: THREE.DoubleSide }); mesh(loft([{ d: 0.42, y: 1.62 }, { d: 0.46, y: 1.665 }]), rail); mesh(loft([{ d: 0.44, y: 0.95 }, { d: 0.44, y: 1.62 }]), own(new THREE.MeshPhysicalMaterial({ color: '#cfe0ea', transparent: true, opacity: 0.13, roughness: 0.08, side: THREE.DoubleSide, depthWrite: false })));
    mesh(loft([{ d: dL + 0.2, y: yL - 0.2 }, { d: dL + 0.2, y: yL + 3.1 }]), dark); mesh(loft([{ d: dL - 1.65, y: yL + 1.95 }, { d: dL + 0.2, y: yL + 1.95 }]), dark);
    const c = this.ledC = document.createElement('canvas'); c.width = 2048; c.height = 64; this.ledT = own(new THREE.CanvasTexture(c)); this.ledT.colorSpace = THREE.SRGBColorSpace; this.ledT.wrapS = THREE.RepeatWrapping; const lg = loft([{ d: dL - 1.66, y: yL + 1.95 }, { d: dL - 1.66, y: yL + 3.0 }], { flat: false }), uv = lg.attributes.uv, n = uv.count / 2 - 1; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) / n * 4); mesh(lg, own(new THREE.MeshBasicMaterial({ map: this.ledT, side: THREE.DoubleSide, toneMapped: false })), 0, 0, 0, false, false); this.setLed('', true);
    mesh(loft([{ d: dL - 1.62, y: yL + 3.0 }, { d: dL - 1.62, y: yL + 4.0 }]), own(new THREE.MeshPhysicalMaterial({ color: '#cfe0ea', transparent: true, opacity: 0.16, roughness: 0.08, side: THREE.DoubleSide, depthWrite: false })));
    // roof: white canopy on steel trusses
    const yU = yL + 3.1 + 15 * 0.56, dU = dL - 1.2 + 15 * 0.84; mesh(loft([{ d: dU + 1.4, y: 0 }, { d: dU + 1.4, y: yU + 7 }]), std('#c4cad0', { side: THREE.DoubleSide })); mesh(loft([{ d: dU - 9.5, y: yU + 5.2 }, { d: dU + 2, y: yU + 7 }], { step: 3 }), std('#eef1f4', { side: THREE.DoubleSide, roughness: 0.6 })); mesh(loft([{ d: dU - 9.5, y: yU + 4.6 }, { d: dU - 9.5, y: yU + 5.25 }], { step: 3 }), std('#ffffff', { side: THREE.DoubleSide }));
    const beam = ring(dU - 4, 6), bm = new THREE.InstancedMesh(own(new THREE.BoxGeometry(0.22, 0.5, 11.5)), rail, beam.length); beam.forEach((p, i) => { M.makeRotationFromEuler(new THREE.Euler(0.155, p.ry, 0, 'YXZ')).setPosition(p.x, yU + 5.65, p.z); bm.setMatrixAt(i, M); }); bm.frustumCulled = false; this.group.add(bm);
    return seats;
  }

  furniture(mesh, std, own, box, T) {
    const G = this.group, w = std('#f1f3f5', { roughness: 0.5 }), navy = std(T.wall, { roughness: 0.7 }), wood = std('#9b7448', { roughness: 0.7 }), steel = std('#c6ccd2', { metalness: 0.7, roughness: 0.35 }), at = (m, x, z, ry = 0) => { m.position.x += x; m.position.z += z; m.rotation.y = ry; return m; };
    // umpire's chair with the umpire
    const ch = new THREE.Group(); ch.position.set(-7.75, 0, 0); ch.rotation.y = Math.PI / 2; G.add(ch); const add = (g, m, x, y, z, rx = 0, rz = 0) => { const q = new THREE.Mesh(own(g), m); q.position.set(x, y, z); q.rotation.set(rx, 0, rz); q.castShadow = q.receiveShadow = true; ch.add(q); return q; }; for (const s of [-1, 1]) { add(box(0.05, 1.9, 0.05), w, s * 0.42, 0.93, 0.32, -0.12); add(box(0.05, 1.9, 0.05), w, s * 0.42, 0.93, -0.42, 0.12); add(box(0.05, 0.05, 0.62), w, s * 0.36, 2.12, 0.02); } for (let i = 1; i < 6; i++) add(box(0.8, 0.035, 0.09), w, 0, i * 0.3, 0.42 - i * 0.036, 0); add(box(0.86, 0.06, 0.74), w, 0, 1.83, 0); add(box(0.62, 0.07, 0.5), navy, 0, 2.24, -0.02); add(box(0.62, 0.62, 0.06), navy, 0, 2.55, -0.29, -0.08); add(box(0.8, 0.5, 0.03), navy, 0, 1.45, 0.4, -0.12);
    const ump = this.ump = createCharacter({ body: UMPIRE_BODY, skin: '#d6a27c', hair: '#4b4a4c', shirt: '#22385c', trim: '#22385c', shorts: '#d8cdb6', accent: '#ffffff', shoes: '#ffffff' }), ug = new THREE.Group(); ug.add(ump.object3d); ug.position.set(0, 1.80, 0.02); ch.add(ug); ump.ready.then(() => ump.still(SIT(0, 0.04)));
    // player benches with towels, bags and parasols
    for (const s of [-1, 1]) { const z = s * 2.9, x = -8.9, B = new THREE.Group(); B.position.set(x, 0, z); B.rotation.y = Math.PI / 2; G.add(B); const b = (g, m, px, py, pz, ry = 0) => { const q = new THREE.Mesh(own(g), m); q.position.set(px, py, pz); q.rotation.y = ry; q.castShadow = q.receiveShadow = true; B.add(q); return q; }; for (let i = 0; i < 4; i++) b(box(1.9, 0.03, 0.095), wood, 0, 0.45, -0.17 + i * 0.112); for (let i = 0; i < 3; i++) b(box(1.9, 0.095, 0.03), wood, 0, 0.6 + i * 0.12, -0.27); for (const q of [-0.8, 0.8]) { b(box(0.05, 0.45, 0.42), steel, q, 0.225, 0); b(box(0.05, 0.5, 0.04), steel, q, 0.65, -0.29); } b(box(0.5, 0.02, 0.44), w, -0.55, 0.475, 0, 0.05); b(box(0.5, 0.36, 0.02), std(T.court), 0.5, 0.63, -0.245);
      for (let i = 0; i < 2; i++) b(new THREE.CylinderGeometry(0.032, 0.032, 0.2, 12), std(i ? '#7fc1e8' : '#f0a43a', { roughness: 0.25 }), 0.05 + i * 0.12, 0.575, 0.1); }
    // scoreboards let into the back walls
    const c = this.boardC = document.createElement('canvas'); c.width = 768; c.height = 192; this.boardT = own(new THREE.CanvasTexture(c)); this.boardT.colorSpace = THREE.SRGBColorSpace; const bm = own(new THREE.MeshBasicMaterial({ map: this.boardT, toneMapped: false })), fr = std('#0b0f15', { roughness: 0.4 }); for (const sx of [-1, 1]) { mesh(box(3.2, 0.84, 0.08), fr, sx * 7.75, 0.6, -BZ + 0.05); mesh(new THREE.PlaneGeometry(3.1, 0.775), bm, sx * 7.75, 0.6, -BZ + 0.096, false, false); } this.setBoard({ names: ['', ''], sets: [], games: [0, 0], points: ['0', '0'], server: 0, msg: '' });
    void at;
  }

  /** day session or floodlit night session */
  setNight(on) { for (const [m, c] of this.dim) m.color.copy(c).multiplyScalar(on ? 0.34 : 0.78); this.sky.material.uniforms.uNight.value = on ? 1 : 0; this.crowd.u.uDim.value.set(...(on ? [0.33, 0.34, 0.40] : [0.72, 0.71, 0.70])); if (!this.lamps) { const L = ring(15.4, 7).filter((p) => p.k % 1 === 0), g = new THREE.BoxGeometry(3.4, 0.5, 0.2), m = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5.2, 5.6) }); this.own.push(g, m); this.lamps = new THREE.InstancedMesh(g, m, L.length); const M = new THREE.Matrix4(); L.forEach((p, i) => this.lamps.setMatrixAt(i, M.makeRotationFromEuler(new THREE.Euler(0.5, p.ry, 0, 'YXZ')).setPosition(p.x, 23.2, p.z))); this.lamps.frustumCulled = false; this.group.add(this.lamps); } this.lamps.visible = !!on; }
  setLed(text, force) { if (!force && text === this._led) return; this._led = text; const c = this.ledC, g = c.getContext('2d'), w = c.width, h = c.height; g.fillStyle = '#081a35'; g.fillRect(0, 0, w, h); g.textBaseline = 'middle'; g.font = `700 36px ${F}`; try { g.letterSpacing = '6px'; } catch (e) { /* optional */ } let x = 40; const parts = [EVENT, SPONSORS[0], text || this.T.en, SPONSORS[2], EVENT, SPONSORS[3]]; const ws = parts.map((s) => g.measureText(s).width), gap = Math.max(24, (w - ws.reduce((a, b) => a + b, 0)) / parts.length); parts.forEach((s, i) => { g.fillStyle = i % 2 ? '#8fc4ff' : '#ffffff'; g.fillText(s, x, h / 2 + 2); x += ws[i] + gap; }); this.ledT.needsUpdate = true; }
  setBoard(b) { const k = JSON.stringify(b); if (k === this._b) return; this._b = k; const c = this.boardC, g = c.getContext('2d'), w = c.width, h = c.height; g.fillStyle = '#0a1420'; g.fillRect(0, 0, w, h); g.textBaseline = 'middle'; const S = b.sets || []; for (let i = 0; i < 2; i++) { const y = h * (0.27 + i * 0.46); g.textAlign = 'left'; g.font = `600 50px ${F}`; g.fillStyle = '#eef3f8'; g.fillText(String(b.names[i] || '').toUpperCase().slice(0, 13), 52, y); if (b.server === i) { g.fillStyle = '#d9f24a'; g.beginPath(); g.arc(27, y, 10, 0, 7); g.fill(); } g.textAlign = 'center'; g.font = `700 54px ${F}`; S.forEach((s, j) => { g.fillStyle = '#7f93a8'; g.fillText(String(s[i]), 484 + j * 52, y); }); g.fillStyle = '#fff'; g.fillText(String(b.games[i]), 484 + S.length * 52, y); g.fillStyle = '#ffd34d'; g.fillText(String(b.points[i]), 706, y); } g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(20, h / 2 - 1, w - 40, 2); this.boardT.needsUpdate = true; }
  addMark(x, z, speed = 20) { const m = this._mm || (this._mm = new THREE.Matrix4()), i = this.markN++ % 48, s = 0.09 + Math.min(0.07, speed * 0.002); m.makeScale(s, 1, s * 1.5).setPosition(x, 0.006, z); this.marks.setMatrixAt(i, m); this.marks.count = Math.min(48, this.markN); this.marks.instanceMatrix.needsUpdate = true; }
  update(dt) { this.t += dt; this.crowd.update(dt); this.ledT.offset.x = (this.t * 0.006) % 1; }
  dispose() { this.ump.dispose(); this.crowd.dispose(); this.marks.dispose(); for (const o of this.own) o.dispose && o.dispose(); }
}
