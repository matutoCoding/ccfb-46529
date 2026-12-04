/**
 * 核心验收：磨砂透光模糊程度随砂粒目数连续、单调、合理。
 */
import { describe, expect, it } from 'vitest';
import {
  GRIT_MAX, GRIT_MIN, SCATTER_K, SIGMA_REF, blurLevel01, blurRadiusMm,
  clamp, dayHazeReflectance, directTransmission, gradientDepth,
  gritDiameterMm, gritFactor, nightBrightness, scatterAngleRad, scatterFraction,
  substrateTransmission,
} from '../src/optics/frostModel';
import type { ProcessId, ViewDistance } from '../src/types';

const PROCESSES: ProcessId[] = ['deepCarve', 'shallowSand', 'gradient'];
const DISTANCES: ViewDistance[] = ['near', 'mid', 'far'];
const THICKNESSES = [5, 8, 10, 12, 15, 19];

describe('目数-模糊连续性（最高优先级）', () => {
  it('目数每变化 1#，模糊量变化有限：无跳变档（Lipschitz 连续）', () => {
    for (const proc of PROCESSES) {
      for (const thick of THICKNESSES) {
        for (const dist of DISTANCES) {
          let prev = blurRadiusMm(GRIT_MIN, 0.7, proc, thick, dist);
          for (let mesh = GRIT_MIN + 1; mesh <= GRIT_MAX; mesh++) {
            const cur = blurRadiusMm(mesh, 0.7, proc, thick, dist);
            const jump = Math.abs(cur - prev);
            const range =
              blurRadiusMm(GRIT_MAX, 0.7, proc, thick, dist) -
              blurRadiusMm(GRIT_MIN, 0.7, proc, thick, dist);
            // 相邻目数跳变不得超过全程量程的 3%（粗砂段斜率天然更大）
            expect(jump, `${proc} ${thick}mm ${dist} @${mesh}#`).toBeLessThan(range * 0.03 + 1e-9);
            prev = cur;
          }
        }
      }
    }
  });

  it('目数越大（砂越细）模糊越严重：全范围严格单调不减', () => {
    for (const proc of PROCESSES) {
      for (let mesh = GRIT_MIN; mesh < GRIT_MAX; mesh++) {
        const coarse = blurLevel01(mesh, 0.7, proc, 10, 'mid');
        const fine = blurLevel01(mesh + 1, 0.7, proc, 10, 'mid');
        expect(fine, `${proc} ${mesh}#→${mesh + 1}#`).toBeGreaterThanOrEqual(coarse - 1e-12);
      }
    }
  });

  it('端点物理合理：粗砂明显比细砂清晰，且差异足够大', () => {
    for (const proc of PROCESSES) {
      const coarse = blurRadiusMm(GRIT_MIN, 0.7, proc, 10, 'mid');
      const fine = blurRadiusMm(GRIT_MAX, 0.7, proc, 10, 'mid');
      expect(fine).toBeGreaterThan(coarse * 2.2); // 220# 的弥散圆至少是 46# 的 2.2 倍
      expect(coarse).toBeGreaterThan(0);
    }
  });

  it('全程不提前饱和：目数最高两段仍有可感知的模糊增量', () => {
    for (const proc of PROCESSES) {
      const hi = blurRadiusMm(GRIT_MAX, 0.7, proc, 10, 'mid');
      const prev = blurRadiusMm(GRIT_MAX - 10, 0.7, proc, 10, 'mid');
      const range = hi - blurRadiusMm(GRIT_MIN, 0.7, proc, 10, 'mid');
      // 最后 10 个目的增量占全程 1% 以上（旧模型此处接近 0）
      expect((hi - prev) / range).toBeGreaterThan(0.01);
      // 直射分量在细砂段也不能触底（保留透灯/透视感）
      expect(directTransmission(GRIT_MAX, 0.7, proc)).toBeGreaterThan(0.1);
    }
  });

  it('目数因子为幂律连续函数，100# 归一为 1', () => {
    expect(gritFactor(100)).toBeCloseTo(1, 10);
    expect(gritFactor(GRIT_MIN)).toBeLessThan(1);
    expect(gritFactor(GRIT_MAX)).toBeGreaterThan(1);
    for (let m = GRIT_MIN; m < GRIT_MAX; m++) {
      expect(gritFactor(m + 1)).toBeGreaterThan(gritFactor(m));
    }
  });

  it('深度为 0 时无磨砂效果，且对目数不敏感', () => {
    for (let mesh = GRIT_MIN; mesh <= GRIT_MAX; mesh += 17) {
      expect(blurRadiusMm(mesh, 0, 'shallowSand', 10)).toBeCloseTo(0, 10);
      expect(scatterAngleRad(mesh, 0, 'shallowSand')).toBe(0);
    }
  });

  it('滑块全程采样无 NaN / Infinity，且输出在合法域内', () => {
    for (let mesh = GRIT_MIN; mesh <= GRIT_MAX; mesh++) {
      for (const depth of [0.2, 0.5, 0.8, 1]) {
        const r = blurRadiusMm(mesh, depth, 'gradient', 12, 'far');
        const lvl = blurLevel01(mesh, depth, 'gradient', 12, 'far');
        expect(Number.isFinite(r)).toBe(true);
        expect(Number.isFinite(lvl)).toBe(true);
        expect(lvl).toBeGreaterThanOrEqual(0);
        expect(lvl).toBeLessThanOrEqual(100);
      }
    }
  });

  it('边界目数外推不崩（clamp 行为）', () => {
    expect(() => blurRadiusMm(20, 0.7, 'deepCarve', 10)).not.toThrow();
    expect(() => blurRadiusMm(300, 0.7, 'deepCarve', 10)).not.toThrow();
  });
});

