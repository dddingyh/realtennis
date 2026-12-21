// Racket pose lab (host page): shows in real time what the phone-as-racket reports.
//   racket.html            real phone over WebRTC          racket.html?local=1   BroadcastChannel (phone page: controller.html?room=..&local=1[&sim=1])
// The phone streams {t:'pose'} (its recognizer's own fused orientation, ~60 Hz) and {t:'swingdbg'} for each detected swing.
import { createRemoteHost, drawQR } from '../../../src/net/host.js';
import { ARCADE } from '../controller/arcade_gesture.js';
import { PoseTrack, SHOT_CN, SIDE_CN, SHOT_COLOR, headingOf, pitchDeg, faceDeg, DEG } from './racketmath.js';
import { AccuracyTest, STEPS, SHOTS, labelOf } from './accuracy.js';
import { createScene } from './scene.js';
import { drawOmega, drawVertical, drawLink } from './charts.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const LOCAL = params.get('local') === '1';
const now = () => performance.now();

const track = new PoseTrack();
const swings = [];            // {t (host timeline), shot, side, ..., row, path}
const tosses = [];            // {t}
const linkHist = [];          // {t, fps, age}
const counters = { swings: 0, topspin: 0, flat: 0, slice: 0, lob: 0, fh: 0, bh: 0, unsure: 0, tosses: 0, recenters: 0, delaySum: 0, swingMsgs: 0 };
const test = new AccuracyTest({ rounds: 2 });
let host = null, connected = false, lastPoseAt = -1e9, lastQrUrl = '', lastStatus = null;

// ------------------------------------------------------------------ small helpers
function toast(msg, ms = 1800) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, ms); }
const fmt = (x, d = 0) => (Number.isFinite(x) ? x.toFixed(d) : '—');
function hostTime(m, arrive) {                 // phone timestamp -> host timeline
  const off = host && host.offsetMs;
  if (Number.isFinite(off) && Number.isFinite(m.ts)) { const t = m.ts - off; if (t <= arrive + 50 && arrive - t < 2500) return t; }
  return arrive - (m.ageMs || 0);
}

// ------------------------------------------------------------------ connection
function setPill(cls, text) { $('pill').className = 'pill ' + cls; $('pill-text').textContent = text; }
function onStatus(st) {
  lastStatus = st;
  const was = connected; connected = st.state === 'connected';
  const map = { starting: ['', '启动中…'], waiting: ['warn', '等待手机扫码'], pairing: ['warn', '正在配对…'], connected: ['ok', '手机已连接'], stale: ['bad', '手机无响应'], error: ['bad', st.message || '连接出错'] };
  const [cls, txt] = map[st.state] || ['', st.state]; setPill(cls, txt + (connected && st.rttMs != null ? ` · ${st.rttMs} ms` : ''));
  if (st.roomCode) { $('room').textContent = st.roomCode; $('room2').textContent = st.roomCode; $('room-chip').hidden = false; }
  if (st.controllerUrl && st.controllerUrl !== lastQrUrl) {
    lastQrUrl = st.controllerUrl; $('conn-url').textContent = st.controllerUrl;
    drawQR($('qr'), st.controllerUrl, 4, { quiet: 2 }).catch(() => { $('conn-hint').textContent = '二维码生成失败，请在手机上手动输入房间号。'; });
    const sim = $('sim-link'); if (LOCAL) { sim.hidden = false; sim.href = st.controllerUrl + '&sim=1'; }
  }
  if (connected) { host.send({ t: 'mode', pose: true }); if (!was) $('conn-card').classList.add('compact'); }
  else $('conn-card').classList.remove('compact');
  $('s-rtt').textContent = st.rttMs != null ? st.rttMs + ' ms' : '— ms';
}

function onMessage(m) {
  const t = now();
  switch (m.t) {
    case 'hello': host.send({ t: 'mode', pose: true }); break;
    case 'pose': onPose(m, t); break;
    case 'swingdbg': onSwingDbg(m, t); break;
    case 'swing': counters.swingMsgs++; break;                 // the message the game itself would receive (works with pose streaming off)
    case 'btn':
      if (m.id === 'toss') { tosses.push({ t: t - (m.ageMs || 0) }); counters.tosses++; renderCounters(); }
      else if (m.id === 'recenter') { counters.recenters++; track.items.length = 0; toast('手机端已重置方向'); }
      break;
    default: break;
  }
}
function onPose(m, arrive) { lastPoseAt = arrive; track.add(m, hostTime(m, arrive), arrive); }

