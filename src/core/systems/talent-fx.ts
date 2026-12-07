// 天賦戰鬥效果（2026-12-07 起一棵一棵接）：查級數、各技能的增傷／暴擊、法師燃燒參數。
// 配點來源：Hero.talents（進關卡時由 systems/talents.ts effectiveTalents 算好，含借用格）。
// 規則層：不可 import three 或 DOM。數字標「暫定」的是草案沒寫、先由主 Claude 定的，實玩再調。
import type { Enemy, Hero } from '../types';

/** 某節點的級數（沒點＝0） */
export function tl(h: Pick<Hero, 'talents'> | null | undefined, tree: string, node: string): number {
  return h?.talents[tree]?.[node] ?? 0;
}

// ---------- 火焰法師・普攻「火球術」 ----------
const MAGE_BASIC = 'fireMage.basic';

/** 法師燃燒（天賦草案_火焰法師：持續 3 秒、每秒攻擊力 10%，重複命中刷新時間） */
export const MAGE_BURN = { duration: 3, tick: 1, atkRatio: 0.1 } as const;
/** 野火（暫定）：燃燒中的敵人死亡時爆炸，1～3 級半徑／傷害（攻擊力倍率），並把燃燒傳給範圍內的敵人 */
export const WILDFIRE = { radius: [1.6, 2.0, 2.4], dmg: [0.3, 0.45, 0.6] } as const;

/** 施放者身上的法師燃燒參數：每層每秒傷害倍率（攻擊力×）、持續秒數、層數上限 */
export function mageBurnStats(h: Pick<Hero, 'talents'>): { ratio: number; duration: number; maxStacks: number } {
  return {
    ratio: MAGE_BURN.atkRatio * (1 + 0.1 * tl(h, MAGE_BASIC, 'deepBurn')),
    duration: MAGE_BURN.duration + 0.6 * tl(h, MAGE_BASIC, 'longBurn'),
    maxStacks: 1 + tl(h, MAGE_BASIC, 'burnStack'),
  };
}

/** 火球命中會不會點燃（main＝主目標；濺射到的要「濺射點燃」） */
export function fireballIgnites(h: Pick<Hero, 'talents'>, main: boolean): boolean {
  if (tl(h, MAGE_BASIC, 'ignite') <= 0) return false;
  return main || tl(h, MAGE_BASIC, 'splashIgnite') > 0;
}

/** 火球濺射範圍倍率（爆裂：每級 +10%） */
export function fireballSplashMult(h: Pick<Hero, 'talents'>): number {
  return 1 + 0.1 * tl(h, MAGE_BASIC, 'burst');
}

/** 連珠火球：這一發要多射幾顆（每第 3 發，每級 +1 顆）；會推進計數器 */
export function chainBallExtra(h: Pick<Hero, 'talents' | 'talentCount'>): number {
  const lv = tl(h, MAGE_BASIC, 'chainBall');
  if (lv <= 0) return 0;
  const n = (h.talentCount.fireball = (h.talentCount.fireball ?? 0) + 1);
  return n % 3 === 0 ? lv : 0;
}

// ---------- 共用：各技能的增傷／暴擊（damageEnemy 每次命中呼叫） ----------

/** 天賦增傷（加在技能傷害加成上，0.1＝+10%） */
export function talentDmgBonus(h: Hero, skill: string, e: Enemy): number {
  void e; // 之後「打燃燒中的敵人」類節點會用到
  switch (skill) {
    case 'fireball': return 0.03 * tl(h, MAGE_BASIC, 'searing');
    default: return 0;
  }
}

/** 天賦暴擊率（加在詞條暴擊率上） */
export function talentCritBonus(h: Hero, skill: string, e: Enemy): number {
  void e;
  switch (skill) {
    case 'fireball': return 0.02 * tl(h, MAGE_BASIC, 'sharpFlame');
    default: return 0;
  }
}

/** 野火等級（燃燒中敵人死亡時爆炸） */
export function wildfireLevel(h: Pick<Hero, 'talents'>): number {
  return tl(h, MAGE_BASIC, 'wildfire');
}
