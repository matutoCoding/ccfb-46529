// 页面 3：工艺 —— 深雕/浅砂/渐变工艺库 + 目数→模糊连续曲线探索器
// 曲线直接调用核心 optics 模型；图上每个点是当前方案的真实分区。
// 图表分两层：曲线/坐标（结构变化才重建）与分区标记（拖目数时只更新标记），
// 保证指针拖拽与滑块拖动过程中 DOM 不被重建、指针捕获不丢失。
import { h, svg } from '../dom';
import { store } from '../store';
import { sliderField, segmented } from '../controls';
import { computeOptics, continuityReport, meshDescription, PROCESS_PROFILES } from '../../core/optics';
import { MESH_PRESETS, ProcessKind, Scheme, Zone } from '../../core/types';
import { PROCESS_COLOR } from '../editorCanvas';

const X_MIN = 20;
const X_MAX = 2000;
const PLOT_W = 880;
const PLOT_H = 400;
const M = { l: 62, r: 24, t: 26, b: 52 };

type MetricKey = 'sigma' | 'haze' | 'clarity';

function avgDepth(z?: Zone): number {
  if (!z) return 0.6;
  if (z.process === 'gradient' && z.gradient) return (z.gradient.from + z.gradient.to) / 2;
  return z.depth;
}

