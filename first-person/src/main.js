// First-person tennis: its own page, picture, control and tuning. Shares the engine, the stadium, the opponent and the phone link with the broadcast version.
import * as THREE from 'three';
import { Sfx } from '../../src/audio/sfx.js';
import { createRemoteHost, drawQR } from '../../src/net/host.js';
import { ArcadeSim } from '../../cartoon/src/engine/sim.js';
import { RemoteAdapter } from '../../cartoon/src/input/remote.js';
import { Stage } from '../../cartoon/src/view/scene.js';
import { createCharacter, loadBody, DEFAULT_LOOKS as LOOKS } from '../../cartoon/src/view/real/athlete.js';
import { FORMATS } from '../../cartoon/src/ui/menu.js';
import { createHud, renderEnd, pointLabel, SHOT_NAMES } from '../../cartoon/src/ui/hud.js';
import { realPace, RALLY } from '../../cartoon/src/engine/tuning.js';
import { FP } from './tuning.js';
import { attachFirstPerson, PhoneRacket, FP_HELP, qFrom } from './input.js';
import { FirstPersonView } from './view.js';
import { ContactGuide } from './guide.js';
import { Recorder } from './recorder.js';
import { AimTracker } from '../../cartoon/src/input/aim.js';
import { powerFromPeak } from '../../cartoon/src/controller/arcade_gesture.js';

const Q = new URLSearchParams(location.search), $ = (s) => document.querySelector(s), KEY = 'realtennis.firstperson', clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const S = { control: 'phone', surface: 'hard', light: 'night', hand: 'R', format: 'set', level: 0.35, speed: FP.pace, swingStyle: 'casual', opponent: 1, sound: true };
try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* private mode */ }
for (const k of ['control', 'surface', 'light', 'hand', 'format', 'swingStyle']) if (Q.get(k)) S[k] = Q.get(k); for (const k of ['level', 'speed', 'opponent']) if (Q.get(k)) S[k] = Number(Q.get(k)); if (Q.get('fmt')) S.format = Q.get('fmt');
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* private mode */ } };

loadBody('m1'); loadBody((LOOKS[S.opponent % LOOKS.length] || LOOKS[1]).body);      // start the big downloads before anything else
// ------------------------------------------------------------------ stage
let stage; try { stage = new Stage($('#gl')); } catch (e) { console.error(e); $('#loading').classList.add('hidden'); $('#nogl').classList.remove('hidden'); throw e; }
const GRIP = 'fp-grip', view = new FirstPersonView(stage.camera, stage.scene), guide = new ContactGuide(), sfx = new Sfx(), nobody = () => ({ object3d: new THREE.Group(), update() {}, dispose() {}, ready: Promise.resolve(), anchor: (kind, out) => view.toss(out) }); stage.scene.add(guide.group);
stage.rig = { set aspect(a) { view.aspect = a; }, get aspect() { return view.aspect; }, mode: '', shake: (a) => view.shake(a), snap: () => view.snap(), update() {} };      // this page moves the camera itself
let sim = null, mode = 'loading', hud, input = null, remote = null, host = null, phoneState = null, racket = null, lastPaused = false, endTimer = 0, lastServe = 0, lastWinner = 0; const names = ['你', '对手'], tmp = { x: 0, y: 0 };
const setScene = async () => { stage.setLight(S.light === 'night'); stage.setSurface(S.surface); stage.setCharacters((look, o) => (o.index === 0 ? nobody() : createCharacter(look)), [{ id: 'self' }, LOOKS[S.opponent % LOOKS.length]]); await Promise.all([stage.loaded(), view.ready]); };

