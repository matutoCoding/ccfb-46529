// ============================================================================
// 八个客户测试方案（工坊真实场景虚构数据）
// 每个方案覆盖不同：行业、块数(1~4)、玻璃厚度/超白、三种工艺、
// 目数跨度 60~600、白天侧光/夜间背光痛点。首次启动写入 IndexedDB。
// ============================================================================

import type { Panel, Scheme, SchemeOptions, SceneMode, Zone, GradientSpec, ProcessKind } from './types';
import { BUILTIN_PATTERNS, getPattern } from './patterns';
import { parseSvgToZones } from './svgImport';

export interface ZonePlan {
  name?: string;
  process?: ProcessKind;
  mesh?: number;
  depth?: number;
  gradient?: GradientSpec;
  enabled?: boolean;
}

export interface CustomerSeed {
  id: string;
  code: string;
  customer: string;
  contact: string;
  title: string;
  note: string;
  patternId: string;
  scene: SceneMode;
  gapMm: number;
  panels: Array<{ name: string; w: number; h: number; t: number; glassType: Panel['glassType']; frame: Panel['frame'] }>;
  options: SchemeOptions;
  /** key 为 SVG 元素 id 或其前缀（取最长匹配） */
  plan: Record<string, ZonePlan>;
  defaults: ZonePlan;
  /** 验收要点（自检页/测试报告用） */
  acceptance: string[];
}

