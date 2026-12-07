// 技能標籤：唯一來源（2026-12-06 使用者要求；對照表見 AI遊戲工作室/文件/技能標籤總表.md）。
// 裝備詞條、元素石、之後的天賦，能不能套用到某個技能「只看標籤」。
// - 基本標籤：SKILL_TAG_DEFS（每個技能固定有的）
// - 動態標籤：Hero.extraSkillTags（item＝裝備追加，例如之後的「技能質變」武器；talent＝天賦追加）
//   技能多出新形態時要同時加標籤，新形態的程式呼叫 areaMultFor／countExtraFor／summonExtraFor，加成就會自動套用。
// ⚠ 範圍／投射物／目標／次數／召喚物標籤會影響目前的裝備詞條，分配要和 2026-12-06 前的 SKILL_TAGS 一樣（不改平衡）。
import type { ExtraSkillTags, HeroKind, SkillTag } from '../types';
import { skillDisplayName } from './skill-names';

export type { SkillTag, ExtraSkillTags } from '../types';

/** 標籤分類：類型（法術／物理）、元素、形態、功能 */
export type SkillTagGroup = 'type' | 'element' | 'shape' | 'func';

/** 標籤的中文名與分類（顯示順序＝這裡的順序） */
export const TAG_INFO: Record<SkillTag, { name: string; group: SkillTagGroup }> = {
  spell: { name: '法術', group: 'type' },
  physical: { name: '物理', group: 'type' },
  fire: { name: '火', group: 'element' },
  holy: { name: '聖', group: 'element' },
  single: { name: '單體', group: 'shape' },
  area: { name: '範圍', group: 'shape' },
  projectile: { name: '投射物', group: 'shape' },
  target: { name: '目標', group: 'shape' },
  times: { name: '次數', group: 'shape' },
  wave: { name: '波數', group: 'shape' },
  duration: { name: '持續', group: 'shape' },
  summon: { name: '召喚物', group: 'shape' },
  heal: { name: '治療', group: 'func' },
  buff: { name: '增益', group: 'func' },
  passive: { name: '被動', group: 'func' },
};
const TAG_ORDER = Object.keys(TAG_INFO) as SkillTag[];

export interface SkillTagDef {
  hero: HeroKind;
  tags: SkillTag[];
  /** 「投射物／目標／次數 +1」的實際效果（有這三種標籤之一才寫） */
  countText?: string;
  /** 不是玩家看得到的技能（道具附帶的傷害），不列在詞條說明裡 */
  hidden?: boolean;
}

/** 每個技能的基本標籤。key＝規則層的技能代號（damageEnemy 的 skill，普攻也算） */
export const SKILL_TAG_DEFS: Record<string, SkillTagDef> = {
  // 火焰法師
  fireball: { hero: 'fireMage', tags: ['spell', 'fire', 'single', 'area'] },
  fireArrow: { hero: 'fireMage', tags: ['spell', 'fire', 'single', 'projectile'], countText: '多 1 支' },
  fireStorm: { hero: 'fireMage', tags: ['spell', 'fire', 'area', 'projectile', 'duration'], countText: '多 1 道龍捲風（追別的敵人）' },
  fireNova: { hero: 'fireMage', tags: ['spell', 'fire', 'area', 'wave'] },
  phoenix: { hero: 'fireMage', tags: ['spell', 'fire', 'summon', 'duration'] },
  // 火焰燃燒彈（道具）與它的燃燒地面：法術＋火（維持 2026-12-06 前的加成）
  fireBomb: { hero: 'fireMage', tags: ['spell', 'fire'], hidden: true },
  burnGround: { hero: 'fireMage', tags: ['spell', 'fire'], hidden: true },
  // 天賦（2026-12-07）：法師燃燒（點燃／引火／點火之環／焚燒吐息共用）、野火爆炸
  mageBurn: { hero: 'fireMage', tags: ['spell', 'fire', 'duration'], hidden: true },
  wildfire: { hero: 'fireMage', tags: ['spell', 'fire', 'area'], hidden: true },
  // 騎士團長
  slash: { hero: 'knightLeon', tags: ['physical', 'target'], countText: '多打 1 個目標' },
  taunt: { hero: 'knightLeon', tags: ['buff', 'duration'] },
  shieldThrow: { hero: 'knightLeon', tags: ['physical', 'projectile'], countText: '多丟 1 面盾（偏 20 度）' },
  shieldCharge: { hero: 'knightLeon', tags: ['physical', 'area'] },
  whirlwind: { hero: 'knightLeon', tags: ['physical', 'area', 'times', 'duration'], countText: '多轉 1 段' },
  // 弓箭手
  arrow: { hero: 'archer', tags: ['physical', 'single'] },
  eagleEye: { hero: 'archer', tags: ['passive'] },
  frenzy: { hero: 'archer', tags: ['buff', 'duration'] },
  tumble: { hero: 'archer', tags: ['physical', 'projectile'], countText: '多射 1 支箭' },
  deathArrow: { hero: 'archer', tags: ['physical', 'times', 'duration'], countText: '每支箭多追蹤 1 次' },
  // 祭司（治療技能掛「聖」但沒有傷害類型 → 元素傷害詞條不影響治療量）
  holyBolt: { hero: 'priest', tags: ['spell', 'holy', 'single'] },
  holyBeam: { hero: 'priest', tags: ['holy', 'heal', 'area'] },
  smite: { hero: 'priest', tags: ['spell', 'holy', 'area'] },
  healWind: { hero: 'priest', tags: ['holy', 'heal', 'times'], countText: '多跳 1 次' },
  sanctuary: { hero: 'priest', tags: ['holy', 'heal', 'buff', 'duration'] },
};

