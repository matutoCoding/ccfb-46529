/**
 * 模板文件导出 —— 给喷砂师傅的施工文件
 * ① 1:1 SVG 工艺模板（含尺寸标注、目数、深度、分区工艺说明）
 * ② JSON 工艺单（机器/人工通用数据）
 */
import { gritDiameterMm } from '../optics/frostModel';
import { PROCESS_LABEL } from '../quote/pricing';
import type { Project, PatternDef, PatternRegion } from '../types';

function esc(s: string): string {
  return s.replace(/[<>&'"]/g, (c) =>
    ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!,
  );
}

/** 给单块玻璃生成带标注的 SVG 模板（mm 坐标系，可直接按 1:1 打印/刻模） */
export function buildTemplateSvg(project: Project, pattern: PatternDef | null, panelIndex: number): string {
  const panel = project.panels[panelIndex];
  const W = panel.widthMm;
  const H = panel.heightMm;
  const lines: string[] = [];
  lines.push(
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}">`,
    `<rect x="0" y="0" width="${W}" height="${H}" fill="white" stroke="black" stroke-width="0.5"/>`,
  );

  if (pattern) {
    // 内缩 20mm 安全边距后嵌入原图
    const margin = 20;
    lines.push(
      `<g transform="translate(${margin},${margin}) scale(${(W - margin * 2) / svgW(pattern.svg) || 1},${
        (H - margin * 2) / svgH(pattern.svg) || 1
      })">`,
      pattern.svg.replace(/<\?xml[^>]*\?>/g, '').replace(/<svg[^>]*>/, '').replace('</svg>', ''),
      `</g>`,
    );
    lines.push(...regionAnnotations(pattern.regions, W, H, margin));
  }

  // 尺寸标注
  lines.push(
    `<g font-family="sans-serif" font-size="6" fill="black">`,
    `<line x1="0" y1="${H + 12}" x2="${W}" y2="${H + 12}" stroke="black" stroke-width="0.3"/>`,
    `<text x="${W / 2}" y="${H + 22}" text-anchor="middle">宽 ${W} mm</text>`,
    `<line x1="${W + 12}" y1="0" x2="${W + 12}" y2="${H}" stroke="black" stroke-width="0.3"/>`,
    `<text x="${W + 22}" y="${H / 2}" transform="rotate(90 ${W + 22} ${H / 2})" text-anchor="middle">高 ${H} mm</text>`,
    `</g>`,
  );

  // 工艺说明栏
  const gritD = gritDiameterMm(project.process.gritMesh).toFixed(3);
  lines.push(
    `<g font-family="sans-serif" font-size="7" fill="black">`,
    `<text x="0" y="${H + 40}">客户：${esc(project.customer)}　方案：${esc(project.name)}　第 ${panelIndex + 1}/${
      project.panels.length
    } 块</text>`,
    `<text x="0" y="${H + 52}">工艺：${PROCESS_LABEL[project.process.process]}　砂粒：${
      project.process.gritMesh
    }# (粒径≈${gritD}mm)　玻璃：${project.glassKind === 'ultra' ? '超白' : '普通'} ${
      project.thicknessMm
    }mm　深度倍率：${project.process.depthScale.toFixed(2)}</text>`,
    `</g>`,
    `</svg>`,
  );
  return lines.join('\n');
}

function regionAnnotations(regions: PatternRegion[], W: number, H: number, margin: number): string[] {
  const out: string[] = [];
  regions.forEach((r, i) => {
    const y = H + 64 + i * 10;
    out.push(
      `<text x="0" y="${y}" font-family="sans-serif" font-size="6" fill="black">分区「${esc(
        r.label,
      )}」深度 ${(r.depth * 100).toFixed(0)}%，元素：${esc(r.elementIds.join(', ') || '兜底区域')}</text>`,
    );
  });
  void W;
  void margin;
  return out;
}

function svgW(svg: string): number {
  const m = svg.match(/viewBox="[\s\d.,-]*?([\d.]+)\s+([\d.]+)"/);
  if (m) return Number(m[1]);
  return parseFloat(svg.match(/width="([\d.]+)/)?.[1] || '100');
}
function svgH(svg: string): number {
  const m = svg.match(/viewBox="[\s\d.,-]*?([\d.]+)\s+([\d.]+)"/);
  if (m) return Number(m[2]);
  return parseFloat(svg.match(/height="([\d.]+)/)?.[1] || '100');
}

/** 机器可读工艺单 */
export function buildJobJson(project: Project): string {
  return JSON.stringify(
    {
      specVersion: 1,
      exportedAt: new Date().toISOString(),
      customer: project.customer,
      project: project.name,
      glass: {
        kind: project.glassKind,
        thicknessMm: project.thicknessMm,
        gapMm: project.gapMm,
        panels: project.panels.map((p) => ({ widthMm: p.widthMm, heightMm: p.heightMm, patternId: p.patternId })),
      },
      process: {
        ...project.process,
        processLabel: PROCESS_LABEL[project.process.process],
        gritDiameterMm: Number(gritDiameterMm(project.process.gritMesh).toFixed(4)),
      },
      patterns: project.patterns.map((p) => ({
        id: p.id,
        name: p.name,
        regions: p.regions.map((r) => ({ label: r.label, elementIds: r.elementIds, depth: r.depth })),
      })),
    },
    null,
    2,
  );
}

export function downloadText(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  triggerDownload(URL.createObjectURL(blob), filename);
}

function triggerDownload(url: string, filename: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
