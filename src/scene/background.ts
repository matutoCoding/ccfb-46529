/**
 * 背景场景生成：隔着玻璃看到的"后面的物体"
 * 白天侧光：客厅剪影（家具/绿植/窗框）+ 侧向光斑
 * 夜间背光：灯箱/灯带暖光 + 植物剪影，用于检验开灯后的匀光与透灯
 * 全部用 Canvas2D 程序化绘制，输出带 mipmap 的背景纹理源。
 */
import type { SceneMode } from '../types';

export function renderBackground(scene: SceneMode, W = 1024, H = 1024, seed = 7): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const rnd = mulberry32(seed);
  if (scene === 'day') drawDay(ctx, W, H, rnd);
  else drawNight(ctx, W, H, rnd);
  return c;
}

function mulberry32(a: number): () => number {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawDay(ctx: CanvasRenderingContext2D, W: number, H: number, rnd: () => number): void {
  // 墙面
  const wall = ctx.createLinearGradient(0, 0, W, H);
  wall.addColorStop(0, '#e8e2d6');
  wall.addColorStop(1, '#c9c2b4');
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, W, H);

  // 左侧窗户（侧光来源）
  const win = ctx.createLinearGradient(0, 0, W * 0.35, 0);
  win.addColorStop(0, '#fff8e8');
  win.addColorStop(1, 'rgba(255,248,232,0)');
  ctx.fillStyle = win;
  ctx.fillRect(0, 0, W * 0.4, H);
  ctx.fillStyle = '#f5f0e4';
  ctx.fillRect(W * 0.04, H * 0.08, W * 0.22, H * 0.42);
  ctx.strokeStyle = '#b8b0a0';
  ctx.lineWidth = 6;
  ctx.strokeRect(W * 0.04, H * 0.08, W * 0.22, H * 0.42);
  ctx.beginPath();
  ctx.moveTo(W * 0.15, H * 0.08);
  ctx.lineTo(W * 0.15, H * 0.5);
  ctx.stroke();

  // 挂画（高对比度细节，检验模糊后能否辨认）
  ctx.fillStyle = '#8a4b3a';
  ctx.fillRect(W * 0.45, H * 0.12, W * 0.2, H * 0.16);
  ctx.fillStyle = '#d9b8a0';
  ctx.fillRect(W * 0.47, H * 0.14, W * 0.16, H * 0.12);
  ctx.fillStyle = '#3f5e46';
  ctx.beginPath();
  ctx.arc(W * 0.55, H * 0.2, 28, 0, Math.PI * 2);
  ctx.fill();

  // 沙发
  ctx.fillStyle = '#5d6b7a';
  roundRect(ctx, W * 0.32, H * 0.62, W * 0.42, H * 0.22, 24);
  ctx.fill();
  ctx.fillStyle = '#4a5663';
  roundRect(ctx, W * 0.34, H * 0.58, W * 0.16, H * 0.12, 16);
  ctx.fill();
  roundRect(ctx, W * 0.56, H * 0.58, W * 0.16, H * 0.12, 16);
  ctx.fill();

  // 绿植（细碎高频纹理，最能体现模糊程度）
  ctx.strokeStyle = '#3c5a3c';
  ctx.lineWidth = 10;
  const gx = W * 0.82;
  ctx.beginPath();
  ctx.moveTo(gx, H * 0.9);
  ctx.lineTo(gx, H * 0.55);
  ctx.stroke();
  ctx.fillStyle = '#477047';
  for (let i = 0; i < 60; i++) {
    const ang = rnd() * Math.PI * 2;
    const rad = 30 + rnd() * 130;
    const x = gx + Math.cos(ang) * rad;
    const y = H * 0.52 + Math.sin(ang) * rad * 0.8;
    ctx.beginPath();
    ctx.ellipse(x, y, 14, 7, ang, 0, Math.PI * 2);
    ctx.fill();
  }

  // 地板
  const floor = ctx.createLinearGradient(0, H * 0.84, 0, H);
  floor.addColorStop(0, '#9c8f7c');
  floor.addColorStop(1, '#7c7060');
  ctx.fillStyle = floor;
  ctx.fillRect(0, H * 0.84, W, H * 0.16);
}

function drawNight(ctx: CanvasRenderingContext2D, W: number, H: number, rnd: () => number): void {
  // 暗室
  ctx.fillStyle = '#101014';
  ctx.fillRect(0, 0, W, H);

  // 背部灯箱（主背光）
  const glow = ctx.createRadialGradient(W * 0.5, H * 0.45, 40, W * 0.5, H * 0.45, W * 0.7);
  glow.addColorStop(0, '#ffe9c4');
  glow.addColorStop(0.5, '#c9965a');
  glow.addColorStop(1, 'rgba(40,28,18,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // 顶部灯带
  const strip = ctx.createLinearGradient(0, 0, 0, H * 0.12);
  strip.addColorStop(0, '#fff2d8');
  strip.addColorStop(1, 'rgba(255,242,216,0)');
  ctx.fillStyle = strip;
  ctx.fillRect(0, 0, W, H * 0.12);

  // 右侧落地灯（强点光源，检验"透灯"直射分量）
  const lamp = ctx.createRadialGradient(W * 0.85, H * 0.55, 4, W * 0.85, H * 0.55, W * 0.18);
  lamp.addColorStop(0, '#fff6e0');
  lamp.addColorStop(1, 'rgba(255,246,224,0)');
  ctx.fillStyle = lamp;
  ctx.fillRect(W * 0.6, H * 0.3, W * 0.4, H * 0.5);
  ctx.fillStyle = '#f0e2c4';
  ctx.beginPath();
  ctx.arc(W * 0.85, H * 0.55, 18, 0, Math.PI * 2);
  ctx.fill();

  // 植物剪影遮挡背光
  ctx.strokeStyle = 'rgba(8,12,8,0.9)';
  ctx.lineWidth = 12;
  const gx = W * 0.25;
  ctx.beginPath();
  ctx.moveTo(gx, H);
  ctx.lineTo(gx, H * 0.5);
  ctx.stroke();
  ctx.fillStyle = 'rgba(10,16,10,0.92)';
  for (let i = 0; i < 50; i++) {
    const ang = rnd() * Math.PI * 2;
    const rad = 20 + rnd() * 120;
    const x = gx + Math.cos(ang) * rad;
    const y = H * 0.48 + Math.sin(ang) * rad * 0.85;
    ctx.beginPath();
    ctx.ellipse(x, y, 16, 8, ang, 0, Math.PI * 2);
    ctx.fill();
  }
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