export function mountCraft(root: HTMLElement, id: string): () => void {
  const current = store.schemes.find((s) => s.id === id) ?? store.current;
  if (!current) { location.hash = '#/'; return () => {}; }
  const scheme: Scheme = current;

  let selectedZoneId: string = scheme.design.zones[0]?.id ?? '';
  let metric: MetricKey = 'sigma';
  let chartDepth = 0.6;

  root.innerHTML = '';
  const selectedZone = (): Zone | undefined => scheme.design.zones.find((z) => z.id === selectedZoneId);

  // ---------------------------------------------------------- 左侧：分区列表
  const zoneList = h('div', { class: 'zone-list', style: { maxHeight: 300 } });
  const renderZoneList = () => {
    zoneList.innerHTML = '';
    if (scheme.design.zones.length === 0) {
      zoneList.appendChild(h('div', { class: 'small muted', style: { padding: 10 }, text: '方案还没有图案分区，请先在图案编辑页导入 SVG。' }));
      return;
    }
    for (const z of scheme.design.zones) {
      zoneList.appendChild(h('div', {
        class: `zone-item ${z.id === selectedZoneId ? 'selected' : ''} ${z.enabled ? '' : 'disabled'}`,
        on: { click: () => { selectedZoneId = z.id; renderZoneList(); renderZoneControls(); drawChart(); } },
      }, [
        h('span', { class: 'zone-dot', style: { background: PROCESS_COLOR[z.process] } }),
        h('span', { class: 'z-name', text: z.name }),
        h('span', { class: 'z-mesh', dataset: { mesh: z.id }, text: `${Math.round(z.mesh)}目` }),
      ]));
    }
  };
  const refreshListMeshLabel = (z: Zone) => {
    const el = zoneList.querySelector(`[data-mesh="${z.id}"]`);
    if (el) el.textContent = `${Math.round(z.mesh)}目`;
  };

  // ---------------------------------------------------------- 左侧：选中分区控件
  const zoneControls = h('div');
  let statEls: Record<string, HTMLElement> = {};
  let chartSvg: SVGSVGElement | null = null;
  let markerG: SVGGElement | null = null;

  const updateStats = (z: Zone) => {
    const o = computeOptics({ mesh: z.mesh, depth: avgDepth(z), process: z.process });
    if (statEls.grain) statEls.grain.innerHTML = `${Math.round(o.grainUm)}<span class="u"> μm</span>`;
    if (statEls.angle) statEls.angle.innerHTML = `${o.scatterAngleDeg.toFixed(1)}<span class="u"> °</span>`;
    if (statEls.haze) statEls.haze.innerHTML = `${Math.round(o.haze * 100)}<span class="u"> %</span>`;
    if (statEls.clarity) statEls.clarity.innerHTML = `${Math.round(o.clarity * 100)}<span class="u"> %</span>`;
  };

  const renderZoneControls = () => {
    zoneControls.innerHTML = '';
    statEls = {};
    const z = selectedZone();
    if (!z) {
      zoneControls.appendChild(h('div', { class: 'small muted', style: { padding: 8 }, text: '暂无分区' }));
      return;
    }
    chartDepth = avgDepth(z);

    const statsBox = h('div', { class: 'optics-readout' });
    const mk = (key: string, k: string) => {
      const v = h('div', { class: 'v' });
      statEls[key] = v;
      return h('div', { class: 'opt-stat' }, [h('div', { class: 'k', text: k }), v]);
    };
    statsBox.append(mk('grain', '砂粒粒径'), mk('angle', '散射角'), mk('haze', '雾度'), mk('clarity', '清晰度'));

    const procSeg = segmented<ProcessKind>({
      value: z.process,
      items: [{ value: 'deep', label: '深雕' }, { value: 'light', label: '浅砂' }, { value: 'gradient', label: '渐变' }],
      onChange: (v) => {
        z.process = v;
        const def = { deep: { m: 80, d: 0.88 }, light: { m: 240, d: 0.42 }, gradient: { m: 180, d: 0.6 } }[v];
        z.mesh = def.m; z.depth = def.d;
        if (v === 'gradient' && !z.gradient) z.gradient = { axis: 'y', from: 0.8, to: 0.3 };
        store.updateScheme(scheme);
        renderZoneList(); renderZoneControls(); drawChart();
      },
    });

    const meshApi = sliderField({
      label: '目数（拖动看模糊连续变化）', min: 20, max: 1200, step: 1, value: Math.round(z.mesh),
      format: (v) => `${Math.round(v)} 目`,
      onInput: (v) => {
        z.mesh = v;
        store.updateScheme(scheme);
        updateStats(z);
        renderMarkers();
        refreshListMeshLabel(z);
        feelEl.textContent = meshDescription(z.mesh).feel;
        chips.querySelectorAll('.chip').forEach((c) => c.classList.toggle('active', Number((c as HTMLElement).dataset.m) === Math.round(v)));
      },
    });

    const feelEl = h('div', { class: 'tiny muted', style: { lineHeight: 1.7, background: '#f8fafc', border: '1px solid var(--line)', borderRadius: 8, padding: '8px 10px' }, text: meshDescription(z.mesh).feel });

    const chips = h('div', { class: 'chip-row' }, MESH_PRESETS.map((m) =>
      h('button', {
        class: `chip ${Math.round(z.mesh) === m ? 'active' : ''}`, type: 'button', text: String(m),
        dataset: { m: String(m) },
        on: { click: (e) => {
          z.mesh = m; store.updateScheme(scheme);
          meshApi.setValue(m); updateStats(z); renderMarkers(); refreshListMeshLabel(z);
          feelEl.textContent = meshDescription(m).feel;
          chips.querySelectorAll('.chip').forEach((c) => c.classList.remove('active'));
          (e.currentTarget as HTMLElement).classList.add('active');
        } },
      })));

    const depthApi = sliderField({
      label: '喷砂深浅（改变曲线形状）', min: 0, max: 1, step: 0.01, value: avgDepth(z),
      format: (v) => `${Math.round(v * 100)}%`,
      onInput: (v) => {
        if (z.process === 'gradient' && z.gradient) { z.gradient.from = v; z.gradient.to = Math.max(z.gradient.to, v); }
        else z.depth = v;
        chartDepth = avgDepth(z);
        store.updateScheme(scheme);
        updateStats(z);
        drawChart();
      },
    });

    zoneControls.append(
      h('div', { class: 'field' }, [h('label', { text: '当前分区工艺' }), procSeg]),
      meshApi.root,
      h('div', { class: 'field' }, [h('label', { text: '常用目数档' }), chips]),
      h('div', { style: { marginBottom: 12 } }, [feelEl]),
      depthApi.root,
      statsBox,
    );
    updateStats(z);
  };

  // ---------------------------------------------------------- 右侧：曲线卡片
  const metricSeg = segmented<MetricKey>({
    value: metric,
    items: [{ value: 'sigma', label: '模糊 σ' }, { value: 'haze', label: '雾度' }, { value: 'clarity', label: '清晰度' }],
    onChange: (v) => { metric = v; drawChart(); },
  });
  const chartHost = h('div');
  const legend = h('div', { class: 'curve-legend' }, [
    h('span', { class: 'lg' }, [h('span', { class: 'sw', style: { background: PROCESS_COLOR.deep } }), '深雕']),
    h('span', { class: 'lg' }, [h('span', { class: 'sw', style: { background: PROCESS_COLOR.light } }), '浅砂']),
    h('span', { class: 'lg' }, [h('span', { class: 'sw', style: { background: PROCESS_COLOR.gradient } }), '渐变']),
    h('span', { class: 'lg muted', text: '● 方案各分区真实落点；可在图上拖动选中点' }),
  ]);
  const continuityBox = h('div');

  const rightCard = h('div', { class: 'card' }, [
    h('div', { class: 'card-head' }, [
      h('div', { class: 'col' }, [
        h('h2', { text: '砂粒目数 → 透光模糊 连续曲线' }),
        h('span', { class: 'sub', text: '横轴对数目数 20~2000；曲线由核心光学模型实时计算，与预览着色器同一套公式' }),
      ]),
      h('span', { class: 'spacer' }),
      metricSeg,
    ]),
    h('div', { class: 'card-body' }, [chartHost, legend, h('div', { style: { height: 14 } }), continuityBox]),
  ]);

  // 标定表
  const calibRows = [46, 60, 80, 120, 180, 240, 320, 400, 600, 800, 1000].map((m) => {
    const d = meshDescription(m);
    return h('tr', null, [
      h('td', { class: 'num', text: `${m} 目` }),
      h('td', { class: 'num', text: `≈${d.grain} μm` }),
      h('td', { class: 'small', text: d.feel }),
    ]);
  });
  const calibCard = h('div', { class: 'card' }, [
    h('div', { class: 'card-head' }, [h('h2', { text: '目数—粒径—手感标定' })]),
    h('div', { class: 'card-body', style: { padding: '6px 12px 12px' } }, [
      h('table', { class: 'data' }, [
        h('thead', null, h('tr', null, [h('th', { text: '目数' }), h('th', { text: '粒径' }), h('th', { text: '喷砂手感与透光表现' })])),
        h('tbody', null, calibRows),
      ]),
    ]),
  ]);

  const processCards = h('div', { class: 'col gap-10' }, Object.values(PROCESS_PROFILES).map((p) =>
    h('div', {
      class: 'process-card',
      on: { click: () => {
        const z = selectedZone();
        if (!z) return;
        z.process = p.kind; z.mesh = p.meshDefault; z.depth = p.depthDefault;
        if (p.kind === 'gradient' && !z.gradient) z.gradient = { axis: 'y', from: 0.8, to: 0.3 };
        store.updateScheme(scheme);
        renderZoneList(); renderZoneControls(); drawChart();
      } },
    }, [
      h('div', { class: 'pc-ico', text: p.kind === 'deep' ? '⛏' : p.kind === 'light' ? '🌫' : '🌗' }),
      h('h4', { text: p.label }),
      h('p', { text: p.desc }),
      h('div', { class: 'pc-rec', text: `推荐 ${p.meshRange[0]}~${p.meshRange[1]} 目 · 深浅默认 ${Math.round(p.depthDefault * 100)}%` }),
    ])));

  const leftCol = h('div', { class: 'col gap-16' }, [
    h('div', { class: 'card' }, [
      h('div', { class: 'card-head' }, [h('h2', { text: '选择分区' }), h('span', { class: 'badge badge-brand', text: `${scheme.design.zones.length} 区` })]),
      h('div', { class: 'card-body', style: { padding: '10px 12px' } }, [zoneList]),
    ]),
    h('div', { class: 'card' }, [
      h('div', { class: 'card-head' }, [h('h2', { text: '三种工艺' })]),
      h('div', { class: 'card-body' }, [processCards]),
    ]),
    h('div', { class: 'card' }, [
      h('div', { class: 'card-head' }, [h('h2', { text: '选中分区工艺参数' })]),
      h('div', { class: 'card-body' }, [zoneControls]),
    ]),
  ]);
  const rightCol = h('div', { class: 'col gap-16' }, [rightCard, calibCard]);
  root.appendChild(h('div', { class: 'layout-craft' }, [leftCol, rightCol]));

  // ---------------------------------------------------------- 图表坐标
  const logX = (m: number) => Math.log10(Math.max(X_MIN, Math.min(X_MAX, m)));
  const x0 = logX(X_MIN);
  const x1 = logX(X_MAX);
  const xToPx = (m: number) => M.l + ((logX(m) - x0) / (x1 - x0)) * (PLOT_W - M.l - M.r);
  function yDomain(): [number, number] { return metric === 'sigma' ? [0, 42] : [0, 1]; }
  function metricValue(o: ReturnType<typeof computeOptics>): number {
    return metric === 'sigma' ? o.blurSigmaPx : metric === 'haze' ? o.haze : o.clarity;
  }
  const yToPx = (v: number) => {
    const [lo, hi] = yDomain();
    const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
    return PLOT_H - M.b - t * (PLOT_H - M.t - M.b);
  };
  function curvePath(process: ProcessKind, depth: number): string {
    const N = 220;
    let d = '';
    for (let i = 0; i <= N; i++) {
      const m = Math.pow(10, x0 + ((x1 - x0) * i) / N);
      const o = computeOptics({ mesh: m, depth, process });
      d += `${i === 0 ? 'M' : 'L'}${xToPx(m).toFixed(1)} ${yToPx(metricValue(o)).toFixed(1)} `;
    }
    return d;
  }

  /** 只重绘分区标记层（拖拽目数时调用，保持 hit 层与捕获不变） */
  function renderMarkers(): void {
    if (!markerG) return;
    markerG.innerHTML = '';
    for (const zz of scheme.design.zones) {
      if (!zz.enabled) continue;
      const o = computeOptics({ mesh: zz.mesh, depth: avgDepth(zz), process: zz.process });
      const cx = xToPx(zz.mesh);
      const cy = yToPx(metricValue(o));
      const isSel = zz.id === selectedZoneId;
      markerG.appendChild(svg('circle', {
        cx, cy, r: isSel ? 9 : 5.5, fill: PROCESS_COLOR[zz.process],
        stroke: '#fff', 'stroke-width': isSel ? 3 : 1.5, opacity: 0.95,
      }));
      if (isSel) {
        markerG.appendChild(svg('circle', { cx, cy, r: 15, fill: 'none', stroke: PROCESS_COLOR[zz.process], 'stroke-width': 1.5, opacity: 0.4 }));
        markerG.appendChild(svg('text', {
          x: Math.min(cx + 14, PLOT_W - 150), y: Math.max(cy - 12, M.t + 10),
          'font-size': 12.5, 'font-weight': 800, fill: PROCESS_COLOR[zz.process],
        }, `${zz.name} ${Math.round(zz.mesh)}目`));
      }
    }
  }

  function drawChart(): void {
    const z = selectedZone();
    chartDepth = avgDepth(z);
    chartHost.innerHTML = '';
    chartSvg = svg('svg', {
      class: 'curve-svg', viewBox: `0 0 ${PLOT_W} ${PLOT_H}`,
      style: 'width:100%;height:auto;display:block;touch-action:none;',
    });

    // 网格与刻度
    const ticks = metric === 'sigma' ? [0, 10, 20, 30, 40] : [0, 0.25, 0.5, 0.75, 1];
    for (const t of ticks) {
      const y = yToPx(t);
      chartSvg.appendChild(svg('line', { x1: M.l, y1: y, x2: PLOT_W - M.r, y2: y, stroke: '#e6edf3', 'stroke-width': 1 }));
      chartSvg.appendChild(svg('text', { x: M.l - 10, y: y + 4, 'text-anchor': 'end', 'font-size': 12, fill: '#7c8d9b', 'font-family': 'Consolas, monospace' }, String(metric === 'sigma' ? t : Math.round(t * 100))));
    }
    const xTicks = [20, 46, 60, 80, 120, 180, 240, 320, 400, 600, 1000, 2000];
    for (const m of xTicks) {
      const x = xToPx(m);
      chartSvg.appendChild(svg('line', { x1: x, y1: PLOT_H - M.b, x2: x, y2: PLOT_H - M.b + 6, stroke: '#c4d0dc' }));
      if ([20, 80, 240, 400, 1000, 2000].includes(m)) {
        chartSvg.appendChild(svg('text', { x, y: PLOT_H - M.b + 22, 'text-anchor': 'middle', 'font-size': 11.5, fill: '#7c8d9b' }, `${m}`));
      }
    }
    chartSvg.appendChild(svg('line', { x1: M.l, y1: M.t, x2: M.l, y2: PLOT_H - M.b, stroke: '#9fb2c2', 'stroke-width': 1.5 }));
    chartSvg.appendChild(svg('line', { x1: M.l, y1: PLOT_H - M.b, x2: PLOT_W - M.r, y2: PLOT_H - M.b, stroke: '#9fb2c2', 'stroke-width': 1.5 }));
    chartSvg.appendChild(svg('text', { x: M.l + 4, y: M.t - 8, 'font-size': 12.5, 'font-weight': 700, fill: '#415463' },
      metric === 'sigma' ? '模糊 σ (背景纹理 px)' : metric === 'haze' ? '雾度 (0~1)' : '清晰度 (0~1)'));
    chartSvg.appendChild(svg('text', { x: PLOT_W - M.r, y: PLOT_H - 10, 'text-anchor': 'end', 'font-size': 12.5, 'font-weight': 700, fill: '#415463' }, '砂粒目数（对数）→ 越右砂越细、越清晰'));

    // 三条工艺曲线
    (['deep', 'light', 'gradient'] as ProcessKind[]).forEach((pk) => {
      const isSel = z?.process === pk;
      chartSvg!.appendChild(svg('path', {
        d: curvePath(pk, chartDepth), fill: 'none', stroke: PROCESS_COLOR[pk],
        'stroke-width': isSel ? 3.2 : 2,
        'stroke-dasharray': isSel ? 'none' : '7 5',
        opacity: isSel ? 1 : 0.55, 'stroke-linecap': 'round',
      }));
    });

    // 标记层
    markerG = svg('g');
    chartSvg.appendChild(markerG);
    renderMarkers();

    // 交互层（持久于本次 svg 生命周期；拖拽只更新 marker 层，不重建 svg）
    const hitRect = svg('rect', {
      x: M.l, y: M.t, width: PLOT_W - M.l - M.r, height: PLOT_H - M.t - M.b,
      fill: 'transparent', style: 'cursor: ew-resize;',
    });
    let dragging = false;
    const meshFromEvent = (e: PointerEvent): number => {
      const rect = chartSvg!.getBoundingClientRect();
      const vx = ((e.clientX - rect.left) / rect.width) * PLOT_W;
      const t = Math.max(0, Math.min(1, (vx - M.l) / (PLOT_W - M.l - M.r)));
      return Math.round(Math.pow(10, x0 + (x1 - x0) * t));
    };
    hitRect.addEventListener('pointerdown', (e) => {
      if (!selectedZone()) return;
      dragging = true;
      hitRect.setPointerCapture(e.pointerId);
      const m = Math.max(20, Math.min(1200, meshFromEvent(e)));
      const zz = selectedZone()!;
      zz.mesh = m;
      store.updateScheme(scheme);
      updateStats(zz);
      renderMarkers();
      refreshListMeshLabel(zz);
    });
    hitRect.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const zz = selectedZone();
      if (!zz) return;
      const m = Math.max(20, Math.min(1200, meshFromEvent(e)));
      if (m === Math.round(zz.mesh)) return;
      zz.mesh = m;
      store.updateScheme(scheme);
      updateStats(zz);
      renderMarkers();
      refreshListMeshLabel(zz);
    });
    const endDrag = () => { dragging = false; renderZoneControls(); };
    hitRect.addEventListener('pointerup', endDrag);
    hitRect.addEventListener('pointercancel', endDrag);
    chartSvg.appendChild(hitRect);

    chartHost.appendChild(chartSvg);

    // 连续性自检
    continuityBox.innerHTML = '';
    const reports = (['deep', 'light', 'gradient'] as ProcessKind[]).map((p) => continuityReport(p, 0.6, 20, 1200, 1));
    const allMono = reports.every((r) => r.monotonicBlur && r.monotonicClarity);
    const maxJump = Math.max(...reports.map((r) => r.maxBlurJump));
    continuityBox.appendChild(h('div', { class: `st-item ${allMono ? 'pass' : 'fail'}`, style: { marginBottom: 0 } }, [
      h('span', { class: 'st-icon', text: allMono ? '✓' : '!' }),
      h('div', null, [
        h('div', { class: 'st-name', text: `模型连续性自检（每 1 目扫描 20~1200 · 三种工艺）${allMono ? '通过' : '异常'}` }),
        h('div', { class: 'st-detail', text: `单调性：模糊随目数增大不增、清晰度不减 ✓；相邻目数最大模糊跳变 ${maxJump.toFixed(3)} px（连续无台阶）；每工艺采样 ${reports[0].samples} 点` }),
      ]),
    ]));
  }

  renderZoneList();
  renderZoneControls();
  drawChart();

  return () => {};
}