// ------------------------------------------------------------------ phone
async function ensureHost() {
  if (host) return; try {
    host = createRemoteHost({ controllerBase: new URL('../cartoon/controller.html', location.href).href, local: Q.get('local') === '1',
      onMessage: (m) => { if (m.t === 'hello' && (m.hand === 'L' || m.hand === 'R') && m.hand !== S.hand) { S.hand = m.hand; save(); } if (m.t === 'hello' && !remote) host.send({ t: 'mode', pose: true, game: true }); if (m.t === 'pose' && racket) racket.add(m, performance.now()); if (m.t === 'btn' && m.id === 'recenter' && racket) { view.calibrate(); racket.recenter(); pop('已校准', 'good'); } if (remote) remote.handle(m); },
      onStatus: (st) => { phoneState = st; if (hud) hud.setPhone(S.control === 'phone' ? st : null); showPhone(); if (st.controllerUrl && st.controllerUrl !== ensureHost.url) { ensureHost.url = st.controllerUrl; const c = $('#qr'); if (c) drawQR(c, st.controllerUrl, 4, { quiet: 2 }).catch(() => {}); } } });
    racket = new PhoneRacket();
  } catch (e) { console.warn('phone host failed', e); }
}
function showPhone() { const a = $('#phoneStatus'), st = phoneState; if (!a || !st) return; $('#roomCode').textContent = st.roomCode || '----'; $('#phoneUrl').textContent = st.controllerUrl || ''; const ok = st.state === 'connected'; a.className = `pstat ${ok ? 'good' : 'wait'}`; a.textContent = ok ? `已连接 · 动一动手机，右边的球拍会跟着转` : st.state === 'error' ? '连接失败，请刷新页面重试' : '等待手机扫码…'; }
/** where the racket points: phone if there is one, otherwise mouse / keys; in the menu it just rests */
const live = () => { const now = performance.now(), p = S.control === 'phone' && racket ? racket.live(now) : null; if (p) return p; if (input) return input.live(); const t = now / 1000; return { q: qFrom((0.34 + 0.05 * Math.sin(t * 0.7)), 0.86 + 0.04 * Math.sin(t * 0.9)) }; };

// ------------------------------------------------------------------ menu
function menu() {
  const el = $('#menu'); el.innerHTML = `<div class="fpm"><h1>第一人称网球<small>眼前就是你的球拍。球来左边就转身打反手，来右边就打正手。</small></h1><h3>控制方式</h3><div data-seg="control"></div>
    <div class="phone-panel" id="phoneBox"><canvas id="qr" width="132" height="132"></canvas><div class="pinfo"><div class="room">房间号 <b id="roomCode">----</b></div><div class="pstat wait" id="phoneStatus">正在创建房间…</div><small id="phoneUrl"></small></div></div>
    <div class="rowx"><div><h3>场地</h3><div data-seg="surface"></div></div><div><h3>灯光</h3><div data-seg="light"></div></div></div><h3>难度</h3><div data-seg="level"></div><div class="rowx"><div><h3>赛制</h3><div data-seg="format"></div></div><div><h3>惯用手</h3><div data-seg="hand"></div></div></div>
    <button class="start-btn" id="mStart">开始比赛 ▶</button><div class="how" id="how"></div><div class="links"><a href="../cartoon/index.html">电视转播版 →</a></div></div>`;
  const opts = { control: [['phone', '📱 手机当球拍'], ['mouse', '🖱 鼠标 / 键盘']], surface: [['hard', '硬地'], ['clay', '红土'], ['grass', '草地']], light: [['night', '夜场'], ['day', '日场']], level: [[0.15, '休闲'], [0.35, '简单'], [0.5, '普通'], [0.7, '困难'], [0.9, '大师']], format: FORMATS.map((f) => [f.id, f.name.replace('三盘两胜短盘', '三盘短盘')]), hand: [['R', '右手'], ['L', '左手']] };
  const how = () => { $('#phoneBox').classList.toggle('hidden', S.control !== 'phone'); $('#how').innerHTML = S.control === 'phone' ? '像握拍一样握住手机，<b>手机怎么转，画面里的球拍就怎么转</b>。发球：手机向上一抬抛球，再挥下去。手机上只有两个按钮：<b>上网</b>（冲到网前截击）和<b>校准</b>（像等球一样握好，按住）。' : '<b>鼠标</b>带着球拍左右走，快速甩过去就是挥拍。也可以只用键盘：<b>→</b> 右侧击球，<b>←</b> 左侧击球，<b>Shift</b> 切削，<b>↓</b> 挑高，<b>↑</b> 上网，<b>空格</b> 发球。'; };
  el.querySelectorAll('[data-seg]').forEach((box) => { const k = box.dataset.seg; box.className = 'seg'; for (const [v, n] of opts[k]) { const b = document.createElement('button'); b.type = 'button'; b.className = `segb${S[k] === v ? ' on' : ''}`; b.textContent = n; b.onclick = () => { S[k] = v; save(); box.querySelectorAll('.segb').forEach((x) => x.classList.toggle('on', x === b)); if (k === 'control') { how(); if (v === 'phone') ensureHost().then(showPhone); } if (k === 'light' || k === 'surface') setScene(); }; box.appendChild(b); } });
  $('#mStart').onclick = start; ready(isReady); how(); showPhone(); if (ensureHost.url) drawQR($('#qr'), ensureHost.url, 4, { quiet: 2 }).catch(() => {});
}

