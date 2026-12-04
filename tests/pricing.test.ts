import { describe, expect, it } from 'vitest';
import { DEFAULT_PRICE_RULE, formatMoney, panelAreaM2, quoteProject } from '../src/quote/pricing';
import { buildSeedProjects } from '../src/data/seedCustomers';

describe('报价引擎', () => {
  const projects = buildSeedProjects();

  it('面积换算正确（mm → m²）', () => {
    expect(panelAreaM2(1000, 2000)).toBeCloseTo(2, 6);
    expect(panelAreaM2(900, 2100)).toBeCloseTo(1.89, 6);
  });

  it('八个客户方案全部能报价且金额为正', () => {
    for (const p of projects) {
      const q = quoteProject(p);
      expect(q.lines).toHaveLength(p.panels.length);
      expect(q.totalAreaM2).toBeGreaterThan(0);
      expect(q.total).toBeGreaterThan(0);
      expect(q.total).toBeGreaterThanOrEqual(DEFAULT_PRICE_RULE.minCharge - 1e-9);
    }
  });

  it('超白比普通贵，深雕比浅砂贵', () => {
    const base = projects[0];
    const ultra = quoteProject({ ...base, glassKind: 'ultra' }).total;
    const clear = quoteProject({ ...base, glassKind: 'clear' }).total;
    expect(ultra).toBeGreaterThan(clear);

    const deep = quoteProject({ ...base, process: { ...base.process, process: 'deepCarve' } }).total;
    const shallow = quoteProject({ ...base, process: { ...base.process, process: 'shallowSand' } }).total;
    expect(deep).toBeGreaterThan(shallow);
  });

  it('多联折扣随联数增加、受封顶约束', () => {
    const p = projects[4]; // 四联
    const q = quoteProject(p);
    // 四联 = 3 个额外联 × 2% = 6%，未触 10% 封顶
    expect(q.discount).toBeCloseTo(0.06, 10);
    const single = quoteProject({ ...p, panels: p.panels.slice(0, 1) });
    expect(single.discount).toBe(0);
    // 七联触发封顶
    const seven = quoteProject({ ...p, panels: Array.from({ length: 7 }, (_, i) => p.panels[i % p.panels.length]) });
    expect(seven.discount).toBe(DEFAULT_PRICE_RULE.panelJointDiscountCap);
  });

  it('超厚玻璃触发厚度加价', () => {
    const thick = projects[6]; // 15mm
    const q15 = quoteProject(thick).subtotal;
    const q8 = quoteProject({ ...thick, thicknessMm: 8 }).subtotal;
    expect(q15).toBeGreaterThan(q8);
  });

  it('小单触发最低收费', () => {
    const tiny = { ...projects[5], panels: [{ ...projects[5].panels[0], widthMm: 100, heightMm: 100 }] };
    const q = quoteProject(tiny);
    expect(q.total).toBe(DEFAULT_PRICE_RULE.minCharge);
  });

  it('金额格式化带人民币符号', () => {
    expect(formatMoney(1234.5)).toMatch(/¥1,234\.50/);
  });
});
