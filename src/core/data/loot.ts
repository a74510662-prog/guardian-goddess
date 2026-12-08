// 掉落四層判定（2026-12-06 使用者定，開發指令 七之六）：掉落率 → 掉落數量 → 道具／裝備與哪一件 → 品質。
// 第 3 層的裝備沿用簡易掉寶（商人販售的武器／防具／飾品，便宜的較常見）；品質與詞條見 data/affixes.ts。
import type { HeroKind, ItemId, ItemStack } from '../types';
import { QUALITY_BUYBACK_MULT, qualityOf } from './affixes';
import { ITEMS, SHOP_STOCK } from './items';

export const LOOT = {
  /** 第 1 層：掉落率（2026-12-06 掉落四層判定，暫時定案；不設保底）。掉寶增益不再影響這一層 */
  normal: 0.003,
  /** 2026-12-08 使用者：第 1 章改 20 波，一場掉落目標 15～20 件 → 菁英 25%（程式原為 20%）改 10% */
  elite: 0.1,
  camp: 0.04,
  boarKing: 0.3,
  /** 測試召喚的 Boss 才用；Boss 波的 Boss 改成整波合計掉幾件（data/waves.ts BossWaveDef.loot） */
  boss: 1,
  /** 第 2 層：掉落數量的機率（索引＝件數；暫時定案） */
  countWeights: {
    normal: [0, 90, 10],
    camp: [0, 90, 10],
    elite: [0, 70, 22, 8],
    boarKing: [0, 70, 22, 8],
    boss: [0, 0, 60, 30, 10],
  } as Record<'normal' | 'camp' | 'elite' | 'boarKing' | 'boss', number[]>,
  /** 第 3 層：道具的比例（神器材料、強化素材還沒做 → 先 0，100% 掉裝備） */
  materialRate: 0,
  /** 會掉落的商店（武器／防具／飾品；道具商人的消耗品與元素石不掉） */
  shops: ['weapon', 'armor', 'accessory'] as const,
  /** 掉落裝備賣出＝市價幾成（七之四；2026-12-06 第二輪：結算時玩家按「賣出其餘」才賣，不再自動賣） */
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

/** 賣出拿到的金幣（市價 50%；2026-12-06 使用者第二輪：賣價不受品質影響） */
export function lootSellPrice(id: ItemId): number {
  return Math.floor(marketPrice(id) * LOOT.sellRate);
}

/** 沒過關的買回價＝市價 × 2 × 品質倍率（普通 1／精良 3／稀有 10／傳說 50，暫定） */
export function lootBuybackPrice(st: Pick<ItemStack, 'id' | 'q'>): number {
  return marketPrice(st.id) * LOOT.buybackMult * (QUALITY_BUYBACK_MULT[qualityOf(st)] ?? 1);
}
