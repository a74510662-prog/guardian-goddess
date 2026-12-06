// 結算統計的小工具（2026-12-06）：生命恢復。只記實際回到的量（呼叫端先扣掉溢出）。
import type { Hero } from '../types';

/** 記一筆生命恢復：target 收到 amount，來源 key（spring／potion／regen／祭司技能代號） */
export function recordHeal(target: Hero, key: string, amount: number): void {
  if (amount <= 0) return;
  target.stats.heal[key] = (target.stats.heal[key] ?? 0) + amount;
}

/** 記一筆祭司的治療輸出：to＝'self'／'ally'／'goddess' */
export function recordHealDone(caster: Hero, skill: string, to: 'self' | 'ally' | 'goddess', amount: number): void {
  if (amount <= 0) return;
  const t = (caster.stats.healDone[skill] ??= { self: 0, ally: 0, goddess: 0 });
  t[to] += amount;
}
