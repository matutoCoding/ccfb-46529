// 应用外壳 + hash 路由（五个主页面 + 自检页）
import '../styles.css';
import { h, clear } from './dom';
import { store } from './store';
import { mountSchemes } from './views/schemesView';
import { mountEditor } from './views/editorView';
import { mountCraft } from './views/craftView';
import { mountPreview } from './views/previewView';
import { mountQuote } from './views/quoteView';
import { mountSelfTest } from './views/selftestView';

type Page = 'schemes' | 'edit' | 'craft' | 'preview' | 'quote' | 'selftest';

interface Route {
  page: Page;
  schemeId?: string;
}

function parseHash(): Route {
  let hash = location.hash.replace(/^#/, '');
  if (hash && !hash.startsWith('/')) hash = '/' + hash;
  if (hash === '' || hash === '/' || hash === '/schemes') return { page: 'schemes' };
  if (hash === '/selftest') return { page: 'selftest' };
  const m = hash.match(/^\/scheme\/([^/]+)(?:\/(edit|craft|preview|quote))?/);
  if (m) return { page: (m[2] as Page) ?? 'edit', schemeId: decodeURIComponent(m[1]) };
  return { page: 'schemes' };
}

const NAV_ITEMS: Array<{ page: Page; label: string; ico: string; schemePage?: boolean }> = [
  { page: 'schemes', label: '方案库', ico: '▦' },
  { page: 'edit', label: '图案编辑', ico: '✎', schemePage: true },
  { page: 'craft', label: '工艺参数', ico: '❖', schemePage: true },
  { page: 'preview', label: '透光预览', ico: '◐', schemePage: true },
  { page: 'quote', label: '报价出单', ico: '¥', schemePage: true },
];

const PAGE_TITLES: Record<Page, { title: string; crumb: string }> = {
  schemes: { title: '方案库', crumb: '八个客户测试方案 · IndexedDB 本地存储' },
  edit: { title: '图案编辑', crumb: 'SVG 导入 · 分区喷砂深浅' },
  craft: { title: '工艺参数', crumb: '深雕 / 浅砂 / 渐变 · 目数连续曲线' },
  preview: { title: '透光预览', crumb: 'WebGL2 磨砂散射 · 白天侧光 / 夜间背光' },
  quote: { title: '自动报价', crumb: '面积 × 工艺 · 模板导出' },
  selftest: { title: '验收自检', crumb: '八客户测试与模型连续性校验' },
};

export async function bootstrapApp(): Promise<void> {
  const app = document.getElementById('app')!;
  app.innerHTML = `<div class="boot-loading"><div class="spinner"></div><div>正在打开砂影玻璃设计系统…</div></div>`;

  try {
    await store.init();
  } catch (e) {
    app.innerHTML = '';
    app.appendChild(h('div', { class: 'boot-loading' }, [
      h('div', { style: { fontSize: 40 }, text: '⚠' }),
      h('div', { style: { fontWeight: 700 }, text: '本地数据库初始化失败' }),
      h('div', { class: 'small muted', text: (e as Error).message }),
    ]));
    return;
  }

  clear(app);

  // ---------------- 侧边栏
  const nav = h('nav', { class: 'nav' });
  const currentCard = h('div', { class: 'sidebar-current' });
  const sidebar = h('aside', { class: 'sidebar' }, [
    h('div', { class: 'brand' }, [
      h('div', { class: 'brand-mark', text: '砂' }),
      h('div', null, [
        h('div', { class: 'brand-name', text: '砂影' }),
        h('div', { class: 'brand-sub', text: 'GLASS SAND STUDIO' }),
      ]),
    ]),
    h('div', { class: 'nav-label', text: '工作台' }),
    nav,
    currentCard,
    h('div', { class: 'sidebar-foot' }, [
      h('a', {
        class: 'nav-item',
        href: '#/selftest',
        dataset: { nav: 'selftest' },
      }, [h('span', { class: 'nav-ico', text: '✓' }), h('span', { class: 'nav-text', text: '验收自检（八客户）' })]),
    ]),
  ]);

  // ---------------- 顶栏
  const topTitle = h('h1', { text: '方案库' });
  const topCrumb = h('div', { class: 'crumb', text: '' });
  const saveState = h('div', { class: 'save-state' }, [
    h('span', { class: 'save-dot' }),
    h('span', { text: '已保存到本机 IndexedDB' }),
  ]);
  const topbar = h('header', { class: 'topbar' }, [
    h('div', { class: 'topbar-title' }, [topTitle, topCrumb]),
    h('span', { class: 'spacer' }),
    saveState,
  ]);

  const view = h('main', { id: 'view' });
  const main = h('div', { class: 'main' }, [topbar, view]);
  app.appendChild(h('div', { class: 'app-shell' }, [sidebar, main]));

  let cleanup: (() => void) | null = null;

  function renderCurrentCard(route: Route): void {
    currentCard.innerHTML = '';
    const s = route.schemeId ? store.schemes.find((x) => x.id === route.schemeId) : store.current;
    if (!s) {
      currentCard.appendChild(h('div', { class: 'sc-label', text: '当前方案' }));
      currentCard.appendChild(h('div', { class: 'sc-title', text: '未选择方案' }));
      return;
    }
    currentCard.append(
      h('div', { class: 'sc-label', text: '当前方案' }),
      h('div', { class: 'sc-title', text: s.title }),
      h('div', { class: 'sc-cust', text: `${s.customer} · ${s.code}` }),
      h('button', {
        class: 'btn btn-sm',
        style: { width: '100%', marginTop: 8, background: 'rgba(255,255,255,.08)', color: '#dcebf5', borderColor: 'rgba(255,255,255,.18)' },
        text: '打开方案库',
        on: { click: () => { location.hash = '#/'; } },
      }),
    );
  }

  function renderNav(route: Route): void {
    nav.innerHTML = '';
    for (const item of NAV_ITEMS) {
      const href = item.schemePage && route.schemeId
        ? `#/scheme/${route.schemeId}/${item.page}`
        : item.page === 'schemes' ? '#/' : '#/';
      const active = route.page === item.page;
      const a = h('a', {
        class: `nav-item ${active ? 'active' : ''}`,
        href,
        dataset: { nav: item.page },
      }, [
        h('span', { class: 'nav-ico', text: item.ico }),
        h('span', { class: 'nav-text', text: item.label }),
        item.page === 'schemes' ? h('span', { class: 'nav-badge', text: String(store.schemes.length) }) : null,
      ]);
      nav.appendChild(a);
    }
    const st = sidebar.querySelector('[data-nav="selftest"]');
    st?.classList.toggle('active', route.page === 'selftest');
  }

  function route(): void {
    const r = parseHash();
    cleanup?.();
    cleanup = null;
    clear(view);
    window.scrollTo(0, 0);

    const meta = PAGE_TITLES[r.page];
    topTitle.textContent = meta.title;
    topCrumb.textContent = meta.crumb;
    renderNav(r);
    renderCurrentCard(r);

    try {
      if (r.page === 'schemes') {
        mountSchemes(view);
      } else if (r.page === 'selftest') {
        cleanup = mountSelfTest(view);
      } else if (r.schemeId) {
        const id = r.schemeId;
        if (r.page === 'edit') cleanup = mountEditor(view, id);
        else if (r.page === 'craft') cleanup = mountCraft(view, id);
        else if (r.page === 'preview') cleanup = mountPreview(view, id);
        else if (r.page === 'quote') cleanup = mountQuote(view, id);
      }
    } catch (e) {
      console.error(e);
      view.appendChild(h('div', { class: 'empty-state' }, [
        h('div', { class: 'e-ico', text: '⚠' }),
        h('h3', { text: '页面渲染出错' }),
        h('p', { class: 'small', text: (e as Error).message }),
        h('button', { class: 'btn btn-primary', text: '返回方案库', on: { click: () => { location.hash = '#/'; } } }),
      ]));
    }
  }

  window.addEventListener('hashchange', route);
  // 数据变化时刷新侧栏方案数等轻量内容
  store.subscribe(() => {
    const badge = nav.querySelector('.nav-badge');
    if (badge) badge.textContent = String(store.schemes.length);
  });

  if (!location.hash) location.hash = '#/';
  route();
}
