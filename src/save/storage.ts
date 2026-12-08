// 進度存檔（localStorage）。所有讀寫都包 try/catch：
// 無痕模式、儲存空間滿、資料損毀時都不會讓遊戲當掉。
import { BAG_SIZE, INVENTORY_SIZE, ITEMS, STORAGE, sellPrice } from '../core/data/items';
import { addStackToBag } from '../core/systems/trade';
import { sanitizeAffixes } from '../core/data/affixes';
import { HEROES } from '../core/data/heroes';
import type { HeroKind, ItemStack } from '../core/types';
import { defaultHeroTalents, sanitizeHeroTalents, usedPoints, type HeroTalentState } from '../core/systems/talents';
import { normalizeAutoSkill, type AutoSkillConfig } from '../core/systems/auto-skill';
import { ATTR_MAX_TOTAL, ATTR_PER_REBIRTH, attrTotal, emptyAttrs, sanitizeAttrs, type Attrs } from '../core/data/attributes';
import {
  addOuterExp, canRebirth, outerExpGain, rebirthResetsTalents, sanitizeOuter, talentPointsFor, type OuterProgress,
} from '../core/data/outer-level';

/** 一位角色的屬性點（2026-12-07）：已分配的六項＋還沒分配的點數（來源：轉生素質藥水 2026-12-08 起；另有裝備頁測試按鈕） */
export interface HeroAttrState {
  alloc: Attrs;
  free: number;
}

const KEY = 'guardian-goddess-save';
/** 存檔版本：4＝2026-12-08 第 1 章改 20 波（舊 10 波的最佳紀錄清空，見 loadSave） */
const VERSION = 4;
/** 2026-12-08 使用者：第 1 章改 20 波，舊 10 波最佳紀錄不能比 → 讀到版本 4 以前的存檔時清掉第 1 章的紀錄（通關紀錄 clearedChapters 保留） */
const CH1_20_WAVES_VERSION = 4;

export interface Loadout {
  /** 裝備欄 6 格（道具、防具、武器共用） */
  items: (ItemStack | null)[];
}

export interface SaveData {
  version: number;
  /** 已通關的章節（1 = 人類） */
  clearedChapters: number[];
  /** 各章最高撐到第幾波 */
  bestWave: Record<number, number>;
  /**
   * 各地點×各難度的最佳紀錄（2026-12-08 使用者：每個難度分開記）：key＝「章:難度階數」（例如 '1:13'＝第 1 章困難 3），值＝撐到第幾波。
   * 舊存檔沒有這欄時，原本不分難度的 bestWave 歸到普通 1。bestWave 仍保留＝不分難度的最高（2026-12-08 起裝備頁改用 bestByDiff 分難度顯示）。
   */
  bestByDiff: Record<string, number>;
  plays: number;
  /** 帳號共用的金錢（每次結算後保留） */
  gold: number;
  /** 各英雄裝備欄上的武器與物品（每次結算後保留，擺著才生效） */
  loadouts: Partial<Record<HeroKind, Loadout>>;
  /** 倉庫：帳號共用，放著不生效（每次結算後保留）；依序排，第 p 頁＝索引 p×30 起的 30 格 */
  storage: ItemStack[];
  /** 倉庫頁數（2026-12-06 使用者：每頁 30 格，起始 1 頁、最多 10 頁；舊存檔＝1 頁） */
  storagePages: number;
  /** 各英雄選擇的外觀（純外觀） */
  skins: Partial<Record<HeroKind, string>>;
  /** 玩家自訂的角色名字（2026-12-04 使用者：初始都是職業名，角色介面可改名）；沒設就用職業名 */
  names: Partial<Record<HeroKind, string>>;
  /** 上次選擇的英雄 */
  hero: HeroKind;
  /** 各角色的天賦（可用點數、5 組方案：配點＋天賦格；2026-12-07 第一版，效果還沒接戰鬥） */
  talents: Partial<Record<HeroKind, HeroTalentState>>;
  /** 各角色的屬性點（2026-12-07；每個角色各自存、分配後不能重置） */
  attrs: Partial<Record<HeroKind, HeroAttrState>>;
  /** 各角色的轉生次數（2026-12-08 起由正式轉生增加；天賦頁另有測試用 ±1；副職專精天賦格第 2／3／4 格、突破看這個） */
  rebirths: Partial<Record<HeroKind, number>>;
  /** 各角色的場外等級與經驗（2026-12-08；舊存檔沒有＝1 級 0 經驗） */
  outer: Partial<Record<HeroKind, OuterProgress>>;
  /**
   * 各角色的自動配點設定（2026-12-08 使用者：改存進存檔、跟著角色走）。舊版存在 localStorage gg-auto-skill-<英雄>，
   * 第一次讀取時由 ui/auto-skill-panel.ts 搬進來並刪掉舊鍵。
   */
  autoSkill: Partial<Record<HeroKind, AutoSkillConfig>>;
}

