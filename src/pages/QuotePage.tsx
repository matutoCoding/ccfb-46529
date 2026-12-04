import { useEffect, useState } from 'react';
import { useStore } from '../store/useStore';
import { DEFAULT_PRICE_RULE, formatMoney, quoteProject } from '../quote/pricing';
import { getPriceRule, savePriceRule } from '../storage/db';
import { buildJobJson, buildTemplateSvg, downloadText } from '../pattern/templateExport';
import { toast } from '../components/Toast';
import type { PriceRule } from '../types';

export function QuotePage(): JSX.Element {
  const cur = useStore((s) => s.current)!;
  const [rule, setRule] = useState<PriceRule>(DEFAULT_PRICE_RULE);
  const quote = quoteProject(cur, rule);

  useEffect(() => {
    void getPriceRule().then(setRule);
  }, []);

  const update = (patch: Partial<PriceRule>) => setRule((r) => ({ ...r, ...patch }));
  const num = (fn: (v: number) => void) => (e: React.ChangeEvent<HTMLInputElement>) => fn(Number(e.target.value) || 0);

  const exportTemplates = () => {
    cur.panels.forEach((panel, i) => {
      const pat = cur.patterns.find((p) => p.id === panel.patternId) ?? null;
      const svg = buildTemplateSvg(cur, pat, i);
      downloadText(`${cur.customer}_${cur.name}_第${i + 1}块_喷砂模板.svg`, svg, 'image/svg+xml');
    });
    downloadText(`${cur.customer}_${cur.name}_工艺单.json`, buildJobJson(cur), 'application/json');
    toast(`已导出 ${cur.panels.length} 份 SVG 模板和 1 份 JSON 工艺单`);
  };

  return (
    <div className="grid cols-2">
      <div className="card">
        <h2>自动报价单</h2>
        <table>
          <thead>
            <tr><th>项目</th><th className="num">面积 m²</th><th className="num">单价</th><th className="num">金额</th></tr>
          </thead>
          <tbody>
            {quote.lines.map((l, i) => (
              <tr key={i}>
                <td>{l.label}</td>
                <td className="num">{l.areaM2.toFixed(3)}</td>
                <td className="num">{formatMoney(l.unitPrice)}/m²</td>
                <td className="num">{formatMoney(l.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div style={{ marginTop: 14, lineHeight: 2 }}>
          <div className="row"><span className="muted">总面积</span><b className="num">{quote.totalAreaM2.toFixed(3)} m²</b></div>
          <div className="row"><span className="muted">小计</span><span className="num">{formatMoney(quote.subtotal)}</span></div>
          <div className="row"><span className="muted">多联折扣（{(quote.discount * 100).toFixed(0)}%）</span>
            <span className="num">-{formatMoney(quote.subtotal - quote.subtotal * (1 - quote.discount))}</span></div>
          <div className="row" style={{ fontSize: 18 }}><span>合计</span><b className="num">{formatMoney(quote.total)}</b></div>
          {quote.total === rule.minCharge && <div className="muted small">已触发每单最低收费 {formatMoney(rule.minCharge)}</div>}
        </div>
        <div style={{ marginTop: 12 }}>
          <button className="primary" onClick={exportTemplates}>导出喷砂模板与工艺单</button>
        </div>
      </div>

      <div className="card">
        <h2>计价规则（可调整并持久化）</h2>
        <div className="grid" style={{ gap: 10 }}>
          <div className="row">
            <div><label>基础喷砂单价 /m²</label><input type="number" value={rule.basePerM2} onChange={num((v) => update({ basePerM2: v }))} /></div>
            <div><label>超白加价 /m²</label><input type="number" value={rule.ultraExtraPerM2} onChange={num((v) => update({ ultraExtraPerM2: v }))} /></div>
          </div>
          <div className="row">
            <div><label>深雕加价 /m²</label><input type="number" value={rule.processExtra.deepCarve} onChange={num((v) => update({ processExtra: { ...rule.processExtra, deepCarve: v } }))} /></div>
            <div><label>浅砂加价 /m²</label><input type="number" value={rule.processExtra.shallowSand} onChange={num((v) => update({ processExtra: { ...rule.processExtra, shallowSand: v } }))} /></div>
          </div>
          <div className="row">
            <div><label>渐变加价 /m²</label><input type="number" value={rule.processExtra.gradient} onChange={num((v) => update({ processExtra: { ...rule.processExtra, gradient: v } }))} /></div>
            <div><label>最低收费 /单</label><input type="number" value={rule.minCharge} onChange={num((v) => update({ minCharge: v }))} /></div>
          </div>
          <div className="row">
            <div><label>基准厚度 mm</label><input type="number" value={rule.baseThicknessMm} onChange={num((v) => update({ baseThicknessMm: v }))} /></div>
            <div><label>超厚每 mm 加价 /m²</label><input type="number" value={rule.thicknessExtraPerMm} onChange={num((v) => update({ thicknessExtraPerMm: v }))} /></div>
          </div>
          <div className="row">
            <div><label>每多一联折扣</label><input type="number" step={0.005} value={rule.panelJointDiscount} onChange={num((v) => update({ panelJointDiscount: v }))} /></div>
            <div><label>折扣封顶</label><input type="number" step={0.01} value={rule.panelJointDiscountCap} onChange={num((v) => update({ panelJointDiscountCap: v }))} /></div>
          </div>
          <button onClick={() => { void savePriceRule(rule); toast('计价规则已保存到 IndexedDB'); }}>保存规则</button>
          <button className="ghost" onClick={() => setRule(DEFAULT_PRICE_RULE)}>恢复默认规则</button>
        </div>
      </div>
    </div>
  );
}
