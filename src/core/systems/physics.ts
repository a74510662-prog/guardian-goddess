import type { MapDef } from '../data/map';
import type { GameState } from '../types';

interface Body {
  x: number;
  y: number;
}

/**
 * 把圓形單位推出石柱與神像。slide 不為 0 時，會額外往切線方向滑一點，
 * 讓正面撞到柱子的敵人能繞過去，不會卡死。
 */
export function resolveObstacles(s: GameState, map: MapDef, b: Body, radius: number, slide = 0): boolean {
  let hit = false;
  const st = s.statue;
  hit = pushOut(b, st.x, st.y, st.radius + radius, 0) || hit;
  for (const o of map.obstacles) {
    hit = pushOut(b, o.x, o.y, o.r + radius, slide) || hit;
  }
  for (const n of map.npcs) {
    hit = pushOut(b, n.x, n.y, n.r + radius, slide) || hit;
  }
  hit = resolveWall(map, b, radius) || hit;
  return hit;
}

/** 弧形城牆：城門以外的地方不能穿過，依目前在牆的哪一側推回去 */
export function resolveWall(map: MapDef, b: Body, radius: number): boolean {
  const c = map.corner;
  const dx = b.x - c.x;
  const dy = b.y - c.y;
  const d = Math.hypot(dx, dy);
  const t = map.wallHalf + radius;
  if (d < 1e-4 || Math.abs(d - map.wallR) >= t) return false;
  // 城門開口：開口中心兩側 gateHalf 以內可以通過（扣掉身體寬度）
  if (map.gates.some((g) => Math.hypot(g.x - b.x, g.y - b.y) < map.gateHalf - radius)) return false;
  const target = d < map.wallR ? map.wallR - t : map.wallR + t;
  b.x = c.x + (dx / d) * target;
  b.y = c.y + (dy / d) * target;
  return true;
}

function pushOut(b: Body, cx: number, cy: number, minDist: number, slide: number): boolean {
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
  }
  return true;
}

/** 不讓單位走出扇形地圖（左邊、下邊、外圍弧線） */
export function clampArena(map: MapDef, b: Body, radius: number): void {
  const c = map.corner;
  b.x = Math.max(c.x + radius, b.x);
  b.y = Math.min(c.y - radius, b.y);
  const dx = b.x - c.x;
  const dy = b.y - c.y;
  const d = Math.hypot(dx, dy);
  const max = map.outerR - radius;
  if (d > max) {
    b.x = c.x + (dx / d) * max;
    b.y = c.y + (dy / d) * max;
  }
}
