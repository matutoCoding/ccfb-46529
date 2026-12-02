// 全局应用状态 + 仓库访问 + 简单订阅
import type { PriceRates, PreviewState, Scheme } from '../core/types';
import { DEFAULT_RATES } from '../core/types';
import { Repo, createRepo } from '../core/storage';
import { buildSeedSchemes } from '../core/seed';

type Listener = () => void;

const CURRENT_KEY = 'shaying-current-scheme';
const PREVIEW_KEY = 'shaying-preview-state';

class AppStore {
  repo: Repo = createRepo();
  schemes: Scheme[] = [];
  rates: PriceRates = { ...DEFAULT_RATES };
  currentId: string | null = null;
  ready = false;
  preview: PreviewState = {
    mode: 'night',
    meshOverride: null,
    distanceM: 0.8,
    zoom: 1,
    focusPanelId: null,
    panXmm: 0,
    panYmm: 0,
  };
  private listeners = new Set<Listener>();
  private saveTimers = new Map<string, number>();

  async init(): Promise<void> {
    await this.repo.seedIfEmpty();
    this.schemes = await this.repo.listSchemes();
    this.rates = await this.repo.getRates();
    const savedCurrent = localStorage.getItem(CURRENT_KEY);
    if (savedCurrent && this.schemes.some((s) => s.id === savedCurrent)) {
      this.currentId = savedCurrent;
    } else if (this.schemes.length > 0) {
      this.currentId = this.schemes[0].id;
    }
    try {
      const raw = localStorage.getItem(PREVIEW_KEY);
      if (raw) this.preview = { ...this.preview, ...JSON.parse(raw) };
    } catch {
      /* ignore */
    }
    this.ready = true;
    this.emit();
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  emit(): void {
    this.listeners.forEach((fn) => fn());
  }

  get current(): Scheme | undefined {
    return this.schemes.find((s) => s.id === this.currentId);
  }

  setCurrent(id: string): void {
    this.currentId = id;
    localStorage.setItem(CURRENT_KEY, id);
    // 切换方案时重置预览相机（保留场景/目数试探）
    this.preview.focusPanelId = null;
    this.preview.zoom = 1;
    this.preview.panXmm = 0;
    this.preview.panYmm = 0;
    this.emit();
  }

  /** 更新方案内存对象并防抖落盘 IndexedDB */
  updateScheme(s: Scheme, opts: { immediate?: boolean } = {}): void {
    s.updatedAt = Date.now();
    const idx = this.schemes.findIndex((x) => x.id === s.id);
    if (idx >= 0) this.schemes[idx] = s;
    this.emit();
    const old = this.saveTimers.get(s.id);
    if (old) window.clearTimeout(old);
    const doSave = () => {
      this.saveTimers.delete(s.id);
      this.repo.putScheme(s).catch((e) => console.error('保存失败', e));
    };
    if (opts.immediate) doSave();
    else this.saveTimers.set(s.id, window.setTimeout(doSave, 500));
  }

  async flushSave(s: Scheme): Promise<void> {
    const old = this.saveTimers.get(s.id);
    if (old) window.clearTimeout(old);
    await this.repo.putScheme(s);
  }

  async updateRates(r: PriceRates): Promise<void> {
    this.rates = r;
    this.emit();
    await this.repo.setRates(r);
  }

  async deleteScheme(id: string): Promise<void> {
    await this.repo.deleteScheme(id);
    this.schemes = this.schemes.filter((s) => s.id !== id);
    if (this.currentId === id) {
      this.currentId = this.schemes[0]?.id ?? null;
      if (this.currentId) localStorage.setItem(CURRENT_KEY, this.currentId);
    }
    this.emit();
  }

  async duplicateScheme(id: string): Promise<Scheme> {
    const src = this.schemes.find((s) => s.id === id);
    if (!src) throw new Error('方案不存在');
    const copy: Scheme = JSON.parse(JSON.stringify(src));
    copy.id = `u${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
    copy.code = `${src.code}-副本`;
    copy.title = `${src.title}（副本）`;
    copy.createdAt = Date.now();
    copy.updatedAt = Date.now();
    copy.panels.forEach((p, i) => (p.id = `${copy.id}-p${i + 1}`));
    copy.design.zones.forEach((z) => (z.id = `${z.id}-${copy.id.slice(-4)}`));
    await this.repo.putScheme(copy);
    this.schemes = await this.repo.listSchemes();
    this.currentId = copy.id;
    localStorage.setItem(CURRENT_KEY, copy.id);
    this.emit();
    return copy;
  }

  /** 新建空白方案（默认单块 1200×2400 普通 8mm，无图案，引导导入 SVG） */
  createBlank(): Scheme {
    const now = Date.now();
    const s: Scheme = {
      id: `u${now.toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`,
      code: `GF-${new Date().getFullYear()}-${String(Math.floor(100 + Math.random() * 900))}`,
      customer: '新客户',
      contact: '',
      title: '新建玻璃隔断方案',
      note: '',
      createdAt: now,
      updatedAt: now,
      gapMm: 12,
      panels: [{ id: 'p1', name: '主面板', widthMm: 1200, heightMm: 2400, thicknessMm: 8, glassType: 'normal', frame: 'aluminum' }],
      design: {
        svgText: '',
        viewBox: null,
        zones: [],
        placement: { fit: 'contain', scale: 1, offsetXMm: 0, offsetYMm: 0 },
      },
      options: { frame: true, install: false, transport: false },
      scene: 'day',
    };
    this.schemes = [s, ...this.schemes];
    this.currentId = s.id;
    localStorage.setItem(CURRENT_KEY, s.id);
    void this.repo.putScheme(s);
    this.emit();
    return s;
  }

  /** 把种子方案重置回初始八个客户（调试/演示用） */
  async reseed(): Promise<void> {
    const seeds = buildSeedSchemes();
    for (const s of seeds) await this.repo.putScheme(s);
    this.schemes = await this.repo.listSchemes();
    this.currentId = seeds[0].id;
    localStorage.setItem(CURRENT_KEY, this.currentId);
    this.emit();
  }

  savePreviewState(): void {
    try {
      localStorage.setItem(PREVIEW_KEY, JSON.stringify(this.preview));
    } catch {
      /* ignore */
    }
  }
}

export const store = new AppStore();
