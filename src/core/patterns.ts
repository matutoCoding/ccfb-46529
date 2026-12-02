// ============================================================================
// 内置图案库：8 套 SVG，分别对应八个客户测试方案的题材。
// 所有图案都是标准 SVG 文本，会走与用户导入完全相同的解析管线。
// 重复元素（回纹、竹叶、梅花）用 JS 生成 path d，保证分区数量可控。
// ============================================================================

export interface BuiltinPattern {
  id: string;
  name: string;
  desc: string;
  svg: string;
}

/** 透镜形叶片 path（以 (cx,cy) 为中心，len 长、w 宽，angle 度，叶尖朝向 angle） */
function leafD(cx: number, cy: number, len: number, w: number, angleDeg: number): string {
  const a = (angleDeg * Math.PI) / 180;
  const ux = Math.cos(a);
  const uy = Math.sin(a);
  const vx = -uy;
  const vy = ux;
  const tip = { x: cx + ux * len * 0.5, y: cy + uy * len * 0.5 };
  const base = { x: cx - ux * len * 0.5, y: cy - uy * len * 0.5 };
  const c1 = { x: cx + vx * w * 0.5, y: cy + vy * w * 0.5 };
  const c2 = { x: cx - vx * w * 0.5, y: cy - vy * w * 0.5 };
  return `M ${base.x.toFixed(1)} ${base.y.toFixed(1)} Q ${c1.x.toFixed(1)} ${c1.y.toFixed(1)} ${tip.x.toFixed(1)} ${tip.y.toFixed(1)} Q ${c2.x.toFixed(1)} ${c2.y.toFixed(1)} ${base.x.toFixed(1)} ${base.y.toFixed(1)} Z`;
}

/** 五瓣梅花 path（一个元素内含 5 个花瓣子路径） */
function blossomD(cx: number, cy: number, r: number): string {
  let d = '';
  for (let i = 0; i < 5; i++) {
    const a = (i * 72 - 90) * (Math.PI / 180);
    const px = cx + Math.cos(a) * r * 0.62;
    const py = cy + Math.sin(a) * r * 0.62;
    const pr = r * 0.52;
    d += `M ${(px - pr).toFixed(1)} ${py.toFixed(1)} A ${pr.toFixed(1)} ${pr.toFixed(1)} 0 1 0 ${(px + pr).toFixed(1)} ${py.toFixed(1)} A ${pr.toFixed(1)} ${pr.toFixed(1)} 0 1 0 ${(px - pr).toFixed(1)} ${py.toFixed(1)} Z `;
  }
  // 花心
  d += `M ${(cx - r * 0.18).toFixed(1)} ${cy.toFixed(1)} A ${(r * 0.18).toFixed(1)} ${(r * 0.18).toFixed(1)} 0 1 0 ${(cx + r * 0.18).toFixed(1)} ${cy.toFixed(1)} A ${(r * 0.18).toFixed(1)} ${(r * 0.18).toFixed(1)} 0 1 0 ${(cx - r * 0.18).toFixed(1)} ${cy.toFixed(1)} Z`;
  return d;
}

// ---------------------------------------------------------------- 牡丹

const peonySvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1200">
  <path id="po1" d="M 500 190 C 425 200 372 275 390 360 C 402 425 452 460 500 452 C 548 460 598 425 610 360 C 628 275 575 200 500 190 Z"/>
  <path id="po2" d="M 298 295 C 225 292 172 360 186 432 C 198 502 272 524 342 492 C 384 472 392 418 370 378 C 352 342 332 300 298 295 Z"/>
  <path id="po3" d="M 702 295 C 775 292 828 360 814 432 C 802 502 728 524 658 492 C 616 472 608 418 630 378 C 648 342 668 300 702 295 Z"/>
  <path id="po4" d="M 398 520 C 336 540 296 602 328 662 C 358 718 442 702 472 640 C 488 598 456 534 398 520 Z"/>
  <path id="po5" d="M 602 520 C 664 540 704 602 672 662 C 642 718 558 702 528 640 C 512 598 544 534 602 520 Z"/>
  <path id="pi1" d="M 500 328 C 458 334 432 376 444 416 C 456 456 490 472 500 472 C 510 472 544 456 556 416 C 568 376 542 334 500 328 Z"/>
  <path id="pi2" d="M 452 398 C 416 410 408 456 440 482 C 472 502 512 480 506 444 C 500 414 478 394 452 398 Z"/>
  <path id="pi3" d="M 548 398 C 584 410 592 456 560 482 C 528 502 488 480 494 444 C 500 414 522 394 548 398 Z"/>
  <path id="pcenter" d="M 486 420 A 12 12 0 1 0 510 420 A 12 12 0 1 0 486 420 Z M 520 438 A 11 11 0 1 0 542 438 A 11 11 0 1 0 520 438 Z M 458 440 A 11 11 0 1 0 480 440 A 11 11 0 1 0 458 440 Z M 500 452 A 13 13 0 1 0 526 452 A 13 13 0 1 0 500 452 Z M 470 466 A 10 10 0 1 0 490 466 A 10 10 0 1 0 470 466 Z M 514 468 A 10 10 0 1 0 534 468 A 10 10 0 1 0 514 468 Z"/>
  <path id="pstem" d="M 486 600 C 470 760 470 950 450 1150 L 488 1150 C 502 950 506 760 516 600 Z"/>
  <path id="pl1" d="M 470 820 C 380 758 268 770 208 832 C 280 884 392 892 472 840 Z"/>
  <path id="pl2" d="M 530 900 C 622 848 732 860 792 922 C 720 972 608 972 528 930 Z"/>
  <path id="pl3" d="M 470 1000 C 400 958 318 970 268 1022 C 332 1062 422 1062 476 1024 Z"/>
</svg>`;

// ---------------------------------------------------------------- 山水

const landscapeSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900">
  <path id="lsun" d="M 1250 110 A 70 70 0 1 0 1250 250 A 70 70 0 1 0 1250 110 Z"/>
  <path id="lfar" d="M 0 520 C 180 420 300 470 460 400 C 620 330 760 420 900 380 C 1080 330 1200 420 1360 380 C 1480 350 1560 380 1600 360 L 1600 900 L 0 900 Z"/>
  <path id="lmid" d="M 0 640 C 200 560 360 620 560 560 C 760 500 900 600 1100 560 C 1300 520 1450 600 1600 570 L 1600 900 L 0 900 Z"/>
  <path id="lnear" d="M 0 760 C 240 700 420 780 640 740 C 880 695 1080 780 1300 745 C 1440 722 1540 750 1600 740 L 1600 900 L 0 900 Z"/>
  <path id="lpav" d="M 250 610 L 360 610 L 330 575 L 280 575 Z M 272 610 L 272 668 L 338 668 L 338 610 Z M 262 668 L 348 668 L 348 680 L 262 680 Z"/>
  <path id="lboat" d="M 980 838 C 1020 858 1080 858 1120 838 L 1108 862 C 1070 874 1030 874 992 862 Z M 1052 838 L 1052 792 L 1086 838 Z"/>
  <path id="lbird" d="M 700 250 Q 720 232 740 250 Q 760 232 780 250" fill="none" stroke="#000" stroke-width="10" stroke-linecap="round"/>
  <path id="lripple" d="M 120 830 Q 180 818 240 830 T 360 830 M 520 852 Q 580 840 640 852 T 760 852 M 1240 846 Q 1300 834 1360 846 T 1480 846" fill="none" stroke="#000" stroke-width="8" stroke-linecap="round"/>
</svg>`;

// ---------------------------------------------------------------- 蝴蝶花卉

const butterflySvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1100 1100">
  <path id="bf-wlu" d="M 540 470 C 470 300 300 250 210 330 C 120 410 180 560 330 580 C 430 592 510 540 545 500 Z"/>
  <path id="bf-wru" d="M 560 470 C 630 300 800 250 890 330 C 980 410 920 560 770 580 C 670 592 590 540 555 500 Z"/>
  <path id="bf-wll" d="M 535 520 C 470 560 360 620 300 720 C 250 810 360 850 450 780 C 520 725 545 610 548 540 Z"/>
  <path id="bf-wrl" d="M 565 520 C 630 560 740 620 800 720 C 850 810 740 850 650 780 C 580 725 555 610 552 540 Z"/>
  <path id="bf-body" d="M 550 420 C 575 470 575 600 550 660 C 525 600 525 470 550 420 Z"/>
  <path id="bf-ant" d="M 540 430 C 520 380 490 360 460 350 M 560 430 C 580 380 610 360 640 350" fill="none" stroke="#000" stroke-width="9" stroke-linecap="round"/>
  <path id="bf-f1" d="${blossomD(250, 900, 120)}"/>
  <path id="bf-f2" d="${blossomD(850, 920, 100)}"/>
  <path id="bf-leaves" d="${leafD(380, 980, 260, 90, -25)} ${leafD(720, 1000, 240, 85, 205)} ${leafD(550, 1010, 220, 80, 90)}"/>
</svg>`;

// ---------------------------------------------------------------- 回纹格栅

function buildLatticeSvg(): string {
  const W = 1800, H = 900;
  // 外框双线（描边线描，物理线宽随摆放缩放）
  const frame = `M 46 46 H ${W - 46} V ${H - 46} H 46 Z M 96 96 H ${W - 96} V ${H - 96} H 96 Z`;
  // 回字阵列（每个回字为内外两圈线描）
  let hui = '';
  const cell = 150;
  for (let gy = 0; gy < 4; gy++) {
    for (let gx = 0; gx < 10; gx++) {
      const cx = 180 + gx * 146;
      const cy = 180 + gy * 170;
      const s = 104;
      hui += `M ${cx - s / 2} ${cy - s / 2} H ${cx + s / 2} V ${cy + s / 2} H ${cx - s / 2} Z `;
      const s2 = s * 0.46;
      hui += `M ${cx - s2 / 2} ${cy - s2 / 2} H ${cx + s2 / 2} V ${cy + s2 / 2} H ${cx - s2 / 2} Z `;
    }
  }
  // 中央菱形团花（线描）
  const center = `M 900 300 L 1060 450 L 900 600 L 740 450 Z M 900 360 L 990 450 L 900 540 L 810 450 Z M 900 415 A 35 35 0 1 0 900 485 A 35 35 0 1 0 900 415 Z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">
  <path id="lat-frame" d="${frame}" fill="none" stroke="#000" stroke-width="10" stroke-linejoin="miter"/>
  <path id="lat-hui" d="${hui}" fill="none" stroke="#000" stroke-width="6" stroke-linejoin="miter"/>
  <path id="lat-center" d="${center}" fill="none" stroke="#000" stroke-width="10" stroke-linejoin="miter"/>
</svg>`;
}

// ---------------------------------------------------------------- 莲花

const lotusSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1200">
  <path id="lot-outer" d="M 500 300 C 440 320 410 400 430 480 C 450 560 490 600 500 610 C 510 600 550 560 570 480 C 590 400 560 320 500 300 Z M 330 420 C 250 430 200 500 220 580 C 240 650 320 660 380 610 C 420 575 400 470 330 420 Z M 670 420 C 750 430 800 500 780 580 C 760 650 680 660 620 610 C 580 575 600 470 670 420 Z M 420 560 C 360 600 340 680 390 730 C 440 775 500 740 500 680 C 500 630 460 540 420 560 Z M 580 560 C 640 600 660 680 610 730 C 560 775 500 740 500 680 C 500 630 540 540 580 560 Z"/>
  <path id="lot-inner" d="M 500 420 C 460 440 445 500 465 550 C 480 590 500 600 500 600 C 500 600 520 590 535 550 C 555 500 540 440 500 420 Z M 455 470 C 420 490 415 545 445 575 C 470 600 495 585 495 550 C 495 515 485 480 455 470 Z M 545 470 C 580 490 585 545 555 575 C 530 600 505 585 505 550 C 505 515 515 480 545 470 Z"/>
  <path id="lot-leaf1" d="M 180 880 C 120 780 260 720 380 760 C 480 795 470 920 360 950 C 270 975 210 940 180 880 Z M 300 860 L 360 800"/>
  <path id="lot-leaf2" d="M 820 900 C 880 800 740 740 620 780 C 520 815 530 940 640 970 C 730 995 790 960 820 900 Z M 700 880 L 640 820"/>
  <path id="lot-stem" d="M 492 600 C 486 760 492 950 480 1180 L 520 1180 C 510 950 514 760 508 600 Z"/>
  <path id="lot-bud" d="M 760 700 C 730 720 725 770 755 795 C 785 770 790 720 760 700 Z"/>
</svg>`;

