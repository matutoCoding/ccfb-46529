// ============================================================================
// 交付物导出：
//  - 1:1 毫米 SVG 喷砂模板（给喷砂/刻字师傅，含分区工艺标注与拼版线）
//  - 工艺单 CSV / 可打印 HTML
//  - 报价单 HTML
//  - 方案 JSON 备份/交换
// ============================================================================

import type { PriceRates, Scheme, Zone } from './types';
import { layoutPanels, designToMmMatrix, zoneToMmMatrix } from './layout';
import { computeOptics, meshDescription } from './optics';
import { buildQuote, money, QuoteResult } from './pricing';

export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadText(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  downloadBlob(filename, new Blob([content], { type: mime }));
}

function matString(m: number[]): string {
  return `matrix(${m[0].toFixed(4)} ${m[1].toFixed(4)} ${m[2].toFixed(4)} ${m[3].toFixed(4)} ${m[4].toFixed(2)} ${m[5].toFixed(2)})`;
}

const PROC_LABEL: Record<Zone['process'], string> = { deep: '深雕', light: '浅砂', gradient: '渐变' };

/**
 * 生成 1:1 喷砂模板 SVG。
 * 画布单位 = mm，width/height 带 mm；每个分区是独立命名组，
 * 组上带 data-process/data-mesh/data-depth，<title> 写清施工参数。
 */
export function buildTemplateSvg(scheme: Scheme): string {
  const layout = layoutPanels(scheme.panels, scheme.gapMm);
  const designMat = designToMmMatrix(scheme.design, layout.totalW, layout.totalH);
  const W = Math.round(layout.totalW);
  const H = Math.round(layout.totalH);

  const zoneGroups = scheme.design.zones
    .filter((z) => z.enabled)
    .map((z) => {
      const m = zoneToMmMatrix(z.matrix, designMat);
      const opt = computeOptics({ mesh: z.mesh, depth: z.process === 'gradient' && z.gradient ? (z.gradient.from + z.gradient.to) / 2 : z.depth, process: z.process });
      const grad = z.gradient
        ? `渐变${z.gradient.axis === 'x' ? '横向' : z.gradient.axis === 'y' ? '纵向' : '径向'} ${Math.round(z.gradient.from * 100)}%→${Math.round(z.gradient.to * 100)}%`
        : `深浅${Math.round(z.depth * 100)}%`;
      const title = `${z.name}｜${PROC_LABEL[z.process]}｜${Math.round(z.mesh)}目(粒径约${Math.round(opt.grainUm)}μm)｜${grad}`;
      const strokeAttrs = z.stroke
        ? ` fill="none" stroke="#000" stroke-width="${z.stroke.width}" stroke-linecap="round" stroke-linejoin="round"`
        : ` fill="#000" stroke="none"`;
      return `  <g id="${z.id}" data-name="${escapeXml(z.name)}" data-process="${z.process}" data-mesh="${Math.round(z.mesh)}" data-depth="${z.depth.toFixed(2)}" transform="${matString(m)}">
    <title>${escapeXml(title)}</title>
    <path d="${z.pathD}"${strokeAttrs}/>
  </g>`;
    })
    .join('\n');

  // 面板拼版线 + 定位十字
  const panelMarks = layout.rects
    .map((r, i) => {
      const p = scheme.panels[i];
      return `  <rect x="${r.x.toFixed(1)}" y="${r.y.toFixed(1)}" width="${r.w}" height="${r.h}" fill="none" stroke="#d12f2f" stroke-width="1.2" data-panel="${escapeXml(p?.name ?? `面板${i + 1}`)}"/>
  <text x="${(r.x + 12).toFixed(1)}" y="${(r.y + 34).toFixed(1)}" font-size="26" fill="#d12f2f" font-family="sans-serif">${escapeXml(p?.name ?? `面板${i + 1}`)} ${r.w}×${r.h}mm</text>`;
    })
    .join('\n');

  const regMarks = [
    [0, 0], [W, 0], [0, H], [W, H],
  ]
    .map(([x, y]) => {
      const sx = x === 0 ? 1 : -1;
      const sy = y === 0 ? 1 : -1;
      return `  <g stroke="#1a6fb0" stroke-width="1.2">
    <line x1="${x}" y1="${y + sy * 26}" x2="${x}" y2="${y + sy * 8}"/>
    <line x1="${x + sx * 8}" y1="${y}" x2="${x + sx * 26}" y2="${y}"/>
    <circle cx="${x + sx * 18}" cy="${y + sy * 18}" r="5" fill="none"/>
  </g>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}">
  <!-- 砂影 GlassSand Studio 喷砂模板 | 订单 ${scheme.code} | 客户 ${escapeXml(scheme.customer)} | 生成于 ${new Date().toLocaleString('zh-CN')} -->
  <!-- 单位: mm，1:1 实际尺寸；黑色为喷砂区域；红框为玻璃面板拼版线；蓝十字为对位标记 -->
  <rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff"/>
${zoneGroups}
${panelMarks}
${regMarks}
</svg>
`;
}

function escapeXml(s: string): string {
  return s.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c] as string));
}

