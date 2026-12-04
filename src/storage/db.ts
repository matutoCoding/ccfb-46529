/**
 * IndexedDB 持久层（idb v8）
 * 三个对象仓库：projects / patterns / rules
 */
import { openDB, type IDBPDatabase } from 'idb';
import type { PatternDef, PriceRule, Project } from '../types';
import { DEFAULT_PRICE_RULE } from '../quote/pricing';

const DB_NAME = 'frosted-glass-studio';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase> | null = null;

function db(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(database) {
        if (!database.objectStoreNames.contains('projects')) {
          database.createObjectStore('projects', { keyPath: 'id' });
        }
        if (!database.objectStoreNames.contains('patterns')) {
          database.createObjectStore('patterns', { keyPath: 'id' });
        }
        if (!database.objectStoreNames.contains('rules')) {
          database.createObjectStore('rules', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export async function saveProject(p: Project): Promise<void> {
  const d = await db();
  await d.put('projects', { ...p, updatedAt: Date.now() });
}

export async function listProjects(): Promise<Project[]> {
  const d = await db();
  const all = (await d.getAll('projects')) as Project[];
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getProject(id: string): Promise<Project | undefined> {
  const d = await db();
  return (await d.get('projects', id)) as Project | undefined;
}

export async function deleteProject(id: string): Promise<void> {
  const d = await db();
  await d.delete('projects', id);
}

export async function savePattern(p: PatternDef): Promise<void> {
  const d = await db();
  await d.put('patterns', p);
}

export async function listPatterns(): Promise<PatternDef[]> {
  const d = await db();
  return (await d.getAll('patterns')) as PatternDef[];
}

export async function getPriceRule(): Promise<PriceRule> {
  const d = await db();
  const saved = (await d.get('rules', 'default')) as PriceRule | undefined;
  return saved ?? DEFAULT_PRICE_RULE;
}

export async function savePriceRule(rule: PriceRule): Promise<void> {
  const d = await db();
  await d.put('rules', { ...rule, id: 'default' } as PriceRule & { id: string });
}

/** 测试用：彻底重置 */
export async function resetDatabase(): Promise<void> {
  if (dbPromise) (await dbPromise).close();
  dbPromise = null;
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  });
}
