// 進度存檔（localStorage）。所有讀寫都包 try/catch：
// 無痕模式、儲存空間滿、資料損毀時都不會讓遊戲當掉。
import { BAG_SIZE, INVENTORY_SIZE, ITEMS, STORAGE, sellPrice } from '../core/data/items';
import { addStackToBag } from '../core/systems/trade';
import { sanitizeAffixes } from '../core/data/affixes';
import { HEROES } from '../core/data/heroes';
import type { HeroKind, ItemStack } from '../core/types';
import { defaultHeroTalents, sanitizeHeroTalents, type HeroTalentState } from '../core/systems/talents';
import { ATTR_MAX_TOTAL, attrTotal, emptyAttrs, sanitizeAttrs, type Attrs } from '../core/data/attributes';

/** 一位角色的屬性點（2026-12-07）：已分配的六項＋還沒分配的點數（正式來源是轉生素質藥水，現在先用測試按鈕加） */
export interface HeroAttrState {
  alloc: Attrs;
  free: number;
}

const KEY = 'guardian-goddess-save';
const VERSION = 3;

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
  /** 各角色的轉生次數（2026-12-07：轉生還沒實作，目前只有天賦頁的測試按鈕會改；借用格第 2／3／4 格看這個解鎖） */
  rebirths: Partial<Record<HeroKind, number>>;
}

/** 轉生次數上限（測試按鈕用；正式轉生做好再依規格調整，規格不設上限） */
export const REBIRTH_TEST_MAX = 99;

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
  return { version: VERSION, clearedChapters: [], bestWave: {}, plays: 0, gold: 0, loadouts: {}, storage: [], storagePages: STORAGE.startPages, skins: {}, names: {}, hero: 'fireMage', talents: {}, attrs: {}, rebirths: {} };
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
      bestWave: typeof data.bestWave === 'object' && data.bestWave ? data.bestWave : {},
      gold: Math.max(0, Math.floor(Number(data.gold) || 0)),
      loadouts,
      storage,
      storagePages,
      skins: data.skins && typeof data.skins === 'object' ? data.skins : {},
      names: cleanNames(data.names),
      rebirths: cleanRebirths(data.rebirths),
      talents: cleanTalents(data.talents, cleanRebirths(data.rebirths)),
      attrs: cleanAttrs(data.attrs),
      hero: data.hero && data.hero in HEROES ? data.hero : 'fireMage',
      version: VERSION,
    };
  } catch (err) {
    console.warn('讀取存檔失敗，使用新存檔', err);
    return defaults();
  }
}

function cleanTalents(v: unknown, rebirths: SaveData['rebirths']): SaveData['talents'] {
  const out: SaveData['talents'] = {};
  if (!v || typeof v !== 'object') return out;
  for (const [k, t] of Object.entries(v as Record<string, unknown>)) {
    if (k in HEROES) out[k as HeroKind] = sanitizeHeroTalents(t, k as HeroKind, rebirths[k as HeroKind] ?? 0);
  }
  return out;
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

/** 某角色的轉生次數（轉生還沒實作：沒有資料＝0） */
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
): { save: SaveData; overflow: { count: number; gold: number } } {
  const data = loadSave();
  data.plays += 1;
  data.bestWave[chapter] = Math.max(data.bestWave[chapter] ?? 0, reachedWave);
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
  return { save: data, overflow };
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
