import { useStore } from '../store/useStore';
import {
  GRIT_MAX, GRIT_MIN, PROCESS_FACTOR, blurLevel01, blurRadiusMm, clamp,
    gritDiameterMm, scatterAngleRad,
} from '../optics/frostModel';
import type { ProcessId } from '../types';

const PROCESS_INFO: Record<ProcessId, { d: string; tip: string }> = {
  deepCarve: { d: '高气压深冲，凹坑深、散射强，图案硬朗有刀感', tip: '适合玄关、端景，白天侧光纹理最清晰' },
  shallowSand: { d: '低压轻磨，散射柔和，保留更多透视清晰度', tip: '适合卫浴、柜门，兼顾隐私与透光' },
  gradient: { d: '按图案灰度在浅砂与深雕间连续过渡', tip: '适合花瓣、云水等需要柔边的题材' },
};

export function ProcessPage(): JSX.Element {
  const cur = useStore((s) => s.current)!;
  const setProcess = useStore((s) => s.setProcess);
  const { process, gritMesh, depthScale } = cur.process;
  const setGrit = (v: number) => setProcess({ gritMesh: clamp(Math.round(v), GRIT_MIN, GRIT_MAX) });

  const sampleDepth = 0.7;
  const angleDeg = (scatterAngleRad(gritMesh, sampleDepth, process) * 180) / Math.PI;
  const blur = blurRadiusMm(gritMesh, sampleDepth, process, cur.thicknessMm, cur.viewDistance);
  const level = blurLevel01(gritMesh, sampleDepth, process, cur.thicknessMm, cur.viewDistance);

  return (
    <div className="grid cols-2">
      <div className="card">
        <h2>三种喷砂工艺</h2>
        <div className="grid" style={{ gap: 10 }}>
          {(Object.keys(PROCESS_FACTOR) as ProcessId[]).map((id) => (
            <div key={id} className={`process-card ${process === id ? 'sel' : ''}`} onClick={() => setProcess({ process: id })}>
              <div className="t">
                {PROCESS_FACTOR[id].label}
                <span className="tag" style={{ marginLeft: 8 }}>散射增益 ×{PROCESS_FACTOR[id].scatterGain}</span>
              </div>
              <div className="d">{PROCESS_INFO[id].d}<br />{PROCESS_INFO[id].tip}</div>
            </div>
          ))}
        </div>

        <h3>砂粒目数（连续可调）</h3>
        <div className="row">
          <input type="range" min={GRIT_MIN} max={GRIT_MAX} step={1} value={gritMesh}
            onChange={(e) => setGrit(Number(e.target.value))} />
          <span className="tag fixed" style={{ minWidth: 92, textAlign: 'center' }}>
            {gritMesh}# ≈ {gritDiameterMm(gritMesh).toFixed(3)}mm
          </span>
        </div>
        <div className="muted small" style={{ margin: '6px 0 14px' }}>
          目数越大砂越细：46# 粗砂（≈0.348mm）→ 220# 细砂（≈0.073mm）。细砂凹坑密、散射角大，透看更糊、匀光更好。
        </div>

        <h3>深度倍率</h3>
        <div className="row">
          <input type="range" min={0.6} max={1.3} step={0.01} value={depthScale}
            onChange={(e) => setProcess({ depthScale: Number(e.target.value) })} />
          <span className="tag fixed" style={{ minWidth: 64, textAlign: 'center' }}>×{depthScale.toFixed(2)}</span>
        </div>
      </div>

      <div className="card">
        <h2>当前参数的光学指标（深度 0.70 样点）</h2>
        <Metric label="散射角标准差" value={`${angleDeg.toFixed(2)}°`} pct={Math.min(100, (angleDeg / 80) * 100)} />
        <Metric label="玻璃后弥散圆直径" value={`${blur.toFixed(2)} mm`} pct={Math.min(100, (blur / 40) * 100)} />
        <Metric label="综合模糊等级" value={`${level.toFixed(1)} / 100`} pct={level} />
        <div className="muted small" style={{ margin: '10px 0 18px' }}>
          观察距离：{cur.viewDistance === 'near' ? '近（0.6×）' : cur.viewDistance === 'mid' ? '中（1.0×）' : '远（1.55×）'}，
          玻璃厚度 {cur.thicknessMm}mm —— 两者都会在预览页实时参与计算。
        </div>

        <h3>目数 → 模糊等级 连续曲线（核心标定）</h3>
        <GritSweep />
        <div className="muted small" style={{ marginTop: 8 }}>
          曲线对目数严格单调连续：拖动上方目数滑块时，模糊程度沿曲线平滑移动，不存在任何跳变档。
        </div>
      </div>
    </div>
  );
}

