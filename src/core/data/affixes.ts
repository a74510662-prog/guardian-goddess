// 裝備品質與詞條（2026-12-06 使用者定「掉落四層判定」第 4 層＋詞條；見開發指令 七之六）。
// - 品質：普通／精良／稀有／傳說，只決定詞條條數 0／1／2／3（基礎數值不乘倍率）
// - 詞條：有出現權重、部位限制、物理系／法術系限定；同件不重複；傷害範圍、技能數量限稀有以上
// - 詞條階：1～4 階（數值 ×1／1.5／2／3），階數不超過裝備品質（精良最高 2 階、稀有 3 階、傳說 4 階）
// - 掉寶率（方案 A，暫定）：最低階權重固定，其他階 ×(1 + 0.1 × 掉寶增益層數)；品質與詞條階都用這條
// ⚠ 各詞條的「基準值」規格未定，下表 base 是位元 2026-12-06 自訂的暫定值，之後用模擬／實玩再調
import type { AffixKey, AffixRoll, HeroKind, ItemId, ItemStack, Quality } from '../types';
import { ITEMS } from './items';

/** 品質名稱與顏色（2026-12-06 使用者第二輪：白、藍、金、橘） */
export const QUALITY_NAMES = ['普通', '精良', '稀有', '傳說'] as const;
export const QUALITY_COLORS = ['#e8e8e8', '#4aa8ff', '#ffd84a', '#ff8a1e'] as const;
/** 沒過關的買回價倍率（2026-12-06 使用者：品質要影響價格、傳說要高價買回；賣價不受品質影響）。
 *  買回價＝市價 × 2 × 這個倍率（暫定 普通 1／精良 3／稀有 10／傳說 50） */
export const QUALITY_BUYBACK_MULT = [1, 3, 10, 50];
/** 品質基礎權重（暫定 70／22／7／1） */
export const QUALITY_WEIGHTS = [70, 22, 7, 1];
/** 品質 → 詞條條數（使用者定） */
export const AFFIX_COUNT = [0, 1, 2, 3];
/** 詞條階基礎權重（暫定 60／28／10／2）與數值倍率 */
export const TIER_WEIGHTS = [60, 28, 10, 2];
export const TIER_MULT = [1, 1.5, 2, 3];

/** 物理職業與法術職業（物理系／法術系詞條只出在對應職業的武器） */
export const PHYSICAL_HEROES: HeroKind[] = ['knightLeon', 'archer'];
export const SPELL_HEROES: HeroKind[] = ['fireMage', 'priest'];

/** 各職業的元素（元素傷害詞條跟角色） */
export const HERO_ELEMENT: Partial<Record<HeroKind, { key: 'fire' | 'holy'; name: string }>> = {
  fireMage: { key: 'fire', name: '火焰' },
  priest: { key: 'holy', name: '聖光' },
};

/** 技能標籤（2026-12-06 使用者第二輪：詞條不綁職業，看技能有沒有對應標籤）
 *  - count：「技能數量 +1」有效（count 寫 +1 的實際效果）
 *  - area：「傷害範圍 +%」有效
 *  - summon：「召喚物 +1」有效（一次多召喚 1 隻，可超過原本的數量上限） */
export interface SkillTag { count?: string; area?: boolean; summon?: boolean }
export const SKILL_TAGS: Record<string, SkillTag> = {
  // 火焰法師
  fireball: { area: true },
  fireArrow: { count: '多 1 支' },
  fireStorm: { count: '多 1 道龍捲風（追別的敵人）', area: true },
  fireNova: { area: true },
  phoenix: { summon: true },
  // 騎士團長
  slash: { count: '多打 1 個目標' },
  shieldThrow: { count: '多丟 1 面盾（偏 20 度）' },
  shieldCharge: { area: true },
  whirlwind: { count: '多轉 1 段', area: true },
  // 攻箭手
  tumble: { count: '多射 1 支箭' },
  deathArrow: { count: '每支箭多追蹤 1 次' },
  // 祭司
  smite: { area: true },
  holyBeam: { area: true },
  healWind: { count: '多跳 1 次' },
};

/** 有某個標籤的技能（顯示用） */
export function skillsWithTag(tag: keyof SkillTag): string[] {
  return Object.keys(SKILL_TAGS).filter((k) => SKILL_TAGS[k][tag]);
}

type Part = 'weapon' | 'armor' | 'accessory';

