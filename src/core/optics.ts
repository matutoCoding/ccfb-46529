// ============================================================================
// 磨砂玻璃光学模型（核心）
// ----------------------------------------------------------------------------
// 链路：砂粒目数( mesh，目越大砂越细 )
//   -> 砂粒中位粒径 grainUm (对数空间标定表插值，C0 连续)
//   -> 表面粗化度 coarseness / roughness (与喷砂深浅、工艺叠加，全平滑函数)
//   -> 透射散射角 scatterAngle、雾度 haze、清晰度 clarity
//   -> 预览 PSF 模糊 sigma（随背景距离线性缩放）
//
// 设计目标（用户最在意的一点）：
//   模糊程度随目数变化必须【连续、单调、合理】——
//   相邻目数之间没有跳变；目数越大（砂越细）模糊越轻、越通透；
//   喷砂越深、粗砂、深雕工艺 -> 越模糊越乳白。
//
// 本文件是唯一的数值真相源：Vitest 对它做连续性/单调性/八客户锚点测试；
// WebGL 着色器中的 GLSL 是同一组公式的逐行移植（见 src/gl/opticsGlsl.ts），
// 工艺页曲线与数值读数也全部来自这里。
// ============================================================================

import type { ProcessKind } from './types';

export const clamp = (v: number, lo: number, hi: number): number =>
  v < lo ? lo : v > hi ? hi : v;

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** 常用喷砂磨料标定表：[目数, 典型中位粒径 μm]（棕刚玉/金刚砂类，工坊经验值） */
const GRAIN_TABLE: ReadonlyArray<readonly [number, number]> = [
  [20, 850], [24, 710], [30, 600], [36, 500], [40, 450], [46, 400],
  [60, 280], [80, 200], [100, 160], [120, 125], [150, 100], [180, 80],
  [220, 70], [240, 60], [280, 55], [320, 45], [360, 40], [400, 38],
  [500, 30], [600, 25], [800, 18], [1000, 13], [1200, 10], [1500, 8], [2000, 6],
];

const GRAIN_FINE_UM = GRAIN_TABLE[GRAIN_TABLE.length - 1][1]; // 6
const GRAIN_COARSE_UM = GRAIN_TABLE[0][1]; // 850

/** 目数 -> 砂粒粒径 μm。在 log(mesh)-log(grain) 空间分段线性插值，端点外按斜率外推。 */
export function meshToGrainUm(mesh: number): number {
  const m = clamp(Number.isFinite(mesh) ? mesh : 240, 12, 4000);
  const t = GRAIN_TABLE;
  if (m <= t[0][0]) {
    const [m0, g0] = t[0];
    const [m1, g1] = t[1];
    const k = (Math.log(m) - Math.log(m0)) / (Math.log(m1) - Math.log(m0));
    return Math.exp(lerp(Math.log(g0), Math.log(g1), k));
  }
  const last = t.length - 1;
  if (m >= t[last][0]) {
    const [m0, g0] = t[last - 1];
    const [m1, g1] = t[last];
    const k = (Math.log(m) - Math.log(m0)) / (Math.log(m1) - Math.log(m0));
    return Math.exp(lerp(Math.log(g0), Math.log(g1), k));
  }
  for (let i = 0; i < last; i++) {
    const [m0, g0] = t[i];
    const [m1, g1] = t[i + 1];
    if (m >= m0 && m <= m1) {
      const k = (Math.log(m) - Math.log(m0)) / (Math.log(m1) - Math.log(m0));
      return Math.exp(lerp(Math.log(g0), Math.log(g1), k));
    }
  }
  return 60;
}

/** 粒径 -> 粗化度 c∈[0,1]：1 = 最粗砂（最粗砺、最散射），0 = 最细砂。 */
export function grainToCoarseness(grainUm: number): number {
  const g = clamp(grainUm, GRAIN_FINE_UM * 0.5, GRAIN_COARSE_UM * 1.2);
  return clamp(
    (Math.log(g) - Math.log(GRAIN_FINE_UM)) /
      (Math.log(GRAIN_COARSE_UM) - Math.log(GRAIN_FINE_UM)),
    0,
    1,
  );
}

/** 目数 -> 粗化度（便捷入口） */
export function meshToCoarseness(mesh: number): number {
  return grainToCoarseness(meshToGrainUm(mesh));
}

export interface ProcessProfile {
  kind: ProcessKind;
  label: string;
  /** 对综合粗糙度的倍率（深雕最重，浅砂最轻） */
  roughMul: number;
  /** 浮雕高度倍率（供侧光法线 shading / 模板工艺说明） */
  reliefMul: number;
  /** 散射增益 */
  scatterMul: number;
  /** 推荐默认目数 */
  meshDefault: number;
  /** 推荐默认深浅 0..1 */
  depthDefault: number;
  /** 推荐目数区间 [细? 注意目数大=细] -> [minMesh, maxMesh] */
  meshRange: [number, number];
  desc: string;
}