let isReady = false; const ready = (v) => { isReady = v; const b = $('#mStart'); if (b) { b.disabled = !v; b.textContent = v ? '开始比赛 ▶' : '正在准备球场…'; } };
// ------------------------------------------------------------------ strokes of the live racket
// habit: how late this player swings after the ball has arrived (ms). Only judged with; if the ball waited for it, the player would swing later and later
try { const g = JSON.parse(localStorage.getItem(GRIP) || 'null'); if (g && Number.isFinite(g.a)) { view.grip = g.a; view.gripN = 2; } } catch (e) { /* private mode */ } view.onGrip = (a) => { try { localStorage.setItem(GRIP, JSON.stringify({ a: Math.round(a) })); } catch (e) { /* private mode */ } };      // how the phone lies in the hand is remembered
const rec = new Recorder(); let aim = new AimTracker({ span: 45 }), lastFire = null, habit = 55; const clock = () => performance.now() / 1000;
/** the racket came through (stroke.js): play the ball now, without waiting for the phone's own recogniser */
view.onFire = (f) => {
  if (!sim || S.control !== 'phone') return null; const r = f.rise + (f.side === 'bh' ? 13 : 5), shot = (remote && remote.override) || (r > 38 && f.speed < 1100 ? 'lob' : r < -17 ? 'slice' : r < -3 && f.speed > 1050 ? 'flat' : 'topspin'), m = { side: f.side, head: -f.head, ts: performance.now() }, dirX = aim.aim(m), power = powerFromPeak(f.speed);
  lastFire = m; rec.event(clock(), 'fire', { side: f.side, shot, dps: Math.round(f.speed), rise: Math.round(f.rise), head: Math.round(f.head), dir: dirX === null ? null : +dirX.toFixed(2) }); sim.swing(0, { shot, power, ageMs: 45, source: 'remote', side: f.side, sure: true, habitMs: habit, dirX: dirX ?? 0 }); return shot;
};
/** messages of the phone's recogniser are only needed for serves and overheads, or when its orientation does not arrive */
const accept = (m) => { const p = sim && sim.P[0].plan; return !sim || sim.phase !== 'rally' || (p && p.kind === 'smash' && !m.prep) || !racket || !racket.live(performance.now()); };
const recText = () => rec.json({ date: new Date().toISOString().slice(0, 16), control: S.control, hand: S.hand, level: S.level, ua: navigator.userAgent.replace(/^.*?\((.*?)\).*$/, '$1').slice(0, 60) });
// ------------------------------------------------------------------ match
const leave = () => { if (input) { input(); input = null; } if (remote) { remote.destroy(); remote = null; } };
async function start() { view.reset();
  if (start.busy) return; start.busy = true; try { await setScene(); if (S.control === 'phone') await ensureHost(); } finally { start.busy = false; }
  leave(); const phone = S.control === 'phone', fmt = (FORMATS.find((f) => f.id === S.format) || FORMATS[1]).format, opp = LOOKS[S.opponent % LOOKS.length];
  sim = new ArcadeSim({ surface: S.surface, timeScale: 1, tuning: { ...realPace(S.speed), ...RALLY, IDEAL_LAT: { fh: 0.90, bh: 0.78 }, IDEAL_FWD: 1.65, BIAS_ADAPT: 0, HOLD_FWD: 1.45, HOLD_MAX: 0.22, HOLD_RATE: 0.22 }, seed: (Math.random() * 1e9) | 0, format: { ...fmt }, players: [{ human: true, hand: S.hand, name: names[0], remote: phone, sided: true }, { human: false, hand: 'R', name: names[1], look: opp, ai: { level: S.level, style: 'baseliner' } }] });
  if (phone) { if (host) { remote = new RemoteAdapter(sim, 0, host, { aimMode: 'swing', style: S.swingStyle }); remote.onPose = () => {}; remote.accept = accept; remote.onIgnored = (m) => rec.event(clock(), 'phone', { side: m.side, shot: m.shot, prep: !!m.prep }); host.send({ t: 'mode', pose: true, game: true }); } } if (phone) { const p = sim.P[0]; p.biasOn = true; p.biasMs = 40; p.biasN = 0; habit = 55; p.lagInit = true; p.lagMs = 45; aim = new AimTracker({ span: 45 }); } input = attachFirstPerson(sim, 0, { onStroke: (o) => { view.shot = o.shot === 'auto' ? 'topspin' : o.shot; view.stroke.kick(o.side); } });      // keys and mouse always work, also as a fallback
  stage.ball.showTiming = false; stage.ball.showLanding = true; stage.ball.resetTrail(); view.snap(); sfx.setSurface(S.surface); sfx.setMuted(!S.sound); hud.setNames(names); hud.clearFx(); hud.setSoundIcon(S.sound); hud.setPhone(phone ? phoneState : null); hud.setKeyHelp(FP_HELP); hud.showKeyHelp(!phone); clearTimeout(start.k); start.k = setTimeout(() => hud.showKeyHelp(false), 12000);
  lastPaused = false; endTimer = lastServe = 0; for (const x of ['#menu', '#end', '#pause']) $(x).classList.add('hidden'); $('#hud').classList.remove('hidden'); mode = 'playing'; boards(); sfx.unlock();
}
function toMenu() { leave(); sim = null; mode = 'menu'; cue(null); for (const x of ['#hud', '#end', '#pause']) $(x).classList.add('hidden'); $('#menu').classList.remove('hidden'); hud.clearFx(); menu(); }
const pause = (v) => { if (sim && mode === 'playing') sim.pause(v); };
function boards() { const m = sim.state.match, ok = (q) => (/^[\x20-\x7e]*$/.test(String(q)) ? q : 'AD'); stage.venue.setBoard({ names: ['YOU', LOOKS[S.opponent % LOOKS.length].en.toUpperCase()], sets: m.sets.map((s) => s.slice()), games: m.games.slice(), points: [ok(pointLabel(m, 0)), ok(pointLabel(m, 1))], server: m.server }); stage.venue.setLed(lastServe ? `SERVE ${Math.round(lastServe)} KM/H` : ''); }

