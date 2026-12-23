// Stage: owns the three.js renderer, scene graph, lights, venue, characters, ball view, particles and camera rig.
import * as THREE from 'three';
import { gfxState, canvasTex } from './gfx.js';
import { Stadium, THEMES } from './real/stadium.js';
import { skyLight, SUN_DIR as SUN } from './real/sky.js';
import { Ball3D } from './toon/ball3d.js';
import { Particles } from './ball.js';
import { ContactGuide } from './real/guide.js';
import { CameraRig } from './camera.js';
import { createPlaceholderCharacter, PLACEHOLDER_LOOKS } from './placeholder_char.js';

const NIGHT = new THREE.Vector3(-0.28, 0.94, 0.30).normalize();
const hex3 = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };

export class Stage {
  constructor(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.92;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    gfxState.maxAniso = Math.min(8, r.capabilities.getMaxAnisotropy());
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#9ccbf0');
    this.camera = new THREE.PerspectiveCamera(47, 16 / 9, 0.3, 900);
    this.rig = new CameraRig(this.camera);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 0); this.scene.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight(0xfff0dc, 3.1);
    sun.position.copy(SUN).multiplyScalar(70); sun.target.position.set(0, 0, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera; sc.left = -27; sc.right = 27; sc.top = 27; sc.bottom = -27; sc.near = 15; sc.far = 190;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.035; sun.shadow.radius = 4.5; sun.shadow.blurSamples = 16; sun.shadow.intensity = 0.9;
    this.scene.add(sun, sun.target);

    this.ball = new Ball3D(); this.scene.add(this.ball.group);
    this.fx = new Particles(); this.scene.add(this.fx.points);
    this.venue = null; this.chars = [null, null]; this.charGroup = new THREE.Group(); this.scene.add(this.charGroup);
    // player contact shadows
    const blobTex = canvasTex(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(10,15,30,0.36)'); gr.addColorStop(0.7, 'rgba(10,15,30,0.16)'); gr.addColorStop(1, 'rgba(10,15,30,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }, { aniso: false });
    this.blobs = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); m.position.y = 0.014; m.renderOrder = 2; this.scene.add(m); return m; });
    this.guide = new ContactGuide(); this.scene.add(this.guide.group); this.fp = false; this.live = null;      // first person: live() of the input layer
    this.surface = null;
    this.size = { w: 1, h: 1 };
    this.humanIdx = 0;
    this._v = new THREE.Vector3();
    this.idleState = null;
  }

  resize(w, h) {
    this.size.w = w; this.size.h = h;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.rig.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  setLight(night) { this.night = !!night; if (this.venue) this._light(); }
  _light() {                                                 // day: low sun; night: floodlights from the roof
    const n = this.night, L = THEMES[this.surface] || THEMES.hard; if (this.env) this.env.dispose(); this.env = skyLight(this.renderer, L.court, n); this.scene.environment = this.env; this.scene.environmentIntensity = n ? 0.42 : 0.95; this.sun.color.set(n ? '#f2f6ff' : '#fff0dc'); this.sun.intensity = n ? 2.15 : 3.1; this.sun.position.copy(n ? NIGHT : SUN).multiplyScalar(70); this.sun.shadow.intensity = n ? 0.62 : 0.9; this.sun.shadow.radius = n ? 7 : 4.5; this.venue.setNight(n);
  }

  setSurface(surface) {
    if (this.surface === surface && this.venue) return;
    if (this.venue) { this.scene.remove(this.venue.group); this.venue.dispose(); }
    this.surface = surface;
    this.venue = new Stadium(surface);
    this.scene.add(this.venue.group);
    const L = THEMES[surface] || THEMES.hard;
    this.dustColor = hex3(L.dust);
    this._light();
  }

  /** factory(look, opts) -> character; falls back to the placeholder if it throws. */
  setCharacters(factory, looks) {
    const key = JSON.stringify(looks.map((l) => l && l.id)); if (key === this._looks && this.chars[0]) return; this._looks = key;
    for (let i = 0; i < 2; i++) {
      const old = this.chars[i];
      if (old) { this.charGroup.remove(old.object3d); try { old.dispose(); } catch (e) { /* ignore */ } }
      let ch = null;
      const look = looks[i] || PLACEHOLDER_LOOKS[i];
      try { ch = factory(look, { index: i }); } catch (e) { console.warn('createCharacter failed, using placeholder', e); }
      if (!ch || !ch.object3d) ch = createPlaceholderCharacter(look);
      this.charGroup.add(ch.object3d);
      this.chars[i] = ch;
    }
  }

  /** resolves when the player models are loaded (or after `ms`, so that a bad connection cannot block the game) */
  loaded(ms = 15000) { return Promise.race([Promise.all(this.chars.map((c) => c && c.ready)), new Promise((r) => setTimeout(r, ms))]); }

  onEvent(e, state) {
    const v = this.venue, fx = this.fx;
    switch (e.type) {
      case 'hit': {
        this.ball.onHit();
        const vel = state.ball.vel;
        if (e.pos) fx.hitBurst(e.pos, vel, e.power || 0.5, e.quality == null ? 0.6 : e.quality);
        const big = e.shot === 'smash' || (e.serve && (e.speedKmh || 0) > 175);
        if (big) this.rig.shake(0.55 + (e.power || 0) * 0.3);
        else if ((e.power || 0) > 0.85) this.rig.shake(0.18);
        break;
      }
      case 'bounce': {
        this.ball.onBounce();
        if (e.pos) {
          const sp = Math.hypot(state.ball.vel.x, state.ball.vel.z);
          if (v && e.in !== false || true) v && v.addMark(e.pos.x, e.pos.z, sp);
          const amt = this.surface === 'clay' ? 9 : this.surface === 'grass' ? 5 : 3;
          fx.dust(e.pos.x, e.pos.z, this.dustColor, amt, sp);
        }
        break;
      }
      case 'net': this.rig.shake(0.12); break;
      case 'point': if (v) { v.crowd.applause(e.winner === this.humanIdx ? 1 : 0.6, 3.2); if (e.shots >= 8) v.crowd.applause(1, 4); } break;
      case 'big':
        if (!v) break;
        if (e.kind === 'ace') { v.crowd.ovation(0.55); this.rig.shake(0.35); }
        else if (e.kind === 'winner') v.crowd.ovation(0.45);
        else if (e.kind === 'longrally') { v.crowd.ovation(0.35); v.crowd.startWave(); }
        else if (e.kind === 'break') v.crowd.ovation(0.7);
        else if (e.kind === 'set') { v.crowd.ovation(0.9); fx.confetti(0, 5, -6, 30); }
        else if (e.kind === 'match') { v.crowd.ovation(1); v.crowd.startWave(); fx.confetti(0, 6, 0, 80); fx.confetti(0, 6, -8, 60); fx.confetti(4, 6, 6, 50); }
        break;
      default: break;
    }
  }

  worldToScreen(x, y, z, out) {
    this._v.set(x, y, z).project(this.camera);
    out.x = (this._v.x * 0.5 + 0.5) * this.size.w; out.y = (-this._v.y * 0.5 + 0.5) * this.size.h; out.on = this._v.z < 1;
    return out;
  }

  /** state: ArcadeSim state, or null for the menu preview. */
  update(dt, state, humanIdx = 0) {
    this.humanIdx = humanIdx;
    const st = state || this.idleState;
    if (this.venue) this.venue.update(dt, state);
    if (st) {
      for (let i = 0; i < 2; i++) {
        const ch = this.chars[i], p = st.players[i];
        if (!ch || !p) continue;
        ch.object3d.position.set(p.pos.x, 0, p.pos.z);
        ch.update(p, dt, { ballPos: st.ball.pos, live: this.fp && state && i === humanIdx && this.live ? this.live() : null });
        this.blobs[i].position.x = p.pos.x; this.blobs[i].position.z = p.pos.z;
        const j = Math.max(0, p.y || 0); this.blobs[i].scale.setScalar(1 - Math.min(0.5, j * 0.3));
      }
      const at = st.ball && st.ball.attach, hc = at ? this.chars[at.player] : null;
      this.ball.update(dt, st, this.camera, this.surface || 'hard', hc && hc.anchor ? hc.anchor('toss', this._v2 || (this._v2 = new THREE.Vector3())) : null);
    }
    this.fx.update(dt);
    this.rig.mode = state ? 'play' : 'menu';
    const own = this.chars[humanIdx], fp = this.fp && state && own && own.eye && !(state.match && state.match.phase === 'match-over'); if (own && own.setFirstPerson && this._fpOn !== (fp ? own : null)) { if (this._fpOn && this._fpOn.setFirstPerson) this._fpOn.setFirstPerson(false); own.setFirstPerson(fp); this._fpOn = fp ? own : null; }
    this.guide.update(dt, fp ? state : null, humanIdx, this.camera); if (fp) this.rig.first(dt, state, humanIdx, own); else this.rig.update(dt, state, humanIdx);
    this.fx.uniforms.uScale.value = this.renderer.domElement.height / (2 * Math.tan(this.camera.fov * Math.PI / 360));
  }

  render() { this.renderer.render(this.scene, this.camera); }
  info() { const i = this.renderer.info; return { calls: i.render.calls, tris: i.render.triangles, geoms: i.memory.geometries, tex: i.memory.textures }; }
}
