// App shell: renderer/stage boot, menu -> match -> end flow, sim/keyboard/phone/characters/audio wiring.
import { Sfx } from '../../src/audio/sfx.js';
import { createRemoteHost, drawQR } from '../../src/net/host.js';
import { applyRhythm, keepRhythm } from './input/rhythm.js';
import { Stage } from './view/scene.js';
import { PLACEHOLDER_LOOKS, createPlaceholderCharacter } from './view/placeholder_char.js';
import { createMenu, loadSettings, saveSettings, FORMATS, STYLES } from './ui/menu.js';
import { createHud, renderEnd, pointLabel, SHOT_NAMES } from './ui/hud.js';
import { attachFirstPerson, PhoneRacket, FP_HELP } from './input/fp.js';
import { THEMES } from './view/real/stadium.js';
import { StubSim } from './ui/dev_stub_sim.js';

const Q = new URLSearchParams(location.search);
const $ = (s) => document.querySelector(s);
const canvas = $('#gl');
const dom = { loading: $('#loading'), nogl: $('#nogl'), menu: $('#menu'), hud: $('#hud'), pause: $('#pause'), end: $('#end'), perf: $('#perf') };

// ------------------------------------------------------------------ boot
let stage = null;
try { stage = new Stage(canvas); } catch (e) {
  console.error('WebGL init failed', e);
  dom.loading.classList.add('hidden'); dom.nogl.classList.remove('hidden');
  throw e;
}
const sfx = new Sfx();
const mods = { ArcadeSim: null, attachKeyboard: null, KEYBOARD_HELP: null, RemoteAdapter: null, createCharacter: null, DEFAULT_LOOKS: null };

async function loadMods() {
  const tryImport = async (p) => { try { return await import(p); } catch (e) { console.warn('optional module unavailable:', p, e && e.message); return null; } };
  const [simM, kbM, remM, chM] = await Promise.all([
    Q.get('stub') === '1' ? null : tryImport(Q.get('engine') === 'v1' ? './sim/arcade.js' : './engine/sim.js'), tryImport('./input/keyboard.js'), tryImport('./input/remote.js'), tryImport('./view/real/athlete.js'),
  ]);
  mods.ArcadeSim = simM && simM.ArcadeSim; mods.attachKeyboard = kbM && kbM.attachKeyboard; mods.KEYBOARD_HELP = kbM && kbM.KEYBOARD_HELP;
  mods.RemoteAdapter = remM && (remM.RemoteAdapter || remM.RemoteInput); mods.createCharacter = chM && chM.createCharacter; mods.DEFAULT_LOOKS = chM && chM.DEFAULT_LOOKS;
}

// ------------------------------------------------------------------ state
const S = loadSettings();
for (const [k, t] of [['surface', 's'], ['light', 's'], ['view', 's'], ['style', 's'], ['control', 's'], ['aimMode', 's'], ['swingStyle', 's'], ['hand', 's'], ['format', 's'], ['level', 'n'], ['speed', 'n'], ['offset', 'n']]) {
  const v = Q.get(k); if (v != null && v !== '') S[k] = t === 'n' ? Number(v) : v;
}
if (S.level > 1) S.level = Math.min(1, S.level / 10);
if (Q.get('fmt')) S.format = Q.get('fmt');
if (Q.get('look0') != null) S.look0 = Number(Q.get('look0')); if (Q.get('look1') != null) S.look1 = Number(Q.get('look1'));
let looks = PLACEHOLDER_LOOKS;
let menu = null, hud = null;
let mode = 'loading';        // loading | menu | playing | ended
let sim = null, humanIdx = 0, detachKb = null, kbHandle = null, remote = null, host = null, phoneState = null;
let matchSettings = null, lastPaused = false, endTimer = 0, lastServeKmh = 0, lastPointWinner = 0, names = ['你', '对手'];
const slow = { t: 0 };
const tmp = { x: 0, y: 0, on: true };

const charFactory = (look, o) => (mods.createCharacter ? mods.createCharacter(look, o) : createPlaceholderCharacter(look));
const idleAnim = (z) => ({ name: 'ready', shot: null, side: null, phase: 0, gait: 0, strideLen: 0.5, dir: { x: 0, z: 0 }, face: { x: 0, z: z > 0 ? -1 : 1 }, speed: 0, accel: 0, contact: null, reachT: 0, emote: null });
function idleState() {
  return { time: 0, ball: { pos: { x: 0, y: 1, z: 0 }, vel: { x: 0, y: 0, z: 0 }, spin: { x: 0, y: 0, z: 0 }, visible: false },
    players: [12.4, -12.4].map((z) => ({ pos: { x: 0, z }, vel: { x: 0, z: 0 }, y: 0, hand: 'R', zone: 'base', stamina: 1, set: 1, anim: idleAnim(z), racketTip: null })) };
}
function applyHandToIdle() { const st = stage.idleState; if (st) { st.players[0].hand = S.hand; } }

