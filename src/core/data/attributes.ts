// 六項屬性點（2026-12-07 使用者定項目與效果；每點數值是主 Claude 暫定，之後改數字就改這個檔）。
// 規格：AI遊戲工作室/文件/開發指令.md 七之四「屬性點」。
// 來源：轉生素質藥水（每次轉生 +3 點、自選、不能重置）；轉生還沒實作，先用裝備頁的測試按鈕加點。
// 0 點時所有衍生值都是 0（或不改變），遊戲平衡和沒有屬性系統時完全一樣。
import { hasSkillTag, type TagHolder } from './skill-tags';

export type AttrKey = 'str' | 'agi' | 'vit' | 'int' | 'dex' | 'luk';
export type Attrs = Record<AttrKey, number>;

/** 顯示順序 */
export const ATTR_KEYS: AttrKey[] = ['str', 'agi', 'vit', 'int', 'dex', 'luk'];

/** 每點效果（暫定）。比例一律用小數：0.005＝0.5% */
export const ATTR_PER_POINT = {
  /** 力量：物理攻擊 +2（只加在物理類型的傷害）、物理技能傷害 +0.5% */
  str: { physAtk: 2, physDmg: 0.005 },
  /** 敏捷：攻擊速度 +0.8%、閃避率 +0.2%、技能冷卻 −0.15% */
  agi: { atkSpeed: 0.008, dodge: 0.002, cdr: 0.0015 },
  /** 體質：生命上限 +15、護甲（物理防禦）+0.3、異常抗性 +0.3% */
  vit: { maxHp: 15, armor: 0.3, statusResist: 0.003 },
  /** 智力：法術攻擊 +2（法術類型的傷害；治療暫時也吃）、魔法防禦 +0.3、異常抗性 +0.2% */
  int: { spellAtk: 2, mdef: 0.3, statusResist: 0.002 },
  /** 靈巧：遠程物理攻擊 +2、技能傷害 +0.3%（普攻也吃）、技能冷卻 −0.15% */
  dex: { rangedAtk: 2, skillDmg: 0.003, cdr: 0.0015 },
  /** 幸運：暴擊率 +0.3%、完全迴避率 +0.1%、特殊效果觸發機率 +0.5%（相對加成，乘在原本的機率上） */
  luk: { crit: 0.003, evade: 0.001, procBonus: 0.005 },
} as const;

/** 衍生值上限（暫定）。冷卻縮減沿用裝備的總上限 50%（items.ts computeStats），暴擊加成沿用 80% */
export const ATTR_CAPS = { dodge: 0.4, evade: 0.15, statusResist: 0.5 };

/** 每個屬性最多幾點、六項合計最多幾點、每次轉生給幾點（沿用規格） */
export const ATTR_MAX_EACH = 60;
export const ATTR_MAX_TOTAL = 120;
export const ATTR_PER_REBIRTH = 3;

export const ATTR_INFO: Record<AttrKey, { abbr: string; name: string; desc: string }> = {
  str: { abbr: 'STR', name: '力量', desc: '提升物理攻擊力、物理技能傷害' },
  agi: { abbr: 'AGI', name: '敏捷', desc: '提升攻擊速度、閃避率，減少技能冷卻時間' },
  vit: { abbr: 'VIT', name: '體質', desc: '提升生命上限、物理防禦力（護甲）、部分異常狀態抗性' },
  int: { abbr: 'INT', name: '智力', desc: '提升法術攻擊力（含治療量）、魔法防禦力、部分異常狀態抗性' },
  dex: { abbr: 'DEX', name: '靈巧', desc: '提升遠程物理攻擊力、技能傷害，減少技能冷卻時間' },
  luk: { abbr: 'LUK', name: '幸運', desc: '提升暴擊率、完全迴避率、部分特殊效果觸發機率' },
};

/**
 * 吃「遠程物理攻擊」（DEX）的技能：物理類型且是遠程／投射物的傷害（暫定：弓箭手全部、騎士飛盾投擲）。
 * 新增遠程物理技能時要加進來。
 */
export const RANGED_PHYSICAL_SKILLS: readonly string[] = ['arrow', 'tumble', 'deathArrow', 'shieldThrow'];

export function emptyAttrs(): Attrs {
  return { str: 0, agi: 0, vit: 0, int: 0, dex: 0, luk: 0 };
}

export function attrTotal(a: Attrs): number {
  return ATTR_KEYS.reduce((s, k) => s + a[k], 0);
}