function csvCell(v: string | number): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** 工艺单 CSV（Excel 可直接打开，带 BOM） */
export function buildCraftCsv(scheme: Scheme, quote: QuoteResult): string {
  const rows: string[][] = [];
  rows.push(['砂影玻璃喷砂 · 工艺单']);
  rows.push(['订单号', scheme.code, '客户', scheme.customer, '项目', scheme.title]);
  rows.push(['生成时间', new Date().toLocaleString('zh-CN')]);
  rows.push([]);
  rows.push(['—— 玻璃规格 ——']);
  rows.push(['面板', '宽mm', '高mm', '厚度mm', '玻璃类型', '框材', '面积㎡']);
  for (const p of scheme.panels) {
    rows.push([
      p.name, String(p.widthMm), String(p.heightMm), String(p.thicknessMm),
      p.glassType === 'ultraWhite' ? '超白' : '普通浮法',
      p.frame === 'none' ? '无框' : { aluminum: '铝合金', wood: '实木', steel: '不锈钢' }[p.frame],
      ((p.widthMm * p.heightMm) / 1e6).toFixed(3),
    ]);
  }
  rows.push(['拼缝 mm', String(scheme.gapMm), '隔断总宽 mm', String(layoutPanels(scheme.panels, scheme.gapMm).totalW)]);
  rows.push([]);
  rows.push(['—— 喷砂分区工艺 ——']);
  rows.push(['分区', '工艺', '目数', '粒径μm', '深浅%', '渐变', '面积㎡', '单价元/㎡', '金额元']);
  for (const line of quote.lines.filter((l) => l.group === 'craft')) {
    const z = scheme.design.zones.find((zz) => zz.id === line.zoneId);
    if (!z) continue;
    const opt = computeOptics({ mesh: z.mesh, depth: z.depth, process: z.process });
    rows.push([
      z.name,
      PROC_LABEL[z.process],
      String(Math.round(z.mesh)),
      String(Math.round(opt.grainUm)),
      String(Math.round((z.process === 'gradient' && z.gradient ? (z.gradient.from + z.gradient.to) / 2 : z.depth) * 100)),
      z.gradient ? `${z.gradient.axis} ${Math.round(z.gradient.from * 100)}-${Math.round(z.gradient.to * 100)}%` : '',
      line.qty.toFixed(3),
      line.unitPrice.toFixed(2),
      line.amount.toFixed(2),
    ]);
  }
  rows.push([]);
  rows.push(['玻璃总面积㎡', quote.glassAreaM2.toFixed(3), '喷砂总面积㎡', quote.craftAreaM2.toFixed(3)]);
  rows.push(['合计(含税)', quote.total.toFixed(2)]);
  rows.push(['备注', scheme.note]);
  return '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
}

