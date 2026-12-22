// Small head-and-shoulder pictures of the players for the menu, rendered once at start.
import * as THREE from 'three';
import { createCharacter } from './hero.js';
export function makePortraits(looks, px = 132) {
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); r.setSize(px, px, false); r.setClearColor(0, 0);
  const s = new THREE.Scene(), cam = new THREE.PerspectiveCamera(20, 1, 0.1, 20); s.add(new THREE.HemisphereLight('#eef6ff', '#d8c8b0', 2.1)); const d = new THREE.DirectionalLight('#fff1d8', 2.3); d.position.set(3, 5, 6); s.add(d); cam.position.set(0.35, 1.5, 2.75); cam.lookAt(0, 1.42, 0);
  const ps = { hand: 'R', pos: { x: 0, z: -0.001 }, vel: { x: 0, z: 0 }, y: 0, plan: null, anim: { name: 'walk', phase: 0, gait: 0, face: { x: 0, z: 1 }, dir: { x: 0, z: 1 }, accel: 0, contact: null, prep: 0 } }, out = [];
  for (const l of looks) { const c = createCharacter(l); for (let i = 0; i < 30; i++) c.update(ps, 1 / 60, { ballPos: { x: 1, y: 1.5, z: 6 } }); c.motion.out.headPitch = 0; c.object3d.traverse((o) => { if (o.material && o.material.transparent && o.renderOrder === 4) o.visible = false; }); s.add(c.object3d); r.render(s, cam); out.push(r.domElement.toDataURL()); c.dispose(); }
  r.dispose(); r.forceContextLoss && r.forceContextLoss(); return out;
}
