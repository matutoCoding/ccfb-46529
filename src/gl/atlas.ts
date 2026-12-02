// ============================================================================
// 磨砂参数图集烘焙：把整幅隔断的所有分区栅格化为一张 RGBA8 纹理
//   R=局部深度  G=粗化度(目数映射)  B=工艺 roughMul/1.25  A=覆盖
// 渐变分区用 32 段 CanvasGradient 沿指定轴编码深度场；
// 之后每帧由 WebGL 着色器按同构光学公式求模糊/雾度/法线，
// 预览页拖动目数覆盖滑块时只需一个 uniform，无需重新烘焙。
// ============================================================================

import type { Scheme, Zone } from '../core/types';
import { atlasScale, designToMmMatrix, layoutPanels, zoneToMmMatrix } from '../core/layout';
import { meshToCoarseness, PROCESS_PROFILES } from '../core/optics';
import { flattenPath, boundsOf, IDENTITY_MAT, Mat } from '../core/pathGeometry';

export interface AtlasResult {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  /** mm -> 图集像素比例 */
  pxPerMm: number;
}

function procEncode(z: Zone): number {
  return Math.min(1, PROCESS_PROFILES[z.process].roughMul / 1.25);
}

/** 在 path 本地坐标中求渐变轴端点（沿分区包围盒） */
function gradientEndpoints(z: Zone): { x0: number; y0: number; x1: number; y1: number } | null {
  if (z.process !== 'gradient' || !z.gradient) return null;
  const subs = flattenPath(z.pathD);
  const pts = subs.flat();
  const b = boundsOf(pts);
  if (!b) return null;
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  if (z.gradient.axis === 'x') return { x0: b.minX, y0: cy, x1: b.maxX, y1: cy };
  if (z.gradient.axis === 'y') return { x0: cx, y0: b.minY, x1: cx, y1: b.maxY };
  const r = Math.max(b.w, b.h) / 2;
  return { x0: cx - r, y0: cy, x1: cx + r, y1: cy };
}

export function bakeParamAtlas(scheme: Scheme, longSide = 2048): AtlasResult {
  const layout = layoutPanels(scheme.panels, scheme.gapMm);
  const k = atlasScale(layout.totalW, layout.totalH, longSide);
  const W = Math.max(2, Math.round(layout.totalW * k));
  const H = Math.max(2, Math.round(layout.totalH * k));

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: false })!;
  ctx.clearRect(0, 0, W, H);

  const designMat = designToMmMatrix(scheme.design, layout.totalW, layout.totalH);
  const pxMat = (m: Mat): Mat => [m[0] * k, m[1] * k, m[2] * k, m[3] * k, m[4] * k, m[5] * k];

  for (const z of scheme.design.zones) {
    if (!z.enabled) continue;
    const mmMat = zoneToMmMatrix(z.matrix ?? IDENTITY_MAT, designMat);
    const ctm = pxMat(mmMat);
    ctx.setTransform(ctm[0], ctm[1], ctm[2], ctm[3], ctm[4], ctm[5]);

    const c = meshToCoarseness(z.mesh);
    const bEnc = procEncode(z);
    const rSolid = Math.round(clamp01(z.depth) * 255);
    const g8 = Math.round(clamp01(c) * 255);
    const b8 = Math.round(clamp01(bEnc) * 255);

    const path = new Path2D(z.pathD);
    const gradEp = gradientEndpoints(z);

    let style: string | CanvasGradient;
    if (gradEp && z.gradient) {
      // 32 段停点编码深度场；Canvas 渐变随当前 CTM 变换，与路径同坐标系
      const grad = ctx.createLinearGradient(gradEp.x0, gradEp.y0, gradEp.x1, gradEp.y1);
      const from = z.gradient.invert ? z.gradient.to : z.gradient.from;
      const to = z.gradient.invert ? z.gradient.from : z.gradient.to;
      const STOPS = 32;
      for (let i = 0; i <= STOPS; i++) {
        const t = i / STOPS;
        const depth = from + (to - from) * t;
        const r8 = Math.round(clamp01(depth) * 255);
        grad.addColorStop(t, `rgb(${r8},${g8},${b8})`);
      }
      style = grad;
    } else {
      style = `rgb(${rSolid},${g8},${b8})`;
    }

    if (z.fill !== false) {
      ctx.fillStyle = style;
      ctx.fill(path);
    }
    if (z.stroke) {
      ctx.strokeStyle = style;
      ctx.lineWidth = z.stroke.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke(path);
    }
  }

  // 复位变换，避免外部误用
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return { canvas, width: W, height: H, pxPerMm: k };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