export const CUSTOMER_SEEDS: CustomerSeed[] = [
  {
    id: 'c01',
    code: 'GF-2026-031',
    customer: '王秀兰 · 兰庭花艺',
    contact: '王姐 138****0311',
    title: '门店入口 · 富贵牡丹双扇隔断',
    note: '客户原话：白天看效果图挺好，晚上店里开灯后牡丹像一团白影，花瓣层次全没了。重点核对夜间背光下深雕花瓣(80目)与浅砂叶片(240目)的模糊差异。',
    patternId: 'peony',
    scene: 'night',
    gapMm: 12,
    panels: [
      { name: '左扇', w: 1200, h: 2400, t: 10, glassType: 'ultraWhite', frame: 'aluminum' },
      { name: '右扇', w: 1200, h: 2400, t: 10, glassType: 'ultraWhite', frame: 'aluminum' },
    ],
    options: { frame: true, install: true, transport: true },
    plan: {
      po: { name: '牡丹外层花瓣', process: 'deep', mesh: 80, depth: 0.92 },
      pi: { name: '牡丹内层花瓣', process: 'deep', mesh: 100, depth: 0.85 },
      pcenter: { name: '花蕊', process: 'deep', mesh: 60, depth: 0.95 },
      pstem: { name: '花茎', process: 'light', mesh: 240, depth: 0.5 },
      pl: { name: '叶片', process: 'light', mesh: 240, depth: 0.55 },
    },
    defaults: { name: '牡丹分区', process: 'light', mesh: 240, depth: 0.5 },
    acceptance: ['深雕花瓣粗糙度/模糊显著高于浅砂叶片', '夜间背光下花瓣呈明亮乳白浮雕、叶片柔灰', '双扇拼合后牡丹整体居中连续'],
  },
  {
    id: 'c02',
    code: 'GF-2026-032',
    customer: '陈建国 · 半山茶舍',
    contact: '陈先生 139****0322',
    title: '茶室包间 · 山水层峦屏风',
    note: '茶室要文人气息，要求远山渐变雾化、近山深雕有手感；白天侧光下山势层次要和效果图一致。',
    patternId: 'landscape',
    scene: 'day',
    gapMm: 0,
    panels: [
      { name: '主屏风', w: 2400, h: 1400, t: 8, glassType: 'normal', frame: 'wood' },
    ],
    options: { frame: true, install: true, transport: false },
    plan: {
      lsun: { name: '日轮', process: 'deep', mesh: 120, depth: 0.8 },
      lfar: { name: '远山 · 雾渐变', process: 'gradient', mesh: 180, depth: 0.6, gradient: { axis: 'y', from: 0.85, to: 0.22 } },
      lmid: { name: '中山 · 过渡渐变', process: 'gradient', mesh: 120, depth: 0.6, gradient: { axis: 'y', from: 0.9, to: 0.38 } },
      lnear: { name: '近山 · 深雕', process: 'deep', mesh: 80, depth: 0.95 },
      lpav: { name: '亭台', process: 'deep', mesh: 100, depth: 0.9 },
      lboat: { name: '小舟', process: 'deep', mesh: 120, depth: 0.85 },
      lbird: { name: '飞鸟线', process: 'light', mesh: 240, depth: 0.5 },
      lripple: { name: '水纹线', process: 'light', mesh: 320, depth: 0.45 },
    },
    defaults: { name: '山水分区', process: 'light', mesh: 240, depth: 0.5 },
    acceptance: ['渐变区模糊沿 y 方向连续过渡无台阶', '近山(80目深雕)最模糊、水纹(320浅砂)最清晰', '白天侧光在近山边缘形成浮雕高光'],
  },
  {
    id: 'c03',
    code: 'GF-2026-033',
    customer: '林小梅 · 小梅婚纱摄影',
    contact: '林女士 137****0333',
    title: '婚纱店玄关 · 蝶舞繁花三扇隔断',
    note: '客户要“朦胧高级感”，纠结 320 目会不会太糊、400 目会不会太透；需要拖动目数当场看连续变化。',
    patternId: 'butterfly',
    scene: 'night',
    gapMm: 10,
    panels: [
      { name: '左扇', w: 1000, h: 2600, t: 12, glassType: 'ultraWhite', frame: 'aluminum' },
      { name: '中扇', w: 1000, h: 2600, t: 12, glassType: 'ultraWhite', frame: 'aluminum' },
      { name: '右扇', w: 1000, h: 2600, t: 12, glassType: 'ultraWhite', frame: 'aluminum' },
    ],
    options: { frame: true, install: true, transport: true },
    plan: {
      'bf-w': { name: '蝶翼', process: 'light', mesh: 320, depth: 0.55 },
      bfbody: { name: '蝶身', process: 'deep', mesh: 180, depth: 0.75 },
      bfant: { name: '触角', process: 'light', mesh: 400, depth: 0.4 },
      'bf-f': { name: '繁花', process: 'light', mesh: 400, depth: 0.5 },
      bfleaves: { name: '花叶', process: 'light', mesh: 320, depth: 0.5 },
    },
    defaults: { name: '蝶花分区', process: 'light', mesh: 320, depth: 0.5 },
    acceptance: ['320/400 目区间模糊差异柔和可辨', '目数从 240 拖到 600 模糊连续下降无跳变', '超白 12mm 玻璃底色中性不发绿'],
  },
  {
    id: 'c04',
    code: 'GF-2026-034',
    customer: '赵德柱 · 德柱餐饮',
    contact: '赵老板 135****0344',
    title: '火锅包厢 · 回纹格栅四连隔断',
    note: '四块玻璃拼一面大隔断，回纹要跨块连续；包厢晚上暖光灯下，回纹不能糊成一片也不能太透看见包厢杂乱。',
    patternId: 'lattice',
    scene: 'night',
    gapMm: 12,
    panels: [
      { name: '1号扇', w: 1200, h: 2800, t: 10, glassType: 'normal', frame: 'steel' },
      { name: '2号扇', w: 1200, h: 2800, t: 10, glassType: 'normal', frame: 'steel' },
      { name: '3号扇', w: 1200, h: 2800, t: 10, glassType: 'normal', frame: 'steel' },
      { name: '4号扇', w: 1200, h: 2800, t: 10, glassType: 'normal', frame: 'steel' },
    ],
    options: { frame: true, install: true, transport: true },
    plan: {
      'lat-frame': { name: '外框双线', process: 'light', mesh: 240, depth: 0.5 },
      'lat-hui': { name: '回纹阵列', process: 'deep', mesh: 60, depth: 0.92 },
      'lat-center': { name: '中央团花', process: 'deep', mesh: 80, depth: 0.9 },
    },
    defaults: { name: '回纹分区', process: 'deep', mesh: 80, depth: 0.85 },
    acceptance: ['总宽约 4.8m 四扇整体预览图案不错位', '60目回纹在夜间暖光下乳白厚实', '报价按实际喷砂面积（回纹细线条面积）而非整面'],
  },
  {
    id: 'c05',
    code: 'GF-2026-035',
    customer: '苏婉 · 婉容医疗美容',
    contact: '苏院长 186****0355',
    title: '前台背景 · 清雅莲花双扇',
    note: '医美空间要求干净高级，最在意“柔而不糊”：莲花外层想用 320 目渐变，内层 400 目，需要目数曲线在 300~500 段连续合理。',
    patternId: 'lotus',
    scene: 'day',
    gapMm: 10,
    panels: [
      { name: '左扇', w: 1400, h: 2600, t: 10, glassType: 'ultraWhite', frame: 'aluminum' },
      { name: '右扇', w: 1400, h: 2600, t: 10, glassType: 'ultraWhite', frame: 'aluminum' },
    ],
    options: { frame: true, install: true, transport: true },
    plan: {
      'lot-outer': { name: '莲花外层 · 深浅渐变', process: 'gradient', mesh: 320, depth: 0.6, gradient: { axis: 'y', from: 0.8, to: 0.3 } },
      'lot-inner': { name: '莲花内层', process: 'light', mesh: 400, depth: 0.5 },
      'lot-leaf': { name: '荷叶', process: 'light', mesh: 320, depth: 0.5 },
      'lot-stem': { name: '荷茎', process: 'light', mesh: 240, depth: 0.45 },
      'lot-bud': { name: '花苞 · 渐变', process: 'gradient', mesh: 240, depth: 0.5, gradient: { axis: 'y', from: 0.7, to: 0.35 } },
    },
    defaults: { name: '莲花分区', process: 'light', mesh: 320, depth: 0.5 },
    acceptance: ['300~500 目区间相邻目数模糊跳变极小', '渐变花瓣从深砂到浅砂视觉连续', '白天场景整体通透、玻璃无绿偏'],
  },
  {
    id: 'c06',
    code: 'GF-2026-036',
    customer: '周明远 · 明远律师事务所',
    contact: '周律师 139****0366',
    title: '会议室 · 竹报平安三扇隔断',
    note: '律所风格稳重，白天侧光为主，要求竹节深雕有手感、竹叶浅砂清雅；模板要能直接给喷砂师傅分区施工。',
    patternId: 'bamboo',
    scene: 'day',
    gapMm: 12,
    panels: [
      { name: '左扇', w: 1500, h: 2400, t: 12, glassType: 'normal', frame: 'aluminum' },
      { name: '中扇', w: 1500, h: 2400, t: 12, glassType: 'normal', frame: 'aluminum' },
      { name: '右扇', w: 1500, h: 2400, t: 12, glassType: 'normal', frame: 'aluminum' },
    ],
    options: { frame: true, install: true, transport: false },
    plan: {
      'bam-stalks': { name: '竹竿', process: 'deep', mesh: 120, depth: 0.75 },
      'bam-nodes': { name: '竹节', process: 'deep', mesh: 80, depth: 0.9 },
      'bam-branches': { name: '竹枝 · 渐变线', process: 'gradient', mesh: 180, depth: 0.5, gradient: { axis: 'x', from: 0.7, to: 0.35 } },
      'bam-leaves': { name: '竹叶', process: 'light', mesh: 240, depth: 0.55 },
    },
    defaults: { name: '竹分区', process: 'light', mesh: 240, depth: 0.5 },
    acceptance: ['侧光下竹节(80目深雕)边缘有明显浮雕明暗', '竹叶细密但不噪点化', '导出模板含 4 类分区工艺标注'],
  },
  {
    id: 'c07',
    code: 'GF-2026-037',
    customer: '吴桂芳 · 桂芳家居',
    contact: '吴阿姨 136****0377',
    title: '客厅 · 寒梅傲雪单扇屏风',
    note: '家里晚上落地灯加顶灯，阿姨最关心开灯后梅花是不是“一朵朵亮出来”而不是糊成一团；梅枝要从粗到细渐变。',
    patternId: 'plum',
    scene: 'night',
    gapMm: 0,
    panels: [
      { name: '屏风', w: 2000, h: 2200, t: 8, glassType: 'normal', frame: 'wood' },
    ],
    options: { frame: true, install: false, transport: true },
    plan: {
      'plum-branch': { name: '梅枝 · 粗细渐变', process: 'gradient', mesh: 120, depth: 0.6, gradient: { axis: 'y', from: 0.95, to: 0.25 } },
      'plum-flowers': { name: '梅花', process: 'deep', mesh: 100, depth: 0.9 },
      'plum-buds': { name: '花苞', process: 'deep', mesh: 80, depth: 0.95 },
    },
    defaults: { name: '梅花分区', process: 'deep', mesh: 100, depth: 0.85 },
    acceptance: ['夜间背光梅花(100目)呈一个个柔和亮斑', '梅枝深度沿 y 连续变化无断层', '单扇 2×2.2m 报价与模板尺寸为毫米级 1:1'],
  },
  {
    id: 'c08',
    code: 'GF-2026-038',
    customer: '郑浩 · 浩克健身会所',
    contact: '郑教练 150****0388',
    title: '更衣室 · 现代几何四扇隔断',
    note: '年轻客户要现代感，会所晚上灯光偏冷、有霓虹；要求深雕折线有力量感、细圆环用 600 目保持线条干净。',
    patternId: 'geo',
    scene: 'night',
    gapMm: 12,
    panels: [
      { name: '1号扇', w: 1200, h: 2400, t: 8, glassType: 'ultraWhite', frame: 'aluminum' },
      { name: '2号扇', w: 1200, h: 2400, t: 8, glassType: 'ultraWhite', frame: 'aluminum' },
      { name: '3号扇', w: 1200, h: 2400, t: 8, glassType: 'ultraWhite', frame: 'aluminum' },
      { name: '4号扇', w: 1200, h: 2400, t: 8, glassType: 'ultraWhite', frame: 'aluminum' },
    ],
    options: { frame: true, install: true, transport: true },
    plan: {
      'geo-mount': { name: '几何山形块面', process: 'deep', mesh: 60, depth: 0.9 },
      'geo-lines': { name: '平行粗线', process: 'deep', mesh: 80, depth: 0.85 },
      'geo-circle': { name: '细圆环', process: 'light', mesh: 600, depth: 0.4 },
      'geo-arc': { name: '弧线 · 渐变', process: 'gradient', mesh: 180, depth: 0.5, gradient: { axis: 'x', from: 0.8, to: 0.3 } },
      'geo-dots': { name: '圆点阵列', process: 'light', mesh: 400, depth: 0.5 },
    },
    defaults: { name: '几何分区', process: 'light', mesh: 240, depth: 0.5 },
    acceptance: ['600目圆环在预览中仍保持可辨的环形而非光斑', '60目山形块面重度模糊乳白', '夜间冷色调背光下两种质感对比明确'],
  },
];

