import { posternOffset, type MapDef } from '../data/map';
import type { GameState } from '../types';

interface Body {
  x: number;
  y: number;
}

/**
 * 把圓形單位推出石柱與神像。slide 不為 0 時，會額外往切線方向滑一點，
 * 讓正面撞到柱子的敵人能繞過去，不會卡死。
 */
export function resolveObstacles(s: GameState, map: MapDef, b: Body, radius: number, slide = 0, move?: { x: number; y: number }): boolean {
  let hit = false;
  const st = s.statue;
  hit = pushOut(b, st.x, st.y, st.radius + radius, 0, move) || hit;
  for (const o of map.obstacles) {
    // 長條物件：推離線段上最近的點（膠囊形）
    let cx = o.x;
    let cy = o.y;
    if (o.x2 !== undefined && o.y2 !== undefined) {
      const sx = o.x2 - o.x;
      const sy = o.y2 - o.y;
      const t = Math.max(0, Math.min(1, ((b.x - o.x) * sx + (b.y - o.y) * sy) / (sx * sx + sy * sy || 1)));
      cx = o.x + sx * t;
      cy = o.y + sy * t;
    }
    // 粗篩：離很遠的不用算（之後森林有幾百棵樹）
    if (Math.abs(cx - b.x) > o.r + radius + 1 || Math.abs(cy - b.y) > o.r + radius + 1) continue;
    hit = pushOut(b, cx, cy, o.r + radius, slide, move) || hit;
  }
  for (const n of map.npcs) {
    hit = pushOut(b, n.x, n.y, n.r + radius, slide, move) || hit;
  }
  hit = resolveWall(map, b, radius) || hit;
  return hit;
}

/** 弧形城牆：城門以外的地方不能穿過，依目前在牆的哪一側推回去 */
export function resolveWall(map: MapDef, b: Body, radius: number): boolean {
  const c = map.wallC;
  const dx = b.x - c.x;
  const dy = b.y - c.y;
  const d = Math.hypot(dx, dy);
  const t = map.wallHalf + radius;
  if (d < 1e-4 || Math.abs(d - map.wallR) >= t) return false;
  // 城門開口：開口中心兩側 gateHalf 以內可以通過（扣掉身體寬度）
  if (map.gates.some((g) => Math.hypot(g.x - b.x, g.y - b.y) < map.gateHalf - radius)) return false;
  // 小門（2026-12-08）：沿著穿牆通道判斷，通道寬 posternHalf 兩側扣掉身體寬度；敵人身體夠小也一樣過得去
  if (map.posterns.some((q) => posternOffset(map, q, b.x, b.y) < map.posternHalf - radius)) return false;
  // 小門門框導引：頂到小門旁 POSTERN_FUNNEL 以內的牆時，往門口中線滑一點（每次最多 0.15 公尺），
  // 手動斜著走也進得去；主要是沿著牆走的話滑不贏，會照常走過去
  const POSTERN_FUNNEL = 0.8;
  for (const q of map.posterns) {
    const lim = map.posternHalf - radius;
    const off = posternOffset(map, q, b.x, b.y);
    if (off >= lim + POSTERN_FUNNEL) continue;
    const ux = (q.x - c.x) / map.wallR;
    const uy = (q.y - c.y) / map.wallR;
    const cross = dx * uy - dy * ux;
    const step = Math.min(0.15, off - lim + 0.02) * Math.sign(cross);
    b.x -= uy * step;
    b.y += ux * step;
    if (posternOffset(map, q, b.x, b.y) < lim) return false;
  }
  const target = d < map.wallR ? map.wallR - t : map.wallR + t;
  b.x = c.x + (dx / d) * target;
  b.y = c.y + (dy / d) * target;
  return true;
}

/**
 * move：英雄這一步想走的方向。正面撞上物件時，往「比較接近想走的方向」那一側滑開，
 * 不會卡在圓形物件正前方（2026-12-04 加物件碰撞）
 */
function pushOut(b: Body, cx: number, cy: number, minDist: number, slide: number, move?: { x: number; y: number }): boolean {
  const dx = b.x - cx;
  const dy = b.y - cy;
  const d = Math.hypot(dx, dy);
  if (d >= minDist) return false;
  if (d < 1e-4) {
    b.x = cx + minDist;
    return true;
  }
  const nx = dx / d;
  const ny = dy / d;
  b.x = cx + nx * minDist;
  b.y = cy + ny * minDist;
  if (slide !== 0) {
    b.x += -ny * slide;
    b.y += nx * slide;
  } else if (move && (move.x !== 0 || move.y !== 0)) {
    // 只有「往物件裡面走」才需要滑：切線方向取和移動方向同側的那一邊
    const into = -(move.x * nx + move.y * ny);
    if (into > 0) {
      const side = move.x * -ny + move.y * nx >= 0 ? 1 : -1;
      const amt = Math.min(0.06, into * 0.6);
      b.x += -ny * side * amt;
      b.y += nx * side * amt;
    }
  }
  return true;
}

/** 不讓單位走出長方形地圖 */
export function clampArena(map: MapDef, b: Body, radius: number): void {
  const r = map.bounds;
  b.x = Math.max(r.x0 + radius, Math.min(r.x1 - radius, b.x));
  b.y = Math.max(r.y0 + radius, Math.min(r.y1 - radius, b.y));
}
