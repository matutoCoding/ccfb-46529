// ============================================================================
// 自动报价：玻璃基材（面积/厚度/超白）+ 喷砂加工（分区面积 × 工艺 × 目数 × 深浅）
// + 模板费 + 边框 + 安装 + 运输 + 起订 + 税。所有单价来自可编辑 PriceRates。
// ============================================================================

import type { PriceRates, Scheme, Zone } from './types';
import { layoutPanels, designToMmMatrix, zoneToMmMatrix } from './layout';
import { zoneAreaM2 } from './pathGeometry';

export interface QuoteLine {
  id: string;
  group: 'glass' | 'craft' | 'template' | 'frame' | 'install' | 'transport' | 'minOrder' | 'tax';
  label: string;
  detail: string;
  qty: number;
  unit: string;
  unitPrice: number;
  amount: number;
  panelId?: string;
  zoneId?: string;
}

export interface QuoteResult {
  lines: QuoteLine[];
  glassAreaM2: number;
  craftAreaM2: number;
  goodsTotal: number; // 玻璃+加工+模板（起订基数）
  extrasTotal: number; // 边框+安装+运输+起订补差
  taxAmount: number;
  total: number;
  panelCount: number;
  zoneCount: number;
}

export function meshFactor(mesh: number, rates: PriceRates): number {
  const { base, meshMax, maxFactor } = rates.meshSurcharge;
  if (mesh <= base) return 1;
  const t = Math.min(1, (mesh - base) / (meshMax - base));
  return 1 + (maxFactor - 1) * t;
}

export function depthFactorFor(zone: Zone, rates: PriceRates): number {
  const { low, high } = rates.depthFactor;
  let d = zone.depth;
  if (zone.process === 'gradient' && zone.gradient) {
    d = (zone.gradient.from + zone.gradient.to) / 2;
  }
  return low + (high - low) * Math.min(1, Math.max(0, d));
}

export function glassUnitPrice(panel: Scheme['panels'][number], rates: PriceRates): number {
  const table = rates.glassPerM2ByThickness;
  const thicknesses = Object.keys(table).map(Number).sort((a, b) => a - b);
  // 找最接近的厚度档（实际厚度可能是 9mm 等非标）
  let best = thicknesses[0];
  let bestDist = Infinity;
  for (const t of thicknesses) {
    const dist = Math.abs(t - panel.thicknessMm);
    if (dist < bestDist) {
      bestDist = dist;
      best = t;
    }
  }
  const base = table[best] ?? 150;
  return panel.glassType === 'ultraWhite' ? base * rates.ultraWhiteMultiplier : base;
}

export function gradientAvgDepth(zone: Zone): number {
  if (zone.process === 'gradient' && zone.gradient) {
    return (zone.gradient.from + zone.gradient.to) / 2;
  }
  return zone.depth;
}

