import { useStore } from '../store/useStore';
import { panelAreaM2 } from '../quote/pricing';
import { toast } from '../components/Toast';

export function SchemePage(): JSX.Element {
  const cur = useStore((s) => s.current)!;
  const setGlass = useStore((s) => s.setGlass);
  const addPanel = useStore((s) => s.addPanel);
  const updatePanel = useStore((s) => s.updatePanel);
  const removePanel = useStore((s) => s.removePanel);

  const totalArea = cur.panels.reduce((s, p) => s + panelAreaM2(p.widthMm, p.heightMm), 0);

  const setNum = (fn: (v: number) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = Number(e.target.value);
    if (Number.isFinite(v)) fn(v);
  };

  return (
    <div className="grid cols-2">
      <div className="card">
        <h2>玻璃基片</h2>
        <div className="grid" style={{ gap: 12 }}>
          <div>
            <label>玻璃种类</label>
            <div className="pill-group">
              {(['ultra', 'clear'] as const).map((k) => (
                <button
                  key={k}
                  className={cur.glassKind === k ? 'sel' : ''}
                  onClick={() => setGlass(k, cur.thicknessMm, cur.gapMm)}
                >
                  {k === 'ultra' ? '超白玻璃（低铁高透）' : '普通玻璃（微绿）'}
                </button>
              ))}
            </div>
          </div>
          <div className="row">
            <div>
              <label>厚度（mm）</label>
              <input type="number" min={3} max={19} step={1} value={cur.thicknessMm}
                onChange={setNum((v) => setGlass(cur.glassKind, v, cur.gapMm))} />
            </div>
            <div>
              <label>拼缝（mm）</label>
              <input type="number" min={0} max={50} step={1} value={cur.gapMm}
                onChange={setNum((v) => setGlass(cur.glassKind, cur.thicknessMm, v))} />
            </div>
          </div>
          <div className="muted small">
            厚度会参与模糊计算：同样砂目下，越厚的玻璃出射弥散圆越大、看起来越糊。
            当前总用料面积 <b>{totalArea.toFixed(2)} m²</b>
          </div>
        </div>

        <h3>隔断联数与单块尺寸</h3>
        {cur.panels.map((p, i) => (
          <div key={p.id} className="region-row">
            <span className="nm tag">第 {i + 1} 块</span>
            <input type="number" value={p.widthMm} min={100} step={10}
              onChange={setNum((v) => updatePanel(p.id, { widthMm: Math.max(100, v) }))} title="宽 mm" />
            <span className="muted">×</span>
            <input type="number" value={p.heightMm} min={100} step={10}
              onChange={setNum((v) => updatePanel(p.id, { heightMm: Math.max(100, v) }))} title="高 mm" />
            <span className="muted small fixed">{panelAreaM2(p.widthMm, p.heightMm).toFixed(2)}m²</span>
            <button className="danger fixed" disabled={cur.panels.length <= 1}
              onClick={() => removePanel(p.id)}>删</button>
          </div>
        ))}
        <div style={{ marginTop: 12 }}>
          <button onClick={addPanel}>＋ 增加一块（复制末块尺寸与图案）</button>
        </div>
      </div>

      <div className="card">
        <h2>每块玻璃挂接图案</h2>
        {cur.patterns.length === 0 && (
          <div className="empty">还没有图案。到「图案编辑」页导入 SVG 或选用内置图案。</div>
        )}
        {cur.panels.map((p, i) => (
          <div key={p.id} className="region-row">
            <span className="nm tag">第 {i + 1} 块</span>
            <select value={p.patternId ?? ''}
              onChange={(e) => updatePanel(p.id, { patternId: e.target.value || null })}>
              <option value="">光板（不喷砂，清玻璃对照）</option>
              {cur.patterns.map((pat) => (
                <option key={pat.id} value={pat.id}>{pat.name}</option>
              ))}
            </select>
          </div>
        ))}
        <h3>整体尺寸示意</h3>
        <PartitionSketch />
        <div className="muted small" style={{ marginTop: 10 }}>
          提示：多联整体效果在「透光预览」页按真实 mm 比例拼接展示，拼缝以深色缝条呈现。
        </div>
        <button className="ghost" style={{ marginTop: 12 }} onClick={() => toast('尺寸已记录，保存方案后生效')}>检查输入</button>
      </div>
    </div>
  );
}

function PartitionSketch(): JSX.Element {
  const cur = useStore((s) => s.current)!;
  const totalW = cur.panels.reduce((s, p) => s + p.widthMm, 0) + cur.gapMm * (cur.panels.length - 1);
  const totalH = Math.max(...cur.panels.map((p) => p.heightMm));
  const scale = 260 / totalW;
  return (
    <svg viewBox={`0 0 ${totalW * scale + 20} ${totalH * scale + 20}`} style={{ width: '100%', background: '#0c0e11', borderRadius: 8 }}>
      {cur.panels.reduce<{ x: number; els: JSX.Element[] }>((acc, p, i) => {
        const x = acc.x;
        acc.els.push(
          <g key={p.id}>
            <rect x={x * scale + 10} y={10} width={p.widthMm * scale - 3} height={p.heightMm * scale}
              fill={p.patternId ? '#2b3a52' : '#1d2026'} stroke="#6ea8fe" strokeWidth={1.5} />
            <text x={x * scale + 10 + (p.widthMm * scale) / 2} y={26} textAnchor="middle"
              fill="#9aa0a8" fontSize={11}>
              {p.patternId ? cur.patterns.find((x) => x.id === p.patternId)?.name : '光板'}
            </text>
          </g>,
        );
        acc.x = x + p.widthMm + cur.gapMm;
        void i;
        return acc;
      }, { x: 0, els: [] }).els}
    </svg>
  );
}
