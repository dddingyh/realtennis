// Live canvas charts of the racket lab (last 3 s). Pure drawing: all data comes from PoseTrack + the marker lists.
import { SHOT_COLOR, SHOT_CN } from './racketmath.js';

export const WINDOW_MS = 3000;
const C = { grid: '#243142', axis: '#4a5b70', txt: '#8b99a8', line: '#4fc3f7', warn: '#ffc857', bad: '#ff6b6b', good: '#66d98a' };

function setup(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2), r = canvas.getBoundingClientRect();
  const w = Math.max(40, Math.round(r.width)), h = Math.max(40, Math.round(r.height));
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  const g = canvas.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  return { g, w, h };
}
function frame(g, w, h, now, yTicks, yMap, fmt) {
  g.font = '10px system-ui, sans-serif'; g.textBaseline = 'middle';
  for (const v of yTicks) { const y = yMap(v); g.strokeStyle = C.grid; g.lineWidth = 1; g.beginPath(); g.moveTo(34, y); g.lineTo(w - 4, y); g.stroke(); g.fillStyle = C.txt; g.textAlign = 'right'; g.fillText(fmt ? fmt(v) : String(v), 30, y); }
  for (let s = 0; s <= 3; s++) { const x = 34 + (w - 38) * (1 - s / 3); g.strokeStyle = C.grid; g.beginPath(); g.moveTo(x, 4); g.lineTo(x, h - 14); g.stroke(); g.fillStyle = C.txt; g.textAlign = 'center'; g.fillText(s === 0 ? '现在' : `-${s}s`, x, h - 6); }
}
function markers(g, w, h, now, swings, tosses, xMap, top = 4) {
  g.font = '10px system-ui, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'top';
  for (const s of swings) {
    if (now - s.t > WINDOW_MS) continue; const x = xMap(s.t), col = SHOT_COLOR[s.shot] || '#fff';
    g.strokeStyle = col; g.lineWidth = 1.5; g.setLineDash([]); g.beginPath(); g.moveTo(x, top); g.lineTo(x, h - 14); g.stroke();
    g.fillStyle = col; g.fillText(SHOT_CN[s.shot] || s.shot, Math.min(x + 3, w - 30), top + (s.row || 0) * 11);
  }
  for (const s of tosses) {
    if (now - s.t > WINDOW_MS) continue; const x = xMap(s.t);
    g.strokeStyle = '#ffe08a'; g.lineWidth = 1.5; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(x, top); g.lineTo(x, h - 14); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#ffe08a'; g.fillText('抛球', Math.min(x + 3, w - 30), top + 22);
  }
}

// |omega| with the detector thresholds
export function drawOmega(canvas, items, now, { swings, tosses, startDps, minPeakDps }) {
  const { g, w, h } = setup(canvas);
  let mx = 700; for (const it of items) mx = Math.max(mx, it.wmag * 1.1); mx = Math.ceil(mx / 100) * 100;
  const x = (t) => 34 + (w - 38) * (1 - (now - t) / WINDOW_MS), y = (v) => (h - 14) - (h - 20) * (v / mx);
  frame(g, w, h, now, [0, mx / 2, mx], y, (v) => Math.round(v));
  for (const [v, col, label] of [[startDps, C.warn, `开始 ${startDps}`], [minPeakDps, C.bad, `最小峰值 ${minPeakDps}`]]) {
    g.strokeStyle = col; g.lineWidth = 1; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(34, y(v)); g.lineTo(w - 4, y(v)); g.stroke(); g.setLineDash([]);
    g.fillStyle = col; g.font = '10px system-ui, sans-serif'; g.textAlign = 'right'; g.textBaseline = 'bottom'; g.fillText(label, w - 6, y(v) - 1);
  }
  if (items.length > 1) {
    g.beginPath(); let first = true;
    for (const it of items) { if (now - it.t > WINDOW_MS) continue; const px = x(it.t), py = y(it.wmag); if (first) { g.moveTo(px, py); first = false; } else g.lineTo(px, py); }
    g.strokeStyle = C.line; g.lineWidth = 1.8; g.stroke();
    g.lineTo(x(items[items.length - 1].t), y(0)); g.lineTo(x(items.find((i) => now - i.t <= WINDOW_MS)?.t ?? now), y(0)); g.fillStyle = 'rgba(79,195,247,.12)'; g.fill();
  }
  markers(g, w, h, now, swings, tosses, x);
  g.fillStyle = C.txt; g.font = '10px system-ui, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText('|ω| 角速度 deg/s', 38, 3 + 33);
}

