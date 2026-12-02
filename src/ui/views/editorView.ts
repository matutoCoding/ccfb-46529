// 页面 2：图案编辑 —— SVG 导入 / 内置图案 / 分区工艺参数 / 玻璃规格 / 模板导出
import { h, toast, confirmDialog } from '../dom';
import { store } from '../store';
import { sliderField, segmented, selectField, textField, numberField } from '../controls';
import { drawEditorCanvas, hitTestZone, PROCESS_COLOR } from '../editorCanvas';
import { createDesignFromSvg, readFileAsText } from '../../core/svgImport';
import { BUILTIN_PATTERNS } from '../../core/patterns';
import { computeOptics, meshDescription } from '../../core/optics';
import { buildQuote } from '../../core/pricing';
import {
  buildTemplateSvg, buildCraftCsv, buildCraftSheetHtml, downloadText,
} from '../../core/templates';
import { MESH_PRESETS, THICKNESS_PRESETS, Scheme, Zone, ProcessKind, FrameKind, GlassType } from '../../core/types';

export function mountEditor(root: HTMLElement, id: string): () => void {
  const current = store.schemes.find((s) => s.id === id) ?? store.current;
  if (!current) {
    location.hash = '#/';
    return () => {};
  }
  const scheme: Scheme = current;
  let selectedZoneId: string | null = scheme.design.zones[0]?.id ?? null;
  let selectedPanelId = scheme.panels[0]?.id ?? '';
  let hoverId: string | null = null;
  let ro: ResizeObserver | null = null;
  let canvasEl: HTMLCanvasElement | null = null;
  let zoneListWrap: HTMLElement | null = null;
  let zoneEditorWrap: HTMLElement | null = null;
  let glassWrap: HTMLElement | null = null;

  root.innerHTML = '';

  const commit = () => store.updateScheme(scheme);
  const redraw = () => {
    if (canvasEl) drawEditorCanvas(canvasEl, scheme, selectedZoneId, hoverId);
  };

  // ------------------------------------------------------------- 左侧
  const importInput = document.createElement('input');
  importInput.type = 'file';
  importInput.accept = '.svg,image/svg+xml';
  importInput.style.display = 'none';
  importInput.onchange = async () => {
    const f = importInput.files?.[0];
    if (f) await handleSvgFile(f);
    importInput.value = '';
  };

  const dropZone = h('div', {
    class: 'drop-zone',
    html: `<div style="font-size:26px">📄</div><div style="font-weight:700;margin:6px 0 2px">点击选择 / 拖入 SVG 图案</div><div class="tiny">支持 Inkscape / Illustrator / Figma 导出的 SVG，每个图形成为一个可设工艺的分区</div>`,
    on: {
      click: () => importInput.click(),
      dragover: (e) => { e.preventDefault(); dropZone.classList.add('drag'); },
      dragleave: () => dropZone.classList.remove('drag'),
      drop: async (e) => {
        e.preventDefault();
        dropZone.classList.remove('drag');
        const f = (e as DragEvent).dataTransfer?.files?.[0];
        if (f) await handleSvgFile(f);
      },
    },
  });

  const patternGrid = h('div', { class: 'pattern-grid' });
  for (const p of BUILTIN_PATTERNS) {
    const item = h('div', {
      class: 'pattern-item',
      title: p.desc,
      on: { click: () => applyPattern(p.id) },
    }, [
      h('div', { class: 'p-thumb', html: p.svg }),
      h('div', { class: 'p-name', text: p.name }),
    ]);
    if (scheme.design.patternId === p.id) item.classList.add('active');
    patternGrid.appendChild(item);
  }

  const fitSeg = segmented({
    value: scheme.design.placement.fit,
    items: [
      { value: 'contain', label: '完整适配' },
      { value: 'cover', label: '铺满裁剪' },
      { value: 'fill', label: '拉伸铺满' },
    ],
    onChange: (v) => { scheme.design.placement.fit = v; commit(); redraw(); },
  });
  const scaleSlider = sliderField({
    label: '图案缩放', min: 0.5, max: 2, step: 0.01, value: scheme.design.placement.scale,
    format: (v) => `${Math.round(v * 100)}%`,
    onInput: (v) => { scheme.design.placement.scale = v; commit(); redraw(); },
  });
  const offX = sliderField({
    label: '水平偏移', min: -800, max: 800, step: 1, value: scheme.design.placement.offsetXMm, unit: 'mm',
    onInput: (v) => { scheme.design.placement.offsetXMm = v; commit(); redraw(); },
  });
  const offY = sliderField({
    label: '垂直偏移', min: -800, max: 800, step: 1, value: scheme.design.placement.offsetYMm, unit: 'mm',
    onInput: (v) => { scheme.design.placement.offsetYMm = v; commit(); redraw(); },
  });

  const exportSvgBtn = h('button', { class: 'btn btn-primary', style: { width: '100%' }, text: '⬇ 导出 1:1 喷砂模板 SVG', on: { click: () => exportTemplate('svg') } });
  const exportCsvBtn = h('button', { class: 'btn', style: { width: '100%' }, text: '⬇ 工艺单 CSV（Excel）', on: { click: () => exportTemplate('csv') } });
  const exportHtmlBtn = h('button', { class: 'btn', style: { width: '100%' }, text: '⬇ 工艺单 HTML（打印给师傅）', on: { click: () => exportTemplate('html') } });
  const goPreview = h('button', {
    class: 'btn btn-accent', style: { width: '100%' }, text: '进入透光预览 →',
    on: { click: () => { store.setCurrent(scheme.id); location.hash = `#/scheme/${scheme.id}/preview`; } },
  });

  const leftCol = h('div', { class: 'col gap-16' }, [
    h('div', { class: 'card' }, [
      h('div', { class: 'card-head' }, [h('h2', { text: '图案来源' })]),
      h('div', { class: 'card-body' }, [dropZone, importInput, h('div', { class: 'field-label', style: { margin: '14px 0 8px' }, text: '内置图案库（八个客户同款题材）' }), patternGrid]),
    ]),
    h('div', { class: 'card' }, [
      h('div', { class: 'card-head' }, [h('h2', { text: '在隔断上的摆放' })]),
      h('div', { class: 'card-body' }, [
        h('div', { class: 'field' }, [h('label', { text: '适配方式' }), fitSeg]),
        scaleSlider.root, offX.root, offY.root,
      ]),
    ]),
    h('div', { class: 'card' }, [
      h('div', { class: 'card-head' }, [h('h2', { text: '交付喷砂师傅' })]),
      h('div', { class: 'card-body col gap-8' }, [exportSvgBtn, exportCsvBtn, exportHtmlBtn, goPreview]),
    ]),
  ]);

  // ------------------------------------------------------------- 中间画布
  canvasEl = h('canvas', {
    class: 'editor-canvas',
    on: {
      click: (e) => {
        const view = drawEditorCanvas(canvasEl!, scheme, selectedZoneId, hoverId);
        const z = hitTestZone(canvasEl!, scheme, e as MouseEvent, view);
        selectedZoneId = z?.id ?? null;
        refreshZoneList();
        refreshZoneEditor();
        redraw();
      },
      mousemove: (e) => {
        const view = drawEditorCanvas(canvasEl!, scheme, selectedZoneId, hoverId);
        const z = hitTestZone(canvasEl!, scheme, e as MouseEvent, view);
        const newHover = z?.id ?? null;
        if (newHover !== hoverId) {
          hoverId = newHover;
          canvasEl!.style.cursor = z ? 'pointer' : 'crosshair';
          redraw();
        }
      },
      mouseleave: () => { hoverId = null; redraw(); },
      dragover: (e) => { e.preventDefault(); },
      drop: async (e) => {
        e.preventDefault();
        const f = (e as DragEvent).dataTransfer?.files?.[0];
        if (f) await handleSvgFile(f);
      },
    },
  }) as HTMLCanvasElement;

  const stage = h('div', { class: 'editor-stage' }, [
    h('div', { class: 'editor-canvas-wrap' }, [canvasEl]),
    h('div', { class: 'editor-hint', text: '点击花纹分区 → 右侧设置工艺 / 目数 / 深浅；红框为玻璃面板拼版线' }),
  ]);

  const centerCol = h('div', { class: 'col gap-16' }, [
    h('div', { class: 'card' }, [
      h('div', { class: 'card-head' }, [
        h('div', { class: 'col' }, [
          h('h2', { text: `图案编辑 · ${scheme.design.patternName ?? '自定义 SVG'}` }),
          h('span', { class: 'sub', text: `${scheme.design.zones.length} 个分区 · 隔断 ${Math.round(layoutTotalW())}×${Math.round(layoutTotalH())} mm · ${scheme.panels.length} 块玻璃` }),
        ]),
        h('span', { class: 'spacer' }),
        h('button', { class: 'btn btn-sm btn-primary', text: '透光预览', on: { click: () => { store.setCurrent(scheme.id); location.hash = `#/scheme/${scheme.id}/preview`; } } }),
      ]),
      h('div', { class: 'card-body', style: { padding: '14px' } }, [stage]),
    ]),
  ]);

  // ------------------------------------------------------------- 右侧
  glassWrap = h('div');
  zoneListWrap = h('div', { class: 'card' });
  zoneEditorWrap = h('div');
  const rightCol = h('div', { class: 'col gap-16' }, [glassWrap, zoneListWrap, zoneEditorWrap]);

  root.append(h('div', { class: 'layout-editor' }, [leftCol, centerCol, rightCol]));

  // ------------------------------------------------------------- 渲染函数
  function layoutTotalW(): number {
    return scheme.panels.reduce((s, p) => s + p.widthMm, 0) + scheme.gapMm * Math.max(0, scheme.panels.length - 1);
  }
  function layoutTotalH(): number {
    return Math.max(...scheme.panels.map((p) => p.heightMm));
  }

  function refreshGlass(): void {
    if (!glassWrap) return;
    glassWrap.innerHTML = '';
    const panel = scheme.panels.find((p) => p.id === selectedPanelId) ?? scheme.panels[0];
    if (!panel) return;
    selectedPanelId = panel.id;

    const tabs = h('div', { class: 'panel-tabs' }, scheme.panels.map((p) =>
      h('button', {
        class: `panel-tab ${p.id === panel.id ? 'active' : ''}`,
        type: 'button',
        text: p.name,
        on: { click: () => { selectedPanelId = p.id; refreshGlass(); redraw(); } },
      })));

    const nameField = textField({ label: '面板名称', value: panel.name, onInput: (v) => { panel.name = v; commit(); } });
    const wField = numberField({ label: '宽度 (mm)', value: panel.widthMm, min: 200, max: 8000, step: 10, onInput: (v) => { panel.widthMm = v; commit(); redraw(); } });
    const hField = numberField({ label: '高度 (mm)', value: panel.heightMm, min: 200, max: 4000, step: 10, onInput: (v) => { panel.heightMm = v; commit(); redraw(); } });
    const thickItems = THICKNESS_PRESETS.map((t) => ({ value: String(t), label: `${t} mm` }));
    if (!THICKNESS_PRESETS.includes(panel.thicknessMm)) thickItems.unshift({ value: String(panel.thicknessMm), label: `${panel.thicknessMm} mm（自定义）` });
    const thickSel = selectField({
      label: '玻璃厚度', value: String(panel.thicknessMm), items: thickItems,
      onChange: (v) => { panel.thicknessMm = parseFloat(v); commit(); redraw(); toast(`厚度 ${panel.thicknessMm}mm，报价与玻璃色调已更新`, 'ok'); },
    });
    const typeSeg = segmented<GlassType>({
      value: panel.glassType,
      items: [{ value: 'normal', label: '普通浮法' }, { value: 'ultraWhite', label: '超白玻' }],
      onChange: (v) => { panel.glassType = v; commit(); redraw(); refreshGlass(); },
    });
    const frameSel = selectField({
      label: '边框',
      value: panel.frame,
      items: [
        { value: 'none', label: '无框（玻璃磨边）' },
        { value: 'aluminum', label: '铝合金框' },
        { value: 'wood', label: '实木框' },
        { value: 'steel', label: '不锈钢框' },
      ],
      onChange: (v) => { panel.frame = v as FrameKind; commit(); redraw(); },
    });
    const gapSlider = sliderField({
      label: '块间拼缝', min: 0, max: 60, step: 1, value: scheme.gapMm, unit: 'mm',
      onInput: (v) => { scheme.gapMm = v; commit(); redraw(); },
    });

    const addBtn = h('button', {
      class: 'btn btn-sm', text: '＋ 添加面板',
      on: { click: () => {
        const np = { id: `p${Date.now().toString(36)}`, name: `面板 ${scheme.panels.length + 1}`, widthMm: 1200, heightMm: 2400, thicknessMm: panel.thicknessMm, glassType: panel.glassType, frame: panel.frame } as Scheme['panels'][number];
        scheme.panels.push(np);
        selectedPanelId = np.id;
        commit(); refreshGlass(); redraw(); toast('已添加面板，图案按整幅隔断重新映射', 'ok');
      } },
    });
    const delBtn = h('button', {
      class: 'btn btn-sm btn-danger', text: '删除本面板',
      attrs: { disabled: scheme.panels.length <= 1 ? true : undefined },
      on: { click: async () => {
        if (scheme.panels.length <= 1) return;
        const ok = await confirmDialog(`删除面板「${panel.name}」？`);
        if (!ok) return;
        scheme.panels = scheme.panels.filter((p) => p.id !== panel.id);
        selectedPanelId = scheme.panels[0].id;
        commit(); refreshGlass(); redraw();
      } },
    });

    glassWrap.appendChild(h('div', { class: 'card' }, [
      h('div', { class: 'card-head' }, [h('h2', { text: '玻璃规格' })]),
      h('div', { class: 'card-body' }, [
        tabs,
        h('div', { class: 'grid grid-2' }, [wField, hField]),
        nameField,
        h('div', { class: 'grid grid-2' }, [thickSel, frameSel]),
        h('div', { class: 'field' }, [h('label', { text: '玻璃种类' }), typeSeg]),
        gapSlider.root,
        h('div', { class: 'btn-row' }, [addBtn, delBtn]),
      ]),
    ]));
  }

  function refreshZoneList(): void {
    if (!zoneListWrap) return;
    zoneListWrap.innerHTML = '';
    const head = h('div', { class: 'card-head' }, [
      h('h2', { text: `喷砂分区（${scheme.design.zones.length}）` }),
      h('span', { class: 'sub', text: '点击选择' }),
    ]);
    const list = h('div', { class: 'card-body', style: { padding: '10px 12px' } }, [
      h('div', { class: 'zone-list' }, scheme.design.zones.map((z) => {
        const dot = h('span', { class: 'zone-dot', style: { background: PROCESS_COLOR[z.process] } });
        const eye = h('button', {
          class: 'z-eye', title: z.enabled ? '停用该分区' : '启用该分区',
          html: z.enabled ? '👁' : '🚫',
          on: { click: (e) => { e.stopPropagation(); z.enabled = !z.enabled; commit(); refreshZoneList(); refreshZoneEditor(); redraw(); } },
        });
        const item = h('div', {
          class: `zone-item ${z.id === selectedZoneId ? 'selected' : ''} ${z.enabled ? '' : 'disabled'}`,
          on: { click: () => { selectedZoneId = z.id; refreshZoneList(); refreshZoneEditor(); redraw(); } },
        }, [
          dot,
          h('span', { class: 'z-name', text: z.name }),
          h('span', { class: 'z-mesh', text: `${Math.round(z.mesh)}目` }),
          eye,
        ]);
        return item;
      })),
    ]);
    zoneListWrap.append(head, list);
  }

  function refreshZoneEditor(): void {
    if (!zoneEditorWrap) return;
    zoneEditorWrap.innerHTML = '';
    const z = scheme.design.zones.find((zz) => zz.id === selectedZoneId);
    if (!z) {
      zoneEditorWrap.appendChild(h('div', { class: 'card card-pad' }, [
        h('div', { class: 'empty-state', style: { padding: '30px 10px' } }, [
          h('div', { class: 'e-ico', text: '🎯' }),
          h('h3', { text: '未选择分区' }),
          h('p', { class: 'small', text: '点击中间画布上的花纹，或在上方分区列表中选择，即可设置工艺、目数与喷砂深浅。' }),
        ]),
      ]));
      return;
    }

    const optStats: Record<string, HTMLElement> = {};
    const stat = (key: string, k: string, v: string, u: string) => {
      const vEl = h('div', { class: 'v', html: `${v}<span class="u"> ${u}</span>` });
      optStats[key] = vEl;
      return h('div', { class: 'opt-stat' }, [h('div', { class: 'k', text: k }), vEl]);
    };
    const readout = h('div', { class: 'optics-readout' }, [
      stat('grain', '砂粒粒径', '—', 'μm'),
      stat('angle', '散射角', '—', '°'),
      stat('haze', '雾度 / 乳白', '—', '%'),
      stat('clarity', '透视清晰度', '—', '%'),
    ]);
    const updateReadout = () => {
      const depthAvg = z.process === 'gradient' && z.gradient ? (z.gradient.from + z.gradient.to) / 2 : z.depth;
      const o = computeOptics({ mesh: z.mesh, depth: depthAvg, process: z.process });
      optStats.grain.innerHTML = `${Math.round(o.grainUm)}<span class="u"> μm</span>`;
      optStats.angle.innerHTML = `${o.scatterAngleDeg.toFixed(1)}<span class="u"> °</span>`;
      optStats.haze.innerHTML = `${Math.round(o.haze * 100)}<span class="u"> %</span>`;
      optStats.clarity.innerHTML = `${Math.round(o.clarity * 100)}<span class="u"> %</span>`;
    };
    updateReadout();

    const nameF = textField({ label: '分区名称', value: z.name, onInput: (v) => { z.name = v; commit(); refreshZoneList(); } });

    const procSeg = segmented<ProcessKind>({
      value: z.process,
      items: [
        { value: 'deep', label: '深雕' },
        { value: 'light', label: '浅砂' },
        { value: 'gradient', label: '渐变' },
      ],
      onChange: (v) => {
        z.process = v;
        const prof = { deep: { m: 80, d: 0.88 }, light: { m: 240, d: 0.42 }, gradient: { m: 180, d: 0.6 } }[v];
        z.mesh = prof.m;
        z.depth = prof.d;
        if (v === 'gradient' && !z.gradient) z.gradient = { axis: 'y', from: 0.8, to: 0.3 };
        commit(); refreshZoneEditor(); refreshZoneList(); redraw();
      },
    });

    const meshSlider = sliderField({
      label: '砂粒目数（目越大砂越细、越清晰）', min: 20, max: 1200, step: 1, value: Math.round(z.mesh),
      format: (v) => `${Math.round(v)} 目`,
      onInput: (v) => { z.mesh = v; commit(); updateReadout(); refreshZoneList(); redraw(); },
    });
    const presetChips = h('div', { class: 'chip-row' }, MESH_PRESETS.map((m) =>
      h('button', {
        class: `chip ${Math.round(z.mesh) === m ? 'active' : ''}`, type: 'button', text: `${m}`,
        on: { click: (e) => {
          z.mesh = m; commit(); meshSlider.setValue(m); updateReadout(); refreshZoneList(); redraw();
          presetChips.querySelectorAll('.chip').forEach((c) => c.classList.remove('active'));
          (e.currentTarget as HTMLElement).classList.add('active');
        } },
      })));
    const meshFeel = h('div', { class: 'tiny muted', style: { lineHeight: 1.6 }, text: meshDescription(z.mesh).feel });
    // 目数变化时更新手感描述
    const origMeshInput = meshSlider.input;
    origMeshInput.addEventListener('input', () => { meshFeel.textContent = meshDescription(parseFloat(origMeshInput.value)).feel; });

    const depthSlider = sliderField({
      label: z.process === 'gradient' ? '平均深浅（渐变端点见下）' : '喷砂深浅', min: 0, max: 1, step: 0.01, value: z.depth,
      format: (v) => `${Math.round(v * 100)}%`,
      onInput: (v) => { z.depth = v; commit(); updateReadout(); redraw(); },
    });

    let gradBlock: HTMLElement | null = null;
    if (z.process === 'gradient') {
      if (!z.gradient) z.gradient = { axis: 'y', from: 0.8, to: 0.3 };
      const g = z.gradient;
      const axisSeg = segmented({
        value: g.axis,
        items: [{ value: 'x', label: '横向' }, { value: 'y', label: '纵向' }, { value: 'radial', label: '径向' }],
        onChange: (v) => { g.axis = v as 'x' | 'y' | 'radial'; commit(); redraw(); },
      });
      const fromS = sliderField({ label: '浅端 / 起点深浅', min: 0, max: 1, step: 0.01, value: g.from, format: (v) => `${Math.round(v * 100)}%`, onInput: (v) => { g.from = v; commit(); updateReadout(); redraw(); } });
      const toS = sliderField({ label: '深端 / 终点深浅', min: 0, max: 1, step: 0.01, value: g.to, format: (v) => `${Math.round(v * 100)}%`, onInput: (v) => { g.to = v; commit(); updateReadout(); redraw(); } });
      gradBlock = h('div', { class: 'card card-pad', style: { background: '#faf7ff', borderColor: '#e4d6fb', marginBottom: 14 } }, [
        h('div', { class: 'field' }, [h('label', { text: '渐变方向' }), axisSeg]),
        fromS.root, toS.root,
      ]);
    }

    const applyAllBtn = h('button', {
      class: 'btn btn-sm', style: { width: '100%' },
      text: `把此分区工艺（${z.process === 'deep' ? '深雕' : z.process === 'light' ? '浅砂' : '渐变'} · ${Math.round(z.mesh)}目）应用到全部启用分区`,
      on: { click: () => {
        for (const oz of scheme.design.zones) {
          if (!oz.enabled) continue;
          oz.process = z.process; oz.mesh = z.mesh; oz.depth = z.depth;
          if (z.gradient) oz.gradient = { ...z.gradient };
        }
        commit(); refreshZoneList(); refreshZoneEditor(); redraw();
        toast('已应用到全部分区', 'ok');
      } },
    });

    zoneEditorWrap.appendChild(h('div', { class: 'card' }, [
      h('div', { class: 'card-head' }, [
        h('span', { class: 'zone-dot', style: { background: PROCESS_COLOR[z.process], width: 14, height: 14, borderRadius: 5 } }),
        h('h2', { text: '选中分区参数' }),
      ]),
      h('div', { class: 'card-body' }, [
        nameF,
        h('div', { class: 'field' }, [h('label', { text: '工艺类型' }), procSeg]),
        meshSlider.root,
        h('div', { class: 'field' }, [h('label', { text: '常用目数档' }), presetChips]),
        meshFeel,
        depthSlider.root,
        gradBlock,
        readout,
        h('div', { style: { height: 12 } }),
        applyAllBtn,
      ]),
    ]));
  }

  // ------------------------------------------------------------- 导入/导出
  async function handleSvgFile(file: File): Promise<void> {
    try {
      const text = await readFileAsText(file);
      const design = createDesignFromSvg(text, { name: file.name.replace(/\.svg$/i, '') });
      if (design.zones.length === 0) {
        toast('SVG 中没有可提取的图形', 'err');
        return;
      }
      scheme.design = design;
      selectedZoneId = design.zones[0]?.id ?? null;
      commit();
      rebuild();
      toast(`SVG 导入成功，提取 ${design.zones.length} 个分区（默认浅砂 240 目，请逐区调整）`, 'ok');
    } catch (e) {
      toast('SVG 导入失败：' + (e as Error).message, 'err');
    }
  }

  function applyPattern(patternId: string): void {
    const p = BUILTIN_PATTERNS.find((x) => x.id === patternId);
    if (!p) return;
    scheme.design = createDesignFromSvg(p.svg, { id: p.id, name: p.name });
    selectedZoneId = scheme.design.zones[0]?.id ?? null;
    commit();
    rebuild();
    toast(`已套用内置图案「${p.name}」，可在右侧逐区调工艺`, 'ok');
  }

  function exportTemplate(kind: 'svg' | 'csv' | 'html'): void {
    const quote = buildQuote(scheme, store.rates);
    const base = `${scheme.code}-${scheme.customer.slice(0, 4)}`;
    if (kind === 'svg') {
      downloadText(`${base}-喷砂模板-1比1.svg`, buildTemplateSvg(scheme), 'image/svg+xml;charset=utf-8');
      toast('1:1 模板 SVG 已下载（毫米单位，含分区工艺标注与拼版线）', 'ok');
    } else if (kind === 'csv') {
      downloadText(`${base}-工艺单.csv`, buildCraftCsv(scheme, quote), 'text/csv;charset=utf-8');
      toast('工艺单 CSV 已下载', 'ok');
    } else {
      downloadText(`${base}-工艺单.html`, buildCraftSheetHtml(scheme, quote), 'text/html;charset=utf-8');
      toast('可打印工艺单 HTML 已下载', 'ok');
    }
  }

  // ------------------------------------------------------------- 启动
  refreshGlass();
  refreshZoneList();
  refreshZoneEditor();
  // 等画布布局完成后首绘
  requestAnimationFrame(() => redraw());
  ro = new ResizeObserver(() => redraw());
  if (canvasEl) ro.observe(canvasEl);

  let innerCleanup: (() => void) | null = null;
  function rebuild(): void {
    ro?.disconnect();
    innerCleanup?.();
    innerCleanup = mountEditor(root, id);
  }

  return () => {
    ro?.disconnect();
    innerCleanup?.();
  };
}
