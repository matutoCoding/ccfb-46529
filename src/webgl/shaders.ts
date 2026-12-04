/**
 * GLSL ES 3.00 着色器 —— 磨砂散射 / 背光在 GPU 上的实现
 * 光学公式与 src/optics/frostModel.ts 严格对应（同一套参数）
 */

export const VERT = /* glsl */ `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

/**
 * 单块玻璃合成。
 * uFrost: R = 区域喷砂深度(0..1)，A = 图案覆盖 alpha
 * uBg:    背景纹理（已生成 mipmap，textureLod 取连续模糊级别）
 */
export const COMPOSITE_FS = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 outColor;

uniform sampler2D uBg;
uniform sampler2D uFrost;

uniform float uGritFactor;  // 目数因子 (mesh/100)^0.7
uniform float uScatterK;     // 散射经验系数
uniform float uSigmaRef;     // TIS 参考角
uniform float uGain;         // 工艺散射增益
uniform float uThickness;    // 玻璃厚度 mm
uniform float uDistFactor;   // 观察距离系数
uniform float uDepthScale;
uniform float uPxPerMm;      // 渲染像素 / 物理毫米
uniform float uMaxLod;
uniform int   uProcess;      // 0 深雕 1 浅砂 2 渐变
uniform int   uScene;        // 0 白天侧光 1 夜间背光
uniform float uLight;        // 灯光强度
uniform vec3  uTint;
uniform float uTransmission;

void main() {
  vec4 frost = texture(uFrost, vUv);
  float coverage = frost.a;
  float regionDepth = frost.r;

  // 渐变工艺：按覆盖 alpha 在浅砂(0.45)与深雕(0.92)基准深度间插值
  float baseDepth;
  if (uProcess == 2) {
    baseDepth = mix(0.45, 0.92, coverage);
  } else {
    baseDepth = regionDepth;
  }
  float depth = clamp(baseDepth * uDepthScale, 0.0, 1.2) * coverage;

  // —— 与 frostModel.ts 同一公式 ——
  float sigma = atan(uScatterK * uGain * depth * uGritFactor);
  float sf = 1.0 - exp(-pow(sigma / uSigmaRef, 2.0));
  float blurMm = tan(sigma) * uThickness * clamp(depth, 0.0, 1.0) * uDistFactor;
  float blurPx = max(blurMm * uPxPerMm, 1.0);
  float lod = clamp(log2(blurPx), 0.0, uMaxLod);

  vec3 sharp = texture(uBg, vUv).rgb;
  vec3 blurred = textureLod(uBg, vUv, lod).rgb;

  vec3 col;
  if (uScene == 0) {
    // 白天侧光：清晰直射 + 模糊散射混合，凹坑漫反射发白
    float tDirect = clamp(1.0 - sf * clamp(depth, 0.0, 1.0), 0.02, 1.0);
    col = mix(blurred, sharp, tDirect);
    float haze = (0.06 + sf * 0.8 * clamp(depth, 0.0, 1.0)) * uLight * coverage;
    col = col * (1.0 - haze) + vec3(1.0) * haze;
  } else {
    // 夜间背光：磨砂面把灯光匀化成面发光 + 少量直射"透灯"
    float diffuse = clamp(sf * (0.55 + 0.45 * clamp(depth, 0.0, 1.0)), 0.0, 0.98);
    float direct = clamp(1.0 - sf, 0.015, 1.0);
    vec3 warm = vec3(1.0, 0.95, 0.85);
    col = blurred * diffuse * uLight
        + sharp * direct * uLight * 0.85
        + warm * diffuse * 0.25 * uLight * coverage;
  }

  col *= uTint * uTransmission;
  // 无图案覆盖处是清玻璃：只保留基片色调与透过率
  vec3 clearGlass = sharp * uTint * uTransmission;
  col = mix(clearGlass, col, coverage);

  outColor = vec4(col, 1.0);
}`;

/** 拼缝/边框绘制 */
export const FLAT_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform vec4 uColor;
void main() { outColor = uColor; }`;
