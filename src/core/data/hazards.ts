// 地獄環境傷害（2026-12-07 使用者定案，開發指令「難度條」→「環境傷害」）：
// - 只有地獄；全隊共用一個計時，每次隨機 10～15 秒；時間到每位英雄各被指定一次（各自腳下／身邊出現）
// - 有預警、靠走位閃避；只傷英雄（敵人、女神、召喚物都不受影響）
// - 傷害＝60 × 當格敵人素質倍率，無視防禦、一律打滿
// - 形式每次隨機抽；每章一組（第一章 A～D 四種；E 熔岩地面留給之後章節）
// 預警時間、半徑、寬度是位元暫定（原則：預警約 1.2 秒、看到就躲得掉），實玩後再調。

export type HazardShape = 'rock' | 'fissure' | 'chain' | 'ring';

export const HAZARD_NAMES: Record<HazardShape, string> = {
  rock: '落石',
  fissure: '地裂',
  chain: '連環落石',
  ring: '震波環',
};

export const ENV_HAZARD = {
  /** 全隊共用計時：每次隨機秒數 */
  intervalMin: 10,
  intervalMax: 15,
  /** 傷害＝base × 敵人素質倍率（地獄 1＝×3.1→186、地獄 10＝×4.9→294） */
  baseDmg: 60,
  /** A 落石：英雄腳下圓形紅圈 */
  rock: { warn: 1.2, radius: 1.6 },
  /** B 地裂：穿過英雄位置的直線紅框（方向隨機），往側面躲 */
  fissure: { warn: 1.2, length: 12, width: 1.8 },
  /** C 連環落石：3 個小圈依序落在英雄移動方向前方（沒在移動就用面向）；
   *  第 1 顆在前方 lead 公尺、之後每顆再往前 spacing 公尺，第 1 顆 warn 秒落下、之後每顆晚 step 秒 */
  chain: { warn: 1.2, step: 0.35, count: 3, radius: 1.2, lead: 1.2, spacing: 2.0 },
  /** D 震波環：甜甜圈形、中間安全；圓心在英雄旁邊 offset 公尺（英雄剛好站在環上），往中間或往外躲 */
  ring: { warn: 1.3, inner: 1.7, outer: 3.8, offset: 2.7 },
};

/** 每章用哪幾種（之後每章換主題組合；E 熔岩地面之後加） */
export const HAZARD_SETS: Record<number, HazardShape[]> = {
  1: ['rock', 'fissure', 'chain', 'ring'],
};