export function buildQuote(scheme: Scheme, rates: PriceRates): QuoteResult {
  const lines: QuoteLine[] = [];
  const layout = layoutPanels(scheme.panels, scheme.gapMm);
  const designMat = designToMmMatrix(scheme.design, layout.totalW, layout.totalH);

  let glassAreaM2 = 0;
  let craftAreaM2 = 0;

  // 1) 玻璃基材（按块）
  for (const p of scheme.panels) {
    const area = (p.widthMm * p.heightMm) / 1e6;
    glassAreaM2 += area;
    const unit = glassUnitPrice(p, rates);
    const amount = area * unit;
    lines.push({
      id: `glass-${p.id}`,
      group: 'glass',
      label: `玻璃 ${p.name}`,
      detail: `${p.widthMm}×${p.heightMm}mm · ${p.thicknessMm}mm · ${p.glassType === 'ultraWhite' ? '超白' : '普通浮法'} · ${area.toFixed(3)}㎡`,
      qty: area,
      unit: '㎡',
      unitPrice: unit,
      amount,
      panelId: p.id,
    });
  }

  // 2) 喷砂加工（按分区面积）
  const enabledZones = scheme.design.zones.filter((z) => z.enabled);
  for (const z of enabledZones) {
    const combined = zoneToMmMatrix(z.matrix, designMat);
    const area = zoneAreaM2(z.pathD, combined, z.stroke);
    craftAreaM2 += area;
    const rate = rates.craftPerM2[z.process];
    const mf = meshFactor(z.mesh, rates);
    const df = depthFactorFor(z, rates);
    const unit = rate * mf * df;
    const amount = area * unit;
    const procLabel = z.process === 'deep' ? '深雕' : z.process === 'light' ? '浅砂' : '渐变';
    lines.push({
      id: `craft-${z.id}`,
      group: 'craft',
      label: `喷砂 ${z.name}`,
      detail: `${procLabel} · ${Math.round(z.mesh)}目 · 深浅${Math.round(gradientAvgDepth(z) * 100)}% · ${area.toFixed(3)}㎡ × 单价${unit.toFixed(0)}`,
      qty: area,
      unit: '㎡',
      unitPrice: unit,
      amount,
      zoneId: z.id,
    });
  }

  // 3) 模板/制版费（每单一套）
  if (enabledZones.length > 0) {
    lines.push({
      id: 'template',
      group: 'template',
      label: '喷砂模板 / 制版',
      detail: `1:1 模板文件 + 工艺单，含 ${enabledZones.length} 个分区`,
      qty: 1,
      unit: '套',
      unitPrice: rates.templateFee,
      amount: rates.templateFee,
    });
  }

  const glassTotal = lines.filter((l) => l.group === 'glass').reduce((s, l) => s + l.amount, 0);
  const craftTotal = lines.filter((l) => l.group === 'craft').reduce((s, l) => s + l.amount, 0);
  const templateTotal = lines.filter((l) => l.group === 'template').reduce((s, l) => s + l.amount, 0);
  const goodsTotal = glassTotal + craftTotal + templateTotal;

  // 4) 边框
  if (scheme.options.frame) {
    for (const p of scheme.panels) {
      if (p.frame === 'none') continue;
      const perimeterM = (2 * (p.widthMm + p.heightMm)) / 1000;
      const unit = rates.framePerMeter[p.frame] ?? 100;
      const frameLabel = p.frame === 'aluminum' ? '铝合金框' : p.frame === 'wood' ? '实木框' : '不锈钢框';
      lines.push({
        id: `frame-${p.id}`,
        group: 'frame',
        label: `${frameLabel} ${p.name}`,
        detail: `周长 ${perimeterM.toFixed(2)}m`,
        qty: perimeterM,
        unit: 'm',
        unitPrice: unit,
        amount: perimeterM * unit,
        panelId: p.id,
      });
    }
  }

  // 5) 安装
  if (scheme.options.install) {
    lines.push({
      id: 'install',
      group: 'install',
      label: '现场安装',
      detail: `玻璃总面积 ${glassAreaM2.toFixed(2)}㎡`,
      qty: glassAreaM2,
      unit: '㎡',
      unitPrice: rates.installPerM2,
      amount: glassAreaM2 * rates.installPerM2,
    });
  }

  // 6) 运输
  if (scheme.options.transport) {
    lines.push({
      id: 'transport',
      group: 'transport',
      label: '运输配送',
      detail: '同城专车 / 木架包装',
      qty: 1,
      unit: '单',
      unitPrice: rates.transportFee,
      amount: rates.transportFee,
    });
  }

  let extrasTotal = lines
    .filter((l) => ['frame', 'install', 'transport'].includes(l.group))
    .reduce((s, l) => s + l.amount, 0);

  // 7) 起订补差（玻璃+加工口径）
  if (glassTotal + craftTotal < rates.minOrder) {
    const adj = rates.minOrder - (glassTotal + craftTotal);
    lines.push({
      id: 'minorder',
      group: 'minOrder',
      label: '起订补差',
      detail: `本单玻璃+加工低于起订额 ${rates.minOrder.toFixed(0)} 元`,
      qty: 1,
      unit: '单',
      unitPrice: adj,
      amount: adj,
    });
    extrasTotal += adj;
  }

  const pretax = goodsTotal + extrasTotal;
  const taxAmount = pretax * rates.taxRate;
  const total = pretax + taxAmount;

  return {
    lines,
    glassAreaM2,
    craftAreaM2,
    goodsTotal,
    extrasTotal,
    taxAmount,
    total,
    panelCount: scheme.panels.length,
    zoneCount: enabledZones.length,
  };
}

export function money(v: number, currency = '¥'): string {
  return `${currency}${v.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
