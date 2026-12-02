// ============================================================================
// 图案编辑画布：用与图集烘焙相同的变换链，把分区画成“喷砂效果示意”
// （乳白填充强度来自 optics.haze，工艺色描边），并提供点击分区命中测试。
// ============================================================================

import type { Scheme, Zone } from '../core/types';
import { designToMmMatrix, layoutPanels, zoneToMmMatrix } from '../core/layout';
import { computeOptics } from '../core/optics';
import { flattenPath, Mat, Vec2 } from '../core/pathGeometry';

export const PROCESS_COLOR: Record<Zone['process'], string> = {
  deep: '#1d4ed8',
  light: '#b48a4e',
  gradient: '#7c3aed',
};

export interface EditorView {
  cssW: number;
  cssH: number;
  scale: number; // mm -> CSS px
  ox: number; // mm 原点在 CSS px 中的偏移
  oy: number;
  dpr: number;
}

export function computeEditorView(canvas: HTMLCanvasElement, scheme: Scheme): EditorView {
  const layout = layoutPanels(scheme.panels, scheme.gapMm);
  const cssW = canvas.clientWidth || 800;
  const aspect = layout.totalW / Math.max(1, layout.totalH);
  const cssH = Math.max(380, Math.min(760, cssW / aspect));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.style.height !== `${Math.round(cssH)}px`) canvas.style.height = `${Math.round(cssH)}px`;
  if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
  }
  const scale = Math.min(cssW / layout.totalW, cssH / layout.totalH) * 0.95;
  const ox = (cssW - layout.totalW * scale) / 2;
  const oy = (cssH - layout.totalH * scale) / 2;
  return { cssW, cssH, scale, ox, oy, dpr };
}

function pointInPolygon(p: Vec2, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y;
    const xj = poly[j].x, yj = poly[j].y;
    const intersect = yi > p.y !== yj > p.y && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  let t = len2 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const cx = a.x + t * dx;
  const cy = a.y + t * dy;
  return Math.hypot(p.x - cx, p.y - cy);
}

/** 命中测试：返回点击到的最上层分区（坐标为鼠标 CSS 像素） */
export function hitTestZone(
  canvas: HTMLCanvasElement,
  scheme: Scheme,
  event: MouseEvent | { clientX: number; clientY: number },
  view: EditorView,
): Zone | null {
  const rect = canvas.getBoundingClientRect();
  const mx = event.clientX - rect.left;
  const my = event.clientY - rect.top;
  const mm: Vec2 = { x: (mx - view.ox) / view.scale, y: (my - view.oy) / view.scale };
  const layout = layoutPanels(scheme.panels, scheme.gapMm);
  const designMat = designToMmMatrix(scheme.design, layout.totalW, layout.totalH);
  const tol = 7 / view.scale; // 7 CSS px -> mm
  const zones = [...scheme.design.zones].reverse();
  for (const z of zones) {
    if (!z.enabled) continue;
    const m: Mat = zoneToMmMatrix(z.matrix ?? [1, 0, 0, 1, 0, 0], designMat);
    const subs = flattenPath(z.pathD);
    for (const sub of subs) {
      const pts = sub.map((p) => ({ x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] }));
      if (z.fill !== false && pointInPolygon(mm, pts)) return z;
      if (z.stroke) {
        for (let i = 1; i < pts.length; i++) {
          if (distToSegment(mm, pts[i - 1], pts[i]) <= tol + (z.stroke.width * Math.hypot(m[0], m[1]))) return z;
        }
      }
    }
  }
  return null;
}

