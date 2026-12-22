// Physics lab: wires the engine (ArcadeSim2 if present, else ArcadeSim v1) to the lab scene + panels.
import { createLabScene, colOf } from './scene.js';
import { TUNE, buildTuning, buildOverlays, renderReadout, renderStats, drawMini, miniLegend, shotCN } from './panels.js';
import { attachKeyboard } from '../input/keyboard.js';
import { loadRhythm, saveRhythm, clearRhythm, applyRhythm, keepRhythm } from '../input/rhythm.js';
import { Drill, WANT_CN } from './drill.js';
import { AimTracker } from '../input/aim.js';
import { StrokeModel, loadStrokes, saveStrokes } from '../input/stroke.js';
import { Teach, LESSONS, describe, packPath, drawPath } from './teach.js';

const Q = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const store = {
  get(k, d) { try { const v = localStorage.getItem('lab.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('lab.' + k, JSON.stringify(v)); } catch (e) { /* ignore */ } },
};

// ------------------------------------------------------------------ settings
const cfg = Object.assign({
  aimMode: 'swing', mode: 'rally', surface: 'hard', cam: 'behind', aiLevel: 0.5, aiStyle: 'baseliner',
  machine: { pattern: 'alt', kmh: 85, topRpm: 2500, sideRpm: 0, depth: 9, interval: 3, auto: true },
  demo: { shot: 'topspin', offset: 0, power: 0.7, sweep: false, histN: 6 },
  ov: { predict: true, contact: true, timing: true, fan: true, last: true, hist: true },
  local: { trail: true, ring: true, mini: true },
}, store.get('settings', {}));
for (const k of ['mode', 'surface', 'cam']) if (Q.get(k)) cfg[k] = Q.get(k);
if (Q.get('style')) cfg.aiStyle = Q.get('style');
if (Q.get('level')) cfg.aiLevel = +Q.get('level');
const saveCfg = () => store.set('settings', cfg);
let tuningVals = store.get('tuning2', {});            // 'tuning2': sliders saved for the engine before the control pass no longer fit

// ------------------------------------------------------------------ engine
const E = { v2: null, v1: null, name: '?', Cls: null };
async function loadEngines() {
  if (Q.get('engine') !== 'v1') { try { const m = await import('../engine/sim.js'); E.v2 = m.ArcadeSim2 || m.ArcadeSim; } catch (e) { console.warn('[lab] engine v2 unavailable:', e && e.message); } }
  try { const m = await import('../sim/arcade.js'); E.v1 = m.ArcadeSim; } catch (e) { console.warn('[lab] engine v1 unavailable', e); }
}

// ------------------------------------------------------------------ world
const scene = createLabScene($('gl'));
scene.overlays.predict = cfg.ov.predict; Object.assign(scene.overlays, cfg.ov);
let sim = null, detachKb = null, host = null, remote = null, phoneState = null;
let tuneUI = null, ro = null, rec = null, histN = cfg.demo.histN;
const landings = [], stats = { whiffs: 0, hits: 0, in: 0, out: 0, net: 0, saves: 0, open: false };
const drill = new Drill();
const teach = new Teach(4);
let teachReport = null;
const tracker = new AimTracker();                       // survives new sims: the centre line belongs to the player, not to the match
let slow = false, frameN = 0, feedTimer = 1, feedCount = 0, altSide = 1, demoSwung = false, sweepI = 2, lastActivity = 0;
let swingDemoOff = 0, toastT = 0;
let lastFan = null, lastPred = null, lastHintSide = null;
const SWEEP = [-100, -50, 0, 50, 100];
const NAMES = ['你', 'AI'];

function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 1600); }

function applyTuning(partial) {
  if (!sim) return;
  if (partial.timeScale != null) { sim.timeScale = partial.timeScale; if (sim.state) sim.state.timeScale = partial.timeScale; }
  if (typeof sim.setTuning === 'function') { try { sim.setTuning(partial); } catch (e) { console.warn('setTuning failed', e); } }
}

function newSim() {
  const base = {
    surface: cfg.surface, timeScale: tuningVals.timeScale ?? 0.8, seed: (Math.random() * 1e9) | 0, format: { sets: 1, gamesPerSet: 6, tiebreak: true },
    players: [{ human: true, hand: (phoneState && phoneState.hand) || 'R', name: '你', remote: !!host }, { human: cfg.mode === 'drill', hand: 'R', name: 'AI', ai: { level: cfg.mode === 'rally' ? cfg.aiLevel : 0.2, style: cfg.aiStyle } }],
  };
  let s = null, name = 'v1';
  if (E.v2) { try { s = new E.v2({ ...base, tuning: { ...tuningVals } }); name = 'v2'; } catch (e) { console.warn('[lab] v2 constructor failed, falling back to v1', e); s = null; } }
  if (!s && E.v1) { s = new E.v1(base); name = 'v1'; }
  if (!s) throw new Error('no engine could be loaded');
  E.name = name;
  if (detachKb) { try { detachKb(); } catch (e) { /* */ } }
  if (remote) { try { remote.destroy(); } catch (e) { /* */ } remote = null; }
  sim = s;
  detachKb = attachKeyboard(sim, 0);
  if (host) { attachRemote(); applyRhythm(sim, 0); }
  applyTuning(tuningVals);
  drill.kind = null; teach.stop(); hideCue();
  rec = null; ro = null; landings.length = 0; feedTimer = 1; demoSwung = false; Object.assign(stats, { whiffs: 0, hits: 0, in: 0, out: 0, net: 0, saves: 0, open: false });
  scene.clearTrajectories(); scene.resetTrail();
  if (Q.get('autostart') === '0') sim.pause(true);
  const tag = $('engineTag'); tag.textContent = name === 'v2' ? '引擎 v2' : '引擎 v1 (无 v2 扩展)'; tag.classList.toggle('v1', name === 'v1');
  // tuning defaults from the engine when it can tell us
  if (typeof sim.getTuning === 'function') {
    try { const g = sim.getTuning(); for (const t of TUNE) if (t.k && g && g[t.k] != null && !(t.k in tuningVals)) { t.def = g[t.k]; if (g[t.k] > t.max) t.max = g[t.k] * 1.5; } } catch (e) { /* */ }
  }
  return sim;
}

// ------------------------------------------------------------------ recording of shots (path, landing, curve)
function startRec(by, shot, pos, vel, ls, extra) {
  finalizeRec();
  rec = { by, shot: shot || 'flat', pts: [{ x: pos.x, y: pos.y, z: pos.z }], v: vel ? { x: vel.x, y: vel.y, z: vel.z } : null, bounces: 0, landing: null, apex: 0, ls, ...extra };
}
function recordPoint(p) { if (!rec || rec.pts.length > 900) return; rec.pts.push({ x: p.x, y: p.y, z: p.z }); if (rec.bounces === 1 && p.y > rec.apex) rec.apex = p.y; }
function finalizeRec() {
  const r = rec; rec = null;
  if (!r || r.pts.length < 6) return;
  const a = r.pts[0];
  let dx = r.v ? r.v.x : r.pts[Math.min(4, r.pts.length - 1)].x - a.x, dz = r.v ? r.v.z : r.pts[Math.min(4, r.pts.length - 1)].z - a.z;
  const n = Math.hypot(dx, dz) || 1; dx /= n; dz /= n;
  const end = r.landing || r.pts[r.pts.length - 1];
  const along = (end.x - a.x) * dx + (end.z - a.z) * dz;
  const line = { a: { x: a.x, z: a.z }, b: { x: a.x + dx * along, z: a.z + dz * along } };
  let curve = 0, clear = null;
  for (let i = 1; i < r.pts.length; i++) {
    const p = r.pts[i], q = r.pts[i - 1];
    if (r.bounces === 0 || !r.landing || i <= r.landIdx) { const lat = -(p.x - a.x) * dz + (p.z - a.z) * dx; if (Math.abs(lat) > Math.abs(curve)) curve = lat; }
    if (clear == null && ((q.z > 0) !== (p.z > 0)) && Math.sign(q.z) !== 0) { const u = Math.abs(q.z) / (Math.abs(q.z) + Math.abs(p.z)); const y = q.y + (p.y - q.y) * u, x = q.x + (p.x - q.x) * u; clear = y - (0.914 + Math.min(1, Math.abs(x) / 5.029) * 0.156); }
  }
  const m = { curveM: curve, netClear: clear, bounceApex: r.landing ? r.apex : null };
  if (ro && ro.rec === r) ro.m = m;
  r.line = line; r.m = m;
  scene.addTrajectory({ shot: r.shot, pts: r.pts, line, landing: r.landing }, histN + 1);
}
function onLanding(e, byRec) {
  const sh = rec ? rec.shot : 'flat', by = rec ? rec.by : e.by;
  landings.push({ x: e.pos.x, z: e.pos.z, shot: sh, by, in: e.in }); if (landings.length > 30) landings.shift();
}

// ------------------------------------------------------------------ events
function onEvent(e, state) {
  lastActivity = performance.now();
  const type = e.type || e.t || e.name;
  countShot(type, e);
  if (drill.active) { const done = drill.onEvent(e); if (done) drillBallDone(done); }
  if (type === 'hit') {
    const ls = { ...(state.lastShot || {}), by: e.by, ...Object.fromEntries(Object.entries(e).filter(([k]) => !['type', 'pos', 't'].includes(k))) };
    Object.assign(ls, state.lastShot || {});
    ls.by = e.by;
    startRec(e.by, e.shot, e.pos || state.ball.pos, state.ball.vel, ls);
    rec.ls = ls; ro = { ls, m: null, rec };
    if (cfg.mode === 'demo' && e.by === 0) { feedTimer = Math.max(1.4, cfg.machine.interval * 0.6); }
    if (cfg.mode !== 'rally' && e.by === 1) demoSwung = false;
  } else if (type === 'bounce') {
    onLanding(e);
    if (rec) { rec.bounces++; if (rec.bounces === 1) { rec.landing = { x: e.pos.x, z: e.pos.z }; rec.landIdx = rec.pts.length; } else if (rec.bounces >= 2) finalizeRec(); }
  } else if (type === 'net') { /* path continues */ }
  else if (type === 'chance') { if (e.for === 0) toast('机会球！上前打两边'); }
  else if (type === 'whiff') { if (e.by === 0 && e.reason !== 'toss') stats.whiffs++; }
  else if (type === 'swingstart') { /* immediate swing animation started (e.by, e.shot, e.side, e.air) */ }
  else if (type === 'point') {
    finalizeRec(); if (cfg.mode !== 'rally') feedTimer = Math.min(feedTimer, Math.max(0.8, cfg.machine.interval * 0.5));
  } else if (type === 'phase') {
    if (cfg.mode !== 'rally' && state.match.phase === 'match-over') { newSim(); }
  }
}

function countShot(type, e) {
  if (type === 'hit' && !e.serve) { stats.open = e.by === 0; if (e.by === 0) { stats.hits++; if (e.save) { stats.saves++; toast('勉强救回'); } keepRhythm(sim, 0); } }
  else if (stats.open && type === 'net' && !e.cord) { stats.net++; stats.open = false; }
  else if (stats.open && type === 'bounce') { if (e.in) stats.in++; else stats.out++; stats.open = false; }
}

// ------------------------------------------------------------------ drills (rhythm calibration, direction practice)
let cueHold = 0;
function hideCue() { $('cue').className = ''; }
function showCue(big, sub, cls = '') { $('cueBig').textContent = big; $('cueSub').textContent = sub; $('cue').className = 'show ' + cls; }
function startDrill(kind) {
  if (cfg.mode !== 'drill') return;
  if (kind === 'calib' && !(phoneState && phoneState.state === 'connected') && Q.get('sim') !== '1') { toast('节奏校准需要先连上手机'); return; }
  drill.stop(); drill.result = null; newSim();
  if (kind === 'calib') tracker.reset();
  tracker.setStraight(kind === 'calib');
  drill.mode = remote ? cfg.aimMode : 'timing'; drill.start(kind, sim); feedTimer = 2.2; feedCount = 1; cueHold = 0;
  showCue(kind === 'calib' ? '自然地挥就好' : '看提示打方向', kind === 'calib' ? '不用瞄方向，朝正前方挥' : drill.mode === 'swing' ? '往哪边挥，球就往哪边走' : '早挥和晚挥决定左右'); renderDrill();
}
// ---- the player's own strokes
let pathT = 0;
function showPath(m) {
  if (!m.path) return; clearTimeout(pathT);
  pathT = setTimeout(() => {                                    // the last message of a movement is the stroke
    $('pathCard').hidden = false; const name = `${m.side === 'bh' ? '反手' : '正手'}${m.overhead ? '高压' : shotCN(m.shot)}`;
    drawPath($('pathCv'), m.path, { side: m.side }); $('pathWhat').textContent = `${name}${m.by === 'own' ? '（按你的录入）' : ''}`; $('pathTxt').textContent = describe(m.path);
  }, 260);
}
function startTeach() {
  if (cfg.mode !== 'drill') return;
  if (!(phoneState && phoneState.state === 'connected')) { toast('录入动作需要先连上手机'); return; }
  drill.stop(); drill.result = null; newSim(); teachReport = null; teach.start(); if (remote) remote.mute = true; cueHold = 0; renderDrill();
}
function teachTick(dt) {
  if (!teach.active) return;
  cueHold -= dt; const done = teach.tick(dt);
  if (done) {
    const L = LESSONS.find((l) => l.shot === done.shot && l.side === done.wantSide), sideOk = done.side === done.wantSide;
    showPath({ path: done.path, side: done.side, shot: done.got === 'smash' ? 'flat' : done.got, overhead: done.got === 'smash' });
    showCue('✓', `${L.name} 已录　${describe(done.path)}${sideOk ? '' : '　⚠ 识别成' + (done.side === 'bh' ? '反手' : '正手')}`, sideOk ? 'good' : 'bad'); cueHold = 1.1;
    if (!teach.active) finishTeach(); renderDrill(); return;
  }
  if (cueHold <= 0) { const L = teach.lesson; showCue(L.name, `${L.how}　（${teach.k + 1}/${teach.times}）`); }
}
function finishTeach() {
  if (remote) remote.mute = false;
  const s = teach.samples.map((x) => ({ shot: x.shot, side: x.side, wantSide: x.wantSide, path: x.path, rise: x.rise, face: x.face, dps: x.dps, grip: x.grip }));
  const M = new StrokeModel(s), e = M.evaluate(); saveStrokes(s); if (remote) remote.model = M;
  teachReport = { v: 1, kind: 'strokes', n: e.n, side: Math.round(100 * e.side), rule: Math.round(100 * e.rule), own: Math.round(100 * e.own), table: e.table, samples: s.map((x) => ({ ...x, path: packPath(x.path) })) };
  cueHold = 0; showCue(`认对 ${Math.max(teachReport.own, teachReport.rule)}%`, '录入完成，已经开始使用', 'good');
}
function drillBallDone(b) {
  feedTimer = 1.5; cueHold = 1.3;
  if (drill.kind === 'calib' || (drill.result && drill.result.kind === 'calib')) showCue(b.hit ? '✓' : '没打到', `${drill.shots.length} 球`, b.hit ? 'good' : 'bad');
  else {
    const where = !b.hit ? '没打到' : b.net ? '下网' : b.x === null ? '—' : !b.in ? '出界' : `落在${b.x < -0.7 ? '左' : b.x > 0.7 ? '右' : '中'} ${Math.abs(b.x).toFixed(1)}m`;
    showCue(b.ok ? '✓' : '✗', `要${WANT_CN[b.want]}　${where}${b.hit ? `　${b.save ? '勉强救回' : shotCN(b.shot)}${b.dirX !== null && b.dirX !== undefined ? `　挥向 ${b.dirX < -0.3 ? '左' : b.dirX > 0.3 ? '右' : '中'}` : ''}　时机 ${b.timing > 0 ? '+' : ''}${b.timing} ms` : ''}`, b.ok ? 'good' : 'bad');
  }
  if (drill.result && !drill.active) finishDrill();
  renderDrill();
}
function finishDrill() {
  const r = drill.result; cueHold = 0; tracker.setStraight(false);
  if (r.kind === 'calib') { if (r.ok) { saveRhythm(r.biasMs, 20, true); showCue('校准完成', `你的挥拍节奏 ${r.biasMs} ms`, 'good'); } else showCue('没校准成', '打到的球太少，再试一次', 'bad'); }
  else showCue(`命中 ${r.okPct}%`, r.advice, r.okPct >= 60 ? 'good' : 'bad');
}
function drillTick(dt) {
  teachTick(dt);
  if (!drill.active) return;
  feedTimer -= dt; cueHold -= dt;
  if (feedTimer <= 0) { const b = drill.next(); if (b) feedBall(b, 9); else { if (drill.result) finishDrill(); renderDrill(); return; } cueHold = 0; renderDrill(); }
  if (cueHold <= 0 && drill.cur) {
    if (drill.kind === 'calib') showCue('自然挥', `第 ${drill.fed} 球`);
    else { const c = drill.cue(); if (c) showCue({ L: '← 左', M: '中', R: '右 →' }[c.want], c.swing ? { L: '往左挥', M: '朝正前方挥', R: '往右挥' }[c.want] : c.when === 'early' ? '早一点挥' : c.when === 'late' ? '晚一点挥' : c.when === 'on' ? '正常挥' : '准备'); }
  }
}
function renderDrill() {
  const el = $('drillOut'); if (!el) return;
  const r = drill.result, rh = loadRhythm(), n = (v) => (v === null ? '—' : (v > 0 ? '+' : '') + v);
  let h = `<div class="muted small">当前节奏：${rh ? `${rh.ms} ms${rh.calibrated ? '（已校准）' : '（自动学习）'}` : '未校准（按 170 ms 估计）'}</div>`;
  const kept = loadStrokes().length; h += `<div class="muted small">动作录入：${kept ? `已录 ${kept} 次` : '未录（用通用规则）'}</div>`;
  if (teach.active) h += `<div class="res">${teach.lesson.name}：${teach.k} / ${teach.times}　（第 ${teach.i + 1} / ${LESSONS.length} 种）</div><div style="display:flex;gap:6px;margin-top:6px"><button id="btnUndo" style="flex:1">上一次重录</button><button id="btnSkip" style="flex:1">跳过这种</button></div>`;
  else if (teachReport && !drill.active && !r) h += `<div class="res">录了 <b>${teachReport.n}</b> 次。正反手认对 <b>${teachReport.side}%</b><br>球种：通用规则 ${teachReport.rule}%，用你的录入 <b>${teachReport.own}%</b></div><button id="btnTeachCopy" style="margin-top:6px;width:100%">复制动作数据</button>`;
  if (drill.active) h += `<div class="res">进行中：${drill.shots.length} / ${drill.count}</div>`;
  else if (r && r.kind === 'calib') h += r.ok ? `<div class="res">节奏 <b>${r.biasMs} ms</b>，波动 ±${r.spreadMs} ms（${r.used} 拍）。${r.spreadMs > 90 ? '波动偏大，建议再做一次。' : '接着做定向练习。'}</div>` : '<div class="res">打到的球不足 5 个，没有保存。</div>';
  else if (r) h += `<div class="res">命中目标 <b>${r.okPct}%</b> · 进界 <b>${r.inPct}%</b> · 左右方向对 <b>${r.sidePct}%</b><br>出界 ${r.out}，下网 ${r.net}，没打到 ${r.miss}${r.mode === 'swing' ? '' : `<br>早挥 ${n(r.earlyMs)} / 正常 ${n(r.midMs)} / 晚挥 ${n(r.lateMs)} ms`}<br>${r.advice}</div><button id="btnDrillCopy" style="margin-top:6px;width:100%">复制练习数据</button>`;
  el.innerHTML = h;
  const on = (id, f) => { const e = $(id); if (e) e.onclick = f; };
  on('btnUndo', () => { teach.undo(); renderDrill(); }); on('btnSkip', () => { teach.skip(); if (!teach.active) finishTeach(); renderDrill(); });
  on('btnTeachCopy', () => copyText(JSON.stringify(teachReport), () => toast('已复制，可以直接发给我')));
  const b = $('btnDrillCopy'); if (b) b.onclick = () => copyText(JSON.stringify({ v: 3, ...drill.result, tracker: { c: tracker.x.map((x) => +x.toFixed(1)), n: tracker.n }, rttMs: phoneState && phoneState.rttMs, tuning: tuningVals }), () => toast('已复制，可以直接发给我'));
}

// ------------------------------------------------------------------ ball machine
function doFeed() {
  const m = cfg.machine, d = cfg.demo;
  let tx = 0;
  if (m.pattern === 'alt') { altSide = -altSide; tx = 3.0 * altSide; } else if (m.pattern === 'rand') tx = (Math.random() * 2 - 1) * 3.6; else tx = 0;
  const fx = clamp(-tx * 0.15, -1.2, 1.2);
  if (cfg.mode === 'demo' && d.sweep) { sweepI = (sweepI + 1) % SWEEP.length; d.offset = SWEEP[sweepI]; swingDemoOff = d.offset; syncModePanel(); }
  const shot = m.topRpm > 800 ? 'topspin' : m.topRpm < -800 ? 'slice' : 'flat';
  const spec = { from: { x: fx, z: -11.5 }, target: { x: tx, z: m.depth }, kmh: m.kmh, topRpm: m.topRpm, sideRpm: m.sideRpm, shot };
  feedBall(spec, m.interval + 6);
}
function feedBall(spec, wait) {
  let ok = false;
  if (typeof sim.feed === 'function') { try { sim.feed(spec); ok = true; } catch (e) { console.warn('sim.feed failed, using debugFeed', e); } }
  if (!ok && typeof sim.debugFeed === 'function') { sim.debugFeed(1, { from: { y: 1.0, ...spec.from }, target: spec.target, speedKmh: spec.kmh, topRpm: spec.topRpm }); }
  scene.resetTrail(); demoSwung = false; feedCount++; feedTimer = wait; lastActivity = performance.now();
  const b = sim.state.ball;
  startRec(1, spec.shot, b.pos, b.vel, { by: 1, shot: spec.shot, speedKmh: spec.kmh, topRpm: spec.topRpm, sideRpm: spec.sideRpm || 0, side: null, timing: null, quality: null, mishit: null, machine: true });
  ro = { ls: rec.ls, m: null, rec };
}

function modeTick(dtReal) {
  if (cfg.mode === 'rally') return;
  if (cfg.mode === 'drill') { drillTick(dtReal); return; }
  const st = sim.state;
  if (cfg.mode === 'demo' && !demoSwung && st.ball.inPlay && st.hint && st.hint.contactIn != null) {
    const ciMs = st.hint.contactIn * (st.timeScale || sim.timeScale || 0.8) * 1000;
    if (ciMs <= -swingDemoOff) { demoSwung = true; sim.swing(0, { shot: cfg.demo.shot, power: cfg.demo.power, ageMs: 0, source: 'keyboard' }); }
  }
  if (cfg.machine.auto || feedCount === 0) { feedTimer -= dtReal; if (feedTimer <= 0 && st.match.phase !== 'match-over') doFeed(); }
}

// ------------------------------------------------------------------ main step
function advance(dt) {
  const CH = 1 / 60; let left = dt;
  while (left > 1e-6) {
    const c = Math.min(CH, left); left -= c;
    if (!sim.paused) {
      sim.step(c * (slow ? 0.25 : 1)); const ev = sim.drainEvents(); const st = sim.state;
      for (const e of ev) { try { onEvent(e, st); } catch (er) { console.warn('event', er); } }
      if (remote) { try { remote.notify(ev, st); } catch (er) { /* phone link problems must not stop the lab */ } }
      recordPoint(st.ball.pos); scene.pushTrail(st.ball.pos);
      modeTick(c);
    }
  }
}

// ------------------------------------------------------------------ view data
const fwdOf = (i) => (i === 0 ? -1 : 1);
function contactWorld(i, state) {
  const p = state.players[i];
  let pr = null;
  if (typeof sim.predict === 'function') { try { pr = sim.predict(i); } catch (e) { pr = null; } }
  if (pr && pr.contact) return { pt: pr.contact, side: pr.contact.side || null, pr };
  const pl = p.plan;
  if (pl && pl.contact && pl.contact.x != null) return { pt: pl.contact, side: pl.side, pr };
  const c = p.anim && p.anim.contact;
  if (c && Number.isFinite(c.lat)) {
    const side = p.anim.side || 'fh', hx = (p.hand === 'L' ? -1 : 1) * (i === 0 ? 1 : -1);
    return { pt: { x: p.pos.x + (side === 'fh' ? 1 : -1) * hx * c.lat, y: c.h, z: p.pos.z + fwdOf(i) * c.fwd }, side, pr };
  }
  return { pt: null, side: null, pr };
}
function playerView(i, state) {
  const p = state.players[i], sp = Math.hypot(p.vel.x, p.vel.z), cw = contactWorld(i, state);
  let face = p.anim && p.anim.face && (p.anim.face.x || p.anim.face.z) ? p.anim.face : { x: 0, z: fwdOf(i) };
  const side = (i === 0 && state.hint && state.hint.side) || cw.side || (p.anim && p.anim.side) || (p.plan && p.plan.side) || 'fh';
  const hx = (p.hand === 'L' ? -1 : 1) * (i === 0 ? 1 : -1);
  const lat = (side === 'fh' ? 1 : -1) * hx;
  let pp = cw.pt && Math.hypot(cw.pt.x - p.pos.x, cw.pt.z - p.pos.z) < 2.6 ? cw.pt : { x: p.pos.x + lat * 0.75, y: 1.0, z: p.pos.z + fwdOf(i) * 0.5 };
  let dir = { x: 0, z: fwdOf(i) };
  const ls = state.lastShot;
  if (i === 0 && lastFan && lastFan.now && state.hint && state.hint.contactIn != null) dir = { x: lastFan.now.x - pp.x, z: lastFan.now.z - pp.z };
  else if (ls && ls.by === i && ls.target && state.time - (ro && ro.t0 || 0) < 99 && state.ball.lastHitBy === i && state.ball.bounces === 0) dir = { x: ls.target.x - pp.x, z: ls.target.z - pp.z };
  const dn = Math.hypot(dir.x, dir.z) || 1; dir = { x: dir.x / dn, z: dir.z / dn };
  let st = 'idle'; const reach = p.anim && p.anim.reachT;
  if (reach != null && reach > 0.85 && cw.pt) st = 'stretch'; else if (sp > 0.8) st = 'move'; else if ((p.set ?? 1) > 0.55 || sp <= 0.8) st = 'set';
  if (!cw.pt && sp <= 0.8) st = 'idle';
  return { pos: p.pos, face, state: st, contact: cw.pt, ringOn: cfg.local.ring, rside: side, paddlePos: pp, dir, jump: p.y || 0 };
}
function computeFan(state) {
  lastFan = null;
  if (!cfg.ov.fan || (remote && cfg.aimMode === 'swing')) return null;        // the fan shows timing -> direction
  const hint = state.hint; if (!hint || hint.contactIn == null || state.players[0].plan === undefined && !hint.side) { /* proceed anyway */ }
  if (!hint || hint.contactIn == null) return null;
  const ts = (state.timeScale || sim.timeScale || 0.8);
  const nowMs = clamp(-hint.contactIn * ts * 1000, -300, 300);
  const out = [];
  const has2 = typeof sim.aimPreview === 'function';
  let k1 = 0; if (!has2 && typeof sim.timingForAim === 'function') { try { k1 = sim.timingForAim(0, 1); } catch (e) { k1 = 0; } }
  const query = (ms) => {
    if (has2) { try { const r = sim.aimPreview(0, ms); if (r) { const t = r.target || r; if (Number.isFinite(t.x) && Number.isFinite(t.z)) return { x: t.x, z: t.z, ms }; } } catch (e) { /* */ } return null; }
    if (Math.abs(k1) > 1e-6) return { x: clamp(ms / k1, -5.2, 5.2), z: -9.2, ms };
    return null;
  };
  for (const ms of SWEEP) out.push(query(ms));
  const cur = query(Math.round(nowMs)); out.push(cur);
  if (cur) lastFan = { now: cur };
  return out;
}

// ------------------------------------------------------------------ HUD refresh
function refreshHud(state) {
  const h = state.hint || {}, sideEl = $('sideBig'), lockEl = $('sideLock');
  const pl0 = state.players[0].plan, incoming = h.contactIn != null || !!pl0;
  const side = h.side || (pl0 && pl0.side);
  if (incoming && side) {
    sideEl.textContent = side === 'fh' ? '正手' : '反手'; sideEl.className = 'side-big ' + side;
    const locked = h.sideLocked != null ? h.sideLocked : (pl0 && pl0.sideLocked);
    lockEl.textContent = locked == null ? '(v1：无锁定信息)' : locked ? '已锁定' : '判断中…';
    lockEl.style.color = locked ? '#66d98a' : '#ffc857';
  } else { sideEl.textContent = '—'; sideEl.className = 'side-big none'; lockEl.textContent = '无来球'; lockEl.style.color = ''; }
  renderReadout($('readout'), $('rdWho'), ro && ro.ls && !ro.ls.machine ? ro : (ro ? ro : null), NAMES);
  const ms = state.match.stats || {};
  renderStats($('stats'), { shots: state.rally ? state.rally.shots : 0, winners: ms.winners ? ms.winners[0] : 0, errors: ms.unforced ? ms.unforced[0] + (ms.forced ? ms.forced[0] : 0) : 0, whiffs: stats.whiffs, inRate: stats.hits ? `${Math.round(100 * stats.in / Math.max(1, stats.in + stats.out + stats.net))}%（${stats.hits} 拍）` : '—', outNet: `${stats.out} / ${stats.net}`, saves: stats.saves, rhythm: sim.P && sim.P[0].biasOn ? `${Math.round(sim.P[0].biasMs)} ms` : '仅手机', score: state.match.pointText, engine: E.name });
}

// ------------------------------------------------------------------ frame loop
let last = performance.now(), hudAcc = 0;
const mini = $('mini');
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000); last = now; frameN++;
  if (!sim) return;
  try { advance(dt); drawFrame(dt); } catch (e) { if (!frame.warned) { frame.warned = true; console.error('[lab] frame error', e); } }
}
function drawFrame(dt) {
  const state = sim.state, pv = [playerView(0, state), playerView(1, state)];
  let pred = null;
  if (cfg.ov.predict && typeof sim.predict === 'function' && state.ball.inPlay) { try { pred = sim.predict(0); } catch (e) { pred = null; } }
  lastPred = pred;
  const fan = state.hint && state.hint.contactIn != null ? computeFan(state) : (lastFan = null);
  const origin = pv[0].contact ? { x: pv[0].contact.x, y: 0.05, z: pv[0].contact.z } : { x: state.players[0].pos.x, y: 0.05, z: state.players[0].pos.z };
  scene.update(dt, { ball: state.ball, trailOn: cfg.local.trail, trailPush: false, players: pv, predict: pred, hint: state.hint, fan, origin, timeScale: state.timeScale, tPerfect: tuningVals.T_PERFECT });
  scene.render();
  hudAcc += dt;
  if (hudAcc > 0.1) {
    hudAcc = 0; refreshHud(state);
    $('miniWrap').style.display = cfg.local.mini ? '' : 'none';
    if (cfg.local.mini) drawMini(mini, { landings, players: state.players.map((p) => p.pos), ball: state.ball.pos, predLand: pred && pred.landing });
    updatePhoneUi();
  }
}