/** 介面用的技能代號 → 規則層代號（操作台的祭司普攻叫 priestBolt） */
const ALIAS: Record<string, string> = { priestBolt: 'holyBolt' };
function norm(skill: string): string {
  return ALIAS[skill] ?? skill;
}

const BASE_SETS: Record<string, Set<SkillTag>> = Object.fromEntries(
  Object.entries(SKILL_TAG_DEFS).map(([k, d]) => [k, new Set(d.tags)]),
);

/** 有動態標籤的對象（Hero，或角色介面用 computeStats 結果湊出來的物件） */
export interface TagHolder {
  extraSkillTags?: ExtraSkillTags;
}

/** 空的動態標籤（新英雄用） */
export function emptyExtraTags(): ExtraSkillTags {
  return { item: {}, talent: {} };
}

/** 技能的基本標籤 */
export function baseSkillTags(skill: string): SkillTag[] {
  return SKILL_TAG_DEFS[norm(skill)]?.tags ?? [];
}

/** 這個技能有沒有某標籤（基本 ∪ 裝備追加 ∪ 天賦追加）；戰鬥中每次命中都會呼叫，不配置新陣列 */
export function hasSkillTag(h: TagHolder | null | undefined, skill: string, tag: SkillTag): boolean {
  const k = norm(skill);
  if (BASE_SETS[k]?.has(tag)) return true;
  const ex = h?.extraSkillTags;
  if (!ex) return false;
  return !!(ex.item[k]?.includes(tag) || ex.talent[k]?.includes(tag));
}

export type TagFrom = 'base' | 'item' | 'talent';

/** 技能的全部標籤（依 TAG_INFO 排序，附來源；基本標籤優先，其次裝備、天賦） */
export function skillTagList(h: TagHolder | null | undefined, skill: string): { tag: SkillTag; from: TagFrom }[] {
  const k = norm(skill);
  const from = new Map<SkillTag, TagFrom>();
  for (const t of baseSkillTags(k)) from.set(t, 'base');
  for (const t of h?.extraSkillTags?.item[k] ?? []) if (!from.has(t)) from.set(t, 'item');
  for (const t of h?.extraSkillTags?.talent[k] ?? []) if (!from.has(t)) from.set(t, 'talent');
  return TAG_ORDER.filter((t) => from.has(t)).map((t) => ({ tag: t, from: from.get(t)! }));
}

/** 技能的全部標籤（基本 ∪ 額外） */
export function skillTags(h: TagHolder | null | undefined, skill: string): SkillTag[] {
  return skillTagList(h, skill).map((x) => x.tag);
}

/** 技能的元素（沒有回傳 null） */
export function skillElement(h: TagHolder | null | undefined, skill: string): 'fire' | 'holy' | null {
  if (hasSkillTag(h, skill, 'fire')) return 'fire';
  if (hasSkillTag(h, skill, 'holy')) return 'holy';
  return null;
}

// ── 加成入口：技能程式一律透過這些取倍率，不要直接讀 h.areaMult／h.projExtra／h.targetExtra／h.timesExtra／h.summonExtra ──

/** 「傷害範圍 +%」：有範圍標籤才套用 */
export function areaMultFor(h: TagHolder & { areaMult: number }, skill: string): number {
  return hasSkillTag(h, skill, 'area') ? h.areaMult : 1;
}
/** 「投射物／目標／次數 +N」：技能有哪個標籤就套用哪個（2026-12-07 數量拆三種） */
export function countExtraFor(h: TagHolder & { projExtra: number; targetExtra: number; timesExtra: number }, skill: string): number {
  return (hasSkillTag(h, skill, 'projectile') ? h.projExtra : 0)
    + (hasSkillTag(h, skill, 'target') ? h.targetExtra : 0)
    + (hasSkillTag(h, skill, 'times') ? h.timesExtra : 0);
}
/** 「召喚物 +N」：有召喚物標籤才套用 */
export function summonExtraFor(h: TagHolder & { summonExtra: number }, skill: string): number {
  return hasSkillTag(h, skill, 'summon') ? h.summonExtra : 0;
}

