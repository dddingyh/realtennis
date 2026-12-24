// The sound of the racket, calculated from what happens at the contact instead of being one sample for everything.
//
// Physics used: ball and strings touch for 3.5 ms (hard) to 6 ms (soft); the shorter the push, the higher the tones it excites, so a hard shot is not only louder but brighter.
// What rings: string bed (~500 Hz and overtones, damped within 20 to 40 ms), ball (~1.1 kHz, very short), frame (~140 Hz, felt as body), and, off the centre, the hoop (1.6 / 2.4 kHz, rings on:
// the ugly "tock" of a mishit). Topspin adds the brush of the strings, slice a longer hiss. A stadium answers with early reflections and a short tail.
const TAU = Math.PI * 2, clamp = (x, a, b) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t;
/** Samples of one hit. o: { hard 0..1 (speed of the stroke), clean 0..1 (how central), kind, seed } */
export function renderHit(o = {}, sr = 44100) {
  const hard = clamp(o.hard ?? 0.6, 0, 1), clean = clamp(o.clean ?? 0.8, 0, 1), kind = o.kind || 'topspin', n = Math.round(sr * 0.34), out = new Float32Array(n); let s = (o.seed ?? Math.random() * 1e9) >>> 0 || 1; const rnd = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }, vary = (x, p) => x * (1 + (rnd() - 0.5) * 2 * p);
  const touch = lerp(0.0062, 0.0034, hard) * (kind === 'volley' ? 0.9 : kind === 'slice' ? 1.12 : 1), off = 1 - clean, big = kind === 'serve' || kind === 'smash' ? 1 : 0, f0 = vary(lerp(455, 560, hard) * (kind === 'volley' ? 1.08 : 1), 0.03);
  // [frequency, level, decay s]
  const modes = [[vary(142, 0.05), 0.20 + 0.12 * big, 0.042 + 0.014 * big], [vary(245, 0.05), 0.30, 0.032], [f0, lerp(0.55, 0.95, clean), lerp(0.018, 0.034, clean)], [f0 * 1.59, 0.85, 0.020], [vary(1120, 0.04), 1.15, 0.013], [f0 * 2.9, 0.85, 0.012], [vary(2350, 0.06), 0.80, 0.008], [vary(3600, 0.08), 0.55, 0.0055],
    [vary(1640, 0.03), 1.5 * off * off, 0.075], [vary(2420, 0.03), 0.9 * off * off, 0.060], [vary(610, 0.05), 0.7 * off, 0.05]];
  // the ball pushes for `touch` seconds: what is much faster than that is hardly set in motion, so soft contacts lose their high tones
  for (const [f, a, tau] of modes) { if (a < 0.01) continue; const g = a / (1 + Math.pow(f * touch / 5.2, 2.2)) * (f > 900 ? lerp(0.6, 2.7, hard) : 1), w = TAU * f / sr, ph = rnd() * 0.5, up = Math.max(6, touch * 0.16 * sr), k = 1 / (tau * sr); for (let i = 0; i < n; i++) out[i] += g * Math.exp(-i * k) * Math.sin(w * i + ph) * (i < up ? i / up : 1); }
  // friction of the strings over the felt, and the crack of the first moment
  const brush = kind === 'slice' ? 0.30 : kind === 'topspin' || kind === 'lob' ? 0.17 : 0.09, bl = (kind === 'slice' ? 0.030 : 0.013) * sr; let lp = 0, hp = 0;
  for (let i = 0; i < n; i++) { const e = Math.exp(-i / bl) * Math.min(1, i / (0.0012 * sr)), x = (rnd() * 2 - 1), k = lerp(0.30, 0.62, hard); lp += (x - lp) * k; hp += (lp - hp) * 0.10; out[i] += (lp - hp) * e * brush * (0.4 + 0.6 * hard) * 2.6; if (i < 0.0035 * sr) out[i] += x * (1 - i / (0.0035 * sr)) * lerp(0.03, 0.60, hard * hard) * lerp(0.5, 1, clean); }
  let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(out[i])); const g = lerp(0.34, 1, Math.pow(hard, 1.15)) / (m || 1); for (let i = 0; i < n; i++) { const x = out[i] * g * 1.25, f = Math.min(1, (n - i) / (0.03 * sr)); out[i] = Math.tanh(x) * f; } return out;
}
/** Ball on the court. */
export function renderBounce(o = {}, sr = 44100) {
  const hard = clamp(o.hard ?? 0.5, 0, 1), surf = o.surface || 'hard', n = Math.round(sr * 0.16), out = new Float32Array(n), P = { hard: [[205, 1, 0.022], [430, 0.6, 0.014], [980, 0.45, 0.007]], clay: [[150, 1, 0.026], [310, 0.5, 0.014]], grass: [[118, 1, 0.030], [240, 0.35, 0.014]] }[surf] || [[205, 1, 0.022]], ns = { hard: [0.22, 0.006, 0.5], clay: [0.5, 0.030, 0.35], grass: [0.34, 0.022, 0.16] }[surf]; let lp = 0;
  for (const [f, a, t] of P) { const w = TAU * f * (0.97 + 0.06 * Math.random()) / sr; for (let i = 0; i < n; i++) out[i] += a * Math.exp(-i / (t * sr)) * Math.sin(w * i) * Math.min(1, i / (0.0008 * sr)); } for (let i = 0; i < n; i++) { lp += ((Math.random() * 2 - 1) - lp) * ns[2]; out[i] = Math.tanh((out[i] * 0.6 + lp * ns[0] * 2 * Math.exp(-i / (ns[1] * sr))) * lerp(0.35, 1, hard)); } return out;
}
/** Puts the calculated sounds into the place of the simple ones of an Sfx object. */
export function installHitSounds(sfx) {
  let hall = null; const bufs = new Map();
  const room = () => { const c = sfx.ctx; if (hall && hall.context === c) return hall; const sr = c.sampleRate, n = Math.round(sr * 1.1), b = c.createBuffer(2, n, sr); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let lp = 0; for (let i = 0; i < n; i++) { const t = i / sr; lp += ((Math.random() * 2 - 1) - lp) * (0.55 * Math.exp(-t * 2.2) + 0.08); d[i] = lp * Math.exp(-t / 0.26) * 0.5 * Math.min(1, t / 0.02); } for (const [t, a] of [[0.031, 0.5], [0.047, 0.38], [0.068, 0.3], [0.094, 0.22]]) { const k = Math.round((t + ch * 0.0035) * sr); for (let q = 0; q < 40; q++) d[k + q] += (Math.random() * 2 - 1) * a * (1 - q / 40); } } hall = c.createConvolver(); hall.buffer = b; const g = c.createGain(); g.gain.value = 0.42; hall.connect(g); g.connect(sfx.master); return hall; };
  const play = (key, make, { gain = 1, pan = 0, when = 0, cut = 0, wet = 0.5 }) => {
    const c = sfx.ctx; if (!c || c.state !== 'running') return; const k = `${key}:${(Math.random() * 3) | 0}`; let b = bufs.get(k); if (!b) { const d = make(c.sampleRate); b = c.createBuffer(1, d.length, c.sampleRate); b.getChannelData(0).set(d); bufs.set(k, b); if (bufs.size > 90) bufs.delete(bufs.keys().next().value); }
    const s = c.createBufferSource(), g = c.createGain(), w = c.createGain(); s.buffer = b; s.playbackRate.value = 0.98 + Math.random() * 0.04; g.gain.value = gain; w.gain.value = wet * gain; let o = s; if (cut) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut; o.connect(f); o = f; } if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; o.connect(p); o = p; } o.connect(g); g.connect(sfx.master); o.connect(w); w.connect(room()); s.start(c.currentTime + when);
  };
  sfx.hit = (e = {}) => {
    const kmh = e.speedKmh || 100, serve = !!e.serve || e.type === 'serve', shot = serve ? 'serve' : e.shot || 'topspin', hard = clamp((kmh - (serve ? 80 : 60)) / (serve ? 105 : 100), 0.05, 1), clean = clamp((e.quality ?? 0.7) * 1.25 - (e.mishit ? 0.45 : 0), 0, 1), far = e.pos && e.pos.z < 0, q = (x) => Math.round(x * 6) / 6;
    play(`${shot}${q(hard)}${q(clean)}`, (sr) => renderHit({ hard: q(hard), clean: q(clean), kind: shot }, sr), { gain: (far ? 0.42 : 1.05) * (0.75 + 0.35 * hard), pan: sfx._pan(e.pos) * 0.8, when: far ? 0.06 : 0, cut: far ? 3800 : 0, wet: far ? 0.9 : 0.32 });
  };
  sfx.bounce = (e = {}) => { const v = e.speed ?? 16, far = e.pos && e.pos.z < 0, hard = clamp(v / 28, 0.2, 1), q = Math.round(hard * 5) / 5; play(`b${sfx.surface}${q}`, (sr) => renderBounce({ hard: q, surface: sfx.surface }, sr), { gain: far ? 0.22 : 0.62, pan: sfx._pan(e.pos) * 0.8, when: far ? 0.05 : 0, cut: far ? 2500 : 0, wet: far ? 0.7 : 0.25 }); };
  return sfx;
}