// ------------------------------------------------------------------ UI: mode panels
function slider(label, key, obj, min, max, step, unit = '', onSet) {
  const id = 'sl_' + key;
  return { html: `<div class="row"><span class="n">${label}</span><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${obj[key]}"><output id="${id}_o">${obj[key]}${unit}</output></div>`, bind() { const el = $(id); el.addEventListener('input', () => { obj[key] = +el.value; $(id + '_o').textContent = el.value + unit; if (onSet) onSet(); saveCfg(); }); } };
}
function selectBox(label, key, obj, opts, onSet) {
  const id = 'se_' + key;
  return { html: `<div class="row"><span class="n">${label}</span><select id="${id}" style="grid-column:2/4">${opts.map(([v, n]) => `<option value="${v}"${obj[key] === v ? ' selected' : ''}>${n}</option>`).join('')}</select></div>`, bind() { $(id).addEventListener('change', (e) => { obj[key] = e.target.value; if (onSet) onSet(); saveCfg(); }); } };
}
function checkBox(label, key, obj, onSet) {
  const id = 'ck_' + key;
  return { html: `<label><input type="checkbox" id="${id}"${obj[key] ? ' checked' : ''}>${label}</label>`, bind() { $(id).addEventListener('change', (e) => { obj[key] = e.target.checked; if (onSet) onSet(); saveCfg(); }); } };
}
function syncModePanel() { const el = $('sl_offset'); if (el) { el.value = cfg.demo.offset; $('sl_offset_o').textContent = cfg.demo.offset + 'ms'; } }
function buildModePanel() {
  $('modeCard').style.order = cfg.mode === 'drill' ? -2 : ''; $('pathCard').style.order = cfg.mode === 'drill' ? -1 : '';        // practice: the buttons and your own swing come first
  const root = $('modePanel'), parts = [], m = cfg.machine, d = cfg.demo;
  if (cfg.mode !== 'demo') parts.push(selectBox('手机方向', 'aimMode', cfg, [['swing', '挥拍方向：往哪挥打哪'], ['timing', '挥拍时机：早晚定左右']], () => { if (remote) remote.aimMode = cfg.aimMode; }));
  const note = (t) => ({ html: `<div class="muted small" style="margin:4px 0">${t}</div>`, bind() {} });
  if (cfg.mode === 'rally') {
    parts.push(slider('AI 等级', 'aiLevel', cfg, 0, 1, 0.05, '', () => {}), selectBox('AI 风格', 'aiStyle', cfg, [['baseliner', '底线相持'], ['attacker', '压迫进攻'], ['netrusher', '上网型'], ['trickster', '变化型']]),
      { html: '<div class="row"><button id="btnNew" style="grid-column:1/4">新对局 (应用 AI 设置)</button></div>', bind() { $('btnNew').onclick = () => newSim(); } },
      note('真实计分。发球：按挥拍键抛球，到最高点再按一次。'));
  } else if (cfg.mode === 'drill') {
    parts.push(note('不用校准、不用录动作，连上手机直接练就行。'),
      { html: '<div class="row"><button id="btnAim" style="grid-column:1/4">开始练习（18 球）</button></div>', bind() { $('btnAim').onclick = () => startDrill('aim'); } },
      { html: '<div class="row"><button id="btnCalib" style="grid-column:1/4">可选：节奏校准（12 球）</button></div>', bind() { $('btnCalib').onclick = () => startDrill('calib'); } },
      { html: '<div class="row"><button id="btnTeach" style="grid-column:1/4">可选：录入我的动作（7 种 × 4 次）</button></div>', bind() { $('btnTeach').onclick = startTeach; } },
      { html: '<div class="row"><button id="btnForget" style="grid-column:1/4">清除节奏和动作记录</button></div>', bind() { $('btnForget').onclick = () => { drill.stop(); clearRhythm(); saveStrokes([]); teachReport = null; tracker.reset(); newSim(); renderDrill(); }; } },
      { html: '<div id="drillOut"></div>', bind() { renderDrill(); } },
      note('录入的动作只在实验室生效；正式游戏用通用规则，谁来都能直接玩。'));
  } else {
    if (cfg.mode === 'demo') parts.push(selectBox('球种', 'shot', d, [['topspin', '上旋'], ['flat', '平击'], ['slice', '切削'], ['lob', '挑高']]),
      { html: `<div class="row"><span class="n">时机偏移</span><input type="range" id="sl_offset" min="-150" max="150" step="5" value="${d.offset}"><output id="sl_offset_o">${d.offset}ms</output></div>`, bind() { $('sl_offset').addEventListener('input', (e) => { d.offset = +e.target.value; swingDemoOff = d.offset; $('sl_offset_o').textContent = d.offset + 'ms'; saveCfg(); }); } },
      slider('力量', 'power', d, 0.2, 1, 0.05), checkBox('扫描时机 −100…+100', 'sweep', d),
      slider('保留轨迹数', 'histN', d, 1, 12, 1, '', () => { histN = d.histN; scene.setHistMax(histN + 1); }),
      { html: '<div class="row"><button id="btnClr" style="grid-column:1/4">清除轨迹</button></div>', bind() { $('btnClr').onclick = () => { scene.clearTrajectories(); landings.length = 0; }; } },
      note('玩家 0 自动击球；负偏移=早，正偏移=晚。'));
    parts.push(selectBox('模式', 'pattern', m, [['fixed', '固定'], ['alt', '左右调动'], ['rand', '随机']]),
      slider('球速', 'kmh', m, 40, 130, 1, 'km/h'), slider('上旋/下旋', 'topRpm', m, -3500, 4500, 100, 'rpm'), slider('侧旋', 'sideRpm', m, -3500, 3500, 100, 'rpm'),
      slider('落点深度', 'depth', m, 3, 11.3, 0.1, 'm'), slider('间隔', 'interval', m, 1, 8, 0.5, 's'), checkBox('自动连续发球', 'auto', m),
      { html: '<div class="row"><button id="btnFeed" style="grid-column:1/4">发一球 (F)</button></div>', bind() { $('btnFeed').onclick = () => { if (cfg.mode !== 'rally') doFeed(); }; } });
  }
  root.innerHTML = parts.map((p) => p.html).join(''); parts.forEach((p) => p.bind());
}
function setMode(mode) {
  cfg.mode = mode; saveCfg();
  document.querySelectorAll('#modeBtns button').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
  buildModePanel(); newSim(); toast({ rally: '对打：真实计分', machine: '发球机', demo: '击球演示', drill: '手感练习：连上手机直接开始' }[mode]);
}
function setCam(c) { cfg.cam = c; saveCfg(); scene.setCamera(c); document.querySelectorAll('#camBtns button').forEach((b) => b.classList.toggle('on', b.dataset.cam === c)); }
scene.onCamChange = (c) => { document.querySelectorAll('#camBtns button').forEach((b) => b.classList.toggle('on', b.dataset.cam === c)); };