/** 按 sourceId 最长前缀匹配应用工艺计划 */
function applyPlan(zones: Zone[], seed: CustomerSeed): Zone[] {
  const mapped = zones.map((z) => {
    const sid = z.sourceId ?? '';
    let bestKey: string | null = null;
    for (const key of Object.keys(seed.plan)) {
      if (sid === key || sid.startsWith(key)) {
        if (bestKey === null || key.length > bestKey.length) bestKey = key;
      }
    }
    const p: ZonePlan = bestKey ? seed.plan[bestKey] : seed.defaults;
    return {
      ...z,
      name: p.name ?? z.name,
      process: p.process ?? z.process,
      mesh: p.mesh ?? z.mesh,
      depth: p.depth ?? z.depth,
      gradient: p.gradient ? { ...p.gradient } : z.gradient,
      enabled: p.enabled ?? z.enabled,
    };
  });
  // 同组（同名）多个分区追加序号，便于列表/报价/预览区分
  const nameCount = new Map<string, number>();
  const nameSeen = new Map<string, number>();
  for (const z of mapped) nameCount.set(z.name, (nameCount.get(z.name) ?? 0) + 1);
  for (const z of mapped) {
    if ((nameCount.get(z.name) ?? 0) > 1) {
      const n = (nameSeen.get(z.name) ?? 0) + 1;
      nameSeen.set(z.name, n);
      z.name = `${z.name} ${n}`;
    }
  }
  return mapped;
}

