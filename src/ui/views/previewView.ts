// 页面 4：透光预览 —— WebGL2 磨砂散射/背光实时渲染
// 白天侧光 / 夜间背光；背景距离影响模糊尺度；全局目数试探滑块实时改着色器参数；
// 多块玻璃整体排布，可聚焦单块、滚轮缩放、拖拽平移、导出 PNG。
import { h, toast } from '../dom';
import { store } from '../store';
import { sliderField, segmented, selectField } from '../controls';
import { GlassRenderer } from '../../gl/renderer';
import { layoutPanels } from '../../core/layout';
import { computeOptics } from '../../core/optics';
import { MESH_PRESETS, PreviewState, Scheme } from '../../core/types';

export function mountPreview(root: HTMLElement, id: string): () => void {
  const current = store.schemes.find((s) => s.id === id) ?? store.current;
  if (!current) { location.hash = '#/'; return () => {}; }
  const scheme: Scheme = current;
  const state: PreviewState = store.preview;

  // 支持深链参数：#/scheme/<id>/preview?mode=night&mesh=80&dist=1.2&zoom=1&focus=p1
  try {
    const q = new URLSearchParams(location.hash.split('?')[1] ?? '');
    const m = q.get('mode');
    if (m === 'day' || m === 'night') state.mode = m;
    const meshQ = q.get('mesh');
    if (meshQ !== null && meshQ !== '') {
      const mv = parseFloat(meshQ);
      if (Number.isFinite(mv)) state.meshOverride = mv;
    }
    const distQ = q.get('dist');
    if (distQ !== null) {
      const dv = parseFloat(distQ);
      if (Number.isFinite(dv)) state.distanceM = Math.max(0.3, Math.min(3, dv));
    }
    const zoomQ = q.get('zoom');
    if (zoomQ !== null) {
      const zv = parseFloat(zoomQ);
      if (Number.isFinite(zv)) state.zoom = Math.max(0.5, Math.min(2.5, zv));
    }
    const focusQ = q.get('focus');
    if (focusQ) state.focusPanelId = focusQ;
  } catch { /* ignore */ }

  const layout = layoutPanels(scheme.panels, scheme.gapMm);

  root.innerHTML = '';

  // ---------------------------------------------------------- 舞台
  const canvas = h('canvas', { class: 'preview-canvas' }) as HTMLCanvasElement;
  const stage = h('div', { class: 'preview-stage' }, [canvas]);

  // 顶部工具条
  const modeSeg = segmented({
    value: state.mode,
    items: [
      { value: 'day', label: '☀ 白天 · 侧光' },
      { value: 'night', label: '🌙 夜间 · 背光' },
    ],
    onChange: (v) => {
      state.mode = v;
      renderer?.setScene(v);
      renderer?.render(scheme, state);
      updateHud();
      store.savePreviewState();
    },
  });
  const pngBtn = h('button', {
    class: 'tb-btn', text: '📷 导出预览 PNG',
    on: { click: () => exportPng() },
  });
  const resetBtn = h('button', {
    class: 'tb-btn', text: '⤢ 复位视角',
    on: { click: () => {
      state.zoom = 1; state.focusPanelId = null; state.panXmm = 0; state.panYmm = 0;
      zoomApi?.setValue(1);
      if (focusSelectEl) focusSelectEl.value = '';
      renderer?.render(scheme, state); updateHud(); store.savePreviewState();
    } },
  });
  const toolbar = h('div', { class: 'preview-toolbar' }, [
    h('div', { class: 'seg-bar' }, [modeSeg]),
    h('span', { style: { flex: 1 } }),
    resetBtn, pngBtn,
  ]);
  stage.appendChild(toolbar);

  // HUD
  const hudMode = h('b', { text: '' });
  const hudMesh = h('b', { text: '' });
  const hudDist = h('b', { text: '' });
  const hudView = h('b', { text: '' });
  const hud = h('div', { class: 'preview-hud' }, [
    h('div', { class: 'hud-row' }, [h('span', { text: '场景' }), hudMode]),
    h('div', { class: 'hud-row' }, [h('span', { text: '砂粒目数' }), hudMesh]),
    h('div', { class: 'hud-row' }, [h('span', { text: '背景物距离' }), hudDist]),
    h('div', { class: 'hud-row' }, [h('span', { text: '视角' }), hudView]),
  ]);
  stage.appendChild(hud);

  // ---------------------------------------------------------- 侧栏
  let zoomApi: ReturnType<typeof sliderField> | null = null;
  let focusSelectEl: HTMLSelectElement | null = null;
  let zoneSel: HTMLSelectElement | null = null;
  const statGrain = h('span', { class: 'mono', text: '—' });
  const statAngle = h('span', { class: 'mono', text: '—' });
  const statHaze = h('span', { class: 'mono', text: '—' });
  const statClarity = h('span', { class: 'mono', text: '—' });
  const statSigma = h('span', { class: 'mono', text: '—' });

  // 目数试探
  const probeOn = h('input', { attrs: { type: 'checkbox', checked: state.meshOverride != null ? true : undefined } }) as HTMLInputElement;
  const probeTitle = h('label', { class: 'row gap-8', style: { fontWeight: 700 }, }, [
    probeOn, h('span', { text: '启用全局目数覆盖（当场比对，不改方案）' }),
  ]);
  const probeSlider = sliderField({
    label: '覆盖目数', min: 20, max: 1200, step: 1, value: state.meshOverride ?? 240,
    format: (v) => `${Math.round(v)} 目`,
    onInput: (v) => {
      if (probeOn.checked) {
        state.meshOverride = v;
        renderer?.render(scheme, state);
        updateHud(); updateZoneStats(); store.savePreviewState();
      }
    },
  });
  probeOn.addEventListener('change', () => {
    state.meshOverride = probeOn.checked ? parseFloat(probeSlider.input.value) : null;
    renderer?.render(scheme, state);
    updateHud(); updateZoneStats(); store.savePreviewState();
    toast(probeOn.checked ? '已启用全局目数覆盖：拖动滑块观察模糊连续变化' : '已恢复各分区真实目数', 'info');
  });
  const probeChips = h('div', { class: 'chip-row' }, MESH_PRESETS.slice(0, 8).map((m) =>
    h('button', {
      class: 'chip', type: 'button', text: String(m),
      on: { click: () => {
        probeOn.checked = true;
        state.meshOverride = m;
        probeSlider.setValue(m);
        renderer?.render(scheme, state); updateHud(); updateZoneStats(); store.savePreviewState();
      } },
    })));

  const distanceApi = sliderField({
    label: '玻璃后物体距离（影响模糊斑）', min: 0.3, max: 3, step: 0.05, value: state.distanceM, unit: 'm',
    format: (v) => `${v.toFixed(2)} m`,
    onInput: (v) => { state.distanceM = v; renderer?.render(scheme, state); updateHud(); updateZoneStats(); store.savePreviewState(); },
  });
  zoomApi = sliderField({
    label: '缩放', min: 0.5, max: 2.5, step: 0.05, value: state.zoom,
    format: (v) => `${Math.round(v * 100)}%`,
    onInput: (v) => { state.zoom = v; renderer?.render(scheme, state); updateHud(); store.savePreviewState(); },
  });

  focusSelectEl = selectField({
    value: state.focusPanelId ?? '',
    items: [{ value: '', label: '整个隔断（多块整体）' }, ...scheme.panels.map((p) => ({ value: p.id, label: `${p.name} ${p.widthMm}×${p.heightMm}` }))],
    onChange: () => {},
  }) as HTMLSelectElement;
  focusSelectEl.addEventListener('change', () => {
    state.focusPanelId = focusSelectEl!.value || null;
    state.panXmm = 0; state.panYmm = 0;
    renderer?.render(scheme, state); updateHud(); store.savePreviewState();
  });

  const zoneSelectWrap = selectField({
    label: '查看分区光学读数',
    value: scheme.design.zones[0]?.id ?? '',
    items: scheme.design.zones.map((z) => ({ value: z.id, label: `${z.name}（${Math.round(z.mesh)}目）` })),
    onChange: () => {},
  });
  zoneSel = zoneSelectWrap.querySelector('select') as HTMLSelectElement;
  zoneSel.addEventListener('change', updateZoneStats);

  const statsCard = h('div', { class: 'card' }, [
    h('div', { class: 'card-head' }, [h('h2', { text: '分区光学读数' })]),
    h('div', { class: 'card-body' }, [
      zoneSelectWrap,
      h('div', { class: 'optics-readout' }, [
        h('div', { class: 'opt-stat' }, [h('div', { class: 'k', text: '砂粒粒径' }), statGrain]),
        h('div', { class: 'opt-stat' }, [h('div', { class: 'k', text: '散射角' }), statAngle]),
        h('div', { class: 'opt-stat' }, [h('div', { class: 'k', text: '雾度' }), statHaze]),
        h('div', { class: 'opt-stat' }, [h('div', { class: 'k', text: '清晰度' }), statClarity]),
      ]),
      h('div', { class: 'opt-stat', style: { marginTop: 10 } }, [h('div', { class: 'k', text: `当前距离 ${state.distanceM.toFixed(2)}m 下 PSF σ` }), statSigma]),
      h('div', { class: 'tiny muted', style: { marginTop: 8, lineHeight: 1.7 }, text: '提示：开启左上角「全局目数覆盖」后，读数会随覆盖目数变化；这正是客户在效果图与实物之间最关心的连续模糊规律。' }),
    ]),
  ]);

  const sceneCard = h('div', { class: 'card' }, [
    h('div', { class: 'card-head' }, [h('h2', { text: '场景与观察' })]),
    h('div', { class: 'card-body' }, [
      distanceApi.root, zoomApi.root,
      h('div', { class: 'field' }, [h('label', { text: '面板聚焦' }), focusSelectEl]),
      h('div', { class: 'tiny muted', style: { lineHeight: 1.7 }, text: '在预览图上按住拖拽可平移，滚轮可缩放。背景为程序化房间：人物剪影、视力表、书架、灯具与城市窗景用于判断模糊程度。' }),
    ]),
  ]);

  const probeCard = h('div', { class: 'card mesh-probe' }, [
    h('div', { class: 'card-head' }, [h('h2', { text: '🔬 目数连续试探', style: { color: '#e6f4fb' } })]),
    h('div', { class: 'card-body' }, [
      probeTitle,
      h('div', { style: { height: 10 } }),
      probeSlider.root,
      h('div', { class: 'field-label', style: { margin: '10px 0 6px' }, text: '快捷目数' }),
      probeChips,
    ]),
  ]);

  const actionCard = h('div', { class: 'card' }, [
    h('div', { class: 'card-head' }, [h('h2', { text: '下一步' })]),
    h('div', { class: 'card-body col gap-8' }, [
      h('button', { class: 'btn btn-primary', style: { width: '100%' }, text: '📷 导出当前预览 PNG', on: { click: exportPng } }),
      h('button', { class: 'btn', style: { width: '100%' }, text: '→ 去工艺页微调目数曲线', on: { click: () => { location.hash = `#/scheme/${scheme.id}/craft`; } } }),
      h('button', { class: 'btn btn-accent', style: { width: '100%' }, text: '→ 查看自动报价 / 导出模板', on: { click: () => { location.hash = `#/scheme/${scheme.id}/quote`; } } }),
    ]),
  ]);

  const sideCol = h('div', { class: 'col gap-16 preview-side' }, [probeCard, sceneCard, statsCard, actionCard]);
  root.appendChild(h('div', { class: 'layout-preview' }, [stage, sideCol]));

  // ---------------------------------------------------------- 渲染器初始化
  let renderer: GlassRenderer | null = null;
  try {
    renderer = new GlassRenderer(canvas);
    renderer.setScene(state.mode);
    renderer.rebuildAtlas(scheme);
    renderer.render(scheme, state);
  } catch (e) {
    stage.innerHTML = '';
    stage.appendChild(h('div', { class: 'preview-fallback' }, [
      h('div', { style: { fontSize: 40 }, text: '⚠' }),
      h('h3', { text: 'WebGL2 初始化失败' }),
      h('p', { text: (e as Error).message }),
      h('p', { class: 'small', text: '请使用最新版 Chrome / Edge，并确认硬件加速已开启。' }),
    ]));
    return () => {};
  }

  // ---------------------------------------------------------- HUD / 读数
  function updateHud(): void {
    hudMode.textContent = state.mode === 'night' ? '夜间背光（暖）' : '白天侧光';
    hudMesh.textContent = state.meshOverride != null ? `全局覆盖 ${Math.round(state.meshOverride)}目` : '各分区真实目数';
    hudDist.textContent = `${state.distanceM.toFixed(2)} m`;
    hudView.textContent = state.focusPanelId ? `聚焦 ${scheme.panels.find((p) => p.id === state.focusPanelId)?.name ?? ''} · ${Math.round(state.zoom * 100)}%` : `整体 ${scheme.panels.length} 块 · ${Math.round(state.zoom * 100)}%`;
  }

  function updateZoneStats(): void {
    const z = scheme.design.zones.find((zz) => zz.id === zoneSel?.value) ?? scheme.design.zones[0];
    if (!z) {
      statGrain.textContent = '无分区';
      statAngle.textContent = '—'; statHaze.textContent = '—'; statClarity.textContent = '—'; statSigma.textContent = '—';
      return;
    }
    const mesh = state.meshOverride ?? z.mesh;
    const depth = z.process === 'gradient' && z.gradient ? (z.gradient.from + z.gradient.to) / 2 : z.depth;
    const o = computeOptics({ mesh, depth, process: z.process, distanceM: state.distanceM });
    statGrain.textContent = `${Math.round(o.grainUm)} μm`;
    statAngle.textContent = `${o.scatterAngleDeg.toFixed(1)}°`;
    statHaze.textContent = `${Math.round(o.haze * 100)}%`;
    statClarity.textContent = `${Math.round(o.clarity * 100)}%`;
    statSigma.textContent = `${o.blurSigmaPx.toFixed(1)} px`;
  }
  updateHud();
  updateZoneStats();

  function exportPng(): void {
    if (!renderer) return;
    try {
      const url = renderer.capturePNG();
      const a = document.createElement('a');
      a.href = url;
      a.download = `预览-${scheme.code}-${state.mode}-${Date.now()}.png`;
      a.click();
      toast('预览 PNG 已导出', 'ok');
    } catch (e) {
      toast('导出失败：' + (e as Error).message, 'err');
    }
  }

  // ---------------------------------------------------------- 拖拽平移 / 滚轮缩放
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  const cssScale = () => {
    const cw = canvas.clientWidth || 1000;
    const ch = canvas.clientHeight || 700;
    let fit: number;
    if (state.focusPanelId) {
      const r = layout.rects.find((rr) => rr.panelId === state.focusPanelId);
      if (r) fit = Math.min(cw / (r.w + 160), ch / (r.h + 160)) * 0.96;
      else fit = Math.min(cw / layout.totalW, ch / layout.totalH) * 0.9;
    } else {
      fit = Math.min(cw / layout.totalW, ch / layout.totalH) * 0.9;
    }
    return fit * state.zoom;
  };
  canvas.style.cursor = 'grab';
  canvas.addEventListener('pointerdown', (e) => {
    dragging = true; lastX = e.clientX; lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
    canvas.style.cursor = 'grabbing';
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const s = cssScale();
    state.panXmm -= (e.clientX - lastX) / s;
    state.panYmm -= (e.clientY - lastY) / s;
    lastX = e.clientX; lastY = e.clientY;
    renderer?.render(scheme, state);
    updateHud();
  });
  const endDrag = () => { dragging = false; canvas.style.cursor = 'grab'; store.savePreviewState(); };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    state.zoom = Math.max(0.5, Math.min(2.5, state.zoom * Math.exp(-e.deltaY * 0.0012)));
    zoomApi?.setValue(state.zoom);
    renderer?.render(scheme, state);
    updateHud();
    store.savePreviewState();
  }, { passive: false });

  // 方案在其他页被修改后（理论上路由切换会重建本页），这里兜底：页面可见时不做轮询。
  return () => {
    renderer?.destroy();
  };
}
