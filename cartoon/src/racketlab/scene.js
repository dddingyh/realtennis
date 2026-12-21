// three.js scene of the racket pose lab: procedural 68.5 cm racket on a hand/forearm stub, ground grid, axis gizmo,
// speed-coloured trail of the racket head and a frozen "ghost" of the last swing. No assets.
import * as THREE from 'three';
import { RACKET, speedColor, DEG } from './racketmath.js';

export const CAM_PRESETS = {
  behind: { az: 0, el: 13, dist: 2.35, target: [0.2, 1.1, -0.25], label: '背后' },
  side: { az: 90, el: 7, dist: 2.7, target: [0.2, 1.1, -0.2], label: '侧面' },
  top: { az: 0, el: 86, dist: 3.3, target: [0.2, 0.9, -0.3], label: '俯视' },
};
const TRAIL_MS = 1200, TRAIL_N = 120;

function labelSprite(text, color = '#cfe8ff', scale = 0.35) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 64;
  const g = c.getContext('2d'); g.font = 'bold 40px system-ui, "PingFang SC", "Microsoft YaHei", sans-serif'; g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 64, 34);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  sp.scale.set(scale, scale / 2, 1); return sp;
}

function buildRacket() {
  const R = RACKET, g = new THREE.Group();
  const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.1, ...o });
  // grip + butt cap
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.017, R.grip, 20), mat(0x20232b)); grip.position.y = R.grip / 2; g.add(grip);
  for (let i = 0; i < 6; i++) { const w = new THREE.Mesh(new THREE.TorusGeometry(0.0185, 0.0014, 6, 20), mat(0xff8a2b)); w.rotation.x = Math.PI / 2; w.position.y = 0.03 + i * 0.027; g.add(w); }
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.02, 0.014, 20), mat(0xff8a2b)); cap.position.y = -0.005; g.add(cap);
  // throat: two bars from the handle to the head frame
  const hy = R.headCenter, rx = R.headRx, ry = R.headRy;
  const frameMat = mat(0xf2f4f8, { roughness: 0.35 });
  const bar = (x0, y0, x1, y1) => {
    const len = Math.hypot(x1 - x0, y1 - y0), m = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, len, 10), frameMat);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, 0); m.rotation.z = -Math.atan2(x1 - x0, y1 - y0); return m;
  };
  const yb = hy - ry * Math.sqrt(1 - Math.pow(0.55, 2));
  g.add(bar(-0.012, R.grip, -rx * 0.55, yb), bar(0.012, R.grip, rx * 0.55, yb));
  // head frame
  const pts = []; for (let i = 0; i <= 64; i++) { const a = (i / 64) * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * rx, hy + Math.sin(a) * ry, 0)); }
  const frame = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 96, 0.0095, 8, true), mat(0x2d6cdf, { roughness: 0.3 })); g.add(frame);
  // strings (front face = the phone's screen side = cyan, back = orange)
  const tc = document.createElement('canvas'); tc.width = tc.height = 128; const t = tc.getContext('2d');
  t.strokeStyle = '#fff'; t.lineWidth = 2; for (let i = 0; i <= 8; i++) { t.beginPath(); t.moveTo(i * 16, 0); t.lineTo(i * 16, 128); t.moveTo(0, i * 16); t.lineTo(128, i * 16); t.stroke(); }
  const tex = new THREE.CanvasTexture(tc); tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  const sh = new THREE.Shape(); sh.absellipse(0, 0, rx - 0.008, ry - 0.008, 0, Math.PI * 2, false, 0);
  const sg = new THREE.ShapeGeometry(sh, 40);
  const uv = sg.attributes.uv, pos = sg.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) * 4 + 0.5, pos.getY(i) * 4 + 0.5);
  const front = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0x66e0ff, map: tex, transparent: true, opacity: 0.42, side: THREE.FrontSide, depthWrite: false }));
  const back = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0xffb36b, map: tex, transparent: true, opacity: 0.42, side: THREE.BackSide, depthWrite: false }));
  front.position.set(0, hy, 0.001); back.position.set(0, hy, -0.001); g.add(front, back);
  // the phone: slab on the grip, screen = +z
  const phone = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.152, 0.009), [mat(0x111418), mat(0x111418), mat(0x111418), mat(0x111418), mat(0x4a90e2, { emissive: 0x15385e, roughness: 0.2 }), mat(0x1b1f27)]);
  phone.position.set(0, 0.095, 0.0); g.add(phone);
  // local axes (device frame): x red, y green (racket axis), z blue (face normal)
  const ax = new THREE.AxesHelper(0.2); ax.position.set(0, 0.0, 0); g.add(ax);
  // hand + forearm stub (translucent)
  const skin = new THREE.MeshStandardMaterial({ color: 0xf0b48a, transparent: true, opacity: 0.3, roughness: 0.8, depthWrite: false });
  const hand = new THREE.Mesh(new THREE.SphereGeometry(0.052, 18, 14), skin); hand.position.set(0, 0.07, 0.0); hand.scale.set(1, 1.05, 0.9); g.add(hand);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.044, 0.3, 18), skin); arm.position.set(0, -0.12, 0); g.add(arm);
  return g;
}

