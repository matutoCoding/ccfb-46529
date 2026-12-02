// ============================================================================
// 光学模型的 GLSL 移植 —— 必须与 src/core/optics.ts 的 computeOptics 同构。
// 图集编码（RGBA8）：
//   R = 局部喷砂深度 depth(0..1)
//   G = 粗化度 coarseness c(0..1)（由目数经 meshToCoarseness 烘焙）
//   B = roughMul / 1.25（工艺粗糙度倍率：深雕≈0.94 渐变≈0.76 浅砂≈0.58）
//   A = 覆盖遮罩（路径抗锯齿）
// 预览页的「目数试探」滑块通过 uUseOverride/uOverrideC 实时替换 G，无需重烘焙。
// ============================================================================

export const OPTICS_GLSL = /* glsl */ `
// 与 computeOptics 相同的曲线（常量一致）
float frostRoughness(float depth, float coarse, float procB) {
  float roughMul = procB * 1.25;
  // depthDrive = pow(depth, 0.85)，再 pow(..., 0.9) => pow(depth, 0.765)
  float d = pow(clamp(depth, 0.0, 1.0), 0.765);
  float c = pow(clamp(coarse, 0.0, 1.0), 0.8);
  return clamp(c * d * roughMul, 0.0, 1.0);
}

float frostScatterAngle(float rough) {
  float t = pow(rough, 1.25);
  return 0.012 + (0.46 - 0.012) * t;
}

float frostHaze(float rough) {
  return clamp(1.0 - exp(-2.4 * pow(rough, 1.1)), 0.0, 0.97);
}

float frostClarity(float rough) {
  return exp(-2.1 * pow(rough, 1.05));
}

// PSF sigma，单位 = 背景纹理像素（背景画布 1600x1000）
float frostSigmaPx(float rough, float distScale) {
  float s = 1.4 + 26.0 * pow(rough, 1.1);
  return clamp(s * distScale, 0.6, 40.0);
}
`;

export const GLASS_VERT = /* glsl */ `#version 300 es
precision highp float;
in vec2 aMm;          // 面板顶点在隔断毫米坐标系中的位置（x 右，y 下）
in vec2 aAtlasUv;     // 图集 UV（已按 flipY 约定计算）
uniform vec2 uCanvasPx;   // 绘图缓冲尺寸 px
uniform float uScalePxMm; // mm -> 绘图缓冲 px
uniform vec2 uViewCenterMm; // 视图中心（mm）
out vec2 vScreen;
out vec2 vAtlas;
void main() {
  // mm(y 向下) -> 画布像素(y 向下) -> clip(y 向上)
  vec2 px = uCanvasPx * 0.5 + (aMm - uViewCenterMm) * uScalePxMm;
  vec2 clip = vec2(px.x / uCanvasPx.x * 2.0 - 1.0, 1.0 - px.y / uCanvasPx.y * 2.0);
  gl_Position = vec4(clip, 0.0, 1.0);
  vScreen = clip * 0.5 + 0.5;
  vAtlas = aAtlasUv;
}
`;

export const GLASS_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 vScreen;
in vec2 vAtlas;
out vec4 outColor;

uniform sampler2D uBg;
uniform sampler2D uAtlas;
uniform vec2 uBgSize;      // 背景纹理像素尺寸
uniform vec2 uAtlasTexel;  // 图集 1/尺寸
uniform float uDistScale;  // 背景距离 / 0.8m
uniform float uNight;      // 0=白天侧光 1=夜间背光
uniform float uUseOverride;
uniform float uOverrideC;
uniform vec3 uGlassTint;   // 玻璃底色吸收（厚度/普通或超白）
uniform float uReliefGain;

${OPTICS_GLSL}

// 可变半径高斯模糊：24 点黄金角螺旋 + 高斯权重，半径按该像素磨砂参数逐片元变化
vec3 blurBackground(vec2 uv, float sigmaPx) {
  const int TAPS = 24;
  vec3 acc = vec3(0.0);
  float ws = 0.0;
  for (int i = 0; i < TAPS; i++) {
    float fi = float(i) + 0.5;
    float ang = fi * 2.3999632319;
    float rad = sqrt(fi / float(TAPS));
    float rPx = rad * 2.6 * sigmaPx;
    vec2 dir = vec2(cos(ang), sin(ang));
    vec2 off = vec2(dir.x * rPx / uBgSize.x, dir.y * rPx / uBgSize.y);
    float w = exp(-0.5 * pow(rad * 2.6, 2.0));
    acc += texture(uBg, uv + off).rgb * w;
    ws += w;
  }
  return acc / ws;
}

float heightAt(vec4 p) { return p.a * p.r * p.b; }