// ------------------------------------------------------------------ swings
function onSwingDbg(m, arrive) {
  const tc = hostTime(m, arrive);
  const s = { ...m, t: tc, arrive, row: swings.length % 2 };
  swings.push(s); if (swings.length > 60) swings.shift();
  counters.swings++; if (counters[m.shot] !== undefined) counters[m.shot]++; if (counters[m.side] !== undefined) counters[m.side]++;
  if (m.unsure) counters.unsure++; counters.delaySum += m.emitDelayMs || 0;
  renderCounters(); addLogRow(s);
  const rec = test.onSwing(m, arrive); if (rec) renderTest();
  // freeze the racket path once the follow-through has arrived
  setTimeout(() => { s.path = track.slice(tc - 800, tc + 350).slice(); showGhost(s); }, 380);
}
function showGhost(s) { if (s.path && s.path.length > 2 && scene) scene.setGhost(s.path, SHOT_COLOR[s.shot] || '#ffffff', s.t); }
function addLogRow(s) {
  const tb = $('log-body'), tr = document.createElement('tr'), d = new Date();
  const hh = (n) => String(n).padStart(2, '0');
  tr.innerHTML = `<td>${hh(d.getHours())}:${hh(d.getMinutes())}:${hh(d.getSeconds())}</td>
    <td><span class="chip" style="background:${SHOT_COLOR[s.shot] || '#ccc'}">${SHOT_CN[s.shot] || s.shot}</span></td>
    <td>${SIDE_CN[s.side] || '—'}</td><td>${Math.round(s.power * 100)}</td><td>${s.conf.toFixed(2)}</td><td>${Math.round(s.speedDps)}</td>
    <td>${fmt(s.rise, 1)}</td><td>${fmt(s.face, 0)}</td><td>${fmt(s.emitDelayMs, 0)}</td><td class="unsure">${s.unsure ? '不确定' : ''}</td>`;
  tr.addEventListener('click', () => showGhost(s));
  tb.insertBefore(tr, tb.firstChild); while (tb.children.length > 60) tb.removeChild(tb.lastChild);
}
function renderCounters() {
  const c = counters, avg = c.swings ? c.delaySum / c.swings : null;
  const items = [['挥拍', c.swings], ['上旋', c.topspin], ['平击', c.flat], ['切削', c.slice], ['挑高', c.lob], ['正手 / 反手', `${c.fh} / ${c.bh}`], ['抛球（抬手）', c.tosses], ['“不确定”', c.unsure], ['平均出报延迟', avg === null ? '—' : fmt(avg, 0) + ' ms']];
  $('counters').innerHTML = items.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
}

// ------------------------------------------------------------------ accuracy test
function renderTest() {
  const st = test.step, p = $('prompt');
  p.className = 'prompt' + (test.running ? ' run' : test.finished ? ' done' : '');
  if (test.running) {
    $('prompt-main').textContent = `请做一次：${st.label}`;
    $('prompt-sub').textContent = `${st.hint}　（第 ${test.round}/${test.rounds} 轮，${test.index + 1}/${test.total}）`;
  } else if (test.finished) { $('prompt-main').textContent = '测试完成'; $('prompt-sub').textContent = '下面是混淆表；点“复制结果 JSON”发给我们'; }
  else { $('prompt-main').textContent = '点“开始测试”，然后按提示挥拍'; $('prompt-sub').textContent = test.items.length ? '已停止' : ''; }
  $('prog-bar').style.width = (100 * test.items.length / test.total) + '%';
  $('acc-start').textContent = test.running ? '重新开始' : '开始测试';
  if (!test.items.length) { $('acc-tables').innerHTML = ''; return; }
  const c = test.confusion(), sm = test.summary();
  const pc = (v) => (v === null ? '—' : Math.round(v * 100) + '%');
  let h = `<div class="tabtitle">球路（行 = 你被要求做的，列 = 识别出的）　正确率 <b>${pc(sm.shotAcc)}</b>（${sm.shotOk}/${sm.shotN}）</div><table><tr><th></th>${SHOTS.map((s) => `<th>${SHOT_CN[s]}</th>`).join('')}<th>漏检</th></tr>`;
  for (const r of SHOTS) h += `<tr><td class="k">${SHOT_CN[r]}</td>${SHOTS.map((s) => `<td class="${s === r && c.shots[r][s] ? 'hit' : ''}">${c.shots[r][s]}</td>`).join('')}<td class="${c.shots[r].none ? 'bad' : ''}">${c.shots[r].none}</td></tr>`;
  h += `</table><div class="tabtitle">正手 / 反手　正确率 <b>${pc(sm.sideAcc)}</b>（${sm.sideOk}/${sm.sideN}）</div><table><tr><th></th><th>识别正手</th><th>识别反手</th><th>漏检</th></tr>`;
  for (const r of ['fh', 'bh']) h += `<tr><td class="k">${SIDE_CN[r]}</td><td class="${r === 'fh' && c.sides[r].fh ? 'hit' : ''}">${c.sides[r].fh}</td><td class="${r === 'bh' && c.sides[r].bh ? 'hit' : ''}">${c.sides[r].bh}</td><td class="${c.sides[r].none ? 'bad' : ''}">${c.sides[r].none}</td></tr>`;
  $('acc-tables').innerHTML = h + '</table>';
}
function testJson() {
  const avgDelay = counters.swings ? counters.delaySum / counters.swings : null;
  return test.toJSON({ ua: navigator.userAgent.slice(0, 160), local: LOCAL, rttMs: lastStatus && lastStatus.rttMs, poseCount: track.count, poseFps: track.fps, poseAgeMs: track.ageEma, avgEmitDelayMs: avgDelay, tosses: counters.tosses,
    thresholds: { startDps: ARCADE.startDps, minPeakDps: ARCADE.minPeakDps } });
}
async function copyJson() {
  const text = JSON.stringify(testJson(), null, 1);
  try { await navigator.clipboard.writeText(text); $('acc-copy-msg').textContent = '已复制到剪贴板'; }
  catch (e) {
    const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;left:-999px'; document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (e2) { /* */ } ta.remove();
    $('acc-copy-msg').textContent = ok ? '已复制到剪贴板' : '复制失败：请在控制台用 __lab.testJson() 取出';
  }
  toast($('acc-copy-msg').textContent);
}

