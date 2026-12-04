import { useEffect, useState } from 'react';
import { useStore } from './store/useStore';
import { ProjectsPage } from './pages/ProjectsPage';
import { SchemePage } from './pages/SchemePage';
import { PatternPage } from './pages/PatternPage';
import { ProcessPage } from './pages/ProcessPage';
import { PreviewPage } from './pages/PreviewPage';
import { QuotePage } from './pages/QuotePage';
import { ToastHost } from './components/Toast';

const TABS = [
  ['projects', '方案'],
  ['scheme', '玻璃设置'],
  ['pattern', '图案编辑'],
  ['process', '工艺'],
  ['preview', '透光预览'],
  ['quote', '报价'],
] as const;

type TabId = (typeof TABS)[number][0];

export default function App(): JSX.Element {
  const [tab, setTab] = useState<TabId>('projects');
  const current = useStore((s) => s.current);
  const dirty = useStore((s) => s.dirty);
  const save = useStore((s) => s.save);
  const refreshList = useStore((s) => s.refreshList);

  useEffect(() => {
    void refreshList();
  }, [refreshList]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        void save();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [save]);

  const locked = tab !== 'projects' && !current;

  return (
    <div className="app">
      <div className="topbar">
        <h1>磨砂工坊</h1>
        <span className="sub">玻璃喷砂刻花设计与透光预览系统</span>
        <div className="spacer" />
        {current && (
          <>
            <span className="tag accent">{current.customer} · {current.name}</span>
            {dirty && <span className="dirty-dot">● 未保存</span>}
            <button className="primary" onClick={() => void save()}>保存方案 (Ctrl+S)</button>
          </>
        )}
      </div>
      <div className="tabs">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            className={tab === id ? 'active' : ''}
            disabled={locked && id !== 'projects'}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <main>
        {locked ? (
          <div className="empty">请先在「方案」页打开或新建一个客户方案</div>
        ) : (
          <>
            {tab === 'projects' && <ProjectsPage onOpen={() => setTab('scheme')} />}
            {tab === 'scheme' && <SchemePage />}
            {tab === 'pattern' && <PatternPage />}
            {tab === 'process' && <ProcessPage />}
            {tab === 'preview' && <PreviewPage />}
            {tab === 'quote' && <QuotePage />}
          </>
        )}
      </main>
      <ToastHost />
    </div>
  );
}