/** 轉生次數上限：規格不設上限，這裡只是防止存檔被改壞（測試按鈕也用這個） */
export const REBIRTH_TEST_MAX = 9999;

/** 名字最多幾個字 */
export const NAME_MAX = 8;

/** 整理玩家輸入的名字：去掉 HTML 特殊符號、前後空白與換行，限制長度；空字串＝用回職業名 */
export function cleanName(raw: string): string {
  return Array.from(raw.replace(/[<>&"'`]/g, '').replace(/\s+/g, ' ').trim()).slice(0, NAME_MAX).join('');
}

function cleanNames(v: unknown): Partial<Record<HeroKind, string>> {
  const out: Partial<Record<HeroKind, string>> = {};
  if (!v || typeof v !== 'object') return out;
  for (const [k, n] of Object.entries(v as Record<string, unknown>)) {
    if (k in HEROES && typeof n === 'string' && cleanName(n)) out[k as HeroKind] = cleanName(n);
  }
  return out;
}

/** 角色顯示的名字：玩家自訂的，沒有就用職業名 */
export function heroName(save: SaveData, kind: HeroKind): string {
  return save.names[kind] || HEROES[kind].name;
}

function defaults(): SaveData {
  return { version: VERSION, clearedChapters: [], bestWave: {}, bestByDiff: {}, plays: 0, gold: 0, loadouts: {}, storage: [], storagePages: STORAGE.startPages, skins: {}, names: {}, hero: 'fireMage', talents: {}, attrs: {}, rebirths: {}, outer: {}, autoSkill: {} };
}

export function emptyLoadout(): Loadout {
  return { items: Array.from({ length: INVENTORY_SIZE }, () => null) };
}

/** 清理一格物品：不存在的 ID 回傳 null；保留品質與詞條（2026-12-06；舊存檔沒有＝普通） */
function cleanStack(it: unknown): ItemStack | null {
  const r = it as Partial<ItemStack> | null;
  if (!r || typeof r.id !== 'string' || !ITEMS[r.id]) return null;
  const max = ITEMS[r.id].maxCharges ?? 1;
  const out: ItemStack = { id: r.id, charges: Math.max(1, Math.min(max, Math.floor(Number(r.charges) || 1))) };
  const qa = sanitizeAffixes(r.q, r.affixes);
  if (qa.q) {
    out.q = qa.q;
    out.affixes = qa.affixes;
  }
  return out;
}

/** 清掉不存在的物品 ID、補齊格數，避免舊存檔或手動改壞的資料造成錯誤 */
function sanitizeLoadout(raw: unknown): Loadout {
  const out = emptyLoadout();
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Partial<Loadout>;
  if (Array.isArray(r.items)) {
    for (let i = 0; i < INVENTORY_SIZE; i++) {
      out.items[i] = cleanStack(r.items[i]);
    }
  }
  return out;
}

/** 倉庫總格數 */
export function storageCap(data: Pick<SaveData, 'storagePages'>): number {
  return data.storagePages * BAG_SIZE;
}

function cleanPages(v: unknown): number {
  const n = Math.floor(Number(v) || STORAGE.startPages);
  return Math.max(STORAGE.startPages, Math.min(STORAGE.maxPages, n));
}

function sanitizeStorage(raw: unknown, cap: number): ItemStack[] {
  if (!Array.isArray(raw)) return [];
  const out: ItemStack[] = [];
  for (const it of raw) {
    if (out.length >= cap) break;
    const st = cleanStack(it);
    if (st) out.push(st);
  }
  return out;
}

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    const data = JSON.parse(raw) as Partial<SaveData>;
    if (typeof data !== 'object' || data === null) return defaults();
    const loadouts: SaveData['loadouts'] = {};
    const storagePages = cleanPages(data.storagePages);
    const storage = sanitizeStorage(data.storage, storagePages * BAG_SIZE);
    if (data.loadouts && typeof data.loadouts === 'object') {
      for (const [k, v] of Object.entries(data.loadouts)) {
        const lo = sanitizeLoadout(v);
        // 舊版（v2）有獨立武器欄：搬進空的裝備欄，沒位置就放倉庫
        const oldWeapon = (v as { weapon?: unknown })?.weapon;
        if (typeof oldWeapon === 'string' && ITEMS[oldWeapon]) {
          const i = lo.items.findIndex((x) => x === null);
          if (i >= 0) lo.items[i] = { id: oldWeapon, charges: 1 };
          else if (storage.length < storagePages * BAG_SIZE) storage.push({ id: oldWeapon, charges: 1 });
        }
        loadouts[k as HeroKind] = lo;
      }
    }
    return {
      ...defaults(),
      ...data,
      clearedChapters: Array.isArray(data.clearedChapters) ? data.clearedChapters : [],
      ...cleanBest(data),
      gold: Math.max(0, Math.floor(Number(data.gold) || 0)),
      loadouts,
      storage,
      storagePages,
      skins: data.skins && typeof data.skins === 'object' ? data.skins : {},
      names: cleanNames(data.names),
      rebirths: cleanRebirths(data.rebirths),
      outer: cleanOuter(data.outer),
      talents: cleanTalents(data.talents, cleanRebirths(data.rebirths), cleanOuter(data.outer)),
      attrs: cleanAttrs(data.attrs),
      autoSkill: cleanAutoSkill(data.autoSkill),
      hero: data.hero && data.hero in HEROES ? data.hero : 'fireMage',
      version: VERSION,
    };
  } catch (err) {
    console.warn('讀取存檔失敗，使用新存檔', err);
    return defaults();
  }
}

function cleanAutoSkill(v: unknown): SaveData['autoSkill'] {
  const out: SaveData['autoSkill'] = {};
  if (!v || typeof v !== 'object') return out;
  for (const [k, c] of Object.entries(v as Record<string, unknown>)) {
    if (k in HEROES) out[k as HeroKind] = normalizeAutoSkill(k as HeroKind, c);
  }
  return out;
}

function cleanTalents(v: unknown, rebirths: SaveData['rebirths'], outer: SaveData['outer']): SaveData['talents'] {
  const out: SaveData['talents'] = {};
  if (!v || typeof v !== 'object') return out;
  for (const [k, t] of Object.entries(v as Record<string, unknown>)) {
    if (!(k in HEROES)) continue;
    const rb = rebirths[k as HeroKind] ?? 0;
    out[k as HeroKind] = sanitizeHeroTalents(t, k as HeroKind, rb, (bonus) => talentPointsFor(outer[k as HeroKind]?.lv ?? 1, rb, bonus));
  }
  return out;
}

/** 最佳紀錄＋舊版遷移：版本 4 以前（第 1 章還是 10 波）的第 1 章紀錄清空 */
function cleanBest(data: Partial<SaveData>): Pick<SaveData, 'bestWave' | 'bestByDiff'> {
  const bestWave: SaveData['bestWave'] = typeof data.bestWave === 'object' && data.bestWave ? { ...data.bestWave } : {};
  const bestByDiff = cleanBestByDiff(data.bestByDiff, data.bestWave);
  if ((Number(data.version) || 0) < CH1_20_WAVES_VERSION) {
    delete bestWave[1];
    for (const k of Object.keys(bestByDiff)) if (k.startsWith('1:')) delete bestByDiff[k];
  }
  return { bestWave, bestByDiff };
}

function cleanBestByDiff(v: unknown, oldBest: unknown): SaveData['bestByDiff'] {
  const out: SaveData['bestByDiff'] = {};
  if (v && typeof v === 'object') {
    for (const [k, n] of Object.entries(v as Record<string, unknown>)) {
      const w = Math.floor(Number(n) || 0);
      if (/^\d+:\d+$/.test(k) && w > 0) out[k] = w;
    }
    return out;
  }
  // 舊存檔：不分難度的紀錄歸到普通 1（第 1 階）
  if (oldBest && typeof oldBest === 'object') {
    for (const [c, n] of Object.entries(oldBest as Record<string, unknown>)) {
      const w = Math.floor(Number(n) || 0);
      if (/^\d+$/.test(c) && w > 0) out[bestKey(Number(c), 1)] = w;
    }
  }
  return out;
}

function bestKey(chapter: number, tier: number): string {
  return `${chapter}:${tier}`;
}

/** 某章某難度的最佳紀錄（撐到第幾波；沒有＝0） */
export function bestWaveAt(data: SaveData, chapter: number, tier: number): number {
  return data.bestByDiff[bestKey(chapter, tier)] ?? 0;
}

function cleanOuter(v: unknown): SaveData['outer'] {
  const out: SaveData['outer'] = {};
  if (!v || typeof v !== 'object') return out;
  for (const [k, o] of Object.entries(v as Record<string, unknown>)) {
    if (k in HEROES) out[k as HeroKind] = sanitizeOuter(o);
  }
  return out;
}

/** 某角色的場外等級與經驗（沒有資料＝1 級 0 經驗；回傳的物件可直接修改後 writeSave） */
export function getOuter(data: SaveData, hero: HeroKind): OuterProgress {
  return (data.outer[hero] ??= { lv: 1, exp: 0 });
}

/** 某角色目前可用的天賦點數：min(90, 場外等級＋5×轉生次數＋測試加點) */
export function talentPoints(data: SaveData, hero: HeroKind): number {
  return talentPointsFor(data.outer[hero]?.lv ?? 1, getRebirths(data, hero), data.talents[hero]?.points ?? 0);
}

/** 可用點數變少時（測試按鈕、轉生）：用掉的點數超過可用點數的方案，配點整組退回 */
export function clampTalentAllocs(data: SaveData, hero: HeroKind): void {
  const st = data.talents[hero];
  if (!st) return;
  const avail = talentPoints(data, hero);
  for (const p of st.presets) if (usedPoints(p.alloc, hero) > avail) p.alloc = {};
}

/** 結算時帶回場外經驗（顯示單位）；回傳帶回多少、升級前後 */
export interface OuterGainResult {
  gain: number;
  before: OuterProgress;
  after: OuterProgress;
  levels: number;
}

/** 轉生預覽／結果 */
export interface RebirthInfo {
  /** 轉生後的次數 */
  rebirths: number;
  /** 這次有沒有給素質藥水（六項合計已滿就不給，之後改給其他獎勵） */
  potion: boolean;
  /** 給了幾點屬性點（素質藥水） */
  attrPoints: number;
  /** 天賦有沒有全退（第 18 轉起畢業不退） */
  talentsReset: boolean;
  /** 轉生後可用天賦點數 */
  talentPointsAfter: number;
}

/** 素質藥水還能給幾點（已分配＋未分配 加起來不超過六項合計上限） */
function potionRoom(data: SaveData, hero: HeroKind): number {
  const a = data.attrs[hero];
  return a ? ATTR_MAX_TOTAL - attrTotal(a.alloc) - a.free : ATTR_MAX_TOTAL;
}

/** 轉生預覽（不改存檔）；不能轉生回傳 null */
export function rebirthPreview(data: SaveData, hero: HeroKind): RebirthInfo | null {
  if (!canRebirth(getOuterRO(data, hero))) return null;
  const rebirths = getRebirths(data, hero) + 1;
  const room = potionRoom(data, hero);
  const attrPoints = Math.min(ATTR_PER_REBIRTH, room);
  return {
    rebirths, potion: attrPoints > 0, attrPoints,
    talentsReset: rebirthResetsTalents(rebirths),
    talentPointsAfter: talentPointsFor(1, rebirths, data.talents[hero]?.points ?? 0),
  };
}

function getOuterRO(data: SaveData, hero: HeroKind): OuterProgress {
  return data.outer[hero] ?? { lv: 1, exp: 0 };
}

/**
 * 轉生（2026-12-08）：場外 50 級才能轉；等級回 1、經驗歸 0；轉生次數 +1；
 * 素質藥水 +3 屬性點（每屬性 60、六項合計 120 已滿就不給 → onPotionFull 接口，之後的其他獎勵接這裡）；
 * 永久天賦點數 +5（公式自動算）；天賦 5 組方案的配點全退（第 18 轉起畢業不退）。成功回傳結果，不能轉回傳 null。
 */
export function doRebirth(hero: HeroKind): RebirthInfo | null {
  const data = loadSave();
  const info = rebirthPreview(data, hero);
  if (!info) return null;
  data.outer[hero] = { lv: 1, exp: 0 };
  data.rebirths[hero] = info.rebirths;
  if (info.potion) getAttrs(data, hero).free += info.attrPoints;
  else onPotionFull(data, hero);
  if (info.talentsReset) {
    const st = getTalents(data, hero);
    for (const p of st.presets) p.alloc = {};
  }
  clampTalentAllocs(data, hero);
  writeSave(data);
  return info;
}

/** 素質藥水全滿後的轉生獎勵（規格：之後改給轉生天賦、外觀、稱號；還沒定，先留接口不給東西） */
function onPotionFull(_data: SaveData, _hero: HeroKind): void {
  // 之後的其他獎勵接在這裡
}

/** 測試用：直接調整場外等級（經驗歸 0）。天賦點數變少時退掉超出的方案 */
export function setOuterLevelTest(hero: HeroKind, lv: number): void {
  const data = loadSave();
  data.outer[hero] = sanitizeOuter({ lv, exp: 0 });
  clampTalentAllocs(data, hero);
  writeSave(data);
}

function cleanRebirths(v: unknown): SaveData['rebirths'] {
  const out: SaveData['rebirths'] = {};
  if (!v || typeof v !== 'object') return out;
  for (const [k, n] of Object.entries(v as Record<string, unknown>)) {
    const c = Math.max(0, Math.min(REBIRTH_TEST_MAX, Math.floor(Number(n) || 0)));
    if (k in HEROES && c > 0) out[k as HeroKind] = c;
  }
  return out;
}

/** 某角色的轉生次數（沒有資料＝0） */
export function getRebirths(data: SaveData, hero: HeroKind): number {
  return data.rebirths[hero] ?? 0;
}

function cleanAttrs(v: unknown): SaveData['attrs'] {
  const out: SaveData['attrs'] = {};
  if (!v || typeof v !== 'object') return out;
  for (const [k, raw] of Object.entries(v as Record<string, unknown>)) {
    if (!(k in HEROES) || !raw || typeof raw !== 'object') continue;
    const r = raw as Partial<HeroAttrState>;
    const alloc = sanitizeAttrs(r.alloc);
    const free = Math.max(0, Math.min(ATTR_MAX_TOTAL - attrTotal(alloc), Math.floor(Number(r.free) || 0)));
    out[k as HeroKind] = { alloc, free };
  }
  return out;
}

/** 某角色的屬性點（沒有就給全 0；回傳的物件可直接修改後 writeSave） */
export function getAttrs(data: SaveData, hero: HeroKind): HeroAttrState {
  return (data.attrs[hero] ??= { alloc: emptyAttrs(), free: 0 });
}

/** 某角色的天賦狀態（沒有就給預設；回傳的物件可直接修改後 writeSave） */
export function getTalents(data: SaveData, hero: HeroKind): HeroTalentState {
  return (data.talents[hero] ??= defaultHeroTalents());
}

export function writeSave(data: SaveData): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch (err) {
    console.warn('寫入存檔失敗', err);
    return false;
  }
}

