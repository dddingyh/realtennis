// The sound of racket and ball: recordings from real courts (assets/SOUNDS.md, all CC0), several takes of everything, never the same twice in a row.
// Hits are played as they were recorded: the stroke only decides how loud, the opponent is quieter and arrives later.
import { TAKES } from './soundmap.js';
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t;
/** How well the ball was struck: timing and pace together. full: clean AND firm, the reward; poor: badly timed, stretched, off the centre; everything else is a normal hit. */
export function tier(e = {}) {
  const q = e.quality ?? 0.7, kmh = e.speedKmh || 90, serve = !!e.serve || e.type === 'serve'; if (e.save || q < 0.5 || (e.mishit && q < 0.65)) return 'poor'; return q >= 0.84 && kmh >= (serve ? 135 : 118) ? 'full' : 'normal';
}
/** event of the engine -> recording(s) and volume. Every tier has its own real hits; nothing is filtered or retuned. A full hit was put together from the court and from close by at the same moment (tools/make_sounds.py). */
export function choose(e = {}) {
  const kmh = e.speedKmh || 90, serve = !!e.serve || e.type === 'serve', shot = serve ? 'serve' : e.shot || 'topspin', far = !!(e.pos && e.pos.z < 0), t = tier(e), hard = clamp((kmh - 50) / (serve ? 120 : 90), 0, 1);
  const sets = t === 'poor' ? ['poor'] : shot === 'slice' || shot === 'drop' ? ['slice'] : t === 'full' ? ['full'] : shot === 'volley' ? ['volley'] : ['normal'], [lo, hi] = { full: [0.90, 1], normal: [0.42, 0.68], poor: [0.24, 0.40] }[t];
  return { raw: true, tier: t, sets, gain: lerp(lo, hi, hard) * (far ? 0.34 : 1), late: far ? 0.06 : 0, far };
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
  // The hits go straight to the loudspeaker: recording, volume, left / right. No filter, no compressor, no echo.
  const straight = (o, pan, set, share) => { if (sfx.muted || !ready()) return false; const c = sfx.ctx, L = TAKES[set]; let i = Math.floor(Math.random() * L.length); if (i === last[set] && L.length > 1) i = (i + 1) % L.length; last[set] = i; const [at, len] = L[i], s = c.createBufferSource(), g = c.createGain(); s.buffer = buf; g.gain.value = o.gain * share * Math.min(1, sfx.volume * 1.2); s.connect(g); let out = g; if (o.far && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan * 0.5; g.connect(p); out = p; } out.connect(c.destination); if (sfx.tap) out.connect(sfx.tap); s.start(c.currentTime + o.late, at, len); return true; };
  const duck = (d) => { const g = sfx.crowdGain && sfx.crowdGain.gain; if (!g) return; const t = sfx.ctx.currentTime, v = g.value; if (duck.until > t) return; duck.until = t + 0.4; g.setValueAtTime(v, t); g.linearRampToValueAtTime(v * (1 - 0.6 * d), t + 0.01); g.linearRampToValueAtTime(v, t + 0.4); }; duck.until = 0;
  const play = (o, pan = 0, wet = 0.10) => {
    if (sfx.muted) return false;
    if (!ready()) return false; const c = sfx.ctx, L = o.set.split('+').flatMap((k) => TAKES[k]); let i = Math.floor(Math.random() * L.length); if (i === last[o.set] && L.length > 1) i = (i + 1) % L.length; last[o.set] = i; const [at, len] = L[i], s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter(), w = c.createGain();
    s.buffer = buf; s.playbackRate.value = o.rate * (0.975 + Math.random() * 0.05); f.type = 'lowpass'; f.Q.value = 0.5; f.frequency.value = Math.min(o.cut, c.sampleRate * 0.45); g.gain.value = o.gain; w.gain.value = wet; s.connect(f); f.connect(g); let out = g; if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p; } out.connect(sfx.master); g.connect(w); w.connect(room()); const skip = o.skip || 0; s.start(c.currentTime + (o.late || 0), at + skip, len - skip); return true;
  };
  sfx.hit = (e = {}) => { const o = choose(e); if (!ready()) return false; if (!o.far) duck(o.tier === 'full' ? 1 : o.tier === 'poor' ? 0.2 : 0.5); const pan = sfx._pan(e.pos); return straight(o, pan, o.sets[0], 1); };
  sfx.bounce = (e = {}) => { const o = chooseBounce(e, sfx.surface); return play(o, sfx._pan(e.pos) * 0.8, o.far ? 0.25 : 0.06); };
  sfx.wall = (e = {}) => play({ set: 'bounce', gain: 0.35 * clamp((e.speed || 5) / 15, 0.2, 1) * (e.pos && e.pos.z < 0 ? 0.5 : 1), cut: 900, rate: 0.7 }, sfx._pan(e.pos) * 0.8, 0.2);
  /** lead: s until the contact; the air is loudest just before it */
  sfx.swing = (hard = 0.6, lead = 0.15) => play({ late: Math.max(0, lead - 0.15), skip: clamp(0.15 - lead, 0, 0.12), set: 'swing', gain: lerp(0.10, 0.34, clamp(hard, 0, 1)), cut: 9000, rate: lerp(0.85, 1.25, clamp(hard, 0, 1)) }, 0, 0); /** three strokes to choose a sound by: pushed, normal, clean and hard */
  /** menu: how the three kinds of hits sound */
  sfx.preview = (t = 'full') => { sfx.unlock(); let n = 0; const go = () => { if (!ready() && n++ < 40) { setTimeout(go, 50); return; } const [speedKmh, quality] = { full: [140, 0.95], normal: [100, 0.72], poor: [75, 0.3] }[t]; for (let i = 0; i < 3; i++) setTimeout(() => sfx.hit({ shot: 'topspin', speedKmh, quality }), i * 650); }; go(); }; sfx.soundsReady = ready; ready(); return sfx;
}
