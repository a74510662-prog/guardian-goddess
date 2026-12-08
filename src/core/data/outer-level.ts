// 遊戲外等級（場外等級）與轉生（2026-12-08 實作；規格：開發指令七之四「遊戲外等級」「轉生」「天賦」）。
// 規則層：不可 import three 或 DOM。數字集中在這裡，之後改數字改這個檔。
import { TALENT_POINT_CAP } from './talents';

/** 場外等級上限 */
export const OUTER_MAX_LEVEL = 50;
/**
 * 經驗單位：存檔與畫面都用「顯示單位」＝實際帶回比例 ×100（規格：畫面顯示放大 100 倍）。
 * 升級需要的 100＋6×等級 也是顯示單位（1→50 共 12,250；20 波每場勝利約 +1180，見開發指令七之三之一第 7 點）。
 */
export const OUTER_EXP_DISPLAY_SCALE = 100;
/** 帶回關卡內經驗的比例：打贏 0.13%、打輸 0.001%（關卡內經驗已含難度 EXP 倍率與天賦經驗加成）。
 *  2026-12-08 使用者：第 1 章改 20 波，打贏的換算 0.1% → 0.13%（維持 1→50 級約 5 小時）；打輸沒有改 */
export const OUTER_EXP_RATE = { win: 0.0013, lose: 0.00001 };
/** 每次轉生給的永久天賦點數 */
export const REBIRTH_TALENT_POINTS = 5;

/** 從 level 升到下一級要的場外經驗（顯示單位） */
export function outerExpToNext(level: number): number {
  return 100 + 6 * level;
}

/** 一場帶回多少場外經驗（顯示單位；保留到小數第 2 位，打輸時常常不到 1） */
export function outerExpGain(inGameExp: number, victory: boolean): number {
  const v = Math.max(0, inGameExp) * (victory ? OUTER_EXP_RATE.win : OUTER_EXP_RATE.lose) * OUTER_EXP_DISPLAY_SCALE;
  return Math.round(v * 100) / 100;
}

export interface OuterProgress {
  /** 場外等級 1～50 */
  lv: number;
  /** 目前這一級累積的經驗（顯示單位） */
  exp: number;
}

/**
 * 加經驗並升級。暫定：滿 50 級後多的經驗不保留（exp 固定 0，畫面顯示「可轉生」）。
 * 回傳新的進度與升了幾級。
 */
export function addOuterExp(p: OuterProgress, gain: number): { next: OuterProgress; levels: number } {
  let lv = p.lv;
  let exp = p.exp + Math.max(0, gain);
  let levels = 0;
  while (lv < OUTER_MAX_LEVEL && exp >= outerExpToNext(lv)) {
    exp -= outerExpToNext(lv);
    lv += 1;
    levels += 1;
  }
  if (lv >= OUTER_MAX_LEVEL) exp = 0;
  return { next: { lv, exp: Math.round(exp * 100) / 100 }, levels };
}

/** 存檔清理：等級夾在 1～50、經驗夾在 0～升級所需 */
export function sanitizeOuter(v: unknown): OuterProgress {
  const r = (v && typeof v === 'object' ? v : {}) as Partial<OuterProgress>;
  const lv = Math.max(1, Math.min(OUTER_MAX_LEVEL, Math.floor(Number(r.lv) || 1)));
  const raw = Math.max(0, Number(r.exp) || 0);
  const exp = lv >= OUTER_MAX_LEVEL ? 0 : Math.min(outerExpToNext(lv) - 0.01, Math.round(raw * 100) / 100);
  return { lv, exp };
}

/** 能不能轉生 */
export function canRebirth(p: OuterProgress): boolean {
  return p.lv >= OUTER_MAX_LEVEL;
}

/** 可用天賦點數（規格）：min(90, 場外等級＋5×轉生次數)；testBonus＝天賦頁測試按鈕加的點數（正式遊戲是 0） */
export function talentPointsFor(lv: number, rebirths: number, testBonus = 0): number {
  return Math.min(TALENT_POINT_CAP, lv + REBIRTH_TALENT_POINTS * rebirths + Math.max(0, testBonus));
}

/**
 * 轉生後天賦要不要全退（規格：第 18 轉起畢業不再重置）。
 * 判斷：轉生後回到 1 級時的永久點數 1＋5×次數 已達 90 ＝畢業，不重置。
 */
export function rebirthResetsTalents(newRebirths: number): boolean {
  return 1 + REBIRTH_TALENT_POINTS * newRebirths < TALENT_POINT_CAP;
}

/** 畢業（不再重置天賦）是第幾轉 */
export const TALENT_GRADUATE_REBIRTHS = (() => {
  let n = 0;
  while (rebirthResetsTalents(n)) n += 1;
  return n;
})();

/** 經驗顯示：整數直接顯示，有小數最多 1 位（打輸常常只有零點幾） */
export function fmtOuterExp(v: number): string {
  if (v >= 100 || Number.isInteger(v)) return Math.floor(v).toLocaleString('en-US');
  return String(Math.floor(v * 10) / 10);
}