function refreshPreview(full) {
  stage.setLight(S.light === 'night'); stage.setSurface(S.surface);
  if (full || !stage.chars[0]) { stage.setCharacters(charFactory, [looks[S.look0] || looks[0], looks[S.look1] || looks[1] || looks[0]]); }
  stage.idleState = stage.idleState || idleState();
}

// ------------------------------------------------------------------ phone
async function ensureHost() {
  if (host) return;
  try {
    const controllerBase = new URL('controller.html', location.href).href;
    host = createRemoteHost({
      controllerBase, local: Q.get('local') === '1',
      onMessage: (m) => { if (remote) remote.handle(m); },
      onStatus: (st) => {
        phoneState = st; if (menu) menu.setPhone(st); if (hud) hud.setPhone(S.control === 'phone' ? st : null);
        if (st.controllerUrl && st.controllerUrl !== ensureHost.lastUrl) { ensureHost.lastUrl = st.controllerUrl; drawQR(menu.qrCanvas(), st.controllerUrl, 4, { quiet: 2 }).catch(() => menu.setPhoneError('二维码生成失败，请手动输入房间号')); }
      },
    });
  } catch (e) { console.warn('phone host failed', e); if (menu) menu.setPhoneError('手机连接不可用（可改用键盘）'); }
}
function closeHost() { if (host) { try { host.close(); } catch (e) { /* ignore */ } host = null; ensureHost.lastUrl = null; phoneState = null; if (hud) hud.setPhone(null); } }

// ------------------------------------------------------------------ match lifecycle
function buildSim(cfg) {
  if (mods.ArcadeSim) { try { return new mods.ArcadeSim(cfg); } catch (e) { console.warn('ArcadeSim failed, using stub', e); } }
  return new StubSim(cfg);
}

async function startMatch(settings) {
  matchSettings = { ...settings }; saveSettings(settings);
  const fmt = (FORMATS.find((f) => f.id === settings.format) || FORMATS[1]).format;
  const lk = [looks[settings.look0] || looks[0], looks[settings.look1] || looks[1] || looks[0]];
  if (startMatch.busy) return; startMatch.busy = true;
  try { stage.setLight(settings.light === 'night'); stage.setSurface(settings.surface); stage.setCharacters(charFactory, lk); await stage.loaded(); } finally { startMatch.busy = false; }
  const st = STYLES.find((s) => s.id === settings.style);
  names = ['你', st ? '对手' : '对手'];
  const cfg = {
    surface: settings.surface, timeScale: settings.speed, seed: (Math.random() * 1e9) | 0, format: { ...fmt },
    players: [{ human: true, hand: (settings.control === 'phone' && phoneState && phoneState.hand) || settings.hand, name: names[0], look: lk[0], remote: settings.control === 'phone', sided: settings.view === 'fp' }, { human: false, hand: 'R', name: names[1], look: lk[1], ai: { level: settings.level, style: settings.style } }],
  };
  if (detachKb) { try { detachKb(); } catch (e) { /* ignore */ } detachKb = null; kbHandle = null; }
  if (remote) { try { remote.destroy(); } catch (e) { /* ignore */ } remote = null; }
  sim = buildSim(cfg);
  humanIdx = Math.max(0, sim.humanIdx != null ? sim.humanIdx : 0);
  stage.ball.showTiming = settings.timing; stage.ball.showLanding = settings.landing;
  stage.ball.resetTrail(); stage.rig.snap();
  sfx.setSurface(settings.surface); sfx.speechOn = !!settings.speech; sfx.setMuted(!settings.sound);
  hud.setNames(names); hud.clearFx(); hud.setSoundIcon(settings.sound); hud.setPhone(settings.control === 'phone' ? phoneState : null);
  const fp = settings.view === 'fp'; stage.fp = fp; stage.live = null; dom.hud.classList.toggle('fp', fp); hud.fp = fp;
  if (fp && settings.control !== 'phone') { detachKb = attachFirstPerson(sim, humanIdx); kbHandle = detachKb; stage.live = detachKb.live; }
  else if (mods.attachKeyboard) { try { detachKb = mods.attachKeyboard(sim, humanIdx); kbHandle = detachKb; } catch (e) { console.warn('keyboard attach failed', e); } }
  if (settings.control === 'phone') {
    applyRhythm(sim, humanIdx);
    await ensureHost();
    if (mods.RemoteAdapter && host) { try { remote = new mods.RemoteAdapter(sim, humanIdx, host, { timingOffsetMs: settings.offset, aimMode: settings.aimMode === 'timing' ? 'timing' : 'swing', style: settings.swingStyle === 'pro' ? 'pro' : 'casual' }); } catch (e) { console.warn('RemoteAdapter failed', e); } }
  }
  if (fp && remote) { const pr = new PhoneRacket(); remote.onPose = (m) => pr.add(m, performance.now()); remote.onRecenter = () => pr.recenter(); stage.live = () => pr.live(performance.now()); if (host) host.send({ t: 'mode', pose: true, game: true }); } else if (host) host.send({ t: 'mode', pose: false });
  hud.setKeyHelp(fp && !remote ? FP_HELP : mods.KEYBOARD_HELP); hud.showKeyHelp(settings.control === 'keyboard');
  clearTimeout(startMatch.kt); startMatch.kt = setTimeout(() => hud.showKeyHelp(false), 12000);
  lastPaused = false; endTimer = 0; lastServeKmh = 0; slow.t = 0;
  dom.menu.classList.add('hidden'); dom.end.classList.add('hidden'); dom.pause.classList.add('hidden'); dom.hud.classList.remove('hidden');
  mode = 'playing';
  refreshBoards();
  sfx.unlock();
}

