// 人類第一關「王都城鎮」的地圖資料。規則層用它做碰撞，畫面層用它擺模型。
// 2026-12-03 改版（使用者手繪草圖）：三路地圖，三個入口。
// - 上路：從上緣偏左的城門進來，沿左側直直往下，再轉向女神
// - 中路：從右上角的城門斜斜衝向女神
// - 下路：從右側偏下的城門進來，沿橫線往左走到女神
// - 女神在左下偏中間；左下角是圍起來的溫泉區（英雄出生、復活，泡著會回血），商人就在溫泉旁邊
// - 森林兩塊：上路與中路之間、中路與下路之間
// 座標：x 往右、y 往畫面下方。

import type { ShopId } from '../types';

export interface CircleObstacle {
  x: number;
  y: number;
  r: number;
  kind: 'pillar' | 'tree' | 'rock' | 'fence';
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
  /** 溫泉區（左下角圍起來的範圍，入口在右上角） */
  springYard: { x1: number; y0: number; gate: number };
  /** 三路（0 上、1 中、2 下）的敵人出生處（城外） */
  spawns: Point[];
  spawnSpread: number;
  /** 三路的路徑點：敵人依序走過，最後走向女神 */
  lanes: Point[][];
  /** 城門（城牆上留空的地方）與半寬 */
  gates: Point[];
  gateHalf: number;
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

/** 點到某條路（從城外出生處到女神整條）的距離 */
export function distToLane(map: Pick<MapDef, 'lanes' | 'statue' | 'spawns'>, lane: number, p: Point): number {
  const pts = [map.spawns[lane], ...map.lanes[lane], map.statue];
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) best = Math.min(best, distToSegment(p, pts[i], pts[i + 1]));
  return best;
}

const HALF = 30;
const STATUE: Point = { x: -8, y: 13 };
const SPRING = { x: -23.5, y: 24, r: 3.4, healPerSec: 0.12 };
/** 溫泉區：x ≤ -15、y ≥ 18 的左下角，入口在右上角 */
const YARD = { x1: -15, y0: 18, gate: 3 };
const TOP_X = -18;
const BOT_Y = 13;
const SPAWNS: Point[] = [
  { x: TOP_X, y: -HALF - 4 },
  { x: HALF + 3, y: -HALF - 3 },
  { x: HALF + 4, y: BOT_Y },
];
const LANES: Point[][] = [
  // 上路：從上緣偏左進來，沿左側直直往下
  [{ x: TOP_X, y: -HALF + 3 }, { x: TOP_X, y: 2 }],
  // 中路：右上角斜衝
  [{ x: HALF - 5, y: -HALF + 5 }],
  // 下路：從右側偏下進來，沿橫線往左
  [{ x: HALF - 3, y: BOT_Y }],
];
const GATES: Point[] = [
  { x: TOP_X, y: -HALF },
  { x: HALF, y: -HALF },
  { x: HALF, y: BOT_Y },
];
const LANE_WIDTH = 5;

const NPCS: NpcDef[] = [
  // 全部圍在溫泉旁邊：上方兩位（裝備）、右方兩位（道具、飾品）
  { shop: 'weapon', x: -26.5, y: 20.6, r: 0.6 },
  { shop: 'armor', x: -20.5, y: 20.6, r: 0.6 },
  { shop: 'item', x: -18.2, y: 22.5, r: 0.6 },
  { shop: 'accessory', x: -18.2, y: 26, r: 0.6 },
];

function buildObstacles(): CircleObstacle[] {
  const out: CircleObstacle[] = [];
  // 女神周圍四根石柱
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    out.push({ x: STATUE.x + Math.cos(a) * 6.2, y: STATUE.y + Math.sin(a) * 6.2, r: 0.6, kind: 'pillar' });
  }
  // 溫泉區的矮石欄（右上角留入口）
  for (let x = -HALF + 0.5; x <= YARD.x1; x += 0.9) {
    if (x > YARD.x1 - YARD.gate) break;
    out.push({ x, y: YARD.y0, r: 0.45, kind: 'fence' });
  }
  for (let y = HALF - 0.5; y >= YARD.y0; y -= 0.9) {
    if (y < YARD.y0 + YARD.gate) break;
    out.push({ x: YARD.x1, y, r: 0.45, kind: 'fence' });
  }
  // 森林：上路與中路之間、中路與下路之間；路邊、基地、溫泉區、下路下方都不長樹
  const rnd = seeded(7);
  const lanesMap = { lanes: LANES, statue: STATUE, spawns: SPAWNS };
  let tries = 0;
  while (out.length < 90 && tries++ < 6000) {
    const p = { x: (rnd() * 2 - 1) * (HALF - 2), y: (rnd() * 2 - 1) * (HALF - 2) };
    const r = 0.7 + rnd() * 0.6;
    if ([0, 1, 2].some((l) => distToLane(lanesMap, l, p) < LANE_WIDTH / 2 + r + 1.6)) continue;
    if (p.x < TOP_X || p.y > BOT_Y) continue;
    if (Math.hypot(p.x - STATUE.x, p.y - STATUE.y) < 9) continue;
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
  springYard: YARD,
  spawns: SPAWNS,
  spawnSpread: 2,
  lanes: LANES,
  gates: GATES,
  gateHalf: 4,
  laneWidth: LANE_WIDTH,
  npcs: NPCS,
  obstacles: buildObstacles(),
};

/** 是否在城牆內 */
export function insideArena(map: MapDef, x: number, y: number, margin = 0): boolean {
  return Math.abs(x) <= map.half - margin && Math.abs(y) <= map.half - margin;
}