interface AffixDef {
  name: string;
  weight: number;
  parts: Part[];
  /** 1 階的數值（暫定；位元自訂） */
  base: number;
  /** 顯示成百分比 */
  pct?: boolean;
  /** 只出在物理／法術職業的武器 */
  only?: 'physical' | 'spell';
  /** 稀有以上才會出 */
  rareUp?: boolean;
  /** 技能類（數量／範圍／召喚物）：同一件裝備只會出其中 1 條（2026-12-06 使用者：數量跟範圍擇一） */
  skillGroup?: boolean;
}

export const AFFIXES: Record<AffixKey, AffixDef> = {
  atkPct: { name: '攻擊力', weight: 100, parts: ['weapon', 'accessory'], base: 0.04, pct: true },
  armor: { name: '護甲', weight: 100, parts: ['armor'], base: 4 },
  maxHp: { name: '生命上限', weight: 100, parts: ['armor', 'accessory'], base: 30 },
  regen: { name: '每秒回血', weight: 60, parts: ['armor', 'accessory'], base: 1 },
  speedPct: { name: '移動速度', weight: 40, parts: ['accessory'], base: 0.04, pct: true },
  cdr: { name: '技能冷卻縮短', weight: 40, parts: ['weapon', 'accessory'], base: 0.03, pct: true },
  crit: { name: '暴擊率', weight: 50, parts: ['weapon', 'accessory'], base: 0.03, pct: true },
  atkSpeed: { name: '普攻攻速', weight: 60, parts: ['weapon'], base: 0.06, pct: true, only: 'physical' },
  physDmg: { name: '物理技能傷害', weight: 60, parts: ['weapon'], base: 0.06, pct: true, only: 'physical' },
  spellDmg: { name: '法術技能傷害', weight: 60, parts: ['weapon'], base: 0.06, pct: true, only: 'spell' },
  elemDmg: { name: '元素傷害', weight: 40, parts: ['weapon'], base: 0.05, pct: true, only: 'spell' },
  area: { name: '傷害範圍', weight: 20, parts: ['weapon', 'accessory'], base: 0.08, pct: true, rareUp: true, skillGroup: true },
  skillCount: { name: '技能數量', weight: 8, parts: ['weapon'], base: 1, rareUp: true, skillGroup: true },
  // 2026-12-06 使用者第二輪新增：召喚物 +1（比照技能數量：權重 8、武器、稀有以上、和數量／範圍擇一；暫定）
  summon: { name: '召喚物', weight: 8, parts: ['weapon'], base: 1, rareUp: true, skillGroup: true },
};

function partOf(id: ItemId): Part | null {
  const def = ITEMS[id];
  if (!def) return null;
  if (def.slot === 'weapon') return 'weapon';
  if (def.shop === 'armor') return 'armor';
  if (def.shop === 'accessory') return 'accessory';
  return null;
}

/** 依權重抽一個索引 */
function pickWeighted(rnd: () => number, w: number[]): number {
  const total = w.reduce((a, b) => a + b, 0);
  let r = rnd() * total;
  for (let i = 0; i < w.length; i++) {
    r -= w[i];
    if (r <= 0 && w[i] > 0) return i;
  }
  for (let i = w.length - 1; i >= 0; i--) if (w[i] > 0) return i;
  return 0;
}

/** 方案 A：第 0 項權重固定，其他項 ×(1 + M)；M＝0.1 × 掉寶增益層數（lootBonus 本身就是 0.1 × 層數） */
export function boostWeights(base: number[], lootBonus: number): number[] {
  const m = Math.max(0, lootBonus);
  return base.map((w, i) => (i === 0 ? w : w * (1 + m)));
}

/** 第 4 層：抽品質 */
export function rollQuality(rnd: () => number, lootBonus: number): Quality {
  return pickWeighted(rnd, boostWeights(QUALITY_WEIGHTS, lootBonus)) as Quality;
}

