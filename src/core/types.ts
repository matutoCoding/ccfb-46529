// 全局领域模型：玻璃喷砂刻花方案

export type GlassType = 'ultraWhite' | 'normal'; // 超白 / 普通(浮法)
export type ProcessKind = 'deep' | 'light' | 'gradient'; // 深雕 / 浅砂 / 渐变
export type SceneMode = 'day' | 'night'; // 白天侧光 / 夜间背光
export type FitMode = 'contain' | 'cover' | 'fill';
export type FrameKind = 'none' | 'aluminum' | 'wood' | 'steel';

/** 玻璃规格（每块） */
export interface GlassSpec {
  widthMm: number;
  heightMm: number;
  thicknessMm: number;
  glassType: GlassType;
}

/** 渐变工艺的深浅场定义（沿某方向从 from 到 to） */
export interface GradientSpec {
  axis: 'x' | 'y' | 'radial';
  from: number; // 0..1
  to: number; // 0..1
  invert?: boolean;
}

/** 一个喷砂分区（对应 SVG 中一个可绘制元素 / 一组子路径） */
export interface Zone {
  id: string; // 运行时唯一 id
  sourceId?: string; // SVG 原始元素 id（用于种子方案按 id 匹配工艺）
  name: string;
  tag: string; // path / rect / circle ...
  /** 归一化后的 path d，坐标在 SVG 用户坐标系内 */
  pathD: string;
  /** 元素（含祖先 g）的累积变换矩阵 [a,b,c,d,e,f]，映射 元素局部坐标 -> SVG 根用户坐标 */
  matrix: [number, number, number, number, number, number];
  /** 是否填充喷砂（默认 true） */
  fill: boolean;
  /** 描边喷砂参数（SVG 里的 stroke 线条） */
  stroke?: { width: number; opacity: number };
  enabled: boolean;
  /** 工艺 */
  process: ProcessKind;
  /** 砂粒目数（目，越大砂越细），允许连续值 20..2000 */
  mesh: number;
  /** 喷砂深浅 0..1 */
  depth: number;
  /** 渐变工艺专用 */
  gradient?: GradientSpec;
}

/** SVG 图案在隔断整幅面上的摆放 */
export interface Placement {
  fit: FitMode;
  /** 自动适配之后的额外缩放倍数 */
  scale: number;
  offsetXMm: number;
  offsetYMm: number;
}

export interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Design {
  patternId?: string;
  patternName?: string;
  svgText: string;
  viewBox: ViewBox | null;
  zones: Zone[];
  placement: Placement;
}

export interface Panel extends GlassSpec {
  id: string;
  name: string;
  frame: FrameKind;
}

/** 计价参数（全局可编辑，存 IndexedDB settings） */
export interface PriceRates {
  /** 普通白玻每平米单价，按厚度 mm 索引 */
  glassPerM2ByThickness: Record<number, number>;
  /** 超白玻璃相对普通的倍数 */
  ultraWhiteMultiplier: number;
  /** 三种工艺每平米喷砂加工单价（按喷砂面积） */
  craftPerM2: Record<ProcessKind, number>;
  /** 目数系数：mesh<=base 为 1，到 meshMax 线性到 maxFactor */
  meshSurcharge: { base: number; meshMax: number; maxFactor: number };
  /** 深浅系数 = depthFactorLow + (high-low)*depth */
  depthFactor: { low: number; high: number };
  /** 每套方案的模板/制版费 */
  templateFee: number;
  /** 边框每米单价，按框材 */
  framePerMeter: Record<Exclude<FrameKind, 'none'>, number>;
  /** 安装费每平米（按玻璃总面积） */
  installPerM2: number;
  /** 运输费（每单） */
  transportFee: number;
  /** 最低起做金额（玻璃+加工） */
  minOrder: number;
  /** 税率 0..1 */
  taxRate: number;
  currency: string;
}

export interface SchemeOptions {
  frame: boolean; // 报价是否含边框（面板自身 frame 字段决定做法）
  install: boolean;
  transport: boolean;
}

export interface Scheme {
  id: string;
  code: string; // 订单编号
  customer: string; // 客户
  contact: string;
  title: string; // 项目/屏风名称
  note: string;
  createdAt: number;
  updatedAt: number;
  gapMm: number; // 多块玻璃拼缝宽度
  panels: Panel[];
  design: Design;
  options: SchemeOptions;
  /** 预览偏好场景 */
  scene: SceneMode;
}

/** 预览交互状态（不持久化或部分持久化） */
export interface PreviewState {
  mode: SceneMode;
  /** 临时全局目数覆盖（拖动"目数试探"滑块），null = 用各分区真实值 */
  meshOverride: number | null;
  /** 背景物体到玻璃的距离 m（影响模糊斑大小） */
  distanceM: number;
  zoom: number;
  focusPanelId: string | null;
  panXmm: number;
  panYmm: number;
  showChart?: boolean;
}

export const DEFAULT_RATES: PriceRates = {
  glassPerM2ByThickness: { 5: 88, 6: 105, 8: 132, 10: 168, 12: 208, 15: 268, 19: 360 },
  ultraWhiteMultiplier: 1.75,
  craftPerM2: { light: 168, deep: 318, gradient: 238 },
  meshSurcharge: { base: 240, meshMax: 1000, maxFactor: 1.55 },
  depthFactor: { low: 0.85, high: 1.18 },
  templateFee: 220,
  framePerMeter: { aluminum: 92, wood: 168, steel: 132 },
  installPerM2: 120,
  transportFee: 300,
  minOrder: 800,
  taxRate: 0.03,
  currency: '¥',
};

export const THICKNESS_PRESETS = [5, 6, 8, 10, 12, 15, 19];

/** 常用喷砂目数快捷档 */
export const MESH_PRESETS = [46, 60, 80, 100, 120, 180, 240, 320, 400, 600, 800, 1000];
