// 人類第一關「王都城鎮」的地圖資料。規則層用它做碰撞，畫面層用它擺模型。

export interface CircleObstacle {
  x: number;
  y: number;
  r: number;
  kind: 'pillar' | 'fountain';
}

import type { ShopId } from '../types';

export interface NpcDef {
  shop: ShopId;
  x: number;
  y: number;
  r: number;
}

export interface MapDef {
  name: string;
  /** 廣場上的商人（不會被攻擊，當作障礙物） */
  npcs: NpcDef[];
  /** 城牆內可活動半徑 */
  arenaRadius: number;
  /** 城門角度（弧度），敵人從這裡進來；y 軸朝畫面下方 */
  gateAngles: number[];
  gateHalfWidth: number; // 城門半寬（弧度）
  spawnRadius: number;
  statueRadius: number;
  obstacles: CircleObstacle[];
}

function ring(count: number, radius: number, offset: number, r: number): CircleObstacle[] {
  const out: CircleObstacle[] = [];
  for (let i = 0; i < count; i++) {
    const a = offset + (i / count) * Math.PI * 2;
    out.push({ x: Math.cos(a) * radius, y: Math.sin(a) * radius, r, kind: 'pillar' });
  }
  return out;
}

export const MAP_ROYAL_CITY: MapDef = {
  name: '王都・光輝大聖堂廣場',
  // 商人放在兩圈石柱之間的斜角（半徑約 13.5），不擋女神周圍的走位，也避開四條大道。
  // 右下角是裝備區：武器鍛造師與防具商人並排；左下道具（消耗品）、左上飾品
  npcs: [
    { shop: 'weapon', x: 10.9, y: 8.0, r: 0.6 },
    { shop: 'armor', x: 8.0, y: 10.9, r: 0.6 },
    { shop: 'item', x: -9.5, y: 9.5, r: 0.6 },
    { shop: 'accessory', x: -9.5, y: -9.5, r: 0.6 },
  ],
  arenaRadius: 29,
  gateAngles: [0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2],
  gateHalfWidth: 0.11,
  spawnRadius: 34,
  statueRadius: 2.2,
  obstacles: [
    ...ring(8, 9, Math.PI / 8, 0.6),
    ...ring(8, 19, Math.PI / 8, 0.7),
  ],
};