export function getLoadout(data: SaveData, hero: HeroKind): Loadout {
  return data.loadouts[hero] ?? emptyLoadout();
}

/** 場外金幣加減（結算畫面「賣出其餘」用），回傳新的金幣。金幣用一般數字（double），1 京以內都精確，不做 32 位元運算 */
export function addGold(delta: number): number {
  const data = loadSave();
  data.gold = Math.max(0, Math.floor(data.gold + delta));
  writeSave(data);
  return data.gold;
}

/** 升級倉庫：扣 30 萬場外金幣加一頁。成功回傳 null，失敗回傳原因 */
export function upgradeStorage(): string | null {
  const data = loadSave();
  if (data.storagePages >= STORAGE.maxPages) return `倉庫已經是最大的 ${STORAGE.maxPages} 頁`;
  if (data.gold < STORAGE.upgradeCost) return '倉庫金幣不足';
  data.gold -= STORAGE.upgradeCost;
  data.storagePages += 1;
  return writeSave(data) ? null : '存檔失敗';
}

/**
 * 記錄一場結算：波數、通關、裝備欄；goldEarned＝這場打怪拿到的金幣，加進場外金幣（2026-12-05 起場內外分開）。
 * returned＝臨時包包裡「自己的東西」（卸下或買了放不下的，不含掉落），放回倉庫；倉庫放不下的以商人收購價自動賣出。
 */