// ---------------------------------------------------------------- 竹（宽幅多竿）

function buildBambooSvg(): string {
  const stalks: string[] = [];
  const nodes: string[] = [];
  const leaves: string[] = [];
  const branches: string[] = [];
  const xs = [210, 560, 900, 1240, 1590];
  const tops = [260, 150, 320, 180, 280];
  xs.forEach((x, i) => {
    const top = tops[i];
    const w = 34 - (i % 2) * 6;
    stalks.push(`M ${x - w / 2} 1180 C ${x - w / 2 - 6} 900 ${x - w / 2 + 4} ${top + 200} ${x - w / 2} ${top} L ${x + w / 2} ${top} C ${x + w / 2 + 4} ${top + 200} ${x + w / 2 - 6} 900 ${x + w / 2} 1180 Z`);
    for (let y = 1100; y > top + 80; y -= 170) {
      nodes.push(`M ${x - w / 2 - 7} ${y} L ${x + w / 2 + 7} ${y} L ${x + w / 2 + 7} ${y + 14} L ${x - w / 2 - 7} ${y + 14} Z`);
      // 每节发枝 + 叶
      const side = (Math.floor(y / 170) + i) % 2 === 0 ? 1 : -1;
      const bx = x + side * w * 0.5;
      const by = y + 6;
      const ex = bx + side * (150 + (i % 3) * 40);
      const ey = by - 90 - (i % 2) * 40;
      branches.push(`M ${bx} ${by} Q ${(bx + ex) / 2} ${by - 60} ${ex} ${ey}`);
      for (let k = 0; k < 5; k++) {
        const t = 0.35 + k * 0.16;
        const lx = bx + (ex - bx) * t;
        const ly = by + (ey - by) * t;
        const ang = side > 0 ? -30 - k * 18 : 210 + k * 18;
        leaves.push(leafD(lx, ly, 190 - k * 12, 46, ang));
        leaves.push(leafD(lx + side * 20, ly + 10, 170 - k * 10, 42, ang + (side > 0 ? 35 : -35)));
      }
    }
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1800 1200">
  <path id="bam-stalks" d="${stalks.join(' ')}"/>
  <path id="bam-nodes" d="${nodes.join(' ')}"/>
  <path id="bam-branches" d="${branches.join(' ')}" fill="none" stroke="#000" stroke-width="10" stroke-linecap="round"/>
  <path id="bam-leaves" d="${leaves.join(' ')}"/>
</svg>`;
}

// ---------------------------------------------------------------- 梅花

function buildPlumSvg(): string {
  // 主干与主枝（锥形多边形）
  const branch = [
    'M 560 1400 C 545 1250 560 1100 585 980 C 600 910 590 860 560 820 L 610 810 C 640 870 650 940 640 1010 C 625 1130 640 1280 660 1400 Z',
    'M 590 900 C 500 820 380 760 250 700 L 268 672 C 400 720 520 790 612 872 Z',
    'M 600 860 C 700 780 820 720 980 660 L 996 688 C 840 750 720 810 620 892 Z',
    'M 580 820 C 560 700 580 580 640 470 L 668 486 C 620 600 610 720 622 830 Z',
    'M 420 740 C 380 660 330 600 260 560 L 278 536 C 350 580 404 650 440 724 Z',
    'M 820 740 C 880 660 940 600 1020 560 L 1032 586 C 956 628 900 690 852 760 Z',
  ].join(' ');
  const blossoms = [
    [250, 690, 62], [330, 700, 52], [400, 742, 58], [270, 556, 48],
    [640, 470, 60], [600, 560, 46], [680, 560, 50],
    [980, 660, 64], [900, 700, 50], [1020, 566, 48], [850, 742, 56],
    [560, 820, 54], [620, 880, 44], [470, 820, 46],
  ].map(([x, y, r]) => blossomD(x, y, r)).join(' ');
  const buds = [[300, 640, 16], [460, 700, 14], [700, 500, 15], [940, 640, 14], [1000, 620, 13], [520, 900, 15]]
    .map(([x, y, r]) => `M ${x - r} ${y} A ${r} ${r} 0 1 0 ${x + r} ${y} A ${r} ${r} 0 1 0 ${x - r} ${y} Z`).join(' ');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1400">
  <path id="plum-branch" d="${branch}"/>
  <path id="plum-flowers" d="${blossoms}"/>
  <path id="plum-buds" d="${buds}"/>
</svg>`;
}

// ---------------------------------------------------------------- 现代几何

const geoSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1800 1000">
  <path id="geo-mount" d="M 0 760 L 220 420 L 380 620 L 560 300 L 760 640 L 940 400 L 1120 660 L 1320 360 L 1500 620 L 1660 460 L 1800 700 L 1800 1000 L 0 1000 Z"/>
  <path id="geo-lines" d="M 120 180 L 700 180 M 120 240 L 900 240 M 120 300 L 600 300" fill="none" stroke="#000" stroke-width="16" stroke-linecap="round"/>
  <path id="geo-circle" d="M 1480 260 A 150 150 0 1 0 1480 560 A 150 150 0 1 0 1480 260 Z" fill="none" stroke="#000" stroke-width="14"/>
  <path id="geo-arc" d="M 1180 200 A 220 220 0 0 1 1620 200 M 1240 200 A 160 160 0 0 1 1560 200" fill="none" stroke="#000" stroke-width="14" stroke-linecap="round"/>
  <path id="geo-dots" d="M 120 880 A 26 26 0 1 0 172 880 A 26 26 0 1 0 120 880 Z M 220 880 A 26 26 0 1 0 272 880 A 26 26 0 1 0 220 880 Z M 320 880 A 26 26 0 1 0 372 880 A 26 26 0 1 0 320 880 Z M 420 880 A 26 26 0 1 0 472 880 A 26 26 0 1 0 420 880 Z"/>
</svg>`;

export const BUILTIN_PATTERNS: BuiltinPattern[] = [
  { id: 'peony', name: '富贵牡丹', desc: '多层花瓣 + 枝叶，适合花店/家居屏风', svg: peonySvg },
  { id: 'landscape', name: '山水层峦', desc: '远中近三山 + 亭舟鸟，适合茶室会所', svg: landscapeSvg },
  { id: 'butterfly', name: '蝶舞繁花', desc: '蝴蝶与花，适合婚纱摄影/美妆', svg: butterflySvg },
  { id: 'lattice', name: '回纹格栅', desc: '传统回字阵列 + 团花，适合餐饮隔断', svg: buildLatticeSvg() },
  { id: 'lotus', name: '清雅莲花', desc: '莲花荷叶，适合医美/禅意空间', svg: lotusSvg },
  { id: 'bamboo', name: '竹报平安', desc: '五竿竹与叶，适合律所/办公空间', svg: buildBambooSvg() },
  { id: 'plum', name: '寒梅傲雪', desc: '梅枝渐变 + 繁花，适合客厅屏风', svg: buildPlumSvg() },
  { id: 'geo', name: '现代几何', desc: '折线山形 + 圆弧线条，适合健身/商业空间', svg: geoSvg },
];

export function getPattern(id: string): BuiltinPattern | undefined {
  return BUILTIN_PATTERNS.find((p) => p.id === id);
}
