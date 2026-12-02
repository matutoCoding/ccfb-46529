import { describe, it, expect } from 'vitest';
import { buildQuote, meshFactor, glassUnitPrice } from '../src/core/pricing';
import { DEFAULT_RATES, Scheme } from '../src/core/types';
import { buildSeedSchemes } from '../src/core/seed';
import { MemoryRepo } from '../src/core/storage';

function minimalScheme(over: Partial<Scheme> = {}): Scheme {
  return {
    id: 't1', code: 'T-1', customer: '测试客户', contact: '', title: '测试方案', note: '',
    createdAt: 0, updatedAt: 0, gapMm: 10,
    panels: [{ id: 'p1', name: '主面板', widthMm: 1000, heightMm: 1000, thicknessMm: 8, glassType: 'normal', frame: 'none' }],
    design: {
      svgText: '', viewBox: null, placement: { fit: 'contain', scale: 1, offsetXMm: 0, offsetYMm: 0 },
      zones: [
        { id: 'z1', name: '花', tag: 'path', pathD: 'M 0 0 H 100 V 100 H 0 Z', matrix: [1, 0, 0, 1, 0, 0], fill: true, enabled: true, process: 'light', mesh: 240, depth: 0.5 },
      ],
    },
    options: { frame: false, install: false, transport: false },
    scene: 'day',
    ...over,
  };
}

describe('报价引擎', () => {
  it('玻璃按面积×厚度单价；超白乘倍数', () => {
    const s = minimalScheme();
    const q = buildQuote(s, DEFAULT_RATES);
    // 1m² × 8mm 普通 132
    const glass = q.lines.find((l) => l.group === 'glass')!;
    expect(glass.amount).toBeCloseTo(132, 6);
    const s2 = minimalScheme({ panels: [{ ...s.panels[0], glassType: 'ultraWhite' }] });
    const q2 = buildQuote(s2, DEFAULT_RATES);
    const glass2 = q2.lines.find((l) => l.group === 'glass')!;
    expect(glass2.unitPrice).toBeCloseTo(132 * 1.75, 6);
    expect(glass2.amount).toBeCloseTo(231, 6);
    expect(glassUnitPrice(s.panels[0], DEFAULT_RATES)).toBe(132);
  });

  it('喷砂加工按分区毫米面积换算㎡ × 工艺单价 × 目数/深浅系数', () => {
    // path 100×100 user 单位，placement contain 到 1000×1000 且 viewBox=null -> 用 1000×1000
    // designToMmMatrix: vb 默认 {0,0,1000,1000}；contain scale=min(1000/1000,1000/1000)=1
    // 所以 path 100×100 -> 100×100mm = 0.01㎡
    const s = minimalScheme();
    const q = buildQuote(s, DEFAULT_RATES);
    const craft = q.lines.find((l) => l.group === 'craft')!;
    // light 168/㎡；mesh 240 => factor 1；depth .5 => 0.85+(1.18-0.85)*.5 = 1.015
    const expectedUnit = 168 * 1 * 1.015;
    expect(craft.qty).toBeCloseTo(0.01, 6);
    expect(craft.unitPrice).toBeCloseTo(expectedUnit, 4);
    expect(craft.amount).toBeCloseTo(0.01 * expectedUnit, 4);
  });

  it('目数系数在 base 以下为 1，到 meshMax 线性到 maxFactor', () => {
    expect(meshFactor(100, DEFAULT_RATES)).toBe(1);
    expect(meshFactor(240, DEFAULT_RATES)).toBe(1);
    expect(meshFactor(1000, DEFAULT_RATES)).toBeCloseTo(1.55, 6);
    expect(meshFactor(620, DEFAULT_RATES)).toBeCloseTo(1.275, 6);
  });

  it('边框/安装/运输选项计入；起订补差生效；税与合计正确', () => {
    const s = minimalScheme({
      panels: [{ id: 'p1', name: '主面板', widthMm: 1000, heightMm: 1000, thicknessMm: 5, glassType: 'normal', frame: 'aluminum' }],
      options: { frame: true, install: true, transport: true },
    });
    const rates = { ...DEFAULT_RATES, minOrder: 100000, taxRate: 0 };
    const q = buildQuote(s, rates);
    // 玻璃 88 + 加工约 1.7 + 模板 220 + 框周长 4m×92=368 + 安装 120 + 运输 300
    const frame = q.lines.find((l) => l.group === 'frame')!;
    expect(frame.amount).toBeCloseTo(4 * 92, 6);
    expect(q.lines.some((l) => l.group === 'install')).toBe(true);
    expect(q.lines.some((l) => l.group === 'transport')).toBe(true);
    const minLine = q.lines.find((l) => l.group === 'minOrder')!;
    expect(minLine.amount).toBeGreaterThan(90000);
    expect(q.total).toBeCloseTo(q.goodsTotal + q.extrasTotal, 6);
  });

  it('八个种子方案报价结构稳定（快照式区间断言）', () => {
    const schemes = buildSeedSchemes();
    for (const s of schemes) {
      const q = buildQuote(s, DEFAULT_RATES);
      expect(q.total).toBeGreaterThan(1000);
      expect(q.lines.filter((l) => l.group === 'craft').length).toBe(s.design.zones.filter((z) => z.enabled).length);
    }
  });
});

describe('内存仓库（存储抽象）', () => {
  it('seedIfEmpty 写入八个客户；put/get/delete 往返', async () => {
    const repo = new MemoryRepo();
    const seeded = await repo.seedIfEmpty();
    expect(seeded).toBe(true);
    const list = await repo.listSchemes();
    expect(list).toHaveLength(8);
    const c01 = await repo.getScheme('c01');
    expect(c01?.customer).toContain('王秀兰');
    c01!.title = '改个名字';
    await repo.putScheme(c01!);
    expect((await repo.getScheme('c01'))?.title).toBe('改个名字');
    await repo.deleteScheme('c01');
    expect(await repo.getScheme('c01')).toBeUndefined();
    expect((await repo.listSchemes())).toHaveLength(7);
    // 再次 seed 不重复
    expect(await repo.seedIfEmpty()).toBe(false);
  });

  it('费率读写默认值合并', async () => {
    const repo = new MemoryRepo();
    const r = await repo.getRates();
    expect(r.craftPerM2.deep).toBe(318);
    r.craftPerM2.light = 999;
    await repo.setRates(r);
    expect((await repo.getRates()).craftPerM2.light).toBe(999);
  });
});
