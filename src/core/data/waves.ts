import type { EnemyKind, SpawnEntry } from '../types';

export interface WaveDef {
  /** 每種敵人的數量 */
  units: Partial<Record<EnemyKind, number>>;
  /** 從第幾秒開始出怪、在幾秒內出完 */
  spawnDuration: number;
  /** 本波開放的路（索引對應 map.lanes：0 上、1 中、2 下） */
  gates: number[];
  /** 這一波敵人的血量、攻擊力倍率 */
  hpMult: number;
  atkMult: number;
  /** 每條路額外出現幾隻菁英（依序出現） */
  elitesPerGate?: number;
  /** Boss：從哪個城門、第幾秒出現 */
  boss?: { kind: EnemyKind; gate: number; at: number };
}

export const PREPARE_SECONDS = 5;
/** 2026-12-06 使用者：每波間隔增加 10 秒（提前清完的倒數 10→20、每波限時 60→70） */
export const BREAK_SECONDS = 20;
/** 2026-12-04 使用者：每波從第一隻怪出現起最多 WAVE_TIME_LIMIT 秒，時間到不論有沒有清完都直接出下一波；提前清完則倒數 BREAK_SECONDS */
export const WAVE_TIME_LIMIT = 70;

/** 路的索引（map.lanes）：0 上路、1 中路、2 下路。Boss 走中路 */
export const GATE_TOP = 0;
export const LANE_MID = 1;

/** 波次規則（人類第一關） */
export const WAVE_RULES = {
  count: 10,
  /** 第一波總敵人數，之後每波 ×growth */
  firstWaveEnemies: 100,
  countGrowth: 1.2,
  /** 敵人素質每波的倍率（複利成長） */
  hpGrowth: 1.08,
  atkGrowth: 1.05,
  /** 第 3 波每條路多 3 隻菁英 */
  eliteWave: 3,
  elitesPerGate: 3,
};

/** 第 n 波（1 起算）的敵人組成：越後面投斧手、土元素越多 */
function mixFor(n: number): { axe: number; elemental: number } {
  if (n <= 1) return { axe: 0.15, elemental: 0 };
  if (n === 2) return { axe: 0.2, elemental: 0 };
  if (n === 3) return { axe: 0.22, elemental: 0.02 };
  return { axe: 0.25, elemental: Math.min(0.1, 0.04 + 0.01 * (n - 4)) };
}

function makeWaves(): WaveDef[] {
  const r = WAVE_RULES;
  const out: WaveDef[] = [];
  for (let n = 1; n <= r.count; n++) {
    const total = Math.round(r.firstWaveEnemies * Math.pow(r.countGrowth, n - 1));
    const mix = mixFor(n);
    const axe = Math.round(total * mix.axe);
    const elemental = Math.round(total * mix.elemental);
    const units: Partial<Record<EnemyKind, number>> = { orcGrunt: total - axe - elemental, orcAxe: axe };
    if (elemental > 0) units.earthElemental = elemental;
    // 2026-12-04 使用者：每波不論數量都在 45 秒內出完（原本 40＋5×波數，第 10 波要 90 秒）
    const spawnDuration = 45;
    out.push({
      units, spawnDuration, gates: [0, 1, 2],
      hpMult: Math.pow(r.hpGrowth, n - 1), atkMult: Math.pow(r.atkGrowth, n - 1),
      elitesPerGate: n === r.eliteWave ? r.elitesPerGate : undefined,
      boss: n === r.count ? { kind: 'orcBerserker', gate: LANE_MID, at: spawnDuration * 0.3 } : undefined,
    });
  }
  return out;
}

/** 人類第一關：獸人＋土元素，10 波，最後一波 Boss 獸人戰士（雙斧女戰士） */
export const WAVES_CH1: WaveDef[] = makeWaves();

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
  const out: SpawnEntry[] = order.map((kind, i) => ({
    at: (i / Math.max(1, total - 1)) * def.spawnDuration,
    kind,
    gate: def.gates[i % def.gates.length],
  }));
  // 菁英：每條路依序出現（第 1 隻在 20%、第 2 隻 50%、第 3 隻 80%），各條路錯開 1.5 秒
  const ne = def.elitesPerGate ?? 0;
  for (let k = 0; k < ne; k++) {
    const base = def.spawnDuration * (ne === 1 ? 0.5 : 0.2 + (0.6 * k) / (ne - 1));
    def.gates.forEach((gate, gi) => out.push({ at: base + gi * 1.5, kind: 'orcGrunt', gate, elite: true }));
  }
  if (def.boss) out.push({ at: def.boss.at, kind: def.boss.kind, gate: def.boss.gate, boss: true });
  return out.sort((x, y) => x.at - y.at);
}
