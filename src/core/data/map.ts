// 人類第一關「王都城鎮」的地圖資料。規則層用它做碰撞，畫面層用它擺模型。
// 2026-12-03 改版（使用者定）：
// - 整張地圖是以左下角為中心的扇形；左下角是王都：溫泉（英雄出生、復活、回血）、旁邊的商人、靠近溫泉的女神
// - 王都外圍是一道以左下角為中心的弧形城牆，三路各有一個城門；牆外全部是森林（之後要放野怪）
// - 三路：上路從上方直直往下、中路從右上斜衝、下路從右方直直往左；
//   上路和下路走到女神的時間一樣，中路快約 3 秒（以獸人戰士的速度 2.7 計算，約短 8 公尺）
// - 目前除了城牆，沒有任何阻礙物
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
  /** 地圖的左下角（扇形中心）；可活動範圍：x ≥ corner.x、y ≤ corner.y、離 corner 不超過 outerR */
  corner: Point;
  outerR: number;
  /** 弧形城牆：離 corner 的半徑與半厚度 */
  wallR: number;
  wallHalf: number;
  /** 城門（城牆上的開口中心）與半寬 */
  gates: Point[];
  gateHalf: number;
  /** 女神神像位置與台座半徑 */
  statue: Point;
  statueRadius: number;
  /** 溫泉：英雄出生與復活的地方，站在裡面每秒回復最大生命的 healPerSec 比例 */
  spring: Point & { r: number; healPerSec: number };
  /** 三路（0 上、1 中、2 下）的敵人出生處 */
  spawns: Point[];
  spawnSpread: number;
  /** 三路的路徑點（出生處之後、女神之前）：敵人依序走過 */
  lanes: Point[][];
  /** 路的寬度（畫面用） */
  laneWidth: number;
  /** 溫泉旁的商人（不會被攻擊，當作障礙物） */
  npcs: NpcDef[];
  obstacles: CircleObstacle[];
}

/** 點到線段的距離 */
export function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

const C: Point = { x: -30, y: 30 };
const OUTER_R = 68;
const WALL_R = 27;
const STATUE: Point = { x: -15.5, y: 15.5 };
const SPRING = { x: -25.5, y: 25.5, r: 3.4, healPerSec: 0.12 };
/** 上、下路出生處：離左下角 64、偏離邊緣 10 度 */
const SIDE_R = 64;
const SIDE_ANGLE = (10 * Math.PI) / 180;
/** 中路比上下路短這麼多（約 3 秒的路程） */
const MID_SHORTER = 8;

/** 從左下角量的方向：angle 0＝正上方，90 度＝正右方 */
function fromCorner(r: number, angle: number): Point {
  return { x: C.x + Math.sin(angle) * r, y: C.y - Math.cos(angle) * r };
}

const TOP_SPAWN = fromCorner(SIDE_R, SIDE_ANGLE);
const BOT_SPAWN = fromCorner(SIDE_R, Math.PI / 2 - SIDE_ANGLE);
const SIDE_LEN = Math.hypot(TOP_SPAWN.x - STATUE.x, TOP_SPAWN.y - STATUE.y);
// 中路出生處：在對角線上，離女神「上下路長度 − 8」
const MID_SPAWN = {
  x: STATUE.x + (SIDE_LEN - MID_SHORTER) / Math.SQRT2,
  y: STATUE.y - (SIDE_LEN - MID_SHORTER) / Math.SQRT2,
};
const SPAWNS = [TOP_SPAWN, MID_SPAWN, BOT_SPAWN];

/** 出生處→女神這條直線和城牆的交點（城門位置） */
function gateOn(from: Point): Point {
  const dx = from.x - STATUE.x;
  const dy = from.y - STATUE.y;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    const d = Math.hypot(STATUE.x + dx * m - C.x, STATUE.y + dy * m - C.y);
    if (d < WALL_R) lo = m;
    else hi = m;
  }
  return { x: STATUE.x + dx * lo, y: STATUE.y + dy * lo };
}
const GATES = SPAWNS.map(gateOn);

const NPCS: NpcDef[] = [
  // 靠左邊城牆排成一列（2026-12-03 使用者定），由溫泉往上：道具、武器、防具、飾品
  { shop: 'item', x: -28.2, y: 19.5, r: 0.6 },
  { shop: 'weapon', x: -28.2, y: 15.5, r: 0.6 },
  { shop: 'armor', x: -28.2, y: 11.5, r: 0.6 },
  { shop: 'accessory', x: -28.2, y: 7.5, r: 0.6 },
];

export const MAP_ROYAL_CITY: MapDef = {
  name: '王都・光輝大聖堂前線',
  corner: C,
  outerR: OUTER_R,
  wallR: WALL_R,
  wallHalf: 0.7,
  gates: GATES,
  gateHalf: 3.2,
  statue: STATUE,
  statueRadius: 2.2,
  spring: SPRING,
  spawns: SPAWNS,
  spawnSpread: 2,
  // 每路只有一個路徑點：城門
  lanes: GATES.map((g) => [g]),
  laneWidth: 5,
  npcs: NPCS,
  obstacles: [],
};

/** 是否在地圖（扇形）範圍內 */
export function insideArena(map: MapDef, x: number, y: number, margin = 0): boolean {
  const c = map.corner;
  return x >= c.x + margin && y <= c.y - margin && Math.hypot(x - c.x, y - c.y) <= map.outerR - margin;
}

/** 是否在城牆內（王都） */
export function insideWall(map: MapDef, x: number, y: number): boolean {
  return Math.hypot(x - map.corner.x, y - map.corner.y) < map.wallR;
}

/** 某一點是否在城門開口裡 */
export function atGate(map: MapDef, x: number, y: number, extra = 0): boolean {
  return map.gates.some((g) => Math.hypot(g.x - x, g.y - y) < map.gateHalf + extra);
}

/** 從 (x,y) 要走到 (tx,ty)：如果中間隔著城牆，先走到最近的城門；不用繞就回傳 null */
export function gateDetour(map: MapDef, x: number, y: number, tx: number, ty: number): Point | null {
  if (insideWall(map, x, y) === insideWall(map, tx, ty)) return null;
  if (atGate(map, x, y, 0.3)) return null;
  let best: Point | null = null;
  let bestD = Infinity;
  for (const g of map.gates) {
    const d = Math.hypot(g.x - x, g.y - y) + Math.hypot(g.x - tx, g.y - ty);
    if (d < bestD) {
      bestD = d;
      best = g;
    }
  }
  return best;
}

/** 每一路從出生處到女神的長度（數值驗證用） */
export function laneLength(map: MapDef, lane: number): number {
  const pts = [map.spawns[lane], ...map.lanes[lane], map.statue];
  let len = 0;
  for (let i = 0; i < pts.length - 1; i++) len += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
  return len;
}