// ------------------------------------------------------------------ phone
async function enablePhone() {
  if (host) return;
  $('phoneInfo').textContent = '正在连接…';
  try {
    const { createRemoteHost, drawQR } = await import('../../../src/net/host.js');
    const { RemoteAdapter } = await import('../input/remote.js');
    attachRemote.RA = RemoteAdapter;
    let lastUrl = null;
    host = createRemoteHost({
      controllerBase: new URL('controller.html', location.href).href, local: Q.get('local') === '1',
      onMessage: (m) => { if (remote) remote.handle(m); },
      onStatus: (st) => {
        phoneState = st;
        if (st.controllerUrl && st.controllerUrl !== lastUrl) { lastUrl = st.controllerUrl; drawQR($('qr'), st.controllerUrl, 4, { quiet: 2 }).catch(() => { $('phoneInfo').textContent = '二维码生成失败，请手动输入房间号'; }); $('phoneUrl').textContent = st.controllerUrl; }
        updatePhoneUi();
      },
    });
    attachRemote(); if (sim && sim.P) { sim.P[0].biasOn = false; if (!applyRhythm(sim, 0)) sim.setBias && sim.setBias(0, 170, 0); } $('btnPhone').textContent = '关闭手机连接';
  } catch (e) { console.warn('phone host failed', e); $('phoneInfo').textContent = '手机连接不可用（可改用键盘）'; host = null; }
}
function attachRemote() {
  if (!host || !attachRemote.RA || !sim) return;
  try { remote = new attachRemote.RA(sim, 0, host, { timingOffsetMs: store.get('phoneOffset', 0), aimMode: cfg.aimMode, tracker, personal: true }); remote.onMotion = (m, x) => { if (drill.active) drill.onMotion(m, x); if (m.t === 'swing') { if (teach.active) teach.onSwing(m); else showPath(m); } if (m.t === 'swing' && !(m.rev >= 3)) toast('手机页面是旧版本：请在手机上刷新，或重新扫码'); }; } catch (e) { console.warn('RemoteAdapter failed', e); }
}
function disablePhone() { if (host) { try { host.close(); } catch (e) { /* */ } } host = null; if (remote) { try { remote.destroy(); } catch (e) { /* */ } } remote = null; phoneState = null; $('qr').width = 10; $('phoneUrl').textContent = ''; $('phoneInfo').textContent = ''; $('btnPhone').textContent = '启用手机连接'; }
function updatePhoneUi() {
  if (!host || !phoneState) return;
  const st = phoneState, map = { connected: '已连接', stale: '手机无响应', waiting: '等待连接', pairing: '正在配对…', starting: '正在连接…', error: '连接失败' };
  $('phoneInfo').innerHTML = `房间号 <b style="font-size:18px;letter-spacing:.15em">${st.roomCode || ''}</b><br>${map[st.state] || st.state}${st.rttMs != null ? ' · ' + st.rttMs + 'ms' : ''}${st.hand ? ' · ' + (st.hand === 'L' ? '左手' : '右手') : ''}`;
}

