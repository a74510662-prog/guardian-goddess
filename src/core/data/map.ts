// 人類第一關「王都城鎮」的地圖資料。規則層用它做碰撞，畫面層用它擺模型。
// 2026-12-03 改版（照使用者手繪草圖，第 3 版）：
// - 長方形地圖（寬 75、高 95）。右上角是獸人敵營，三路都從這裡出發：
//   上路沿上緣往左再沿左側往下、中路斜衝、下路沿右緣往下再沿下緣往左；上路和下路一樣長
// - 左下角是王都：以女神為圓心的弧形城牆（三個城門到女神一樣遠）、城內偏中間的女神、最左下角的溫泉（出生、復活、回血）、
//   沿左邊城牆排成一列的商人
// - 牆外全部是森林（之後放野怪）；目前除了城牆沒有任何阻礙物
// 座標：x 往右、y 往畫面下方。

import { ENEMY_MARCH_MULT } from '../constants';
import type { ShopId } from '../types';

export interface CircleObstacle {
  x: number;
  y: number;
  r: number;
  kind: 'pillar' | 'tree' | 'rock' | 'prop';
  /** 長條物件（長椅、毛巾架、倒木）：從 (x,y) 到 (x2,y2) 的膠囊形，r 是半寬 */
  x2?: number;
  y2?: number;
}

/**
 * 溫泉旁的場景物件（2026-12-04 批次007 定稿；2026-12-04 使用者：地圖物件加碰撞）
 * 位置相對溫泉中心；r＝碰撞半徑（0＝花草，可以踩過去）。畫面層 render/spring.ts 用 art 找圖。
 * 長條物件（長椅、毛巾架）用 half＝左右各延伸多少公尺，碰撞是膠囊形
 */
export const SPRING_DECOR: { art: string; dx: number; dy: number; r: number; half?: number }[] = [
  { art: 'spring_rock_big', dx: -1.0, dy: -7.6, r: 1.0 },
  { art: 'spring_fern', dx: 0.9, dy: -7.4, r: 0 },
  { art: 'spring_towel_rack', dx: 2.6, dy: -7.2, r: 0.4, half: 0.45 },
  { art: 'spring_bench', dx: 5.4, dy: -6.6, r: 0.42, half: 0.4 },
  { art: 'spring_herb_basket', dx: 3.9, dy: -7.9, r: 0 }, // 小籃子可以踩過去（有碰撞會和毛巾架夾出卡人的縫）
  { art: 'spring_brazier', dx: 7.0, dy: -1.6, r: 0.5 },
  { art: 'spring_bucket', dx: 6.8, dy: 1.0, r: 0.4 },
  { art: 'spring_jars', dx: 6.4, dy: 3.4, r: 0.45 },
  { art: 'spring_rocks_flowers', dx: 8.4, dy: 4.2, r: 0.8 },
  { art: 'spring_flowers', dx: 5.0, dy: 4.3, r: 0 },
  { art: 'spring_rock_mushroom', dx: 10.6, dy: -1.2, r: 0.7 },
  { art: 'spring_rock_spout', dx: 9.0, dy: 0.6, r: 0.85 },
  { art: 'spring_fern', dx: 8.6, dy: -3.4, r: 0 },
];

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

/** 野區據點（之後放野怪；怪的種類、獎勵、重生時間待定） */
export interface CampDef {
  id: 'A' | 'B' | 'C';
  x: number;
  y: number;
  /** 空地半徑（不種樹） */
  r: number;
  /** C＝靠近敵營的高風險據點 */
  danger: boolean;
}

