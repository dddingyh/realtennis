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
import { realPace, RALLY, tempo } from '../../cartoon/src/engine/tuning.js';
import { FP } from './tuning.js';
import { attachFirstPerson, PhoneRacket, FP_HELP, qFrom } from './input.js';
import { FirstPersonView } from './view.js';
import { ContactGuide } from './guide.js';
import { Recorder } from './recorder.js';
import { installHitSounds } from './hitsound.js';
import { CourtMark } from './marker.js';
import { swingHeading } from './stroke.js';
import { AimTracker } from '../../cartoon/src/input/aim.js';
import { powerFromPeak } from '../../cartoon/src/controller/arcade_gesture.js';

const Q = new URLSearchParams(location.search), $ = (s) => document.querySelector(s), KEY = 'realtennis.firstperson', clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const S = { control: 'phone', surface: 'hard', light: 'night', hand: 'R', format: 'set', mode: 'match', level: 0.35, speed: FP.pace, swingStyle: 'casual', opponent: 1, sound: true };
try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* private mode */ }
for (const k of ['control', 'surface', 'light', 'hand', 'format', 'mode', 'swingStyle']) if (Q.get(k)) S[k] = Q.get(k); for (const k of ['level', 'speed', 'opponent']) if (Q.get(k)) S[k] = Number(Q.get(k)); if (Q.get('fmt')) S.format = Q.get('fmt');
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* private mode */ } };

loadBody('m1'); loadBody((LOOKS[S.opponent % LOOKS.length] || LOOKS[1]).body);      // start the big downloads before anything else
// ------------------------------------------------------------------ stage
let stage; try { stage = new Stage($('#gl')); } catch (e) { console.error(e); $('#loading').classList.add('hidden'); $('#nogl').classList.remove('hidden'); throw e; }
const GRIP = 'fp-grip', view = new FirstPersonView(stage.camera, stage.scene), guide = new ContactGuide(), sfx = installHitSounds(new Sfx()), mark = new CourtMark(), nobody = () => ({ object3d: new THREE.Group(), update() {}, dispose() {}, ready: Promise.resolve(), anchor: (kind, out) => view.toss(out) }); stage.scene.add(guide.group, mark.group);
stage.rig = { set aspect(a) { view.aspect = a; }, get aspect() { return view.aspect; }, mode: '', shake: (a) => view.shake(a), snap: () => view.snap(), update() {} };      // this page moves the camera itself
let sim = null, mode = 'loading', hud, input = null, remote = null, host = null, phoneState = null, racket = null, lastPaused = false, endTimer = 0, lastServe = 0, lastWinner = 0; const names = ['你', '对手'], tmp = { x: 0, y: 0 };
/** The opponent has to be seen from 24 m: bright shirt against the navy boards, a little larger than life */
const rival = (look) => { const c = createCharacter({ ...look, shirt: '#ff5b2e', trim: '#ffffff', shorts: '#f7f8fa', accent: '#ff5b2e', racket: '#f7f8fa' }); c.object3d.scale.setScalar(1.13); return c; };
/** the stands step back, the court is the stage */
const calm = () => { const u = stage.venue?.crowd?.u?.uDim; if (u) u.value.multiplyScalar(0.50); };      // setLight has just set it
const setScene = async () => { stage.setLight(S.light === 'night'); stage.setSurface(S.surface); stage.setCharacters((look, o) => (o.index === 0 ? nobody() : rival(look)), [{ id: 'self' }, LOOKS[S.opponent % LOOKS.length]]); calm(); await Promise.all([stage.loaded(), view.ready]); };

