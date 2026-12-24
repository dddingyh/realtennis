// The sound of racket and ball: recordings from real courts (assets/SOUNDS.md, all CC0), several takes of everything, never the same twice in a row.
// What happened decides the take, loudness and brightness: a harder contact is shorter, therefore brighter; a frame hit is dull. The far player is quieter, duller and arrives later.
import { TAKES } from './soundmap.js';
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t;
/** event of the engine -> { set, gain, cut (Hz), rate, late (s) } */
export function choose(e = {}) {
  const kmh = e.speedKmh || 90, serve = !!e.serve || e.type === 'serve', shot = serve ? 'serve' : e.shot || 'topspin', far = !!(e.pos && e.pos.z < 0), hard = clamp((kmh - 45) / (serve ? 125 : 95), 0.04, 1), clean = clamp((e.quality ?? 0.7) * 1.3 - (e.mishit ? 0.5 : 0), 0, 1), bad = clean < 0.3;
  const set = shot === 'serve' || shot === 'smash' ? 'serve' : shot === 'slice' || shot === 'volley' || shot === 'lob' || shot === 'drop' || hard < 0.25 ? 'slice' : hard > 0.75 ? 'drive+serve' : 'drive';
  let gain = lerp(0.42, 1.15, hard), cut = 2600 * Math.pow(2, 2.8 * hard), rate = shot === 'volley' ? 1.05 : lerp(0.96, 1.03, hard); if (bad) { cut = Math.min(cut, 1700); rate *= 0.84; gain *= 0.85; }
  return { set, gain: gain * (far ? 0.40 : 1), cut: far ? Math.min(cut, 5200) : cut, rate, late: far ? 0.06 : 0, far };
}
export function chooseBounce(e = {}, surface = 'hard') {
  const far = !!(e.pos && e.pos.z < 0), hard = clamp((e.speed ?? 16) / 28, 0.15, 1), s = { hard: [7000, 1, 1], clay: [2600, 0.90, 0.85], grass: [1500, 0.84, 0.70] }[surface] || [7000, 1, 1]; return { set: 'bounce', gain: lerp(0.18, 0.62, hard) * s[2] * (far ? 0.38 : 1), cut: s[0] * lerp(0.6, 1, hard) * (far ? 0.7 : 1), rate: s[1], late: far ? 0.05 : 0, far };
}
/** Puts the recordings into the place of the simple sounds of an Sfx object. */
export function installHitSounds(sfx, url = new URL('../assets/tennis.wav', import.meta.url)) {
  let raw = null, buf = null, from = null, hall = null; const last = {}; if (typeof fetch === 'function') raw = fetch(url).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).catch((e) => { console.warn('sounds missing', e); return null; });
  const ready = () => { const c = sfx.ctx; if (!c || c.state !== 'running') return false; if (from !== c) { from = c; buf = null; if (raw) raw.then((b) => b && c.decodeAudioData(b.slice(0))).then((b) => { buf = b || null; }).catch((e) => console.warn('sounds unreadable', e)); } return !!buf; };
  // an open stadium: a few early reflections and a short soft tail
  const room = () => { const c = sfx.ctx; if (hall && hall.context === c) return hall; const sr = c.sampleRate, n = Math.round(sr * 0.7), b = c.createBuffer(2, n, sr); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let lp = 0; for (let i = 0; i < n; i++) { const t = i / sr; lp += ((Math.random() * 2 - 1) - lp) * 0.25; d[i] = lp * Math.exp(-t / 0.16) * 0.35 * Math.min(1, t / 0.03); } for (const [t, a] of [[0.052, 0.5], [0.083, 0.35], [0.121, 0.22]]) d[Math.round((t + ch * 0.004) * sr)] += a; } hall = c.createConvolver(); hall.buffer = b; hall.connect(sfx.master); return hall; };
  const play = (o, pan = 0, wet = 0.10) => {
    if (!ready()) return false; const c = sfx.ctx, L = o.set.split('+').flatMap((k) => TAKES[k]); let i = Math.floor(Math.random() * L.length); if (i === last[o.set] && L.length > 1) i = (i + 1) % L.length; last[o.set] = i; const [at, len] = L[i], s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter(), w = c.createGain();
    s.buffer = buf; s.playbackRate.value = o.rate * (0.975 + Math.random() * 0.05); f.type = 'lowpass'; f.Q.value = 0.5; f.frequency.value = Math.min(o.cut, c.sampleRate * 0.45); g.gain.value = o.gain; w.gain.value = wet; s.connect(f); f.connect(g); let out = g; if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p; } out.connect(sfx.master); g.connect(w); w.connect(room()); const skip = o.skip || 0; s.start(c.currentTime + (o.late || 0), at + skip, len - skip); return true;
  };
  sfx.hit = (e = {}) => { const o = choose(e); return play(o, sfx._pan(e.pos) * 0.8, o.far ? 0.30 : 0.10); };
  sfx.bounce = (e = {}) => { const o = chooseBounce(e, sfx.surface); return play(o, sfx._pan(e.pos) * 0.8, o.far ? 0.25 : 0.06); };
  /** lead: s until the contact; the air is loudest just before it */
  sfx.swing = (hard = 0.6, lead = 0.15) => play({ late: Math.max(0, lead - 0.15), skip: clamp(0.15 - lead, 0, 0.12), set: 'swing', gain: lerp(0.10, 0.34, clamp(hard, 0, 1)), cut: 9000, rate: lerp(0.85, 1.25, clamp(hard, 0, 1)) }, 0, 0); sfx.soundsReady = ready; ready(); return sfx;
}