export interface MapDef {
  name: string;
  /** 地圖範圍（長方形） */
  bounds: { x0: number; x1: number; y0: number; y1: number };
  /** 地圖左下角（王都所在的角落） */
  corner: Point;
  /** 弧形城牆的圓心（女神）：三個城門到女神一樣遠 */
  wallC: Point;
  /** 弧形城牆：離 wallC 的半徑與半厚度 */
  wallR: number;
  /** 城牆弧的起訖角度（從 wallC 量，0＝正上方、π/2＝正右方）：起點在地圖左緣、終點在地圖下緣 */
  wallA0: number;
  wallA1: number;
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
  /** 野區三個據點（2026-12-04 使用者定位置 A/B/C） */
  camps: CampDef[];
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

// 2026-12-03 使用者：地圖再大一些、城牆再往外，女神與溫泉不動（左下角固定，往右、往上加大約 25%）
// 2026-12-04 使用者：地圖再放大一點 → 一樣固定左下角，寬 75→90、高 95→113，城牆半徑 30→36
const BOUNDS = { x0: -30, x1: 60, y0: -75, y1: 38 };
const C: Point = { x: BOUNDS.x0, y: BOUNDS.y1 };
const STATUE: Point = { x: -10.5, y: 18 };
// 2026-12-03 使用者：三個城門到女神的距離統一 → 城牆改成以女神為圓心、半徑 30 的弧（地圖左緣到下緣）
const W: Point = STATUE;
const WALL_R = 36;
/** 弧和地圖左緣、下緣的交點角度 */
const WALL_A0 = Math.atan2(BOUNDS.x0 - W.x, Math.sqrt(WALL_R * WALL_R - (BOUNDS.x0 - W.x) ** 2));
const WALL_A1 = Math.atan2(Math.sqrt(WALL_R * WALL_R - (BOUNDS.y1 - W.y) ** 2), -(BOUNDS.y1 - W.y));
const SPRING = { x: -24, y: 32, r: 3.4, healPerSec: 0.12 };
/** 敵營（右上角）：三路的出生處 */
const BASE: Point = { x: BOUNDS.x1 - 6, y: BOUNDS.y0 + 6 };
/** 上路沿上緣走的高度、下路沿右緣走的位置 */
const TOP_Y = BOUNDS.y0 + 6;
const RIGHT_X = BOUNDS.x1 - 6;
/** 下路沿下緣往左走的高度（城門在弧上這個高度） */
const BOT_Y = 31;

/** 弧上 x 固定（往下走）的城門 */
function gateAtX(x: number): Point {
  return { x, y: W.y - Math.sqrt(WALL_R * WALL_R - (x - W.x) ** 2) };
}
/** 弧上 y 固定（往左走）的城門 */
function gateAtY(y: number): Point {
  return { x: W.x + Math.sqrt(WALL_R * WALL_R - (W.y - y) ** 2), y };
}
/** 出生處→女神這條直線和城牆的交點 */
function gateOnLine(from: Point): Point {
  const dx = from.x - STATUE.x;
  const dy = from.y - STATUE.y;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    const d = Math.hypot(STATUE.x + dx * m - W.x, STATUE.y + dy * m - W.y);
    if (d < WALL_R) lo = m;
    else hi = m;
  }
  return { x: STATUE.x + dx * lo, y: STATUE.y + dy * lo };
}
function pathLen(pts: Point[]): number {
  let len = 0;
  for (let i = 0; i < pts.length - 1; i++) len += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
  return len;
}

const BOT_LANE = [{ x: RIGHT_X, y: BOT_Y }, gateAtY(BOT_Y)];
const BOT_LEN = pathLen([BASE, ...BOT_LANE, STATUE]);
// 上路往下走的那一條線放在哪裡：調到和下路一樣長
function topLane(x: number): Point[] {
  return [{ x, y: TOP_Y }, gateAtX(x)];
}
let lo = C.x + 2;
let hi = STATUE.x;
for (let i = 0; i < 40; i++) {
  const m = (lo + hi) / 2;
  // x 越靠左（越小），路越長
  if (pathLen([BASE, ...topLane(m), STATUE]) > BOT_LEN) lo = m;
  else hi = m;
}
const TOP_LANE = topLane((lo + hi) / 2);
const MID_GATE = gateOnLine(BASE);
// 2026-12-04 使用者：中路只比上下路快 3 秒（原本直線快約 8.7 秒）→ 中路在城外中段繞兩個彎。
// 以獸人戰士（速度 2.7、城外行軍 ×ENEMY_MARCH_MULT）算：城外要多走的長度＝省下的秒數差。
// 兩個彎點在出生處→中路城門直線的 55%、70% 處，往兩側各偏 h（左右相反，像 S 形），和上下路保持約 7 公尺以上
const MID_FASTER_SEC = 3;
const MID_REF_SPEED = 2.7 * ENEMY_MARCH_MULT;
function midLane(h: number): Point[] {
  const dx = MID_GATE.x - BASE.x;
  const dy = MID_GATE.y - BASE.y;
  const len = Math.hypot(dx, dy);
  const px = -dy / len;
  const py = dx / len;
  return [
    { x: BASE.x + dx * 0.55 + px * h, y: BASE.y + dy * 0.55 + py * h },
    { x: BASE.x + dx * 0.7 - px * h, y: BASE.y + dy * 0.7 - py * h },
    MID_GATE,
  ];
}
// 上下路城外長度（城門→女神都是半徑 WALL_R，一樣長，不用算）
const SIDE_OUT = pathLen([BASE, ...BOT_LANE]);
const MID_OUT = SIDE_OUT - MID_FASTER_SEC * MID_REF_SPEED;
let mlo = 0;
let mhi = 40;
for (let i = 0; i < 40; i++) {
  const m = (mlo + mhi) / 2;
  if (pathLen([BASE, ...midLane(m)]) < MID_OUT) mlo = m;
  else mhi = m;
}
const MID_LANE = midLane((mlo + mhi) / 2);
const LANES = [TOP_LANE, MID_LANE, BOT_LANE];
const GATES = [TOP_LANE[1], MID_GATE, BOT_LANE[1]];
const SPAWNS = [BASE, BASE, BASE];

