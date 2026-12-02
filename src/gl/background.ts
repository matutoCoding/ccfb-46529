// ============================================================================
// 玻璃后方场景：用 Canvas2D 程序化绘制一间工作室/展厅。
// 白天 = 侧窗自然光（侧光场景，考验浮雕明暗）；
// 夜间 = 暗房间 + 灯/窗/城市光点（背光场景，考验磨砂发光与模糊）。
// 场景内放置高频率参照物：视力表文字与网格、书架书脊、人物剪影、灯具、花瓶，
// 客户拖动目数时能直观看到这些物体由清晰到柔化的连续过程。
// ============================================================================

import type { SceneMode } from '../core/types';

export const BG_WIDTH = 1600;
export const BG_HEIGHT = 1000;

/** 确定性伪随机（保证截图/测试一致） */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** 视力表 / 文字测试板（高频细节，模糊最容易看出来） */
function drawEyeChart(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, night: boolean): void {
  ctx.save();
  ctx.fillStyle = night ? '#cfd6e4' : '#fbfaf6';
  roundRect(ctx, x, y, w, h, 6);
  ctx.fill();
  ctx.strokeStyle = night ? '#3a4358' : '#c9c2b2';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = night ? '#1c2436' : '#222';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // 顶部大 E
  ctx.font = `bold ${Math.round(h * 0.20)}px Arial, sans-serif`;
  ctx.fillText('E', x + w / 2, y + h * 0.16);
  const rows = [
    { n: 4, size: 0.115 },
    { n: 6, size: 0.085 },
    { n: 8, size: 0.062 },
    { n: 10, size: 0.048 },
  ];
  const chars = ['E', 'F', 'P', 'T', 'O', 'Z', 'L', 'D'];
  rows.forEach((row, ri) => {
    ctx.font = `bold ${Math.round(h * row.size)}px Arial, sans-serif`;
    const ry = y + h * (0.34 + ri * 0.165);
    const gap = w / (row.n + 1);
    for (let i = 0; i < row.n; i++) {
      const ch = chars[(i * 3 + ri * 2) % chars.length];
      ctx.save();
      ctx.translate(x + gap * (i + 1), ry);
      ctx.rotate(((i + ri) % 4) * (Math.PI / 2));
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    }
  });
  // 底部网格线（极高频）
  ctx.strokeStyle = night ? 'rgba(28,36,54,0.5)' : 'rgba(34,34,34,0.45)';
  ctx.lineWidth = 1.5;
  const gy = y + h * 0.9;
  for (let i = 0; i <= 12; i++) {
    const gx = x + (w * i) / 12;
    ctx.beginPath();
    ctx.moveTo(gx, gy - h * 0.05);
    ctx.lineTo(gx, gy + h * 0.05);
    ctx.stroke();
  }
  for (let j = 0; j <= 4; j++) {
    const yy = gy - (h * 0.05 * j) / 2;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.06, yy);
    ctx.lineTo(x + w * 0.94, yy);
    ctx.stroke();
  }
  ctx.restore();
}