const pop = (t, k, sub, y = 0.22) => hud.pop(t, k, stage.size.w / 2, stage.size.h * y, sub);
function dispatch(ev, st) {
  for (const e of ev) { stage.onEvent(e, st); switch (e.type) {
    case 'hit': sfx.hit({ ...e, type: e.serve ? 'serve' : undefined, shot: e.serve ? 'smash' : e.shot }); if (e.serve) { lastServe = e.speedKmh || 0; hud.serveSpeed(lastServe); boards(); }
      if (e.by === 0) { view.onHit(e.pos || st.ball.pos, e.power || 0.6, !e.serve && e.shot !== 'smash'); if (!e.serve) { if (lastFire && e.mishit !== 'side') { aim.learn(lastFire); if (Math.abs(e.timingMs || 0) < 220) habit = clamp(habit + 0.2 * clamp(e.timingMs || 0, -80, 80), 0, 150); } lastFire = null; rec.event(clock(), 'hit', { side: e.side, shot: e.shot, kmh: Math.round(e.speedKmh || 0), q: +(e.quality || 0).toFixed(2), ms: Math.round(e.timingMs || 0), mis: e.mishit || undefined }); } const v = `${Math.round(e.speedKmh || 0)} km/h`; if (e.serve) break; if (e.mishit === 'side') pop(e.side === 'fh' ? '这球在正手边' : '这球在反手边', 'late', '勉强挡回'); else if (e.shot === 'smash') pop('高压！', 'perfect', v); else pop(e.save ? '救回来了' : e.quality > 0.8 ? '漂亮！' : SHOT_NAMES[e.req || e.shot] || '好', e.save ? 'late' : e.quality > 0.8 ? 'perfect' : 'good', v); } break;
    case 'swingstart': if (e.by === 0) sfx._noise(0.13, { type: 'bandpass', freq: e.shot === 'serve' ? 700 : 1150, q: 0.8, gain: 0.15, attack: 0.03, decay: 0.1 }); break;
    case 'bounce': sfx.bounce(e); break; case 'net': sfx.net(e); sfx.ooh(); break; case 'whiff': sfx.handleEvents([e], st); if (e.by === 0) { pop('挥空', 'wide'); rec.event(clock(), 'whiff', { why: e.reason }); } break;
    case 'call': { sfx.handleEvents([e], st); const t = { OUT: 'OUT', FAULT: 'FAULT', 'DOUBLE FAULT': '双误', LET: 'LET' }[e.text]; if (t) pop(t, e.text === 'LET' ? 'let' : 'call', '', 0.3); break; }
    case 'point': lastWinner = e.winner; hud.showKeyHelp(false); sfx.applause(e.winner === 0 ? 1 : 0.65); boards(); break;
    case 'score': sfx.handleEvents([e], st); if (e.setWon) hud.banner(`${names[lastWinner]} 拿下一盘`, st.match.sets.map((s) => s.join('-')).join('  '), 'set'); else if (e.gameWon) hud.banner(`${names[lastWinner]} 赢下本局`, `${st.match.games[0]} - ${st.match.games[1]}`); boards(); break;
    case 'big': if (e.kind === 'ace') { pop('ACE', 'ace', '', 0.34); } else if (e.kind === 'winner') { pop('好球!', 'big', '', 0.34); } else if (e.kind === 'match') { hud.banner('比赛结束', `${names[st.match.winner ?? lastWinner]} 获胜`, 'match'); sfx.applause(1); } break;
    case 'phase': boards(); break; default: } }
}
function record(st) {
  const p = sim.P[0].plan, V = view, L = live(), s = V.st, b = st.ball.pos, e = V.eye, q = V.sweet, cm = (x) => Math.round(x * 100), D = 180 / Math.PI; if (!s) return;
  rec.frame(clock(), sim.phase === 'rally' && p ? `${sim.rl.shots}` : null, [L && L.az !== undefined ? Math.round(L.az) : null, L && L.el !== undefined ? Math.round(L.el) : null, L && L.w != null ? Math.round(L.w) : null, s.side === 'fh' ? 1 : 2, 'rftc'.indexOf({ ready: 'r', forward: 'f', through: 't', recover: 'c' }[s.state]), Math.round(s.ph * 100), Math.round(V.yaw * D), Math.round(V.pitch * D), cm(b.x - e.x), cm(b.y - e.y), cm(e.z - b.z), p ? Math.round((p.tContact - sim.time) / sim.timeScale * 1000) : null, p ? (p.side === 'fh' ? 1 : 2) : 0, cm(q.x - e.x), cm(q.y - e.y), cm(e.z - q.z), V.stroke.c === undefined ? null : Math.round(V.stroke.c), Number.isFinite(V.stroke.rel) ? Math.round(V.stroke.rel) : null, V.roll === null ? null : Math.round(V.roll), Math.round(Math.atan2(V.hold.A[0], V.hold.A[2]) * D), Math.round(Math.asin(Math.max(-1, Math.min(1, V.hold.A[1]))) * D), +(sim._heldAt > sim._rt - 0.03 ? 0.3 : 1)]);
}
let cueKey = '', whooshed = '';
function cue(st) {
  const p = st && st.players[0], pl = p && !sim.paused ? p.plan : null, t = pl ? pl.tContact - st.time : 9, on = pl && t < 1.3 && t > -0.1 && p.anim.name !== 'swing', right = on && (pl.side === 'fh') === (p.hand === 'R'), k = on ? (pl.kind === 'smash' ? 'up' : pl.side + right) : ''; if (k === cueKey) return; cueKey = k;
  const el = $('#sideCue'); el.className = on ? `on ${pl.kind === 'smash' ? 'up smash' : `${right ? 'right' : 'left'} ${pl.side}`}` : ''; if (on) el.textContent = pl.kind === 'smash' ? '高压' : pl.side === 'fh' ? '正手' : '反手';
}

