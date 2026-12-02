// ============================================================================
// WebGL2 渲染器：
//   1) 背景房间场景全屏纹理
//   2) 每块玻璃面板一个四边形，片元着色器按参数图集做可变半径高斯模糊 +
//      磨砂散射乳白层 + 浮雕法线侧光 + 夜间背光发光
//   3) 框料/玻璃边用纯色程序绘制
// 全部手写 GLSL ES 3.00，无第三方 3D 库。
// ============================================================================

import type { PreviewState, Scheme } from '../core/types';
import { layoutPanels } from '../core/layout';
import { meshToCoarseness } from '../core/optics';
import { BG_WIDTH, BG_HEIGHT, drawRoomScene } from './background';
import { bakeParamAtlas, AtlasResult } from './atlas';
import { BG_FRAG, BG_VERT, GLASS_FRAG, GLASS_VERT, SOLID_FRAG, SOLID_VERT } from './opticsGlsl';

interface ProgramInfo {
  program: WebGLProgram;
  loc: Record<string, WebGLUniformLocation | null>;
  attrib: Record<string, number>;
}

const FRAME_WIDTH_MM: Record<string, number> = {
  aluminum: 30,
  wood: 54,
  steel: 38,
  none: 5, // 无框时画细玻璃边
};

const FRAME_COLOR: Record<string, [number, number, number]> = {
  aluminum: [0.62, 0.68, 0.74],
  wood: [0.48, 0.32, 0.18],
  steel: [0.36, 0.40, 0.46],
  edge: [0.55, 0.72, 0.66],
};

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    throw new Error('Shader 编译失败: ' + log);
  }
  return sh;
}

function createProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string, uniforms: string[], attribs: string[]): ProgramInfo {
  const p = gl.createProgram()!;
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error('Program 链接失败: ' + gl.getProgramInfoLog(p));
  }
  const loc: ProgramInfo['loc'] = {};
  for (const u of uniforms) loc[u] = gl.getUniformLocation(p, u);
  const attrib: Record<string, number> = {};
  for (const a of attribs) attrib[a] = gl.getAttribLocation(p, a);
  return { program: p, loc, attrib };
}

export class GlassRenderer {
  readonly gl: WebGL2RenderingContext;
  private bgProg: ProgramInfo;
  private glassProg: ProgramInfo;
  private solidProg: ProgramInfo;
  private bgTex: WebGLTexture;
  private atlasTex: WebGLTexture;
  private bgCanvas: HTMLCanvasElement | null = null;
  private atlas: AtlasResult | null = null;
  private ro: ResizeObserver | null = null;
  private onResize?: () => void;

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('当前浏览器不支持 WebGL2，请使用最新版 Chrome / Edge。');
    this.gl = gl;

    this.bgProg = createProgram(gl, BG_VERT, BG_FRAG, ['uBg'], ['aPos']);
    this.glassProg = createProgram(
      gl, GLASS_VERT, GLASS_FRAG,
      ['uBg', 'uAtlas', 'uBgSize', 'uAtlasTexel', 'uDistScale', 'uNight', 'uUseOverride', 'uOverrideC', 'uGlassTint', 'uReliefGain', 'uCanvasPx', 'uScalePxMm', 'uViewCenterMm'],
      ['aMm', 'aAtlasUv'],
    );
    this.solidProg = createProgram(
      gl, SOLID_VERT, SOLID_FRAG,
      ['uColor', 'uNight', 'uCanvasPx', 'uScalePxMm', 'uViewCenterMm'],
      ['aMm', 'aShade'],
    );

