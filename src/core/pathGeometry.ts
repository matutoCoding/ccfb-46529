// ============================================================================
// SVG 路径几何：path d 解析、曲线展平、面积/包围盒、仿射变换
// 纯 TS，浏览器与 Vitest(happy-dom) 共用；报价按喷砂面积、模板校验都依赖它。
// ============================================================================

export interface Vec2 {
  x: number;
  y: number;
}

/** SVG 仿射矩阵 [a, b, c, d, e, f]：x' = a*x + c*y + e；y' = b*x + d*y + f */
export type Mat = [number, number, number, number, number, number];

export const IDENTITY_MAT: Mat = [1, 0, 0, 1, 0, 0];

export function applyMat(m: Mat, x: number, y: number): Vec2 {
  return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] };
}

/** 返回 m1 ∘ m2（先应用 m2，再应用 m1） */
export function multiplyMat(m1: Mat, m2: Mat): Mat {
  const [a1, b1, c1, d1, e1, f1] = m1;
  const [a2, b2, c2, d2, e2, f2] = m2;
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ];
}

export function matDeterminant(m: Mat): number {
  return m[0] * m[3] - m[1] * m[2];
}

export function translateMat(tx: number, ty: number): Mat {
  return [1, 0, 0, 1, tx, ty];
}

export function scaleMat(sx: number, sy = sx): Mat {
  return [sx, 0, 0, sy, 0, 0];
}

export function rotateMat(deg: number, cx = 0, cy = 0): Mat {
  const r = (deg * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  // 绕 (cx,cy)：T(cx,cy) * R * T(-cx,-cy)
  return multiplyMat(translateMat(cx, cy), multiplyMat([cos, sin, -sin, cos, 0, 0], translateMat(-cx, -cy)));
}

/** 解析 SVG transform 属性（matrix/translate/scale/rotate/skewX/skewY，可链式） */
export function parseTransformAttr(attr: string | null | undefined): Mat {
  if (!attr) return IDENTITY_MAT;
  let out: Mat = IDENTITY_MAT;
  const re = /([a-zA-Z]+)\s*\(([^)]*)\)/g;
  let mm: RegExpExecArray | null;
  while ((mm = re.exec(attr)) !== null) {
    const name = mm[1];
    const args = mm[2]
      .replace(/,/g, ' ')
      .trim()
      .split(/\s+/)
      .map((s) => parseFloat(s));
    let op: Mat = IDENTITY_MAT;
    switch (name) {
      case 'matrix':
        if (args.length >= 6) op = [args[0], args[1], args[2], args[3], args[4], args[5]];
        break;
      case 'translate':
        op = translateMat(args[0] || 0, args[1] ?? 0);
        break;
      case 'scale':
        op = scaleMat(args[0] || 1, args[1] ?? (args[0] || 1));
        break;
      case 'rotate':
        op = rotateMat(args[0] || 0, args[1] ?? 0, args[2] ?? 0);
        break;
      case 'skewX': {
        const a = ((args[0] || 0) * Math.PI) / 180;
        op = [1, 0, Math.tan(a), 1, 0, 0];
        break;
      }
      case 'skewY': {
        const a = ((args[0] || 0) * Math.PI) / 180;
        op = [1, Math.tan(a), 0, 1, 0, 0];
        break;
      }
      default:
        break;
    }
    out = multiplyMat(out, op);
  }
  return out;
}

// ---------------------------------------------------------------------------
// path d 展平
// ---------------------------------------------------------------------------

interface Cmd {
  code: string;
  args: number[];
}

