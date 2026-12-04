import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../store/useStore';
import { FrostRenderer, type PanelRenderInput } from '../webgl/FrostRenderer';
import { rasterizePattern } from '../pattern/rasterizer';
import { renderBackground } from '../scene/background';
import { GRIT_MAX, GRIT_MIN, blurLevel01, blurRadiusMm, clamp } from '../optics/frostModel';
import type { SceneMode, ViewDistance } from '../types';

export function PreviewPage(): JSX.Element {
  const cur = useStore((s) => s.current)!;
  const setScene = useStore((s) => s.setScene);
  const setView = useStore((s) => s.setView);
  const setProcess = useStore((s) => s.setProcess);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<FrostRenderer | null>(null);
  const [supported, setSupported] = useState(true);
  const [error, setError] = useState('');
  const [rasterVer, setRasterVer] = useState(0);

  // 图案深度纹理缓存：patternId + 分区参数签名 → canvas
  const frostCache = useRef(new Map<string, HTMLCanvasElement>());
  const [frostPanels, setFrostPanels] = useState<PanelRenderInput[]>([]);

  const signature = useMemo(
    () =>
      cur.patterns
        .map((p) => `${p.id}:${p.regions.map((r) => `${r.elementIds.join('|')}=${r.depth}`).join(';')}`)
        .join('||'),
    [cur.patterns],
  );

  // 分区或图案变化 → 重新光栅化
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const next: PanelRenderInput[] = [];
      for (const panel of cur.panels) {
        if (!panel.patternId) {
          next.push({ frostCanvas: null, widthMm: panel.widthMm, heightMm: panel.heightMm });
          continue;
        }
        const pat = cur.patterns.find((p) => p.id === panel.patternId);
        if (!pat) {
          next.push({ frostCanvas: null, widthMm: panel.widthMm, heightMm: panel.heightMm });
          continue;
        }
        const key = `${pat.id}@${signature}`;
        let c = frostCache.current.get(key);
        if (!c) {
          try {
            c = await rasterizePattern(pat, 1024);
            frostCache.current.set(key, c);
          } catch (e) {
            if (!cancelled) setError(e instanceof Error ? e.message : '图案光栅化失败');
            continue;
          }
        }
        if (!cancelled) next.push({ frostCanvas: c, widthMm: panel.widthMm, heightMm: panel.heightMm });
      }
      if (!cancelled) {
        setFrostPanels(next);
        setRasterVer((v) => v + 1);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [cur.panels, cur.patterns, signature]);

  // 背景只随场景变
  const bgCanvas = useMemo(() => renderBackground(cur.scene, 1024, 1024), [cur.scene]);

  // 初始化渲染器
  useEffect(() => {
    if (!FrostRenderer.isSupported()) {
      setSupported(false);
      return;
    }
    const canvas = canvasRef.current!;
    try {
      rendererRef.current = new FrostRenderer(canvas);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'WebGL2 初始化失败');
    }
    return () => {
      rendererRef.current?.dispose();
      rendererRef.current = null;
    };
  }, []);

  // 每帧参数变化 → 重绘
  useEffect(() => {
    const renderer = rendererRef.current;
    const canvas = canvasRef.current;
    if (!renderer || !canvas || !supported) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = canvas.getBoundingClientRect();
    const W = Math.max(64, Math.round(rect.width * dpr));
    const H = Math.max(64, Math.round(rect.height * dpr));
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }

    renderer.renderPartition(
      frostPanels.length ? frostPanels : cur.panels.map((p) => ({ frostCanvas: null, widthMm: p.widthMm, heightMm: p.heightMm })),
      bgCanvas,
      {
        gritMesh: cur.process.gritMesh,
        process: cur.process.process,
        thicknessMm: cur.thicknessMm,
        depthScale: cur.process.depthScale,
        scene: cur.scene,
        light: cur.scene === 'night' ? cur.nightBacklight : cur.daySideLight,
        distance: cur.viewDistance,
        glassKind: cur.glassKind,
      },
      cur.gapMm,
    );
  }, [frostPanels, bgCanvas, cur, supported, rasterVer]);

  const sampleBlur = blurRadiusMm(cur.process.gritMesh, 0.7, cur.process.process, cur.thicknessMm, cur.viewDistance);
  const sampleLevel = blurLevel01(cur.process.gritMesh, 0.7, cur.process.process, cur.thicknessMm, cur.viewDistance);

  return (
    <div className="grid cols-2">
      <div className="card" style={{ gridRow: 'span 2' }}>
        <h2>整面隔断透光预览</h2>
        <div className="canvas-wrap" style={{ aspectRatio: '3 / 4' }}>
          {supported ? (
            <canvas ref={canvasRef} style={{ width: '100%', height: '100%' }} />
          ) : (
            <div className="empty">当前浏览器不支持 WebGL2，请使用新版 Chrome/Edge</div>
          )}
        </div>
        {error && <div className="muted small" style={{ color: 'var(--danger)', marginTop: 8 }}>{error}</div>}
        <div className="muted small" style={{ marginTop: 8 }}>
          按真实 mm 比例拼接 {cur.panels.length} 联，拼缝 {cur.gapMm}mm；
          磨砂纹理与模糊全部由自定义 GLSL 着色器实时计算。
        </div>
      </div>

      <div className="card">
        <h2>场景与观察条件</h2>
        <div className="pill-group" style={{ marginBottom: 14 }}>
          {(['day', 'night'] as SceneMode[]).map((s) => (
            <button key={s} className={cur.scene === s ? 'sel' : ''} onClick={() => setScene(s)}>
              {s === 'day' ? '白天侧光' : '夜间背光'}
            </button>
          ))}
        </div>
        <label>{cur.scene === 'day' ? '侧光强度' : '背光强度'}</label>
        <input type="range" min={0.3} max={1.5} step={0.01}
          value={cur.scene === 'day' ? cur.daySideLight : cur.nightBacklight}
          onChange={(e) => setView(cur.scene === 'day' ? { daySideLight: Number(e.target.value) } : { nightBacklight: Number(e.target.value) })} />
        <h3>隔着玻璃看物体的距离（影响几何模糊）</h3>
        <div className="pill-group">
          {(['near', 'mid', 'far'] as ViewDistance[]).map((d) => (
            <button key={d} className={cur.viewDistance === d ? 'sel' : ''} onClick={() => setView({ viewDistance: d })}>
              {d === 'near' ? '近 0.6×' : d === 'mid' ? '中 1.0×' : '远 1.55×'}
            </button>
          ))}
        </div>
      </div>

      <div className="card">
        <h2>实时砂目 —— 模糊联动</h2>
        <div className="row">
          <input type="range" min={GRIT_MIN} max={GRIT_MAX} step={1} value={cur.process.gritMesh}
            onChange={(e) => setProcess({ gritMesh: Number(e.target.value) })} />
          <span className="tag fixed" style={{ minWidth: 70, textAlign: 'center' }}>{cur.process.gritMesh}#</span>
        </div>
        <div className="meter" style={{ margin: '12px 0 6px' }}>
          <i style={{ width: `${clamp(sampleLevel, 0, 100)}%` }} />
        </div>
        <div className="muted small">
          深度 0.70 样点：弥散圆 ≈ <b>{sampleBlur.toFixed(2)} mm</b>，模糊等级 <b>{sampleLevel.toFixed(1)}/100</b>。
          拖动滑块，画面中背景物体的模糊连续变化（mipmap LOD 浮点插值，无档位跳变）。
        </div>
      </div>
    </div>
  );
}
