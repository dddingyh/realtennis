// Clear-day sky: background dome and a matching image-based light, both from one small shader.
import * as THREE from 'three';
export const SUN_DIR = new THREE.Vector3(0.52, 0.66, 0.42).normalize();
const FRAG = `varying vec3 vD; uniform vec3 uSun; uniform float uDisc, uCloud, uNight;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 6; i++) { s += a * n(p); p = p * 2.03 + 17.; a *= .5; } return s; }
void main(){ vec3 d = normalize(vD); float y = max(d.y, 0.0); vec3 c = mix(vec3(0.52, 0.72, 0.93), vec3(0.07, 0.23, 0.58), pow(y, 0.55)); float sd = max(dot(d, uSun), 0.0); c += vec3(1.0, 0.86, 0.62) * (0.30 * pow(sd, 8.0) + 0.5 * pow(sd, 60.0));
  if (uCloud > 0.0 && d.y > 0.02) { vec2 p = d.xz / (d.y + 0.12) * 1.15; float f = fbm(p + 0.6 * fbm(p * 1.7)); float m = smoothstep(0.50, 0.80, f) * smoothstep(0.02, 0.22, d.y); float l = smoothstep(0.85, 0.45, fbm(p + uSun.xz * 0.22)); c = mix(c, mix(vec3(0.72, 0.77, 0.84), vec3(1.12, 1.09, 1.05), l), m * 0.85 * uCloud); }
  if (d.y < 0.0) c = mix(c, vec3(0.30, 0.36, 0.42), smoothstep(0.0, -0.08, d.y)); c += uDisc * vec3(1.0, 0.92, 0.78) * smoothstep(0.9985, 0.9995, dot(d, uSun)) * 40.0; if (uNight > 0.5) { c = mix(vec3(0.030, 0.045, 0.085), vec3(0.006, 0.010, 0.026), pow(y, 0.4)); if (uDisc < 0.5) { c += vec3(0.95, 1.0, 1.08) * 5.0 * smoothstep(0.55, 0.62, d.y) * smoothstep(0.80, 0.72, d.y); c += 0.10; } } gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
export function skyMesh(r = 700, disc = 0, cloud = 1) { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { uSun: { value: SUN_DIR }, uDisc: { value: disc }, uCloud: { value: cloud }, uNight: { value: 0 } }, vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: FRAG })); m.renderOrder = -10; m.frustumCulled = false; return m; }
/** Image-based light; ground = colour bounced from the court. */
export function skyLight(renderer, ground = '#3d6ea8', night = false) { const s = new THREE.Scene(), k = skyMesh(50, 0, 0.6); k.material.toneMapped = false; k.material.uniforms.uNight.value = night ? 1 : 0; s.add(k); const g = new THREE.Mesh(new THREE.CircleGeometry(48, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(ground).multiplyScalar(night ? 0.45 : 0.75) })); g.position.y = -2; s.add(g); const p = new THREE.PMREMGenerator(renderer), old = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping; const t = p.fromScene(s, 0.02).texture; renderer.toneMapping = old; p.dispose(); return t; }
