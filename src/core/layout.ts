// ============================================================================
// 多块玻璃拼隔断的布局 + SVG 图案到整幅隔断毫米坐标的变换
// 坐标约定：隔断整幅矩形原点在左上角，x 向右、y 向下，单位 mm。
// ============================================================================

import type { Design, Panel, Placement, ViewBox } from './types';
import { IDENTITY_MAT, Mat, multiplyMat, scaleMat, translateMat } from './pathGeometry';

export interface PanelRect {
  panelId: string;
  index: number;
  x: number; // 在整幅隔断中的左上角 x mm
  y: number; // 左上角 y mm（底对齐时可能 >0）
  w: number;
  h: number;
}

export interface PartitionLayout {
  totalW: number;
  totalH: number;
  rects: PanelRect[];
}

/** 多块面板横向排列，块间留拼缝；高度不一时下沿对齐（落地屏风常见） */
export function layoutPanels(panels: Panel[], gapMm: number): PartitionLayout {
  if (panels.length === 0) return { totalW: 0, totalH: 0, rects: [] };
  const totalH = Math.max(...panels.map((p) => p.heightMm));
  const gap = Math.max(0, gapMm);
  const totalW = panels.reduce((s, p) => s + p.widthMm, 0) + gap * (panels.length - 1);
  const rects: PanelRect[] = [];
  let x = 0;
  panels.forEach((p, i) => {
    rects.push({
      panelId: p.id,
      index: i,
      x,
      y: totalH - p.heightMm, // 下沿对齐
      w: p.widthMm,
      h: p.heightMm,
    });
    x += p.widthMm + gap;
  });
  return { totalW, totalH, rects };
}

/** 解析 SVG viewBox（缺失时用 width/height 或 1000×1000） */
export function resolveViewBox(svgText: string): ViewBox | null {
  const m = svgText.match(/<svg[^>]*\bviewBox\s*=\s*["']([^"']+)["']/i);
  if (m) {
    const nums = m[1].trim().split(/[\s,]+/).map(Number);
    if (nums.length === 4 && nums.every(Number.isFinite)) {
      return { x: nums[0], y: nums[1], w: nums[2], h: nums[3] };
    }
  }
  const wm = svgText.match(/<svg[^>]*\bwidth\s*=\s*["']([\d.]+)/i);
  const hm = svgText.match(/<svg[^>]*\bheight\s*=\s*["']([\d.]+)/i);
  if (wm || hm) {
    return { x: 0, y: 0, w: wm ? parseFloat(wm[1]) : 1000, h: hm ? parseFloat(hm[1]) : 1000 };
  }
  return null;
}

/**
 * 图案摆放矩阵：SVG 根用户坐标 -> 隔断整幅 mm 坐标。
 * 支持 contain / cover / fill 三种适配 + 额外缩放 + 毫米偏移。
 */
export function designToMmMatrix(design: Design, totalW: number, totalH: number): Mat {
  const vb: ViewBox = design.viewBox ?? { x: 0, y: 0, w: 1000, h: 1000 };
  const pl: Placement = design.placement ?? { fit: 'contain', scale: 1, offsetXMm: 0, offsetYMm: 0 };
  if (totalW <= 0 || totalH <= 0) return IDENTITY_MAT;

  let s: number;
  if (pl.fit === 'fill') {
    // 非均匀拉伸：用两个方向缩放的复合矩阵
    const sx = (totalW / vb.w) * pl.scale;
    const sy = (totalH / vb.h) * pl.scale;
    // q = (p - vb.origin) * s + centerOffset
    const base = multiplyMat(
      translateMat(totalW / 2 + pl.offsetXMm, totalH / 2 + pl.offsetYMm),
      multiplyMat(scaleMat(sx, sy), translateMat(-(vb.x + vb.w / 2), -(vb.y + vb.h / 2))),
    );
    return base;
  }
  const fit = pl.fit === 'cover' ? Math.max(totalW / vb.w, totalH / vb.h) : Math.min(totalW / vb.w, totalH / vb.h);
  s = fit * pl.scale;
  const drawnW = vb.w * s;
  const drawnH = vb.h * s;
  const ox = (totalW - drawnW) / 2 - vb.x * s + pl.offsetXMm;
  const oy = (totalH - drawnH) / 2 - vb.y * s + pl.offsetYMm;
  // mm = p * s + (ox, oy)
  return [s, 0, 0, s, ox, oy];
}

/** 分区本地坐标 -> 隔断 mm 的组合矩阵 */
export function zoneToMmMatrix(zoneMatrix: Mat, designMat: Mat): Mat {
  return multiplyMat(designMat, zoneMatrix);
}

/** 毫米 -> 图集像素 的缩放（图集长边约 atlasLongSide） */
export function atlasScale(totalW: number, totalH: number, longSide = 2048): number {
  return longSide / Math.max(totalW, totalH, 1);
}
