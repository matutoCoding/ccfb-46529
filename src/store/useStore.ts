/**
 * 全局状态（zustand v5）
 * currentProject 为编辑中的方案，所有页面共享；保存写入 IndexedDB。
 */
import { create } from 'zustand';
import type { GlassPanel, GlassKind, PatternDef, PatternRegion, ProcessSettings, Project, SceneMode } from '../types';
import { deleteProject, listProjects, saveProject } from '../storage/db';

export function uid(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createProject(customer: string, name: string): Project {
  const now = Date.now();
  return {
    id: uid('proj'),
    customer,
    name,
    createdAt: now,
    updatedAt: now,
    thicknessMm: 10,
    glassKind: 'ultra',
    gapMm: 8,
    panels: [{ id: uid('pnl'), widthMm: 900, heightMm: 2100, patternId: null }],
    patterns: [],
    process: { process: 'shallowSand', gritMesh: 120, depthScale: 1 },
    scene: 'day',
    viewDistance: 'mid',
    nightBacklight: 1,
    daySideLight: 0.8,
  };
}

interface StoreState {
  projects: Project[];
  current: Project | null;
  dirty: boolean;
  refreshList: () => Promise<void>;
  newProject: (customer: string, name: string) => Project;
  loadProject: (id: string) => Promise<void>;
  removeProject: (id: string) => Promise<void>;
  save: () => Promise<void>;
  patch: (p: Partial<Project>) => void;
  setGlass: (kind: GlassKind, thicknessMm: number, gapMm: number) => void;
  addPanel: () => void;
  updatePanel: (id: string, patch: Partial<GlassPanel>) => void;
  removePanel: (id: string) => void;
  addPattern: (p: PatternDef) => void;
  updatePattern: (id: string, patch: Partial<PatternDef>) => void;
  removePattern: (id: string) => void;
  updateRegion: (patternId: string, regionId: string, patch: Partial<PatternRegion>) => void;
  setProcess: (p: Partial<ProcessSettings>) => void;
  setScene: (scene: SceneMode) => void;
  setView: (v: Partial<Pick<Project, 'viewDistance' | 'nightBacklight' | 'daySideLight'>>) => void;
}

export const useStore = create<StoreState>((set, get) => ({
  projects: [],
  current: null,
  dirty: false,

  refreshList: async () => set({ projects: await listProjects() }),

  newProject: (customer, name) => {
    const p = createProject(customer, name);
    set({ current: p, dirty: true });
    return p;
  },

  loadProject: async (id) => {
    const p = (await listProjects()).find((x) => x.id === id);
    if (p) set({ current: structuredClone(p), dirty: false });
  },

  removeProject: async (id) => {
    await deleteProject(id);
    set({ projects: await listProjects() });
    if (get().current?.id === id) set({ current: null });
  },

  save: async () => {
    const cur = get().current;
    if (!cur) return;
    await saveProject(cur);
    set({ dirty: false, projects: await listProjects() });
  },

  patch: (p) => {
    const cur = get().current;
    if (cur) set({ current: { ...cur, ...p, updatedAt: Date.now() }, dirty: true });
  },

  setGlass: (kind, thicknessMm, gapMm) => get().patch({ glassKind: kind, thicknessMm, gapMm }),

  addPanel: () => {
    const cur = get().current;
    if (!cur) return;
    const last = cur.panels[cur.panels.length - 1];
    set({
      current: {
        ...cur,
        panels: [
          ...cur.panels,
          { id: uid('pnl'), widthMm: last?.widthMm ?? 900, heightMm: last?.heightMm ?? 2100, patternId: last?.patternId ?? null },
        ],
        updatedAt: Date.now(),
      },
      dirty: true,
    });
  },

  updatePanel: (id, patch) => {
    const cur = get().current;
    if (!cur) return;
    set({
      current: {
        ...cur,
        panels: cur.panels.map((x) => (x.id === id ? { ...x, ...patch } : x)),
        updatedAt: Date.now(),
      },
      dirty: true,
    });
  },

  removePanel: (id) => {
    const cur = get().current;
    if (!cur || cur.panels.length <= 1) return;
    set({ current: { ...cur, panels: cur.panels.filter((x) => x.id !== id) }, dirty: true });
  },

  addPattern: (p) => {
    const cur = get().current;
    if (!cur) return;
    set({ current: { ...cur, patterns: [...cur.patterns, p] }, dirty: true });
  },

  updatePattern: (id, patch) => {
    const cur = get().current;
    if (!cur) return;
    set({
      current: { ...cur, patterns: cur.patterns.map((x) => (x.id === id ? { ...x, ...patch } : x)) },
      dirty: true,
    });
  },

  removePattern: (id) => {
    const cur = get().current;
    if (!cur) return;
    set({
      current: {
        ...cur,
        patterns: cur.patterns.filter((x) => x.id !== id),
        panels: cur.panels.map((p) => (p.patternId === id ? { ...p, patternId: null } : p)),
      },
      dirty: true,
    });
  },

  updateRegion: (patternId, regionId, patch) => {
    const cur = get().current;
    if (!cur) return;
    set({
      current: {
        ...cur,
        patterns: cur.patterns.map((p) =>
          p.id === patternId
            ? { ...p, regions: p.regions.map((r) => (r.id === regionId ? { ...r, ...patch } : r)) }
            : p,
        ),
      },
      dirty: true,
    });
  },

  setProcess: (p) => {
    const cur = get().current;
    if (!cur) return;
    set({ current: { ...cur, process: { ...cur.process, ...p } }, dirty: true });
  },

  setScene: (scene) => get().patch({ scene }),

  setView: (v) => get().patch(v),
}));
