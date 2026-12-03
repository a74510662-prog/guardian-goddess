/** 規則層每秒更新次數 */
export const TICK_RATE = 20;
export const DT = 1 / TICK_RATE;

/** 戰鬥公式（暫定） */
export const DAMAGE_RANDOM_MIN = 0.9;
export const DAMAGE_RANDOM_MAX = 1.1;
export const CRIT_CHANCE = 0.2;
export const CRIT_MULT = 1.5;

/** 英雄倒地後復活秒數 */
export const HERO_RESPAWN_SECONDS = 5;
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
};
