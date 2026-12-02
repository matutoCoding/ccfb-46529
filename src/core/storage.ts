// ============================================================================
// 方案持久化：IndexedDB（浏览器）+ 内存实现（Node/Vitest 与无 IDB 环境兜底）
// 库 shaying-glass-studio：
//   store schemes  keyPath id   —— 方案
//   store kv       keyPath key  —— 计价参数等设置
// ============================================================================

import type { PriceRates, Scheme } from './types';
import { DEFAULT_RATES } from './types';
import { buildSeedSchemes } from './seed';

export interface Repo {
  listSchemes(): Promise<Scheme[]>;
  getScheme(id: string): Promise<Scheme | undefined>;
  putScheme(s: Scheme): Promise<void>;
  deleteScheme(id: string): Promise<void>;
  getRates(): Promise<PriceRates>;
  setRates(r: PriceRates): Promise<void>;
  /** 首次启动写入八个客户种子方案；返回是否执行了播种 */
  seedIfEmpty(): Promise<boolean>;
}

const DB_NAME = 'shaying-glass-studio';
const DB_VERSION = 1;
const STORE_SCHEMES = 'schemes';
const STORE_KV = 'kv';
const RATES_KEY = 'rates';
const SEED_FLAG_KEY = 'seeded-v1';

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_SCHEMES)) db.createObjectStore(STORE_SCHEMES, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(STORE_KV)) db.createObjectStore(STORE_KV, { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(db: IDBDatabase, store: string, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const req = run(t.objectStore(store));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export class IdbRepo implements Repo {
  private dbp: Promise<IDBDatabase>;
  constructor() {
    this.dbp = openIdb();
  }
  async listSchemes(): Promise<Scheme[]> {
    const db = await this.dbp;
    const all = await tx<Scheme[]>(db, STORE_SCHEMES, 'readonly', (s) => s.getAll() as IDBRequest<Scheme[]>);
    return all.sort((a, b) => b.updatedAt - a.updatedAt);
  }
  async getScheme(id: string): Promise<Scheme | undefined> {
    const db = await this.dbp;
    return tx<Scheme | undefined>(db, STORE_SCHEMES, 'readonly', (s) => s.get(id) as IDBRequest<Scheme | undefined>);
  }
  async putScheme(s: Scheme): Promise<void> {
    const db = await this.dbp;
    await tx(db, STORE_SCHEMES, 'readwrite', (st) => st.put(s));
  }
  async deleteScheme(id: string): Promise<void> {
    const db = await this.dbp;
    await tx(db, STORE_SCHEMES, 'readwrite', (st) => st.delete(id));
  }
  async getRates(): Promise<PriceRates> {
    const db = await this.dbp;
    const row = await tx<{ key: string; value: PriceRates } | undefined>(db, STORE_KV, 'readonly', (s) =>
      s.get(RATES_KEY) as IDBRequest<{ key: string; value: PriceRates } | undefined>,
    );
    return row ? { ...DEFAULT_RATES, ...row.value } : { ...DEFAULT_RATES };
  }
  async setRates(r: PriceRates): Promise<void> {
    const db = await this.dbp;
    await tx(db, STORE_KV, 'readwrite', (s) => s.put({ key: RATES_KEY, value: r }));
  }
  async seedIfEmpty(): Promise<boolean> {
    const db = await this.dbp;
    const flag = await tx<{ key: string; value: boolean } | undefined>(db, STORE_KV, 'readonly', (s) =>
      s.get(SEED_FLAG_KEY) as IDBRequest<{ key: string; value: boolean } | undefined>,
    );
    if (flag?.value) return false;
    const existing = await this.listSchemes();
    if (existing.length === 0) {
      const seeds = buildSeedSchemes();
      for (const s of seeds) await this.putScheme(s);
    }
    await tx(db, STORE_KV, 'readwrite', (s) => s.put({ key: SEED_FLAG_KEY, value: true }));
    return true;
  }
}

/** 内存仓库（测试 / 无 IndexedDB 环境） */
export class MemoryRepo implements Repo {
  schemes = new Map<string, Scheme>();
  rates: PriceRates = { ...DEFAULT_RATES };
  seeded = false;
  async listSchemes(): Promise<Scheme[]> {
    return [...this.schemes.values()].sort((a, b) => b.updatedAt - a.updatedAt);
  }
  async getScheme(id: string): Promise<Scheme | undefined> {
    return this.schemes.get(id);
  }
  async putScheme(s: Scheme): Promise<void> {
    this.schemes.set(s.id, structuredCloneSafe(s));
  }
  async deleteScheme(id: string): Promise<void> {
    this.schemes.delete(id);
  }
  async getRates(): Promise<PriceRates> {
    return { ...this.rates };
  }
  async setRates(r: PriceRates): Promise<void> {
    this.rates = { ...r };
  }
  async seedIfEmpty(): Promise<boolean> {
    if (this.seeded) return false;
    if (this.schemes.size === 0) {
      for (const s of buildSeedSchemes()) this.schemes.set(s.id, structuredCloneSafe(s));
    }
    this.seeded = true;
    return true;
  }
}

function structuredCloneSafe<T>(v: T): T {
  return typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v));
}

/** 应用启动时选择仓库：有 indexedDB 用 IDB，否则内存 */
export function createRepo(): Repo {
  if (typeof globalThis !== 'undefined' && 'indexedDB' in globalThis && globalThis.indexedDB) {
    try {
      return new IdbRepo();
    } catch {
      return new MemoryRepo();
    }
  }
  return new MemoryRepo();
}
