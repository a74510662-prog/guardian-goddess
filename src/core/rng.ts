import type { GameState } from './types';

/** 可設種子的亂數（mulberry32），狀態存在 GameState 裡，連線時各端算出一樣的結果 */
export function random(state: GameState): number {
  let t = (state.rng = (state.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function randRange(state: GameState, min: number, max: number): number {
  return min + (max - min) * random(state);
}