    this.bgTex = gl.createTexture()!;
    this.atlasTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    this.ro = new ResizeObserver(() => {
      if (this.lastScheme && this.lastState) this.render(this.lastScheme, this.lastState);
    });
    this.ro.observe(canvas);
  }

  private lastScheme: Scheme | null = null;
  private lastState: PreviewState | null = null;

  /** 切换白天/夜间背景场景并上传 */
  setScene(mode: 'day' | 'night'): void {
    this.bgCanvas = drawRoomScene(mode);
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.bgTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.bgCanvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  /** 重新烘焙并上传参数图集（方案分区变化时调用） */
  rebuildAtlas(scheme: Scheme): void {
    this.atlas = bakeParamAtlas(scheme);
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.atlas.canvas);
  }

  /** 计算视图变换（mm -> 绘图缓冲 px） */
  private viewTransform(scheme: Scheme, state: PreviewState): { scaleDev: number; cx: number; cy: number; bw: number; bh: number } {
    const gl = this.gl;
    const cw = this.canvas.clientWidth || 1200;
    const ch = this.canvas.clientHeight || 800;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const bw = Math.max(2, Math.round(cw * dpr));
    const bh = Math.max(2, Math.round(ch * dpr));
    if (this.canvas.width !== bw || this.canvas.height !== bh) {
      this.canvas.width = bw;
      this.canvas.height = bh;
    }
    const layout = layoutPanels(scheme.panels, scheme.gapMm);
    let fit: number;
    let cx = layout.totalW / 2;
    let cy = layout.totalH / 2;
    if (state.focusPanelId) {
      const r = layout.rects.find((rr) => rr.panelId === state.focusPanelId);
      if (r) {
        fit = Math.min(cw / (r.w + 160), ch / (r.h + 160)) * 0.96;
        cx = r.x + r.w / 2;
        cy = r.y + r.h / 2;
      } else {
        fit = Math.min(cw / layout.totalW, ch / layout.totalH) * 0.9;
      }
    } else {
      fit = Math.min(cw / layout.totalW, ch / layout.totalH) * 0.9;
    }
    const zoom = Math.max(0.4, Math.min(4, state.zoom || 1));
    const scaleDev = fit * zoom * dpr;
    cx += state.panXmm || 0;
    cy += state.panYmm || 0;
    void gl;
    return { scaleDev, cx, cy, bw, bh };
  }

  render(scheme: Scheme, state: PreviewState): void {
    this.lastScheme = scheme;
    this.lastState = state;
    const gl = this.gl;
    const { scaleDev, cx, cy, bw, bh } = this.viewTransform(scheme, state);
    const layout = layoutPanels(scheme.panels, scheme.gapMm);

    gl.viewport(0, 0, bw, bh);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0.043, 0.063, 0.09, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);

    // ---- 1) 背景全屏 ----
    this.drawBackground();

    // ---- 2) 玻璃面板 ----
    this.drawGlassPanels(scheme, state, layout, { scaleDev, cx, cy, bw, bh });

    // ---- 3) 框料 ----
    this.drawFrames(scheme, state, layout, { scaleDev, cx, cy, bw, bh });
  }

  private drawBackground(): void {
    const gl = this.gl;
    const p = this.bgProg;
    gl.useProgram(p.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.bgTex);
    gl.uniform1i(p.loc.uBg, 0);
    const verts = new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]);
    const buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    const loc = p.attrib.aPos;
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.deleteBuffer(buf);
    gl.disableVertexAttribArray(loc);
  }

  private drawGlassPanels(scheme: Scheme, state: PreviewState, layout: ReturnType<typeof layoutPanels>, vt: { scaleDev: number; cx: number; cy: number; bw: number; bh: number }): void {
    const gl = this.gl;
    const p = this.glassProg;
    gl.useProgram(p.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.bgTex);
    gl.uniform1i(p.loc.uBg, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.uniform1i(p.loc.uAtlas, 1);

    gl.uniform2f(p.loc.uBgSize, BG_WIDTH, BG_HEIGHT);
    const aw = this.atlas?.width ?? 2048;
    const ah = this.atlas?.height ?? 1024;
    gl.uniform2f(p.loc.uAtlasTexel, 1 / aw, 1 / ah);
    gl.uniform1f(p.loc.uDistScale, (state.distanceM ?? 0.8) / 0.8);
    gl.uniform1f(p.loc.uNight, state.mode === 'night' ? 1 : 0);
    const override = state.meshOverride;
    gl.uniform1f(p.loc.uUseOverride, override == null ? 0 : 1);
    gl.uniform1f(p.loc.uOverrideC, meshToCoarseness(override ?? 240));
    gl.uniform1f(p.loc.uReliefGain, 1.0);
    gl.uniform2f(p.loc.uCanvasPx, vt.bw, vt.bh);
    gl.uniform1f(p.loc.uScalePxMm, vt.scaleDev);
    gl.uniform2f(p.loc.uViewCenterMm, vt.cx, vt.cy);

    // 玻璃底色：普通玻璃厚了微微泛绿，超白近中性
    const tint: [number, number, number] =
      scheme.panels.length > 0 && scheme.panels.every((pp) => pp.glassType === 'ultraWhite')
        ? [0.998, 1.0, 0.998]
        : (() => {
            const t = Math.max(...scheme.panels.map((pp) => pp.thicknessMm));
            const k = Math.min(1, Math.max(0, (t - 5) / 14));
            return [1 - 0.035 * k, 1 - 0.008 * k, 1 - 0.03 * k];
          })();
    gl.uniform3f(p.loc.uGlassTint, tint[0], tint[1], tint[2]);

    // 交错顶点：[mmX, mmY, atlasU, atlasV]，每面板 6 顶点
    const data: number[] = [];
    const TW = layout.totalW;
    const TH = layout.totalH;
    for (const r of layout.rects) {
      const x0 = r.x, y0 = r.y, x1 = r.x + r.w, y1 = r.y + r.h;
      // flipY=true 上传：画布 (cx,cy) 采样 uv=(cx/W, 1-cy/H)
      const u0 = x0 / TW, u1 = x1 / TW;
      const vTop = 1 - y0 / TH;     // 面板上边（画布 y=y0）
      const vBot = 1 - y1 / TH;     // 面板下边（画布 y=y1）
      // 两个三角形（顶点顺序与屏幕 y 向下坐标一致，shader 内做 y 翻转）
      const quad = [
        [x0, y0, u0, vTop], [x1, y0, u1, vTop], [x1, y1, u1, vBot],
        [x0, y0, u0, vTop], [x1, y1, u1, vBot], [x0, y1, u0, vBot],
      ];
      for (const q of quad) data.push(...q);
    }
    const arr = new Float32Array(data);
    const buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.DYNAMIC_DRAW);
    const stride = 16;
    const locMm = p.attrib.aMm;
    const locUv = p.attrib.aAtlasUv;
    gl.enableVertexAttribArray(locMm);
    gl.vertexAttribPointer(locMm, 2, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(locUv);
    gl.vertexAttribPointer(locUv, 2, gl.FLOAT, false, stride, 8);
    gl.drawArrays(gl.TRIANGLES, 0, arr.length / 4);
    gl.deleteBuffer(buf);
    gl.disableVertexAttribArray(locMm);
    gl.disableVertexAttribArray(locUv);
  }

  private drawFrames(scheme: Scheme, state: PreviewState, layout: ReturnType<typeof layoutPanels>, vt: { scaleDev: number; cx: number; cy: number; bw: number; bh: number }): void {
    const gl = this.gl;
    const p = this.solidProg;
    gl.useProgram(p.program);
    gl.uniform1f(p.loc.uNight, state.mode === 'night' ? 1 : 0);
    gl.uniform2f(p.loc.uCanvasPx, vt.bw, vt.bh);
    gl.uniform1f(p.loc.uScalePxMm, vt.scaleDev);
    gl.uniform2f(p.loc.uViewCenterMm, vt.cx, vt.cy);

    // 按框材分组收集条带顶点 [mmX, mmY, shade]
    const groups = new Map<string, number[]>();
    const pushBar = (key: string, x0: number, y0: number, x1: number, y1: number, shade: number) => {
      const g = groups.get(key) ?? [];
      const verts = [
        [x0, y0], [x1, y0], [x1, y1],
        [x0, y0], [x1, y1], [x0, y1],
      ];
      for (const [x, y] of verts) g.push(x, y, shade);
      groups.set(key, g);
    };

    layout.rects.forEach((r, i) => {
      const panel = scheme.panels[i];
      const kind = panel?.frame ?? 'none';
      const fw = FRAME_WIDTH_MM[kind] ?? 30;
      const key = kind === 'none' ? 'edge' : kind;
      // 四条框（居中于面板边缘）；shade 模拟左上侧光
      pushBar(key, r.x - fw / 2, r.y - fw / 2, r.x + r.w + fw / 2, r.y + fw / 2, 1.0); // 上
      pushBar(key, r.x - fw / 2, r.y + r.h - fw / 2, r.x + r.w + fw / 2, r.y + r.h + fw / 2, 0.72); // 下
      pushBar(key, r.x - fw / 2, r.y - fw / 2, r.x + fw / 2, r.y + r.h + fw / 2, 0.92); // 左
      pushBar(key, r.x + r.w - fw / 2, r.y - fw / 2, r.x + r.w + fw / 2, r.y + r.h + fw / 2, 0.66); // 右
    });

    const buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    const locMm = p.attrib.aMm;
    const locSh = p.attrib.aShade;
    gl.enableVertexAttribArray(locMm);
    gl.enableVertexAttribArray(locSh);
    for (const [key, data] of groups) {
      const color = FRAME_COLOR[key] ?? [0.7, 0.7, 0.7];
      gl.uniform3f(p.loc.uColor, color[0], color[1], color[2]);
      const arr = new Float32Array(data);
      gl.bufferData(gl.ARRAY_BUFFER, arr, gl.DYNAMIC_DRAW);
      gl.vertexAttribPointer(locMm, 2, gl.FLOAT, false, 12, 0);
      gl.vertexAttribPointer(locSh, 1, gl.FLOAT, false, 12, 8);
      gl.drawArrays(gl.TRIANGLES, 0, arr.length / 3);
    }
    gl.deleteBuffer(buf);
    gl.disableVertexAttribArray(locMm);
    gl.disableVertexAttribArray(locSh);
  }

  /** 导出当前预览 PNG dataURL */
  capturePNG(): string {
    if (this.lastScheme && this.lastState) this.render(this.lastScheme, this.lastState);
    return this.canvas.toDataURL('image/png');
  }

  destroy(): void {
    this.ro?.disconnect();
    const gl = this.gl;
    gl.deleteTexture(this.bgTex);
    gl.deleteTexture(this.atlasTex);
    gl.deleteProgram(this.bgProg.program);
    gl.deleteProgram(this.glassProg.program);
    gl.deleteProgram(this.solidProg.program);
  }
}

/** 供 UI 显示的场景画布尺寸 */
export { BG_WIDTH, BG_HEIGHT };
