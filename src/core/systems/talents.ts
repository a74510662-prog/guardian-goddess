// 天賦配點規則（純函式，規則層不碰 DOM）：加點／退點檢查、排門檻、前置、精通、借用格能放什麼、方案、存檔清理。
// 規格：開發指令七之四「天賦」（2026-12-07 使用者改版：自己的路線有點就生效；天賦格 4 格全部是借用格）。
// 戰鬥效果：effectiveTalents 算出帶進關卡的配點，效果在 systems/talent-fx.ts。
import type { HeroKind, SkillTag } from '../types';
import {
  BORROWABLE_ROUTES, TALENT_MASTERY, TALENT_POINT_CAP, TALENT_PRESETS, TALENT_ROW_GATES, TALENT_SLOT_COUNT,
  TALENT_SLOT_UNLOCK_REBIRTHS, TALENT_TREE_BY_ID, borrowSkillLevel, heroTrees, type TalentNode, type TalentTree,
} from '../data/talents';

/** 配點：樹代號 → 節點代號 → 級數 */
export type TalentAlloc = Record<string, Record<string, number>>;

export interface TalentPreset {
  /** 玩家自訂名稱（空字串＝顯示「方案 N」） */
  name: string;
  alloc: TalentAlloc;
  /** 借用格 4 格放的路線（其他職業的樹代號）；第 i 格要轉生 TALENT_SLOT_UNLOCK_REBIRTHS[i] 次才解鎖 */
  slots: (string | null)[];
}

export interface HeroTalentState {
  /**
   * 測試用加點（2026-12-08 起）：天賦頁測試按鈕加的點數，正式遊戲是 0。
   * 可用點數＝min(90, 場外等級＋5×轉生次數＋這個)，見 data/outer-level.ts talentPointsFor、save/storage.ts talentPoints。
   * （存檔欄位名沿用 points；2026-12-07 第一版的點數本來就全部是測試按鈕加的）
   */
  points: number;
  /** 使用中的方案 0～4 */
  active: number;
  presets: TalentPreset[];
  /** 天賦格格式版本：2＝4 格都是借用格（2026-12-07 改版）；舊存檔沒有這欄＝本職 2／副職專精 1／共用 1 */
  slotVer: number;
}

/** 目前的天賦格格式版本 */
export const TALENT_SLOT_VERSION = 2;

/** 所有角色的天賦狀態（借用要看借出角色目前使用中的方案） */
export type AllTalents = Partial<Record<HeroKind, HeroTalentState>>;

export function emptyPreset(): TalentPreset {
  return { name: '', alloc: {}, slots: Array.from({ length: TALENT_SLOT_COUNT }, () => null) };
}

export function defaultHeroTalents(): HeroTalentState {
  return { points: 0, active: 0, presets: Array.from({ length: TALENT_PRESETS }, emptyPreset), slotVer: TALENT_SLOT_VERSION };
}

export function presetName(p: TalentPreset, i: number): string {
  return p.name || `方案 ${i + 1}`;
}

export function nodeLevel(alloc: TalentAlloc, tree: TalentTree, nodeId: string): number {
  return alloc[tree.id]?.[nodeId] ?? 0;
}

/** 這條路線投入的點數 */
export function routePoints(alloc: TalentAlloc, tree: TalentTree): number {
  let s = 0;
  for (const n of tree.nodes) s += nodeLevel(alloc, tree, n.id);
  return s;
}

/** 這條路線「第 row 排上面」已投入的點數（排門檻用：只算上面的排，退點時才不會自己撐自己） */
export function pointsAboveRow(alloc: TalentAlloc, tree: TalentTree, row: number): number {
  let s = 0;
  for (const n of tree.nodes) if (n.row < row) s += nodeLevel(alloc, tree, n.id);
  return s;
}

/** 全部路線用掉的點數 */
export function usedPoints(alloc: TalentAlloc, hero: HeroKind): number {
  return heroTrees(hero).reduce((s, t) => s + routePoints(alloc, t), 0);
}

/** 精通門檻（不能精通回傳 null） */
export function masteryAt(tree: TalentTree): number | null {
  return TALENT_MASTERY[tree.slot];
}

