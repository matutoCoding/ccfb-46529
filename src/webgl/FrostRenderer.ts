/**
 * FrostRenderer —— WebGL2 磨砂玻璃渲染器
 * 管线：背景纹理(开 mipmap) + 每块玻璃的磨砂深度纹理 → 合成着色器
 * 多块玻璃按真实 mm 尺寸 + 拼缝布局到同一画布，一次看清整面隔断。
 */
import { COMPOSITE_FS, FLAT_FS, VERT } from './shaders';
import {
  DISTANCE_FACTOR,
  PROCESS_FACTOR,
  SCATTER_K,
  SIGMA_REF,
  gritFactor,
  substrateTint,
  substrateTransmission,
} from '../optics/frostModel';
import type { GlassKind, ProcessId, SceneMode, ViewDistance } from '../types';

export interface PanelRenderInput {
  /** 磨砂深度纹理画布：R=区域深度 A=覆盖 alpha；null 表示光板（清玻璃） */
  frostCanvas: HTMLCanvasElement | null;
  widthMm: number;
  heightMm: number;
}

export interface RenderParams {
  gritMesh: number;
  process: ProcessId;
  thicknessMm: number;
  depthScale: number;
  scene: SceneMode;
  light: number;
  distance: ViewDistance;
  glassKind: GlassKind;
}

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error('着色器编译失败: ' + log);
  }
  return sh;
}

function program(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const p = gl.createProgram()!;
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error('着色器链接失败: ' + gl.getProgramInfoLog(p));
  }
  return p;
}

export class FrostRenderer {
  private gl: WebGL2RenderingContext;
  private composite: WebGLProgram;
  private flat: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private texCache = new WeakMap<HTMLCanvasElement, WebGLTexture>();
  private uni = new Map<WebGLProgram, Record<string, WebGLUniformLocation | null>>();

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: true, premultipliedAlpha: false });
    if (!gl) throw new Error('当前浏览器不支持 WebGL2');
    this.gl = gl;
    this.composite = program(gl, VERT, COMPOSITE_FS);
    this.flat = program(gl, VERT, FLAT_FS);
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]), // 覆盖全屏的大三角形
      gl.STATIC_DRAW,
    );
    [this.composite, this.flat].forEach((p) => {
      const loc = gl.getAttribLocation(p, 'aPos');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    });
  }

  static isSupported(): boolean {
    try {
      const c = document.createElement('canvas');
      return !!c.getContext('webgl2');
    } catch {
      return false;
    }
  }

  private u(name: string): WebGLUniformLocation | null {
    const p = this.gl.getParameter(this.gl.CURRENT_PROGRAM) as WebGLProgram;
    let map = this.uni.get(p);
    if (!map) {
      map = {};
      this.uni.set(p, map);
    }
    if (!(name in map)) map[name] = this.gl.getUniformLocation(p, name);
    return map[name];
  }

  /** 画布 → 纹理；mipmap=true 时生成多级渐远（连续模糊的关键） */
  private toTexture(c: HTMLCanvasElement, mipmap: boolean): WebGLTexture {
    const gl = this.gl;
    let tex = this.texCache.get(c);
    if (!tex) {
      tex = gl.createTexture()!;
      this.texCache.set(c, tex);
    }
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c);
    if (mipmap) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    } else {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    return tex;
  }

  private drawQuad(): void {
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /**
   * 渲染整面隔断。
   * 画布像素尺寸由调用方按 dpr 设置；这里按 mm 比例切 viewport，拼缝露出清屏色。
   */
  renderPartition(panels: PanelRenderInput[], bgCanvas: HTMLCanvasElement, params: RenderParams, gapMm: number): void {
    const gl = this.gl;
    const totalW = panels.reduce((s, p) => s + p.widthMm, 0) + gapMm * Math.max(0, panels.length - 1);
    const totalH = Math.max(...panels.map((p) => p.heightMm), 1);
    const W = this.canvas.width;
    const H = this.canvas.height;
    const scale = Math.min(W / totalW, H / totalH);
    const drawW = totalW * scale;
    const drawH = totalH * scale;
    const originX = (W - drawW) / 2;
    const originY = (H - drawH) / 2;

    // 拼缝/墙面底色
    gl.viewport(0, 0, W, H);
    gl.clearColor(0.08, 0.085, 0.09, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);

    const bgTex = this.toTexture(bgCanvas, true);
    const maxLod = Math.log2(Math.min(bgCanvas.width, bgCanvas.height));
    const gain = PROCESS_FACTOR[params.process].scatterGain;
    const tint = substrateTint(params.glassKind);
    const transmission = substrateTransmission(params.glassKind, params.thicknessMm);

    let cursorMm = 0;
    for (const panel of panels) {
      const px = Math.round(originX + cursorMm * scale);
      const py = Math.round(originY);
      const pw = Math.round(panel.widthMm * scale);
      const ph = Math.round(panel.heightMm * scale);
      gl.viewport(px, py, pw, ph);

      gl.useProgram(this.composite);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, bgTex);
      gl.uniform1i(this.u('uBg'), 0);

      // 光板：用全透明占位纹理走同一管线（coverage=0 → 清玻璃）
      const frostC = panel.frostCanvas ?? this.emptyFrost();
      const frostTex = this.toTexture(frostC, false);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, frostTex);
      gl.uniform1i(this.u('uFrost'), 1);

      const u = this.u;
      gl.uniform1f(u('uGritFactor'), gritFactor(params.gritMesh));
      gl.uniform1f(u('uScatterK'), SCATTER_K);
      gl.uniform1f(u('uSigmaRef'), SIGMA_REF);
      gl.uniform1f(u('uGain'), gain);
      gl.uniform1f(u('uThickness'), params.thicknessMm);
      gl.uniform1f(u('uDistFactor'), DISTANCE_FACTOR[params.distance]);
      gl.uniform1f(u('uDepthScale'), params.depthScale);
      gl.uniform1f(u('uPxPerMm'), pw / panel.widthMm);
      gl.uniform1f(u('uMaxLod'), maxLod);
      gl.uniform1i(u('uProcess'), params.process === 'deepCarve' ? 0 : params.process === 'shallowSand' ? 1 : 2);
      gl.uniform1i(u('uScene'), params.scene === 'day' ? 0 : 1);
      gl.uniform1f(u('uLight'), params.light);
      gl.uniform3f(u('uTint'), tint[0], tint[1], tint[2]);
      gl.uniform1f(u('uTransmission'), transmission);
      this.drawQuad();

      cursorMm += panel.widthMm + gapMm;
    }
  }

  private _empty: HTMLCanvasElement | null = null;
  private emptyFrost(): HTMLCanvasElement {
    if (!this._empty) {
      const c = document.createElement('canvas');
      c.width = 4;
      c.height = 4; // 全透明：coverage=0，着色器走清玻璃分支
      this._empty = c;
    }
    return this._empty;
  }

  dispose(): void {
    const gl = this.gl;
    gl.deleteProgram(this.composite);
    gl.deleteProgram(this.flat);
    gl.deleteVertexArray(this.vao);
    this.texCache = new WeakMap();
  }
}
