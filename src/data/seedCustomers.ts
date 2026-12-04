/**
 * 八个客户测试方案 —— 覆盖单块/多联、三种工艺、超白/普通、日夜场景、
 * 不同目数与厚度的组合，用于目数-模糊连续性的批量验证与演示。
 */
import type { Project } from '../types';
import { BAMBOO, LATTICE, LOTUS, PLUM } from './patternSvg';
import { uid } from '../store/useStore';

interface Seed {
  customer: string;
  project: Omit<Project, 'id' | 'createdAt' | 'updatedAt'> & { createdAt: number };
}

function pat(name: string, svg: string, regionLabels: [string, string[], number][], id: string): Project['patterns'][number] {
  return {
    id,
    name,
    svg,
    createdAt: 0,
    builtin: true,
    regions: [
      ...regionLabels.map(([label, elementIds, depth]) => ({ id: uid('reg'), label, elementIds, depth })),
      { id: uid('reg'), label: '其余区域（兜底）', elementIds: [], depth: 0.6 },
    ],
  };
}

const bamboo = (id: string) =>
  pat('青竹', BAMBOO, [
    ['竹秆', ['stems', 'nodes'], 0.9],
    ['竹叶', ['leaves'], 0.5],
  ], id);
const lotus = (id: string) =>
  pat('荷花', LOTUS, [
    ['花瓣莲蓬', ['petals', 'seedpod'], 0.85],
    ['荷叶荷梗', ['leaf', 'stem'], 0.4],
  ], id);
const plum = (id: string) =>
  pat('梅花', PLUM, [
    ['枝干', ['branches'], 0.88],
    ['花朵', ['blossoms'], 0.5],
  ], id);
const lattice = (id: string) =>
  pat('回纹格', LATTICE, [
    ['外框', ['frame'], 0.95],
    ['格心纹样', ['grid', 'motifs'], 0.55],
  ], id);

function pnl(id: string, w: number, h: number, patternId: string | null): Project['panels'][number] {
  return { id, widthMm: w, heightMm: h, patternId };
}