export function drawEditorCanvas(
  canvas: HTMLCanvasElement,
  scheme: Scheme,
  selectedId: string | null,
  hoverId: string | null,
): EditorView {
  const ctx = canvas.getContext('2d')!;
  const view = computeEditorView(canvas, scheme);
  const { dpr, scale, ox, oy } = view;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);

  const layout = layoutPanels(scheme.panels, scheme.gapMm);
  const designMat = designToMmMatrix(scheme.design, layout.totalW, layout.totalH);
  const px = (css: number) => css / scale;

  // ---- 玻璃面板 ----
  layout.rects.forEach((r, i) => {
    const p = scheme.panels[i];
    ctx.save();
    ctx.fillStyle = p?.glassType === 'ultraWhite' ? 'rgba(232,246,250,0.9)' : 'rgba(223,236,244,0.85)';
    ctx.strokeStyle = '#8fa9bc';
    ctx.lineWidth = px(1.5);
    const rr = 6;
    ctx.beginPath();
    ctx.roundRect(r.x, r.y, r.w, r.h, rr);
    ctx.fill();
    ctx.stroke();
    // 厚度/类型标注
    ctx.fillStyle = '#54708a';
    ctx.font = `700 ${px(13)}px "Microsoft YaHei", sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(`${p?.name ?? `面板${i + 1}`} ${r.w}×${r.h}  ${p?.thicknessMm}mm ${p?.glassType === 'ultraWhite' ? '超白' : '普通'}`, r.x + px(10), r.y + px(8));
    ctx.restore();
  });

  // ---- 分区图案 ----
  for (const z of scheme.design.zones) {
    const m = zoneToMmMatrix(z.matrix ?? [1, 0, 0, 1, 0, 0], designMat);
    const depthForOpt = z.process === 'gradient' && z.gradient ? (z.gradient.from + z.gradient.to) / 2 : z.depth;
    const opt = computeOptics({ mesh: z.mesh, depth: depthForOpt, process: z.process });
    const color = PROCESS_COLOR[z.process];
    const path = new Path2D(z.pathD);

    ctx.save();
    ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
    if (!z.enabled) {
      ctx.globalAlpha = 0.22;
    }
    if (z.fill !== false) {
      // 乳白喷砂示意：雾度越高越白
      ctx.fillStyle = `rgba(255,255,255,${(0.30 + 0.55 * opt.haze).toFixed(3)})`;
      ctx.fill(path);
      ctx.strokeStyle = color;
      ctx.globalAlpha = z.enabled ? 0.95 : 0.3;
      ctx.lineWidth = px(1.6) / Math.max(0.2, Math.hypot(m[0], m[1]));
      ctx.stroke(path);
    }
    if (z.stroke) {
      ctx.strokeStyle = color;
      ctx.globalAlpha = z.enabled ? 0.95 : 0.3;
      ctx.lineWidth = z.stroke.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke(path);
    }
    ctx.restore();

    // 选中 / 悬停高亮（在 mm 坐标系重描一次）
    if (z.enabled && (z.id === selectedId || z.id === hoverId)) {
      ctx.save();
      ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
      const isSel = z.id === selectedId;
      ctx.strokeStyle = isSel ? '#0e7fa8' : '#38bdf8';
      ctx.lineWidth = (isSel ? px(3.2) : px(2)) / Math.max(0.2, Math.hypot(m[0], m[1]));
      ctx.setLineDash(isSel ? [px(10) / Math.hypot(m[0], m[1]), px(6) / Math.hypot(m[0], m[1])] : []);
      ctx.shadowColor = 'rgba(14,127,168,0.55)';
      ctx.shadowBlur = isSel ? 12 : 6;
      ctx.stroke(path);
      ctx.restore();
    }
  }

  // ---- 选中分区名称标签 ----
  const sel = scheme.design.zones.find((z) => z.id === selectedId);
  if (sel) {
    const m = zoneToMmMatrix(sel.matrix ?? [1, 0, 0, 1, 0, 0], designMat);
    const subs = flattenPath(sel.pathD);
    const pts = subs.flat().map((p) => ({ x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] }));
    let minX = Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of pts) { minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
    const label = `${sel.name} · ${sel.process === 'deep' ? '深雕' : sel.process === 'light' ? '浅砂' : '渐变'} · ${Math.round(sel.mesh)}目`;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); // 回到 CSS 像素画标签
    ctx.font = '700 12px "Microsoft YaHei", sans-serif';
    const tw = ctx.measureText(label).width;
    const lx = Math.max(8, Math.min(ox + minX * scale - 8, view.cssW - tw - 24));
    // 默认标在分区上方；若太靠画布顶部（会与面板标注重叠）则翻到分区下方
    let ly = oy + minY * scale - 30;
    if (ly < 44) ly = oy + maxY * scale + 10;
    ly = Math.min(ly, view.cssH - 34);
    ctx.fillStyle = '#0e7fa8';
    roundRectCss(ctx, lx, ly - 4, tw + 16, 24, 7);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, lx + 8, ly + 8);
    ctx.restore();
  }

  return view;
}

function roundRectCss(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
