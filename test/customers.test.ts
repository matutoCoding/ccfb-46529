import { describe, it, expect } from 'vitest';
import { CUSTOMER_SEEDS, buildSeedSchemes } from '../src/core/seed';
import { computeOptics, continuityReport } from '../src/core/optics';
import { buildQuote } from '../src/core/pricing';
import { DEFAULT_RATES } from '../src/core/types';
import { buildTemplateSvg, buildCraftCsv, buildCraftSheetHtml, buildQuoteHtml } from '../src/core/templates';

describe('八个客户测试方案', () => {
  const schemes = buildSeedSchemes(1_700_000_000_000);

  it('恰好 8 个客户，字段完整且 id 为 c01..c08', () => {
    expect(CUSTOMER_SEEDS).toHaveLength(8);
    expect(schemes).toHaveLength(8);
    expect(schemes.map((s) => s.id)).toEqual(['c01', 'c02', 'c03', 'c04', 'c05', 'c06', 'c07', 'c08']);
    for (const s of schemes) {
      expect(s.customer.length).toBeGreaterThan(1);
      expect(s.code).toMatch(/^GF-/);
      expect(s.panels.length).toBeGreaterThanOrEqual(1);
      expect(s.design.zones.length).toBeGreaterThanOrEqual(3);
      for (const p of s.panels) {
        expect(p.widthMm).toBeGreaterThan(400);
        expect(p.heightMm).toBeGreaterThan(1000);
        expect([5, 6, 8, 10, 12, 15, 19]).toContain(p.thicknessMm);
      }
    }
  });

  it('覆盖全部三种工艺与 60~600+ 目数跨度', () => {
    const procs = new Set<string>();
    const meshes: number[] = [];
    const panelCounts = new Set<number>();
    const types = new Set<string>();
    for (const s of schemes) {
      panelCounts.add(s.panels.length);
      for (const p of s.panels) types.add(p.glassType);
      for (const z of s.design.zones) { procs.add(z.process); meshes.push(z.mesh); }
    }
    expect([...procs].sort()).toEqual(['deep', 'gradient', 'light']);
    expect(Math.min(...meshes)).toBeLessThanOrEqual(80);
    expect(Math.max(...meshes)).toBeGreaterThanOrEqual(400);
    expect([...panelCounts].sort((a, b) => a - b)).toEqual([1, 2, 3, 4]);
    expect(types.has('ultraWhite') && types.has('normal')).toBe(true);
  });

  it('每个分区的光学参数全部有限且在合理区间', () => {
    for (const s of schemes) {
      for (const z of s.design.zones) {
        const o = computeOptics({ mesh: z.mesh, depth: z.depth, process: z.process });
        expect(Number.isFinite(o.blurSigmaPx)).toBe(true);
        expect(o.haze).toBeGreaterThan(0);
        expect(o.clarity).toBeGreaterThan(0);
        expect(o.grainUm).toBeGreaterThan(0);
        if (z.process === 'gradient') {
          expect(z.gradient).toBeTruthy();
          expect(z.gradient!.from).toBeGreaterThanOrEqual(0);
          expect(z.gradient!.to).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it('八客户报价均为正、面积正确、模板与工艺单可生成', () => {
    for (const s of schemes) {
      const q = buildQuote(s, DEFAULT_RATES);
      expect(q.total).toBeGreaterThan(800); // 起订额兜底
      expect(q.glassAreaM2).toBeCloseTo(s.panels.reduce((a, p) => a + (p.widthMm * p.heightMm) / 1e6, 0), 6);
      const svg = buildTemplateSvg(s);
      expect(svg).toContain('<svg');
      expect(svg).toContain(s.code);
      for (const z of s.design.zones) expect(svg).toContain(z.id);
      const csv = buildCraftCsv(s, q);
      expect(csv).toContain(s.code);
      const html = buildCraftSheetHtml(s, q);
      expect(html).toContain('施工工艺单');
      const qhtml = buildQuoteHtml(s, q, DEFAULT_RATES);
      expect(qhtml).toContain('报价单');
    }
  });

  it('客户1（花艺夜间）：60目深雕花芯显著比 240目浅砂叶片模糊', () => {
    const s = schemes[0];
    const center = s.design.zones.find((z) => z.sourceId === 'pcenter')!;
    const leaf = s.design.zones.find((z) => z.sourceId?.startsWith('pl'))!;
    const a = computeOptics({ mesh: center.mesh, depth: center.depth, process: center.process });
    const b = computeOptics({ mesh: leaf.mesh, depth: leaf.depth, process: leaf.process });
    expect(a.blurSigmaPx).toBeGreaterThan(b.blurSigmaPx * 1.6);
    expect(a.haze).toBeGreaterThan(b.haze + 0.25);
  });

  it('客户4（餐饮四扇）：总宽约 4.8m，回纹 60目最重', () => {
    const s = schemes[3];
    expect(s.panels).toHaveLength(4);
    const totalW = s.panels.reduce((a, p) => a + p.widthMm, 0) + s.gapMm * 3;
    expect(totalW).toBe(4 * 1200 + 12 * 3);
    const hui = s.design.zones.find((z) => z.sourceId === 'lat-hui')!;
    expect(hui.mesh).toBe(60);
    const o = computeOptics({ mesh: hui.mesh, depth: hui.depth, process: hui.process });
    expect(o.haze).toBeGreaterThan(0.85);
  });

  it('客户5（医美莲花）：300~500 目细腻段逐目连续', () => {
    const r = continuityReport('light', 0.5, 300, 500, 1);
    expect(r.monotonicBlur).toBe(true);
    expect(r.maxBlurJump).toBeLessThan(0.4);
  });

  it('客户8（健身几何）：600目圆环清晰度远高于 60目山形', () => {
    const s = schemes[7];
    const ring = s.design.zones.find((z) => z.sourceId === 'geo-circle')!;
    const mount = s.design.zones.find((z) => z.sourceId === 'geo-mount')!;
    const a = computeOptics({ mesh: ring.mesh, depth: ring.depth, process: ring.process });
    const b = computeOptics({ mesh: mount.mesh, depth: mount.depth, process: mount.process });
    expect(ring.mesh).toBe(600);
    expect(a.clarity).toBeGreaterThan(b.clarity + 0.35);
  });

  it('客户7（家居梅花）：梅枝为纵向渐变，端点深浅连续', () => {
    const s = schemes[6];
    const branch = s.design.zones.find((z) => z.sourceId === 'plum-branch')!;
    expect(branch.process).toBe('gradient');
    expect(branch.gradient?.axis).toBe('y');
    expect(branch.gradient!.from).toBeGreaterThan(branch.gradient!.to);
  });
});
