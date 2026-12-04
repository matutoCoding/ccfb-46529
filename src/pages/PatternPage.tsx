import { useMemo, useRef, useState } from 'react';
import { useStore, uid } from '../store/useStore';
import { BUILTIN_PATTERNS } from '../pattern/presets';
import { listSvgElementIds } from '../pattern/rasterizer';
import type { PatternDef } from '../types';
import { toast } from '../components/Toast';

export function PatternPage(): JSX.Element {
  const cur = useStore((s) => s.current)!;
  const addPattern = useStore((s) => s.addPattern);
  const updatePattern = useStore((s) => s.updatePattern);
  const removePattern = useStore((s) => s.removePattern);
  const updateRegion = useStore((s) => s.updateRegion);
  const fileRef = useRef<HTMLInputElement>(null);
  const [importName, setImportName] = useState('');
  const [previewId, setPreviewId] = useState<string | null>(cur.patterns[0]?.id ?? null);

  const preview = cur.patterns.find((p) => p.id === previewId) ?? cur.patterns[0];

  const onFile = async (file: File) => {
    const svg = await file.text();
    try {
      const ids = listSvgElementIds(svg);
      const p: PatternDef = {
        id: uid('pat'),
        name: importName.trim() || file.name.replace(/\.svg$/i, ''),
        svg,
        createdAt: Date.now(),
        regions: [
          ...ids.slice(0, 6).map((id, i) => ({
            id: uid('reg'),
            label: `区域 ${i + 1}（#${id}）`,
            elementIds: [id],
            depth: i === 0 ? 0.85 : 0.5,
          })),
          { id: uid('reg'), label: '其余区域（兜底）', elementIds: [], depth: 0.6 },
        ],
      };
      addPattern(p);
      setPreviewId(p.id);
      toast(`导入成功，识别到 ${ids.length} 个可分区元素`);
      setImportName('');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'SVG 导入失败');
    }
  };

  const addBuiltin = (b: PatternDef) => {
    const p: PatternDef = {
      ...structuredClone(b),
      id: uid('pat'),
      createdAt: Date.now(),
      regions: b.regions.map((r) => ({ ...r, id: uid('reg') })),
    };
    addPattern(p);
    setPreviewId(p.id);
    toast(`已加入图案「${p.name}」`);
  };

  const thumbUrl = useMemo(() => {
    if (!preview) return '';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(preview.svg);
  }, [preview]);

  return (
    <div className="grid cols-2">
      <div className="card">
        <h2>导入 SVG 图案</h2>
        <div className="row">
          <input type="text" placeholder="图案名称（可选）" value={importName} onChange={(e) => setImportName(e.target.value)} />
          <input ref={fileRef} type="file" accept=".svg,image/svg+xml" hidden
            onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); e.target.value = ''; }} />
          <button className="primary fixed" onClick={() => fileRef.current?.click()}>选择 SVG 文件</button>
        </div>
        <p className="muted small" style={{ marginTop: 8 }}>
          SVG 中带 id 的元素会自动识别为可分区对象，分区后可单独设置喷砂深浅（0.2~1.0）。
        </p>

        <h3>内置图案</h3>
        <div className="grid cols-2">
          {BUILTIN_PATTERNS.map((b) => (
            <div key={b.name} className="process-card" onClick={() => addBuiltin(b)}>
              <img className="svg-thumb" src={'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(b.svg)} alt={b.name} />
              <div className="t" style={{ marginTop: 8 }}>{b.name}</div>
              <div className="d">点击加入本方案，分区与深度可继续调整</div>
            </div>
          ))}
        </div>

        <h3>本方案图案（{cur.patterns.length}）</h3>
        {cur.patterns.map((p) => (
          <div key={p.id} className="region-row">
            <span className="nm">{p.name}{p.builtin && <span className="tag" style={{ marginLeft: 6 }}>内置</span>}</span>
            <button className="fixed" onClick={() => setPreviewId(p.id)}>编辑分区</button>
            <button className="danger fixed" onClick={() => { if (confirm(`删除图案「${p.name}」？挂接它的玻璃会变光板`)) removePattern(p.id); }}>删除</button>
          </div>
        ))}
      </div>

      <div className="card">
        <h2>分区喷砂深浅{preview ? ` · ${preview.name}` : ''}</h2>
        {!preview && <div className="empty">请先导入或选择一个图案</div>}
        {preview && (
          <>
            <img className="svg-thumb" src={thumbUrl} alt="图案预览" style={{ marginBottom: 14 }} />
            {preview.regions.map((r) => (
              <div key={r.id} className="region-row">
                <div className="nm">
                  <input type="text" value={r.label}
                    onChange={(e) => updateRegion(preview.id, r.id, { label: e.target.value })} />
                </div>
                <input className="sl" type="range" min={0.2} max={1} step={0.01} value={r.depth}
                  onChange={(e) => updateRegion(preview.id, r.id, { depth: Number(e.target.value) })} />
                <span className="val">{r.depth.toFixed(2)}</span>
              </div>
            ))}
            <div className="muted small" style={{ marginTop: 10 }}>
              深度越大 → 凹坑越深 → 散射角越大、透看越糊、夜间匀光越亮。
              兜底区域覆盖 SVG 中未分配到任何分区的元素。
            </div>
            <div style={{ marginTop: 12 }}>
              <button onClick={() => updatePattern(preview.id, { name: preview.name })}>确认分区参数</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
