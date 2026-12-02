// 可复用表单控件（滑块 / 分段选择 / 下拉 / 数字输入），自带值显示与即时回调
import { h } from './dom';

export interface SliderApi {
  root: HTMLElement;
  setValue: (v: number) => void;
  input: HTMLInputElement;
}

export function sliderField(opts: {
  label: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  unit?: string;
  format?: (v: number) => string;
  onInput: (v: number) => void;
}): SliderApi {
  const fmt = opts.format ?? ((v: number) => `${Math.round(v * 100) / 100}${opts.unit ?? ''}`);
  const valEl = h('span', { class: 'val', text: fmt(opts.value) });
  const input = h('input', {
    attrs: { type: 'range', min: opts.min, max: opts.max, step: opts.step ?? 1, value: opts.value },
    on: {
      input: () => {
        const v = parseFloat(input.value);
        valEl.textContent = fmt(v);
        opts.onInput(v);
      },
    },
  }) as HTMLInputElement;
  const root = h('div', { class: 'field' }, [
    h('label', null, [opts.label, valEl]),
    h('div', { class: 'range-row' }, [input]),
  ]);
  return {
    root,
    input,
    setValue: (v: number) => {
      input.value = String(v);
      valEl.textContent = fmt(v);
    },
  };
}

export function numberField(opts: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  onInput: (v: number) => void;
}): HTMLElement {
  const input = h('input', {
    class: 'input input-num',
    attrs: { type: 'number', value: opts.value, min: opts.min, max: opts.max, step: opts.step ?? 1 },
    on: {
      input: () => {
        const v = parseFloat(input.value);
        if (Number.isFinite(v)) opts.onInput(v);
      },
    },
  }) as HTMLInputElement;
  return h('div', { class: 'field' }, [
    h('label', null, [opts.label, opts.unit ? h('span', { class: 'tiny muted', text: opts.unit }) : null]),
    input,
  ]);
}

export function segmented<T extends string>(opts: {
  value: T;
  items: Array<{ value: T; label: string; ico?: string }>;
  onChange: (v: T) => void;
  size?: 'sm';
}): HTMLElement {
  const wrap = h('div', { class: `segmented ${opts.size === 'sm' ? 'seg-sm' : ''}` });
  opts.items.forEach((it) => {
    const btn = h('button', {
      class: it.value === opts.value ? 'active' : '',
      type: 'button',
      html: `${it.ico ? `<span class="seg-ico">${it.ico}</span>` : ''}${it.label}`,
      on: {
        click: (e) => {
          wrap.querySelectorAll('button').forEach((b) => b.classList.remove('active'));
          (e.currentTarget as HTMLButtonElement).classList.add('active');
          opts.onChange(it.value);
        },
      },
    });
    wrap.appendChild(btn);
  });
  return wrap;
}

export function selectField(opts: {
  label?: string;
  value: string;
  items: Array<{ value: string; label: string }>;
  onChange: (v: string) => void;
}): HTMLElement {
  const sel = h('select', {
    class: 'input',
    on: { change: () => opts.onChange(sel.value) },
  }, opts.items.map((it) => h('option', {
    attrs: { value: it.value, selected: it.value === opts.value || undefined },
  }, it.label))) as HTMLSelectElement;
  if (!opts.label) return sel;
  return h('div', { class: 'field' }, [h('label', { text: opts.label }), sel]);
}

export function textField(opts: { label: string; value: string; placeholder?: string; onInput: (v: string) => void }): HTMLElement {
  const input = h('input', {
    class: 'input',
    attrs: { type: 'text', value: opts.value, placeholder: opts.placeholder ?? '' },
    on: { input: () => opts.onInput(input.value) },
  }) as HTMLInputElement;
  return h('div', { class: 'field' }, [h('label', { text: opts.label }), input]);
}