function Metric({ label, value, pct }: { label: string; value: string; pct: number }): JSX.Element {
  return (
    <div style={{ marginBottom: 14 }}>
      <div className="row" style={{ marginBottom: 5 }}>
        <span className="muted small">{label}</span>
        <span style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{value}</span>
      </div>
      <div className="meter"><i style={{ width: `${clamp(pct, 0, 100)}%` }} /></div>
    </div>
  );
}

/** 46#→220# 全范围扫一条连续曲线，三条工艺各一条 */
function GritSweep(): JSX.Element {
  const cur = useStore((s) => s.current)!;
  const W = 520;
  const H = 170;
  const PAD = 34;
  const ids: ProcessId[] = ['deepCarve', 'shallowSand', 'gradient'];
  const colors: Record<ProcessId, string> = { deepCarve: '#e0a458', shallowSand: '#8fd3c7', gradient: '#6ea8fe' };

  const pts = (id: ProcessId) => {
    const out: string[] = [];
    for (let mesh = GRIT_MIN; mesh <= GRIT_MAX; mesh += 2) {
      const lvl = blurLevel01(mesh, 0.7, id, cur.thicknessMm, cur.viewDistance);
      const x = PAD + ((mesh - GRIT_MIN) / (GRIT_MAX - GRIT_MIN)) * (W - PAD * 2);
      const y = H - PAD - (lvl / 100) * (H - PAD * 2);
      out.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return out.join(' ');
  };

  const curX = PAD + ((cur.process.gritMesh - GRIT_MIN) / (GRIT_MAX - GRIT_MIN)) * (W - PAD * 2);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="sweep" style={{ background: '#0c0e11', borderRadius: 8 }}>
      {[0, 25, 50, 75, 100].map((g) => {
        const y = H - PAD - (g / 100) * (H - PAD * 2);
        return (
          <g key={g}>
            <line x1={PAD} y1={y} x2={W - PAD} y2={y} stroke="#252932" strokeWidth={1} />
            <text x={6} y={y + 4} fill="#9aa0a8" fontSize={10}>{g}</text>
          </g>
        );
      })}
      {[46, 80, 120, 160, 220].map((m) => {
        const x = PAD + ((m - GRIT_MIN) / (GRIT_MAX - GRIT_MIN)) * (W - PAD * 2);
        return <text key={m} x={x} y={H - 10} fill="#9aa0a8" fontSize={10} textAnchor="middle">{m}#</text>;
      })}
      {ids.map((id) => (
        <polyline key={id} points={pts(id)} fill="none" stroke={colors[id]} strokeWidth={id === cur.process.process ? 2.6 : 1.3}
          opacity={id === cur.process.process ? 1 : 0.45} />
      ))}
      <line x1={curX} y1={PAD} x2={curX} y2={H - PAD} stroke="#e8eaed" strokeWidth={1} strokeDasharray="4 3" />
      {ids.map((id, i) => (
        <g key={id}>
          <rect x={W - 150} y={8 + i * 16} width={10} height={10} fill={colors[id]} />
          <text x={W - 134} y={17 + i * 16} fill="#9aa0a8" fontSize={10}>{PROCESS_FACTOR[id].label}</text>
        </g>
      ))}
    </svg>
  );
}
