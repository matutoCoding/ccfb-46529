/**
 * 目数 → 模糊 全量程扫描（人工核对用，不入单测断言）
 * 运行：npx tsx tests/scanGrit.ts
 */
import {
  GRIT_MAX, GRIT_MIN, blurLevel01, blurRadiusMm, directTransmission,
  gritDiameterMm, nightBrightness, scatterAngleRad,
} from '../src/optics/frostModel';

console.log('目数# | 粒径mm | 散射角° | 弥散圆mm | 模糊等级 | 直射分量 | 夜间匀光');
for (let mesh = GRIT_MIN; mesh <= GRIT_MAX; mesh += 10) {
  const d = gritDiameterMm(mesh);
  const ang = (scatterAngleRad(mesh, 0.7, 'shallowSand') * 180) / Math.PI;
  const r = blurRadiusMm(mesh, 0.7, 'shallowSand', 10, 'mid');
  const lvl = blurLevel01(mesh, 0.7, 'shallowSand', 10, 'mid');
  const td = directTransmission(mesh, 0.7, 'shallowSand');
  const nb = nightBrightness(mesh, 0.7, 'shallowSand').diffuse;
  console.log(
    `${String(mesh).padStart(4)} | ${d.toFixed(3)} | ${ang.toFixed(2).padStart(6)} | ${r.toFixed(2).padStart(7)} | ${lvl
      .toFixed(1)
      .padStart(6)} | ${td.toFixed(3).padStart(6)} | ${nb.toFixed(3)}`,
  );
}
const last = GRIT_MAX;
const ang = (scatterAngleRad(last, 0.7, 'shallowSand') * 180) / Math.PI;
console.log(
  `${last} | ${gritDiameterMm(last).toFixed(3)} | ${ang.toFixed(2)} | ${blurRadiusMm(last, 0.7, 'shallowSand', 10).toFixed(2)} | ${blurLevel01(last, 0.7, 'shallowSand', 10).toFixed(1)} | ${directTransmission(last, 0.7, 'shallowSand').toFixed(3)} | ${nightBrightness(last, 0.7, 'shallowSand').diffuse.toFixed(3)}`,
);
