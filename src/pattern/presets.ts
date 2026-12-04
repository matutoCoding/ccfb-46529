/**
 * 内置图案预设：引用共享 SVG 原文，所有元素带 id 供分区喷砂。
 */
import type { PatternDef } from '../types';
import { uid } from '../store/useStore';
import { BAMBOO, LATTICE, LOTUS, PLUM } from '../data/patternSvg';

function def(name: string, svg: string, regionLabels: [string, string[]][]): PatternDef {
  return {
    id: uid('pat'),
    name,
    svg,
    builtin: true,
    createdAt: Date.now(),
    regions: [
      ...regionLabels.map(([label, elementIds], i) => ({
        id: uid('reg'),
        label,
        elementIds,
        depth: i === 0 ? 0.85 : 0.45,
      })),
      { id: uid('reg'), label: '其余区域（兜底）', elementIds: [], depth: 0.6 },
    ],
  };
}

export const BUILTIN_PATTERNS: PatternDef[] = [
  def('青竹', BAMBOO, [
    ['竹秆', ['stems', 'nodes']],
    ['竹叶', ['leaves']],
  ]),
  def('荷花', LOTUS, [
    ['花瓣莲蓬', ['petals', 'seedpod']],
    ['荷叶荷梗', ['leaf', 'stem']],
  ]),
  def('梅花', PLUM, [
    ['枝干', ['branches']],
    ['花朵', ['blossoms']],
  ]),
  def('回纹格', LATTICE, [
    ['外框', ['frame']],
    ['格心纹样', ['grid', 'motifs']],
  ]),
];
