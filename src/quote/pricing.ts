/**
 * 报价引擎：按面积 × 工艺自动计价，支持多联折扣与最低收费。
 */
import type { PriceRule, Project, QuoteLine, QuoteResult } from '../types';

export const DEFAULT_PRICE_RULE: PriceRule = {
  currency: 'CNY',
  basePerM2: 380,
  processExtra: { deepCarve: 260, shallowSand: 120, gradient: 200 },
  ultraExtraPerM2: 90,
  thicknessExtraPerMm: 12,
  baseThicknessMm: 8,
  panelJointDiscount: 0.02,
  panelJointDiscountCap: 0.1,
  minCharge: 800,
};

export const PROCESS_LABEL: Record<string, string> = {
  deepCarve: '深雕',
  shallowSand: '浅砂',
  gradient: '渐变',
};

export function panelAreaM2(widthMm: number, heightMm: number): number {
  return (widthMm / 1000) * (heightMm / 1000);
}

export function quoteProject(p: Project, rule: PriceRule = DEFAULT_PRICE_RULE): QuoteResult {
  const lines: QuoteLine[] = [];
  let totalArea = 0;

  p.panels.forEach((panel, idx) => {
    const area = panelAreaM2(panel.widthMm, panel.heightMm);
    totalArea += area;
    let unit = rule.basePerM2 + rule.processExtra[p.process.process];
    if (p.glassKind === 'ultra') unit += rule.ultraExtraPerM2;
    if (p.thicknessMm > rule.baseThicknessMm) {
      unit += (p.thicknessMm - rule.baseThicknessMm) * rule.thicknessExtraPerMm;
    }
    const pat = p.patterns.find((x) => x.id === panel.patternId);
    const label = `第 ${idx + 1} 块 ${panel.widthMm}×${panel.heightMm}mm · ${
      pat ? pat.name : '光板'
    } · ${PROCESS_LABEL[p.process.process]}`;
    lines.push({ label, areaM2: area, unitPrice: unit, amount: area * unit });
  });

  const subtotal = lines.reduce((s, l) => s + l.amount, 0);
  const extraPanels = Math.max(0, p.panels.length - 1);
  const discount = Math.min(rule.panelJointDiscountCap, rule.panelJointDiscount * extraPanels);
  const afterDiscount = subtotal * (1 - discount);
  const total = Math.max(rule.minCharge, afterDiscount);

  return { lines, totalAreaM2: totalArea, discount, subtotal, total, rule };
}

export function formatMoney(v: number, currency = 'CNY'): string {
  const symbol = currency === 'CNY' ? '¥' : '';
  return symbol + v.toLocaleString('zh-CN', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
}
