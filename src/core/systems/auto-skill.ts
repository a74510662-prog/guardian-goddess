// 自動配點（2026-12-08 使用者要求）：升級拿到技能點時，系統依玩家的設定挑一個技能，
// 再由畫面層送 learnSkill 指令進規則層（這裡只負責「挑哪個」，不直接改英雄狀態）。
// 使用者原話：「做一個功能升級自動點技能，可以分配技能要點到幾等，過程中是平均分配還是優先度(1234)」
// 規則：學不了的（角色等級不夠、絕招還沒開放、已滿級或已到目標）就跳過，點數留著；之後能學時再自動補上。
import { HERO_SKILLS, SKILL_POINT_CAP, levelNeededFor, type SkillSlotDef } from '../data/heroes';
import { skillPointsSpent } from './leveling';
import type { Hero, HeroKind } from '../types';

/** 分配方式：平均（輪流加，等級低的先點）／優先度（第 1 順位點到目標，再點第 2 順位…） */
export type AutoSkillMode = 'even' | 'priority';

export interface AutoSkillConfig {
  /** 開關（預設關閉，主 Claude 暫定） */
  on: boolean;
  mode: AutoSkillMode;
  /** 技能代號 → 目標等級（點到幾級就停；0＝不自動點這個技能）。沒寫＝上限 */
  targets: Record<string, number>;
  /** 優先度順序：技能代號，第 1 個＝第 1 順位。沒寫到的技能排在最後（照技能欄順序） */
  order: string[];
}

/** 預設設定：關閉、平均分配、目標＝上限、優先度＝技能 1、2、3、絕招 */
export function defaultAutoSkill(kind: HeroKind): AutoSkillConfig {
  return { on: false, mode: 'even', targets: {}, order: HERO_SKILLS[kind].map((s) => s.key) };
}

/** 修正讀進來的設定（舊存檔、別的英雄的代號、亂填的數字） */
export function normalizeAutoSkill(kind: HeroKind, raw: unknown): AutoSkillConfig {
  const base = defaultAutoSkill(kind);
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<AutoSkillConfig>;
  const defs = HERO_SKILLS[kind];
  const targets: Record<string, number> = {};
  for (const d of defs) {
    const v = r.targets?.[d.key];
    if (typeof v === 'number' && Number.isFinite(v)) targets[d.key] = Math.max(0, Math.min(d.maxLevel, Math.round(v)));
  }
  const keys = defs.map((d) => d.key);
  const order = Array.isArray(r.order) ? [...new Set(r.order.filter((k): k is string => keys.includes(k as string)))] : [];
  for (const k of keys) if (!order.includes(k)) order.push(k);
  return { on: r.on === true, mode: r.mode === 'priority' ? 'priority' : 'even', targets, order };
}

/** 某技能的目標等級（沒設定＝上限；不會超過上限） */
export function autoTarget(cfg: AutoSkillConfig, def: SkillSlotDef): number {
  const t = cfg.targets[def.key];
  return t === undefined ? def.maxLevel : Math.max(0, Math.min(def.maxLevel, t));
}

/** 現在能不能花 1 點升這個技能（跟 leveling.ts learnSkill 的檢查一致，另外加上目標等級） */
function canAutoLearn(h: Pick<Hero, 'level' | 'skillLevels'>, def: SkillSlotDef, target: number): boolean {
  const lv = h.skillLevels[def.key] ?? 0;
  return lv < target && lv < def.maxLevel && h.level >= levelNeededFor(def, lv);
}

/**
 * 挑下一個要自動升級的技能；沒有點數、沒開、或全部學不了就回傳 null（點數留著）。
 * - 平均：能學的技能裡挑目前等級最低的；一樣低就照優先度順序
 * - 優先度：照順序找第一個還沒到目標、而且現在學得了的（學不了就先跳過、給下一個順位）
 */
export function pickAutoSkill(h: Pick<Hero, 'kind' | 'level' | 'skillLevels' | 'skillPoints'>, cfg: AutoSkillConfig): string | null {
  if (!cfg.on || h.skillPoints <= 0) return null;
  // 2026-12-08 使用者：「自動分配也要限制只能配36點」——已配滿技能點總上限就不再自動加（跟手動配點同一個上限）
  if (skillPointsSpent(h) >= SKILL_POINT_CAP) return null;
  const defs = HERO_SKILLS[h.kind];
  const ordered = cfg.order.map((k) => defs.find((d) => d.key === k)).filter((d): d is SkillSlotDef => !!d);
  const ok = ordered.filter((d) => canAutoLearn(h, d, autoTarget(cfg, d)));
  if (ok.length === 0) return null;
  if (cfg.mode === 'priority') return ok[0].key;
  let best = ok[0];
  for (const d of ok) if ((h.skillLevels[d.key] ?? 0) < (h.skillLevels[best.key] ?? 0)) best = d;
  return best.key;
}
