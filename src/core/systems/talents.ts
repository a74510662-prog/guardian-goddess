// 天賦配點規則（純函式，規則層不碰 DOM）：加點／退點檢查、排門檻、前置、精通、天賦格能戴什麼、方案、存檔清理。
// 規格：開發指令七之四「天賦」。效果還沒接進戰鬥（下一階段）。
import type { HeroKind } from '../types';
import {
  TALENT_MASTERY, TALENT_POINT_CAP, TALENT_PRESETS, TALENT_ROW_GATES, TALENT_SLOT_KINDS, TALENT_SLOT_LOCKED,
  TALENT_TREE_BY_ID, heroTrees, type TalentNode, type TalentSlotKind, type TalentTree,
} from '../data/talents';

/** 配點：樹代號 → 節點代號 → 級數 */
export type TalentAlloc = Record<string, Record<string, number>>;

export interface TalentPreset {
  /** 玩家自訂名稱（空字串＝顯示「方案 N」） */
  name: string;
  alloc: TalentAlloc;
  /** 天賦格 4 格戴的路線（樹代號），順序同 TALENT_SLOT_KINDS */
  slots: (string | null)[];
}

export interface HeroTalentState {
  /** 可用天賦點數（場外等級還沒做：先由測試按鈕加，上限 TALENT_POINT_CAP） */
  points: number;
  /** 使用中的方案 0～4 */
  active: number;
  presets: TalentPreset[];
}

export function emptyPreset(): TalentPreset {
  return { name: '', alloc: {}, slots: TALENT_SLOT_KINDS.map(() => null) };
}

export function defaultHeroTalents(): HeroTalentState {
  return { points: 0, active: 0, presets: Array.from({ length: TALENT_PRESETS }, emptyPreset) };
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
  if (above < gate) return `第 ${node.row + 1} 排要在上面幾排投入 ${gate} 點（目前 ${above}）`;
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

/** 天賦格能不能戴這條路線；不行回傳原因 */
export function slotAccepts(kind: TalentSlotKind, tree: TalentTree, hero: HeroKind): string | null {
  const locked = TALENT_SLOT_LOCKED[kind];
  if (locked) return locked;
  if (kind === 'own') {
    if (tree.hero !== hero) return '本職格只能戴自己的路線';
    if (tree.slot === 'common') return '共用路線要戴在共用格';
    return null;
  }
  if (kind === 'common') {
    if (tree.slot !== 'common') return '共用格只能戴共用路線';
    // 2026-12-07 這一版先只能戴自己的共用（自己的不用精通）；副職已精通的共用之後開放
    if (tree.hero !== hero) return '副職的共用路線之後開放';
    return null;
  }
  // 副職專精格：其他職業已精通的技能 1～3 路線（這一版上鎖，上面已擋掉）
  return '之後開放';
}

/** 這條路線能戴進第 i 格嗎（考慮格子種類＋不能重複戴） */
export function canEquip(preset: TalentPreset, hero: HeroKind, slotIndex: number, tree: TalentTree): string | null {
  const why = slotAccepts(TALENT_SLOT_KINDS[slotIndex], tree, hero);
  if (why) return why;
  if (preset.slots.some((s, i) => s === tree.id && i !== slotIndex)) return '這條路線已經戴在別格';
  return null;
}

/** 找第一個能戴這條路線的空格；沒有回傳 -1 */
export function firstFreeSlot(preset: TalentPreset, hero: HeroKind, tree: TalentTree): number {
  return preset.slots.findIndex((s, i) => s === null && canEquip(preset, hero, i, tree) === null);
}

/**
 * 洗點提醒的接口（開發指令七之四「洗點提醒」）：洗點／切換方案會讓某條已精通路線掉到門檻以下，
 * 而那條路線正被其他角色戴在副職專精格或共用格時，要列出是哪些角色。
 * 2026-12-07：副職借用這一版還沒開放，一律回傳空陣列；開放後在這裡實作（allStates＝所有角色的天賦狀態）。
 */
export function respecConflicts(
  _hero: HeroKind, _before: TalentAlloc, _after: TalentAlloc,
  _allStates: Partial<Record<HeroKind, HeroTalentState>>,
): { hero: HeroKind; slot: number; tree: string }[] {
  return [];
}

/** 清理存檔裡的天賦資料：不存在的樹／節點丟掉、級數夾在範圍內、不合法的樹整棵清空、超過可用點數就全清 */
export function sanitizeHeroTalents(raw: unknown, hero: HeroKind): HeroTalentState {
  const out = defaultHeroTalents();
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Partial<HeroTalentState>;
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
    if (usedPoints(alloc, hero) > out.points) alloc = {};
    const slots = TALENT_SLOT_KINDS.map((_, k) => {
      const v = Array.isArray(p.slots) ? p.slots[k] : null;
      return typeof v === 'string' && TALENT_TREE_BY_ID[v] ? v : null;
    });
    const preset: TalentPreset = { name, alloc, slots: TALENT_SLOT_KINDS.map(() => null) };
    slots.forEach((v, k) => {
      if (v && canEquip(preset, hero, k, TALENT_TREE_BY_ID[v]) === null) preset.slots[k] = v;
    });
    out.presets[i] = preset;
  }
  return out;
}
