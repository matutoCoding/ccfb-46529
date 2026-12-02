// 页面 1：方案库（八个客户测试方案 + 新建/导入/复制/删除/重置）
import { h, toast, confirmDialog } from '../dom';
import { store } from '../store';
import { buildQuote } from '../../core/pricing';
import { downloadText, schemeFromJson, schemeToJson } from '../../core/templates';
import { readFileAsText } from '../../core/svgImport';
import type { Scheme } from '../../core/types';

function thumbSvg(s: Scheme): string {
  // 用方案自带 SVG 做缩略图；去掉可能的宽高属性影响，统一居中
  let svg = s.design.svgText || '';
  if (!svg) {
    return `<svg viewBox="0 0 200 120" xmlns="http://www.w3.org/2000/svg"><rect width="200" height="120" fill="#e7eef4"/><text x="100" y="66" text-anchor="middle" font-size="16" fill="#8aa0b0">无图案</text></svg>`;
  }
  return svg;
}

function metaBadges(s: Scheme): string[] {
  const b: string[] = [];
  b.push(`${s.panels.length} 块玻璃`);
  const totalArea = s.panels.reduce((a, p) => a + (p.widthMm * p.heightMm) / 1e6, 0);
  b.push(`${totalArea.toFixed(1)} ㎡`);
  const types = new Set(s.panels.map((p) => (p.glassType === 'ultraWhite' ? '超白' : '普通')));
  b.push([...types].join('/'));
  const procs = new Set(s.design.zones.map((z) => z.process));
  const procLabel = [...procs].map((p) => (p === 'deep' ? '深雕' : p === 'light' ? '浅砂' : '渐变')).join('·');
  if (procLabel) b.push(procLabel);
  return b;
}

function customerCard(s: Scheme): HTMLElement {
  const quote = buildQuote(s, store.rates);
  const thumb = h('div', { class: 'cust-thumb', html: thumbSvg(s) });
  const tagRow = h('div', { class: 'thumb-tag' }, [
    h('span', { class: `badge ${s.scene === 'night' ? 'badge-accent' : 'badge-brand'}`, text: s.scene === 'night' ? '夜间背光' : '白天侧光' }),
  ]);
  const code = h('span', { class: 'thumb-code', text: s.code });
  thumb.append(tagRow, code);

  const badges = h('div', { class: 'cust-meta' }, metaBadges(s).map((m) => h('span', { class: 'badge badge-gray', text: m })));
  const note = h('div', { class: 'cust-note', text: s.note || '暂无备注' });

  const openBtn = h('button', {
    class: 'btn btn-primary btn-sm',
    text: '打开设计',
    on: {
      click: (e) => {
        e.stopPropagation();
        store.setCurrent(s.id);
        location.hash = `#/scheme/${s.id}/edit`;
      },
    },
  });
  const prevBtn = h('button', {
    class: 'btn btn-sm',
    text: '透光预览',
    on: {
      click: (e) => {
        e.stopPropagation();
        store.setCurrent(s.id);
        store.preview.mode = s.scene;
        location.hash = `#/scheme/${s.id}/preview`;
      },
    },
  });
  const quoteBtn = h('button', {
    class: 'btn btn-sm',
    text: '报价',
    on: {
      click: (e) => {
        e.stopPropagation();
        store.setCurrent(s.id);
        location.hash = `#/scheme/${s.id}/quote`;
      },
    },
  });
  const moreBtn = h('button', {
    class: 'icon-btn',
    title: '更多操作',
    html: '⋯',
    on: {
      click: (e) => {
        e.stopPropagation();
        openCardMenu(s, moreBtn);
      },
    },
  });

  const foot = h('div', { class: 'cust-foot' }, [
    h('span', { class: 'quote-amt', text: `¥${quote.total.toLocaleString('zh-CN', { maximumFractionDigits: 0 })}` }),
    h('span', { class: 'tiny muted', text: '含税预估' }),
    h('span', { class: 'spacer' }),
    openBtn, prevBtn, quoteBtn, moreBtn,
  ]);

  const card = h('div', { class: 'card cust-card' }, [
    thumb,
    h('div', { class: 'cust-body' }, [
      h('div', { class: 'cust-customer', text: s.customer }),
      h('div', { class: 'cust-title', text: s.title }),
      badges,
      note,
    ]),
    foot,
  ]);
  card.addEventListener('click', () => {
    store.setCurrent(s.id);
    location.hash = `#/scheme/${s.id}/edit`;
  });
  return card;
}

