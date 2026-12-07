// 難度效果（2026-12-07 使用者定案，開發指令「難度條」→「難度效果定案」）。
// 三排「普通／困難／地獄」各 10 格，串成連續 30 階（普通 1＝第 1 階、困難 1＝第 11 階、地獄 10＝第 30 階），
// 上一排 10 級的效果全部帶進下一排。所有難度數字集中在這裡，規則層與介面都從這裡讀。

export type DiffId = 'normal' | 'hard' | 'hell';
export const DIFF_ROWS: DiffId[] = ['normal', 'hard', 'hell'];
export const DIFF_ROW_NAMES: Record<DiffId, string> = { normal: '普通', hard: '困難', hell: '地獄' };
/** 每排幾格 */
export const DIFF_PER_ROW = 10;
export const DIFF_MAX_TIER = DIFF_ROWS.length * DIFF_PER_ROW;

export const DIFF = {
  /** 敵人素質（生命上限、攻擊、護甲、魔法防禦同一倍率，線性相加）：普通／困難每格 +10%、地獄每格 +20% */
  enemyStep: { normal: 0.1, hard: 0.1, hell: 0.2 } as Record<DiffId, number>,
  /** 英雄減益（物理防禦、魔法防禦、閃避、異常抗性、移動速度）：普通沒有、困難每格 1%、地獄每格 2% 接著算 */
  debuffStep: { normal: 0, hard: 0.01, hell: 0.02 } as Record<DiffId, number>,
  /** 獎勵（EXP、金幣、掉落數量）：普通 1＝100%，普通每格 +1/9（普通 10＝200%）；困難、地獄每格 +10% */
  rewardStep: { normal: 1 / 9, hard: 0.1, hell: 0.1 } as Record<DiffId, number>,
  /** 掉寶率（高品質出現機率 ×（1＋加成））：困難、地獄每格 +10%（困難 10＝+100%、地獄 10＝+200%） */
  lootQualityStep: { normal: 0, hard: 0.1, hell: 0.1 } as Record<DiffId, number>,
  /** 困難起掉落特殊材料（強化、合成用；系統未做，先只有旗標） */
  specialMaterialsFrom: 'hard' as DiffId,
  /** 環境傷害：只有地獄（細節討論中，先只有旗標） */
  envDamageFrom: 'hell' as DiffId,
};

export interface DiffEffects {
  /** 1～30 */
  tier: number;
  row: DiffId;
  /** 這排的第幾格 1～10 */
  lv: number;
  /** 敵人生命上限、攻擊、護甲、魔法防禦倍率 */
  enemyMult: number;
  /** 英雄減益比例（0.1＝原數值 ×0.9） */
  heroDebuff: number;
  expMult: number;
  goldMult: number;
  /** 掉落數量倍率（小數部分用機率多掉 1 件） */
  dropMult: number;
  /** 掉寶率加成：高品質（精良／稀有／傳說）權重 ×（1＋加成） */
  lootQualityBonus: number;
  /** 是否掉特殊材料（預留） */
  specialMaterials: boolean;
  /** 是否有環境傷害（預留，地獄） */
  envDamage: boolean;
}

/** 排＋格 → 1～30 階 */
export function diffTier(row: DiffId, lv: number): number {
  const r = Math.max(0, DIFF_ROWS.indexOf(row));
  const l = Math.max(1, Math.min(DIFF_PER_ROW, Math.round(lv) || 1));
  return r * DIFF_PER_ROW + l;
}

/** 1～30 階 → 排＋格 */
export function tierRow(tier: number): { row: DiffId; lv: number } {
  const t = clampTier(tier);
  return { row: DIFF_ROWS[Math.floor((t - 1) / DIFF_PER_ROW)], lv: ((t - 1) % DIFF_PER_ROW) + 1 };
}

export function clampTier(tier: number): number {
  return Math.max(1, Math.min(DIFF_MAX_TIER, Math.round(tier) || 1));
}

/** 從第 1 階累加到 tier，每一階加上該排的每格數值（普通 1 是起點，不加） */
function accumulate(tier: number, step: Record<DiffId, number>): number {
  let v = 0;
  for (let t = 2; t <= tier; t++) v += step[tierRow(t).row];
  return v;
}

/** 某一階的全部效果 */
export function diffEffects(tier = 1): DiffEffects {
  const t = clampTier(tier);
  const { row, lv } = tierRow(t);
  const rowIdx = DIFF_ROWS.indexOf(row);
  // 減益從困難 1 開始算 1 格（普通沒有），所以從第 1 階起每階都加該排的數值
  let debuff = 0;
  for (let i = 1; i <= t; i++) debuff += DIFF.debuffStep[tierRow(i).row];
  let lootQ = 0;
  for (let i = 1; i <= t; i++) lootQ += DIFF.lootQualityStep[tierRow(i).row];
  const reward = 1 + accumulate(t, DIFF.rewardStep);
  return {
    tier: t, row, lv,
    enemyMult: round4(1 + accumulate(t, DIFF.enemyStep)),
    heroDebuff: round4(debuff),
    expMult: round4(reward),
    goldMult: round4(reward),
    dropMult: round4(reward),
    lootQualityBonus: round4(lootQ),
    specialMaterials: rowIdx >= DIFF_ROWS.indexOf(DIFF.specialMaterialsFrom),
    envDamage: rowIdx >= DIFF_ROWS.indexOf(DIFF.envDamageFrom),
  };
}

/** 消掉浮點誤差（普通 1 一定是剛好 1 / 0，戰鬥數值和沒有難度時逐字相同） */
function round4(v: number): number {
  return Math.round(v * 10000) / 10000;
}

/** 文字 → 階數：'hard:3'、'困難3'、'13' 都可以；不認得就是普通 1 */
export function parseDiff(text: string | null | undefined): number {
  const s = (text ?? '').trim();
  if (!s) return 1;
  if (/^\d+$/.test(s)) return clampTier(Number(s));
  const m = /^([a-z一-鿿]+)\s*[:：]?\s*(\d+)$/i.exec(s);
  if (!m) return 1;
  const name = m[1].toLowerCase();
  const row = DIFF_ROWS.find((r) => r === name || DIFF_ROW_NAMES[r] === name);
  return row ? diffTier(row, Number(m[2])) : 1;
}

/** 顯示名稱：「困難 3」 */
export function diffLabel(tier: number): string {
  const { row, lv } = tierRow(tier);
  return `${DIFF_ROW_NAMES[row]} ${lv}`;
}

/** 介面摘要（出征頁、結算畫面用） */
export function diffSummary(tier: number): { enemy: string; debuff: string; reward: string; lootQ: string; extra: string[] } {
  const d = diffEffects(tier);
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const extra: string[] = [];
  if (d.specialMaterials) extra.push('掉落特殊材料（尚未開放）');
  if (d.envDamage) extra.push('環境傷害');
  return {
    enemy: `×${d.enemyMult.toFixed(1)}`,
    debuff: d.heroDebuff > 0 ? `−${pct(d.heroDebuff)}` : '無',
    reward: pct(d.expMult),
    lootQ: d.lootQualityBonus > 0 ? `+${pct(d.lootQualityBonus)}` : '無',
    extra,
  };
}