export function isMastered(alloc: TalentAlloc, tree: TalentTree): boolean {
  const need = masteryAt(tree);
  return need !== null && routePoints(alloc, tree) >= need;
}

/** 節點為什麼鎖住（排門檻／前置沒滿）；沒鎖回傳 null */
export function nodeLockReason(alloc: TalentAlloc, tree: TalentTree, node: TalentNode): string | null {
  const gate = TALENT_ROW_GATES[node.row] ?? 0;
  const above = pointsAboveRow(alloc, tree, node.row);
  if (above < gate) return `${tree.name} 投入 ${above}／${gate} 點`;
  if (node.req) {
    const pre = tree.nodes.find((n) => n.id === node.req)!;
    if (nodeLevel(alloc, tree, pre.id) < pre.max) return `要先點滿「${pre.name}」`;
  }
  return null;
}

/** 整棵樹是否合法（每個有點數的節點都符合排門檻與前置） */
export function treeValid(alloc: TalentAlloc, tree: TalentTree): boolean {
  return tree.nodes.every((n) => nodeLevel(alloc, tree, n.id) === 0 || nodeLockReason(alloc, tree, n) === null);
}

/** 能不能加 1 點；不行回傳原因 */
export function canAddPoint(alloc: TalentAlloc, hero: HeroKind, available: number, tree: TalentTree, node: TalentNode): string | null {
  const lv = nodeLevel(alloc, tree, node.id);
  if (lv >= node.max) return '已經點滿';
  const lock = nodeLockReason(alloc, tree, node);
  if (lock) return lock;
  if (usedPoints(alloc, hero) >= Math.min(available, TALENT_POINT_CAP)) return '沒有可用的天賦點數';
  return null;
}

/** 能不能退 1 點；不行回傳原因（退了會讓下面的節點不合法就不行） */
export function canRemovePoint(alloc: TalentAlloc, tree: TalentTree, node: TalentNode): string | null {
  const lv = nodeLevel(alloc, tree, node.id);
  if (lv <= 0) return '沒有點數可退';
  const next = withLevel(alloc, tree, node.id, lv - 1);
  if (!treeValid(next, tree)) return '下面的天賦需要這一點，請先退下面的';
  return null;
}

/** 回傳改過某節點級數的新配點（不改原物件） */
export function withLevel(alloc: TalentAlloc, tree: TalentTree, nodeId: string, lv: number): TalentAlloc {
  const t = { ...(alloc[tree.id] ?? {}) };
  if (lv > 0) t[nodeId] = lv;
  else delete t[nodeId];
  const out = { ...alloc };
  if (Object.keys(t).length) out[tree.id] = t;
  else delete out[tree.id];
  return out;
}

/** 借用格第 i 格是否鎖住（轉生次數不夠）；沒鎖回傳 null */
export function slotLockReason(slotIndex: number, rebirths: number): string | null {
  const need = TALENT_SLOT_UNLOCK_REBIRTHS[slotIndex] ?? Infinity;
  return rebirths >= need ? null : `轉生 ${need} 次解鎖`;
}

/** 已解鎖幾格 */
export function unlockedSlots(rebirths: number): number {
  return TALENT_SLOT_UNLOCK_REBIRTHS.filter((n) => rebirths >= n).length;
}

/** 某角色目前使用中方案的配點 */
export function activeAlloc(all: AllTalents, hero: HeroKind): TalentAlloc {
  const st = all[hero];
  return st?.presets[st.active]?.alloc ?? {};
}

/** 這條路線能不能被借（不看格子）：要是其他職業的技能 1～3／共用路線，且借出角色目前方案已精通；不行回傳原因 */
export function borrowReason(tree: TalentTree, hero: HeroKind, all: AllTalents): string | null {
  if (tree.hero === hero) return '自己的路線不用戴：有點就生效';
  if (!BORROWABLE_ROUTES.includes(tree.slot)) return '普攻、絕招路線不能放進副職專精天賦格';
  const need = masteryAt(tree)!;
  const pts = routePoints(activeAlloc(all, tree.hero), tree);
  if (pts < need) return `該職業還沒精通（目前方案 ${pts} / ${need} 點）`;
  return null;
}