function openCardMenu(s: Scheme, anchor: HTMLElement): void {
  const menu = h('div', {
    class: 'card card-pad',
    style: { position: 'fixed', zIndex: 90, padding: '6px', minWidth: '160px', boxShadow: 'var(--shadow-lg)' },
  });
  const rect = anchor.getBoundingClientRect();
  menu.style.left = `${Math.min(rect.left - 120, window.innerWidth - 180)}px`;
  menu.style.top = `${rect.bottom + 6}px`;
  const items: Array<[string, () => void]> = [
    ['复制方案', async () => {
      await store.duplicateScheme(s.id);
      toast('已复制方案', 'ok');
      location.hash = `#/scheme/${store.currentId}/edit`;
    }],
    ['导出方案 JSON', () => {
      downloadText(`${s.code}-${s.customer.slice(0, 6)}.json`, schemeToJson(s), 'application/json;charset=utf-8');
      toast('方案 JSON 已导出', 'ok');
    }],
    ['删除方案', async () => {
      const ok = await confirmDialog(`确定删除方案「${s.title}」（${s.customer}）吗？此操作不可恢复。`);
      if (!ok) return;
      await store.deleteScheme(s.id);
      toast('方案已删除', 'ok');
      renderList();
    }],
  ];
  for (const [label, fn] of items) {
    menu.appendChild(h('button', {
      class: 'btn btn-ghost btn-sm',
      style: { width: '100%', justifyContent: 'flex-start', marginBottom: 2 },
      text: label,
      on: {
        click: () => {
          menu.remove();
          fn();
        },
      },
    }));
  }
  document.body.appendChild(menu);
  const close = (e: MouseEvent) => {
    if (!menu.contains(e.target as Node)) {
      menu.remove();
      document.removeEventListener('mousedown', close);
    }
  };
  setTimeout(() => document.addEventListener('mousedown', close), 0);
}

let listContainer: HTMLElement | null = null;

function renderList(): void {
  if (!listContainer) return;
  listContainer.innerHTML = '';
  const grid = h('div', { class: 'customer-grid' });
  const sorted = [...store.schemes].sort((a, b) => {
    // 八个种子客户按 c01..c08 顺序在前，用户方案在后
    const sa = a.id.startsWith('c0') ? parseInt(a.id.slice(1), 10) : 99;
    const sb = b.id.startsWith('c0') ? parseInt(b.id.slice(1), 10) : 99;
    return sa - sb || b.updatedAt - a.updatedAt;
  });
  for (const s of sorted) grid.appendChild(customerCard(s));

  const newCard = h('div', { class: 'new-card', on: { click: () => {
    const s = store.createBlank();
    toast('已创建空白方案，请导入 SVG 或选择内置图案', 'ok');
    location.hash = `#/scheme/${s.id}/edit`;
  } } }, [
    h('div', { class: 'new-inner' }, [
      h('div', { class: 'plus', text: '＋' }),
      h('div', { style: { fontWeight: 800, fontSize: 16, marginTop: 8 }, text: '新建方案' }),
      h('div', { class: 'small', style: { marginTop: 4 }, text: '设置玻璃规格 · 导入 SVG · 报价出模板' }),
    ]),
  ]);
  grid.appendChild(newCard);
  listContainer.appendChild(grid);
}

export function mountSchemes(root: HTMLElement): void {
  root.innerHTML = '';
  const head = h('div', { class: 'page-head' }, [
    h('div', { class: 'col' }, [
      h('h2', { text: '方案库' }),
      h('p', { text: '八个客户测试方案已内置（花艺 / 茶舍 / 婚纱 / 餐饮 / 医美 / 律所 / 家居 / 健身），所有方案保存在本机 IndexedDB。' }),
    ]),
    h('span', { class: 'spacer' }),
    h('button', {
      class: 'btn',
      text: '导入方案 JSON',
      on: { click: () => importJson() },
    }),
    h('button', {
      class: 'btn',
      text: '重置八客户演示',
      title: '把内置的八个客户方案恢复为初始状态',
      on: {
        click: async () => {
          const ok = await confirmDialog('将重置为初始的八个客户测试方案，你对这些方案做的修改会被覆盖（自建方案不受影响）。继续？');
          if (!ok) return;
          await store.reseed();
          toast('已重置八个客户方案', 'ok');
          renderList();
        },
      },
    }),
    h('button', {
      class: 'btn btn-primary',
      text: '＋ 新建方案',
      on: {
        click: () => {
          const s = store.createBlank();
          location.hash = `#/scheme/${s.id}/edit`;
        },
      },
    }),
  ]);
  listContainer = h('div');
  root.append(head, listContainer);
  renderList();
}

async function importJson(): Promise<void> {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const text = await readFileAsText(file);
      const s = schemeFromJson(text);
      await store.repo.putScheme(s);
      store.schemes = await store.repo.listSchemes();
      store.setCurrent(s.id);
      toast(`已导入方案「${s.title}」`, 'ok');
      location.hash = `#/scheme/${s.id}/edit`;
    } catch (e) {
      toast('导入失败：' + (e as Error).message, 'err');
    }
  };
  input.click();
}

// 供外部（如自检页）下载示例模板等
export { downloadText };