function toMenu() {
  if (sim) { try { sim.pause(true); } catch (e) { /* ignore */ } }
  if (detachKb) { try { detachKb(); } catch (e) { /* ignore */ } detachKb = null; kbHandle = null; }
  if (remote) { try { remote.destroy(); } catch (e) { /* ignore */ } remote = null; }
  sim = null; mode = 'menu';
  dom.hud.classList.add('hidden'); dom.pause.classList.add('hidden'); dom.end.classList.add('hidden'); dom.menu.classList.remove('hidden');
  hud.clearFx(); stage.idleState = idleState(); stage.setLight(S.light === 'night'); stage.setSurface(S.surface); stage.setCharacters(charFactory, [looks[S.look0] || looks[0], looks[S.look1] || looks[1] || looks[0]]);
  stage.ball.resetTrail();
}

function refreshBoards() {
  if (!sim || !stage.venue) return;
  const m = sim.state.match;
  const lk = matchSettings || S, tag = (k, d) => String((looks[lk[k]] || looks[d] || {}).en || 'PLAYER').toUpperCase();                // text inside the 3D scene is Latin only
  stage.venue.setBoard({ names: [tag('look0', 0), tag('look1', 1)], sets: m.sets.map((s) => s.slice()), games: m.games.slice(), points: [m.isTiebreak ? pointLabel(m, 0) : pointLabel(m, 0), pointLabel(m, 1)].map((q) => /^[\x20-\x7e]*$/.test(String(q)) ? q : 'AD'), server: m.server });
  stage.venue.setLed(lastServeKmh ? `SERVE ${Math.round(lastServeKmh)} KM/H` : '');
}

// ------------------------------------------------------------------ event fan-out
function popAtPlayer(i, text, kind, sub, dy = 2.55) {
  if (stage.fp && i === humanIdx) return hud.pop(text, kind, stage.size.w / 2, stage.size.h * 0.24, sub);
  const p = sim.state.players[i];
  stage.worldToScreen(p.pos.x, dy, p.pos.z, tmp);
  const x = Math.max(110, Math.min(stage.size.w - 110, tmp.x)), y = Math.max(120, Math.min(stage.size.h - 160, tmp.y));
  hud.pop(text, kind, x, y, sub);
}
function popCenter(text, kind, sub, fy = 0.34) { hud.pop(text, kind, stage.size.w / 2, stage.size.h * fy, sub); }

/** Immediate racket whoosh when the human's swing starts (before any contact); harder swings are louder / higher. */
function whoosh(e) {
  try {
    const air = !!e.air, serve = e.shot === 'serve';
    const g = serve ? 0.2 : air ? 0.17 : 0.13, f = serve ? 900 : 1500;
    sfx._noise(0.13, { type: 'bandpass', freq: f * 0.7, q: 0.8, gain: g, attack: 0.03, decay: 0.1, pan: -0.1 });
    sfx._noise(0.09, { type: 'bandpass', freq: f * 1.5, q: 1.1, gain: g * 0.7, attack: 0.05, decay: 0.05, when: 0.04, pan: -0.1 });
  } catch (err) { /* audio must never break the game */ }
}

