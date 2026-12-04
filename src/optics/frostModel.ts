/**
 * 磨砂玻璃光学模型（本系统的核心）
 * ---------------------------------------------------------------
 * 物理依据（简化的工程模型，非严格波动光学）：
 * 1. 喷砂在玻璃表面形成凹坑，砂粒直径 d(mm) ≈ 16 / 目数（磨料行业
 *    通用近似，如 80# ≈ 0.2mm），仅用于工艺单展示与换算。
 * 2. 凹坑侧壁斜率决定透射光散射角宽。实际喷砂中细砂产生密而小的坑、
 *    粗砂产生疏而大的坑，斜率随目数的变化是次线性的（实测雾度差异
 *    平缓，不会发散到 90°）。因此目数因子取幂律：
 *      g(mesh) = (mesh / 100)^0.7
 *    46#→220# 全程 g 从 0.58 平滑升到 1.74，无饱和、无跳变。
 * 3. 散射角标准差（弧度），核心连续函数：
 *      sigmaRad = atan(SCATTER_K · 工艺增益 · depth · g(mesh))
 *    全程落在约 10°~57° 的物理合理区间内。
 * 4. 透过磨砂面看物体：出射横向偏移（几何弥散圆）
 *      spreadMm = tan(sigmaRad) · thicknessMm · depth · 观察距离系数
 *    厚度越大、散射越强，像越糊。
 * 5. 透射率（TIS 思路，散射能量占比）：
 *      scatterFraction = 1 - exp(-(sigmaRad / SIGMA_REF)^2)
 *    直射分量 tDirect = 1 - scatterFraction·depth，散射分量不丢光、
 *    只改方向，能量守恒由着色器归一化保证。
 * 6. 夜间背光：磨砂面把背光匀化成面发光，亮度 = 背光强度·透射率，
 *    图案深浅区形成明暗对比；同时保留低强度直射分量表现"透灯"感。
 *
 * 所有函数对目数、深度都是连续函数（无分段跳变），目数滑块从 46# 到
 * 220# 全程平滑且不提前饱和：细砂 → 散射角大、模糊半径大、匀光强。
 */

import type { GlassKind, ProcessId, SceneMode, ViewDistance } from '../types';

export const GRIT_MIN = 46;
export const GRIT_MAX = 220;
export const GRIT_REF = 100;
/** 目数幂律指数（<1：次线性，避免细砂段发散饱和） */
export const GRIT_EXP = 0.7;

/** 砂粒直径(mm) ≈ 16 / 目数（工艺单/换算用） */
export function gritDiameterMm(mesh: number): number {
  return 16 / mesh;
}

/** 目数因子：100# 时为 1，全程连续单调 */
export function gritFactor(mesh: number): number {
  return Math.pow(clamp(mesh, GRIT_MIN, GRIT_MAX) / GRIT_REF, GRIT_EXP);
}

/** 散射斜率经验系数（越大整体越糊，标定用） */
export const SCATTER_K = 0.55;
/** TIS 参考角（弧度，约 30°），控制散射能量饱和速度 */
export const SIGMA_REF = 0.52;

/** 工艺对散射的增益与基础深度 */
export const PROCESS_FACTOR: Record<ProcessId, { scatterGain: number; baseDepth: number; label: string }> = {
  // 深雕：凹坑深，散射强、对比硬
  deepCarve: { scatterGain: 1.35, baseDepth: 0.92, label: '深雕' },
  // 浅砂：轻磨砂，散射柔和、保留更多透视
  shallowSand: { scatterGain: 0.8, baseDepth: 0.45, label: '浅砂' },
  // 渐变：按图案 alpha 在 浅砂↔深雕 间插值，渲染层处理
  gradient: { scatterGain: 1.0, baseDepth: 0.68, label: '渐变' },
};

/** 观察者距离系数：离玻璃越远，同样角扩散对应的视觉模糊越大 */
export const DISTANCE_FACTOR: Record<ViewDistance, number> = {
  near: 0.6,
  mid: 1.0,
  far: 1.55,
};

/**
 * 散射角标准差（弧度），核心连续函数。
 * @param mesh     砂粒目数 46~220
 * @param depth    喷砂深浅 0~1（区域 depth × 工艺 depthScale）
 * @param process  工艺
 */
export function scatterAngleRad(mesh: number, depth: number, process: ProcessId): number {
  const d = clamp(depth, 0, 1.2);
  if (d <= 0) return 0;
  const gain = PROCESS_FACTOR[process].scatterGain;
  return Math.atan(SCATTER_K * gain * d * gritFactor(mesh));
}

