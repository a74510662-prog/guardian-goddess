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
 * 溫泉旁的場景物件（2026-12-04 批次007 定稿；2026-12-04 使用者：地圖物件加碰撞；溫泉縮小後位置 ×0.9；2026-12-04 使用者：物件等比例縮小 20% 並往左下靠齊 → 位置、碰撞再 ×0.8）
 * 位置相對溫泉中心；r＝碰撞半徑（0＝花草，可以踩過去）。畫面層 render/spring.ts 用 art 找圖。
 * 長條物件（長椅、毛巾架）用 half＝左右各延伸多少公尺，碰撞是膠囊形
 */
export const SPRING_DECOR: { art: string; dx: number; dy: number; r: number; half?: number }[] = [
  // 2026-12-04 使用者位置參考圖（未命名.png）＋「兩個兩個靠齊、再縮小、火盆放池子右下角靠近一點」：
  // 用品兩兩並排；石頭四顆：西側、左下、正下方、右下；東北往女神的通道保持空
  // 左上：毛巾架＋藥草籃
  { art: 'spring_towel_rack', dx: -2.7, dy: -4.1, r: 0.27, half: 0.31 },
  { art: 'spring_herb_basket', dx: -1.75, dy: -4.1, r: 0 }, // 小籃子可以踩過去
  // 正上方：蕨類＋長椅
  { art: 'spring_fern', dx: -0.3, dy: -4.5, r: 0 },
  { art: 'spring_bench', dx: 0.75, dy: -4.5, r: 0.29, half: 0.27 },
  // 右邊：水桶＋陶罐
  { art: 'spring_bucket', dx: 4.4, dy: 0.6, r: 0.27 },
  { art: 'spring_jars', dx: 5.2, dy: 0.6, r: 0.31 },
  // 池子右下角：火盆＋花叢
  { art: 'spring_brazier', dx: 2.9, dy: 2.9, r: 0.34 },
  { art: 'spring_flowers', dx: 3.8, dy: 2.9, r: 0 },
  // 石頭：西側（旁邊一叢蕨類）、左下、正下方、右下
  { art: 'spring_rock_big', dx: -6.4, dy: -1.9, r: 0.68 },
  { art: 'spring_fern', dx: -5.4, dy: -2.5, r: 0 },
  { art: 'spring_rock_spout', dx: -5.7, dy: 2.3, r: 0.58 },
  { art: 'spring_rocks_flowers', dx: -1.9, dy: 4.6, r: 0.54 },
  { art: 'spring_rock_mushroom', dx: 3.9, dy: 4.4, r: 0.48 },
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
  /**
   * 小門（2026-12-08 使用者：兩道城牆再開個小出口直接前往野區）：比城門窄，不算在 gates 裡
   * （波次出怪用 gate 索引 0～2）。toward＝小門外通往的野區據點（畫面畫一條小徑）
   */
  posterns: (Point & { toward: Point })[];
  posternHalf: number;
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
// 2026-12-04 使用者：地圖改正方形、以現在的長度（高 113）為邊長 → 一樣固定左下角，往右加寬 90→113
const BOUNDS = { x0: -30, x1: 83, y0: -75, y1: 38 };
const C: Point = { x: BOUNDS.x0, y: BOUNDS.y1 };
const STATUE: Point = { x: -10.5, y: 18 };
// 2026-12-03 使用者：三個城門到女神的距離統一 → 城牆改成以女神為圓心、半徑 30 的弧（地圖左緣到下緣）
const W: Point = STATUE;
// 2026-12-04 使用者：城牆再內縮 20%（36→28.8）
const WALL_R = 28.8;
/** 弧和地圖左緣、下緣的交點角度 */
const WALL_A0 = Math.atan2(BOUNDS.x0 - W.x, Math.sqrt(WALL_R * WALL_R - (BOUNDS.x0 - W.x) ** 2));
const WALL_A1 = Math.atan2(Math.sqrt(WALL_R * WALL_R - (BOUNDS.y1 - W.y) ** 2), -(BOUNDS.y1 - W.y));
// 2026-12-04 使用者：溫泉範圍縮小（使用者截圖：縮到原本水面約 0.72 處）→ 半徑 3.4→2.5，周圍裝飾位置 ×0.9（×0.82 物件之間太擠會卡人）
// 2026-12-04 使用者：溫泉也縮小 20%（半徑 2.5→2.0）並靠左城牆貼齊（池子圖左緣碰到城牆內面 x=-30）
// 2026-12-04 使用者位置參考圖：池子離開城牆，西邊與南邊留給石頭，往女神（東北）留一條通道
const SPRING = { x: -21.9, y: 32, r: 2.0, healPerSec: 0.12 };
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
  // 2026-12-04 地圖改正方形、城牆內縮後重新找位置（離三條路與城牆都最遠的空地；C 離敵營約 36 公尺）
  { id: 'A', x: 2.5, y: -33.5, r: 8, danger: false },
  { id: 'B', x: 48, y: 13, r: 8, danger: false },
  { id: 'C', x: 56.5, y: -39.5, r: 7, danger: true },
];

