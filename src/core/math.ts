export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** 輸入向量正規化：斜走時速度不會變成 1.41 倍 */
export function normalizeInput(dx: number, dy: number): [number, number] {
  const len = Math.hypot(dx, dy);
  if (len < 0.001) return [0, 0];
  if (len <= 1) return [dx, dy]; // 類比搖桿推一半 → 走一半速度
  return [dx / len, dy / len];
}
