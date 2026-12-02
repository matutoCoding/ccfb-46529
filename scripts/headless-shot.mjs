// 无头浏览器验证工具：
//   node scripts/headless-shot.mjs shot <hash路径> <输出png> [宽] [高] [虚拟时间ms]
//   node scripts/headless-shot.mjs dom  <hash路径> [虚拟时间ms]   # 输出 DOM（用于自检页断言）
// 自动查找 Chrome / Edge，启用 SwiftShader 软件 WebGL。
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const CANDIDATES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
];
const browser = CANDIDATES.find((p) => existsSync(p));
if (!browser) {
  console.error('未找到 Chrome/Edge');
  process.exit(2);
}

const BASE = process.env.SHOT_BASE ?? 'http://127.0.0.1:4173/';
const [mode, hashPath, out, w = '1600', h = '1000', budget = '12000'] = process.argv.slice(2);
const url = BASE + '#' + hashPath.replace(/^#/, '');

const commonArgs = [
  '--headless=new',
  '--no-sandbox',
  '--disable-gpu-sandbox',
  '--enable-unsafe-swiftshader',
  '--use-angle=swiftshader',
  '--ignore-gpu-blocklist',
  '--hide-scrollbars',
  '--force-device-scale-factor=1',
  `--window-size=${w},${h}`,
  `--virtual-time-budget=${budget}`,
  '--user-data-dir=' + (process.env.TEMP ?? '/tmp') + '/shaying-headless-profile',
];

if (mode === 'shot') {
  if (!out) { console.error('缺少输出路径'); process.exit(2); }
  const args = [...commonArgs, `--screenshot=${out}`, url];
  const r = spawnSync(browser, args, { stdio: 'inherit' });
  process.exit(r.status ?? 0);
} else if (mode === 'dom') {
  const args = [...commonArgs, '--dump-dom', url];
  const r = spawnSync(browser, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  process.stdout.write(r.stdout ?? '');
  process.exit(r.status ?? 0);
} else {
  console.error('用法: headless-shot.mjs shot|dom ...');
  process.exit(2);
}
