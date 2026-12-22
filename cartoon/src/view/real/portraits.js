// Head-and-shoulder pictures of the athletes for the menu (baked by dev_portraits.html) with the same light as the court.
import * as THREE from 'three';
import { createCharacter } from './athlete.js';
import { skyLight } from './sky.js';
export async function makePortraits(looks, px = 176) {
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); r.setSize(px, px, false); r.setClearColor(0, 0); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
  const s = new THREE.Scene(), cam = new THREE.PerspectiveCamera(11.5, 1, 0.1, 20); s.environment = skyLight(r, '#8b8f96'); const d = new THREE.DirectionalLight('#fff0dc', 2.8); d.position.set(3, 5, 6); s.add(d); const out = [];
  for (const l of looks) { const c = createCharacter(l); await c.ready; c.still({ pelvis: [0, c.hipHeight - 0.01, 0], foot: [[-0.13, 0.09, 0], [0.13, 0.09, 0]], hand: [[-0.3, 0.85, 0.1], [0.3, 0.85, 0.1]], headYaw: -0.12, chestYaw: 0.25, pelvisYaw: 0.25 }); s.add(c.object3d); const y = c.eyeHeight; cam.position.set(0.35, y, 2.6); cam.lookAt(0, y - 0.05, 0); r.render(s, cam); out.push(r.domElement.toDataURL("image/webp", 0.9)); c.dispose(); }
  s.environment.dispose(); r.dispose(); r.forceContextLoss && r.forceContextLoss(); return out;
}