describe('光学分量物理一致性', () => {
  it('散射能量占比与直射分量互补且均在 [0,1]', () => {
    for (const proc of PROCESSES) {
      for (let mesh = GRIT_MIN; mesh <= GRIT_MAX; mesh += 9) {
        const sf = scatterFraction(mesh, 0.75, proc);
        const td = directTransmission(mesh, 0.75, proc);
        expect(sf).toBeGreaterThanOrEqual(0);
        expect(sf).toBeLessThanOrEqual(1);
        expect(td).toBeGreaterThanOrEqual(0);
        expect(td).toBeLessThanOrEqual(1);
        // 细砂深喷时直射分量应明显低于粗砂轻喷
        if (mesh >= 150) expect(td).toBeLessThan(0.75);
      }
    }
  });

  it('夜间背光：细砂的匀光分量高于粗砂', () => {
    const coarse = nightBrightness(GRIT_MIN, 0.8, 'shallowSand').diffuse;
    const fine = nightBrightness(GRIT_MAX, 0.8, 'shallowSand').diffuse;
    expect(fine).toBeGreaterThan(coarse);
  });

  it('白天发白程度随目数与深度单调上升', () => {
    let prev = -1;
    for (let mesh = GRIT_MIN; mesh <= GRIT_MAX; mesh += 10) {
      const v = dayHazeReflectance(mesh, 0.7, 'deepCarve');
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
    expect(dayHazeReflectance(120, 0.9, 'deepCarve')).toBeGreaterThan(dayHazeReflectance(120, 0.3, 'deepCarve'));
  });

  it('厚度越大弥散圆越大（几何传播），且近似线性', () => {
    const r8 = blurRadiusMm(120, 0.7, 'shallowSand', 8);
    const r16 = blurRadiusMm(120, 0.7, 'shallowSand', 16);
    expect(r16).toBeCloseTo(r8 * 2, 4);
  });

  it('观察距离系数正确放大模糊', () => {
    const near = blurRadiusMm(120, 0.7, 'shallowSand', 10, 'near');
    const far = blurRadiusMm(120, 0.7, 'shallowSand', 10, 'far');
    expect(far / near).toBeCloseTo(1.55 / 0.6, 5);
  });

  it('渐变深度在浅砂/深雕基准间插值', () => {
    expect(gradientDepth(0)).toBeCloseTo(0.45, 6);
    expect(gradientDepth(1)).toBeCloseTo(0.92, 6);
    expect(gradientDepth(0.5)).toBeCloseTo(0.685, 6);
    expect(gradientDepth(0.5, 2)).toBeCloseTo(1.37, 6);
  });

  it('超白玻璃透过率高于普通玻璃', () => {
    expect(substrateTransmission('ultra', 10)).toBeGreaterThan(substrateTransmission('clear', 10));
    expect(substrateTransmission('clear', 15)).toBeLessThan(substrateTransmission('clear', 5));
  });

  it('砂粒直径遵循 16/目数 行业近似', () => {
    expect(gritDiameterMm(80)).toBeCloseTo(0.2, 6);
    expect(gritDiameterMm(220)).toBeCloseTo(16 / 220, 6);
  });

  it('散射角在深度方向饱和但不超过 90°', () => {
    const a = scatterAngleRad(GRIT_MIN, 1.2, 'deepCarve');
    expect(a).toBeLessThan(Math.PI / 2);
    expect(a).toBeGreaterThan(0);
    void SCATTER_K;
    void SIGMA_REF;
    void clamp;
  });
});