export const PROCESS_PROFILES: Record<ProcessKind, ProcessProfile> = {
  deep: {
    kind: 'deep',
    label: '深雕',
    roughMul: 1.18,
    reliefMul: 1.0,
    scatterMul: 1.0,
    meshDefault: 80,
    depthDefault: 0.88,
    meshRange: [46, 180],
    desc: '粗砂高压多次雕刻，纹路深、立体感强，表面散射最重，开灯后花纹呈明亮乳白浮雕。',
  },
  light: {
    kind: 'light',
    label: '浅砂',
    roughMul: 0.72,
    reliefMul: 0.32,
    scatterMul: 0.92,
    meshDefault: 240,
    depthDefault: 0.42,
    meshRange: [180, 600],
    desc: '细砂浅喷，表面均匀如雾，透光柔化但仍能辨认后方物体轮廓，适合淡雅花纹。',
  },
  gradient: {
    kind: 'gradient',
    label: '渐变',
    roughMul: 0.95,
    reliefMul: 0.72,
    scatterMul: 0.97,
    meshDefault: 180,
    depthDefault: 0.6,
    meshRange: [80, 400],
    desc: '喷砂深浅沿方向连续过渡（深雕→浅砂→清玻），模糊与乳白度随位置平滑变化。',
  },
};

/** 模型常量（与 src/gl/opticsGlsl.ts 中的移植保持一致） */
export const OPTICS_CONST = {
  ANGLE_MIN_RAD: 0.012, // 最细腻表面的残余散射角
  ANGLE_MAX_RAD: 0.46, // 粗砂深雕的特征散射角
  HAZE_GAIN: 2.4,
  CLARITY_GAIN: 2.1,
  /** 标准预览（背景纹理 1600×1000、背景距离 0.8m）下的 PSF sigma（背景纹理像素） */
  BLUR_SIGMA_BASE_PX: 1.4,
  BLUR_SIGMA_GAIN_PX: 26,
  BLUR_POWER: 1.1,
  REF_DISTANCE_M: 0.8,
  MAX_SIGMA_PX: 40,
};

export interface OpticsInput {
  mesh: number;
  /** 局部喷砂深浅 0..1（渐变分区为该像素处的插值深度） */
  depth: number;
  process: ProcessKind;
  /** 玻璃后方物体距离 m（影响模糊斑尺度），默认 0.8 */
  distanceM?: number;
}

export interface OpticsResult {
  grainUm: number;
  coarseness: number; // 0..1
  depthDrive: number; // 深度塑形后的驱动量 0..1
  roughness: number; // 综合粗糙度 0..1（已 clamp）
  scatterAngleRad: number; // 特征透射散射角
  scatterAngleDeg: number;
  haze: number; // 雾度 0..1：漫射光占比 / 乳白程度
  clarity: number; // 透视清晰度 0..1：后方图像可辨认程度
  transmission: number; // 粗略总透射率 0..1
  blurSigmaPx: number; // 预览 PSF sigma（背景纹理像素，已含距离缩放与 clamp）
  relief: number; // 浮雕强度 0..1（roughness * reliefMul）
}

/**
 * 核心求值。对任意连续 mesh / depth 返回一组连续合理的光学量。
 * 单调性（固定其余参数）：
 *   mesh ↑（砂变细） -> grain↓ coarseness↓ -> roughness↓ -> blur/haze↓ clarity↑
 *   depth ↑          -> roughness↑ -> blur/haze↑ clarity↓
 */
