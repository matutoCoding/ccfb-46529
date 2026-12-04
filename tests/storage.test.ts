import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { deleteProject, getPriceRule, listProjects, resetDatabase, savePriceRule, saveProject } from '../src/storage/db';
import { buildSeedProjects } from '../src/data/seedCustomers';
import { DEFAULT_PRICE_RULE } from '../src/quote/pricing';

describe('IndexedDB 持久层', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('八个客户种子可完整存取', async () => {
    const seeds = buildSeedProjects();
    expect(seeds).toHaveLength(8);
    for (const p of seeds) await saveProject(p);
    const back = await listProjects();
    expect(back).toHaveLength(8);
    const hotel = back.find((p) => p.customer === '云栖酒店');
    expect(hotel).toBeTruthy();
    expect(hotel!.process.gritMesh).toBe(150);
    expect(hotel!.panels).toHaveLength(1);
  });

  it('更新方案后按 updatedAt 倒序', async () => {
    const [a, b] = buildSeedProjects();
    await saveProject(a);
    await new Promise((r) => setTimeout(r, 5));
    await saveProject({ ...b, updatedAt: Date.now() });
    const list = await listProjects();
    expect(list[0].customer).toBe(b.customer);
  });

  it('删除方案生效', async () => {
    const [p] = buildSeedProjects();
    await saveProject(p);
    await deleteProject(p.id);
    expect(await listProjects()).toHaveLength(0);
  });

  it('计价规则默认值与自定义持久化', async () => {
    expect(await getPriceRule()).toEqual(DEFAULT_PRICE_RULE);
    const custom = { ...DEFAULT_PRICE_RULE, basePerM2: 500 };
    await savePriceRule(custom);
    const got = await getPriceRule();
    expect(got.basePerM2).toBe(500);
  });
});

describe('八个客户测试方案的数据覆盖度', () => {
  it('覆盖三种工艺、两种玻璃、单联到四联、46#~220#', () => {
    const seeds = buildSeedProjects();
    const processes = new Set(seeds.map((p) => p.process.process));
    expect(processes.size).toBe(3);
    expect(new Set(seeds.map((p) => p.glassKind)).size).toBe(2);
    const counts = seeds.map((p) => p.panels.length);
    expect(Math.min(...counts)).toBe(1);
    expect(Math.max(...counts)).toBe(4);
    const meshes = seeds.map((p) => p.process.gritMesh).sort((a, b) => a - b);
    expect(meshes[0]).toBe(46);
    expect(meshes[meshes.length - 1]).toBe(220);
    expect(new Set(seeds.map((p) => p.scene)).size).toBe(2);
    // 含光板对照块
    expect(seeds.some((p) => p.panels.some((pn) => pn.patternId === null))).toBe(true);
  });

  it('每个方案至少一个带分区的图案（光板方案除外）', () => {
    for (const p of buildSeedProjects()) {
      for (const panel of p.panels) {
        if (!panel.patternId) continue;
        const pat = p.patterns.find((x) => x.id === panel.patternId);
        expect(pat).toBeTruthy();
        expect(pat!.regions.length).toBeGreaterThanOrEqual(2);
        expect(pat!.regions.some((r) => r.elementIds.length === 0)).toBe(true); // 有兜底分区
      }
    }
  });
});
