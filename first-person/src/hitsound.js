// The sound of racket and ball: recordings from real courts (assets/SOUNDS.md, all CC0), several takes of everything, never the same twice in a row.
// What happened decides the take, loudness and brightness: a harder contact is shorter, therefore brighter; a frame hit is dull. The far player is quieter, duller and arrives later.
import { TAKES } from './soundmap.js';
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t;
/** How a clean hit sounds: the player chooses in the menu, because taste decides here and not a measurement. */
export const STYLES = [['full', '饱满'], ['wood', '木质'], ['court', '现场']];
/** event of the engine -> { set, gain, cut (Hz), rate, late (s) } */
export function choose(e = {}, style = 'full') {
  const kmh = e.speedKmh || 90, serve = !!e.serve || e.type === 'serve', shot = serve ? 'serve' : e.shot || 'topspin', far = !!(e.pos && e.pos.z < 0), hard = clamp((kmh - 45) / (serve ? 125 : 95), 0.04, 1), clean = clamp((e.quality ?? 0.7) * 1.3 - (e.mishit ? 0.5 : 0), 0, 1), bad = clean < 0.3;
  const set = shot === 'slice' || shot === 'drop' ? 'slice' : style;
  // a clean, firm stroke is the reward of the game: loud, with a dry crack on top; everything else stays clearly below it
  const crisp = bad || shot === 'slice' || shot === 'lob' || shot === 'drop' ? 0 : clamp(((e.quality ?? 0.7) - 0.66) / 0.24, 0, 1) * clamp((hard - 0.22) / 0.3, 0, 1) * (far ? 0.45 : 1);
  let gain = lerp(0.42, 0.88, hard) * (0.70 + 0.30 * clean) * (1 + 0.65 * crisp), cut = 1900 * Math.pow(2, 2.6 * hard), rate = serve ? 0.97 : shot === 'volley' ? 1.10 : lerp(0.93, 1.04, hard); if (bad) { cut = Math.min(cut, 1100); rate *= 0.80; gain *= 0.75; }
  return { set, crisp, body: hard, gain: gain * (far ? 0.40 : 1), cut: far ? Math.min(cut, 5200) : cut, rate, late: far ? 0.06 : 0, far };
}
export function chooseBounce(e = {}, surface = 'hard') {
  const far = !!(e.pos && e.pos.z < 0), hard = clamp((e.speed ?? 16) / 28, 0.15, 1), s = { hard: [7000, 1, 1], clay: [2600, 0.90, 0.85], grass: [1500, 0.84, 0.70] }[surface] || [7000, 1, 1]; return { set: 'bounce', gain: lerp(0.18, 0.62, hard) * s[2] * (far ? 0.38 : 1), cut: s[0] * lerp(0.6, 1, hard) * (far ? 0.7 : 1), rate: s[1], late: far ? 0.05 : 0, far };
}
/** Puts the recordings into the place of the simple sounds of an Sfx object. */
export function installHitSounds(sfx, url = new URL('../assets/tennis.wav', import.meta.url)) {
  let raw = null, buf = null, from = null, hall = null; const last = {}; if (typeof fetch === 'function') raw = fetch(url).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).catch((e) => { console.warn('sounds missing', e); return null; });
  const ready = () => { const c = sfx.ctx; if (!c || c.state !== 'running') return false; if (from !== c) { from = c; buf = null; if (raw) raw.then((b) => b && c.decodeAudioData(b.slice(0))).then((b) => { buf = b || null; }).catch((e) => console.warn('sounds unreadable', e)); } return !!buf; };
  // an open stadium: a few early reflections and a short soft tail
  const room = () => { const c = sfx.ctx; if (hall && hall.context === c) return hall; const sr = c.sampleRate, n = Math.round(sr * 1.0), b = c.createBuffer(2, n, sr); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let lp = 0; for (let i = 0; i < n; i++) { const t = i / sr; lp += ((Math.random() * 2 - 1) - lp) * 0.25; d[i] = lp * Math.exp(-t / 0.24) * 0.32 * Math.min(1, t / 0.03); } for (const [t, a] of [[0.052, 0.5], [0.083, 0.35], [0.121, 0.22]]) d[Math.round((t + ch * 0.004) * sr)] += a; } hall = c.createConvolver(); hall.buffer = b; hall.connect(sfx.master); return hall; };
  // Strokes do not go through the compressor of the other sounds: it flattens exactly the first milliseconds that make a hit crisp. Own bus with a soft ceiling.
  let bus = null; const strokes = () => { const c = sfx.ctx; if (bus && bus.context === c) return bus; bus = c.createGain(); bus.gain.value = 1.0 * sfx.volume; const w = c.createWaveShaper(), n = 1025, k = new Float32Array(n); for (let i = 0; i < n; i++) { const x = (i / (n - 1) * 2 - 1); k[i] = Math.tanh(1.5 * x) / Math.tanh(1.5) * 0.97; } w.curve = k; w.oversample = '4x'; bus.connect(w); w.connect(c.destination); if (sfx.tap) w.connect(sfx.tap); return bus; };
  const duck = (d) => { const g = sfx.crowdGain && sfx.crowdGain.gain; if (!g) return; const t = sfx.ctx.currentTime, v = g.value; if (duck.until > t) return; duck.until = t + 0.4; g.setValueAtTime(v, t); g.linearRampToValueAtTime(v * (1 - 0.6 * d), t + 0.01); g.linearRampToValueAtTime(v, t + 0.4); }; duck.until = 0;
  const play = (o, pan = 0, wet = 0.10, target = null) => {
    if (sfx.muted) return false;
    if (!ready()) return false; const c = sfx.ctx, L = o.set.split('+').flatMap((k) => TAKES[k]); let i = Math.floor(Math.random() * L.length); if (i === last[o.set] && L.length > 1) i = (i + 1) % L.length; last[o.set] = i; const [at, len] = L[i], s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter(), w = c.createGain();
    s.buffer = buf; s.playbackRate.value = o.rate * (0.975 + Math.random() * 0.05); f.type = 'lowpass'; f.Q.value = 0.5; f.frequency.value = Math.min(o.cut, c.sampleRate * 0.45); g.gain.value = o.gain; w.gain.value = wet; s.connect(f); let e = f; const eq = (type, freq, db, q = 0.8) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = freq; b.gain.value = db; b.Q.value = q; e.connect(b); e = b; }; if (o.crisp > 0) { eq('peaking', 950, 3.5 * o.crisp, 0.9); } if (o.body > 0) eq('peaking', 420, 3 * o.body, 0.9); if (o.high) eq('highpass', o.high, 0); e.connect(g); let out = g; if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p; } out.connect(target || sfx.master); g.connect(w); w.connect(room()); const skip = o.skip || 0; s.start(c.currentTime + (o.late || 0), at + skip, len - skip); return true;
  };
  sfx.hit = (e = {}) => {
    const o = choose(e, sfx.style || 'full'), pan = sfx._pan(e.pos) * 0.8; if (!ready()) return false; const b = strokes(); if (!o.far) duck(0.4 + 0.6 * o.crisp);
    if (o.set === 'slice') play({ ...o, set: sfx.style || 'full', gain: o.gain * 0.45 }, pan, 0.1, b);      // a slice is a hit too, under the hiss
    return play(o, pan, o.far ? 0.45 : 0.16 + 0.12 * o.crisp, b);
  };
  sfx.bounce = (e = {}) => { const o = chooseBounce(e, sfx.surface); return play(o, sfx._pan(e.pos) * 0.8, o.far ? 0.25 : 0.06); };
  sfx.wall = (e = {}) => play({ set: 'bounce', gain: 0.35 * clamp((e.speed || 5) / 15, 0.2, 1) * (e.pos && e.pos.z < 0 ? 0.5 : 1), cut: 900, rate: 0.7 }, sfx._pan(e.pos) * 0.8, 0.2);
  /** lead: s until the contact; the air is loudest just before it */
  sfx.swing = (hard = 0.6, lead = 0.15) => play({ late: Math.max(0, lead - 0.15), skip: clamp(0.15 - lead, 0, 0.12), set: 'swing', gain: lerp(0.10, 0.34, clamp(hard, 0, 1)), cut: 9000, rate: lerp(0.85, 1.25, clamp(hard, 0, 1)) }, 0, 0); /** three strokes to choose a sound by: pushed, normal, clean and hard */
  sfx.preview = () => { sfx.unlock(); let n = 0; const go = () => { if (!ready() && n++ < 40) { setTimeout(go, 50); return; } [[70, 0.75], [100, 0.8], [135, 0.97]].forEach(([speedKmh, quality], i) => setTimeout(() => sfx.hit({ shot: 'topspin', speedKmh, quality }), i * 520)); }; go(); }; sfx.soundsReady = ready; ready(); return sfx;
}
