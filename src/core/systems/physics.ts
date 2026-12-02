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
  return hit;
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

export function clampArena(map: MapDef, b: Body, radius: number): void {
  const max = map.arenaRadius - radius;
  const d = Math.hypot(b.x, b.y);
  if (d > max) {
    b.x = (b.x / d) * max;
    b.y = (b.y / d) * max;
  }
}
