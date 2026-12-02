// 极简 hyperscript DOM 辅助（无框架）

export type Child = Node | string | null | undefined | false;

export interface ElProps {
  class?: string | string[];
  style?: string | Record<string, string | number>;
  text?: string | number;
  html?: string;
  attrs?: Record<string, string | number | boolean | undefined | null>;
  on?: Record<string, EventListenerOrEventListenerObject>;
  dataset?: Record<string, string>;
  title?: string;
  ref?: (el: HTMLElement) => void;
  /** 允许直接写 id / href / type / value / checked / colspan 等原生属性 */
  [key: string]: unknown;
}

const KNOWN_PROPS = new Set(['class', 'style', 'text', 'html', 'attrs', 'on', 'dataset', 'title', 'ref']);

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: ElProps | null,
  children?: Child | Child[],
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props) {
    if (props.class) {
      el.className = Array.isArray(props.class) ? props.class.filter(Boolean).join(' ') : props.class;
    }
    if (props.style) {
      if (typeof props.style === 'string') el.setAttribute('style', props.style);
      else {
        const UNITLESS = new Set(['opacity', 'zIndex', 'fontWeight', 'lineHeight', 'flex', 'flexGrow', 'flexShrink', 'order', 'zoom']);
        for (const [k, v] of Object.entries(props.style)) {
          if (v == null) continue;
          const key = k.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
          (el.style as unknown as Record<string, string>)[key] =
            typeof v === 'number' && !UNITLESS.has(k) && !UNITLESS.has(key) ? `${v}px` : String(v);
        }
      }
    }
    if (props.text != null) el.textContent = String(props.text);
    if (props.html != null) el.innerHTML = props.html;
    if (props.title) el.title = props.title;
    if (props.attrs) {
      for (const [k, v] of Object.entries(props.attrs)) {
        if (v === undefined || v === null || v === false) continue;
        el.setAttribute(k, v === true ? '' : String(v));
      }
    }
    if (props.dataset) {
      for (const [k, v] of Object.entries(props.dataset)) el.dataset[k] = v;
    }
    if (props.on) {
      for (const [ev, fn] of Object.entries(props.on)) el.addEventListener(ev, fn);
    }
    if (props.ref) props.ref(el);
    // 透传其余原生属性（href/id/type/value/checked/colspan...）
    for (const [k, v] of Object.entries(props)) {
      if (KNOWN_PROPS.has(k)) continue;
      if (v === undefined || v === null || v === false) continue;
      if (typeof v === 'function') {
        el.addEventListener(k.startsWith('on') ? k.slice(2) : k, v as EventListener);
      } else if (v === true) {
        el.setAttribute(k, '');
      } else {
        el.setAttribute(k, String(v));
      }
    }
  }
  if (children != null) {
    const list = Array.isArray(children) ? children : [children];
    for (const c of list) {
      if (c == null || c === false) continue;
      el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
  }
  return el;
}

export function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs?: Record<string, string | number>,
  children?: Child | Child[],
): SVGElementTagNameMap[K] {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag) as SVGElementTagNameMap[K];
  if (attrs) for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  if (children != null) {
    const list = Array.isArray(children) ? children : [children];
    for (const c of list) {
      if (c == null || c === false) continue;
      el.appendChild(typeof c === 'string' ? document.createTextNode(c) : (c as Node));
    }
  }
  return el;
}

export function clear(el: Element): void {
  while (el.firstChild) el.removeChild(el.firstChild);
}

let toastTimer: number | undefined;
export function toast(message: string, kind: 'info' | 'ok' | 'err' = 'info'): void {
  let root = document.getElementById('toast-root');
  if (!root) {
    root = h('div', { attrs: { id: 'toast-root' } });
    document.body.appendChild(root);
  }
  const t = h('div', { class: `toast toast-${kind}`, text: message });
  root.appendChild(t);
  requestAnimationFrame(() => t.classList.add('show'));
  window.setTimeout(() => {
    t.classList.remove('show');
    window.setTimeout(() => t.remove(), 300);
  }, 3200);
  void toastTimer;
}

/** 模态对话框：返回关闭函数；内容由调用方构建 */
export function modal(opts: { title: string; body: HTMLElement; footer?: HTMLElement; width?: number }): () => void {
  const overlay = h('div', { class: 'modal-overlay' });
  const dialog = h('div', { class: 'modal', style: { width: `${opts.width ?? 720}px` } }, [
    h('div', { class: 'modal-head' }, [
      h('h3', { text: opts.title }),
      h('button', {
        class: 'icon-btn',
        attrs: { 'aria-label': '关闭' },
        on: { click: () => close() },
        html: '✕',
      }),
    ]),
    h('div', { class: 'modal-body' }, opts.body),
    opts.footer ? h('div', { class: 'modal-foot' }, opts.footer) : null,
  ]);
  overlay.appendChild(dialog);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKey);
  document.body.appendChild(overlay);
  function close(): void {
    document.removeEventListener('keydown', onKey);
    overlay.remove();
  }
  return close;
}

/** 下载文件的便捷封装（复用 core/templates 的 downloadBlob 也可） */
export function confirmDialog(message: string): Promise<boolean> {
  return new Promise((resolve) => {
    const body = h('div', { class: 'confirm-text', text: message });
    const footer = h('div', { class: 'row gap-8' }, [
      h('button', {
        class: 'btn btn-ghost',
        text: '取消',
        on: { click: () => { close(); resolve(false); } },
      }),
      h('button', {
        class: 'btn btn-danger',
        text: '确认',
        on: { click: () => { close(); resolve(true); } },
      }),
    ]);
    const close = modal({ title: '请确认', body, footer, width: 420 });
  });
}