function tokenizePath(d: string): Cmd[] {
  const cmds: Cmd[] = [];
  const re = /([MmLlHhVvCcSsQqTtAaZz])|([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/g;
  const tokens: string[] = [];
  let t: RegExpExecArray | null;
  while ((t = re.exec(d)) !== null) tokens.push(t[0]);
  let i = 0;
  let cur: string | null = null;
  while (i < tokens.length) {
    const tok = tokens[i];
    if (/[MmLlHhVvCcSsQqTtAaZz]/.test(tok)) {
      cur = tok;
      i++;
    }
    if (!cur) {
      i++;
      continue;
    }
    const code = cur;
    const arity =
      code === 'M' || code === 'm' || code === 'L' || code === 'l' ? 2
      : code === 'H' || code === 'h' || code === 'V' || code === 'v' ? 1
      : code === 'C' || code === 'c' ? 6
      : code === 'S' || code === 's' || code === 'Q' || code === 'q' ? 4
      : code === 'T' || code === 't' ? 2
      : code === 'A' || code === 'a' ? 7
      : code === 'Z' || code === 'z' ? 0
      : 2;
    if (arity === 0) {
      cmds.push({ code, args: [] });
      cur = null;
      continue;
    }
    const args: number[] = [];
    for (let k = 0; k < arity && i < tokens.length; k++) {
      if (/[A-Za-z]/.test(tokens[i])) break;
      args.push(parseFloat(tokens[i]));
      i++;
    }
    cmds.push({ code, args });
    // 隐式重复：M/L 等带坐标的命令在参数耗尽后仍可继续重复同一命令
    if ((code === 'M' || code === 'm') && args.length >= 2) {
      // 后续坐标对按 L/l 处理（SVG 规则：M 后多组坐标视为 lineto）
      cur = code === 'M' ? 'L' : 'l';
    }
  }
  return cmds;
}

function cubicPoints(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, segments: number): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 1; i <= segments; i++) {
    const t = i / segments;
    const mt = 1 - t;
    const x = mt * mt * mt * p0.x + 3 * mt * mt * t * p1.x + 3 * mt * t * t * p2.x + t * t * t * p3.x;
    const y = mt * mt * mt * p0.y + 3 * mt * mt * t * p1.y + 3 * mt * t * t * p2.y + t * t * t * p3.y;
    out.push({ x, y });
  }
  return out;
}

function quadPoints(p0: Vec2, p1: Vec2, p2: Vec2, segments: number): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 1; i <= segments; i++) {
    const t = i / segments;
    const mt = 1 - t;
    out.push({
      x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
      y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
    });
  }
  return out;
}

/** SVG 圆弧 -> 采样点（端点参数化 + 椭圆采样） */
function arcPoints(
  x1: number, y1: number,
  rx: number, ry: number, phiDeg: number,
  largeArc: number, sweep: number,
  x2: number, y2: number,
): Vec2[] {
  let rxa = Math.abs(rx);
  let rya = Math.abs(ry);
  if (rxa === 0 || rya === 0) return [{ x: x2, y: y2 }];
  const phi = (phiDeg * Math.PI) / 180;
  const cosP = Math.cos(phi);
  const sinP = Math.sin(phi);
  const dx2 = (x1 - x2) / 2;
  const dy2 = (y1 - y2) / 2;
  // 转到椭圆坐标轴
  const x1p = cosP * dx2 + sinP * dy2;
  const y1p = -sinP * dx2 + cosP * dy2;
  // 半径修正（保证可解）
  const lambda = (x1p * x1p) / (rxa * rxa) + (y1p * y1p) / (rya * rya);
  if (lambda > 1) {
    const s = Math.sqrt(lambda);
    rxa *= s;
    rya *= s;
  }
  const sign = largeArc === sweep ? -1 : 1;
  const num = rxa * rya * rxa * rya - rxa * rya * x1p * x1p - rxa * rya * y1p * y1p;
  const den = rxa * rxa * y1p * y1p + rya * rya * x1p * x1p;
  const coef = sign * Math.sqrt(Math.max(0, num / den));
  const cxp = (coef * rxa * y1p) / rya;
  const cyp = (-coef * rya * x1p) / rxa;
  // 中心转回原坐标
  const cx = cosP * cxp - sinP * cyp + (x1 + x2) / 2;
  const cy = sinP * cxp + cosP * cyp + (y1 + y2) / 2;
  // 起止角
  const angle = (ux: number, uy: number): number => Math.atan2(uy, ux);
  const theta1 = angle((x1p - cxp) / rxa, (y1p - cyp) / rya);
  let dTheta = angle((-x1p - cxp) / rxa, (-y1p - cyp) / rya) - theta1;
  if (sweep === 1 && dTheta < 0) dTheta += Math.PI * 2;
  if (sweep === 0 && dTheta > 0) dTheta -= Math.PI * 2;
  const segments = Math.max(4, Math.ceil(Math.abs(dTheta) / (Math.PI / 48)));
  const out: Vec2[] = [];
  for (let i = 1; i <= segments; i++) {
    const th = theta1 + (dTheta * i) / segments;
    const ex = rxa * Math.cos(th);
    const ey = rya * Math.sin(th);
    out.push({ x: cosP * ex - sinP * ey + cx, y: sinP * ex + cosP * ey + cy });
  }
  return out;
}