const SHEET_CSS = `
  body{font-family:"Microsoft YaHei","PingFang SC",sans-serif;color:#1f2937;margin:0;padding:32px;background:#f3f4f6}
  .sheet{max-width:960px;margin:0 auto;background:#fff;padding:40px 48px;border-radius:10px;box-shadow:0 2px 16px rgba(0,0,0,.08)}
  h1{font-size:26px;margin:0 0 4px;letter-spacing:2px}.sub{color:#6b7280;font-size:13px;margin-bottom:24px}
  h2{font-size:17px;border-left:4px solid #0e7fa8;padding-left:10px;margin:28px 0 12px}
  table{width:100%;border-collapse:collapse;font-size:13px;margin-bottom:8px}
  th,td{border:1px solid #d7dce2;padding:7px 9px;text-align:left;vertical-align:top}
  th{background:#eef6fa;font-weight:600}
  .num{text-align:right;font-variant-numeric:tabular-nums}
  .meta{display:flex;flex-wrap:wrap;gap:8px 32px;font-size:14px;margin-bottom:8px}
  .meta b{color:#0e7fa8}
  .note{background:#fff8e6;border:1px solid #f0d98c;border-radius:8px;padding:12px 16px;font-size:13px;line-height:1.7}
  .sign{display:flex;justify-content:space-between;margin-top:48px;font-size:14px;color:#374151}
  .total{font-size:18px;color:#b45309;font-weight:700}
  @media print{body{background:#fff;padding:0}.sheet{box-shadow:none;border-radius:0;padding:20px}}
`;

