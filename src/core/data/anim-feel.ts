// 動作流暢度改良（2026-12-08 使用者：先拿火焰法師試做，看效果再推到全部角色）
// 規則層與畫面層共用這個開關；推到全部角色時把其他英雄加進 SMOOTH_ANIM_HEROES 即可
import type { HeroKind } from '../types';

/** 套用新版動作（步幅連動、交叉淡化、出招節奏＋頓格、轉身／起停步過渡、收招取消＋預輸入）的英雄 */
export const SMOOTH_ANIM_HEROES: ReadonlySet<HeroKind> = new Set<HeroKind>(['fireMage']);

export function smoothAnim(kind: HeroKind): boolean {
  return SMOOTH_ANIM_HEROES.has(kind);
}

/** 預輸入緩衝（秒）：出招中按下的技能先記住，招一結束後這段時間內還會接著放 */
export const INPUT_BUFFER_SEC = 0.2;
