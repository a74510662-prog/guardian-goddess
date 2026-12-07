// 戰役地點與種族（2026-12-07 使用者：主畫面先選英雄（種族下拉選單），再到大陸地圖選出征關卡；
// 之後會新增更多地點與難度 → 地點、難度都是資料清單，加一筆就會出現在地圖上）。
// 內容依開發指令「七、種族與戰役」。
import type { HeroKind } from '../types';

export type RaceId = 'human' | 'orc' | 'fairy' | 'undead' | 'elemental' | 'naga';

export const RACES: { id: RaceId; name: string }[] = [
  { id: 'human', name: '人類' },
  { id: 'orc', name: '獸人族' },
  { id: 'fairy', name: '妖精' },
  { id: 'undead', name: '不死族' },
  { id: 'elemental', name: '元素精靈' },
  { id: 'naga', name: '海妖' },
];

/** 英雄所屬種族（目前人類 4 位） */
export const HERO_RACE: Record<HeroKind, RaceId> = {
  fireMage: 'human',
  knightLeon: 'human',
  archer: 'human',
  priest: 'human',
};

export interface Difficulty {
  id: string;
  name: string;
  /** 未開放時的說明 */
  lockedNote?: string;
}
/** 2026-12-03 使用者：全部關卡解鎖後才做難度調整 → 先只開「普通」
 *  2026-12-07 使用者：每種難度後面接 10 格難度條（等級 1～10），影響怪物數量、傷害、生命上限；
 *  地獄另外加對每位玩家的環境傷害（未來討論）；困難／地獄維持六章通關後開放 */
export const DIFF_LEVELS = 10;
export const DIFFICULTIES: Difficulty[] = [
  { id: 'normal', name: '普通' },
  { id: 'hard', name: '困難', lockedNote: '六章全部通關後開放' },
  { id: 'hell', name: '地獄', lockedNote: '六章全部通關後開放' },
];

export interface Stage {
  id: string;
  /** 第幾章（存檔 clearedChapters／bestWave 用這個） */
  chapter: number;
  race: RaceId;
  name: string;
  scene: string;
  guardian: string;
  attackers: string;
  /** 大陸地圖上的位置（百分比，對齊 WLD-E01 world_map.webp 的地標） */
  x: number;
  y: number;
  icon: string;
  /** 關卡內容做好了沒（還沒做的只顯示在地圖上） */
  ready: boolean;
  /** 特殊地點（世界主城）：六族全破後開放，不是戰鬥關卡 */
  hub?: boolean;
}

/** 2026-12-07 使用者：每一章要照順序擺放對應的地理位置與環境 → 一條旅程路線：
 *  ①西部王都 → ②北方草原（獸人從北邊南下攻王都）→ ③東北巨樹森林（草原再往東）→ ④東南死地（森林南邊、不死族攻森林）
 *  → ⑤大陸中央聖域（各族都能從四周進攻）→ ⑥南方外海（人類艦隊從王都南港出海）；世界主城在王都南邊海岸 */
export const STAGES: Stage[] = [
  { id: 'ch1', chapter: 1, race: 'human', name: '王都城鎮', scene: '大聖堂廣場', guardian: '光輝女神的化身', attackers: '獸人、土元素', x: 19, y: 50, icon: '🏰', ready: true },
  { id: 'ch2', chapter: 2, race: 'orc', name: '草原圖騰部落', scene: '圖騰柱前', guardian: '先祖之魂的巨靈化身', attackers: '人類拓荒軍、風元素', x: 36, y: 25, icon: '🪓', ready: false },
  { id: 'ch3', chapter: 3, race: 'fairy', name: '巨樹森林堡壘', scene: '生命古樹下', guardian: '森林母神的樹靈化身', attackers: '人類伐木軍、不死族', x: 71, y: 17, icon: '🌳', ready: false },
  { id: 'ch4', chapter: 4, race: 'undead', name: '死地墓城', scene: '靈魂之井旁', guardian: '冥月女神的化身', attackers: '人類聖騎士團、火元素', x: 85, y: 52, icon: '💀', ready: false },
  { id: 'ch5', chapter: 5, race: 'elemental', name: '四元素聖域', scene: '大陸中央高地', guardian: '大地意志（女神本體）', attackers: '各族聯軍、不死族', x: 51, y: 46, icon: '🔥', ready: false },
  { id: 'ch6', chapter: 6, race: 'naga', name: '深海珊瑚宮', scene: '潮汐珍珠前', guardian: '深海之母的化身', attackers: '人類艦隊、變異海獸', x: 46, y: 85, icon: '🌊', ready: false },
  { id: 'city', chapter: 0, race: 'human', name: '世界主城', scene: '各族交流的城市', guardian: '—', attackers: '—', x: 25, y: 70, icon: '🏛️', ready: false, hub: true },
];

export function raceName(id: RaceId): string {
  return RACES.find((r) => r.id === id)?.name ?? id;
}

/** 打完前一章才解鎖下一章；世界主城要六章全破 */
export function stageUnlocked(st: Stage, cleared: number[]): boolean {
  if (st.hub) return [1, 2, 3, 4, 5, 6].every((c) => cleared.includes(c));
  return st.chapter <= 1 || cleared.includes(st.chapter - 1);
}
