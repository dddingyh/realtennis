// The player's swing rhythm (engine biasMs: how much later than the engine's ideal moment his swings arrive, display + eye + habit), kept
// between sessions and shared by the lab and the game. Stored in this browser only.
const KEY = 'realtennis.rhythm2';            // '2': rhythms learned before the peak-sequence recogniser were measured on the wrong part of the swing
export function loadRhythm() {
  try { const r = JSON.parse(localStorage.getItem(KEY)); return r && Number.isFinite(r.ms) ? r : null; } catch (e) { return null; }
}
export function saveRhythm(ms, n, calibrated = false) {
  const old = loadRhythm();
  const r = { ms: Math.round(ms), n: Math.round(n), calibrated: calibrated || !!(old && old.calibrated) };
  try { localStorage.setItem(KEY, JSON.stringify(r)); } catch (e) { /* private mode */ }
  return r;
}
export function clearRhythm() { try { localStorage.removeItem(KEY); } catch (e) { /* */ } }
/** Start from the stored rhythm. The weight is small: a friend who takes over the phone is learned within a few swings. */
export function applyRhythm(sim, i = 0) {
  const r = loadRhythm();
  if (!r || !sim || typeof sim.setBias !== 'function') return false;
  sim.setBias(i, r.ms, Math.min(5, r.n || 0));
  return true;
}
/** Remember what the engine has learned (call it after the player's strokes). */
export function keepRhythm(sim, i = 0) {
  const p = sim && sim.P && sim.P[i];
  if (p && p.biasOn && p.biasN >= 6) saveRhythm(p.biasMs, p.biasN);
}
