import { describe, it, expect } from 'vitest';
import {
  pathAreaUserUnits, flattenPath, parseTransformAttr, applyMat, multiplyMat,
  shapeToPathD, zoneAreaM2,
} from '../src/core/pathGeometry';
import { parseSvgToZones } from '../src/core/svgImport';
import { BUILTIN_PATTERNS } from '../src/core/patterns';

describe('SVG 路径几何', () => {
  it('矩形与圆面积正确', () => {
    expect(pathAreaUserUnits('M 0 0 H 100 V 50 H 0 Z')).toBeCloseTo(5000, 1);
    const circle = 'M 0 -100 A 100 100 0 1 0 0 100 A 100 100 0 1 0 0 -100 Z';
    const circleArea = pathAreaUserUnits(circle);
    expect(Math.abs(circleArea - Math.PI * 10000) / (Math.PI * 10000)).toBeLessThan(0.002);
  });

  it('贝塞尔展平点数随命令产生且坐标有限', () => {
    const subs = flattenPath('M 0 0 C 10 10 20 20 30 0 Q 40 -10 50 0 Z');
    expect(subs.length).toBeGreaterThanOrEqual(1);
    const pts = subs[0];
    expect(pts.length).toBeGreaterThan(10);
    for (const p of pts) expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
  });

  it('变换矩阵解析与复合', () => {
    const m = parseTransformAttr('translate(10,20) scale(2)');
    const p = applyMat(m, 1, 1);
    // 先 scale(2) 再 translate：(1,1) -> (2,2) -> (12,22)
    expect(p.x).toBeCloseTo(12, 6);
    expect(p.y).toBeCloseTo(22, 6);
    const rot = parseTransformAttr('rotate(90)');
    const pr = applyMat(rot, 1, 0);
    expect(pr.x).toBeCloseTo(0, 6);
    expect(pr.y).toBeCloseTo(1, 6);
    expect(multiplyMat([1, 0, 0, 1, 1, 0], [1, 0, 0, 1, 0, 2])[4]).toBe(1);
  });

  it('基础形状转 path', () => {
    expect(shapeToPathD('rect', { x: '0', y: '0', width: '10', height: '20' })).toContain('M 0 0');
    expect(shapeToPathD('circle', { cx: '5', cy: '5', r: '5' })).toContain('A');
    expect(shapeToPathD('polygon', { points: '0,0 10,0 5,10' })).toBe('M 0 0 L 10 0 L 5 10 Z');
    expect(shapeToPathD('line', { x1: '0', y1: '0', x2: '3', y2: '4' })).toBe('M 0 0 L 3 4');
  });

  it('zoneAreaM2 按矩阵行列式换算毫米面积', () => {
    // path 为 100×100 单位 = 10000 user²；矩阵缩放 2 mm/user => 面积 10000*4 = 40000 mm² = 0.04 ㎡
    const d = 'M 0 0 H 100 V 100 H 0 Z';
    const m: [number, number, number, number, number, number] = [2, 0, 0, 2, 0, 0];
    expect(zoneAreaM2(d, m)).toBeCloseTo(0.04, 9);
  });
});

describe('SVG 导入管线（8 套内置图案）', () => {
  for (const p of BUILTIN_PATTERNS) {
    it(`「${p.name}」可解析且分区数 >= 3`, () => {
      const parsed = parseSvgToZones(p.svg);
      expect(parsed.zones.length).toBeGreaterThanOrEqual(3);
      for (const z of parsed.zones) {
        expect(z.pathD.length).toBeGreaterThan(4);
        expect(Array.isArray(z.matrix)).toBe(true);
        expect(z.matrix).toHaveLength(6);
      }
    });
  }

  it('带 transform 的分组能累积矩阵', () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <g transform="translate(10,10)"><rect id="r1" x="0" y="0" width="10" height="10"/></g>
    </svg>`;
    const parsed = parseSvgToZones(svg);
    expect(parsed.zones).toHaveLength(1);
    // 累积矩阵含 translate(10,10)
    expect(parsed.zones[0].matrix[4]).toBeCloseTo(10, 6);
    expect(parsed.zones[0].matrix[5]).toBeCloseTo(10, 6);
    expect(parsed.zones[0].sourceId).toBe('r1');
  });

  it('非法 SVG 抛出可读错误', () => {
    expect(() => parseSvgToZones('<html><body>not svg</body></html>')).toThrow();
  });
});