void main() {
  vec4 ap = texture(uAtlas, vAtlas);
  float cov = ap.a;
  float depth = ap.r;
  float coarse = mix(ap.g, uOverrideC, uUseOverride);
  float procB = ap.b;

  // 清玻区域（遮罩外）粗糙度归零，保证透明
  float rough = frostRoughness(depth, coarse, procB) * smoothstep(0.02, 0.30, cov);
  float sigma = frostSigmaPx(rough, uDistScale);
  float haze = frostHaze(rough);
  float clarity = frostClarity(rough);

  vec3 bgSharp = texture(uBg, vScreen).rgb;
  vec3 bgBlur = blurBackground(vScreen, sigma);

  // 透射图像：模糊 PSF 与清晰分量按清晰度混合
  vec3 transmitted = mix(bgBlur, bgSharp, clamp(clarity * 0.85, 0.0, 1.0));

  // 浮雕法线（高度场邻域差分）——深雕纹路边缘在侧光下产生明暗
  vec4 aL = texture(uAtlas, vAtlas - vec2(uAtlasTexel.x, 0.0));
  vec4 aR = texture(uAtlas, vAtlas + vec2(uAtlasTexel.x, 0.0));
  vec4 aD = texture(uAtlas, vAtlas - vec2(0.0, uAtlasTexel.y));
  vec4 aU = texture(uAtlas, vAtlas + vec2(0.0, uAtlasTexel.y));
  float hL = heightAt(aL), hR = heightAt(aR), hD = heightAt(aD), hU = heightAt(aU);
  float hGain = 22.0 * uReliefGain;
  vec3 N = normalize(vec3(-(hR - hL) * hGain, (hU - hD) * hGain, 1.0));
  // 高度场梯度：雕刻纹路边缘（模板轮廓）的轮廓光来源
  float edge = clamp(length(vec2(hR - hL, hU - hD)) * 1.25, 0.0, 1.0);

  vec3 Lday = normalize(vec3(-0.55, 0.50, 0.72)); // 左上方侧光（掠射）
  float diff = max(dot(N, Lday), 0.0);
  vec3 H = normalize(Lday + vec3(0.0, 0.0, 1.0));
  float spec = pow(max(dot(N, H), 0.0), 56.0);

  float blurLum = dot(bgBlur, vec3(0.299, 0.587, 0.114));

  // 白天：磨砂面 = 冷白漫反射 + 侧光浮雕明暗 + 窗口高光
  vec3 frostDay = vec3(0.905, 0.930, 0.970) * (0.52 + 0.72 * diff)
                + vec3(1.0, 0.985, 0.95) * spec * 0.60;
  // 夜间：背光被磨砂散射成暖光晕，亮度来自后方模糊场景（增益克制，避免花纹糊成过曝团）
  vec3 warmBack = vec3(1.0, 0.80, 0.56);
  vec3 frostNight = warmBack * (0.07 + 1.10 * blurLum) * (0.35 + 0.62 * haze)
                  + warmBack * spec * 0.08;

  vec3 frost = mix(frostDay, frostNight, uNight);
  float veil = clamp(haze * (0.58 + 0.30 * rough), 0.0, 0.93);
  vec3 color = mix(transmitted, frost, veil);

  // 夜间散射增亮（花纹发光感，克制）
  color += uNight * warmBack * blurLum * haze * 0.30;
  // 夜间雕刻边缘的背光轮廓光：开灯后深雕花纹仍能读出轮廓层次
  color += uNight * warmBack * edge * (0.30 + 0.70 * haze) * 0.55;
  // 白天浮雕侧光层次与边缘高光
  color += (1.0 - uNight) * vec3(1.0) * diff * cov * rough * 0.16;
  color += (1.0 - uNight) * vec3(1.0, 0.98, 0.92) * edge * diff * cov * 0.22;

  // 玻璃本体色调（普通玻璃厚了泛绿；超白近中性）
  color *= uGlassTint;

  // 整块玻璃的斜向环境反光带 + 微弱菲涅尔感
  float band = exp(-pow((vScreen.x * 0.72 + vScreen.y * 0.92 - 0.98) * 3.4, 2.0));
  float sheen = band * 0.055 * (0.35 + 0.65 * cov) * mix(1.0, 0.22, uNight);
  color += sheen * vec3(1.0, 0.99, 0.96);

  // 轻微暗角，聚焦隔断
  vec2 q = vScreen - 0.5;
  float vig = 1.0 - 0.16 * dot(q, q) * 2.0;
  color *= vig;

  // 柔和肩部压缩 + gamma，防止高亮光源/重磨砂区域硬切白
  color = color / (1.0 + color * 0.22);
  color = pow(clamp(color, 0.0, 1.0), vec3(0.95));
  outColor = vec4(color, 1.0);
}
`;

export const SOLID_VERT = /* glsl */ `#version 300 es
precision highp float;
in vec2 aMm;
in float aShade;
uniform vec2 uCanvasPx;
uniform float uScalePxMm;
uniform vec2 uViewCenterMm;
out float vShade;
void main() {
  vec2 px = uCanvasPx * 0.5 + (aMm - uViewCenterMm) * uScalePxMm;
  vec2 clip = vec2(px.x / uCanvasPx.x * 2.0 - 1.0, 1.0 - px.y / uCanvasPx.y * 2.0);
  gl_Position = vec4(clip, 0.0, 1.0);
  vShade = aShade;
}
`;

export const SOLID_FRAG = /* glsl */ `#version 300 es
precision highp float;
in float vShade;
out vec4 outColor;
uniform vec3 uColor;
uniform float uNight;
void main() {
  vec3 c = uColor * vShade;
  c *= mix(1.0, 0.5, uNight);
  outColor = vec4(c, 1.0);
}
`;

export const BG_VERT = /* glsl */ `#version 300 es
precision highp float;
in vec2 aPos;
out vec2 vUv;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
  vUv = aPos * 0.5 + 0.5;
}
`;

export const BG_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uBg;
void main() {
  vec3 c = texture(uBg, vUv).rgb;
  outColor = vec4(c, 1.0);
}
`;