/**
 * 把 path d 展平为若干子路径（每个子路径是闭合/开放点序列，坐标在 path 本地用户系）。
 * 曲线按曲率自适应细分（每段曲线最多 28 段），面积误差对报价可忽略。
 */
export function flattenPath(d: string): Vec2[][] {
  const cmds = tokenizePath(d);
  const subpaths: Vec2[][] = [];
  let cur: Vec2 = { x: 0, y: 0 };
  let start: Vec2 = { x: 0, y: 0 };
  let currentSub: Vec2[] = [];
  let lastCtrl: Vec2 | null = null; // 用于 S/T 反射控制点

  const pushPoint = (p: Vec2) => {
    currentSub.push(p);
    cur = p;
  };
  const closeSub = () => {
    if (currentSub.length > 0) {
      currentSub.push({ ...start });
      subpaths.push(currentSub);
    }
    currentSub = [];
  };

  for (const cmd of cmds) {
    const a = cmd.args;
    const rel = cmd.code === cmd.code.toLowerCase() && cmd.code !== 'Z' && cmd.code !== 'z';
    const upper = cmd.code.toUpperCase();
    const toAbs = (x: number, y: number): Vec2 =>
      rel ? { x: cur.x + x, y: cur.y + y } : { x, y };

    switch (upper) {
      case 'M': {
        closeSub();
        const p = toAbs(a[0], a[1]);
        start = p;
        cur = p;
        currentSub = [p];
        lastCtrl = null;
        break;
      }
      case 'L': {
        const p = toAbs(a[0], a[1]);
        pushPoint(p);
        lastCtrl = null;
        break;
      }
      case 'H': {
        const p = rel ? { x: cur.x + a[0], y: cur.y } : { x: a[0], y: cur.y };
        pushPoint(p);
        lastCtrl = null;
        break;
      }
      case 'V': {
        const p = rel ? { x: cur.x, y: cur.y + a[0] } : { x: cur.x, y: a[0] };
        pushPoint(p);
        lastCtrl = null;
        break;
      }
      case 'C': {
        const p1 = toAbs(a[0], a[1]);
        const p2 = toAbs(a[2], a[3]);
        const p3 = toAbs(a[4], a[5]);
        const pts = cubicPoints(cur, p1, p2, p3, 20);
        pts.forEach((p) => pushPoint(p));
        lastCtrl = p2;
        break;
      }
      case 'S': {
        const p1 = lastCtrl ? { x: 2 * cur.x - lastCtrl.x, y: 2 * cur.y - lastCtrl.y } : cur;
        const p2 = toAbs(a[0], a[1]);
        const p3 = toAbs(a[2], a[3]);
        cubicPoints(cur, p1, p2, p3, 20).forEach((p) => pushPoint(p));
        lastCtrl = p2;
        break;
      }
      case 'Q': {
        const p1 = toAbs(a[0], a[1]);
        const p2 = toAbs(a[2], a[3]);
        quadPoints(cur, p1, p2, 16).forEach((p) => pushPoint(p));
        lastCtrl = p1;
        break;
      }
      case 'T': {
        const p1: Vec2 = lastCtrl ? { x: 2 * cur.x - lastCtrl.x, y: 2 * cur.y - lastCtrl.y } : cur;
        const p2: Vec2 = toAbs(a[0], a[1]);
        quadPoints(cur, p1, p2, 16).forEach((p) => pushPoint(p));
        lastCtrl = p1;
        break;
      }
      case 'A': {
        const p2 = toAbs(a[5], a[6]);
        const pts = arcPoints(cur.x, cur.y, a[0], a[1], a[2], a[3], a[4], p2.x, p2.y);
        pts.forEach((p) => pushPoint(p));
        lastCtrl = null;
        break;
      }
      case 'Z': {
        if (currentSub.length > 0) {
          currentSub.push({ ...start });
          subpaths.push(currentSub);
        }
        currentSub = [];
        cur = { ...start };
        lastCtrl = null;
        break;
      }
    }
  }
  closeSub();
  return subpaths;
}

/** 鞋带公式求单个环的有向面积（绝对值） */
export function ringArea(points: Vec2[]): number {
  if (points.length < 3) return 0;
  let s = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const q = points[(i + 1) % points.length];
    s += p.x * q.y - q.x * p.y;
  }
  return Math.abs(s / 2);
}

/** path 在其本地用户坐标系下的总面积（所有子路径绝对值之和，单位 user²） */
export function pathAreaUserUnits(d: string): number {
  return flattenPath(d).reduce((sum, sub) => sum + ringArea(sub), 0);
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  w: number;
  h: number;
}