function dispatch(events, state) {
  for (let k = 0; k < events.length; k++) {
    const e = events[k];
    stage.onEvent(e, state);
    switch (e.type) {
      case 'hit': {
        sfx.hit({ ...e, type: e.serve ? 'serve' : undefined, shot: e.serve ? 'smash' : e.shot });
        if (e.serve) { lastServeKmh = e.speedKmh || 0; hud.serveSpeed(lastServeKmh); refreshBoards(); }
        if (state.players[e.by] && state.players[e.by].isHuman) {
          const ms = Math.round(e.timingMs || 0), sgn = ms > 0 ? '+' : ms < 0 ? '−' : '';
          const sub = `${sgn}${Math.abs(ms)}ms`;
          const form = e.meta && Number.isFinite(e.meta.form) ? Math.round(100 * e.meta.form) : null;
          if (e.mishit === 'side') popAtPlayer(e.by, e.side === 'fh' ? '应该用正手' : '应该用反手', 'late', '勉强挡回');
          else if (e.shot === 'smash') popAtPlayer(e.by, '高压！', 'perfect', `${Math.round(e.speedKmh || 0)} km/h`);
          else if (remote && remote.aimMode === 'swing' && !e.serve) popAtPlayer(e.by, e.save ? '救回来了' : remote.style === 'pro' && form !== null ? `动作 ${form}` : e.quality > 0.8 ? '漂亮！' : SHOT_NAMES[e.req || e.shot] || '好', e.save ? 'late' : e.quality > 0.8 || form >= 80 ? 'perfect' : 'good', remote.style === 'pro' && e.meta && e.meta.tip ? e.meta.tip : `${Math.round(e.speedKmh || 0)} km/h`);
          else if (e.timing === 'perfect') popAtPlayer(e.by, '准！', 'perfect', sub);
          else if (e.timing === 'early') popAtPlayer(e.by, '早', 'early', sub);
          else if (e.timing === 'late') popAtPlayer(e.by, '晚', 'late', sub);
          else popAtPlayer(e.by, ms < 0 ? '太早!' : '太晚!', 'wide', sub);
          hud.timingResult(e, state, state.players[e.by].pos);
        }
        break;
      }
      case 'swingstart': if (e.by === humanIdx) whoosh(e); break;
      case 'bounce': sfx.bounce(e); break;
      case 'net': sfx.net(e); sfx.ooh(); break;
      case 'whiff': sfx.handleEvents([e], state); if (state.players[e.by] && state.players[e.by].isHuman) popAtPlayer(e.by, '挥空', 'wide', ''); break;
      case 'call': {
        sfx.handleEvents([e], state);
        const map = { OUT: ['OUT', 'call'], FAULT: ['FAULT', 'call'], 'DOUBLE FAULT': ['双误', 'call'], LET: ['LET', 'let'] };
        const m = map[e.text]; if (m) popCenter(m[0], m[1], '', 0.3);
        break;
      }
      case 'point': {
        lastPointWinner = e.winner; hud.showKeyHelp(false); sfx.applause(e.winner === humanIdx ? 1 : 0.65);
        if (e.shots >= 9) sfx.applause(0.8);
        refreshBoards();
        break;
      }
      case 'score': {
        sfx.handleEvents([e], state);
        if (e.setWon) hud.banner(`${names[lastPointWinner]} 拿下一盘`, state.match.sets.map((s) => s.join('-')).join('  '), 'set');
        else if (e.gameWon) hud.banner(`${names[lastPointWinner]} 赢下本局`, `${state.match.games[0]} - ${state.match.games[1]}`);
        refreshBoards();
        break;
      }
      case 'big': {
        if (e.kind === 'ace') { popCenter('ACE', 'ace', '', 0.34); sfx.applause(1); slow.t = 1.0; }
        else if (e.kind === 'winner') { popCenter('好球!', 'big', '', 0.34); sfx.applause(0.9); slow.t = 1.0; }
        else if (e.kind === 'longrally') popCenter('精彩回合!', 'good', '', 0.42);
        else if (e.kind === 'break') hud.banner('破发成功!', '', '');
        else if (e.kind === 'match') { hud.banner('比赛结束', `${names[state.match.winner != null ? state.match.winner : lastPointWinner]} 获胜`, 'match'); sfx.applause(1); sfx.applause(1); }
        break;
      }
      case 'phase': refreshBoards(); break;
      default: break;
    }
  }
}