export function computeOptics(input: OpticsInput): OpticsResult {
  const mesh = input.mesh;
  const depth = clamp(Number.isFinite(input.depth) ? input.depth : 0.5, 0, 1);
  const profile = PROCESS_PROFILES[input.process] ?? PROCESS_PROFILES.light;
  const distanceM = clamp(input.distanceM ?? OPTICS_CONST.REF_DISTANCE_M, 0.15, 6);

  const grainUm = meshToGrainUm(mesh);
  const c = grainToCoarseness(grainUm);

  // 深浅：0 = 未喷（清玻），1 = 喷足；pow 让低深浅段也有细腻可控的变化
  const depthDrive = Math.pow(depth, 0.85);

  // 综合粗糙度：粗化度与深浅是相乘关系（任一为 0 即无磨砂），工艺倍率做整体塑造
  const roughness = clamp(
    Math.pow(c, 0.8) * Math.pow(depthDrive, 0.9) * profile.roughMul,
    0,
    1,
  );

  const angleT = Math.pow(roughness, 1.25);
  const scatterAngleRad =
    OPTICS_CONST.ANGLE_MIN_RAD +
    (OPTICS_CONST.ANGLE_MAX_RAD - OPTICS_CONST.ANGLE_MIN_RAD) * angleT * profile.scatterMul;

  const haze = clamp(1 - Math.exp(-OPTICS_CONST.HAZE_GAIN * Math.pow(roughness, 1.1)), 0, 0.97);
  const clarity = clamp(Math.exp(-OPTICS_CONST.CLARITY_GAIN * Math.pow(roughness, 1.05)), 0, 1);
  const transmission = clamp(0.93 - 0.36 * haze, 0.5, 0.94);

  // 屏幕空间 PSF：标准条件曲线 + 背景距离线性缩放（距离越远，散射造成的错位越大）
  const sigmaRef =
    OPTICS_CONST.BLUR_SIGMA_BASE_PX +
    OPTICS_CONST.BLUR_SIGMA_GAIN_PX * Math.pow(roughness, OPTICS_CONST.BLUR_POWER);
  const distScale = distanceM / OPTICS_CONST.REF_DISTANCE_M;
  const blurSigmaPx = clamp(sigmaRef * distScale, 0.6, OPTICS_CONST.MAX_SIGMA_PX);

  const relief = clamp(roughness * profile.reliefMul, 0, 1);

  return {
    grainUm,
    coarseness: c,
    depthDrive,
    roughness,
    scatterAngleRad,
    scatterAngleDeg: (scatterAngleRad * 180) / Math.PI,
    haze,
    clarity,
    transmission,
    blurSigmaPx,
    relief,
  };
}

/** 目数扫描曲线（工艺页图表 / 测试用） */
export function sampleMeshCurve(
  process: ProcessKind,
  depth: number,
  meshes: number[],
  distanceM = OPTICS_CONST.REF_DISTANCE_M,
): OpticsResult[] {
  return meshes.map((m) => computeOptics({ mesh: m, depth, process, distanceM }));
}

/** 人读的目数档位描述 */
export function meshDescription(mesh: number): { label: string; grain: number; feel: string } {
  const g = meshToGrainUm(mesh);
  let feel: string;
  if (mesh <= 80) feel = '粗砂：颗粒感强、坑深，磨砂厚重，后方物体基本只剩光影';
  else if (mesh <= 150) feel = '中粗砂：散射强，轮廓模糊成块，适合深雕与重磨砂';
  else if (mesh <= 240) feel = '中砂：雾面均匀，物体轮廓柔化可辨，通用喷砂档位';
  else if (mesh <= 400) feel = '细砂：细腻柔雾，文字与轮廓轻微发虚，浅砂常用';
  else if (mesh <= 800) feel = '超细砂：近缎面质感，通透度高，仅轻度柔化';
  else feel = '极细砂：接近酸蚀蒙砂，光感柔和，几乎不遮挡轮廓';
  return { label: `${Math.round(mesh)}目`, grain: Math.round(g), feel };
}

/**
 * 连续性自检：在 [m0,m1] 上以 step 扫描，返回最大相邻跳变等指标。
 * 供 Vitest 与浏览器自检页共用。
 */
export function continuityReport(
  process: ProcessKind,
  depth: number,
  m0 = 20,
  m1 = 2000,
  step = 1,
): {
  maxBlurJump: number;
  maxHazeJump: number;
  maxClarityJump: number;
  monotonicBlur: boolean; // mesh 增大时 blur 应不增
  monotonicClarity: boolean; // mesh 增大时 clarity 应不减
  samples: number;
} {
  const meshes: number[] = [];
  for (let m = m0; m <= m1 + 1e-9; m += step) meshes.push(Math.round(m * 100) / 100);
  const rs = sampleMeshCurve(process, depth, meshes);
  let maxBlurJump = 0;
  let maxHazeJump = 0;
  let maxClarityJump = 0;
  let monotonicBlur = true;
  let monotonicClarity = true;
  for (let i = 1; i < rs.length; i++) {
    maxBlurJump = Math.max(maxBlurJump, Math.abs(rs[i].blurSigmaPx - rs[i - 1].blurSigmaPx));
    maxHazeJump = Math.max(maxHazeJump, Math.abs(rs[i].haze - rs[i - 1].haze));
    maxClarityJump = Math.max(maxClarityJump, Math.abs(rs[i].clarity - rs[i - 1].clarity));
    // 允许浮点误差
    if (rs[i].blurSigmaPx > rs[i - 1].blurSigmaPx + 1e-9) monotonicBlur = false;
    if (rs[i].clarity < rs[i - 1].clarity - 1e-9) monotonicClarity = false;
  }
  return { maxBlurJump, maxHazeJump, maxClarityJump, monotonicBlur, monotonicClarity, samples: rs.length };
}
