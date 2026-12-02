// 页面 5：报价 —— 按面积与工艺自动计价，可调单价、勾选附加项、导出报价单/模板
import { h, toast } from '../dom';
import { store } from '../store';
import { numberField } from '../controls';
import { buildQuote, money, QuoteLine } from '../../core/pricing';
import {
  buildQuoteHtml, buildTemplateSvg, buildCraftCsv, buildCraftSheetHtml,
  downloadText, schemeToJson,
} from '../../core/templates';
import type { PriceRates, Scheme } from '../../core/types';

const GROUP_LABEL: Record<QuoteLine['group'], string> = {
  glass: '玻璃基材',
  craft: '喷砂加工',
  template: '模板制版',
  frame: '边框',
  install: '安装',
  transport: '运输',
  minOrder: '起订补差',
  tax: '税金',
};

export function mountQuote(root: HTMLElement, id: string): () => void {
  const current = store.schemes.find((s) => s.id === id) ?? store.current;
  if (!current) { location.hash = '#/'; return () => {}; }
  const scheme: Scheme = current;
  const rates: PriceRates = JSON.parse(JSON.stringify(store.rates));

  root.innerHTML = '';

  const linesHost = h('div');
  const totalHost = h('div');
  const breakHost = h('div');

  // ---------------------------------------------------------- 选项
  const optCheckbox = (key: 'frame' | 'install' | 'transport', label: string, desc: string) => {
    const cb = h('input', { attrs: { type: 'checkbox', checked: scheme.options[key] ? true : undefined } }) as HTMLInputElement;
    cb.addEventListener('change', () => {
      scheme.options[key] = cb.checked;
      store.updateScheme(scheme);
      refreshQuote();
    });
    return h('label', {
      class: 'zone-item', style: { cursor: 'pointer', marginBottom: 6 },
    }, [
      cb,
      h('div', { style: { flex: 1 } }, [h('div', { style: { fontWeight: 700, fontSize: 13 }, text: label }), h('div', { class: 'tiny muted', text: desc })]),
    ]);
  };

  const optionsCard = h('div', { class: 'card' }, [
    h('div', { class: 'card-head' }, [h('h2', { text: '计价选项' })]),
    h('div', { class: 'card-body' }, [
      optCheckbox('frame', '含边框', '按各面板框材与周长计价（面板选「无框」时不计）'),
      optCheckbox('install', '含现场安装', '按玻璃总面积 × 安装单价'),
      optCheckbox('transport', '含运输配送', '同城专车 + 木架包装，每单固定'),
    ]),
  ]);

  // ---------------------------------------------------------- 单价设置
  const ratesBody = h('div');
  const buildRatesCard = (): HTMLElement => {
    ratesBody.innerHTML = '';
    const num = (label: string, key: keyof PriceRates | string, get: () => number, set: (v: number) => void, step = 1, unit = '') => {
      const f = numberField({
        label, value: get(), min: 0, step, unit,
        onInput: () => {},
      });
      const input = f.querySelector('input') as HTMLInputElement;
      input.addEventListener('change', () => {
        const v = parseFloat(input.value);
        if (Number.isFinite(v)) { set(v); void store.updateRates(rates); refreshQuote(); toast('计价参数已保存', 'ok'); }
      });
      return f;
    };
    const glassTable = rates.glassPerM2ByThickness;
    const glassGrid = h('div', { class: 'rates-grid' }, Object.keys(glassTable).map(Number).sort((a, b) => a - b).map((t) =>
      num(`普通 ${t}mm 玻璃`, `glass-${t}`, () => glassTable[t], (v) => { glassTable[t] = v; }, 1, '元/㎡')));

    ratesBody.append(
      h('div', { class: 'field-label', style: { marginBottom: 8 }, text: '玻璃单价（普通浮法，元/㎡）' }),
      glassGrid,
      h('div', { style: { height: 12 } }),
      num('超白玻璃倍数', 'ultra', () => rates.ultraWhiteMultiplier, (v) => { rates.ultraWhiteMultiplier = v; }, 0.05, '×'),
      h('div', { class: 'field-label', style: { margin: '6px 0 8px' }, text: '喷砂工艺单价（元/㎡，按实际喷砂面积）' }),
      h('div', { class: 'rates-grid' }, [
        num('浅砂', 'craft-light', () => rates.craftPerM2.light, (v) => { rates.craftPerM2.light = v; }, 10),
        num('深雕', 'craft-deep', () => rates.craftPerM2.deep, (v) => { rates.craftPerM2.deep = v; }, 10),
        num('渐变', 'craft-gradient', () => rates.craftPerM2.gradient, (v) => { rates.craftPerM2.gradient = v; }, 10),
      ]),
      h('div', { style: { height: 12 } }),
      h('div', { class: 'rates-grid' }, [
        num('细目加价起点', 'mesh-base', () => rates.meshSurcharge.base, (v) => { rates.meshSurcharge.base = v; }, 10, '目'),
        num('细目加价上限', 'mesh-max', () => rates.meshSurcharge.meshMax, (v) => { rates.meshSurcharge.meshMax = v; }, 50, '目'),
        num('细目最大系数', 'mesh-f', () => rates.meshSurcharge.maxFactor, (v) => { rates.meshSurcharge.maxFactor = v; }, 0.05, '×'),
        num('深浅系数下限', 'df-low', () => rates.depthFactor.low, (v) => { rates.depthFactor.low = v; }, 0.01, '×'),
        num('深浅系数上限', 'df-high', () => rates.depthFactor.high, (v) => { rates.depthFactor.high = v; }, 0.01, '×'),
        num('模板/制版费', 'tpl', () => rates.templateFee, (v) => { rates.templateFee = v; }, 10, '元/套'),
        num('铝合金框', 'fr-al', () => rates.framePerMeter.aluminum, (v) => { rates.framePerMeter.aluminum = v; }, 5, '元/m'),
        num('实木框', 'fr-wood', () => rates.framePerMeter.wood, (v) => { rates.framePerMeter.wood = v; }, 5, '元/m'),
        num('不锈钢框', 'fr-steel', () => rates.framePerMeter.steel, (v) => { rates.framePerMeter.steel = v; }, 5, '元/m'),
        num('安装费', 'install', () => rates.installPerM2, (v) => { rates.installPerM2 = v; }, 5, '元/㎡'),
        num('运输费', 'transport', () => rates.transportFee, (v) => { rates.transportFee = v; }, 10, '元/单'),
        num('起订金额', 'min', () => rates.minOrder, (v) => { rates.minOrder = v; }, 50, '元'),
        num('税率', 'tax', () => rates.taxRate, (v) => { rates.taxRate = v; }, 0.01, ''),
      ]),
    );
    return h('div', { class: 'card' }, [
      h('div', { class: 'card-head' }, [
        h('h2', { text: '计价参数（工坊单价表）' }),
        h('span', { class: 'sub', text: '修改后自动保存到本机' }),
      ]),
      h('div', { class: 'card-body' }, [ratesBody]),
    ]);
  };
  const ratesCard = buildRatesCard();

  // ---------------------------------------------------------- 导出
  const exportCard = h('div', { class: 'card' }, [
    h('div', { class: 'card-head' }, [h('h2', { text: '交付与导出' })]),
    h('div', { class: 'card-body' }, [
      h('div', { class: 'export-stack' }, [
        h('button', { class: 'btn btn-primary', on: { click: () => doExport('quote-html') } }, [
          h('span', { class: 'e-ico', text: '🧾' }),
          h('span', { class: 'e-text' }, [h('b', { text: '报价单 HTML' }), h('span', { text: '完整明细 + 合计，可打印 / 发客户' })]),
        ]),
        h('button', { class: 'btn btn-accent', on: { click: () => doExport('template-svg') } }, [
          h('span', { class: 'e-ico', text: '✂' }),
          h('span', { class: 'e-text' }, [h('b', { text: '1:1 喷砂模板 SVG' }), h('span', { text: '毫米真实尺寸 · 分区工艺标注 · 拼版线/对位标记' })]),
        ]),
        h('button', { class: 'btn', on: { click: () => doExport('craft-html') } }, [
          h('span', { class: 'e-ico', text: '📋' }),
          h('span', { class: 'e-text' }, [h('b', { text: '施工工艺单 HTML' }), h('span', { text: '每分区工艺/目数/深浅/面积，可打印给师傅' })]),
        ]),
        h('button', { class: 'btn', on: { click: () => doExport('craft-csv') } }, [
          h('span', { class: 'e-ico', text: '📊' }),
          h('span', { class: 'e-text' }, [h('b', { text: '工艺单 CSV' }), h('span', { text: 'Excel 打开，含玻璃与分区明细' })]),
        ]),
        h('button', { class: 'btn', on: { click: () => doExport('json') } }, [
          h('span', { class: 'e-ico', text: '💾' }),
          h('span', { class: 'e-text' }, [h('b', { text: '方案 JSON 备份' }), h('span', { text: '完整方案数据，可在方案库导入' })]),
        ]),
      ]),
    ]),
  ]);

  function doExport(kind: string): void {
    const quote = buildQuote(scheme, rates);
    const base = `${scheme.code}-${scheme.customer.slice(0, 4)}`;
    switch (kind) {
      case 'quote-html':
        downloadText(`${base}-报价单.html`, buildQuoteHtml(scheme, quote, rates), 'text/html;charset=utf-8');
        toast('报价单 HTML 已下载', 'ok'); break;
      case 'template-svg':
        downloadText(`${base}-喷砂模板-1比1.svg`, buildTemplateSvg(scheme), 'image/svg+xml;charset=utf-8');
        toast('1:1 模板 SVG 已下载', 'ok'); break;
      case 'craft-html':
        downloadText(`${base}-工艺单.html`, buildCraftSheetHtml(scheme, quote), 'text/html;charset=utf-8');
        toast('工艺单 HTML 已下载', 'ok'); break;
      case 'craft-csv':
        downloadText(`${base}-工艺单.csv`, buildCraftCsv(scheme, quote), 'text/csv;charset=utf-8');
        toast('工艺单 CSV 已下载', 'ok'); break;
      case 'json':
        downloadText(`${base}-方案.json`, schemeToJson(scheme), 'application/json;charset=utf-8');
        toast('方案 JSON 已导出', 'ok'); break;
    }
  }

  // ---------------------------------------------------------- 报价表
  function refreshQuote(): void {
    const quote = buildQuote(scheme, rates);
    linesHost.innerHTML = '';
    const groups: QuoteLine['group'][] = ['glass', 'craft', 'template', 'frame', 'install', 'transport', 'minOrder'];
    const table = h('table', { class: 'data' }, [
      h('thead', null, h('tr', null, [
        h('th', { text: '项目' }), h('th', { text: '规格 / 计算说明' }),
        h('th', { class: 'num', text: '数量' }), h('th', { class: 'num', text: '单价' }), h('th', { class: 'num', text: '金额' }),
      ])),
    ]);
    const tbody = h('tbody');
    for (const g of groups) {
      const gl = quote.lines.filter((l) => l.group === g);
      if (gl.length === 0) continue;
      tbody.appendChild(h('tr', null, [h('td', { colspan: 5, style: { background: '#f4f8fb', fontWeight: 800, color: 'var(--brand-dark)', fontSize: 12.5, letterSpacing: 1 }, text: GROUP_LABEL[g] })]));
      for (const l of gl) {
        tbody.appendChild(h('tr', null, [
          h('td', { style: { fontWeight: 600 }, text: l.label }),
          h('td', { class: 'small muted', text: l.detail }),
          h('td', { class: 'num', text: `${l.qty.toFixed(2)} ${l.unit}` }),
          h('td', { class: 'num', text: l.unitPrice.toFixed(2) }),
          h('td', { class: 'num', style: { fontWeight: 700 }, text: l.amount.toFixed(2) }),
        ]));
      }
    }
    table.appendChild(tbody);
    linesHost.appendChild(h('div', { class: 'card' }, [
      h('div', { class: 'card-head' }, [
        h('h2', { text: '报价明细' }),
        h('span', { class: 'sub', text: `玻璃 ${quote.glassAreaM2.toFixed(2)}㎡ · 喷砂 ${quote.craftAreaM2.toFixed(2)}㎡ · ${quote.zoneCount} 分区` }),
      ]),
      h('div', { class: 'card-body', style: { padding: '6px 12px 12px', overflowX: 'auto' } }, [table]),
    ]));

    totalHost.innerHTML = '';
    totalHost.appendChild(h('div', { class: 'card quote-total-card' }, [
      h('div', { class: 'total-hero' }, [
        h('div', { class: 't-label', text: `含税合计（税率 ${Math.round(rates.taxRate * 100)}%）` }),
        h('div', { class: 't-amount', text: money(quote.total, rates.currency) }),
        h('div', { class: 't-sub', text: `${scheme.code} · ${scheme.customer}` }),
      ]),
      h('div', { class: 'card-body', style: { paddingTop: 0 } }, [
        h('div', { class: 'quote-break' }, [
          qb('玻璃基材', quote.lines.filter((l) => l.group === 'glass').reduce((s, l) => s + l.amount, 0)),
          qb('喷砂加工', quote.lines.filter((l) => l.group === 'craft').reduce((s, l) => s + l.amount, 0)),
          qb('模板制版', quote.lines.filter((l) => l.group === 'template').reduce((s, l) => s + l.amount, 0)),
          qb('边框/安装/运输/起订', quote.extrasTotal),
          qb('税金', quote.taxAmount),
        ]),
        h('button', { class: 'btn btn-accent btn-lg', style: { width: '100%', marginTop: 6 }, text: '🧾 生成报价单 / 模板', on: { click: () => doExport('quote-html') } }),
      ]),
    ]));

    breakHost.innerHTML = '';
  };

  function qb(label: string, amount: number): HTMLElement {
    return h('div', { class: 'qb-row' }, [h('span', { class: 'muted', text: label }), h('b', { text: money(amount) })]);
  }

  // 顶部方案信息
  const infoCard = h('div', { class: 'card card-pad', style: { marginBottom: 18 } }, [
    h('div', { class: 'row gap-12', style: { flexWrap: 'wrap' } }, [
      h('div', null, [h('div', { class: 'tiny muted', text: '客户' }), h('div', { style: { fontWeight: 800, fontSize: 16 }, text: scheme.customer })]),
      h('div', null, [h('div', { class: 'tiny muted', text: '订单号' }), h('div', { class: 'mono', style: { fontWeight: 700 }, text: scheme.code })]),
      h('div', null, [h('div', { class: 'tiny muted', text: '项目' }), h('div', { style: { fontWeight: 700 }, text: scheme.title })]),
      h('span', { class: 'spacer' }),
      h('button', { class: 'btn btn-sm', text: '✎ 去编辑规格', on: { click: () => { location.hash = `#/scheme/${scheme.id}/edit`; } } }),
      h('button', { class: 'btn btn-sm btn-primary', text: '🔍 去透光预览', on: { click: () => { location.hash = `#/scheme/${scheme.id}/preview`; } } }),
    ]),
    scheme.note ? h('div', { class: 'note', style: { marginTop: 12, background: '#fff8e6', border: '1px solid #f0d98c', borderRadius: 8, padding: '10px 14px', fontSize: 12.5, lineHeight: 1.7, color: '#6b5410' }, text: `客户关注点：${scheme.note}` }) : null,
  ]);

  const leftCol = h('div', { class: 'col gap-16' }, [infoCard, optionsCard, linesHost, ratesCard]);
  const rightCol = h('div', { class: 'col gap-16' }, [totalHost, exportCard]);
  root.appendChild(h('div', { class: 'layout-quote' }, [leftCol, rightCol]));

  refreshQuote();
  return () => {};
}