/** 能不能再加 1 點；不行回傳原因 */
export function attrAddBlock(a: Attrs, k: AttrKey, free: number): string {
  if (free <= 0) return '沒有可分配的屬性點';
  if (a[k] >= ATTR_MAX_EACH) return `每個屬性最多 ${ATTR_MAX_EACH} 點`;
  if (attrTotal(a) >= ATTR_MAX_TOTAL) return `六項合計最多 ${ATTR_MAX_TOTAL} 點`;
  return '';
}

/** 存檔清理：非數字、負數、超過上限都修正；合計超過上限時從後面的屬性扣 */
export function sanitizeAttrs(v: unknown): Attrs {
  const out = emptyAttrs();
  if (!v || typeof v !== 'object') return out;
  let left = ATTR_MAX_TOTAL;
  for (const k of ATTR_KEYS) {
    const n = Math.max(0, Math.min(ATTR_MAX_EACH, Math.floor(Number((v as Record<string, unknown>)[k]) || 0)));
    out[k] = Math.min(n, left);
    left -= out[k];
  }
  return out;
}

/** 屬性點換算出來的數值（未乘攻擊力 % 與祝福／狂怒倍率） */
export interface AttrDerived {
  physAtk: number;
  spellAtk: number;
  rangedAtk: number;
  physDmg: number;
  skillDmg: number;
  atkSpeed: number;
  cdr: number;
  dodge: number;
  evade: number;
  statusResist: number;
  mdef: number;
  maxHp: number;
  armor: number;
  crit: number;
  procBonus: number;
}

export function deriveAttrs(a: Attrs | undefined): AttrDerived {
  const P = ATTR_PER_POINT;
  const x = a ?? emptyAttrs();
  return {
    physAtk: x.str * P.str.physAtk,
    spellAtk: x.int * P.int.spellAtk,
    rangedAtk: x.dex * P.dex.rangedAtk,
    physDmg: x.str * P.str.physDmg,
    skillDmg: x.dex * P.dex.skillDmg,
    atkSpeed: x.agi * P.agi.atkSpeed,
    cdr: x.agi * P.agi.cdr + x.dex * P.dex.cdr,
    dodge: Math.min(ATTR_CAPS.dodge, x.agi * P.agi.dodge),
    evade: Math.min(ATTR_CAPS.evade, x.luk * P.luk.evade),
    statusResist: Math.min(ATTR_CAPS.statusResist, x.vit * P.vit.statusResist + x.int * P.int.statusResist),
    mdef: x.int * P.int.mdef,
    maxHp: x.vit * P.vit.maxHp,
    armor: x.vit * P.vit.armor,
    crit: x.luk * P.luk.crit,
    procBonus: x.luk * P.luk.procBonus,
  };
}

/** 依傷害類型取有效攻擊力需要的欄位（Hero 或 computeStats 結果都有） */
export interface TypedAtk extends TagHolder {
  atk: number;
  physAtk: number;
  spellAtk: number;
  rangedAtk: number;
}

/**
 * 依技能的傷害類型取有效攻擊力（2026-12-07）：
 * - 物理（physical 標籤）：攻擊力＋力量加成；遠程物理（RANGED_PHYSICAL_SKILLS）再＋靈巧加成
 * - 法術（spell 標籤）：攻擊力＋智力加成
 * - 治療（heal 標籤、沒有傷害類型，例如祭司的聖光束、治癒之風）：**暫定**吃法術攻擊（智力）
 * - 其他（沒有標籤的，例如元素石燃燒）：基本攻擊力
 */
export function atkFor(h: TypedAtk, skill: string): number {
  if (hasSkillTag(h, skill, 'physical')) return h.atk + h.physAtk + (RANGED_PHYSICAL_SKILLS.includes(skill) ? h.rangedAtk : 0);
  if (hasSkillTag(h, skill, 'spell') || hasSkillTag(h, skill, 'heal')) return h.atk + h.spellAtk;
  return h.atk;
}

/**
 * 特殊效果觸發機率（幸運）：乘在英雄方「有機率觸發」的效果上（相對加成，最高 100%）。
 * 2026-12-07 使用者：天賦的機率效果（靈感、連續翻滾…）也吃。戰鬥裡用 systems/combat.ts 的 rollProc 擲骰。
 * 目前天賦效果還沒接進戰鬥，所以還沒有呼叫端（元素石燃燒／凍結是必定觸發，不算）。
 */
export function procChance(h: { procBonus: number }, base: number): number {
  return Math.min(1, base * (1 + h.procBonus));
}