// ------------------------------------------------------------------ loop
const still = { pos: { x: 0.6, z: 12.5 }, vel: { x: 0, z: 0 }, y: 0 }, far = { pos: { x: 0, z: -12.4 }, vel: { x: 0, z: 0 } }; let last = performance.now(), avg = 16, slowT = 0;
/** one step of picture and game; also called by the tests with a fixed dt */
function tick(dt) {
  if (sim && (mode === 'playing' || mode === 'ended')) {
    if (sim.paused !== lastPaused) { lastPaused = sim.paused; if (mode === 'playing') $('#pause').classList.toggle('hidden', !sim.paused); }
    let ev = []; if (!sim.paused) { sim.step(dt); ev = sim.drainEvents(); } const st = sim.state; if (ev.length) dispatch(ev, st);
    if (remote) { try { remote.notify(ev, st); } catch (e) { /* the phone link must not stop the game */ } }
    if (racket && !sim.paused) { const p = sim.P[0], l = racket.live(performance.now()); if (l && l.w > 220 && p.plan && !p.plan.swing) p.preUntil = Math.max(p.preUntil, sim._rt + 0.12); }      // the arm is moving and the ball is there: time slows down for a moment (engine HOLD_*)
    view.bias = S.control === 'phone' ? sim._biasSim(sim.P[0]) : 0; const d = sim.paused ? 0 : dt; stage.update(d, st, 0); if (d) view.update(d, { live: live(), me: st.players[0], opp: st.players[1], ball: st.ball, plan: sim.P[0].plan, time: sim.time, ts: sim.timeScale, serving: sim.phase === 'serving' && sim.match.server === 0 ? sim.sv.stage : null }); guide.update(d, st, 0, stage.camera); cue(st); if (d) record(st);
    // the ball rushes past the ear: louder and higher the faster it comes
    { const pl = sim.P[0].plan, tc = pl && !sim.paused ? pl.tContact - sim.time : 9; if (pl && tc < 0.30 && whooshed !== pl.tContact.toFixed(1)) { whooshed = pl.tContact.toFixed(1); const v = clamp((pl.inSpeed - 9) / 16, 0, 1); try { sfx._noise(0.30, { type: 'bandpass', freq: 420 + 700 * v, q: 1.2, gain: 0.05 + 0.13 * v, attack: 0.22, decay: 0.08, pan: (pl.side === 'fh') === (S.hand === 'R') ? 0.4 : -0.4 }); } catch (e) { /* sound is optional */ } } }
    if (mode === 'playing') { hud.update(st, 0); if (st.match.phase === 'match-over' && (endTimer += dt) > 3.4) { mode = 'ended'; $('#hud').classList.add('hidden'); renderEnd($('#end'), { state: st, humanIdx: 0, names, onAgain: start, onMenu: toMenu }); $('#end').classList.remove('hidden'); } }
  } else { stage.update(dt, null, 0); guide.update(dt, null, 0, stage.camera); view.update(dt, { live: live(), me: { ...still, hand: 'R' }, opp: far, ball: null, plan: null, time: 0, ts: 1, serving: null }); }
}
function frame(now) {
  requestAnimationFrame(frame); const raw = Math.min(0.1, (now - last) / 1000); last = now; tick(Math.min(raw, 0.05)); stage.render(); avg += (raw * 1000 - avg) * 0.05;
  if (raw < 0.1 && document.visibilityState === 'visible') { slowT = avg > 24 ? slowT + raw : Math.max(0, slowT - raw); if (slowT > 2.5) { slowT = 0; const r = stage.renderer, p = r.getPixelRatio(); if (p > 0.8) { r.setPixelRatio(Math.max(0.75, p * 0.75)); resize(); } else r.shadowMap.enabled = false; } }      // slow computer: resolution first
  if (Q.get('perf') === '1') { const i = stage.info(); $('#perf').classList.remove('hidden'); $('#perf').textContent = `${avg.toFixed(1)}ms calls ${i.calls} tris ${(i.tris / 1000) | 0}k`; }
}
const resize = () => stage.resize(innerWidth, innerHeight);