const NPCS: NpcDef[] = [
  // 靠左邊城牆排成一列（2026-12-03 使用者定），由溫泉往上：道具、武器、防具、飾品
  { shop: 'item', x: -28.2, y: 26.5, r: 0.6 },
  { shop: 'weapon', x: -28.2, y: 22.5, r: 0.6 },
  { shop: 'armor', x: -28.2, y: 18.5, r: 0.6 },
  { shop: 'accessory', x: -28.2, y: 14.5, r: 0.6 },
];

// 2026-12-04 使用者：野區留三個據點要放野怪（A 上路與中路之間、B 中路與下路之間、C 中路彎道旁靠近敵營的高風險點）
// 位置用 scripts 量過：空地邊緣離路邊至少 4.5 公尺、B 離城牆 5.5 公尺
const CAMPS: CampDef[] = [
  { id: 'A', x: -2, y: -42, r: 8, danger: false },
  { id: 'B', x: 38, y: 8, r: 8, danger: false },
  { id: 'C', x: 40, y: -42, r: 7, danger: true },
];

/** 有碰撞的場景物件（之後批次009 的樹、岩石也加在這裡） */
function decorObstacles(): CircleObstacle[] {
  const out: CircleObstacle[] = [];
  for (const d of SPRING_DECOR) {
    const x = SPRING.x + d.dx;
    const y = SPRING.y + d.dy;
    if (d.r <= 0) continue;
    const kind = d.art.includes('rock') ? 'rock' : 'prop';
    if (d.half) out.push({ x: x - d.half, y, x2: x + d.half, y2: y, r: d.r, kind });
    else out.push({ x, y, r: d.r, kind });
  }
  return out;
}

export const MAP_ROYAL_CITY: MapDef = {
  name: '王都・光輝大聖堂前線',
  bounds: BOUNDS,
  corner: C,
  wallC: W,
  wallR: WALL_R,
  wallA0: WALL_A0,
  wallA1: WALL_A1,
  wallHalf: 0.7,
  gates: GATES,
  gateHalf: 3.2,
  statue: STATUE,
  statueRadius: 2.2,
  spring: SPRING,
  spawns: SPAWNS,
  spawnSpread: 1.5,
  lanes: LANES,
  laneWidth: 5,
  npcs: NPCS,
  camps: CAMPS,
  obstacles: decorObstacles(),
};

/** 是否在地圖範圍內 */
export function insideArena(map: MapDef, x: number, y: number, margin = 0): boolean {
  const b = map.bounds;
  return x >= b.x0 + margin && x <= b.x1 - margin && y >= b.y0 + margin && y <= b.y1 - margin;
}

/** 是否在城牆內（王都） */
export function insideWall(map: MapDef, x: number, y: number): boolean {
  return Math.hypot(x - map.wallC.x, y - map.wallC.y) < map.wallR;
}

/** 某一點是否在城門開口裡 */
export function atGate(map: MapDef, x: number, y: number, extra = 0): boolean {
  return map.gates.some((g) => Math.hypot(g.x - x, g.y - y) < map.gateHalf + extra);
}

/** 從 (x,y) 要走到 (tx,ty)：如果中間隔著城牆，先走到最近的城門；不用繞就回傳 null */
export function gateDetour(map: MapDef, x: number, y: number, tx: number, ty: number): Point | null {
  if (insideWall(map, x, y) === insideWall(map, tx, ty)) return null;
  // 走到城門中心附近才算穿過（只碰到開口邊緣會被旁邊的牆擋住）
  if (map.gates.some((g) => Math.hypot(g.x - x, g.y - y) < 1)) return null;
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