/** 站立人物剪影（判断轮廓模糊的主要参照物） */
function drawPerson(ctx: CanvasRenderingContext2D, cx: number, baseY: number, scale: number, color: string, rim?: string): void {
  ctx.save();
  ctx.translate(cx, baseY);
  ctx.scale(scale, scale);
  ctx.fillStyle = color;
  // 腿
  ctx.beginPath();
  ctx.moveTo(-34, -300);
  ctx.lineTo(-12, -300);
  ctx.lineTo(-16, -40);
  ctx.lineTo(-40, -40);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(12, -300);
  ctx.lineTo(34, -300);
  ctx.lineTo(42, -40);
  ctx.lineTo(18, -40);
  ctx.closePath();
  ctx.fill();
  // 鞋
  roundRect(ctx, -46, -46, 40, 18, 7);
  ctx.fill();
  roundRect(ctx, 8, -46, 44, 18, 7);
  ctx.fill();
  // 大衣/身体
  ctx.beginPath();
  ctx.moveTo(-52, -560);
  ctx.quadraticCurveTo(-64, -470, -48, -300);
  ctx.lineTo(48, -300);
  ctx.quadraticCurveTo(64, -470, 52, -560);
  ctx.quadraticCurveTo(0, -590, -52, -560);
  ctx.closePath();
  ctx.fill();
  // 手臂
  ctx.beginPath();
  ctx.moveTo(-48, -552);
  ctx.quadraticCurveTo(-86, -470, -78, -360);
  ctx.lineTo(-56, -356);
  ctx.quadraticCurveTo(-58, -460, -34, -540);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(48, -552);
  ctx.quadraticCurveTo(84, -470, 74, -380);
  ctx.lineTo(52, -376);
  ctx.quadraticCurveTo(58, -460, 34, -540);
  ctx.closePath();
  ctx.fill();
  // 头
  ctx.beginPath();
  ctx.arc(0, -628, 40, 0, Math.PI * 2);
  ctx.fill();
  // 头发
  ctx.beginPath();
  ctx.arc(0, -640, 42, Math.PI * 1.05, Math.PI * 1.95);
  ctx.quadraticCurveTo(30, -600, 18, -596);
  ctx.quadraticCurveTo(0, -612, -18, -596);
  ctx.quadraticCurveTo(-30, -600, -42, -640);
  ctx.fill();
  if (rim) {
    // 背光轮廓光
    ctx.strokeStyle = rim;
    ctx.lineWidth = 5;
    ctx.globalAlpha = 0.8;
    ctx.beginPath();
    ctx.arc(0, -628, 41, -Math.PI * 0.55, Math.PI * 0.15);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(50, -556);
    ctx.quadraticCurveTo(66, -470, 49, -302);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

/** 书架（大量书脊 = 高频细节） */
function drawBookshelf(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, night: boolean): void {
  const rand = rng(20261203);
  ctx.save();
  // 柜体
  const wood = ctx.createLinearGradient(x, y, x + w, y);
  if (night) {
    wood.addColorStop(0, '#241a12');
    wood.addColorStop(1, '#33241a');
  } else {
    wood.addColorStop(0, '#8a5a36');
    wood.addColorStop(1, '#6f4527');
  }
  ctx.fillStyle = wood;
  roundRect(ctx, x, y, w, h, 8);
  ctx.fill();
  const shelves = 5;
  const shelfH = h / shelves;
  const bookColors = night
    ? ['#5b4a6e', '#6e4a4a', '#4a5e6e', '#6e664a', '#4a6e58', '#7a5a3a']
    : ['#a8443c', '#3c6ea8', '#c9a24b', '#4a8a5c', '#7a5aa8', '#b06a3c', '#3f8a8a'];
  for (let s = 0; s < shelves; s++) {
    const sy = y + s * shelfH + shelfH * 0.12;
    const sh = shelfH * 0.72;
    // 背板
    ctx.fillStyle = night ? 'rgba(10,12,20,0.55)' : 'rgba(60,38,20,0.35)';
    ctx.fillRect(x + 12, sy, w - 24, sh);
    // 书
    let bx = x + 20;
    while (bx < x + w - 30) {
      const bw = 10 + rand() * 16;
      const bh = sh * (0.72 + rand() * 0.26);
      ctx.fillStyle = bookColors[Math.floor(rand() * bookColors.length)];
      ctx.fillRect(bx, sy + sh - bh, bw, bh);
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(bx + 2, sy + sh - bh + 6, 2, bh - 12);
      bx += bw + 3 + rand() * 4;
    }
    // 层板
    ctx.fillStyle = night ? '#1c130b' : '#5d3a1f';
    ctx.fillRect(x + 8, y + (s + 1) * shelfH - 8, w - 16, 12);
    // 夜间层板灯带
    if (night) {
      const g = ctx.createLinearGradient(x + 12, 0, x + w - 12, 0);
      g.addColorStop(0, 'rgba(255,190,120,0)');
      g.addColorStop(0.5, 'rgba(255,190,120,0.5)');
      g.addColorStop(1, 'rgba(255,190,120,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x + 12, y + (s + 1) * shelfH - 12, w - 24, 5);
    }
  }
  ctx.restore();
}

/** 落地灯（夜间主要背光光源之一） */
function drawFloorLamp(ctx: CanvasRenderingContext2D, x: number, baseY: number, night: boolean): void {
  ctx.save();
  // 光晕
  if (night) {
    const glow = ctx.createRadialGradient(x, baseY - 560, 10, x, baseY - 560, 320);
    glow.addColorStop(0, 'rgba(255,214,150,0.85)');
    glow.addColorStop(0.35, 'rgba(255,190,110,0.32)');
    glow.addColorStop(1, 'rgba(255,180,90,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - 340, baseY - 920, 680, 700);
  }
  // 灯杆
  ctx.strokeStyle = night ? '#c9b18a' : '#6b6f76';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(x, baseY);
  ctx.lineTo(x, baseY - 540);
  ctx.stroke();
  // 底座
  ctx.fillStyle = night ? '#3a3328' : '#555a61';
  ctx.beginPath();
  ctx.ellipse(x, baseY, 52, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  // 灯罩
  const shadeY = baseY - 600;
  const shade = ctx.createLinearGradient(x - 70, shadeY, x + 70, shadeY);
  if (night) {
    shade.addColorStop(0, '#e8b878');
    shade.addColorStop(0.5, '#ffe3b0');
    shade.addColorStop(1, '#d99e5c');
  } else {
    shade.addColorStop(0, '#e9e4d8');
    shade.addColorStop(0.5, '#f7f3e8');
    shade.addColorStop(1, '#d8d1c0');
  }
  ctx.fillStyle = shade;
  ctx.beginPath();
  ctx.moveTo(x - 78, shadeY + 70);
  ctx.lineTo(x - 46, shadeY);
  ctx.lineTo(x + 46, shadeY);
  ctx.lineTo(x + 78, shadeY + 70);
  ctx.closePath();
  ctx.fill();
  if (night) {
    ctx.fillStyle = 'rgba(255,240,200,0.95)';
    ctx.beginPath();
    ctx.ellipse(x, shadeY + 70, 70, 12, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** 左侧大窗：白天天光 / 夜晚城市灯火 */
function drawWindow(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, night: boolean): void {
  const rand = rng(77);
  ctx.save();
  // 窗外
  const sky = ctx.createLinearGradient(0, y, 0, y + h);
  if (night) {
    sky.addColorStop(0, '#070b18');
    sky.addColorStop(1, '#131c33');
  } else {
    sky.addColorStop(0, '#bfe0f2');
    sky.addColorStop(1, '#eef7fc');
  }
  ctx.fillStyle = sky;
  ctx.fillRect(x, y, w, h);
  // 远处楼群
  let bx = x;
  while (bx < x + w) {
    const bw = 40 + rand() * 70;
    const bh = h * (0.35 + rand() * 0.45);
    ctx.fillStyle = night ? '#0c1326' : '#a9c2d0';
    ctx.fillRect(bx, y + h - bh, bw, bh);
    // 窗灯
    const cols = Math.floor(bw / 14);
    const rows = Math.floor(bh / 20);
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        const lit = rand() > (night ? 0.45 : 0.8);
        if (!lit) continue;
        ctx.fillStyle = night
          ? ['#ffd98a', '#ffb86b', '#9fc4ff'][Math.floor(rand() * 3)]
          : 'rgba(255,255,255,0.7)';
        if (night) {
          ctx.shadowColor = ctx.fillStyle as string;
          ctx.shadowBlur = 8;
        }
        ctx.fillRect(bx + 5 + c * 14, y + h - bh + 8 + r * 20, 7, 10);
        ctx.shadowBlur = 0;
      }
    }
    bx += bw + 6;
  }
  // 月亮/太阳
  if (night) {
    ctx.fillStyle = '#f4f1e2';
    ctx.shadowColor = 'rgba(240,240,220,0.9)';
    ctx.shadowBlur = 40;
    ctx.beginPath();
    ctx.arc(x + w * 0.72, y + h * 0.2, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  } else {
    ctx.fillStyle = 'rgba(255,244,214,0.95)';
    ctx.beginPath();
    ctx.arc(x + w * 0.7, y + h * 0.22, 46, 0, Math.PI * 2);
    ctx.fill();
  }
  // 窗框
  ctx.strokeStyle = night ? '#2b3346' : '#f4f1e8';
  ctx.lineWidth = 14;
  ctx.strokeRect(x, y, w, h);
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(x + w / 2, y);
  ctx.lineTo(x + w / 2, y + h);
  ctx.moveTo(x, y + h / 2);
  ctx.lineTo(x + w, y + h / 2);
  ctx.stroke();
  // 窗台
  ctx.fillStyle = night ? '#222a3c' : '#e3ddcf';
  ctx.fillRect(x - 18, y + h, w + 36, 18);
  ctx.restore();
}

/** 花瓶与花 */
function drawVaseFlowers(ctx: CanvasRenderingContext2D, x: number, baseY: number, night: boolean): void {
  ctx.save();
  // 瓶
  const vase = ctx.createLinearGradient(x - 34, 0, x + 34, 0);
  vase.addColorStop(0, night ? '#2c3e50' : '#7fb3c9');
  vase.addColorStop(0.5, night ? '#46607a' : '#bfe0ea');
  vase.addColorStop(1, night ? '#22303f' : '#6a9db5');
  ctx.fillStyle = vase;
  ctx.beginPath();
  ctx.moveTo(x - 14, baseY - 150);
  ctx.quadraticCurveTo(x - 40, baseY - 110, x - 30, baseY - 40);
  ctx.quadraticCurveTo(x - 24, baseY, x, baseY);
  ctx.quadraticCurveTo(x + 24, baseY, x + 30, baseY - 40);
  ctx.quadraticCurveTo(x + 40, baseY - 110, x + 14, baseY - 150);
  ctx.closePath();
  ctx.fill();
  // 花枝
  const flowerCols = night ? ['#d98aa0', '#c9a0dc', '#e8b878'] : ['#e07a8f', '#c77dd9', '#f0b35e'];
  const tips: Array<[number, number]> = [[-90, -260], [-30, -300], [40, -280], [95, -230], [10, -240]];
  tips.forEach(([dx, dy], i) => {
    ctx.strokeStyle = night ? '#3d5a44' : '#4a7a52';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x, baseY - 148);
    ctx.quadraticCurveTo(x + dx * 0.3, baseY - 220, x + dx, baseY + dy);
    ctx.stroke();
    const fx = x + dx;
    const fy = baseY + dy;
    ctx.fillStyle = flowerCols[i % flowerCols.length];
    for (let p = 0; p < 6; p++) {
      const a = (p / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(fx + Math.cos(a) * 16, fy + Math.sin(a) * 16, 13, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#f5e6a8';
    ctx.beginPath();
    ctx.arc(fx, fy, 9, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

export function drawRoomScene(mode: SceneMode): HTMLCanvasElement {
  const night = mode === 'night';
  const canvas = document.createElement('canvas');
  canvas.width = BG_WIDTH;
  canvas.height = BG_HEIGHT;
  const ctx = canvas.getContext('2d')!;

  // ---- 墙面 ----
  const wall = ctx.createLinearGradient(0, 0, 0, BG_HEIGHT * 0.78);
  if (night) {
    wall.addColorStop(0, '#1a2236');
    wall.addColorStop(1, '#10151f');
  } else {
    wall.addColorStop(0, '#efeae0');
    wall.addColorStop(1, '#d9d2c2');
  }
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, BG_WIDTH, BG_HEIGHT);

  // 墙面护墙板线条
  ctx.strokeStyle = night ? 'rgba(255,255,255,0.05)' : 'rgba(120,105,80,0.18)';
  ctx.lineWidth = 3;
  for (let x = 120; x < BG_WIDTH; x += 260) {
    ctx.strokeRect(x, 120, 180, 560);
  }

  // ---- 地板（透视） ----
  const floorY = 760;
  const floor = ctx.createLinearGradient(0, floorY, 0, BG_HEIGHT);
  if (night) {
    floor.addColorStop(0, '#2b2118');
    floor.addColorStop(1, '#17110b');
  } else {
    floor.addColorStop(0, '#b08968');
    floor.addColorStop(1, '#7c5638');
  }
  ctx.fillStyle = floor;
  ctx.fillRect(0, floorY, BG_WIDTH, BG_HEIGHT - floorY);
  ctx.strokeStyle = night ? 'rgba(0,0,0,0.4)' : 'rgba(70,45,25,0.35)';
  ctx.lineWidth = 2;
  for (let i = -8; i <= 8; i++) {
    ctx.beginPath();
    ctx.moveTo(BG_WIDTH / 2 + i * 120, floorY);
    ctx.lineTo(BG_WIDTH / 2 + i * 320, BG_HEIGHT);
    ctx.stroke();
  }
  for (let y = floorY + 40; y < BG_HEIGHT; y += 46) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(BG_WIDTH, y);
    ctx.stroke();
  }
  // 踢脚线
  ctx.fillStyle = night ? '#232a3c' : '#f2ede2';
  ctx.fillRect(0, floorY - 14, BG_WIDTH, 16);

  // ---- 场景物件（按景深/位置排布） ----
  drawWindow(ctx, 70, 90, 330, 560, night);
  drawEyeChart(ctx, 700, 130, 280, 300, night);
  drawBookshelf(ctx, 1230, 170, 330, 600, night);
  drawFloorLamp(ctx, 1090, 900, night);

  // 窗边光束（白天）
  if (!night) {
    const beam = ctx.createLinearGradient(180, 300, 900, 900);
    beam.addColorStop(0, 'rgba(255,246,220,0.5)');
    beam.addColorStop(1, 'rgba(255,246,220,0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(120, 200);
    ctx.lineTo(380, 200);
    ctx.lineTo(1050, 1000);
    ctx.lineTo(520, 1000);
    ctx.closePath();
    ctx.fill();
  }

  // 中央人物（主要模糊参照物）
  drawPerson(ctx, 640, 905, 1.05, night ? '#0b0e16' : '#41464f', night ? 'rgba(255,205,140,0.85)' : undefined);

  // 玄关柜 + 花瓶
  ctx.fillStyle = night ? '#2a2018' : '#8a5a36';
  roundRect(ctx, 430, 830, 300, 70, 6);
  ctx.fill();
  ctx.fillStyle = night ? '#1c140d' : '#6f4527';
  ctx.fillRect(448, 900, 18, 100);
  ctx.fillRect(694, 900, 18, 100);
  drawVaseFlowers(ctx, 560, 838, night);

  // 右侧绿植
  ctx.save();
  const px = 1180, py = 905;
  ctx.fillStyle = night ? '#241a12' : '#9c6b43';
  roundRect(ctx, px - 44, py - 90, 88, 90, 8);
  ctx.fill();
  const leafCol = night ? '#27402f' : '#3f7a4e';
  ctx.fillStyle = leafCol;
  const rand2 = rng(99);
  for (let i = 0; i < 14; i++) {
    const a = -Math.PI / 2 + (rand2() - 0.5) * 1.8;
    const len = 70 + rand2() * 90;
    ctx.beginPath();
    ctx.ellipse(px + Math.cos(a) * len * 0.5, py - 90 + Math.sin(a) * len * 0.5, 16 + rand2() * 10, len * 0.5, a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 夜间整体压暗 + 灯光氛围叠加
  if (night) {
    const amb = ctx.createRadialGradient(1090, 420, 60, 800, 500, 1100);
    amb.addColorStop(0, 'rgba(255,190,110,0.10)');
    amb.addColorStop(1, 'rgba(0,0,0,0.35)');
    ctx.fillStyle = amb;
    ctx.fillRect(0, 0, BG_WIDTH, BG_HEIGHT);
  } else {
    const amb = ctx.createRadialGradient(300, 300, 100, 800, 500, 1200);
    amb.addColorStop(0, 'rgba(255,255,255,0.12)');
    amb.addColorStop(1, 'rgba(60,50,40,0.10)');
    ctx.fillStyle = amb;
    ctx.fillRect(0, 0, BG_WIDTH, BG_HEIGHT);
  }

  return canvas;
}