/** 這條路線能放進第 i 格嗎（考慮解鎖、能不能借、不能重複放）；不行回傳原因 */
export function canEquip(preset: TalentPreset, hero: HeroKind, slotIndex: number, tree: TalentTree, rebirths: number, all: AllTalents): string | null {
  const lock = slotLockReason(slotIndex, rebirths);
  if (lock) return lock;
  const why = borrowReason(tree, hero, all);
  if (why) return why;
  if (preset.slots.some((s, i) => s === tree.id && i !== slotIndex)) return '這條路線已經放在別格';
  return null;
}

/** 找第一個能放這條路線的空格；沒有回傳 -1 */
export function firstFreeSlot(preset: TalentPreset, hero: HeroKind, tree: TalentTree, rebirths: number, all: AllTalents): number {
  return preset.slots.findIndex((s, i) => s === null && canEquip(preset, hero, i, tree, rebirths, all) === null);
}

/** 借用格的狀態：放了什麼、現在有沒有生效（借出角色洗點掉到門檻以下＝失效） */
export interface BorrowSlotInfo {
  tree: TalentTree | null;
  locked: string | null;
  /** 有放東西但沒生效的原因（生效＝null） */
  inactive: string | null;
}

export function borrowSlots(hero: HeroKind, all: AllTalents, rebirths: number): BorrowSlotInfo[] {
  const st = all[hero];
  const p = st?.presets[st.active];
  return Array.from({ length: TALENT_SLOT_COUNT }, (_, i) => {
    const locked = slotLockReason(i, rebirths);
    const id = p?.slots[i] ?? null;
    const tree = id ? TALENT_TREE_BY_ID[id] ?? null : null;
    const inactive = tree ? (locked ?? borrowReason(tree, hero, all)) : null;
    return { tree, locked, inactive };
  });
}

/**
 * 洗點提醒（開發指令七之四「洗點提醒」）：洗點／切換方案會讓某條已精通路線掉到門檻以下，
 * 而那條路線正被其他角色放在借用格（使用中的方案）時，列出是哪些角色。
 */
export function respecConflicts(
  hero: HeroKind, before: TalentAlloc, after: TalentAlloc, all: AllTalents,
): { hero: HeroKind; slot: number; tree: string }[] {
  const out: { hero: HeroKind; slot: number; tree: string }[] = [];
  for (const [k, st] of Object.entries(all) as [HeroKind, HeroTalentState | undefined][]) {
    if (!st || k === hero) continue;
    const p = st.presets[st.active];
    p?.slots.forEach((id, i) => {
      const t = id ? TALENT_TREE_BY_ID[id] : null;
      if (t && t.hero === hero && isMastered(before, t) && !isMastered(after, t)) out.push({ hero: k, slot: i, tree: t.id });
    });
  }
  return out;
}

/**
 * 清理存檔裡的天賦資料：不存在的樹／節點丟掉、級數夾在範圍內、不合法的樹整棵清空、超過可用點數就全清。
 * 借用格：只留「其他職業的技能 1～3／共用路線」且已解鎖的格子（精通與否是動態的，不在這裡清，畫面顯示失效）。
 * 舊格式（2026-12-07 前：本職 2／副職專精 1／共用 1）：本職格、共用格不用了（自己的路線有點就生效），
 * 舊的副職專精格（第 3 格）內容放進新的第 1 格。
 */