/** 依品質抽詞條（不重複；權重只在該部位可出現的詞條之間比較；技能類只出 1 條） */
export function rollAffixes(rnd: () => number, id: ItemId, quality: Quality, lootBonus: number, killer: HeroKind): AffixRoll[] {
  void killer;
  const n = AFFIX_COUNT[quality] ?? 0;
  const part = partOf(id);
  if (!n || !part) return [];
  const def = ITEMS[id];
  const owner = def.heroes?.[0];
  const cls = owner ? (PHYSICAL_HEROES.includes(owner) ? 'physical' : SPELL_HEROES.includes(owner) ? 'spell' : null) : null;
  const pool = (Object.keys(AFFIXES) as AffixKey[]).filter((k) => {
    const a = AFFIXES[k];
    if (!a.parts.includes(part)) return false;
    if (a.only && a.only !== cls) return false;
    if (a.rareUp && quality < 2) return false;
    if (k === 'elemDmg' && !(owner && HERO_ELEMENT[owner])) return false;
    return true;
  });
  const out: AffixRoll[] = [];
  const maxTier = quality + 1; // 精良 2、稀有 3、傳說 4
  const tierW = boostWeights(TIER_WEIGHTS, lootBonus).slice(0, maxTier);
  for (let i = 0; i < n && pool.length; i++) {
    const k = pool.splice(pickWeighted(rnd, pool.map((x) => AFFIXES[x].weight)), 1)[0];
    const roll: AffixRoll = { k, t: (pickWeighted(rnd, tierW) + 1) as AffixRoll['t'] };
    // 技能類擇一：抽到一條後，其他技能類就拿掉
    if (AFFIXES[k].skillGroup) for (let j = pool.length - 1; j >= 0; j--) if (AFFIXES[pool[j]].skillGroup) pool.splice(j, 1);
    if (k === 'elemDmg') roll.elem = HERO_ELEMENT[owner!]!.key;
    out.push(roll);
  }
  return out;
}

/** 一條詞條的數值（技能數量、召喚物固定 +1，不隨階數變） */
export function affixValue(a: AffixRoll): number {
  const d = AFFIXES[a.k];
  if (!d) return 0;
  if (a.k === 'skillCount' || a.k === 'summon') return 1;
  return d.base * (TIER_MULT[a.t - 1] ?? 1);
}

const pctText = (v: number) => {
  const p = Math.round(v * 1000) / 10;
  return `${p}%`;
};

/** 詞條的一行說明，例：「攻擊力 +6%（2 階）」 */
export function describeAffix(a: AffixRoll): string {
  const d = AFFIXES[a.k];
  if (!d) return '';
  const v = affixValue(a);
  if (a.k === 'skillCount') return '技能數量 +1（有「數量」標籤的技能）';
  if (a.k === 'summon') return '召喚物 +1（一次多召喚 1 隻）';
  const name = a.k === 'elemDmg' ? `${a.elem === 'holy' ? '聖光' : '火焰'}傷害` : d.name;
  const num = d.pct ? pctText(v) : String(Math.round(v * 10) / 10);
  const sign = a.k === 'cdr' ? '-' : '+';
  return `${name} ${sign}${num}（${a.t} 階）`;
}

/** 物品的品質（沒寫＝普通，舊存檔與商人買的都是普通） */
export function qualityOf(st: Pick<ItemStack, 'q'> | null | undefined): Quality {
  const q = st?.q ?? 0;
  return (q >= 0 && q <= 3 ? q : 0) as Quality;
}

/** 物品名稱（附品質，普通不加） */
export function stackName(st: ItemStack): string {
  const def = ITEMS[st.id];
  const q = qualityOf(st);
  return `${def?.name ?? st.id}${q > 0 ? `（${QUALITY_NAMES[q]}）` : ''}`;
}

/** 讀存檔時清理詞條：只留認得的詞條、合法階數，條數不超過品質 */
export function sanitizeAffixes(q: unknown, raw: unknown): { q?: Quality; affixes?: AffixRoll[] } {
  const qn = Math.floor(Number(q) || 0);
  if (qn <= 0 || qn > 3) return {};
  const out: AffixRoll[] = [];
  if (Array.isArray(raw)) {
    for (const r of raw) {
      if (!r || typeof r !== 'object' || !((r as AffixRoll).k in AFFIXES)) continue;
      const t = Math.max(1, Math.min(qn + 1, Math.floor(Number((r as AffixRoll).t) || 1))) as AffixRoll['t'];
      const a: AffixRoll = { k: (r as AffixRoll).k, t };
      if ((r as AffixRoll).elem === 'fire' || (r as AffixRoll).elem === 'holy') a.elem = (r as AffixRoll).elem;
      if (out.some((x) => x.k === a.k || (AFFIXES[x.k].skillGroup && AFFIXES[a.k].skillGroup))) continue;
      out.push(a);
      if (out.length >= AFFIX_COUNT[qn]) break;
    }
  }
  return { q: qn as Quality, affixes: out };
}
