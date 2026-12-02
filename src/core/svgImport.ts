// ============================================================================
// SVG 导入：把用户 SVG 解析为 Design.zones（每个可绘制元素 = 一个可分区）
// 浏览器用 DOMParser；Vitest(happy-dom) 同样走 DOMParser。
// ============================================================================

import type { Design, Placement, Zone } from './types';
import { parseTransformAttr, shapeToPathD, Mat, IDENTITY_MAT, multiplyMat } from './pathGeometry';
import { resolveViewBox } from './layout';

const DRAWABLE_TAGS = new Set([
  'path', 'rect', 'circle', 'ellipse', 'polygon', 'polyline', 'line',
]);

let zoneSeq = 0;
export function nextZoneId(): string {
  zoneSeq += 1;
  return `z${Date.now().toString(36)}_${zoneSeq}`;
}

export interface ParsedSvg {
  viewBox: Design['viewBox'];
  zones: Zone[];
  warnings: string[];
}

function attr(el: Element, name: string): string | null {
  return el.getAttribute(name);
}

/**
 * 解析 SVG 文本。默认给每个分区一套「浅砂 240 目 / 深浅 0.5」参数，
 * 之后用户在编辑页逐区调整，或由种子方案按 id 覆盖。
 */
export function parseSvgToZones(svgText: string, defaults?: Partial<Zone>): ParsedSvg {
  const warnings: string[] = [];
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgText, 'image/svg+xml');
  const errNode = doc.querySelector('parsererror');
  if (errNode) {
    throw new Error('SVG 解析失败：文件可能不是合法的 SVG/XML。' + errNode.textContent?.slice(0, 200));
  }
  const svg = doc.querySelector('svg');
  if (!svg) throw new Error('未找到 <svg> 根元素。');

  const viewBox = resolveViewBox(svgText);
  const zones: Zone[] = [];
  let seq = 0;

  const walk = (el: Element, parentMat: Mat) => {
    const own = parseTransformAttr(attr(el, 'transform'));
    const mat = multiplyMat(parentMat, own);
    const tag = el.tagName.toLowerCase();

    if (DRAWABLE_TAGS.has(tag)) {
      const attrs: Record<string, string | null> = {};
      for (const a of Array.from(el.attributes)) attrs[a.name] = a.value;
      const d = shapeToPathD(tag, attrs);
      if (d && d.trim().length > 0) {
        const fillAttr = attr(el, 'fill');
        const strokeAttr = attr(el, 'stroke');
        const fillNone = fillAttr === 'none';
        const strokeNone = strokeAttr === 'none' || strokeAttr == null && !attr(el, 'stroke-width');
        // SVG 默认 fill 黑色；只有显式 fill="none" 且无可见 stroke 时才跳过
        const hasFill = !fillNone;
        const hasStroke = strokeAttr != null && strokeAttr !== 'none';
        if (!hasFill && !hasStroke) {
          // 纯不可见元素，跳过
        } else {
          seq += 1;
          const sourceId = attr(el, 'id') || attr(el, 'data-name') || attr(el, 'aria-label') || '';
          const label =
            attr(el, 'data-zone-name') ||
            (sourceId && !/^[a-z]+$/i.test(sourceId) ? sourceId : '') ||
            `${tag === 'path' ? '花纹' : '形状'} ${seq}`;
          const sw = parseFloat(attr(el, 'stroke-width') ?? '1');
          const strokeOpacity = parseFloat(attr(el, 'stroke-opacity') ?? '1');
          zones.push({
            id: nextZoneId(),
            sourceId: sourceId || undefined,
            name: label || `分区 ${seq}`,
            tag,
            pathD: d,
            matrix: mat,
            fill: hasFill,
            stroke: hasStroke ? { width: Number.isFinite(sw) ? sw : 1, opacity: Number.isFinite(strokeOpacity) ? strokeOpacity : 1 } : undefined,
            enabled: true,
            process: defaults?.process ?? 'light',
            mesh: defaults?.mesh ?? 240,
            depth: defaults?.depth ?? 0.5,
            gradient: defaults?.gradient,
          });
        }
      } else if (tag !== 'path') {
        warnings.push(`元素 <${tag}> 无法转换为路径，已跳过。`);
      }
    }
    // 递归子节点（g / svg / a / symbol 等）
    for (const child of Array.from(el.children)) walk(child, mat);
  };

  walk(svg, IDENTITY_MAT);

  if (zones.length === 0) {
    warnings.push('没有从 SVG 中提取到可喷砂的图形（path/rect/circle 等）。');
  }
  return { viewBox, zones, warnings };
}

export function createDesignFromSvg(
  svgText: string,
  patternMeta?: { id?: string; name?: string },
  defaults?: Partial<Zone>,
): Design {
  const parsed = parseSvgToZones(svgText, defaults);
  const placement: Placement = { fit: 'contain', scale: 1, offsetXMm: 0, offsetYMm: 0 };
  return {
    patternId: patternMeta?.id,
    patternName: patternMeta?.name,
    svgText,
    viewBox: parsed.viewBox,
    zones: parsed.zones,
    placement,
  };
}

/** 读取文件为文本（SVG 导入入口） */
export function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('文件读取失败'));
    reader.readAsText(file);
  });
}
