// 簡易掉寶（2026-12-06）：敵人死亡時擲骰掉裝備，直接交給擊殺者。
// 七之六「撿到的東西放哪」：裝備欄有空格就直接穿上，多的放進臨時包包（hero.bag，不限格數）。
import { LOOT, lootBuybackPrice, lootPool, lootSellPrice, marketPrice } from '../data/loot';
import { random } from '../rng';
import type { Enemy, Hero, ItemId, ItemStack, LootSource } from '../types';
import type { Ctx } from './combat';
import { recomputeStats } from './trade';

function lootSource(e: Enemy): LootSource {
  return e.boss ? 'boss' : e.kind === 'boarKing' ? 'boarKing' : e.camp ? 'camp' : e.elite ? 'elite' : 'normal';
}

/** 這隻敵人掉落幾件（Boss 必掉；其他依機率 × 掉寶增益） */
function dropCount(ctx: Ctx, src: LootSource, killer: Hero): number {
  if (src === 'boss') return LOOT.bossCount;
  const chance = LOOT[src] * (1 + Math.max(0, killer.lootBonus));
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
  const src = lootSource(e);
  const n = dropCount(ctx, src, killer);
  for (let i = 0; i < n; i++) {
    const id = pickItem(ctx, killer);
    if (!id) return;
    const stack: ItemStack = { id, charges: 1, loot: true };
    const slot = killer.items.findIndex((it) => it === null);
    if (slot >= 0) {
      killer.items[slot] = stack;
      recomputeStats(ctx, killer);
    } else killer.bag.push(stack);
    ctx.events.push({ type: 'lootDrop', time, heroId: killer.id, itemId: id, x: e.x, y: e.y, equipped: slot >= 0, src });
  }
}

/** 本場掉落的裝備在哪裡：裝備欄、臨時包包 */
export interface LootEntry {
  stack: ItemStack;
  where: 'slot' | 'bag';
  index: number;
}

/** 列出英雄身上所有「本場掉落」的裝備 */
export function collectLoot(h: Pick<Hero, 'items' | 'bag'>): LootEntry[] {
  const out: LootEntry[] = [];
  h.items.forEach((it, i) => { if (it?.loot) out.push({ stack: it, where: 'slot', index: i }); });
  h.bag.forEach((it, i) => { if (it.loot) out.push({ stack: it, where: 'bag', index: i }); });
  return out;
}

/**
 * 結算時系統自動挑要帶回的掉落（2026-12-06 使用者：只顯示免費帶回 3 件或高價買回 1 件，由系統決定）。
 * 過關：市價最高的 keepMax 件免費帶回；放不進倉庫的（穿在身上的不佔倉庫）跳過。
 * 沒過關：付得起「買回價」的裡面市價最高的 1 件（bankGold 是已把全部掉落當成賣掉後的場外金幣，要扣回這件的賣出價）。
 * 回傳 picks（LootEntry 的索引）與因倉庫滿而沒帶回的件數。
 */
export function autoPickLoot(list: LootEntry[], victory: boolean, storageFree: number, bankGold: number): { picks: number[]; blocked: number } {
  const order = list.map((_, i) => i).sort((a, b) => marketPrice(list[b].stack.id) - marketPrice(list[a].stack.id));
  const picks: number[] = [];
  let free = storageFree;
  let blocked = 0;
  const max = victory ? LOOT.keepMax : LOOT.buybackMax;
  for (const i of order) {
    if (picks.length >= max) break;
    const l = list[i];
    if (!victory && bankGold - lootSellPrice(l.stack.id) < lootBuybackPrice(l.stack.id)) continue;
    if (l.where !== 'slot') {
      if (free <= 0) { blocked++; continue; }
      free--;
    }
    picks.push(i);
  }
  // blocked：本來會帶回、但倉庫放不下的件數（最多補滿到 max）；穿在身上的不佔倉庫，仍會優先帶回
  return { picks, blocked: Math.min(blocked, max - picks.length) };
}

/** 全部自動賣掉能拿多少金幣 */
export function lootSellTotal(list: LootEntry[]): number {
  return list.reduce((a, l) => a + lootSellPrice(l.stack.id), 0);
}