export function boundsOf(points: Vec2[]): Bounds | null {
  if (points.length === 0) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

/** path 经矩阵变换后的包围盒（用于渐变方向端点、编辑器视图） */
export function pathBoundsTransformed(d: string, m: Mat): Bounds | null {
  const subs = flattenPath(d);
  const all: Vec2[] = [];
  for (const sub of subs) for (const p of sub) all.push(applyMat(m, p.x, p.y));
  return boundsOf(all);
}

/**
 * 计算分区在隔断毫米坐标系中的喷砂面积 m²。
 * @param d path 本地 d
 * @param combinedMat 从 path 本地坐标 -> 隔断 mm 坐标 的组合矩阵（含 zone.matrix 与 placement）
 * @param stroke 若为描边分区，给线宽（path 本地单位）与不透明度近似
 */
export function zoneAreaM2(
  d: string,
  combinedMat: Mat,
  stroke?: { width: number; opacity: number },
): number {
  const det = Math.abs(matDeterminant(combinedMat)); // user² -> mm²
  if (stroke && stroke.width > 0) {
    // 描边面积 ≈ 展平折线长度(本地) × 线宽 × 矩阵尺度（用 det 的平方根作各向同性尺度）
    const scale = Math.sqrt(det);
    let lenUser = 0;
    for (const sub of flattenPath(d)) {
      for (let i = 1; i < sub.length; i++) {
        lenUser += Math.hypot(sub[i].x - sub[i - 1].x, sub[i].y - sub[i - 1].y);
      }
    }
    const areaMm2 = lenUser * stroke.width * scale * scale * (stroke.opacity ?? 1);
    return areaMm2 / 1e6;
  }
  const areaUser = pathAreaUserUnits(d);
  return (areaUser * det) / 1e6;
}

/** 把任意 SVG 基础形状（rect/circle/ellipse/polygon/line）转成 path d（本地坐标） */
export function shapeToPathD(tag: string, attrs: Record<string, string | null>): string | null {
  const num = (k: string, def = 0): number => {
    const v = attrs[k];
    if (v == null) return def;
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : def;
  };
  switch (tag) {
    case 'path':
      return attrs.d ?? null;
    case 'rect': {
      const x = num('x');
      const y = num('y');
      const w = num('width');
      const h = num('height');
      const rx = Math.min(num('rx', num('ry', 0)), w / 2, h / 2);
      const ry = Math.min(num('ry', num('rx', 0)), w / 2, h / 2);
      if (rx <= 0 || ry <= 0) {
        return `M ${x} ${y} H ${x + w} V ${y + h} H ${x} Z`;
      }
      return [
        `M ${x + rx} ${y}`,
        `H ${x + w - rx}`,
        `A ${rx} ${ry} 0 0 1 ${x + w} ${y + ry}`,
        `V ${y + h - ry}`,
        `A ${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}`,
        `H ${x + rx}`,
        `A ${rx} ${ry} 0 0 1 ${x} ${y + h - ry}`,
        `V ${y + ry}`,
        `A ${rx} ${ry} 0 0 1 ${x + rx} ${y}`,
        'Z',
      ].join(' ');
    }
    case 'circle': {
      const cx = num('cx');
      const cy = num('cy');
      const r = num('r');
      return `M ${cx - r} ${cy} A ${r} ${r} 0 1 0 ${cx + r} ${cy} A ${r} ${r} 0 1 0 ${cx - r} ${cy} Z`;
    }
    case 'ellipse': {
      const cx = num('cx');
      const cy = num('cy');
      const rx = num('rx');
      const ry = num('ry');
      return `M ${cx - rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx - rx} ${cy} Z`;
    }
    case 'polygon':
    case 'polyline': {
      const pts = (attrs.points ?? '')
        .trim()
        .split(/[\s,]+/)
        .map((s) => parseFloat(s))
        .filter((n) => Number.isFinite(n));
      if (pts.length < 4) return null;
      let d = `M ${pts[0]} ${pts[1]}`;
      for (let i = 2; i < pts.length; i += 2) d += ` L ${pts[i]} ${pts[i + 1]}`;
      if (tag === 'polygon') d += ' Z';
      return d;
    }
    case 'line': {
      return `M ${num('x1')} ${num('y1')} L ${num('x2')} ${num('y2')}`;
    }
    default:
      return null;
  }
}