// first person: which side of the body the ball is coming to
let cueKey = '';
function sideCue(state) {
  const el = $('#sideCue'); if (!el) return; const p = state.players[humanIdx], pl = stage.fp && !sim.paused ? p.plan : null, t = pl ? pl.tContact - state.time : 9;
  const on = pl && t < 1.3 && t > -0.1 && p.anim.name !== 'swing', right = on && (pl.side === 'fh') === (p.hand === 'R'), key = on ? (pl.kind === 'smash' ? 'up' : `${pl.side}${right ? 'R' : 'L'}`) : '';
  if (key === cueKey) return; cueKey = key; el.className = on ? `on ${pl.kind === 'smash' ? 'up smash' : `${right ? 'right' : 'left'} ${pl.side}`}` : ''; if (on) el.textContent = pl.kind === 'smash' ? '高压' : pl.side === 'fh' ? '正手' : '反手';
}

// ------------------------------------------------------------------ pause / end UI
function syncPause() {
  const p = !!(sim && sim.paused);
  if (p === lastPaused) return;
  lastPaused = p;
  if (mode === 'playing') dom.pause.classList.toggle('hidden', !p);
}
function setPaused(v) { if (sim && mode === 'playing') { sim.pause(v); syncPause(); } }

function showEnd() {
  mode = 'ended';
  dom.hud.classList.add('hidden');
  renderEnd(dom.end, { state: sim.state, humanIdx, names, onAgain: () => startMatch(matchSettings), onMenu: toMenu });
  dom.end.classList.remove('hidden');
}

// ------------------------------------------------------------------ loop
let slowT = 0;
let last = performance.now(), fAvg = 16.7, fMax = 0, fCount = 0, perfOn = Q.get('perf') === '1';
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
function frame(now) {
  requestAnimationFrame(frame);
  const raw = Math.min(0.1, (now - last) / 1000); last = now;
  const dt = Math.min(raw, 1 / 20);
  fAvg += (raw * 1000 - fAvg) * 0.05; fMax = Math.max(fMax * 0.99, raw * 1000);
  if (mode === 'playing' || mode === 'ended') {
    syncPause();
    let events = null;
    if (!sim.paused) {
      let scale = 1;
      if (slow.t > 0) { slow.t -= dt; const k = clamp(slow.t / 0.8, 0, 1); scale = 1 - 0.62 * k * k * (3 - 2 * k); }
      sim.step(dt * scale);
      events = sim.drainEvents();
    }
    const state = sim.state;
    if (events && events.length) dispatch(events, state);
    if (remote && events && events.some((e) => e.type === 'hit' && e.by === humanIdx && !e.serve)) keepRhythm(sim, humanIdx);
    if (remote) { try { remote.notify(events || [], state); } catch (e) { /* phone link problems must not stop the game */ } }
    stage.update(sim.paused ? 0 : dt, state, humanIdx);
    if (mode === 'playing') {
      hud.update(state, humanIdx); sideCue(state);
      if (kbHandle && kbHandle.holding) hud.setPower(kbHandle.power ? kbHandle.power() : 0, kbHandle.holding());
      if (state.match.phase === 'match-over') { endTimer += dt; if (endTimer > 3.4) showEnd(); }
    }
  } else if (mode === 'menu') {
    stage.update(dt, null, 0);
  }
  stage.render();
  // slow computer: give up resolution first, then the soft shadows, never the speed of the game
  if (raw < 0.1 && document.visibilityState === 'visible') { slowT = fAvg > 24 ? slowT + raw : Math.max(0, slowT - raw); if (slowT > 2.5) { slowT = 0; const r = stage.renderer, pr = r.getPixelRatio(); if (pr > 0.8) { r.setPixelRatio(Math.max(0.75, pr * 0.75)); onResize(); } else if (r.shadowMap.enabled && stage.sun.castShadow) stage.sun.castShadow = false; } }
  if (perfOn && ++fCount % 20 === 0) { const i = stage.info(); dom.perf.textContent = `${fAvg.toFixed(1)}ms (max ${fMax.toFixed(0)})  calls ${i.calls}  tris ${(i.tris / 1000).toFixed(0)}k  geo ${i.geoms} tex ${i.tex}`; }
}

function onResize() { stage.resize(window.innerWidth, window.innerHeight); }