/** 构造全部八个客户方案（纯数据，不触碰存储） */
export function buildSeedSchemes(now: number = Date.now()): Scheme[] {
  return CUSTOMER_SEEDS.map((seed, i) => {
    const pattern = getPattern(seed.patternId) ?? BUILTIN_PATTERNS[0];
    const parsed = parseSvgToZones(pattern.svg, {
      process: seed.defaults.process ?? 'light',
      mesh: seed.defaults.mesh ?? 240,
      depth: seed.defaults.depth ?? 0.5,
    });
    const zones = applyPlan(parsed.zones, seed);
    const panels: Panel[] = seed.panels.map((p, j) => ({
      id: `${seed.id}-p${j + 1}`,
      name: p.name,
      widthMm: p.w,
      heightMm: p.h,
      thicknessMm: p.t,
      glassType: p.glassType,
      frame: p.frame,
    }));
    return {
      id: seed.id,
      code: seed.code,
      customer: seed.customer,
      contact: seed.contact,
      title: seed.title,
      note: seed.note,
      createdAt: now - (8 - i) * 86400000,
      updatedAt: now - i * 3600000,
      gapMm: seed.gapMm,
      panels,
      design: {
        patternId: pattern.id,
        patternName: pattern.name,
        svgText: pattern.svg,
        viewBox: parsed.viewBox,
        zones,
        placement: { fit: 'contain', scale: 1, offsetXMm: 0, offsetYMm: 0 },
      },
      options: { ...seed.options },
      scene: seed.scene,
    } satisfies Scheme;
  });
}