(async () => {
  resize(); addEventListener('resize', resize); hud = createHud($('#hud')); hud.onPause = () => pause(!sim.paused); hud.onSound = () => { S.sound = !S.sound; sfx.setMuted(!S.sound); hud.setSoundIcon(S.sound); save(); };
  $('#pResume').onclick = () => pause(false); $('#pRestart').onclick = start; $('#pMenu').onclick = toMenu; $('#pCopy').onclick = async () => { const t = recText(); if (!rec.count) { $('#pCopy').textContent = '还没有记录，先打几个来回'; return; } try { await navigator.clipboard.writeText(t); $('#pCopy').textContent = `已复制最近 ${rec.count} 拍，粘贴发给我就行`; } catch (e) { $('#pSave').click(); } }; $('#pSave').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([recText()], { type: 'application/json' })); a.download = 'swing-record.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }; $('#pHelp').innerHTML = FP_HELP.map((h) => `<div><kbd>${h.keys}</kbd> ${h.text}</div>`).join(''); addEventListener('pointerdown', () => sfx.unlock(), { passive: true }); document.addEventListener('visibilitychange', () => { if (document.hidden) pause(true); });
  stage.idleState = { time: 0, ball: { pos: { x: 0, y: 1, z: 0 }, vel: { x: 0, y: 0, z: 0 }, spin: { x: 0, y: 0, z: 0 }, visible: false }, players: [12.7, -12.4].map((z) => ({ pos: { x: 0, z }, vel: { x: 0, z: 0 }, y: 0, hand: 'R', zone: 'base', stamina: 1, set: 1, anim: { name: 'ready', shot: null, side: null, phase: 0, gait: 0, strideLen: 0.5, dir: { x: 0, z: 0 }, face: { x: 0, z: z > 0 ? -1 : 1 }, speed: 0, accel: 0, contact: null, reachT: 0 }, racketTip: null })) };
  mode = 'menu'; menu(); ready(false); $('#menu').classList.remove('hidden'); $('#loading').classList.add('hidden'); if (S.control === 'phone') ensureHost(); await new Promise((r) => setTimeout(r, 30)); await setScene(); await stage.warm(); ready(true); requestAnimationFrame(frame);      // menu and QR code first, the court arrives behind them
  window.__fp = { get phoneUrl() { return host && host.controllerUrl; }, get sim() { return sim; }, get mode() { return mode; }, get input() { return input; }, get racket() { return racket; }, get remote() { return remote; }, stage, view, tick, dispatch, live, S, start, rec, recText, set racket(r) { racket = r; } }; if (Q.get('autostart') === '1') start();
})().catch((e) => { console.error(e); $('#loading').innerHTML = `<b>启动失败</b><small>${(e && e.message) || e}</small>`; });
