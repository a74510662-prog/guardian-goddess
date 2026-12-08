// 掉落四層判定（2026-12-06）：敵人死亡時依序判 掉落率 → 數量 → 道具／裝備與哪一件 → 品質（＋詞條），直接交給擊殺者。
// 七之六「撿到的東西放哪」：裝備欄有空格就直接穿上，多的放進臨時包包（hero.bag，不限格數）。
import { rollAffixes, rollQuality } from '../data/affixes';
import { LOOT, lootPool, lootSellPrice } from '../data/loot';
import { random } from '../rng';
import type { Enemy, Hero, ItemId, ItemStack, LootSource } from '../types';
import type { Ctx } from './combat';
import { dropRateMult } from './talent-fx';
import { recomputeStats } from './trade';

function lootSource(e: Enemy): LootSource {
  return e.boss ? 'boss' : e.kind === 'boarKing' ? 'boarKing' : e.camp ? 'camp' : e.elite ? 'elite' : 'normal';
}

/** 第 1、2 層：這隻敵人掉落幾件（掉落率 → 掉落數量）。掉寶增益不影響這兩層（2026-12-06 使用者改） */
function dropCount(ctx: Ctx, src: LootSource, killer: Hero): number {
  // 開拓者之路：掉落率（相對加成）
  const mult = dropRateMult(killer, src === 'elite' || src === 'camp' || src === 'boarKing');
  if (random(ctx.s) >= LOOT[src] * mult) return 0;
  const w = LOOT.countWeights[src];
  const total = w.reduce((a, b) => a + b, 0);
  let r = random(ctx.s) * total;
  for (let n = 0; n < w.length; n++) {
    r -= w[n];
    if (r <= 0 && w[n] > 0) return n;
  }
  return w.length - 1;
}

/** 第 3 層（裝備部分）：是哪一件。武器只掉擊殺者能用的，便宜的較常見 */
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

/** 產生一件掉落裝備：第 4 層品質＋詞條（掉寶增益影響這裡，方案 A）。
 *  diffQ＝難度掉寶率加成（2026-12-07）：高品質權重再 ×（1＋加成），和野怪掉寶增益相乘；只影響品質、不影響詞條階 */
export function makeLootStack(rnd: () => number, id: ItemId, lootBonus: number, killer: Hero['kind'], diffQ = 0): ItemStack {
  const q = rollQuality(rnd, diffQ > 0 ? (1 + lootBonus) * (1 + diffQ) - 1 : lootBonus);
  const stack: ItemStack = { id, charges: 1, loot: true };
  if (q > 0) {
    stack.q = q;
    stack.affixes = rollAffixes(rnd, id, q, lootBonus, killer);
  }
  return stack;
}

/** 難度掉落數量倍率（2026-12-07）：件數 × 倍率，小數部分用機率多掉 1 件（倍率剛好是整數時不擲骰子，普通 1 亂數序列不變） */
function scaleCount(ctx: Ctx, n: number): number {
  const m = ctx.s.diff.dropMult;
  if (n <= 0 || m === 1) return n;
  const v = n * m;
  const whole = Math.floor(v);
  return whole + (v > whole && random(ctx.s) < v - whole ? 1 : 0);
}

/** Boss 波（2026-12-08）：這次 Boss 波合計掉 bossReward.loot 件，由最後一隻倒下的 Boss 掉；
 *  同一波還有別隻 Boss 活著、或還沒出場，就不掉。回傳 null＝不是 Boss 波的 Boss，照一般四層判定 */
function bossWaveCount(ctx: Ctx, e: Enemy): number | null {
  const br = e.bossReward;
  if (!br) return null;
  const s = ctx.s;
  const others = s.enemies.some((o) => o !== e && o.boss && o.hp > 0 && o.bossReward?.wave === br.wave);
  const pending = s.wave.index === br.wave && s.wave.queue.some((q) => q.boss);
  return others || pending ? 0 : br.loot;
}

export function rollLoot(ctx: Ctx, e: Enemy, killer: Hero, time: number): void {
  const src = lootSource(e);
  const n = scaleCount(ctx, bossWaveCount(ctx, e) ?? dropCount(ctx, src, killer));
  const rnd = () => random(ctx.s);
  // 困難起掉落特殊材料（強化、合成用）：系統未做，先預留（ctx.s.diff.specialMaterials）
  for (let i = 0; i < n; i++) {
    // 第 3 層：道具或裝備（道具還沒做，materialRate＝0 → 一律裝備）
    if (LOOT.materialRate > 0 && rnd() < LOOT.materialRate) continue;
    const id = pickItem(ctx, killer);
    if (!id) return;
    const stack = makeLootStack(rnd, id, killer.lootBonus, killer.kind, ctx.s.diff.lootQualityBonus);
    const slot = killer.items.findIndex((it) => it === null);
    if (slot >= 0) {
      killer.items[slot] = stack;
      recomputeStats(ctx, killer);
    } else killer.bag.push(stack);
    ctx.events.push({ type: 'lootDrop', time, heroId: killer.id, itemId: id, x: e.x, y: e.y, equipped: slot >= 0, src, quality: stack.q ?? 0 });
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

/** 全部自動賣掉能拿多少金幣 */
export function lootSellTotal(list: LootEntry[]): number {
  return list.reduce((a, l) => a + lootSellPrice(l.stack.id), 0);
}
