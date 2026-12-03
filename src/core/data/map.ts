// 人類第一關「王都城鎮」的地圖資料。規則層用它做碰撞，畫面層用它擺模型。
// 2026-12-03 改版（使用者定）：三路地圖。女神在左下，更左下角是溫泉（英雄出生、復活點，泡著會回血），
// 商人擺在溫泉旁邊；敵人從右上角的敵營出發，分上、中、下三路進攻。路與路之間是可以穿過的樹林。
// 座標：x 往右、y 往畫面下方。

import type { ShopId } from '../types';

export interface CircleObstacle {
  x: number;
  y: number;
  r: number;
  kind: 'pillar' | 'tree' | 'rock';
}

export interface NpcDef {
  shop: ShopId;
  x: number;
  y: number;
  r: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface MapDef {
  name: string;
  /** 正方形城牆的半寬：可活動範圍是 -half～half */
  half: number;
  /** 女神神像位置與台座半徑 */
  statue: Point;
  statueRadius: number;
  /** 溫泉：英雄出生與復活的地方，站在裡面每秒回復最大生命的 healPerSec 比例 */
  spring: Point & { r: number; healPerSec: number };
  /** 敵人出生處（城外右上角的敵營）與散開範圍 */
  enemySpawn: Point & { spread: number };
  /** 三路（0 上、1 中、2 下）的路徑點：敵人依序走過，最後走向女神 */
  lanes: Point[][];
  /** 路的寬度（畫面用、樹不會長在路上） */
  laneWidth: number;
  /** 溫泉旁的商人（不會被攻擊，當作障礙物） */
  npcs: NpcDef[];
  obstacles: CircleObstacle[];
}

/** 固定的亂數（地圖每次都一樣，連線時各端一致） */
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** 點到線段的距離 */
export function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

/** 點到某條路（含最後走向女神那段）的距離 */
export function distToLane(map: Pick<MapDef, 'lanes' | 'statue'>, lane: number, p: Point): number {
  const pts = [...map.lanes[lane], map.statue];
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) best = Math.min(best, distToSegment(p, pts[i], pts[i + 1]));
  return best;
}

const HALF = 30;
const STATUE: Point = { x: -19, y: 19 };
const SPRING = { x: -25, y: 25, r: 3.6, healPerSec: 0.12 };
const LANE_IN = 24;
const LANES: Point[][] = [
  // 上路：沿上緣往左，再沿左緣往下
  [{ x: LANE_IN, y: -LANE_IN }, { x: -LANE_IN, y: -LANE_IN }, { x: -LANE_IN, y: 12 }],
  // 中路：斜對角直衝
  [{ x: LANE_IN, y: -LANE_IN }, { x: 0, y: 0 }],
  // 下路：沿右緣往下，再沿下緣往左
  [{ x: LANE_IN, y: -LANE_IN }, { x: LANE_IN, y: LANE_IN }, { x: -12, y: LANE_IN }],
];
const LANE_WIDTH = 5;

const NPCS: NpcDef[] = [
  // 溫泉上方（左緣）：裝備區；溫泉右邊（下緣）：道具與飾品
  { shop: 'weapon', x: -27.3, y: 15.5, r: 0.6 },
  { shop: 'armor', x: -27.3, y: 19, r: 0.6 },
  { shop: 'item', x: -19, y: 27.3, r: 0.6 },
  { shop: 'accessory', x: -15.5, y: 27.3, r: 0.6 },
];

function buildObstacles(): CircleObstacle[] {
  const out: CircleObstacle[] = [];
  // 女神周圍四根石柱
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    out.push({ x: STATUE.x + Math.cos(a) * 6.5, y: STATUE.y + Math.sin(a) * 6.5, r: 0.6, kind: 'pillar' });
  }
  // 樹林：撒在路與路之間，離路、基地、敵營都保持距離
  const rnd = seeded(7);
  const lanesMap = { lanes: LANES, statue: STATUE };
  let tries = 0;
  while (out.length < 64 && tries++ < 4000) {
    const p = { x: (rnd() * 2 - 1) * (HALF - 2), y: (rnd() * 2 - 1) * (HALF - 2) };
    const r = 0.7 + rnd() * 0.6;
    if ([0, 1, 2].some((l) => distToLane(lanesMap, l, p) < LANE_WIDTH / 2 + r + 1.6)) continue;
    if (Math.hypot(p.x - STATUE.x, p.y - STATUE.y) < 10) continue;
    if (Math.hypot(p.x - SPRING.x, p.y - SPRING.y) < 9) continue;
    if (Math.hypot(p.x - LANE_IN, p.y + LANE_IN) < 8) continue;
    if (out.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < o.r + r + 1.4)) continue;
    out.push({ ...p, r, kind: rnd() < 0.8 ? 'tree' : 'rock' });
  }
  return out;
}

export const MAP_ROYAL_CITY: MapDef = {
  name: '王都・光輝大聖堂前線',
  half: HALF,
  statue: STATUE,
  statueRadius: 2.2,
  spring: SPRING,
  enemySpawn: { x: HALF + 3, y: -HALF - 3, spread: 2 },
  lanes: LANES,
  laneWidth: LANE_WIDTH,
  npcs: NPCS,
  obstacles: buildObstacles(),
};

/** 是否在城牆內 */
export function insideArena(map: MapDef, x: number, y: number, margin = 0): boolean {
  return Math.abs(x) <= map.half - margin && Math.abs(y) <= map.half - margin;
}
