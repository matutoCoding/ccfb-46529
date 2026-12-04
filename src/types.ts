/**
 * 全局领域模型 —— 方案 / 图案 / 工艺 / 预览 / 报价共用
 * 尺寸单位统一：毫米(mm)，面积换算在报价层处理
 */

/** 玻璃基片种类 */
export type GlassKind = 'ultra' | 'clear'; // 超白 / 普通

/** 喷砂工艺 */
export type ProcessId = 'deepCarve' | 'shallowSand' | 'gradient'; // 深雕 / 浅砂 / 渐变

/** 预览场景 */
export type SceneMode = 'day' | 'night'; // 白天侧光 / 夜间背光

/** 背景物体距离（决定几何模糊量） */
export type ViewDistance = 'near' | 'mid' | 'far';

/** 图案分区：同一张 SVG 里按元素 id 分组，单独设喷砂深浅 */
export interface PatternRegion {
  id: string;
  /** 命中 SVG 元素的方式：元素 id 列表（空表示兜底区域） */
  elementIds: string[];
  /** 喷砂深浅 0.2 ~ 1 */
  depth: number;
  /** 区域显示名（出现在工艺单上） */
  label: string;
}

export interface PatternDef {
  id: string;
  name: string;
  /** 原始 SVG 文本（用户导入或内置预设） */
  svg: string;
  regions: PatternRegion[];
  createdAt: number;
  builtin?: boolean;
}

/** 单块玻璃 */
export interface GlassPanel {
  id: string;
  widthMm: number;
  heightMm: number;
  /** 该块使用的图案 id（null = 光板） */
  patternId: string | null;
}

export interface ProcessSettings {
  process: ProcessId;
  /** 砂粒目数 46# ~ 220#，连续可调 */
  gritMesh: number;
  /** 深雕深度倍率补偿（工艺页可调） */
  depthScale: number;
}

export interface Project {
  id: string;
  customer: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  // 1. 玻璃尺寸 / 厚度 / 种类
  thicknessMm: number;
  glassKind: GlassKind;
  gapMm: number; // 拼缝
  panels: GlassPanel[];
  // 2/3. 图案与工艺
  patterns: PatternDef[];
  process: ProcessSettings;
  // 4/5. 预览参数
  scene: SceneMode;
  viewDistance: ViewDistance;
  nightBacklight: number; // 0~1.5 背光强度
  daySideLight: number; // 0~1 侧光强度
  note?: string;
}

export interface PriceRule {
  currency: string;
  basePerM2: number; // 基础喷砂单价
  processExtra: Record<ProcessId, number>; // 工艺加价 /m²
  ultraExtraPerM2: number; // 超白加价 /m²
  thicknessExtraPerMm: number; // 超过基准厚度每 mm 加价 /m²
  baseThicknessMm: number;
  panelJointDiscount: number; // 多联折扣（每增加一块减的比例，封顶）
  panelJointDiscountCap: number;
  minCharge: number; // 每单最低收费
}

export interface QuoteLine {
  label: string;
  areaM2: number;
  unitPrice: number;
  amount: number;
}

export interface QuoteResult {
  lines: QuoteLine[];
  totalAreaM2: number;
  discount: number;
  subtotal: number;
  total: number;
  rule: PriceRule;
}
