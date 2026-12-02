// 基于 CDP 的无头验证（Node 22 内置 WebSocket/fetch）：
//   node scripts/cdp.mjs selftest
//   node scripts/cdp.mjs shot <hash> <out.png> [width] [height] [waitMs]
//   node scripts/cdp.mjs eval  <hash> <js表达式>
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const CHROME_CANDIDATES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
];
const BROWSER = CHROME_CANDIDATES.find((p) => existsSync(p));
const BASE = process.env.SHOT_BASE ?? 'http://127.0.0.1:4173/';
const PORT = 9333;
const PROFILE = process.env.TEMP + '/shaying-cdp-profile-' + process.pid;

const [cmd, arg1, arg2, arg3, arg4, arg5] = process.argv.slice(2);

function log(...a) { console.log('[cdp]', ...a); }

async function waitForDevTools(retries = 40) {
  for (let i = 0; i < retries; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (r.ok) return await r.json();
    } catch { /* not ready */ }
    await sleep(500);
  }
  throw new Error('Chrome DevTools 端口未就绪');
}

async function newTarget(url) {
  const u = `http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(url)}`;
  let r = await fetch(u, { method: 'PUT' });
  if (!r.ok) r = await fetch(u);
  if (!r.ok) throw new Error('创建目标失败 ' + r.status);
  return r.json();
}

function connectWs(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let id = 0;
  const pending = new Map();
  const events = [];
  const ready = new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve);
    ws.addEventListener('error', reject);
  });
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
    } else if (msg.method) {
      events.push(msg);
    }
  });
  async function send(method, params = {}) {
    await ready;
    const mid = ++id;
    const p = new Promise((resolve, reject) => pending.set(mid, { resolve, reject }));
    ws.send(JSON.stringify({ id: mid, method, params }));
    return p;
  }
  function waitEvent(method, timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      const found = events.find((e) => e.method === method);
      if (found) return resolve(found.params);
      const t = setTimeout(() => reject(new Error('等待事件超时: ' + method)), timeoutMs);
      const handler = (ev) => {
        const msg = JSON.parse(ev.data);
        if (msg.method === method) { clearTimeout(t); ws.removeEventListener('message', handler); resolve(msg.params); }
      };
      ws.addEventListener('message', handler);
    });
  }
  function close() { try { ws.close(); } catch { /* ignore */ } }
  return { send, close, waitEvent };
}

async function evaluate(cdp, expression) {
  const r = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error('JS 异常: ' + JSON.stringify(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text));
  return r.result.value;
}

async function main() {
  if (!BROWSER) throw new Error('未找到 Chrome/Edge');
  mkdirSync('test/shots', { recursive: true });
  const chrome = spawn(BROWSER, [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu-sandbox',
    '--enable-unsafe-swiftshader',
    '--use-angle=swiftshader',
    '--ignore-gpu-blocklist',
    '--hide-scrollbars',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${PROFILE}`,
    '--window-size=1600,1000',
    'about:blank',
  ], { stdio: 'ignore' });
  chrome.on('exit', (code) => log('browser exited', code));

  try {
    await waitForDevTools();
    const hashPath = cmd === 'selftest' ? '/selftest' : (arg1 ?? '/');
    const url = BASE + '#' + hashPath.replace(/^#/, '');
    const target = await newTarget(url);
    const cdp = connectWs(target.webSocketDebuggerUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    const width = cmd === 'shot' ? parseInt(arg3 ?? '1600', 10) : 1600;
    const height = cmd === 'shot' ? parseInt(arg4 ?? '1000', 10) : 1000;
    await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Page.navigate', { url });
    try { await cdp.waitEvent('Page.loadEventFired', 15000); } catch { /* SPA hash 不触发也无妨 */ }

    if (cmd === 'selftest') {
      let result = null;
      for (let i = 0; i < 40; i++) {
        await sleep(500);
        result = await evaluate(cdp, 'window.__SELFTEST__ ? JSON.stringify(window.__SELFTEST__) : null');
        if (result) break;
      }
      if (!result) {
        console.log('SELFTEST_RESULT=TIMEOUT');
        process.exitCode = 1;
      } else {
        const r = JSON.parse(result);
        console.log(`SELFTEST ${r.passed}/${r.total} ${r.allPass ? 'PASS' : 'FAIL'}`);
        for (const c of r.results) {
          if (!c.ok) console.log('FAIL:', c.name, '::', c.detail);
        }
        process.exitCode = r.allPass ? 0 : 1;
      }
    } else if (cmd === 'eval') {
      const expr = arg2 ?? 'document.title';
      await sleep(parseInt(arg4 ?? '2500', 10));
      const v = await evaluate(cdp, expr);
      console.log(JSON.stringify(v));
    } else if (cmd === 'shot') {
      const out = arg2 ?? 'test/shots/shot.png';
      const waitMs = parseInt(arg5 ?? '3500', 10);
      await sleep(waitMs);
      // 报告页面关键状态，便于排查
      const diag = await evaluate(cdp, `JSON.stringify({
        title: document.title,
        hasCanvas: !!document.querySelector('canvas'),
        canvasW: document.querySelector('canvas')?.width ?? 0,
        fallback: !!document.querySelector('.preview-fallback'),
        view: document.querySelector('#view')?.children?.length ?? 0,
        bodyText: document.body.innerText.slice(0, 200)
      })`);
      log('diag', diag);
      const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(out, Buffer.from(shot.data, 'base64'));
      log('saved', out);
    }
    cdp.close();
  } finally {
    // 杀掉整个 Chrome 进程树（Windows 下 chrome.kill 只杀启动进程，子进程会残留占用端口）
    try {
      if (process.platform === 'win32') {
        spawnSync('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], { stdio: 'ignore' });
      } else {
        chrome.kill('SIGKILL');
      }
    } catch { /* ignore */ }
    await sleep(300);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