/**
 * 小門（2026-12-08 使用者：「兩道城牆的地方再開個小出口讓玩家可以直接前往野區」）
 * 上路～中路那段牆開一個對著野區 A、中路～下路那段牆開一個對著野區 B：開在牆上離據點最近的點（女神→據點方向），
 * 走出去一直線就到空地。英雄（半徑 0.45～0.55）可通過。
 * 半寬 2.2：2026-12-08 使用者實玩後說「太窄，要加寬」（原本 1.6＝城門 3.2 的一半）
 */
const POSTERN_HALF = 2.2;
const POSTERNS = CAMPS.filter((c) => c.id === 'A' || c.id === 'B').map((c) => {
  const d = Math.hypot(c.x - W.x, c.y - W.y);
  return { x: W.x + ((c.x - W.x) / d) * WALL_R, y: W.y + ((c.y - W.y) / d) * WALL_R, toward: { x: c.x, y: c.y } };
});

/**
 * 森林（批次009 HUM-E11～E13，2026-12-04 使用者：森林樹木、草地、靜態花草；物件要有碰撞）
 * 只種在城牆外、地圖範圍內，避開三條路（路邊再留 2.5 公尺）、城門、敵營出生處、野區據點空地。
 * r＝碰撞半徑（樹幹／岩石），0＝花草可以踩過去；s＝圖的高度（公尺）。畫面層 render/forest.ts 用 art 找圖。
 */
export interface ForestDecor {
  art: string;
  x: number;
  y: number;
  r: number;
  s: number;
  /** 倒木：膠囊形，左右各延伸 half 公尺 */
  half?: number;
}
const FOREST_KINDS: { art: string; r: number; s: number; half?: number; w: number; big?: boolean }[] = [
  // 2026-12-05 使用者：樹維持擋路，但整體縮小 30%（高度、碰撞半徑都 ×0.7）
  { art: 'tree_oak', r: 0.53, s: 4.34, w: 5, big: true },
  { art: 'tree_pine', r: 0.42, s: 4.76, w: 4, big: true },
  { art: 'tree_birch', r: 0.35, s: 4.2, w: 3, big: true },
  { art: 'tree_ancient', r: 0.77, s: 4.9, w: 1, big: true },
  { art: 'tree_round', r: 0.49, s: 3.92, w: 3, big: true },
  { art: 'tree_cluster', r: 0.84, s: 4.2, w: 2, big: true },
  { art: 'bush_round', r: 0.8, s: 1.7, w: 3 },
  { art: 'bush_berry', r: 0.8, s: 1.7, w: 2 },
  { art: 'log_mossy', r: 0.5, s: 1.3, half: 0.9, w: 1 },
  { art: 'stump', r: 0.6, s: 1.2, w: 2 },
  { art: 'rock_big', r: 0.95, s: 1.8, w: 2 },
  { art: 'rock_group', r: 1.0, s: 1.6, w: 2 },
];
const FLORA = ['grass_short', 'grass_tall', 'flower_white', 'flower_yellow', 'fern', 'mushrooms', 'reeds', 'pebbles'];