function makeRibbon(n) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 2 * 3), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 2 * 4), 4));
  const idx = []; for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  geo.setIndex(idx);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
  m.frustumCulled = false; return m;
}
function makeLine(n) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 4), 4));
  const l = new THREE.Line(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false })); l.frustumCulled = false; return l;
}

export function createScene(canvas, { hand = [0.22, 1.05, 0] } = {}) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true }); }
  catch (e) { return null; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0e141b); scene.fog = new THREE.Fog(0x0e141b, 6, 14);
  const cam = new THREE.PerspectiveCamera(45, 1, 0.05, 40);
  scene.add(new THREE.HemisphereLight(0xdfeaff, 0x303844, 1.15));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(2, 4, 3); scene.add(sun);
  // ground
  const grid = new THREE.GridHelper(8, 32, 0x3b4b60, 0x232e3b); scene.add(grid);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 48), new THREE.MeshBasicMaterial({ color: 0x131b24 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -0.002; scene.add(floor);
  const axes = new THREE.AxesHelper(0.5); axes.position.set(-1.3, 0.001, 0.9); scene.add(axes);
  const lx = labelSprite('x 右', '#ff7b7b', 0.3), ly = labelSprite('y 上', '#7bff9a', 0.3), lz = labelSprite('z 后', '#7bb6ff', 0.3);
  lx.position.set(-0.72, 0.05, 0.9); ly.position.set(-1.3, 0.62, 0.9); lz.position.set(-1.3, 0.05, 1.5); scene.add(lx, ly, lz);
  const fwd = labelSprite('前 ↑', '#ffe08a', 0.5); fwd.position.set(0.22, 0.04, -1.9); scene.add(fwd);
  const fwdLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0.22, 0.003, -0.1), new THREE.Vector3(0.22, 0.003, -1.7)]), new THREE.LineDashedMaterial({ color: 0xffe08a, dashSize: 0.1, gapSize: 0.08 }));
  fwdLine.computeLineDistances(); scene.add(fwdLine);
  // racket
  const rig = new THREE.Group(); rig.position.set(...hand); scene.add(rig);
  const racket = buildRacket(); rig.add(racket);
  const pivot = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffe08a })); rig.add(pivot);
  // trail + ghost
  const ribbon = makeRibbon(TRAIL_N), line = makeLine(TRAIL_N); scene.add(ribbon, line);
  const ghostRibbon = makeRibbon(TRAIL_N), ghostLine = makeLine(TRAIL_N), ghostDot = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  ghostRibbon.visible = ghostLine.visible = ghostDot.visible = false; scene.add(ghostRibbon, ghostLine, ghostDot);
  const ghostRacket = buildRacket(); ghostRacket.traverse((o) => { if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach((m) => { m.transparent = true; m.opacity = Math.min(m.opacity ?? 1, 0.25); m.depthWrite = false; }); } });
  ghostRacket.visible = false; rig.add(ghostRacket); ghostRacket.removeFromParent(); scene.add(ghostRacket);

  // camera orbit
  const cur = { ...CAM_PRESETS.behind, target: CAM_PRESETS.behind.target.slice() }, goal = { ...cur, target: cur.target.slice() };
  let presetName = 'behind';
  function placeCam() {
    const az = cur.az * DEG, el = cur.el * DEG;
    cam.position.set(cur.target[0] + cur.dist * Math.sin(az) * Math.cos(el), cur.target[1] + cur.dist * Math.sin(el), cur.target[2] + cur.dist * Math.cos(az) * Math.cos(el));
    cam.lookAt(cur.target[0], cur.target[1], cur.target[2]);
  }
  function setPreset(name) { const p = CAM_PRESETS[name]; if (!p) return; presetName = name; Object.assign(goal, { az: p.az, el: p.el, dist: p.dist, target: p.target.slice() }); }
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, id: e.pointerId }; try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* */ } });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
    goal.az -= dx * 0.35; goal.el = Math.max(-5, Math.min(89, goal.el + dy * 0.3)); presetName = 'free';
  });
  const up = () => { drag = null; }; canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); goal.dist = Math.max(0.8, Math.min(7, goal.dist * (1 + Math.sign(e.deltaY) * 0.08))); }, { passive: false });

  function resize() {
    const r = canvas.getBoundingClientRect(), w = Math.max(2, Math.round(r.width)), h = Math.max(2, Math.round(r.height));
    renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
  }

  function fillRibbon(rb, ln, items, now, colorOf, ageMs, hand0) {
    const pa = rb.geometry.attributes.position, ca = rb.geometry.attributes.color, lp = ln.geometry.attributes.position, lc = ln.geometry.attributes.color;
    const N = Math.min(items.length, TRAIL_N), off = items.length - N;
    for (let i = 0; i < TRAIL_N; i++) {
      const it = items[Math.min(items.length - 1, off + Math.min(i, N - 1))];
      const live = i < N && it;
      const age = live ? now - it.t : 1e9, a = live ? Math.max(0, 1 - age / ageMs) : 0;
      const col = live ? colorOf(it) : [0, 0, 0], al = Math.pow(a, 1.3);
      if (it) {
        pa.setXYZ(i * 2, it.throat[0], it.throat[1], it.throat[2]); pa.setXYZ(i * 2 + 1, it.tip[0], it.tip[1], it.tip[2]);
        lp.setXYZ(i, it.head[0], it.head[1], it.head[2]);
      }
      ca.setXYZW(i * 2, col[0], col[1], col[2], al * 0.1); ca.setXYZW(i * 2 + 1, col[0], col[1], col[2], al * 0.55);
      lc.setXYZW(i, col[0], col[1], col[2], al);
    }
    pa.needsUpdate = ca.needsUpdate = lp.needsUpdate = lc.needsUpdate = true;
  }

  const api = {
    renderer, camera: cam, resize, setPreset, get preset() { return presetName; }, hand,
    // pose: PoseTrack.last item; track: PoseTrack
    update(track, now, dtMs) {
      const k = 1 - Math.exp(-dtMs / 160);
      for (const key of ['az', 'el', 'dist']) cur[key] += (goal[key] - cur[key]) * k;
      for (let i = 0; i < 3; i++) cur.target[i] += (goal.target[i] - cur.target[i]) * k;
      placeCam();
      const last = track.last;
      if (last) racket.quaternion.set(last.q[0], last.q[1], last.q[2], last.q[3]);
      const items = track.items.filter((i) => now - i.t <= TRAIL_MS);
      fillRibbon(ribbon, line, items, now, (it) => speedColor(it.headSpeed), TRAIL_MS);
      renderer.render(scene, cam);
    },
    // freeze the path of a swing: items = PoseTrack slice around the swing, color = css hex, tContact = host time of the peak
    setGhost(items, color, tContact) {
      if (!items || items.length < 2) return;
      const c = new THREE.Color(color), col = [c.r, c.g, c.b];
      fillRibbon(ghostRibbon, ghostLine, items.slice(-TRAIL_N), items[items.length - 1].t, () => col, 1e9);
      ghostRibbon.visible = ghostLine.visible = true;
      let best = items[0]; for (const it of items) if (Math.abs(it.t - tContact) < Math.abs(best.t - tContact)) best = it;
      ghostDot.position.set(best.head[0], best.head[1], best.head[2]); ghostDot.material.color.copy(c); ghostDot.visible = true;
      ghostRacket.position.set(...hand); ghostRacket.quaternion.set(best.q[0], best.q[1], best.q[2], best.q[3]); ghostRacket.visible = true;
    },
    clearGhost() { ghostRibbon.visible = ghostLine.visible = ghostDot.visible = ghostRacket.visible = false; },
    clearTrail() { /* the trail is derived from the PoseTrack: clear that instead */ },
    get ghostVisible() { return ghostRibbon.visible; },
    get racketQuat() { return racket.quaternion.toArray(); },
  };
  placeCam(); resize();
  return api;
}