/** 散射能量占比 0~1（TIS 近似），同样连续 */
export function scatterFraction(mesh: number, depth: number, process: ProcessId): number {
  const sigma = scatterAngleRad(mesh, depth, process);
  return 1 - Math.exp(-((sigma / SIGMA_REF) ** 2));
}

/** 直射（清晰成像）分量 1→0 */
export function directTransmission(mesh: number, depth: number, process: ProcessId): number {
  return clamp(1 - scatterFraction(mesh, depth, process) * clamp(depth, 0, 1), 0.02, 1);
}

/**
 * 模糊半径（mm，玻璃后表面处的等效弥散圆直径）。
 * 用于：① 着色器模糊核半径换算 ② 模板工艺单 ③ 测试连续性。
 */
export function blurRadiusMm(
  mesh: number,
  depth: number,
  process: ProcessId,
  thicknessMm: number,
  distance: ViewDistance = 'mid',
): number {
  const sigma = scatterAngleRad(mesh, depth, process);
  const geometric = Math.tan(sigma) * thicknessMm * clamp(depth, 0, 1);
  return geometric * DISTANCE_FACTOR[distance];
}

/** 把物理模糊半径换算成渲染纹理上的像素核半径 */
export function blurRadiusPx(physicalMm: number, panelWidthMm: number, renderWidthPx: number): number {
  if (panelWidthMm <= 0) return 0;
  return (physicalMm / panelWidthMm) * renderWidthPx;
}

/** 玻璃本体透过率（超白铁含量低，绿边少、透射高） */
export function substrateTransmission(kind: GlassKind, thicknessMm: number): number {
  // 每 10mm 厚度的吸收：普通 3.5%，超白 0.8%
  const absorptionPer10mm = kind === 'ultra' ? 0.008 : 0.035;
  return clamp(1 - absorptionPer10mm * (thicknessMm / 10), 0.85, 0.995);
}

/** 普通玻璃的绿色调（超白趋近无色） */
export function substrateTint(kind: GlassKind): [number, number, number] {
  return kind === 'ultra' ? [0.995, 1.0, 0.995] : [0.93, 1.0, 0.95];
}

/**
 * 夜间背光下，某点的出射亮度系数（相对裸灯）。
 * 磨砂越重 → 直射灯斑越弱、匀光面越亮（能量在散射分量上重新分布）。
 */
export function nightBrightness(mesh: number, depth: number, process: ProcessId): { diffuse: number; direct: number } {
  const sf = scatterFraction(mesh, depth, process);
  return {
    diffuse: clamp(sf * (0.55 + 0.45 * clamp(depth, 0, 1)), 0, 0.98),
    direct: clamp(1 - sf, 0.015, 1),
  };
}

/** 白天侧光下磨砂面的漫反射发白程度（侧光打在凹坑上的 Lambertian 响应） */
export function dayHazeReflectance(mesh: number, depth: number, process: ProcessId): number {
  const sf = scatterFraction(mesh, depth, process);
  return clamp(0.06 + sf * 0.8 * clamp(depth, 0, 1), 0, 0.85);
}

/**
 * 综合模糊等级 0~100（UI 仪表与测试用）。
 * 以同厚度/同距离下「220# 深雕满深度」的弥散圆为满量程归一化，
 * 保证任何配置下目数全程都能铺满 0~100，不会提前饱和。
 */
export function blurLevel01(
  mesh: number,
  depth: number,
  process: ProcessId,
  thicknessMm: number,
  distance: ViewDistance = 'mid',
): number {
  const r = blurRadiusMm(mesh, depth, process, thicknessMm, distance);
  const fullScale = blurRadiusMm(GRIT_MAX, 1, 'deepCarve', thicknessMm, distance);
  return clamp((r / fullScale) * 100, 0, 100);
}

/** 渐变工艺：按图案 alpha 取浅砂/深雕之间的插值深度 */
export function gradientDepth(alpha: number, depthScale = 1): number {
  const lo = PROCESS_FACTOR.shallowSand.baseDepth;
  const hi = PROCESS_FACTOR.deepCarve.baseDepth;
  return (lo + (hi - lo) * clamp(alpha, 0, 1)) * depthScale;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** 场景标签 */
export const SCENE_LABEL: Record<SceneMode, string> = { day: '白天侧光', night: '夜间背光' };
