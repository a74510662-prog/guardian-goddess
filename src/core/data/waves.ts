import type { EnemyKind, SpawnEntry } from '../types';

export interface WaveDef {
  /** 每種敵人的數量 */
  units: Partial<Record<EnemyKind, number>>;
  /** 從第幾秒開始出怪、在幾秒內出完 */
  spawnDuration: number;
  /** 本波開放的城門（索引對應 map.gateAngles） */
  gates: number[];
}

export const PREPARE_SECONDS = 5;
export const BREAK_SECONDS = 10;

/** 人類第一關：獸人＋土元素 */
export const WAVES_CH1: WaveDef[] = [
  { units: { orcGrunt: 12 }, spawnDuration: 22, gates: [0, 2] },
  { units: { orcGrunt: 16, orcAxe: 4 }, spawnDuration: 25, gates: [0, 1, 2] },
  { units: { orcGrunt: 20, orcAxe: 8 }, spawnDuration: 28, gates: [0, 1, 2, 3] },
  { units: { orcGrunt: 14, orcAxe: 6, earthElemental: 3 }, spawnDuration: 28, gates: [1, 3] },
  { units: { orcGrunt: 18, orcAxe: 7, earthElemental: 4 }, spawnDuration: 30, gates: [0, 1, 2, 3] },
  { units: { orcGrunt: 22, orcAxe: 8, earthElemental: 6 }, spawnDuration: 32, gates: [0, 1, 2, 3] },
];

/** 把波次定義展開成出怪時間表（固定規則，不用亂數，連線時各端一致） */
export function buildSpawnQueue(def: WaveDef): SpawnEntry[] {
  // 依比例交錯排列，避免同種怪全部擠在一起
  const kinds = Object.entries(def.units) as [EnemyKind, number][];
  const total = kinds.reduce((s, [, n]) => s + n, 0);
  const order: EnemyKind[] = [];
  const placed = new Map<EnemyKind, number>();
  for (let i = 0; i < total; i++) {
    let best: EnemyKind = kinds[0][0];
    let bestScore = Infinity;
    for (const [k, n] of kinds) {
      const p = placed.get(k) ?? 0;
      if (p >= n) continue;
      const score = (p + 0.5) / n; // 越落後越優先
      if (score < bestScore) {
        bestScore = score;
        best = k;
      }
    }
    placed.set(best, (placed.get(best) ?? 0) + 1);
    order.push(best);
  }
  return order.map((kind, i) => ({
    at: (i / Math.max(1, total - 1)) * def.spawnDuration,
    kind,
    gate: def.gates[i % def.gates.length],
  }));
}
