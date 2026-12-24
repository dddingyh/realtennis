// Realistic tennis athletes: real human meshes (built from the CC0 MakeHuman base by tools/athletes, see docs/ATHLETE.md), skinned to 57+ bones,
// dressed in kit, driven by the stroke motion in moves.js. createCharacter(look) -> { object3d, ready, update(playerState, dt, ctx), setLook, dispose, anchor }
import * as THREE from 'three';
import { Motion, ik } from './moves.js';
import { Arm, ang, rot } from './arm.js';

export const DEFAULT_LOOKS = [
  { id: 'a1', name: '奥尔德', en: 'Alder', body: 'm1', skin: '#dba67f', hair: '#4a3222', shirt: '#f4f6f8', trim: '#1f6fd0', shorts: '#1b2a49', shoes: '#f5f7fa', accent: '#1f6fd0', racket: '#1f4fa8', band: '#f4f6f8' },
  { id: 'b1', name: '洛朗', en: 'Laurent', body: 'f1', skin: '#e4b08c', hair: '#7a4f2c', shirt: '#0f8f86', trim: '#e9fbf8', shorts: '#e9eef2', shoes: '#f7f7f9', accent: '#e8536b', racket: '#e8536b', visor: '#ffffff' },
  { id: 'a2', name: '门萨', en: 'Mensah', body: 'm2', skin: '#7b4c33', hair: '#17120f', shirt: '#f0b429', trim: '#17233f', shorts: '#17233f', shoes: '#ffffff', accent: '#f0b429', racket: '#22252b', band: '#17233f' },
  { id: 'b2', name: '奥塞', en: 'Osei', body: 'f2', skin: '#9a6243', hair: '#1c1412', shirt: '#e7e9f4', trim: '#6b3fd1', shorts: '#6b3fd1', shoes: '#ffffff', accent: '#6b3fd1', racket: '#6b3fd1', visor: '#6b3fd1' },
  { id: 'a3', name: '谭锐', en: 'Tan', body: 'm3', skin: '#e0b48c', hair: '#15151a', shirt: '#d2343f', trim: '#ffffff', shorts: '#f2f3f5', shoes: '#f2f3f5', accent: '#d2343f', racket: '#d2343f' },
  { id: 'b3', name: '森澪', en: 'Mori', body: 'f3', skin: '#e8bb98', hair: '#1d1a1e', shirt: '#f7f7f8', trim: '#2b8a57', shorts: '#2b8a57', shoes: '#ffffff', accent: '#2b8a57', racket: '#2b8a57', visor: '#2b8a57' },
];
for (const l of DEFAULT_LOOKS) l.portrait = new URL(`../../../assets/athletes/face_${l.id}.webp`, import.meta.url).href;
const arr = (v, unit) => { const l = unit ? v.length() || 1 : 1; return [v.x / l, v.y / l, v.z / l]; };
const cache = new Map(), V = THREE.Vector3, Q = THREE.Quaternion, clamp = (x, a, b) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t;
const BASE = new URL('../../../assets/athletes/', import.meta.url).href;
const VERSION = 2, STORE = 'realtennis-assets';      // raise VERSION when the files in assets/athletes change
/** File from the browser's own store (second visit: no download), otherwise from the net. */
async function stored(url) {
  const key = `${url}?v=${VERSION}`; let c = null; try { c = await caches.open(STORE); const hit = await c.match(key); if (hit) return hit; } catch (e) { /* private mode or http: no store */ }
  const r = await fetch(key); if (!r.ok) throw new Error(`${r.status} ${url}`); if (c) { try { await c.put(key, r.clone()); for (const q of await c.keys()) if (!q.url.endsWith(`?v=${VERSION}`)) c.delete(q); } catch (e) { /* store full */ } } return r;
}
/** Human mesh: gzip, planar delta-coded streams (tools/athletes/export.py). */
export function loadBody(id) {
  if (cache.has(id)) return cache.get(id);
  const p = (async () => {
    const [res, pic] = await Promise.all([stored(`${BASE}${id}.bin.gz`), stored(`${BASE}${id}.jpg`).then((r) => r.blob()).then((b) => createImageBitmap(b, { imageOrientation: 'flipY' }))]);
    let buf = await res.arrayBuffer(); const h = new Uint8Array(buf, 0, 2); if (h[0] === 0x1f && h[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();      // some servers unpack .gz themselves
    const n = new DataView(buf).getUint32(0, true), meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), o = 4 + n, geo = {};
    const un = (A, off, N, k, Out) => { const a = new A(buf, o + off, N * k), b = new Out(N * k); for (let j = 0; j < k; j++) { let v = 0; for (let i = 0; i < N; i++) { v += a[j * N + i]; b[i * k + j] = v; } } return b; };      // columns of differences -> rows of values (wraps like the encoder)
    for (const q of meta.parts) {
      const g = new THREE.BufferGeometry(), P = Float32Array.from(un(Uint16Array, q.pos, q.n, 3, Uint16Array), (x, i) => q.lo[i % 3] + x / 65535 * (q.hi[i % 3] - q.lo[i % 3])), uv = Float32Array.from(un(Uint16Array, q.uv, q.n, 2, Uint16Array), (x, i) => q.ul[i % 2] + x / 65535 * (q.uh[i % 2] - q.ul[i % 2])), nor = un(Uint8Array, q.nor, q.n, 3, Int8Array), c = un(Uint8Array, q.col, q.n, 2, Uint8Array), C = new Float32Array(q.n * 3), N4 = new Int8Array(q.n * 4);
      for (let i = 0; i < q.n; i++) { C[i * 3] = c[i * 2] / 255; C[i * 3 + 1] = c[i * 2 + 1] / 200; for (let j = 0; j < 3; j++) N4[i * 4 + j] = nor[i * 3 + j]; }
      g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N4, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('skinIndex', new THREE.BufferAttribute(un(Uint8Array, q.si, q.n, 4, Uint8Array), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(un(Uint8Array, q.sw, q.n, 4, Uint8Array), 4, true)); g.setAttribute('aInfo', new THREE.BufferAttribute(C, 3)); g.setIndex(new THREE.BufferAttribute(un(Uint16Array, q.idx, q.t * 3, 1, Uint16Array), 1));
      g.boundingSphere = new THREE.Sphere(new V(0, 1, 0), 3); geo[q.name] = g;
    }
    const tex = new THREE.Texture(pic); tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.needsUpdate = true; return { meta, geo, tex };
  })(); cache.set(id, p); p.catch(() => cache.delete(id)); return p;
}
// ---------------------------------------------------------------- materials
let clothN = null;
function clothNormal() {                                     // fine weave + soft creases
  if (clothN) return clothN; const N = 256, h = new Float32Array(N * N), r = (s) => { const x = Math.sin(s * 127.1) * 43758.5453; return x - Math.floor(x); };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let v = 0; for (const [f, a, s] of [[1, 5, 1], [2, 2.6, 2], [3, 1.4, 3]]) v += a * Math.sin(2 * Math.PI * (f * x / N + 0.8 * Math.sin(2 * Math.PI * y / N * (s % 3 + 1) + r(s) * 6)) + r(s + 9) * 6); h[y * N + x] = v; }
  const d = new Uint8Array(N * N * 4), at = (x, y) => h[((y + N) % N) * N + (x + N) % N]; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const nx = (at(x - 1, y) - at(x + 1, y)) * 0.55, ny = (at(x, y - 1) - at(x, y + 1)) * 0.55, l = Math.hypot(nx, ny, 1), i = (y * N + x) * 4; d[i] = (nx / l * 0.5 + 0.5) * 255; d[i + 1] = (ny / l * 0.5 + 0.5) * 255; d[i + 2] = (1 / l * 0.5 + 0.5) * 255; d[i + 3] = 255; }
  clothN = new THREE.DataTexture(d, N, N); clothN.wrapS = clothN.wrapT = THREE.RepeatWrapping; clothN.magFilter = THREE.LinearFilter; clothN.minFilter = THREE.LinearMipmapLinearFilter; clothN.generateMipmaps = true; clothN.repeat.set(3, 2); clothN.needsUpdate = true; return clothN;
}
/** PBR material with baked occlusion (aInfo.x) and an extra per-part colour rule (GLSL using vInfo, vRest = rest position). */
function pbr(color, o = {}, rule = '', uni = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, ...o });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uni); const decl = Object.keys(uni).map((k) => `uniform ${uni[k].value.isColor ? 'vec3' : 'float'} ${k};`).join('\n');
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aInfo; varying vec3 vInfo; varying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvInfo = aInfo; vRest = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vInfo; varying vec3 vRest;\n${decl}`).replace('#include <color_fragment>', `#include <color_fragment>\n${rule}`)
      .replace('#include <aomap_fragment>', 'float bakedAO = mix(0.28, 1.0, smoothstep(0.05, 0.95, vInfo.x)); reflectedLight.indirectDiffuse *= bakedAO; reflectedLight.indirectSpecular *= bakedAO * bakedAO;' + (o.userData && o.userData.sss ? ' reflectedLight.indirectDiffuse *= vec3(1.16, 1.0, 0.86);' : '') + ' reflectedLight.directDiffuse *= mix(0.72, 1.0, bakedAO);' + (o.userData && o.userData.sss ? ' reflectedLight.directDiffuse += diffuseColor.rgb * vec3(0.30, 0.09, 0.04) * pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.0);' : ''));
  }; m.customProgramCacheKey = () => rule + Object.keys(uni).join() + (o.userData && o.userData.sss ? 's' : ''); return m;
}
const C3 = (c) => ({ value: new THREE.Color(c) });
let irisT = null;
function irisTex() { if (irisT) return irisT; const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#d9d0ca'; g.fillRect(0, 0, 256, 256); const q = g.createRadialGradient(128, 128, 60, 128, 128, 128); q.addColorStop(0, 'rgba(190,120,110,0)'); q.addColorStop(1, 'rgba(190,120,110,.5)'); g.fillStyle = q; g.fillRect(0, 0, 256, 256); const i = g.createRadialGradient(128, 128, 14, 128, 128, 58); i.addColorStop(0, '#5a3a22'); i.addColorStop(0.6, '#6f4a2c'); i.addColorStop(1, '#2a1a10'); g.fillStyle = i; g.beginPath(); g.arc(128, 128, 58, 0, 7); g.fill(); g.fillStyle = '#0a0808'; g.beginPath(); g.arc(128, 128, 25, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.arc(146, 108, 9, 0, 7); g.fill(); irisT = new THREE.CanvasTexture(c); irisT.colorSpace = THREE.SRGBColorSpace; return irisT; }

function racketMesh(color, grip = '#f2f2f0') {
  const G = new THREE.Group(), paint = new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, metalness: 0.15, clearcoat: 0.8, clearcoatRoughness: 0.2 }), dark = new THREE.MeshStandardMaterial({ color: '#17181c', roughness: 0.5 }), tape = new THREE.MeshStandardMaterial({ color: grip, roughness: 0.9 });
  const beam = new THREE.Shape(); beam.absellipse(0, 0, 0.0108, 0.0058, 0, Math.PI * 2); const add = (g, m, sh = true) => { const q = new THREE.Mesh(g, m); q.castShadow = sh; G.add(q); return q; };
  const head = new THREE.CatmullRomCurve3(Array.from({ length: 28 }, (_, i) => { const a = i / 28 * Math.PI * 2, y = Math.cos(a); return new V(Math.sin(a) * (0.13 - 0.008 * Math.max(0, -y)), 0.505 + y * 0.168, 0); }), true); add(new THREE.ExtrudeGeometry(beam, { steps: 72, extrudePath: head, bevelEnabled: false }), paint);
  for (const s of [-1, 1]) add(new THREE.ExtrudeGeometry(beam, { steps: 14, extrudePath: new THREE.CatmullRomCurve3([new V(s * 0.006, 0.13, 0), new V(s * 0.013, 0.21, 0), new V(s * 0.045, 0.3, 0), new V(s * 0.1, 0.4, 0)]), bevelEnabled: false }), paint);
  add(new THREE.CylinderGeometry(0.0145, 0.0152, 0.05, 8).translate(0, 0.128, 0).scale(1, 1, 0.9), dark); const hd = add(new THREE.CylinderGeometry(0.0155, 0.0165, 0.215, 8).translate(0, 0, 0).scale(1, 1, 0.88), tape); void hd; add(new THREE.CylinderGeometry(0.0165, 0.0195, 0.014, 8).translate(0, -0.112, 0).scale(1, 1, 0.9), dark);
  const P = []; for (let i = -7; i <= 7; i++) { const x = i * 0.0155, h = 0.163 * Math.sqrt(Math.max(0, 1 - (x / 0.127) ** 2)); P.push(x, 0.505 - h, 0, x, 0.505 + h, 0); } for (let i = -9; i <= 9; i++) { const y = i * 0.0168, w = 0.126 * Math.sqrt(Math.max(0, 1 - (y / 0.166) ** 2)); P.push(-w, 0.505 + y, 0, w, 0.505 + y, 0); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.add(new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ color: '#f4f4ee', transparent: true, opacity: 0.75 }))); const bed = add(new THREE.CircleGeometry(1, 32).scale(0.125, 0.162, 1).translate(0, 0.505, 0), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false }), false); void bed; return G;
}
const TRAIL = 16;

