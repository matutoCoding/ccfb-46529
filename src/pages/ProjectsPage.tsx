import { useState } from 'react';
import { useStore } from '../store/useStore';
import { saveProject } from '../storage/db';
import { buildSeedProjects } from '../data/seedCustomers';
import { toast } from '../components/Toast';

export function ProjectsPage({ onOpen }: { onOpen: () => void }): JSX.Element {
  const projects = useStore((s) => s.projects);
  const refreshList = useStore((s) => s.refreshList);
  const newProject = useStore((s) => s.newProject);
  const loadProject = useStore((s) => s.loadProject);
  const removeProject = useStore((s) => s.removeProject);

  const [customer, setCustomer] = useState('');
  const [name, setName] = useState('');

  const create = () => {
    if (!customer.trim() || !name.trim()) {
      toast('请填写客户名称和方案名称');
      return;
    }
    newProject(customer.trim(), name.trim());
    setCustomer('');
    setName('');
    onOpen();
  };

  const loadSeeds = async () => {
    for (const p of buildSeedProjects()) await saveProject(p);
    await refreshList();
    toast('已载入 8 个客户测试方案');
  };

  return (
    <div className="grid cols-2">
      <div className="card">
        <h2>新建方案</h2>
        <div className="grid" style={{ gap: 12 }}>
          <div>
            <label>客户名称</label>
            <input type="text" value={customer} placeholder="如：云栖酒店" onChange={(e) => setCustomer(e.target.value)} />
          </div>
          <div>
            <label>方案名称</label>
            <input type="text" value={name} placeholder="如：卫浴隔断·荷花" onChange={(e) => setName(e.target.value)} />
          </div>
          <button className="primary" onClick={create}>创建并进入设计</button>
          <button className="ghost" onClick={() => void loadSeeds()}>载入 8 个客户测试方案（测试数据）</button>
        </div>
      </div>

      <div className="card">
        <h2>方案列表（{projects.length}）</h2>
        {projects.length === 0 && <div className="empty">暂无方案，点击左侧载入测试数据或新建</div>}
        {projects.map((p) => (
          <div key={p.id} className="project-item">
            <div className="meta">
              <div className="name">{p.customer} · {p.name}</div>
              <div className="desc">
                {p.panels.length} 联 · {p.glassKind === 'ultra' ? '超白' : '普通'} {p.thicknessMm}mm ·
                砂 {p.process.gritMesh}# · {new Date(p.updatedAt).toLocaleDateString('zh-CN')}
              </div>
            </div>
            <button className="fixed" onClick={() => { void loadProject(p.id); onOpen(); }}>打开</button>
            <button className="danger fixed" onClick={() => { if (confirm(`删除方案「${p.name}」？`)) void removeProject(p.id); }}>删除</button>
          </div>
        ))}
      </div>
    </div>
  );
}