export const SEED_CUSTOMERS: Seed[] = [
  {
    customer: '茗韵茶楼',
    project: {
      customer: '茗韵茶楼', name: '大堂三连屏风·青竹', createdAt: Date.parse('2026-11-02'),
      thicknessMm: 10, glassKind: 'ultra', gapMm: 10,
      panels: [pnl('s1p1', 800, 2200, 's1bamboo'), pnl('s1p2', 800, 2200, 's1bamboo'), pnl('s1p3', 800, 2200, 's1bamboo')],
      patterns: [bamboo('s1bamboo')],
      process: { process: 'shallowSand', gritMesh: 120, depthScale: 1 },
      scene: 'day', viewDistance: 'mid', nightBacklight: 1, daySideLight: 0.8,
      note: '大堂正对窗户，白天侧光为主；夜间补灯带',
    },
  },
  {
    customer: '云栖酒店',
    project: {
      customer: '云栖酒店', name: '客房卫浴隔断·荷花', createdAt: Date.parse('2026-11-08'),
      thicknessMm: 8, glassKind: 'ultra', gapMm: 6,
      panels: [pnl('s2p1', 1200, 2050, 's2lotus')],
      patterns: [lotus('s2lotus')],
      process: { process: 'gradient', gritMesh: 150, depthScale: 1 },
      scene: 'night', viewDistance: 'near', nightBacklight: 1.2, daySideLight: 0.7,
      note: '夜间背光为主要展示场景，要求花瓣边缘柔和',
    },
  },
  {
    customer: '静山禅院',
    project: {
      customer: '静山禅院', name: '玄关二联·梅花深雕', createdAt: Date.parse('2026-11-15'),
      thicknessMm: 12, glassKind: 'clear', gapMm: 8,
      panels: [pnl('s3p1', 700, 2400, 's3plum'), pnl('s3p2', 700, 2400, 's3plum')],
      patterns: [plum('s3plum')],
      process: { process: 'deepCarve', gritMesh: 60, depthScale: 1.1 },
      scene: 'day', viewDistance: 'far', nightBacklight: 0.9, daySideLight: 0.9,
      note: '粗砂深雕，要求刀感硬朗、白天纹理清晰',
    },
  },
  {
    customer: '兰庭私宅',
    project: {
      customer: '兰庭私宅', name: '书房玻璃移门·回纹格', createdAt: Date.parse('2026-11-20'),
      thicknessMm: 8, glassKind: 'ultra', gapMm: 5,
      panels: [pnl('s4p1', 900, 2100, 's4lattice'), pnl('s4p2', 900, 2100, 's4lattice')],
      patterns: [lattice('s4lattice')],
      process: { process: 'shallowSand', gritMesh: 180, depthScale: 0.9 },
      scene: 'night', viewDistance: 'mid', nightBacklight: 1.1, daySideLight: 0.6,
      note: '细砂浅砂，夜间希望格心匀光不刺眼',
    },
  },
  {
    customer: '锦绣餐厅',
    project: {
      customer: '锦绣餐厅', name: '包间四联隔断·青竹', createdAt: Date.parse('2026-11-25'),
      thicknessMm: 10, glassKind: 'clear', gapMm: 12,
      panels: [pnl('s5p1', 650, 2300, 's5bamboo'), pnl('s5p2', 650, 2300, 's5bamboo'), pnl('s5p3', 650, 2300, 's5bamboo'), pnl('s5p4', 650, 2300, 's5bamboo')],
      patterns: [bamboo('s5bamboo')],
      process: { process: 'gradient', gritMesh: 100, depthScale: 1 },
      scene: 'night', viewDistance: 'far', nightBacklight: 1.3, daySideLight: 0.7,
      note: '四联大隔断，验收看整体拼接与夜间透光',
    },
  },
  {
    customer: '沐清浴室柜厂',
    project: {
      customer: '沐清浴室柜厂', name: '柜门板样·荷花（光板对照）', createdAt: Date.parse('2026-12-01'),
      thicknessMm: 5, glassKind: 'ultra', gapMm: 4,
      panels: [pnl('s6p1', 550, 1800, 's6lotus'), pnl('s6p2', 550, 1800, null)],
      patterns: [lotus('s6lotus')],
      process: { process: 'shallowSand', gritMesh: 220, depthScale: 0.85 },
      scene: 'day', viewDistance: 'near', nightBacklight: 0.8, daySideLight: 0.75,
      note: '最细目数样片，与光板并排对照透光差异',
    },
  },
  {
    customer: '鸿韵会所',
    project: {
      customer: '鸿韵会所', name: '走廊端景·梅花超白厚板', createdAt: Date.parse('2026-12-03'),
      thicknessMm: 15, glassKind: 'ultra', gapMm: 0,
      panels: [pnl('s7p1', 1100, 2600, 's7plum')],
      patterns: [plum('s7plum')],
      process: { process: 'deepCarve', gritMesh: 80, depthScale: 1.2 },
      scene: 'night', viewDistance: 'mid', nightBacklight: 1.4, daySideLight: 0.65,
      note: '15mm 厚板，检验厚度对模糊的放大效应',
    },
  },
  {
    customer: '归园民宿',
    project: {
      customer: '归园民宿', name: '庭院挡屏·普通玻璃青竹', createdAt: Date.parse('2026-12-04'),
      thicknessMm: 6, glassKind: 'clear', gapMm: 10,
      panels: [pnl('s8p1', 1000, 1800, 's8bamboo'), pnl('s8p2', 1000, 1800, 's8bamboo'), pnl('s8p3', 1000, 1800, null)],
      patterns: [bamboo('s8bamboo')],
      process: { process: 'shallowSand', gritMesh: 46, depthScale: 1 },
      scene: 'day', viewDistance: 'far', nightBacklight: 0.7, daySideLight: 0.95,
      note: '最粗目数样片，户外侧光看粗砂肌理',
    },
  },
];

export function buildSeedProjects(): Project[] {
  return SEED_CUSTOMERS.map((s, i) => ({
    ...s.project,
    id: `seed_proj_${i + 1}`,
    updatedAt: s.project.createdAt,
  }));
}
