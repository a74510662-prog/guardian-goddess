// 簡易掉寶（2026-12-06 暫定）：敵人死亡有機率掉「商人販售的裝備」。
// 數值都是暫定值，品質／詞綴／六項素質之後再談（見開發指令 七之六）。
import type { HeroKind, ItemId } from '../types';
import { ITEMS, SHOP_STOCK } from './items';

export const LOOT = {
  /** 掉落機率：一般敵人、菁英、野怪、野豬王。
   *  2026-12-06 使用者：一場 10～15 件 → 一般 1.5%→0.35%、菁英 8%→25%、野豬王 20%→30%（一場約 2000～2600 隻一般、9 隻菁英、Boss 2 件） */
  normal: 0.0035,
  elite: 0.25,
  camp: 0.04,
  boarKing: 0.3,
  /** Boss 必掉幾件（2026-12-06 暫定） */
  bossCount: 2,
  /** 會掉落的商店（武器／防具／飾品；道具商人的消耗品與元素石不掉） */
  shops: ['weapon', 'armor', 'accessory'] as const,
  /** 沒選的掉落裝備自動以市價幾成賣掉（七之四） */
  sellRate: 0.5,
  /** 沒過關時買回價＝市價 × 2，最多 1 件（七之四） */
  buybackMult: 2,
  buybackMax: 1,
  /** 過關可免費帶回幾件（七之四） */
  keepMax: 3,
};

/** 某位英雄能掉的裝備：武器只掉該英雄能用的；權重 ∝ 1／售價（便宜的較常見） */
export function lootPool(kind: HeroKind): { id: ItemId; w: number }[] {
  const out: { id: ItemId; w: number }[] = [];
  for (const shop of LOOT.shops) {
    for (const id of SHOP_STOCK[shop]) {
      const def = ITEMS[id];
      if (!def || (def.heroes && !def.heroes.includes(kind))) continue;
      out.push({ id, w: 1 / Math.max(1, def.price) });
    }
  }
  return out;
}

/** 市價＝商人售價 */
export function marketPrice(id: ItemId): number {
  return ITEMS[id]?.price ?? 0;
}

/** 自動賣掉拿到的金幣 */
export function lootSellPrice(id: ItemId): number {
  return Math.floor(marketPrice(id) * LOOT.sellRate);
}

/** 沒過關的買回價 */
export function lootBuybackPrice(id: ItemId): number {
  return marketPrice(id) * LOOT.buybackMult;
}