function forestDecor(): ForestDecor[] {
  let seed = 20261204;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const totalW = FOREST_KINDS.reduce((a, k) => a + k.w, 0);
  const pick = () => {
    let t = rnd() * totalW;
    for (const k of FOREST_KINDS) if ((t -= k.w) < 0) return k;
    return FOREST_KINDS[0];
  };
  const lanePts = LANES.map((l, i) => [SPAWNS[i], ...l]);
  const laneDist = (p: Point) => {
    let d = Infinity;
    for (const pts of lanePts) for (let i = 0; i < pts.length - 1; i++) d = Math.min(d, distToSegment(p, pts[i], pts[i + 1]));
    return d;
  };
  const out: ForestDecor[] = [];
  const free = (p: Point, r: number, solid: boolean) => {
    if (p.x < BOUNDS.x0 + r || p.x > BOUNDS.x1 - r || p.y < BOUNDS.y0 + r || p.y > BOUNDS.y1 - r) return false;
    if (Math.hypot(p.x - W.x, p.y - W.y) < WALL_R + 3 + r) return false;
    if (laneDist(p) < 2.5 + 2.5 + r) return false;
    if (Math.hypot(p.x - BASE.x, p.y - BASE.y) < 9 + r) return false;
    if (CAMPS.some((c) => Math.hypot(p.x - c.x, p.y - c.y) < c.r + 1.5 + r)) return false;
    if (GATES.some((g) => Math.hypot(p.x - g.x, p.y - g.y) < 8 + r)) return false;
    // 小門口與小門→野區的小徑不長樹（小徑兩側各留 4 公尺；鏡頭在南方，太近的樹冠會把小徑蓋掉）
    if (POSTERNS.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 5 + r || distToSegment(p, q, q.toward) < 4 + r)) return false;
    // 有碰撞的東西彼此至少留 2.2 公尺走道，英雄不會被夾住
    if (solid) return !out.some((o) => o.r > 0 && Math.hypot(p.x - o.x, p.y - o.y) < o.r + r + 2.2 + (o.half ?? 0));
    return !out.some((o) => Math.hypot(p.x - o.x, p.y - o.y) < Math.max(o.r, 0.6) + 0.6);
  };
  // 樹與岩石：成群（樹林），群與群之間是空地
  for (let tries = 0, n = 0; n < 190 && tries < 8000; tries++) {
    const k = pick();
    const p = { x: BOUNDS.x0 + rnd() * (BOUNDS.x1 - BOUNDS.x0), y: BOUNDS.y0 + rnd() * (BOUNDS.y1 - BOUNDS.y0) };
    // 用低頻雜訊決定這裡是不是樹林
    const dense = Math.sin(p.x * 0.16 + 1.3) * Math.cos(p.y * 0.13 - 0.7) + Math.sin((p.x + p.y) * 0.07);
    if (k.big && dense < -0.2 && rnd() < 0.8) continue;
    if (!free(p, k.r + (k.half ?? 0), true)) continue;
    out.push({ art: k.art, x: p.x, y: p.y, r: k.r, s: k.s * (0.88 + rnd() * 0.24), half: k.half });
    n++;
  }
  // 花草（沒有碰撞）：路邊也可以長
  for (let tries = 0, n = 0; n < 330 && tries < 5000; tries++) {
    const p = { x: BOUNDS.x0 + rnd() * (BOUNDS.x1 - BOUNDS.x0), y: BOUNDS.y0 + rnd() * (BOUNDS.y1 - BOUNDS.y0) };
    if (Math.hypot(p.x - W.x, p.y - W.y) < WALL_R + 1.5) continue;
    if (laneDist(p) < 3) continue;
    if (CAMPS.some((c) => Math.hypot(p.x - c.x, p.y - c.y) < c.r * 0.75)) continue;
    if (!free({ x: p.x, y: p.y }, 0, false) && laneDist(p) >= 5.5) continue;
    const art = FLORA[Math.floor(rnd() * FLORA.length)];
    out.push({ art, x: p.x, y: p.y, r: 0, s: 0.7 + rnd() * 0.5 });
    n++;
  }
  return out;
}
export const FOREST_DECOR = forestDecor();

/** 有碰撞的場景物件（溫泉旁的裝飾＋森林的樹、岩石） */
function decorObstacles(): CircleObstacle[] {
  const out: CircleObstacle[] = [];
  for (const d of FOREST_DECOR) {
    if (d.r <= 0) continue;
    const kind = d.art.startsWith('tree') ? 'tree' : d.art.startsWith('rock') ? 'rock' : 'prop';
    if (d.half) out.push({ x: d.x - d.half, y: d.y, x2: d.x + d.half, y2: d.y, r: d.r, kind });
    else out.push({ x: d.x, y: d.y, r: d.r, kind });
  }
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
  posterns: POSTERNS,
  posternHalf: POSTERN_HALF,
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

/**
 * 小門開口是一條穿過牆的「通道」：離「女神→小門中心」這條線的垂直距離 < posternHalf 就算在開口裡
 * （小門窄，用圓形判斷的話身體幾乎要正對中心才進得去）。回傳垂直距離，背對小門回傳 Infinity
 */
export function posternOffset(map: MapDef, q: Point, x: number, y: number): number {
  const ux = q.x - map.wallC.x;
  const uy = q.y - map.wallC.y;
  const ul = Math.hypot(ux, uy) || 1;
  const px = x - map.wallC.x;
  const py = y - map.wallC.y;
  if (px * ux + py * uy <= 0) return Infinity;
  return Math.abs(px * uy - py * ux) / ul;
}

/**
 * 從 (x,y) 要走到 (tx,ty)：如果中間隔著城牆，先走到最近的城門；不用繞就回傳 null。
 * posterns：小門也算（英雄的自動移動用；敵人照舊只走三個城門，2026-12-08 使用者還沒決定敵人要不要走小門）
 */
export function gateDetour(map: MapDef, x: number, y: number, tx: number, ty: number, posterns = true): Point | null {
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
  if (posterns) {
    const side = insideWall(map, x, y) ? -1 : 1; // 自己在牆內（-1）或牆外（1）
    const STEP = map.wallHalf + 1.1; // 小門前後的集合點離牆中線多遠
    for (const q of map.posterns) {
      const d = Math.hypot(q.x - x, q.y - y) + Math.hypot(q.x - tx, q.y - ty);
      if (d >= bestD) continue;
      bestD = d;
      const ux = (q.x - map.wallC.x) / map.wallR;
      const uy = (q.y - map.wallC.y) / map.wallR;
      const rd = Math.hypot(x - map.wallC.x, y - map.wallC.y) - map.wallR;
      // 已經對準通道、貼近牆：直接往另一側的出口走；否則先走到自己這一側的門口正前方
      const aligned = posternOffset(map, q, x, y) < Math.max(0.3, map.posternHalf - 1.1) && Math.abs(rd) < STEP + 0.6;
      const k = aligned ? -side * STEP : side * STEP;
      best = { x: q.x + ux * k, y: q.y + uy * k };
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