// hand path: leaky vertical / horizontal speed estimate (m/s) from the world acceleration
export function drawVertical(canvas, items, now, { swings, tosses }) {
  const { g, w, h } = setup(canvas);
  let mx = 2.5; for (const it of items) mx = Math.max(mx, Math.abs(it.v[1]) * 1.15, Math.hypot(it.v[0], it.v[2]) * 1.15); mx = Math.ceil(mx);
  const x = (t) => 34 + (w - 38) * (1 - (now - t) / WINDOW_MS), y = (v) => 4 + (h - 18) * (0.5 - v / (2 * mx));
  frame(g, w, h, now, [-mx, 0, mx], y, (v) => v.toFixed(0));
  g.strokeStyle = C.axis; g.beginPath(); g.moveTo(34, y(0)); g.lineTo(w - 4, y(0)); g.stroke();
  const trace = (fn, col, lw) => { g.beginPath(); let f = true; for (const it of items) { if (now - it.t > WINDOW_MS) continue; const px = x(it.t), py = y(fn(it)); if (f) { g.moveTo(px, py); f = false; } else g.lineTo(px, py); } g.strokeStyle = col; g.lineWidth = lw; g.stroke(); };
  if (items.length > 1) { trace((it) => Math.hypot(it.v[0], it.v[2]), 'rgba(139,153,168,.8)', 1.2); trace((it) => it.v[1], C.good, 2); }
  markers(g, w, h, now, swings, tosses, x);
  g.fillStyle = C.good; g.font = '10px system-ui, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText('垂直手速 m/s（上为正）', 38, 36);
  g.fillStyle = C.txt; g.fillText('灰：水平手速', 38, 47);
}

// stream health: packets/s and age (latency) of the newest pose
export function drawLink(canvas, hist, now) {
  const { g, w, h } = setup(canvas);
  let ageMax = 60; for (const p of hist) ageMax = Math.max(ageMax, p.age * 1.2); ageMax = Math.ceil(ageMax / 20) * 20;
  const x = (t) => 34 + (w - 38) * (1 - (now - t) / WINDOW_MS), yA = (v) => (h - 14) - (h - 20) * Math.min(1, v / ageMax), yF = (v) => (h - 14) - (h - 20) * Math.min(1, v / 100);
  frame(g, w, h, now, [0, ageMax / 2, ageMax], yA, (v) => Math.round(v) + 'ms');
  const trace = (fn, ymap, col) => { g.beginPath(); let f = true; for (const p of hist) { if (now - p.t > WINDOW_MS) continue; const px = x(p.t), py = ymap(fn(p)); if (f) { g.moveTo(px, py); f = false; } else g.lineTo(px, py); } g.strokeStyle = col; g.lineWidth = 1.8; g.stroke(); };
  if (hist.length > 1) { trace((p) => p.fps, yF, C.warn); trace((p) => p.age, yA, C.line); }
  g.font = '10px system-ui, sans-serif'; g.textBaseline = 'top'; g.textAlign = 'left';
  g.fillStyle = C.line; g.fillText('延迟(年龄) ms', 38, 3); g.fillStyle = C.warn; g.fillText('帧率 包/秒（满格 100）', 38, 14);
}