// ------------------------------------------------------------------ phone
async function ensureHost() {
  if (host) return; try {
    host = createRemoteHost({ controllerBase: new URL('../cartoon/controller.html', location.href).href, local: Q.get('local') === '1',
      onMessage: (m) => { if (m.t === 'hello' && (m.hand === 'L' || m.hand === 'R') && m.hand !== S.hand) { S.hand = m.hand; save(); } if (m.t === 'hello' && !remote) host.send({ t: 'mode', pose: true, game: true }); if (m.t === 'pose' && racket) racket.add(m, performance.now()); if (m.t === 'btn' && m.id === 'recenter' && racket) { view.calibrate(); racket.recenter(); pop('已校准', 'good'); } if (m.t === 'btn' && m.id === 'net') netButton(); else if (remote) remote.handle(m); },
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
    <div class="rowx"><div><h3>场地</h3><div data-seg="surface"></div></div><div><h3>灯光</h3><div data-seg="light"></div></div></div><div class="rowx"><div><h3>玩法</h3><div data-seg="mode"></div></div><div><h3>击球声试听</h3><div class="seg" id="hear"><button type="button" class="segb" data-t="full">打正</button><button type="button" class="segb" data-t="normal">普通</button><button type="button" class="segb" data-t="poor">打差</button></div></div></div><h3>难度</h3><div data-seg="level"></div><div class="rowx"><div><h3>赛制</h3><div data-seg="format"></div></div><div><h3>惯用手</h3><div data-seg="hand"></div></div></div>
    <button class="start-btn" id="mStart">开始比赛 ▶</button><div class="how" id="how"></div><div class="links"><a href="../cartoon/index.html">电视转播版 →</a></div></div>`;
  const opts = { control: [['phone', '📱 手机当球拍'], ['mouse', '🖱 鼠标 / 键盘']], surface: [['hard', '硬地'], ['clay', '红土'], ['grass', '草地']], light: [['night', '夜场'], ['day', '日场']], mode: [['match', '比赛'], ['aim', '方向练习（有目标）']], level: [[0.15, '休闲'], [0.35, '简单'], [0.5, '普通'], [0.7, '困难'], [0.9, '大师']], format: FORMATS.map((f) => [f.id, f.name.replace('三盘两胜短盘', '三盘短盘')]), hand: [['R', '右手'], ['L', '左手']] };
  const how = () => { $('#phoneBox').classList.toggle('hidden', S.control !== 'phone'); $('#how').innerHTML = S.control === 'phone' ? '像握拍一样握住手机，<b>手机怎么转，画面里的球拍就怎么转</b>。发球：手机向上一抬抛球，再挥下去。手机上只有两个按钮：<b>上网</b>（冲到网前截击）和<b>校准</b>（像等球一样握好，按住）。' : '<b>鼠标</b>带着球拍左右走，快速甩过去就是挥拍。也可以只用键盘：<b>→</b> 右侧击球，<b>←</b> 左侧击球，<b>Shift</b> 切削，<b>↓</b> 挑高，<b>↑</b> 上网，<b>空格</b> 发球。'; };
  el.querySelectorAll('[data-seg]').forEach((box) => { const k = box.dataset.seg; box.className = 'seg'; for (const [v, n] of opts[k]) { const b = document.createElement('button'); b.type = 'button'; b.className = `segb${S[k] === v ? ' on' : ''}`; b.textContent = n; b.onclick = () => { S[k] = v; save(); box.querySelectorAll('.segb').forEach((x) => x.classList.toggle('on', x === b)); if (k === 'control') { how(); if (v === 'phone') ensureHost().then(showPhone); } if (k === 'light' || k === 'surface') setScene(); }; box.appendChild(b); } });
  el.querySelectorAll('#hear button').forEach((b) => { b.onclick = () => sfx.preview(b.dataset.t); });
  $('#mStart').onclick = start; ready(isReady); how(); showPhone(); if (ensureHost.url) drawQR($('#qr'), ensureHost.url, 4, { quiet: 2 }).catch(() => {});
}

let isReady = false; const ready = (v) => { isReady = v; const b = $('#mStart'); if (b) { b.disabled = !v; b.textContent = v ? '开始比赛 ▶' : '正在准备球场…'; } };
// ------------------------------------------------------------------ strokes of the live racket
// habit: how late this player swings after the ball has arrived (ms). Only judged with; if the ball waited for it, the player would swing later and later
try { const g = JSON.parse(localStorage.getItem(GRIP) || 'null'); if (g && Number.isFinite(g.a)) { view.grip = g.a; view.gripN = 2; } } catch (e) { /* private mode */ } view.onGrip = (a) => { try { localStorage.setItem(GRIP, JSON.stringify({ a: Math.round(a) })); } catch (e) { /* private mode */ } };      // how the phone lies in the hand is remembered
const AIM = { span: 38, prior: { fh: -92, bh: 98, sd: 7 } };      // straight strokes: the racket points to the side; measured on real strokes (tests/fp_aim.test.mjs)
const rec = new Recorder(); let aim = new AimTracker(AIM), lastFire = null, habit = 55; const clock = () => performance.now() / 1000;
/** the racket came through (stroke.js): play the ball now, without waiting for the phone's own recogniser */
view.onFire = (f) => {
  if (!sim || S.control !== 'phone') return null; const r = f.rise + (f.side === 'bh' ? 13 : 5), shot = (remote && remote.override) || (r > 38 && f.speed < 1100 ? 'lob' : r < -40 || (r < -17 && f.speed < 1000) ? 'slice' : r < -6 && f.speed > 1000 ? 'flat' : 'topspin'), m = { side: f.side, head: -f.head, ts: performance.now() }, dirX = aim.aim(m, true), power = powerFromPeak(f.speed);
  lastFire = m; rec.event(clock(), 'fire', { side: f.side, shot, dps: Math.round(f.speed), rise: Math.round(f.rise), head: Math.round(f.head), dir: dirX === null ? null : +dirX.toFixed(2) }); const pl = sim.P[0].plan; sim.swing(0, { shot, power, ageMs: 45, source: 'remote', side: f.side, sure: true, habitMs: habit, dirX: dirX ?? 0 }); if (pl && pl.resolved && sim.lastShot && sim.lastShot.by === 0) view.onHit(sim.lastShot.pos, power, true);      // the ball has left already: the racket is where it was hit, it does not run after it
  return shot;
};
// ---- serve: the racket is swung to where the ball shall go. Its path through the contact is the direction, its speed the pace, the moment the quality (too early: long, too late: net)
const SWUNG = 'fp-serve', swung = { b: 0, n: 0 }; try { const q = JSON.parse(localStorage.getItem(SWUNG) || 'null'); if (q && Number.isFinite(q.b)) { swung.b = clamp(q.b, -40, 40); swung.n = Math.min(12, q.n || 0); } } catch (e) { /* private mode */ }
const servePower = (dps) => clamp((dps - 420) / (1350 - 420), 0.04, 1);
/** one swing overhead: deg to the right of straight ahead -> about -1.15 .. 1.15 (1 = the line). Everybody swings a little across: the first serves tell the player's own middle, later it moves slowly */
function swungAim(deg, span, learn) { if (learn && !swung.n) swung.b = Math.sign(deg) * clamp(Math.abs(deg) - 14, 0, 40); const w = (deg - swung.b) / span, a = Math.abs(w), v = Math.sign(w) * (a < 0.75 ? a : 0.75 + 0.40 * (1 - Math.exp(-(a - 0.75) / 0.40))) * (swung.n < 2 ? 0.7 : 1); if (learn) { swung.n = Math.min(12, swung.n + 1); swung.b = clamp(swung.b + clamp(deg - swung.b, -35, 35) * Math.max(0.10, 0.45 / swung.n), -45, 45); try { localStorage.setItem(SWUNG, JSON.stringify({ b: +swung.b.toFixed(1), n: swung.n })); } catch (e) { /* private mode */ } } return v; }
function serveHint() { const sv = sim.sv, on = S.control === 'phone' && sim.phase === 'serving' && sim.match.server === 0 && sv && sv.stage === 'wait', h = $('#aimHint'); if (on) { h.className = 'on'; h.textContent = '抬手抛球，往哪边挥，球就发到哪边'; if (!serveHint.on) mark.hide(); serveHint.on = true; } else if (serveHint.on) { serveHint.on = false; h.className = ''; } }
/** overhead strokes (serve, smash) are taken from the live racket too; the phone's recogniser missed some of them */
const over = { key: null, peak: 0, done: false, h: [] };
function overhead() {
  if (!racket || S.control !== 'phone') return; const p = sim.P[0], pl = p.plan, sv = sim.sv, sr = sim.phase === 'serving' && sim.match.server === 0 && sv && sv.stage === 'flight' && sim.time > sv.tRel + 0.30, sm = sim.phase === 'rally' && pl && pl.kind === 'smash' && !pl.swing && pl.tContact - sim.time < 0.7, key = sr ? 'serve' + sv.tRel : sm ? 'smash' + sim.rl.shots : null;
  if (key !== over.key) { over.key = key; over.peak = 0; over.done = false; over.h.length = 0; } if (!key || over.done) return; const l = racket.live(performance.now()); if (!l) return; over.peak = Math.max(over.peak, l.w); over.h.push([clock(), l.az - (view.stroke.c || 0), l.el, l.w]); if (over.h.length > 40) over.h.shift();
  if (over.peak > (sr ? 330 : 600) && l.w < over.peak * 0.9) { over.done = true; const power = sr ? servePower(over.peak) : powerFromPeak(over.peak), deg = swingHeading(over.h), aim = deg === null ? 0 : swungAim(deg, sr ? 20 : 26, sr); rec.event(clock(), sr ? 'serve' : 'smash', { dps: Math.round(over.peak), power: +power.toFixed(2), deg: deg === null ? null : Math.round(deg), mid: Math.round(swung.b), aim: +aim.toFixed(2) }); sim.swing(0, { shot: 'flat', power, ageMs: 45, source: 'remote', side: 'fh', sure: true, aimX: sr ? aim : undefined, dirX: sr ? undefined : aim, supersede: true }); }
}
// ---- advantage: good strokes add up, the opponent has less and less time
function edgeBar(st) { const v = sim.phase === 'rally' ? sim.edge || 0 : 0, e = $('#edge'); edgeBar.v = (edgeBar.v || 0) + (v - (edgeBar.v || 0)) * 0.12; e.className = edgeBar.v > 0.06 ? `on${v > 0.6 ? ' hot' : ''}` : ''; e.lastElementChild.firstElementChild.style.width = `${Math.round(100 * edgeBar.v)}%`; void st; }
// ---- net: one button, and it means it. Pressing again on the way does not cancel
function netButton() { if (!sim || sim.paused) return; const p = sim.P[0], z = p.zone; if (z === 'toNet' && clock() - netButton.at < 4) return; netButton.at = clock(); sim.setNet(0, !(z === 'net' || z === 'toNet')); rec.event(clock(), 'net', { from: z, dist: +Math.abs(p.pos.z).toFixed(1) }); }
netButton.at = -9;
function netState() { const p = sim.P[0], z = p.zone, e = $('#netState'), d = Math.abs(p.pos.z), live_ = sim.phase === 'rally' || p.wantNet; e.className = !live_ || z === 'base' ? '' : z === 'net' ? 'on net' : z === 'toBase' ? 'on back' : 'on'; if (!e.className) return; e.firstElementChild.textContent = z === 'net' ? '网前 · 截击' : z === 'toBase' ? '退回底线' : '正在上网'; e.querySelector('s').style.width = `${Math.round(100 * clamp((13 - d) / 8, 0, 1))}%`; }
// ---- direction practice: a target for every ball, kept in the record, so that the direction can be tuned to what the player really wants
const practice = { side: 0, n: 0, ok: 0, cnt: 0 };
function newTarget() { if (S.mode !== 'aim') return; practice.side = [-1, 0, 1][Math.floor(Math.random() * 3)]; practice.live = true; mark.show(practice.side * 2.9 * sim.P[0].facing, -8.6 * Math.sign(sim.P[0].pos.z), 2.2); const t = ['往左打', '打中间', '往右打'][practice.side + 1]; $('#aimHint').className = 'on'; $('#aimHint').textContent = `${t}　${practice.ok}/${practice.n}`; rec.event(clock(), 'target', { x: practice.side }); }
function judge(e) { if (S.mode !== 'aim' || !practice.live) return; practice.live = false; practice.n++; const x = (e.target ? e.target.x : 0) * sim.P[0].facing, got = x < -1.3 ? -1 : x > 1.3 ? 1 : 0; if (got === practice.side) practice.ok++; rec.event(clock(), 'landed', { want: practice.side, x: +x.toFixed(1) }); $('#aimHint').textContent = `${got === practice.side ? '命中！' : `${got < practice.side ? '偏左了' : '偏右了'}，下次${(got > practice.side) === ((e.side === 'fh') === (S.hand === 'R')) ? '早一点挥、多转过去一些' : '晚一点挥、少转过去一些'}`}　${practice.ok}/${practice.n}`; }
/** messages of the phone's recogniser are only needed for serves and overheads, or when its orientation does not arrive */
const accept = (m) => { const p = sim && sim.P[0].plan; if (sim && m.t === 'swing' && racket && racket.live(performance.now()) && ((sim.phase === 'serving' && sim.sv && sim.sv.stage === 'flight') || (p && p.kind === 'smash'))) return false; return !sim || sim.phase !== 'rally' || (p && p.kind === 'smash' && !m.prep) || !racket || !racket.live(performance.now()); };
const recText = () => rec.json({ date: new Date().toISOString().slice(0, 16), control: S.control, hand: S.hand, level: S.level, ua: navigator.userAgent.replace(/^.*?\((.*?)\).*$/, '$1').slice(0, 60) });
// ------------------------------------------------------------------ match
const leave = () => { if (input) { input(); input = null; } if (remote) { remote.destroy(); remote = null; } };
async function start() { view.reset();
  if (start.busy) return; start.busy = true; try { await setScene(); if (S.control === 'phone') await ensureHost(); } finally { start.busy = false; }
  view.serveState = () => (sim && sim.phase !== 'rally' && !sim._loose && sim.match.server === 0 && sim.sv && ['wait', 'raise', 'flight'].includes(sim.sv.stage) && (sim.phase === 'serving' || sim.phase === 'serve-prep') ? { me: sim.P[0], sv: sim.sv, time: sim.time, k: sim.K.SERVE } : null);
  leave(); const phone = S.control === 'phone', fmt = (FORMATS.find((f) => f.id === S.format) || FORMATS[1]).format, opp = LOOKS[S.opponent % LOOKS.length];
  sim = new ArcadeSim({ surface: S.surface, timeScale: 1, tuning: { ...realPace(S.speed), ...RALLY, ...tempo(S.level), IDEAL_LAT: { fh: 0.90, bh: 0.78 }, IDEAL_FWD: S.control === 'mouse' ? 1.25 : 1.95, SERVE: { raise: 0.36 }, BIAS_ADAPT: 0, HOLD_FWD: 1.45, HOLD_MAX: 0, REWIND: 0.10, PLAY_OUT: 1 }, seed: (Math.random() * 1e9) | 0, format: { ...fmt }, players: [{ human: true, hand: S.hand, name: names[0], remote: phone, sided: true }, { human: false, hand: 'R', name: names[1], look: opp, ai: { level: S.level, style: 'baseliner' } }] });
  if (phone) { if (host) { remote = new RemoteAdapter(sim, 0, host, { aimMode: 'swing', style: S.swingStyle }); remote.onPose = () => {}; remote.accept = accept; remote.onIgnored = (m) => rec.event(clock(), 'phone', { side: m.side, shot: m.shot, prep: !!m.prep }); host.send({ t: 'mode', pose: true, game: true }); } } if (phone) { const p = sim.P[0]; p.biasOn = true; p.biasMs = 40; p.biasN = 0; habit = 55; p.lagInit = true; p.lagMs = 45; aim = new AimTracker(AIM); } input = attachFirstPerson(sim, 0, { onStroke: (o) => { view.shot = o.shot === 'auto' ? 'topspin' : o.shot; view.stroke.kick(o.side); } });      // keys and mouse always work, also as a fallback
  stage.ball.showTiming = false; stage.ball.showLanding = true; stage.ball.resetTrail(); view.snap(); practice.side = 0; practice.n = practice.ok = 0; practice.live = false; mark.hide(); $('#aimHint').className = $('#netState').className = ''; sfx.setSurface(S.surface); sfx.setMuted(!S.sound); hud.setNames(names); hud.clearFx(); hud.setSoundIcon(S.sound); hud.setPhone(phone ? phoneState : null); hud.setKeyHelp(FP_HELP); hud.showKeyHelp(!phone); clearTimeout(start.k); start.k = setTimeout(() => hud.showKeyHelp(false), 12000);
  lastPaused = false; endTimer = lastServe = 0; for (const x of ['#menu', '#end', '#pause']) $(x).classList.add('hidden'); $('#hud').classList.remove('hidden'); mode = 'playing'; boards(); sfx.unlock();
}
function toMenu() { leave(); mark.hide(); $('#aimHint').className = $('#netState').className = ''; sim = null; mode = 'menu'; cue(null); for (const x of ['#hud', '#end', '#pause']) $(x).classList.add('hidden'); $('#menu').classList.remove('hidden'); hud.clearFx(); menu(); }
const pause = (v) => { if (sim && mode === 'playing') sim.pause(v); };
function boards() { const m = sim.state.match, ok = (q) => (/^[\x20-\x7e]*$/.test(String(q)) ? q : 'AD'); stage.venue.setBoard({ names: ['YOU', LOOKS[S.opponent % LOOKS.length].en.toUpperCase()], sets: m.sets.map((s) => s.slice()), games: m.games.slice(), points: [ok(pointLabel(m, 0)), ok(pointLabel(m, 1))], server: m.server }); stage.venue.setLed(lastServe ? `SERVE ${Math.round(lastServe)} KM/H` : ''); }

const pop = (t, k, sub, y = 0.22) => hud.pop(t, k, stage.size.w / 2, stage.size.h * y, sub);
function dispatch(ev, st) {
  for (const e of ev) { stage.onEvent(e, st); switch (e.type) {
    case 'hit': sfx.hit(e); serveMark = e.serve && e.by === 0 ? 1 : 0; if (e.by === 1) newTarget(); else if (!e.serve && !e.dead) judge(e); if (e.serve && e.by === 0) rec.event(clock(), 'served', { kmh: Math.round(e.speedKmh || 0), q: +(e.quality || 0).toFixed(2), ms: Math.round(e.timingMs || 0), x: e.target ? +e.target.x.toFixed(1) : null }); if (e.serve) { lastServe = e.speedKmh || 0; hud.serveSpeed(lastServe); boards(); }
      if (e.by === 0) { view.onHit(e.pos || st.ball.pos, e.power || 0.6, !e.serve && e.shot !== 'smash'); if (!e.serve) { if (lastFire && e.mishit !== 'side') { aim.learn(lastFire); if (Math.abs(e.timingMs || 0) < 220) habit = clamp(habit + 0.2 * clamp(e.timingMs || 0, -80, 80), 0, 150); } lastFire = null; rec.event(clock(), 'hit', { side: e.side, shot: e.shot, y: +(e.pos ? e.pos.y : 0).toFixed(2), z: +Math.abs(sim.P[0].pos.z).toFixed(1), kmh: Math.round(e.speedKmh || 0), q: +(e.quality || 0).toFixed(2), ms: Math.round(e.timingMs || 0), mis: e.mishit || undefined }); } const v = `${Math.round(e.speedKmh || 0)} km/h`; if (e.serve || e.dead) break; if (e.mishit === 'side') pop(e.side === 'fh' ? '这球在正手边' : '这球在反手边', 'late', '勉强挡回'); else if (e.shot === 'smash') pop('高压！', 'perfect', v); else pop(e.save ? '救回来了' : e.quality > 0.8 ? '漂亮！' : SHOT_NAMES[e.req || e.shot] || '好', e.save ? 'late' : e.quality > 0.8 ? 'perfect' : 'good', v); } break;
    case 'swingstart': if (e.by === 0) sfx.swing(e.power ?? 0.6, e.lead ?? 0.15); break;
    case 'bounce': sfx.bounce(e); if (serveMark === 1) { serveMark = 0; mark.show(e.pos.x, e.pos.z, 1); mark.left = 1.3; } break; case 'wall': sfx.wall(e); break; case 'edge': if (e.value > 0.6 && (dispatch.edge || 0) <= 0.6) pop('压住了！', 'big', '继续打角度', 0.3); dispatch.edge = e.value; break; case 'chance': if (e.for === 0) pop('机会球！', 'big', '上前打', 0.3); break; case 'net': sfx.net(e); sfx.ooh(); break; case 'whiff': sfx.handleEvents([e], st); if (e.by === 0 && !(sim.rl && sim.rl.out)) { pop('挥空', 'wide'); rec.event(clock(), 'whiff', { why: e.reason }); } break;
    case 'call': { sfx.handleEvents([e], st); const t = { OUT: 'OUT', FAULT: 'FAULT', 'DOUBLE FAULT': '双误', LET: 'LET' }[e.text]; if (t) pop(t, e.text === 'LET' ? 'let' : 'call', '', 0.3); break; }
    case 'point': practice.live = false; if (S.mode === 'aim') { practice.side = 0; mark.hide(); } lastWinner = e.winner; hud.showKeyHelp(false); sfx.applause(e.winner === 0 ? 1 : 0.65); boards(); break;
    case 'score': sfx.handleEvents([e], st); if (e.setWon) hud.banner(`${names[lastWinner]} 拿下一盘`, st.match.sets.map((s) => s.join('-')).join('  '), 'set'); else if (e.gameWon) hud.banner(`${names[lastWinner]} 赢下本局`, `${st.match.games[0]} - ${st.match.games[1]}`); boards(); break;
    case 'big': if (e.kind === 'ace') { pop('ACE', 'ace', '', 0.34); } else if (e.kind === 'winner') { pop('好球!', 'big', '', 0.34); } else if (e.kind === 'match') { hud.banner('比赛结束', `${names[st.match.winner ?? lastWinner]} 获胜`, 'match'); sfx.applause(1); } break;
    case 'phase': boards(); break; default: } }
}
function record(st) {
  const p = sim.P[0].plan, V = view, L = live(), s = V.st, b = st.ball.pos, e = V.eye, q = V.sweet, cm = (x) => Math.round(x * 100), D = 180 / Math.PI; if (!s) return;
  rec.frame(clock(), sim.phase === 'rally' && p ? `${sim.rl.shots}` : null, [L && L.az !== undefined ? Math.round(L.az) : null, L && L.el !== undefined ? Math.round(L.el) : null, L && L.w != null ? Math.round(L.w) : null, s.side === 'fh' ? 1 : 2, 'rftc'.indexOf({ ready: 'r', forward: 'f', through: 't', recover: 'c' }[s.state]), Math.round(s.ph * 100), Math.round(V.yaw * D), Math.round(V.pitch * D), cm(b.x - e.x), cm(b.y - e.y), cm(e.z - b.z), p ? Math.round((p.tContact - sim.time) / sim.timeScale * 1000) : null, p ? (p.side === 'fh' ? 1 : 2) : 0, cm(q.x - e.x), cm(q.y - e.y), cm(e.z - q.z), V.stroke.c === undefined ? null : Math.round(V.stroke.c), Number.isFinite(V.stroke.rel) ? Math.round(V.stroke.rel) : null, V.roll === null ? null : Math.round(V.roll), Math.round(Math.atan2(V.hold.A[0], V.hold.A[2]) * D), Math.round(Math.asin(Math.max(-1, Math.min(1, V.hold.A[1]))) * D), +(sim._heldAt > sim._rt - 0.03 ? 0.3 : 1)]);
}
let cueKey = '', serveMark = 0;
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
    serveHint(); edgeBar(st); overhead(); netState(); if (mark.left > 0 && (mark.left -= dt) <= 0 && !practice.side) mark.hide(); mark.update(dt); view.bias = S.control === 'phone' ? sim._biasSim(sim.P[0]) : 0; const d = sim.paused ? 0 : dt; stage.update(d, st, 0); if (d) view.update(d, { live: live(), me: st.players[0], opp: st.players[1], ball: st.ball, plan: sim.P[0].plan, time: sim.time, ts: sim.timeScale, serving: sim.phase === 'serving' && sim.match.server === 0 ? sim.sv.stage : null }); guide.update(d, st, 0, stage.camera); cue(st); if (d) record(st);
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
  window.__fp = { get phoneUrl() { return host && host.controllerUrl; }, get sim() { return sim; }, get mode() { return mode; }, get input() { return input; }, get racket() { return racket; }, get remote() { return remote; }, stage, view, sfx, tick, dispatch, live, S, start, netButton, rec, recText, set racket(r) { racket = r; } }; if (Q.get('autostart') === '1') start();
})().catch((e) => { console.error(e); $('#loading').innerHTML = `<b>启动失败</b><small>${(e && e.message) || e}</small>`; });