// ------------------------------------------------------------------ init
async function init() {
  onResize(); window.addEventListener('resize', onResize);
  await loadMods();
  looks = (mods.DEFAULT_LOOKS && mods.DEFAULT_LOOKS.length ? mods.DEFAULT_LOOKS : PLACEHOLDER_LOOKS);
  S.look0 = Math.min(S.look0, looks.length - 1); S.look1 = Math.min(S.look1, looks.length - 1);
  if (S.look0 === S.look1 && looks.length > 1) S.look1 = (S.look0 + 1) % looks.length;
  hud = createHud(dom.hud);
  hud.onPause = () => setPaused(!(sim && sim.paused));
  hud.onSound = () => { S.sound = !S.sound; sfx.setMuted(!S.sound); hud.setSoundIcon(S.sound); saveSettings(S); menu && menu.settings && (menu.settings.sound = S.sound); };
  if (mods.KEYBOARD_HELP) { hud.setKeyHelp(mods.KEYBOARD_HELP); }
  let previewTimer = 0;
  menu = createMenu(dom.menu, {
    settings: S, looks,
    onChange: (s, key) => {
      saveSettings(s);
      if (key === 'light') stage.setLight(S.light === 'night');
      if (key === 'surface') { clearTimeout(previewTimer); previewTimer = setTimeout(() => stage.setSurface(S.surface), 60); }
      else if (key === 'look0' || key === 'look1') { stage.setCharacters(charFactory, [looks[S.look0] || looks[0], looks[S.look1] || looks[1] || looks[0]]); }
      else if (key === 'control') { menu.showPhone(S.control === 'phone'); if (S.control === 'phone') ensureHost(); else closeHost(); }
      else if (key === 'offset' && remote) remote.setTimingOffset(S.offset);
      else if (key === 'aimMode' && remote) remote.aimMode = S.aimMode;
      else if (key === 'swingStyle' && remote) remote.style = S.swingStyle;
      else if (key === 'sound') { sfx.unlock(); sfx.setMuted(!S.sound); }
      else if (key === 'speech') sfx.speechOn = !!S.speech;
      else if (key === 'timing') stage.ball.showTiming = !!S.timing; else if (key === 'landing') stage.ball.showLanding = !!S.landing;
    },
    onStart: (s) => startMatch(s),
  });
  menu.setKeyHelp(mods.KEYBOARD_HELP || '空格/J 击球 · W/↑ 上网 · Esc 暂停');
  menu.showPhone(S.control === 'phone');
  if (S.control === 'phone') ensureHost();
  $('#pResume').onclick = () => setPaused(false);
  $('#pRestart').onclick = () => startMatch(matchSettings);
  $('#pMenu').onclick = toMenu;
  const unlock = () => sfx.unlock();
  window.addEventListener('pointerdown', unlock, { passive: true }); window.addEventListener('keydown', unlock);
  window.addEventListener('keydown', (e) => { if (mode === 'playing' && !e.repeat && /^(Space|Key[JKLIWP]|Arrow|Shift)/.test(e.code)) hud.showKeyHelp(false); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'playing' && sim && !sim.paused) setPaused(true); });
  window.addEventListener('keydown', (e) => { if (e.code === 'F3') { perfOn = !perfOn; dom.perf.classList.toggle('hidden', !perfOn); } });
  document.addEventListener('contextmenu', (e) => { if (mode === 'playing') e.preventDefault(); });
  dom.perf.classList.toggle('hidden', !perfOn);
  const ph = $('#pHelp'); if (ph && mods.KEYBOARD_HELP) ph.innerHTML = mods.KEYBOARD_HELP.map((h) => (typeof h === 'string' ? h : `<div><kbd>${h.keys || ''}</kbd> ${h.text || ''}</div>`)).join('');

  stage.idleState = idleState();
  refreshPreview(true); await stage.loaded();
  dom.loading.classList.add('hidden');
  mode = 'menu';
  requestAnimationFrame(frame);
  window.__arcade = {
    get sim() { return sim; }, stage, renderer: stage.renderer, get hud() { return hud; }, get menu() { return menu; }, sfx, settings: S, mods, startMatch, toMenu, setPaused,
    info: () => stage.info(), get mode() { return mode; }, dispatch, slow, get kb() { return kbHandle; },
  };
  if (Q.get('autostart') === '1') startMatch(S);
}
init().catch((e) => { console.error(e); dom.loading.innerHTML = `<b>启动失败</b><small>${(e && e.message) || e}</small>`; });