/** 技能傷害加成（物理／法術技能傷害＋元素傷害），回傳要加的比例（0.1＝+10%）。
 *  元素傷害只算有傷害類型（法術或物理）的技能，治療技能掛「聖」不吃元素傷害 */
export function skillDamageBonus(
  h: TagHolder & { physDmg: number; spellDmg: number; elemDmg: { fire: number; holy: number }; skillDmg?: number },
  skill: string,
): number {
  let bonus = 0;
  const phys = hasSkillTag(h, skill, 'physical');
  const spell = !phys && hasSkillTag(h, skill, 'spell');
  if (phys) bonus += h.physDmg;
  else if (spell) bonus += h.spellDmg;
  if (phys || spell) {
    const el = skillElement(h, skill);
    if (el) bonus += h.elemDmg[el];
    // 屬性點・靈巧「技能傷害 %」（2026-12-07，比照裝備詞條，普攻也吃；不分物理／法術）
    bonus += h.skillDmg ?? 0;
  }
  return bonus;
}

/** 元素石（每顆物理傷害 +5、燃燒／凍結）：只對物理技能有效 */
export function elementStoneApplies(h: TagHolder | null | undefined, skill: string): boolean {
  return hasSkillTag(h, skill, 'physical');
}

// ── 說明文字 ──

/** 有某標籤的技能（看基本標籤；heroes＝只列這些職業的） */
export function skillsWithTag(tag: SkillTag, heroes?: readonly HeroKind[]): string[] {
  return Object.keys(SKILL_TAG_DEFS).filter((k) => {
    const d = SKILL_TAG_DEFS[k];
    return !d.hidden && d.tags.includes(tag) && (!heroes || heroes.includes(d.hero));
  });
}

/** 「投射物／目標／次數 +1」在這個技能上的實際效果 */
export function countEffectText(skill: string): string | undefined {
  return SKILL_TAG_DEFS[norm(skill)]?.countText;
}

/** 詞條對哪些技能有效（文字）。key＝詞條代號；heroes＝裝備限定的職業（不填＝全部）；elem＝元素傷害詞條的元素 */
export function affixTargetsText(key: string, heroes?: readonly HeroKind[], elem?: 'fire' | 'holy'): string {
  const name = (k: string) => skillDisplayName(k);
  const list = (tags: SkillTag[], all = true) => Object.keys(SKILL_TAG_DEFS).filter((k) => {
    const d = SKILL_TAG_DEFS[k];
    if (d.hidden || (heroes && !heroes.includes(d.hero))) return false;
    return all ? tags.every((t) => d.tags.includes(t)) : tags.some((t) => d.tags.includes(t));
  });
  switch (key) {
    case 'area': return list(['area']).map(name).join('、');
    case 'skillCount': return list(['projectile']).map((k) => `${name(k)}：${countEffectText(k) ?? '+1'}`).join('；');
    case 'targetCount': return list(['target']).map((k) => `${name(k)}：${countEffectText(k) ?? '+1'}`).join('；');
    case 'timesCount': return list(['times']).map((k) => `${name(k)}：${countEffectText(k) ?? '+1'}`).join('；');
    case 'summon': return list(['summon']).map(name).join('、');
    case 'physDmg': return list(['physical']).map(name).join('、');
    case 'spellDmg': return list(['spell']).map(name).join('、');
    case 'elemDmg': return elem ? list([elem]).filter((k) => SKILL_TAG_DEFS[k].tags.some((t) => t === 'spell' || t === 'physical')).map(name).join('、') : '';
    default: return '';
  }
}

/** 標籤徽章 HTML（純字串，規則層不碰 DOM；介面直接塞進 innerHTML）。追加的標籤加 class from-item／from-talent */
export function skillTagBadges(h: TagHolder | null | undefined, skill: string): string {
  const list = skillTagList(h, skill);
  if (!list.length) return '';
  return `<span class="sk-tags">${list.map(({ tag, from }) => {
    const title = from === 'item' ? '裝備追加' : from === 'talent' ? '天賦追加' : '';
    return `<span class="sk-tag g-${TAG_INFO[tag].group}${from !== 'base' ? ` from-${from}` : ''}"${title ? ` title="${title}"` : ''}>${TAG_INFO[tag].name}</span>`;
  }).join('')}</span>`;
}
