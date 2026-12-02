// ============================================================================
// 验收自检：把 Vitest 里的关键断言在浏览器真实环境再跑一遍，
// 包括八个客户方案、光学连续性/单调性、报价、模板生成、WebGL2 与 IndexedDB。
// 自检页与 headless 截图脚本都使用这里的结果。
// ============================================================================

import type { Scheme } from './types';
import { buildSeedSchemes, CUSTOMER_SEEDS } from './seed';
import { computeOptics, continuityReport } from './optics';
import { buildQuote } from './pricing';
import { parseSvgToZones } from './svgImport';
import { BUILTIN_PATTERNS } from './patterns';
import { pathAreaUserUnits } from './pathGeometry';
import { buildTemplateSvg, buildCraftCsv } from './templates';
import { store } from '../ui/store';

export interface CheckResult {
  name: string;
  ok: boolean;
  detail: string;
}

function findZone(s: Scheme, sourceIdPrefix: string) {
  return s.design.zones.find((z) => (z.sourceId ?? '').startsWith(sourceIdPrefix));
}

export function runSelfChecks(): CheckResult[] {
  const results: CheckResult[] = [];
  const add = (name: string, ok: boolean, detail = '') => results.push({ name, ok, detail });

  // 1) 三种工艺整数目数扫描的连续性与单调性
  for (const p of ['deep', 'light', 'gradient'] as const) {
    const r = continuityReport(p, 0.6, 20, 1200, 1);
    const ok = r.monotonicBlur && r.monotonicClarity && r.maxBlurJump < 1.0 && Number.isFinite(r.maxBlurJump);
    add(
      `光学连续模型 · ${p === 'deep' ? '深雕' : p === 'light' ? '浅砂' : '渐变'}（20~1200 目逐目）`,
      ok,
      `采样 ${r.samples} 点；单调=${r.monotonicBlur && r.monotonicClarity}；相邻目数最大 σ 跳变 ${r.maxBlurJump.toFixed(3)}px / 雾度 ${r.maxHazeJump.toFixed(4)} / 清晰度 ${r.maxClarityJump.toFixed(4)}`,
    );
  }

  // 2) 关键锚点排序：粗砂深雕 > 中砂浅砂 > 细砂浅砂
  const coarse = computeOptics({ mesh: 60, depth: 0.9, process: 'deep' });
  const mid = computeOptics({ mesh: 240, depth: 0.5, process: 'light' });
  const fine = computeOptics({ mesh: 1000, depth: 0.5, process: 'light' });
  add(
    '目数-模糊方向合理性（60目深雕 > 240目浅砂 > 1000目浅砂）',
    coarse.blurSigmaPx > mid.blurSigmaPx && mid.blurSigmaPx > fine.blurSigmaPx &&
      coarse.haze > mid.haze && mid.clarity < fine.clarity,
    `σ=${coarse.blurSigmaPx.toFixed(1)} / ${mid.blurSigmaPx.toFixed(1)} / ${fine.blurSigmaPx.toFixed(1)} px；清晰度 ${coarse.clarity.toFixed(2)} / ${mid.clarity.toFixed(2)} / ${fine.clarity.toFixed(2)}`,
  );

  // 3) 圆形路径面积数值正确性（r=100 的圆面积 ≈ π·100²）
  const circleD = 'M 0 -100 A 100 100 0 1 0 0 100 A 100 100 0 1 0 0 -100 Z';
  const area = pathAreaUserUnits(circleD);
  add('SVG 路径展平面积（圆 r=100 → ≈31416）', Math.abs(area - Math.PI * 10000) / (Math.PI * 10000) < 0.01, `计算面积 ${area.toFixed(0)}`);

  // 4) 内置图案解析
  const parsed = parseSvgToZones(BUILTIN_PATTERNS[0].svg);
  add('内置牡丹 SVG 解析为多分区', parsed.zones.length >= 8, `提取 ${parsed.zones.length} 个分区`);

  // 5) 八个客户方案完整性 + 报价 + 模板
  const schemes = store.ready && store.schemes.length >= 8 ? store.schemes : buildSeedSchemes();
  const seedSchemes = buildSeedSchemes();
  add('八个客户测试方案齐备', CUSTOMER_SEEDS.length === 8 && seedSchemes.length === 8 && schemes.filter((s) => s.id.startsWith('c0')).length >= 8,
    `种子定义 ${CUSTOMER_SEEDS.length} 个；当前仓库 ${schemes.length} 个方案`);

  let allCustOk = true;
  const details: string[] = [];
  for (const seed of CUSTOMER_SEEDS) {
    const s = seedSchemes.find((x) => x.id === seed.id)!;
    const quote = buildQuote(s, store.rates);
    const zonesOk = s.design.zones.every((z) =>
      Number.isFinite(z.mesh) && z.mesh >= 20 && z.mesh <= 2000 && z.depth >= 0 && z.depth <= 1 &&
      Number.isFinite(computeOptics({ mesh: z.mesh, depth: z.depth, process: z.process }).blurSigmaPx));
    const quoteOk = quote.total > 0 && Number.isFinite(quote.total) && quote.glassAreaM2 > 0;
    const svg = buildTemplateSvg(s);
    const csv = buildCraftCsv(s, quote);
    const tplOk = svg.includes(s.code) && svg.includes('<svg') && csv.includes(s.code);
    if (!zonesOk || !quoteOk || !tplOk) {
      allCustOk = false;
      details.push(`${seed.id} 异常(zones=${s.design.zones.length}, total=${quote.total.toFixed(0)}, tpl=${tplOk})`);
    }
  }
  add('八客户：分区参数合法 / 报价为正 / 模板与 CSV 生成', allCustOk, allCustOk ? '8/8 全部通过' : details.join('；'));

  // 6) 客户场景-specific 验收锚点
  const c01 = seedSchemes.find((s) => s.id === 'c01')!;
  const c01Center = findZone(c01, 'pcenter');
  const c01Leaf = findZone(c01, 'pl');
  if (c01Center && c01Leaf) {
    const a = computeOptics({ mesh: c01Center.mesh, depth: c01Center.depth, process: c01Center.process });
    const b = computeOptics({ mesh: c01Leaf.mesh, depth: c01Leaf.depth, process: c01Leaf.process });
    add('客户1 花艺：60目深雕花芯比 240目浅砂叶片更模糊', a.blurSigmaPx > b.blurSigmaPx * 1.6,
      `花芯 σ=${a.blurSigmaPx.toFixed(1)}px/haze=${a.haze.toFixed(2)}；叶片 σ=${b.blurSigmaPx.toFixed(1)}px/haze=${b.haze.toFixed(2)}`);
  }

  const c04 = seedSchemes.find((s) => s.id === 'c04')!;
  const hui = findZone(c04, 'lat-hui');
  const frame = findZone(c04, 'lat-frame');
  if (hui && frame) {
    const a = computeOptics({ mesh: hui.mesh, depth: hui.depth, process: hui.process });
    const b = computeOptics({ mesh: frame.mesh, depth: frame.depth, process: frame.process });
    add('客户4 餐饮：60目回纹比 240目外框磨砂更重', a.haze > b.haze + 0.2, `haze ${a.haze.toFixed(2)} vs ${b.haze.toFixed(2)}`);
  }

  const c08 = seedSchemes.find((s) => s.id === 'c08')!;
  const mount = findZone(c08, 'geo-mount');
  const circle = findZone(c08, 'geo-circle');
  if (mount && circle) {
    const a = computeOptics({ mesh: mount.mesh, depth: mount.depth, process: mount.process });
    const b = computeOptics({ mesh: circle.mesh, depth: circle.depth, process: circle.process });
    add('客户8 健身：60目山形重磨砂 vs 600目圆环保持清晰', b.clarity > a.clarity + 0.35,
      `清晰度 圆环=${b.clarity.toFixed(2)} / 山形=${a.clarity.toFixed(2)}`);
  }

  const c05 = seedSchemes.find((s) => s.id === 'c05')!;
  const report300500 = continuityReport('light', 0.5, 300, 500, 1);
  add('客户5 医美：300~500 目细腻区间逐目平滑', report300500.maxBlurJump < 0.4 && report300500.monotonicBlur,
    `最大跳变 ${report300500.maxBlurJump.toFixed(3)}px`);

  // 7) 报价数值抽查（c01：两块 1200×2400×10 超白 = 5.76㎡ × 168×1.75）
  const q1 = buildQuote(c01, store.rates);
  const glassLine = q1.lines.find((l) => l.group === 'glass' && l.panelId === c01.panels[0].id);
  const expectGlassUnit = 168 * store.rates.ultraWhiteMultiplier;
  add('报价公式抽查（超白 10mm 单价 = 168×1.75 = 294 元/㎡）',
    !!glassLine && Math.abs(glassLine.unitPrice - expectGlassUnit) < 1e-6 && Math.abs(glassLine.amount - 1.2 * 2.4 * expectGlassUnit) < 0.01,
    glassLine ? `单价 ${glassLine.unitPrice}，金额 ${glassLine.amount.toFixed(2)}` : '缺玻璃行');

  // 8) WebGL2 可用
  let gl2 = false;
  try {
    const c = document.createElement('canvas');
    gl2 = !!(c.getContext('webgl2') || c.getContext('experimental-webgl2'));
  } catch { gl2 = false; }
  add('浏览器支持 WebGL2（预览渲染依赖）', gl2, gl2 ? 'WebGL2 上下文可用' : 'WebGL2 不可用');

  // 9) IndexedDB 持久化已加载（应用启动路径）
  add('IndexedDB 方案仓库已加载', store.ready && store.schemes.length >= 8, `已加载 ${store.schemes.length} 个方案（含种子）`);

  return results;
}