// ------------------------------------------------------------------ UI wiring + frame loop
let scene = null;
function bind() {
  document.querySelectorAll('#cams button').forEach((b) => b.addEventListener('click', () => { if (scene) scene.setPreset(b.dataset.cam); document.querySelectorAll('#cams button').forEach((x) => x.classList.toggle('on', x === b)); }));
  const recenter = () => { if (track.recenter()) { track.items.length = 0; if (scene) scene.clearGhost(); toast('方向已重置：手机当前朝向 = 正前方'); } else toast('还没有收到姿态数据'); };
  $('btn-recenter').addEventListener('click', recenter);
  window.addEventListener('keydown', (e) => { if (e.key === 'r' || e.key === 'R') recenter(); else if (e.key === '1') $('cams').children[0].click(); else if (e.key === '2') $('cams').children[1].click(); else if (e.key === '3') $('cams').children[2].click(); });
  $('btn-clear').addEventListener('click', () => { track.items.length = 0; swings.length = 0; tosses.length = 0; $('log-body').innerHTML = ''; if (scene) scene.clearGhost(); });
  $('btn-conn').addEventListener('click', () => $('conn-card').classList.toggle('compact'));
  $('acc-start').addEventListener('click', () => { test.start(now(), Number($('acc-rounds').value)); renderTest(); });
  $('acc-skip').addEventListener('click', () => { test.skip(now()); renderTest(); });
  $('acc-stop').addEventListener('click', () => { test.stop(); renderTest(); });
  $('acc-copy').addEventListener('click', copyJson);
  window.addEventListener('resize', () => scene && scene.resize());
}

let lastFrame = now(), lastHist = 0;
function frame() {
  const t = now(), dt = Math.min(100, t - lastFrame); lastFrame = t;
  const last = track.last, live = t - lastPoseAt < 1500;
  const tn = t - (track.ageEma || 0);                       // "now" on the pose timeline
  if (scene) scene.update(track, tn, dt);
  test.tick(t) && renderTest();
  if (t - lastHist > 100) {
    lastHist = t; linkHist.push({ t: tn, fps: live ? track.fps : 0, age: live ? track.lastAge || 0 : 0 }); while (linkHist.length && tn - linkHist[0].t > 3500) linkHist.shift();
    $('s-fps').textContent = (live ? track.fps : 0) + ' /s'; $('s-age').textContent = track.ageEma === null ? '— ms' : fmt(track.ageEma, 0) + ' ms'; $('s-n').textContent = track.count;
    if (last) {
      const h = headingOf(last.q);
      $('h-yaw').textContent = h === null ? '—' : fmt(h / DEG, 0) + '°'; $('h-pitch').textContent = fmt(pitchDeg(last.q), 0) + '°'; $('h-face').textContent = fmt(faceDeg(last.q), 0) + '°';
      $('h-w').textContent = fmt(last.wmag, 0) + ' °/s'; $('h-v').textContent = fmt(last.headSpeed, 1) + ' m/s';
    }
    const nd = $('no-data'); nd.hidden = live;
    if (!live) $('no-data-msg').firstChild.textContent = connected ? (track.count ? '姿态数据中断' : '手机已连接，等待姿态数据…') : '等待手机连接…';
  }
  const items = track.slice(tn - 3100, tn + 50);
  const opts = { swings, tosses, startDps: ARCADE.startDps, minPeakDps: ARCADE.minPeakDps };
  drawOmega($('ch-w'), items, tn, opts); drawVertical($('ch-v'), items, tn, opts); drawLink($('ch-l'), linkHist, tn);
  requestAnimationFrame(frame);
}

function init() {
  bind(); renderCounters(); renderTest();
  scene = createScene($('gl'), { hand: track.hand });
  if (!scene) { $('no-data-msg').textContent = '此浏览器无法创建 WebGL，3D 视图不可用（曲线和记录仍可用）'; }
  const controllerBase = new URL('controller.html', location.href).href;
  host = createRemoteHost({ controllerBase, local: LOCAL, onMessage, onStatus });
  window.addEventListener('pagehide', () => { try { host.send({ t: 'mode', pose: false }); host.close(); } catch (e) { /* */ } });
  window.__lab = { host, track, swings, tosses, counters, test, get scene() { return scene; }, testJson, get connected() { return connected; }, linkHist };
  requestAnimationFrame(frame);
}
init();
