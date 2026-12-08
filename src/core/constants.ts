/** 規則層每秒更新次數 */
export const TICK_RATE = 20;
export const DT = 1 / TICK_RATE;

/** 戰鬥公式（暫定） */
export const DAMAGE_RANDOM_MIN = 0.9;
export const DAMAGE_RANDOM_MAX = 1.1;
/** 基礎暴擊率：英雄與召喚物（鳳凰）共用；2026-12-08 使用者 20% → 10% */
export const CRIT_CHANCE = 0.1;
export const CRIT_MULT = 1.5;

/** 英雄倒地後復活秒數（2026-12-06 使用者定）：5＋角色等級秒，最多 15 秒（12-06 原定 30，同日改 15） */
export const HERO_RESPAWN_BASE = 5;
export const HERO_RESPAWN_PER_LEVEL = 1;
export const HERO_RESPAWN_MAX = 15;
export function heroRespawnSeconds(level: number): number {
  return Math.min(HERO_RESPAWN_MAX, HERO_RESPAWN_BASE + HERO_RESPAWN_PER_LEVEL * Math.max(1, level));
}
/** 敵人發現英雄、轉而攻擊英雄的距離 */
export const ENEMY_AGGRO_RANGE = 5;
/** 追英雄超過這個距離就放棄，回頭打神像 */
export const ENEMY_LEASH_RANGE = 9;
/** 敵人被動「行軍衝刺」（2026-12-03 使用者定）：附近沒有英雄、而且不在城牆領地內時，移動速度 × 這個倍率。
 *  倍率取「獸人戰士走上下路約 20 秒抵達女神」的速度。進城或有英雄靠近就恢復原速 */
export const ENEMY_MARCH_MULT = 2.5;
/** 行軍衝刺：這個距離內有英雄就不衝刺 */
export const ENEMY_MARCH_HERO_RANGE = 8;

/** 護甲減傷：受到的傷害 × ARMOR_K / (ARMOR_K + 護甲) */
export const ARMOR_K = 60;

/** 守護對象（女神化身）的自衛攻擊 */
export const GUARDIAN = {
  maxHp: 2000,
  atk: 14,
  range: 6.5,
  attackInterval: 1.4,
  projectileSpeed: 12,
  /** 被動「自癒守護」（2026-12-04 使用者）：每 10 秒回復 等級×1 生命；關卡內在女神處花金幣升級，
   *  每升一級費用加倍，最高 10 級。每場從 1 級開始（起始費用 50 是暫定） */
  // 2026-12-05 使用者：升級不限制等級（maxLevel 無限）
  regen: { name: '自癒守護', interval: 10, perLevel: 1, maxLevel: Infinity, baseCost: 50 },
};

/** 場外金幣 → 場內怪物掉落金幣倍率（2026-12-05 使用者：場內外金幣分開，場外金幣影響掉落倍數；
 *  後期可能上億、上兆，所以用對數：倍率 = 1 + 0.5 × log10(1 + 場外金幣 / 100)）
 *  例：0 → ×1、1 千 → ×1.52、10 萬 → ×2.5、1 億 → ×4、1 兆 → ×6 */
export const GOLD_BANK = { per: 0.5, unit: 100 };
export function goldDropMult(bank: number): number {
  return 1 + GOLD_BANK.per * Math.log10(1 + Math.max(0, bank) / GOLD_BANK.unit);
}

/** 自癒守護升到下一級的費用：1→2 是 baseCost，之後每級加倍 */
export function regenUpgradeCost(level: number): number {
  return GUARDIAN.regen.baseCost * 2 ** (level - 1);
}

/** 冷卻縮短總上限（2026-12-07 使用者，暫定）：屬性＋裝備＋之後的天賦合計最多 50% */
export const CDR_CAP = 0.5;
