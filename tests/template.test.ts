import { describe, expect, it } from 'vitest';
import { buildJobJson, buildTemplateSvg } from '../src/pattern/templateExport';
import { buildSeedProjects } from '../src/data/seedCustomers';
import { listSvgElementIds, svgSize } from '../src/pattern/rasterizer';
import { BAMBOO } from '../src/data/patternSvg';

describe('SVG 解析与分区识别', () => {
  it('能列出内置 SVG 的全部元素 id', () => {
    const ids = listSvgElementIds(BAMBOO);
    expect(ids).toContain('stems');
    expect(ids).toContain('nodes');
    expect(ids).toContain('leaves');
  });

  it('正确读取 viewBox 尺寸', () => {
    expect(svgSize(BAMBOO)).toEqual({ width: 200, height: 400 });
  });

  it('非法 SVG 抛错', () => {
    expect(() => listSvgElementIds('<not-svg>')).toThrow();
  });
});

describe('喷砂施工文件导出', () => {
  const project = buildSeedProjects()[0]; // 三联青竹

  it('每块玻璃生成独立 1:1 SVG 模板，含尺寸与工艺信息', () => {
    project.panels.forEach((panel, i) => {
      const pat = project.patterns.find((p) => p.id === panel.patternId)!;
      const svg = buildTemplateSvg(project, pat, i);
      expect(svg).toContain(`width="${panel.widthMm}mm"`);
      expect(svg).toContain(`高 ${panel.heightMm} mm`);
      expect(svg).toContain(`${project.process.gritMesh}#`);
      expect(svg).toContain(project.customer);
      expect(svg.startsWith('<?xml')).toBe(true);
      expect(svg.trimEnd().endsWith('</svg>')).toBe(true);
    });
  });

  it('光板块也能导出（无图案分支）', () => {
    const withBlank = buildSeedProjects()[5]; // 含光板对照
    const blankIndex = withBlank.panels.findIndex((p) => p.patternId === null);
    const svg = buildTemplateSvg(withBlank, null, blankIndex);
    expect(svg).toContain('宽');
    expect(svg).not.toContain('<g id=');
  });

  it('JSON 工艺单结构完整且机器可读', () => {
    const job = JSON.parse(buildJobJson(project));
    expect(job.specVersion).toBe(1);
    expect(job.glass.panels).toHaveLength(3);
    expect(job.process.gritDiameterMm).toBeCloseTo(16 / project.process.gritMesh, 4);
    expect(job.patterns[0].regions.length).toBeGreaterThanOrEqual(3);
    // 区域深度都在合法范围
    for (const pat of job.patterns) for (const r of pat.regions) {
      expect(r.depth).toBeGreaterThanOrEqual(0.2);
      expect(r.depth).toBeLessThanOrEqual(1);
    }
  });

  it('客户名中的特殊字符被转义', () => {
    const weird = { ...project, customer: 'A<B>&"C' };
    const svg = buildTemplateSvg(weird, project.patterns[0], 0);
    expect(svg).toContain('A&lt;B&gt;&amp;&quot;C');
  });
});
