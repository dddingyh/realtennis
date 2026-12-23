// The way a player comes in: open the page, look at the menu, click start. Looks at the PICTURE, not only at the state. Run: node tests/menu_e2e.mjs [base url]
// (all other browser tests skip the menu with ?autostart=1, which once hid a completely empty picture)
import { spawn } from 'node:child_process'; import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
let base = process.argv[2], srv = null; if (!base) { const port = 8700 + Math.floor(Math.random() * 90); base = `http://127.0.0.1:${port}`; srv = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: new URL('..', import.meta.url).pathname, stdio: 'ignore' }); await new Promise((r) => setTimeout(r, 700)); }
const proxy = /^https/.test(base) && process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY } } : {}, b = await chromium.launch(proxy); let bad = 0; const check = (n, c, d = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${d}`); if (!c) bad++; };
/** how much there is to see right of the menu: number of clearly different colours in a screenshot */
const colours = async (p) => { const s = (await p.screenshot({ type: 'jpeg', quality: 80 })).toString('base64'); return p.evaluate(async (d) => { const i = new Image(); i.src = `data:image/jpeg;base64,${d}`; await i.decode(); const c = document.createElement('canvas'); c.width = 160; c.height = 90; const g = c.getContext('2d'); g.drawImage(i, 0, 0, 160, 90); const q = g.getImageData(75, 20, 80, 65).data, S = new Set(); for (let k = 0; k < q.length; k += 4) S.add(`${q[k] >> 4},${q[k + 1] >> 4},${q[k + 2] >> 4}`); return S.size; }, s); };
try {
  for (const [name, url, start, menu] of [['first person, phone', 'first-person/?local=1', '#mStart', '#pMenu'], ['first person, mouse', 'first-person/?control=mouse', '#mStart', '#pMenu'], ['broadcast', 'cartoon/', 'button:has-text("开始比赛")', null]]) {
    const p = await (await b.newContext({ viewport: { width: 960, height: 540 } })).newPage(), errs = []; p.on('pageerror', (e) => errs.push('' + e)); p.on('console', (m) => { if (m.type() === 'error' && !/peerjs|WebSocket|ERR_/i.test(m.text())) errs.push(m.text().slice(0, 120)); });
    await p.goto(`${base}/${url}`); await p.waitForSelector(`${start} >> visible=true`, { timeout: 30000 }); await p.waitForFunction((s) => { const e = s.startsWith('#') ? document.querySelector(s) : [...document.querySelectorAll('button')].find((x) => x.textContent.includes('开始比赛')); return e && !e.disabled; }, start, { timeout: 30000 });
    if (menu) { await p.waitForTimeout(1500); const m = await colours(p); check(`${name}: the court is visible behind the menu`, m > 40, `${m} colours`); }
    await p.click(start); await p.waitForTimeout(2500); const g = await colours(p); check(`${name}: the court is visible after clicking start`, g > 40, `${g} colours`);
    if (menu) { await p.keyboard.press('Escape'); await p.waitForTimeout(600); await p.click(menu); await p.waitForTimeout(800); await p.click(start); await p.waitForTimeout(2000); const a = await colours(p); check(`${name}: and after going back to the menu and starting again`, a > 40, `${a} colours`); }
    check(`${name}: no errors`, !errs.length, errs.slice(0, 3).join(' | ')); await p.close();
  }
} finally { await b.close(); if (srv) srv.kill(); }
console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); process.exit(bad ? 1 : 0);