// ------------------------------------------------------------------ boot
function copyJson() {
  const out = { engine: E.name, surface: cfg.surface, ai: { level: cfg.aiLevel, style: cfg.aiStyle }, tuning: { ...tuningVals } };
  copyText(JSON.stringify(out, null, 1), () => { $('copyMsg').textContent = '已复制'; setTimeout(() => { $('copyMsg').textContent = ''; }, 1500); });
}
function copyText(txt, done) {
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, () => fallback());
  else fallback();
  function fallback() { const ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (e) { $('copyMsg').textContent = '复制失败'; } ta.remove(); }
  console.log(txt);
}
async function boot() {
  await loadEngines();
  window.addEventListener('resize', scene.resize);
  $('surface').value = cfg.surface;
  $('surface').addEventListener('change', (e) => { cfg.surface = e.target.value; saveCfg(); scene.setSurface(cfg.surface); newSim(); });
  scene.setSurface(cfg.surface);
  document.querySelectorAll('#modeBtns button').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
  document.querySelectorAll('#camBtns button').forEach((b) => b.addEventListener('click', () => setCam(b.dataset.cam)));
  $('btnSlow').addEventListener('click', () => { slow = !slow; $('btnSlow').classList.toggle('on', slow); });
  $('btnPause').addEventListener('click', () => sim && sim.pause(!sim.paused));
  $('btnRestart').addEventListener('click', () => newSim());
  $('btnPhone').addEventListener('click', () => (host ? disablePhone() : enablePhone()));
  buildOverlays($('overlays'), scene.overlays, cfg.local, (k, v) => { if (k in cfg.ov) cfg.ov[k] = v; saveCfg(); scene.refreshHist(); });
  tuneUI = buildTuning($('tuning'), null, tuningVals, (k, v) => { tuningVals[k] = v; store.set('tuning2', tuningVals); applyTuning({ [k]: v }); });
  $('btnReset').addEventListener('click', () => { tuningVals = {}; store.set('tuning2', {}); for (const t of TUNE) if (t.k) tuneUI.set(t.k, t.def); applyTuning(Object.fromEntries(TUNE.filter((t) => t.k).map((t) => [t.k, t.def]))); toast('已重置默认'); });
  $('btnCopy').addEventListener('click', copyJson);
  miniLegend($('miniLegend'));
  window.addEventListener('keydown', (e) => {
    if (/INPUT|SELECT|TEXTAREA/.test((e.target && e.target.tagName) || '') && e.target.type !== 'range' && e.target.type !== 'checkbox') return;
    if (e.code === 'Digit1') setCam('behind'); else if (e.code === 'Digit2') setCam('side'); else if (e.code === 'Digit3') setCam('top'); else if (e.code === 'Digit4') setCam('orbit');
    else if (e.code === 'KeyF' && cfg.mode !== 'rally' && cfg.mode !== 'drill') doFeed();
  });
  newSim();
  // after the engine exists, show its real defaults in the sliders
  tuneUI = buildTuning($('tuning'), sim, tuningVals, (k, v) => { tuningVals[k] = v; store.set('tuning2', tuningVals); applyTuning({ [k]: v }); });
  document.querySelectorAll('#modeBtns button').forEach((b) => b.classList.toggle('on', b.dataset.mode === cfg.mode));
  buildModePanel(); setCam(cfg.cam); buildOverlays($('overlays'), scene.overlays, cfg.local, (k, v) => { if (k in cfg.ov) cfg.ov[k] = v; saveCfg(); scene.refreshHist(); });
  histN = cfg.demo.histN; swingDemoOff = cfg.demo.offset;
  if (Q.get('phone') === '1') enablePhone();
  requestAnimationFrame(frame);
  window.__lab = {
    get sim() { return sim; }, scene, cfg, E, stats, landings, setMode, setCam, doFeed, drill, startDrill, startTeach, teach, get teachReport() { return teachReport; }, tracker, newSim, advance, drawFrame, enablePhone, disablePhone,
    get ro() { return ro; }, get engine() { return E.name; }, get host() { return host; }, get remote() { return remote; }, setSlow(v) { slow = !!v; },
    setTuning(k, v) { tuneUI.set(k, v); tuningVals[k] = v; store.set('tuning2', tuningVals); applyTuning({ [k]: v }); },
    setDemo(o) { Object.assign(cfg.demo, o); swingDemoOff = cfg.demo.offset; histN = cfg.demo.histN; buildModePanel(); },
    setMachine(o) { Object.assign(cfg.machine, o); buildModePanel(); },
  };
}
boot().catch((e) => { console.error('[lab] boot failed', e); document.body.insertAdjacentHTML('beforeend', `<pre style="position:fixed;top:60px;left:300px;color:#ff6b6b;z-index:9">${e && e.stack || e}</pre>`); });