export function sanitizeHeroTalents(
  raw: unknown, hero: HeroKind, rebirths = 0,
  /** 依測試加點算出可用點數（不給＝只算測試加點，舊行為） */
  available: (testBonus: number) => number = (b) => b,
): HeroTalentState {
  const out = defaultHeroTalents();
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Partial<HeroTalentState>;
  const oldFormat = r.slotVer !== TALENT_SLOT_VERSION;
  out.points = Math.max(0, Math.min(TALENT_POINT_CAP, Math.floor(Number(r.points) || 0)));
  const act = Math.floor(Number(r.active) || 0);
  out.active = act >= 0 && act < TALENT_PRESETS ? act : 0;
  if (!Array.isArray(r.presets)) return out;
  for (let i = 0; i < TALENT_PRESETS; i++) {
    const p = r.presets[i] as Partial<TalentPreset> | undefined;
    if (!p || typeof p !== 'object') continue;
    const name = typeof p.name === 'string' ? Array.from(p.name.replace(/[<>&"'`]/g, '').trim()).slice(0, 8).join('') : '';
    let alloc: TalentAlloc = {};
    if (p.alloc && typeof p.alloc === 'object') {
      for (const [tid, nodes] of Object.entries(p.alloc)) {
        const tree = TALENT_TREE_BY_ID[tid];
        if (!tree || tree.hero !== hero || !nodes || typeof nodes !== 'object') continue;
        const t: Record<string, number> = {};
        for (const n of tree.nodes) {
          const lv = Math.max(0, Math.min(n.max, Math.floor(Number((nodes as Record<string, unknown>)[n.id]) || 0)));
          if (lv > 0) t[n.id] = lv;
        }
        if (Object.keys(t).length) alloc[tid] = t;
        if (!treeValid(alloc, tree)) delete alloc[tid];
      }
    }
    if (usedPoints(alloc, hero) > Math.min(TALENT_POINT_CAP, available(out.points))) alloc = {};
    const rawSlots: unknown[] = Array.isArray(p.slots) ? (oldFormat ? [p.slots[2]] : p.slots) : [];
    const preset: TalentPreset = { name, alloc, slots: emptyPreset().slots };
    for (let k = 0; k < TALENT_SLOT_COUNT; k++) {
      const v = rawSlots[k];
      const t = typeof v === 'string' ? TALENT_TREE_BY_ID[v] : undefined;
      if (!t || t.hero === hero || !BORROWABLE_ROUTES.includes(t.slot)) continue;
      if (slotLockReason(k, rebirths) || preset.slots.includes(t.id)) continue;
      preset.slots[k] = t.id;
    }
    out.presets[i] = preset;
  }
  return out;
}

/**
 * 帶進關卡的有效配點（2026-12-07 天賦接戰鬥）：自己使用中方案的配點（有點就生效）
 * ＋借用格裡「目前生效」的路線（用借出角色使用中方案的配點）。樹代號不會重複（自己的樹和借來的樹屬於不同職業）。
 */
export function effectiveTalents(hero: HeroKind, all: AllTalents, rebirths: number): TalentAlloc {
  const out: TalentAlloc = {};
  for (const [tid, nodes] of Object.entries(activeAlloc(all, hero))) out[tid] = { ...nodes };
  for (const b of borrowSlots(hero, all, rebirths)) {
    if (!b.tree || b.inactive) continue;
    const src = activeAlloc(all, b.tree.hero)[b.tree.id];
    if (src) out[b.tree.id] = { ...src };
  }
  return out;
}

/**
 * 關卡內可用的副職技能（2026-12-08）：借用格裡「目前生效」的技能 1～3 路線 → 該路線的技能，固定等級
 * （borrowSkillLevel：5 級，轉生 10 次突破 10 級）。共用路線沒有技能（效果走 effectiveTalents）。順序＝格子順序。
 */
export function borrowedSkills(hero: HeroKind, all: AllTalents, rebirths: number): Record<string, number> {
  const out: Record<string, number> = {};
  const lv = borrowSkillLevel(rebirths);
  for (const b of borrowSlots(hero, all, rebirths)) {
    if (!b.tree || b.inactive || !b.tree.skill || b.tree.slot === 'common') continue;
    out[b.tree.skill] = lv;
  }
  return out;
}

/** 有效配點裡點了的節點追加的技能標籤（Hero.extraSkillTags.talent） */
export function talentAddedTags(alloc: TalentAlloc): Record<string, SkillTag[]> {
  const out: Record<string, SkillTag[]> = {};
  for (const [tid, nodes] of Object.entries(alloc)) {
    const tree = TALENT_TREE_BY_ID[tid];
    if (!tree) continue;
    for (const n of tree.nodes) {
      if (!(nodes[n.id] > 0) || !n.addTags) continue;
      for (const a of n.addTags) {
        const list = (out[a.skill] ??= []);
        for (const t of a.tags) if (!list.includes(t)) list.push(t);
      }
    }
  }
  return out;
}