// ---------------------------------------------------------------- the character
/** opts (first person): arms = draw only the arms, keys = own stroke poses, racket = object to hold instead of the plain racket, sweet = distance hand -> its sweet spot */
export function createCharacter(look, opts = {}) {
  let L = { ...DEFAULT_LOOKS[0], band: null, visor: null, ...(look || {}) }, alive = true, R = null; const object3d = new THREE.Group(); object3d.name = 'Athlete';
  const own = [], keep = (m) => { own.push(m); return m; };
  const X = new V(1, 0, 0), Y = new V(0, 1, 0), v1 = new V(), v2 = new V(), v3 = new V(), q1 = new Q(), q2 = new Q(), q3 = new Q(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4();
  /** rotation that takes the rest frame (axis a, helper b) to the target frame (axis c, helper d) */
  const frame = (m, a, b) => { v1.copy(a).normalize(); v2.copy(b).addScaledVector(v1, -b.dot(v1)); if (v2.lengthSq() < 1e-8) v2.set(v1.y, -v1.x, 0.3).addScaledVector(v1, -(v1.y * v1.x - v1.x * v1.y + 0.3 * v1.z)); v2.normalize(); v3.crossVectors(v1, v2); return m.makeBasis(v1, v2, v3); };
  const aim = (out, a, b, c, d) => { frame(m1, c, d); frame(m2, a, b).transpose(); return out.setFromRotationMatrix(m1.multiply(m2)); };

  async function build() {
    const B = await loadBody(L.body); if (!alive) return; clear();
    const rig = new THREE.Group(), { meta, geo, tex } = B, ix = {}, bones = meta.bones.map((b, i) => { ix[b.n] = i; const q = new THREE.Bone(); q.name = b.n; return q; }), rest = meta.bones.map((b) => new V(...b.h));
    meta.bones.forEach((b, i) => { if (b.p >= 0) { bones[b.p].add(bones[i]); bones[i].position.copy(rest[i]).sub(rest[b.p]); } else { rig.add(bones[i]); bones[i].position.copy(rest[i]); } }); rig.updateMatrixWorld(true); const skel = new THREE.Skeleton(bones), D = (a, b) => rest[ix[b]].clone().sub(rest[ix[a]]);
    const sideR = rest[ix['upperarm01.R']].x < 0 ? 'R' : 'L';                                                                       // the athlete's right arm has x < 0 (left = +x)
    const only = opts.arms ? 'if (abs(vRest.x) < uSx * 1.02 || (vRest.y < 0.80 && abs(vRest.x) < 0.36)) discard; if (length(vViewPosition) < uNear * (0.70 + 0.30 * fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584)))))) discard; if (vRest.x * uHide > 0.0 && fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584)))) < abs(uHide) * 1.02) discard;' : '', uNear = { value: 0.26 }, uHide = { value: 0 }, uSx = { value: Math.abs(rest[ix['upperarm01.L']].x) }, skin = keep(pbr(L.skin, { map: tex, roughness: 0.56, userData: { sss: true } }, only, opts.arms ? { uSx, uNear, uHide } : {})), hair = keep(pbr(L.hair, { roughness: 0.5, side: THREE.DoubleSide }, 'diffuseColor.rgb *= 0.45 + 0.75 * vInfo.y;'));
    const cloth = (c, rule, uni, o = {}) => keep(pbr(c, { roughness: 0.86, normalMap: clothNormal(), normalScale: new THREE.Vector2(0.5, 0.5), side: THREE.DoubleSide, ...o }, rule, uni));
    const S = { top: rest[ix.neck01].y, hip: rest[ix['upperleg01.L']].y, sx: Math.abs(rest[ix['upperarm01.L']].x) };
    const mats = {
      skin, hair, tail: hair, lash: keep(new THREE.MeshStandardMaterial({ color: '#3a2a22', roughness: 0.9, transparent: true, opacity: 0.55, side: THREE.DoubleSide })), eyes: keep(new THREE.MeshPhysicalMaterial({ map: irisTex(), roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05 })),
      band: cloth(L.visor || L.band || L.accent, '', {}, { roughness: 0.95 }),
      // shirt: side panels, a chest stripe and collar in the trim colour
      shirt: cloth(L.shirt, `{ float armw = vInfo.y;  float side = smoothstep(uSx * 0.80, uSx * 0.815, abs(vRest.x)) * step(vRest.y, uTop - 0.20) * step(armw, 0.12); float band = smoothstep(0.0035, 0.0, abs(vRest.y + 0.35 * abs(vRest.x) - (uTop - 0.215)) - 0.016) + smoothstep(0.0035, 0.0, abs(vRest.y + 0.35 * abs(vRest.x) - (uTop - 0.262)) - 0.006); band *= step(armw, 0.3); diffuseColor.rgb = mix(diffuseColor.rgb, uTrim, clamp(max(side, band), 0.0, 1.0)); }`, { uTrim: C3(L.trim), uSx: { value: S.sx }, uTop: { value: S.top } }),
      shorts: cloth(L.shorts, '{ float st = smoothstep(0.004, 0.0, abs(vRest.z + 0.005) - 0.013) * step(uSx * 0.62, abs(vRest.x)); diffuseColor.rgb = mix(diffuseColor.rgb, uTrim, st); }', { uTrim: C3(L.accent), uSx: { value: S.sx } }), skirt: cloth(L.shorts, '', {}),
      sock: cloth('#f3f4f6', '{ float st = smoothstep(0.003, 0.0, abs(vRest.y - 0.165) - 0.006); diffuseColor.rgb = mix(diffuseColor.rgb, uTrim, st); }', { uTrim: C3(L.accent) }),
      shoe: cloth(L.shoes, '{ float h = vRest.y; float sole = step(h, 0.030); float mid = smoothstep(0.002, 0.0, abs(h - 0.033) - 0.003); float sw = smoothstep(0.004, 0.0, abs(h - 0.052 - 0.35 * (vRest.z - 0.02)) - 0.008) * step(abs(vRest.z - 0.03), 0.075); diffuseColor.rgb = mix(diffuseColor.rgb, uTrim, max(mid, sw)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93), sole); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16), step(h, 0.008)); }', { uTrim: C3(L.accent) }, { roughness: 0.6 }),
    };
    const meshes = []; for (const k in geo) { const q = new THREE.SkinnedMesh(geo[k], mats[k]); q.castShadow = k !== 'lash' && k !== 'eyes'; q.receiveShadow = true; q.frustumCulled = false; q.bind(skel, new THREE.Matrix4()); rig.add(q); meshes.push(q); }
    // visor brim rides on the head bone (the band itself is part of the mesh)
    if (L.visor && geo.band) { const hh = rest[ix.head], P = geo.band.attributes.position; let zf = -1, w = 0, yf = 0; for (let i = 0; i < P.count; i++) { if (P.getZ(i) > zf) { zf = P.getZ(i); yf = P.getY(i); } w = Math.max(w, Math.abs(P.getX(i))); } const rows = 6, cols = 24, V3 = [], I = [];
      for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) { const a = (c / cols - 0.5) * Math.PI * 0.92, t = r / rows, x = Math.sin(a) * (w * 0.985 + 0.006 * t), z = zf - w * 1.18 + Math.cos(a) * (w * 1.18 + 0.066 * t * Math.pow(Math.cos(a), 0.6)); V3.push(x, yf - 0.010 - 0.020 * t * Math.cos(a) - 1.9 * x * x, z); if (r < rows && c < cols) { const k = r * (cols + 1) + c; I.push(k, k + cols + 1, k + 1, k + 1, k + cols + 1, k + cols + 2); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(V3, 3)); g.setIndex(I); g.computeVertexNormals(); const q = new THREE.Mesh(g, keep(new THREE.MeshStandardMaterial({ color: L.visor, roughness: 0.75, side: THREE.DoubleSide }))); q.position.set(-hh.x, -hh.y, -hh.z); q.castShadow = true; bones[ix.head].add(q); }
    const wrist = (s) => { const q = new THREE.Mesh(new THREE.CylinderGeometry(0.0345, 0.0315, 0.062, 28, 1, true), keep(new THREE.MeshStandardMaterial({ color: L.accent, roughness: 0.95, side: THREE.DoubleSide }))); const a = `lowerarm02.${s}`, d = D(`lowerarm01.${s}`, `wrist.${s}`).normalize(); q.quaternion.setFromUnitVectors(Y, d); q.position.copy(D(a, `wrist.${s}`)).addScaledVector(d, -0.045); q.castShadow = true; bones[ix[a]].add(q); (api.bands || (api.bands = {}))[s] = q; }; wrist('R'); if (meta.sex === 'm') wrist('L');
    const rk = opts.racket ? new THREE.Group() : racketMesh(L.racket); if (opts.racket) rk.add(opts.racket); rig.add(rk); if (opts.arms) for (const n of ['shirt', 'hair', 'tail', 'lash', 'eyes', 'band', 'shorts', 'skirt', 'sock', 'shoe']) if (geo[n]) meshes.find((q) => q.geometry === geo[n]).visible = false;
    const tg = new THREE.BufferGeometry(), tp = new Float32Array(TRAIL * 6), tc = new Float32Array(TRAIL * 8).fill(1); tg.setAttribute('position', new THREE.BufferAttribute(tp, 3).setUsage(THREE.DynamicDrawUsage)); tg.setAttribute('color', new THREE.BufferAttribute(tc, 4).setUsage(THREE.DynamicDrawUsage)); const ti = []; for (let i = 0; i < TRAIL - 1; i++) ti.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); tg.setIndex(ti); const trail = new THREE.Mesh(tg, keep(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }))); trail.frustumCulled = false; trail.renderOrder = 4; rig.add(trail);
    object3d.add(rig);
    const arm = (s) => { const u = D(`upperarm01.${s}`, `lowerarm01.${s}`), f = D(`lowerarm01.${s}`, `wrist.${s}`), n = new V().crossVectors(u, new V(0, 0, 1)).normalize(), k = D(`wrist.${s}`, `finger3-1.${s}`), ac = D(`finger5-1.${s}`, `finger2-1.${s}`).normalize(); const palm = new V().crossVectors(k, ac).normalize(), th = D(`finger1-1.${s}`, `finger1-3.${s}`); if (th.dot(palm) < 0) palm.negate(); return { s, u, f, n, lu: u.length(), lf: f.length(), k, ac, palm, side: Math.sign(u.x), gripSign: new V().crossVectors(ac, k).dot(palm) > 0 ? 1 : -1, fing: [1, 2, 3, 4, 5].map((q) => [1, 2, 3].map((j) => ix[`finger${q}-${j}.${s}`])) }; };
    const leg = (s) => { const u = D(`upperleg01.${s}`, `lowerleg01.${s}`), f = D(`lowerleg01.${s}`, `foot.${s}`); return { s, u, f, n: new V().crossVectors(u, new V(0, 0, -1)).normalize(), lu: u.length(), lf: f.length() }; };
    const ls = sideR === 'R' ? 'L' : 'R', A = { r: arm(sideR), l: arm(ls) }, G = { r: leg(sideR), l: leg(ls) }, W = meta.bones.map(() => new Q());
    const dim = { hip: rest[ix['upperleg01.L']].y + 0.0, thigh: G.r.lu, shin: G.r.lf, ankle: rest[ix['foot.L']].y, spine: rest[ix['shoulder01.L']].y - rest[ix['upperleg01.L']].y + 0.0, shoulderX: S.sx, hipX: Math.abs(rest[ix['upperleg01.L']].x), upper: A.r.lu, fore: A.r.lf + 0.055, sweet: opts.sweet || 0.505, head: 0.12 };
    api.hide = uHide; api.near = uNear;      // first person: parts of the arm closer to the eye than this dissolve
    R = { rig, meta, ix, bones, rest, W, A, G, rk, trail, tg, tp, tc, hist: [], mot: new Motion(dim, opts.keys), dim, sideR, ls, tail: [], pos: rest.map((p) => p.clone()), meshes }; api.motion = R.mot; if (last) api.update(last, 0.016, lastCtx);
  }
  function clear() { if (R) { object3d.remove(R.rig); R.rig.traverse((q) => { if (q.isMesh && !q.isSkinnedMesh && q.geometry) q.geometry.dispose(); }); R = null; } for (const m of own) m.dispose(); own.length = 0; }
  let last = null, lastCtx = {};
  // set a bone's orientation in character space (rest orientation = identity) and refresh its position from its parent
  const put = (n) => { const { bones, ix, meta, W, pos, rest } = R, i = ix[n], p = meta.bones[i].p; if (p >= 0) { pos[i].copy(rest[i]).sub(rest[p]).applyQuaternion(W[p]).add(pos[p]); q3.copy(W[p]).invert().multiply(W[i]); bones[i].quaternion.copy(q3); } return pos[i]; };
  const yp = (o, y, p, r = 0) => o.setFromEuler(new THREE.Euler(p, y, r, 'YXZ'));

  function pose(o, ps, dt, ctx) {
    const { ix, W, A, G, pos, rest, bones, sideR, ls, mot } = R, dom = ps.hand === 'L' ? 1 : -1, arms = dom < 0 ? [A.r, A.l] : [A.l, A.r], legs = dom < 0 ? [G.r, G.l] : [G.l, G.r]; void ls; void sideR;
    // ---- trunk: pelvis, five spine segments and neck share the turn (hips lead, shoulders follow)
    const pq = yp(new Q(), o.pelvisYaw, o.tilt * 0.45, o.bend * 0.5), cq = yp(new Q(), o.chestYaw, o.tilt * 1.05, o.bend), hq = yp(new Q(), o.headYaw, -o.headPitch + 0.04);
    W[ix.root].copy(pq); const mid = v1.copy(rest[ix['upperleg01.L']]).add(rest[ix['upperleg01.R']]).multiplyScalar(0.5).sub(rest[ix.root]).applyQuaternion(pq); pos[ix.root].set(o.pelvis[0], o.pelvis[1], o.pelvis[2]).sub(mid); bones[ix.root].position.copy(pos[ix.root]); bones[ix.root].quaternion.copy(pq);
    ['spine05', 'spine04', 'spine03', 'spine02', 'spine01'].forEach((n, i) => { W[ix[n]].slerpQuaternions(pq, cq, [0.12, 0.34, 0.6, 0.85, 1][i]); put(n); }); ['neck01', 'neck02', 'head'].forEach((n, i) => { W[ix[n]].slerpQuaternions(cq, hq, [0.3, 0.62, 1][i]); put(n); });
    // ---- arms
    const Hh = [new V(...o.hand[0]), new V(...o.hand[1])], axis = new V(...o.racketA), two = o.two;
    for (let i = 0; i < 2; i++) {
      const a = arms[i], s = a.s, tgt = Hh[i], cup = i === 1 && o.cup, hold = i === 0 || two > 0.5; let cK, cA; if (cup) { const kl = a.k.length(), P = new V(...cup.palm).normalize(); cK = new V(...cup.k); cK.addScaledVector(P, -cK.dot(P)).normalize(); cA = new V().crossVectors(P, cK).multiplyScalar(new V().crossVectors(a.k, a.ac).dot(a.palm) < 0 ? -1 : 1); tgt.addScaledVector(P, -cup.under).addScaledVector(cK, -kl * 1.02); if (a.ik && a.ik.fd) tgt.addScaledVector(new V(...a.ik.fd), kl * 0.92); }      // open hand under a ball
      // shoulder girdle: the blade slides toward the reach
      const sh = put(`clavicle.${s}`), S0 = v2.copy(rest[ix[`upperarm01.${s}`]]).sub(rest[ix[`clavicle.${s}`]]).applyQuaternion(cq).clone(), want = tgt.clone().sub(sh).normalize(), dir = S0.clone().normalize(); q1.setFromUnitVectors(dir, want); q2.identity().slerp(q1, 0.16); W[ix[`clavicle.${s}`]].copy(q2).multiply(cq); put(`clavicle.${s}`); W[ix[`shoulder01.${s}`]].copy(W[ix[`clavicle.${s}`]]); put(`shoulder01.${s}`); const P = put(`upperarm01.${s}`).clone();
      // an elbow and a grip that stay inside the range of human joints (arm.js); twist is spread along the bones so the skin does not wring
      if (!a.ik) { const cr = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], u0 = arr(a.u, 1), f0 = arr(a.f, 1), n0 = arr(a.n); a.ik = new Arm({ side: a.side, lu: a.lu, lf: a.lf, hand: a.k.length() * 0.92 }); a.tu0 = ang(a.ik.hinge0(u0, cr), n0, u0); a.ik.tf0 = a.tf0 = ang(n0.map((x) => x * a.side), arr(a.palm), f0); }
      const cb = [arr(v1.set(1, 0, 0).applyQuaternion(cq)), arr(v1.set(0, 1, 0).applyQuaternion(cq)), arr(v1.set(0, 0, 1).applyQuaternion(cq))], back = i === 0 && o.back;
      const r = opts.arms ? a.ik.follow(arr(P), arr(tgt), hold ? o.racketA : null, o.pole[i], cb, dt) : a.ik.solve(arr(P), arr(tgt), hold ? o.racketA : null, o.pole[i], cb, [0, 0.1, back ? -1 : 1], hold ? 0.10 + 0.22 * (o.cw || 0) : 0, dt, Math.max(o.cw || 0, i === 0 ? 0.75 * (o.live || 0) : 0)), T3 = (q) => new V(q[0], q[1], q[2]), u = T3(r.u), f = T3(r.f), tw = Math.max(-1.9, Math.min(1.9, Math.atan2(Math.sin(r.tu - a.tu0), Math.cos(r.tu - a.tu0)))), tf = r.tf - a.tf0, hq2 = new Q(); a.last = r;
      aim(W[ix[`upperarm01.${s}`]], a.u, a.n, u, T3(rot(r.n, r.u, -tw * 0.5))); put(`upperarm01.${s}`); aim(W[ix[`upperarm02.${s}`]], a.u, a.n, u, T3(rot(r.n, r.u, -tw * 0.1))); put(`upperarm02.${s}`);
      aim(W[ix[`lowerarm01.${s}`]], a.f, a.n, f, T3(rot(r.n, r.f, tf * 0.18))); put(`lowerarm01.${s}`); aim(W[ix[`lowerarm02.${s}`]], a.f, a.n, f, T3(rot(r.n, r.f, tf * 0.68))); put(`lowerarm02.${s}`);
      aim(hq2, a.k, a.ac, cup ? cK : T3(r.k), cup ? cA : T3(r.across)); if (opts.arms && i === 1) { if (a.hq) hq2.copy(a.hq.slerp(hq2, 1 - Math.exp(-22 * dt))); else a.hq = hq2.clone(); } W[ix[`wrist.${s}`]].copy(hq2); const wp = put(`wrist.${s}`);
      if (hold) { const g = v1.copy(a.k).multiplyScalar(0.92).applyQuaternion(hq2).add(wp).addScaledVector(T3(r.pn), 0.022); if (i === 0) { Hh[0].copy(g); axis.set(...r.A); o.racketA = r.A; if (two > 0.5) Hh[1].copy(g).addScaledVector(axis, 0.09); } }
      const curl = cup ? [[0.10, 0.25, 0.25], [0.30, 0.42, 0.30], [0.30, 0.45, 0.32], [0.34, 0.48, 0.34], [0.42, 0.52, 0.36]].map((q) => q.map((x) => x * (1 - 0.75 * cup.open))) : hold ? [[0.35, 0.5, 0.5], [0.95, 1.25, 0.8], [1.05, 1.3, 0.8], [1.1, 1.3, 0.8], [1.15, 1.3, 0.8]] : [[0.15, 0.2, 0.2], [0.25, 0.35, 0.25], [0.32, 0.4, 0.3], [0.38, 0.45, 0.3], [0.45, 0.5, 0.35]], ax = a.ac;
      a.fing.forEach((J, q) => J.forEach((b, j) => { const c = curl[q][j]; if (q === 0) { bones[b].quaternion.setFromAxisAngle(ax, c * a.gripSign * 0.9); if (hold && j === 0) { q1.setFromAxisAngle(v3.copy(a.k).normalize(), 0.45 * (new V().crossVectors(v3, ax).dot(a.palm) < 0 ? 1 : -1)); bones[b].quaternion.premultiply(q1); } } else bones[b].quaternion.setFromAxisAngle(ax, c * a.gripSign); }));
    }
    R.rk.position.copy(Hh[0]); { const N = new V(...o.racketN); frame(m1, axis, N); v1.setFromMatrixColumn(m1, 0); v2.setFromMatrixColumn(m1, 1); v3.crossVectors(v1, v2); m2.makeBasis(v3, v1, v2); R.rk.quaternion.setFromRotationMatrix(m2); }
    // ---- legs
    for (let i = 0; i < 2; i++) {
      const g = legs[i], s = g.s; W[ix[`upperleg01.${s}`]].copy(pq); const P = put(`upperleg01.${s}`).clone(), ft = o.foot[i], c = [ft[0], ft[1], ft[2]], kn = [0, 0, 0]; ik([P.x, P.y, P.z], c, g.lu, g.lf, o.kpole[i], kn); const u = new V(kn[0] - P.x, kn[1] - P.y, kn[2] - P.z), f = new V(c[0] - kn[0], c[1] - kn[1], c[2] - kn[2]), n = new V().crossVectors(u, f); if (n.lengthSq() < 1e-5) n.crossVectors(u, new V(-o.kpole[i][0], 0, -1)); n.normalize();
      aim(W[ix[`upperleg01.${s}`]], g.u, g.n, u, n); put(`upperleg01.${s}`); W[ix[`upperleg02.${s}`]].copy(W[ix[`upperleg01.${s}`]]); put(`upperleg02.${s}`); aim(W[ix[`lowerleg01.${s}`]], g.f, g.n, f, n); put(`lowerleg01.${s}`); W[ix[`lowerleg02.${s}`]].copy(W[ix[`lowerleg01.${s}`]]); put(`lowerleg02.${s}`);
      yp(W[ix[`foot.${s}`]], o.footYaw[i], o.footPitch[i]); put(`foot.${s}`); yp(W[ix[`toe1-1.${s}`]], o.footYaw[i], Math.min(0.05, o.footPitch[i] * 0.25)); put(`toe1-1.${s}`);
    }
    // ---- ponytail: three springy segments
    if (ix.tail1 !== undefined) { const T = R.tail; for (let k = 1; k <= 3; k++) { const i = ix[`tail${k}`], p = R.meta.bones[i].p, base = v1.copy(rest[i]).sub(rest[p]).applyQuaternion(W[p]).add(pos[p]).clone(), len = k < 3 ? rest[i].distanceTo(rest[ix[`tail${k + 1}`]]) : 0.07, dRest = (k < 3 ? rest[ix[`tail${k + 1}`]].clone().sub(rest[i]) : new V(0, -1, 0.1)).normalize(); const st = T[k] || (T[k] = { x: base.clone().addScaledVector(dRest, len), v: new V() }); const wx = object3d.position.x, wz = object3d.position.z; if (k === 1) { R.mv = R.lp ? new V(wx - R.lp[0], 0, wz - R.lp[1]).applyAxisAngle(Y, -mot.yaw) : new V(); R.lp = [wx, wz]; } st.x.sub(R.mv); const goal = base.clone().addScaledVector(dRest.clone().applyQuaternion(W[p]).lerp(new V(0, -1, -0.1), 0.45).normalize(), len); st.v.addScaledVector(goal.sub(st.x), 160 * dt); st.v.multiplyScalar(Math.exp(-9 * dt)); st.x.addScaledVector(st.v, dt); const d = st.x.clone().sub(base).normalize(); st.x.copy(base).addScaledVector(d, len); q1.setFromUnitVectors(dRest.clone().applyQuaternion(hq), d); W[i].copy(q1).multiply(hq); put(`tail${k}`); } }
    void ctx; void X;
  }
  const api = {
    object3d, motion: null, get look() { return L; }, get eyeHeight() { return R ? R.meta.eye[1] : 1.7; }, get hipHeight() { return R ? R.dim.hip : 0.94; }, ready: null,
    update(ps, dt, ctx = {}) {
      last = ps; lastCtx = ctx; if (!R) { object3d.position.set(ps.pos.x, 0, ps.pos.z); return; } dt = Math.max(1e-4, Math.min(0.05, dt));
      const o = R.mot.update(ps, dt, { ...ctx, ball: ctx.ballPos, plan: !!ps.plan || (ps.anim.prep || 0) > 0 }); object3d.position.set(ps.pos.x, 0, ps.pos.z); object3d.rotation.y = R.mot.yaw; pose(o, ps, dt, ctx);
      const A = o.racketA, H = o.hand[0], tip = [0, 1, 2].map((c) => H[c] + A[c] * 0.67), mid = [0, 1, 2].map((c) => H[c] + A[c] * 0.4), fast = (ps.anim.name === 'swing' || ps.anim.name === 'serve') && o.phase > 0.36 && o.phase < 0.72 ? 1 : 0; R.hist.unshift([tip, mid, fast]); if (R.hist.length > TRAIL) R.hist.pop();
      for (let i = 0; i < TRAIL; i++) { const q = R.hist[Math.min(i, R.hist.length - 1)]; for (let c = 0; c < 3; c++) { R.tp[i * 6 + c] = q[0][c]; R.tp[i * 6 + 3 + c] = q[1][c]; } const al = q[2] * Math.pow(1 - i / (TRAIL - 1), 2) * 0.26; R.tc[i * 8 + 3] = al; R.tc[i * 8 + 7] = al * 0.1; } R.tg.attributes.position.needsUpdate = R.tg.attributes.color.needsUpdate = true;
    },
    /** Fixed pose (umpire, spectators): o = same fields as Motion.out. */
    still(o, racket = false) { if (!R) return; R.mot.yaw = 0; R.rk.visible = racket; R.trail.visible = false; const q = { ...R.mot.out, pelvisYaw: 0, chestYaw: 0, tilt: 0, bend: 0, headYaw: 0, headPitch: 0, two: 0, racketA: [0, 1, 0], racketN: [0, 0, 1], pole: [[-0.6, -1, -0.3], [0.6, -1, -0.3]], kpole: [[-0.1, 0.4, 1], [0.1, 0.4, 1]], footYaw: [-0.15, 0.15], footPitch: [0, 0], ...o }; for (let i = 0; i < 12; i++) pose(q, { hand: 'R' }, 1 / 30, {}); },
    /** First person: only one free hand, holding `ball` (world) on the open palm. o = { ball, open, k, palm } in world directions, shoulders at (x, y, z), hand = racket hand of the player. */
    cup(o, x, y, z, hand, dt) { if (!R) return; R.mot.yaw = 0; R.rk.visible = R.trail.visible = false; object3d.position.set(x, y, z); object3d.rotation.y = R.mot.yaw = Math.PI; const f = (a) => [-a[0], a[1], -a[2]], p = f([o.ball[0] - x, o.ball[1] - y, o.ball[2] - z]), s = hand === 'L' ? 1 : -1; const q = { ...R.mot.out, pelvis: [0, R.dim.hip, 0], pelvisYaw: 0, chestYaw: 0, tilt: 0, bend: 0, headYaw: 0, headPitch: 0, two: 0, racketA: [0, 1, 0], racketN: [0, 0, 1], hand: [[s * 0.3, 0.9, 0.1], p], pole: [[s * 0.6, -1, -0.3], [-s * 0.5, -1, -0.1]], kpole: [[-0.1, 0.4, 1], [0.1, 0.4, 1]], foot: [[-0.1, 0.08, 0], [0.1, 0.08, 0]], footYaw: [0, 0], footPitch: [0, 0], cup: { k: f(o.k), palm: f(o.palm), open: o.open, under: o.under } }; for (let i = 0; i < (dt ? 1 : 6); i++) { q.hand[1] = p.slice(); pose(q, { hand }, dt || 1 / 30, {}); } },
    setLook(n) { L = { ...DEFAULT_LOOKS[0], band: null, visor: null, ...(n || {}) }; api.ready = build(); },
    anchor(kind, out = new V()) { if (!R) return out.copy(object3d.position).add(v1.set(0, 1.1, 0)); const o = R.mot.out; if (kind === 'toss') out.set(o.hand[1][0], o.hand[1][1] + 0.05, o.hand[1][2] + 0.03); else out.set(...[0, 1, 2].map((c) => o.hand[0][c] + o.racketA[c] * R.dim.sweet)); return out.applyAxisAngle(Y, R.mot.yaw).add(v1.set(object3d.position.x, 0, object3d.position.z)); },
    /** World position of a bone, e.g. 'lowerarm01.R'. */
    joint(n, out = new V()) { return R ? out.copy(R.pos[R.ix[n]]).applyAxisAngle(Y, R.mot.yaw).add(object3d.position) : out; },
    arms() { return R ? [['R', R.A.r.last], ['L', R.A.l.last]].filter((x) => x[1]) : []; },
    dispose() { alive = false; clear(); object3d.removeFromParent(); },
  };
  api.ready = build().catch((e) => { console.error('athlete failed', e); }); return api;
}
