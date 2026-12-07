// 角色等級與技能配點：每一關從 1 級開始，打怪累積經驗升級，每升 1 級得 1 技能點。
// 角色等級沒有上限；技能有上限（一般 10、絕招 6），全部升滿後多的技能點繼續累積在 skillPoints。
import { HERO_SKILLS, expForLevel, levelNeededFor } from '../data/heroes';
import type { Hero, LearnSkillCommand } from '../types';
import type { Ctx } from './combat';
import { recomputeStats } from './trade';

/** 經驗夠了就升級（可能一次升好幾級） */
export function checkLevelUp(ctx: Ctx, h: Hero): void {
  let up = false;
  while (h.exp >= expForLevel(h.level + 1)) {
    h.level += 1;
    h.skillPoints += 1;
    up = true;
    ctx.events.push({ type: 'levelUp', time: ctx.s.time, heroId: h.id, level: h.level });
  }
  // 生命上限提高的部分會直接補血（recomputeStats 處理）
  if (up) recomputeStats(ctx, h);
}

/** 花 1 技能點升級某個技能；回傳錯誤訊息（成功回傳 null） */
export function learnSkill(h: Hero, c: LearnSkillCommand): string | null {
  const def = HERO_SKILLS[h.kind].find((s) => s.key === c.skill);
  if (!def) return '這位英雄沒有這個技能';
  if (h.skillPoints <= 0) return '沒有技能點';
  const lv = h.skillLevels[c.skill] ?? 0;
  if (lv >= def.maxLevel) return '已滿級';
  const need = levelNeededFor(def, lv);
  if (h.level < need) return `角色 ${need} 級才能${lv > 0 ? '升級' : '學'}`;
  h.skillLevels[c.skill] = lv + 1;
  h.skillPoints -= 1;
  return null;
}
