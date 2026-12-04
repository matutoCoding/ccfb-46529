/**
 * 图案光栅化：导入的 SVG → 磨砂深度纹理画布
 * 输出约定：R 通道 = 区域喷砂深度(0..1)，A 通道 = 图案覆盖 alpha
 * 分区命中规则：SVG 元素 id 命中 region.elementIds；未命中走兜底区域。
 */
import type { PatternDef, PatternRegion } from '../types';

const DEFAULT_DEPTH = 0.6;

/** 解析 SVG 尺寸（viewBox 优先），返回逻辑宽高 */
export function svgSize(svgText: string): { width: number; height: number } {
  const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
  const svg = doc.querySelector('svg');
  if (!svg) throw new Error('文件不是有效的 SVG');
  const vb = svg.getAttribute('viewBox');
  if (vb) {
    const [, , w, h] = vb.split(/[\s,]+/).map(Number);
    if (w > 0 && h > 0) return { width: w, height: h };
  }
  const w = parseFloat(svg.getAttribute('width') || '') || 100;
  const h = parseFloat(svg.getAttribute('height') || '') || 100;
  return { width: w, height: h };
}

/** 收集 SVG 内所有带 id 的元素，供图案编辑页分区选择 */
export function listSvgElementIds(svgText: string): string[] {
  const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
  if (doc.querySelector('parsererror')) throw new Error('SVG 解析失败');
  return Array.from(doc.querySelectorAll('[id]'))
    .map((el) => el.id)
    .filter((id) => id && id.toLowerCase() !== 'svg');
}

function regionFor(elementId: string, regions: PatternRegion[]): PatternRegion | null {
  return regions.find((r) => r.elementIds.includes(elementId)) ?? null;
}

/** 兜底区域：elementIds 为空的那个；没有则用默认深度 */
function fallbackRegion(regions: PatternRegion[]): PatternRegion | null {
  return regions.find((r) => r.elementIds.length === 0) ?? null;
}

/**
 * 把一张 SVG 按区域光栅化成深度纹理。
 * @param sizePx 输出画布边长（短边基准，保持纵横比）
 */
export async function rasterizePattern(pattern: PatternDef, sizePx = 1024): Promise<HTMLCanvasElement> {
  const { width: sw, height: sh } = svgSize(pattern.svg);
  const scale = sizePx / Math.max(sw, sh);
  const W = Math.max(2, Math.round(sw * scale));
  const H = Math.max(2, Math.round(sh * scale));

  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  const outCtx = out.getContext('2d', { willReadFrequently: true })!;
  const outData = outCtx.createImageData(W, H);

  const doc = new DOMParser().parseFromString(pattern.svg, 'image/svg+xml');
  const svg = doc.querySelector('svg')!;
  svg.setAttribute('width', String(W));
  svg.setAttribute('height', String(H));
  const allIds = Array.from(doc.querySelectorAll('[id]')).map((el) => el.id);
  const fb = fallbackRegion(pattern.regions);

  // 逐区域：只保留命中元素（黑填充），其余隐藏，取 alpha 作为覆盖掩码
  const targets: { depth: number; ids: string[] | null }[] = [
    ...pattern.regions
      .filter((r) => r.elementIds.length > 0)
      .map((r) => ({ depth: r.depth, ids: r.elementIds })),
    { depth: fb?.depth ?? DEFAULT_DEPTH, ids: null },
  ];

  for (const target of targets) {
    const clone = doc.cloneNode(true) as Document;
    const els = Array.from(clone.querySelectorAll('*'));
    for (const el of els) {
      const id = el.getAttribute('id');
      if (!id || id === 'svg') continue;
      const hit = target.ids === null ? !allIds.some((x) => regionFor(x, pattern.regions)) : target.ids.includes(id);
      if (hit) {
        el.setAttribute('fill', '#000000');
        el.setAttribute('stroke', '#000000');
        el.removeAttribute('opacity');
      } else {
        el.setAttribute('fill', 'none');
        el.setAttribute('stroke', 'none');
        el.setAttribute('opacity', '0');
      }
    }
    const mask = await drawSvgToCanvas(clone.querySelector('svg')!.outerHTML, W, H);
    const maskCtx = mask.getContext('2d', { willReadFrequently: true })!;
    const maskData = maskCtx.getImageData(0, 0, W, H).data;
    for (let i = 0; i < maskData.length; i += 4) {
      const a = maskData[i + 3] / 255;
      if (a <= 0.01) continue;
      const pi = i;
      // 后画的深区域不覆盖已有更强覆盖：取覆盖度较大者，深度随覆盖写入
      if (a > outData.data[pi + 3] / 255) {
        outData.data[pi] = Math.round(target.depth * 255);
        outData.data[pi + 3] = Math.round(a * 255);
      }
    }
  }
  outCtx.putImageData(outData, 0, 0);
  return out;
}

function drawSvgToCanvas(svgText: string, W: number, H: number): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0, W, H);
      URL.revokeObjectURL(url);
      resolve(c);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('SVG 渲染失败，请检查文件内容'));
    };
    img.src = url;
  });
}
