// 页面 6（辅助）：验收自检 —— 在浏览器中运行全部断言，供工坊验收与自动化截图核对
import { h } from '../dom';
import { runSelfChecks } from '../../core/selfCheck';

export function mountSelfTest(root: HTMLElement): () => void {
  root.innerHTML = '';
  const results = runSelfChecks();
  const passed = results.filter((r) => r.ok).length;
  const total = results.length;
  const allPass = passed === total;

  document.title = `SELFTEST ${passed}/${total} ${allPass ? 'PASS' : 'FAIL'}`;
  const summary = h('div', { class: 'st-summary' }, [
    h('div', { class: `st-score ${allPass ? 'all-pass' : 'has-fail'}`, text: `${passed}/${total}` }),
    h('div', null, [
      h('h2', { style: { fontSize: 20 }, text: allPass ? '全部验收项通过 ✅' : '存在未通过项 ❌' }),
      h('p', { class: 'muted small', style: { margin: '4px 0 0' }, text: '覆盖：光学模型连续性/单调性、八客户方案与锚点、SVG 解析与面积、报价公式、模板导出、WebGL2、IndexedDB。' }),
    ]),
    h('span', { class: 'spacer' }),
    h('button', {
      class: 'btn', text: '重新运行',
      on: { click: () => mountSelfTest(root) },
    }),
  ]);

  const list = h('div', { class: 'selftest-list' }, results.map((r) =>
    h('div', { class: `st-item ${r.ok ? 'pass' : 'fail'}`, dataset: { check: r.name, result: r.ok ? 'pass' : 'fail' } }, [
      h('span', { class: 'st-icon', text: r.ok ? '✓' : '✕' }),
      h('div', { style: { minWidth: 0 } }, [
        h('div', { class: 'st-name', text: r.name }),
        r.detail ? h('div', { class: 'st-detail', text: r.detail }) : null,
      ]),
    ])));

  const report = h('div', { class: 'card card-pad' }, [summary, list]);
  root.appendChild(report);

  // 供无头脚本/控制台读取
  (window as unknown as { __SELFTEST__?: unknown }).__SELFTEST__ = { passed, total, allPass, results };
  const marker = h('div', {
    attrs: { id: 'selftest-marker', 'data-passed': String(passed), 'data-total': String(total), 'data-all-pass': allPass ? '1' : '0' },
    style: { display: 'none' },
  });
  root.appendChild(marker);
  return () => {};
}