function sheetShell(title: string, body: string): string {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${title}</title><style>${SHEET_CSS}</style></head><body><div class="sheet">${body}</div></body></html>`;
}

/** 可打印工艺单 HTML（给师傅/车间） */
export function buildCraftSheetHtml(scheme: Scheme, quote: QuoteResult): string {
  const layout = layoutPanels(scheme.panels, scheme.gapMm);
  const panelRows = scheme.panels
    .map(
      (p) => `<tr><td>${escapeXml(p.name)}</td><td class="num">${p.widthMm}×${p.heightMm}</td><td class="num">${p.thicknessMm}</td><td>${p.glassType === 'ultraWhite' ? '超白玻' : '普通浮法'}</td><td>${p.frame === 'none' ? '无框' : { aluminum: '铝合金框', wood: '实木框', steel: '不锈钢框' }[p.frame]}</td><td class="num">${((p.widthMm * p.heightMm) / 1e6).toFixed(3)}</td></tr>`,
    )
    .join('');
  const zoneRows = quote.lines
    .filter((l) => l.group === 'craft')
    .map((l) => {
      const z = scheme.design.zones.find((zz) => zz.id === l.zoneId);
      if (!z) return '';
      const opt = computeOptics({ mesh: z.mesh, depth: z.depth, process: z.process });
      const md = meshDescription(z.mesh);
      const grad = z.gradient
        ? `${z.gradient.axis === 'x' ? '横向' : z.gradient.axis === 'y' ? '纵向' : '径向'} ${Math.round(z.gradient.from * 100)}%→${Math.round(z.gradient.to * 100)}%`
        : `深浅 ${Math.round(z.depth * 100)}%`;
      return `<tr><td>${escapeXml(z.name)}<br><span style="color:#6b7280;font-size:12px">${escapeXml(md.feel)}</span></td><td>${PROC_LABEL[z.process]}</td><td class="num">${Math.round(z.mesh)}目<br><span style="color:#6b7280">≈${Math.round(opt.grainUm)}μm</span></td><td>${grad}</td><td class="num">${l.qty.toFixed(3)}</td><td class="num">${l.amount.toFixed(2)}</td></tr>`;
    })
    .join('');
  const body = `
    <h1>喷砂刻花 · 施工工艺单</h1>
    <div class="sub">砂影 GlassSand Studio — 玻璃喷砂设计与透光预览系统生成</div>
    <div class="meta">
      <span>订单号：<b>${scheme.code}</b></span><span>客户：<b>${escapeXml(scheme.customer)}</b></span>
      <span>项目：<b>${escapeXml(scheme.title)}</b></span><span>图案：<b>${escapeXml(scheme.design.patternName ?? '自定义 SVG')}</b></span>
    </div>
    <div class="meta"><span>拼缝：${scheme.gapMm}mm</span><span>隔断总尺寸：${layout.totalW} × ${layout.totalH} mm</span><span>面板数：${scheme.panels.length}</span><span>生成：${new Date().toLocaleString('zh-CN')}</span></div>
    <h2>一、玻璃规格</h2>
    <table><thead><tr><th>面板</th><th>尺寸 mm</th><th>厚度 mm</th><th>玻璃</th><th>框</th><th>面积 ㎡</th></tr></thead><tbody>${panelRows}</tbody></table>
    <h2>二、分区喷砂工艺（按模板 SVG 分组施工）</h2>
    <table><thead><tr><th>分区</th><th>工艺</th><th>砂目/粒径</th><th>深浅/渐变</th><th>面积 ㎡</th><th>金额 元</th></tr></thead><tbody>${zoneRows}</tbody></table>
    <h2>三、客户关注点与验收</h2>
    <div class="note">${escapeXml(scheme.note || '按效果图与本工艺单施工，注意夜间背光/白天侧光两种场景的磨砂模糊一致性。')}</div>
    <div class="sign"><span>设计师：__________</span><span>喷砂师傅：__________</span><span>质检：__________</span><span>日期：__________</span></div>`;
  return sheetShell(`工艺单 ${scheme.code}`, body);
}

/** 可打印报价单 HTML */
export function buildQuoteHtml(scheme: Scheme, quote: QuoteResult, rates: PriceRates): string {
  const rows = quote.lines
    .map(
      (l) => `<tr><td>${escapeXml(l.label)}</td><td style="color:#6b7280;font-size:12px">${escapeXml(l.detail)}</td><td class="num">${l.qty.toFixed(2)} ${l.unit}</td><td class="num">${l.unitPrice.toFixed(2)}</td><td class="num">${l.amount.toFixed(2)}</td></tr>`,
    )
    .join('');
  const body = `
    <h1>玻璃喷砂隔断 · 报价单</h1>
    <div class="sub">砂影 GlassSand Studio</div>
    <div class="meta">
      <span>报价单号：<b>${scheme.code}-Q</b></span><span>客户：<b>${escapeXml(scheme.customer)}</b></span>
      <span>项目：<b>${escapeXml(scheme.title)}</b></span><span>日期：${new Date().toLocaleDateString('zh-CN')}</span>
    </div>
    <table><thead><tr><th>项目</th><th>说明</th><th>数量</th><th>单价(元)</th><th>金额(元)</th></tr></thead><tbody>${rows}</tbody></table>
    <table style="width:auto;margin-left:auto;min-width:320px">
      <tr><td>玻璃+加工+模板</td><td class="num">${quote.goodsTotal.toFixed(2)}</td></tr>
      <tr><td>边框/安装/运输/起订</td><td class="num">${quote.extrasTotal.toFixed(2)}</td></tr>
      <tr><td>税金(${(rates.taxRate * 100).toFixed(0)}%)</td><td class="num">${quote.taxAmount.toFixed(2)}</td></tr>
      <tr><td class="total">含税合计</td><td class="num total">${money(quote.total, rates.currency)}</td></tr>
    </table>
    <div class="note" style="margin-top:20px">
      1. 报价含 1:1 喷砂模板与工艺单；喷砂面积按图案实际几何面积计算。<br>
      2. 目数越细单价系数越高（${Math.round(rates.meshSurcharge.base)}目以上），深浅影响工艺系数。<br>
      3. 本报价有效期 15 天；最终以确认方案与现场尺寸为准。<br>
      4. 客户最关注的透光模糊效果以系统「透光预览」页为准，可按目数现场连续比对。
    </div>
    <div class="sign"><span>报价人：__________</span><span>客户确认：__________</span><span>日期：__________</span></div>`;
  return sheetShell(`报价单 ${scheme.code}`, body);
}

export function schemeToJson(scheme: Scheme): string {
  return JSON.stringify({ app: 'shaying-glass-studio', version: 1, scheme }, null, 2);
}

export function schemeFromJson(text: string): Scheme {
  const data = JSON.parse(text);
  const s: Scheme = data?.scheme ?? data;
  if (!s || !Array.isArray(s.panels) || !s.design || !Array.isArray(s.design.zones)) {
    throw new Error('方案 JSON 格式不正确');
  }
  return s;
}
