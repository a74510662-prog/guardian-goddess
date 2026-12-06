// 簡易掉寶（2026-12-06）：敵人死亡時擲骰掉裝備，直接交給擊殺者。
// 七之六「撿到的東西放哪」：裝備欄有空格就直接穿上，多的放進臨時包包（先不限格數）。
import { LOOT, lootPool, lootSellPrice } from '../data/loot';
import { random } from '../rng';
import type { Enemy, Hero, ItemId, ItemStack } from '../types';
import type { Ctx } from './combat';
import { recomputeStats } from './trade';

/** 這隻敵人掉落幾件（Boss 必掉；其他依機率 × 掉寶增益） */
function dropCount(ctx: Ctx, e: Enemy, killer: Hero): number {
  if (e.boss) return LOOT.bossCount;
  const base = e.kind === 'boarKing' ? LOOT.boarKing : e.camp ? LOOT.camp : e.elite ? LOOT.elite : LOOT.normal;
  const chance = base * (1 + Math.max(0, killer.lootBonus));
  return random(ctx.s) < chance ? 1 : 0;
}

function pickItem(ctx: Ctx, killer: Hero): ItemId | null {
  const pool = lootPool(killer.kind);
  const total = pool.reduce((a, p) => a + p.w, 0);
  if (total <= 0) return null;
  let r = random(ctx.s) * total;
  for (const p of pool) {
    r -= p.w;
    if (r <= 0) return p.id;
  }
  return pool[pool.length - 1].id;
}

export function rollLoot(ctx: Ctx, e: Enemy, killer: Hero, time: number): void {
  const n = dropCount(ctx, e, killer);
  for (let i = 0; i < n; i++) {
    const id = pickItem(ctx, killer);
    if (!id) return;
    const stack: ItemStack = { id, charges: 1, loot: true };
    const slot = killer.items.findIndex((it) => it === null);
    if (slot >= 0) {
      killer.items[slot] = stack;
      recomputeStats(ctx, killer);
    } else killer.lootBag.push(stack);
    ctx.events.push({ type: 'lootDrop', time, heroId: killer.id, itemId: id, x: e.x, y: e.y, equipped: slot >= 0 });
  }
}

/** 本場掉落的裝備在哪裡：裝備欄、倉庫（關卡內從裝備欄卸下的）、臨時包包 */
export interface LootEntry {
  stack: ItemStack;
  where: 'slot' | 'bag' | 'loot';
  index: number;
}

/** 列出英雄身上所有「本場掉落」的裝備 */
export function collectLoot(h: Pick<Hero, 'items' | 'bag' | 'lootBag'>): LootEntry[] {
  const out: LootEntry[] = [];
  h.items.forEach((it, i) => { if (it?.loot) out.push({ stack: it, where: 'slot', index: i }); });
  h.bag.forEach((it, i) => { if (it.loot) out.push({ stack: it, where: 'bag', index: i }); });
  h.lootBag.forEach((it, i) => { if (it.loot) out.push({ stack: it, where: 'loot', index: i }); });
  return out;
}

/** 全部自動賣掉能拿多少金幣 */
export function lootSellTotal(list: LootEntry[]): number {
  return list.reduce((a, l) => a + lootSellPrice(l.stack.id), 0);
}