export function recordResult(
  chapter: number, reachedWave: number, cleared: boolean,
  hero: HeroKind, goldEarned: number, loadout: Loadout, returned: ItemStack[],
  /** 這場關卡內獲得的經驗（帶回場外經驗用；已含難度 EXP 倍率） */
  inGameExp = 0,
  /** 難度階數 1～30（最佳紀錄依難度分開記） */
  tier = 1,
): { save: SaveData; overflow: { count: number; gold: number }; outer: OuterGainResult } {
  const data = loadSave();
  data.plays += 1;
  // 場外經驗（2026-12-08）：打贏帶回 0.13%、打輸 0.001%（顯示放大 100 倍；比例在 outer-level.ts）
  const before = { ...getOuter(data, hero) };
  const gain = outerExpGain(inGameExp, cleared);
  const { next, levels } = addOuterExp(before, gain);
  data.outer[hero] = next;
  data.bestWave[chapter] = Math.max(data.bestWave[chapter] ?? 0, reachedWave);
  const bk = bestKey(chapter, tier);
  data.bestByDiff[bk] = Math.max(data.bestByDiff[bk] ?? 0, reachedWave);
  if (cleared && !data.clearedChapters.includes(chapter)) data.clearedChapters.push(chapter);
  data.gold = Math.max(0, Math.floor(data.gold + Math.max(0, goldEarned)));
  data.loadouts[hero] = sanitizeLoadout(loadout);
  const overflow = { count: 0, gold: 0 };
  for (const it of returned) {
    if (!ITEMS[it.id]) continue;
    if (!addStackToBag(data.storage, it, storageCap(data))) {
      overflow.count += 1;
      overflow.gold += sellPrice(it);
    }
  }
  data.gold += overflow.gold;
  writeSave(data);
  return { save: data, overflow, outer: { gain, before, after: { ...next }, levels } };
}

/**
 * 結算時領取本場掉落（2026-12-06）。recordResult 已經先把所有掉落當成「全部自動賣掉」記好；
 * 這裡把玩家選的放回來：原本穿在身上的放回原本的格子（空的話），其餘放進倉庫；goldDelta 是要補扣的金幣
 * （扣回已算進去的賣出金額＋沒過關的買回價）。品質與詞條一起保存。回傳新的存檔。
 */
export function claimLoot(hero: HeroKind, picks: { stack: ItemStack; slot?: number }[], goldDelta: number): SaveData {
  const data = loadSave();
  const lo = data.loadouts[hero] ?? emptyLoadout();
  for (const p of picks) {
    const st = cleanStack({ ...p.stack, loot: undefined });
    if (!st) continue;
    if (p.slot !== undefined && p.slot >= 0 && p.slot < INVENTORY_SIZE && !lo.items[p.slot]) lo.items[p.slot] = st;
    else if (data.storage.length < storageCap(data)) data.storage.push(st);
  }
  data.loadouts[hero] = lo;
  data.gold = Math.max(0, Math.floor(data.gold + goldDelta));
  writeSave(data);
  return data;
}
