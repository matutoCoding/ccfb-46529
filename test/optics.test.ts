import { describe, it, expect } from 'vitest';
import {
  computeOptics, meshToGrainUm, meshToCoarseness, continuityReport,
  PROCESS_PROFILES,
} from '../src/core/optics';

describe('光学模型 · 目数-粒径映射', () => {
  it('标定表单调：目数越大粒径越小，且数值在工坊经验范围', () => {
    const pairs: Array<[number, number]> = [
      [60, 280], [80, 200], [240, 60], [400, 38], [1000, 13],
    ];
    for (const [mesh, expectG] of pairs) {
      const g = meshToGrainUm(mesh);
      expect(g).toBeGreaterThan(0);
      expect(Math.abs(Math.log(g) - Math.log(expectG))).toBeLessThan(0.12);
    }
    expect(meshToGrainUm(60)).toBeGreaterThan(meshToGrainUm(240));
    expect(meshToGrainUm(240)).toBeGreaterThan(meshToGrainUm(1000));
  });

  it('任意连续目数（含非整数）都返回有限值且 C0 连续（相邻小步长跳变极小）', () => {
    let prev = meshToGrainUm(20);
    for (let m = 20.25; m <= 2000; m += 0.25) {
      const g = meshToGrainUm(m);
      expect(Number.isFinite(g)).toBe(true);
      expect(Math.abs(Math.log(g) - Math.log(prev))).toBeLessThan(0.02);
      prev = g;
    }
  });

  it('粗化度 c∈[0,1] 且随目数单调下降', () => {
    let prev = 2;
    for (let m = 20; m <= 2000; m += 10) {
      const c = meshToCoarseness(m);
      expect(c).toBeGreaterThanOrEqual(0);
      expect(c).toBeLessThanOrEqual(1);
      expect(c).toBeLessThanOrEqual(prev + 1e-9);
      prev = c;
    }
  });
});

describe('光学模型 · 连续性与单调性（用户最在意的点）', () => {
  for (const p of ['deep', 'light', 'gradient'] as const) {
    it(`${p} 工艺：20~1200 逐目扫描无跳变、模糊单调下降、清晰度单调上升`, () => {
      const r = continuityReport(p, 0.6, 20, 1200, 1);
      expect(r.samples).toBeGreaterThan(1100);
      expect(r.monotonicBlur).toBe(true);
      expect(r.monotonicClarity).toBe(true);
      // 相邻整数目数的 sigma 跳变必须很小（连续合理）
      expect(r.maxBlurJump).toBeLessThan(0.6);
      expect(r.maxHazeJump).toBeLessThan(0.01);
      expect(r.maxClarityJump).toBeLessThan(0.01);
    });

    it(`${p} 工艺：深浅变化单调（越深越模糊）且连续`, () => {
      let prevSigma = -1;
      let prevHaze = -1;
      for (let d = 0; d <= 1.0001; d += 0.02) {
        const o = computeOptics({ mesh: 240, depth: d, process: p });
        expect(o.blurSigmaPx).toBeGreaterThanOrEqual(prevSigma - 1e-9);
        expect(o.haze).toBeGreaterThanOrEqual(prevHaze - 1e-9);
        expect(Number.isFinite(o.scatterAngleRad)).toBe(true);
        prevSigma = o.blurSigmaPx;
        prevHaze = o.haze;
      }
    });
  }

  it('锚点排序符合工坊常识：60目深雕 ≫ 240目浅砂 > 1000目浅砂', () => {
    const coarseDeep = computeOptics({ mesh: 60, depth: 0.92, process: 'deep' });
    const midLight = computeOptics({ mesh: 240, depth: 0.55, process: 'light' });
    const fineLight = computeOptics({ mesh: 1000, depth: 0.5, process: 'light' });
    expect(coarseDeep.blurSigmaPx).toBeGreaterThan(midLight.blurSigmaPx * 1.8);
    expect(midLight.blurSigmaPx).toBeGreaterThan(fineLight.blurSigmaPx * 1.8);
    expect(coarseDeep.haze).toBeGreaterThan(0.8);
    expect(fineLight.clarity).toBeGreaterThan(midLight.clarity);
    expect(fineLight.haze).toBeLessThan(0.5);
  });

  it('距离缩放：背景物越远模糊斑越大，且被 clamp 在合理范围', () => {
    const near = computeOptics({ mesh: 120, depth: 0.7, process: 'deep', distanceM: 0.3 });
    const far = computeOptics({ mesh: 120, depth: 0.7, process: 'deep', distanceM: 3 });
    expect(far.blurSigmaPx).toBeGreaterThan(near.blurSigmaPx);
    expect(far.blurSigmaPx).toBeLessThanOrEqual(40);
    expect(near.blurSigmaPx).toBeGreaterThanOrEqual(0.6);
  });

  it('三种工艺在同参数下的强度排序：深雕 > 渐变 > 浅砂（roughMul 塑造）', () => {
    const args = { mesh: 180, depth: 0.6 } as const;
    const d = computeOptics({ ...args, process: 'deep' });
    const g = computeOptics({ ...args, process: 'gradient' });
    const l = computeOptics({ ...args, process: 'light' });
    expect(d.roughness).toBeGreaterThan(g.roughness);
    expect(g.roughness).toBeGreaterThan(l.roughness);
    expect(PROCESS_PROFILES.deep.reliefMul).toBeGreaterThan(PROCESS_PROFILES.light.reliefMul);
  });

  it('极端参数不产生 NaN/越界', () => {
    for (const mesh of [1, 5000, NaN, undefined as unknown as number]) {
      for (const depth of [-1, 2, NaN, 0.5]) {
        const o = computeOptics({ mesh, depth, process: 'gradient' });
        for (const v of [o.roughness, o.haze, o.clarity, o.blurSigmaPx, o.scatterAngleDeg]) {
          expect(Number.isFinite(v)).toBe(true);
        }
        expect(o.haze).toBeGreaterThanOrEqual(0);
        expect(o.haze).toBeLessThanOrEqual(0.97);
      }
    }
  });
});
