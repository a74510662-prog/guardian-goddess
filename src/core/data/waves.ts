import type { EnemyKind, SpawnEntry } from '../types';

/** Boss 波的一隻 Boss 從哪一路、出怪時間的幾成時出場 */
export interface BossAppear {
  gate: number;
  /** 出怪時間（spawnDuration）的比例：0.15＝15% */
  frac: number;
}

/**
 * Boss 波（2026-12-08 使用者定：第 1 章 20 波、第 5／10／15／20 波是 Boss 波，同一位 Boss 三路依序各出一隻）。
 * 之後做好祖靈薩滿、咒幻師、鐵皮酋長的 Boss 版時：在 ENEMIES 加新的敵人種類、boss.ts 加招式，再把這裡的 kind 換掉即可。
 */
export interface BossWaveDef {
  /** 設計上這一波的 Boss（七之三之一第 4 點） */
  planned: string;
  /** 實際出場的敵人種類（還沒做的 Boss 暫時用獸人戰士頂替，數值照這一波） */
  kind: EnemyKind;
  /** 每隻的生命（有效生命：實際生命上限會再乘護甲補償，和舊 Boss 24000 的算法一樣）、攻擊、護甲（魔防同值） */
  hp: number;
  atk: number;
  armor: number;
  /** 每隻給的金錢、經驗（舊 Boss 的 1/3 × 1.5^(第幾次−1)） */
  gold: number;
  exp: number;
  /** 這次 Boss 波合計掉幾件（最後一隻倒下時掉，不是每隻都掉） */
  loot: number;
  /** 三路依序出場 */
  appear: BossAppear[];
  /** 2026-12-08 使用者：最後一波改成先出小怪、小怪全部清完（等 FINAL_BOSS_DELAY 秒）才三路同時出 Boss；appear 的時間比例不用 */
  afterMinions?: boolean;
}

export interface WaveDef {
  /** 每種敵人的數量 */
  units: Partial<Record<EnemyKind, number>>;
  /** 從第幾秒開始出怪、在幾秒內出完 */
  spawnDuration: number;
  /** 本波開放的路（索引對應 map.lanes：0 上、1 中、2 下） */
  gates: number[];
  /** 這一波敵人的血量、攻擊力倍率（Boss 不乘，Boss 用 boss 裡的數值） */
  hpMult: number;
  atkMult: number;
  /** 每條路額外出現幾隻菁英（依序出現） */
  elitesPerGate?: number;
  /** Boss 波 */
  boss?: BossWaveDef;
  /** 這一波結束（清完或限時到）後固定的整備秒數（不填＝清完倒數 BREAK_SECONDS、限時到直接出下一波） */
  prepAfter?: number;
}

export const PREPARE_SECONDS = 5;
/** 2026-12-06 使用者：每波間隔增加 10 秒（提前清完的倒數 10→20、每波限時 60→70） */
export const BREAK_SECONDS = 20;
/** 2026-12-04 使用者：每波從第一隻怪出現起最多 WAVE_TIME_LIMIT 秒，時間到不論有沒有清完都直接出下一波；提前清完則倒數 BREAK_SECONDS。
 *  2026-12-08 使用者：場上還有 Boss 時這個限時暫停（Boss 全倒才繼續倒數） */
export const WAVE_TIME_LIMIT = 70;
/** 2026-12-08 使用者：第 5／10／15 波（Boss 波）打完固定 30 秒整備時間 */
export const BOSS_PREP_SECONDS = 30;
/** 2026-12-08 使用者：第 20 波小怪清完後，緩衝幾秒才出 Boss（2～3 秒） */
export const FINAL_BOSS_DELAY = 2.5;

/** 路的索引（map.lanes）：0 上路、1 中路、2 下路。測試召喚的 Boss 走中路 */
export const GATE_TOP = 0;
export const LANE_MID = 1;

/**
 * 波次規則（人類第一關；2026-12-08 使用者：改 20 波，出怪曲線照開發指令七之三之一的表當模擬起點）
 * 每波數量＝100＋10×(波−1)；Boss 波小怪 ×0.6、Boss 後一波 ×0.85；血 ×1.06^(波−1)、攻 ×1.04^(波−1)
 */
export const WAVE_RULES = {
  count: 20,
  firstWaveEnemies: 100,
  /** 每波多幾隻（線性） */
  countStep: 10,
  /** Boss 波小怪倍率、Boss 後一波（喘息）倍率 */
  bossWaveMinionMult: 0.6,
  afterBossMult: 0.85,
  /** 敵人素質每波的倍率（複利成長） */
  hpGrowth: 1.06,
  atkGrowth: 1.04,
  /** 每段第 3 波每條路多 3 隻菁英 */
  eliteWaves: [3, 8, 13, 18],
  elitesPerGate: 3,
  /** 投斧手比例 0.15＋0.01×(波−1)，最多 30% */
  axeBase: 0.15,
  axeStep: 0.01,
  axeMax: 0.3,
  /** 土元素比例（%，第 1～20 波，照七之三之一的表） */
  elementalPct: [0, 0, 2, 2, 2, 4, 5, 6, 7, 8, 8, 9, 10, 11, 12, 12, 13, 14, 15, 16],
};

/** 三隻 Boss 依序出場：上路 15%、中路 40%、下路 65%（2026-12-08 使用者定案） */
const BOSS_APPEAR: BossAppear[] = [
  { gate: 0, frac: 0.15 },
  { gate: 1, frac: 0.4 },
  { gate: 2, frac: 0.65 },
];

/** 舊版單隻 Boss 的金錢、經驗（ENEMIES.orcBerserker：300／0）；每隻＝1/3 × 1.5^(第幾次−1) */
const OLD_BOSS_REWARD = { gold: 300, exp: 0 };
function bossReward(nth: number): { gold: number; exp: number } {
  const k = Math.pow(1.5, nth - 1) / 3;
  return { gold: Math.round(OLD_BOSS_REWARD.gold * k), exp: Math.round(OLD_BOSS_REWARD.exp * k) };
}

/**
 * 第 1 章 Boss 波（七之三之一第 4、5 點）。祖靈薩滿、咒幻師 Boss 版 2026-12-08 實作（systems/boss-orc.ts）；
 * 鐵皮酋長的 Boss 版還沒做 → 第 20 波暫時用獸人戰士頂替，數值照那一波。
 * 掉落：每次 Boss 波合計 1 件、第 20 波 2 件。
 */
export const BOSS_WAVES_CH1: Record<number, BossWaveDef> = {
  5: { planned: '獸人戰士', kind: 'orcBerserker', hp: 6000, atk: 25, armor: 40, ...bossReward(1), loot: 1, appear: BOSS_APPEAR },
  10: { planned: '祖靈薩滿', kind: 'orcShaman', hp: 9000, atk: 25, armor: 40, ...bossReward(2), loot: 1, appear: BOSS_APPEAR },
  15: { planned: '咒幻師', kind: 'orcHexer', hp: 14000, atk: 35, armor: 40, ...bossReward(3), loot: 1, appear: BOSS_APPEAR },
  20: { planned: '鐵皮酋長', kind: 'orcBerserker', hp: 22000, atk: 45, armor: 60, ...bossReward(4), loot: 2, appear: BOSS_APPEAR, afterMinions: true },
};

/** 第 n 波（1 起算）的敵人組成 */
function mixFor(n: number): { axe: number; elemental: number } {
  const r = WAVE_RULES;
  return {
    axe: Math.min(r.axeMax, r.axeBase + r.axeStep * (n - 1)),
    elemental: (r.elementalPct[Math.min(r.elementalPct.length, n) - 1] ?? 0) / 100,
  };
}

function makeWaves(bosses: Record<number, BossWaveDef>): WaveDef[] {
  const r = WAVE_RULES;
  const out: WaveDef[] = [];
  for (let n = 1; n <= r.count; n++) {
    const boss = bosses[n];
    const countMult = boss ? r.bossWaveMinionMult : bosses[n - 1] ? r.afterBossMult : 1;
    const total = Math.round((r.firstWaveEnemies + r.countStep * (n - 1)) * countMult);
    const mix = mixFor(n);
    const axe = Math.round(total * mix.axe);
    const elemental = Math.round(total * mix.elemental);
    const units: Partial<Record<EnemyKind, number>> = { orcGrunt: total - axe - elemental, orcAxe: axe };
    if (elemental > 0) units.earthElemental = elemental;
    // 2026-12-04 使用者：每波不論數量都在 45 秒內出完
    const spawnDuration = 45;
    out.push({
      units, spawnDuration, gates: [0, 1, 2],
      hpMult: Math.pow(r.hpGrowth, n - 1), atkMult: Math.pow(r.atkGrowth, n - 1),
      elitesPerGate: r.eliteWaves.includes(n) ? r.elitesPerGate : undefined,
      boss,
      // 最後一波沒有下一波，不用整備
      prepAfter: boss && n < r.count ? BOSS_PREP_SECONDS : undefined,
    });
  }
  return out;
}

/** 人類第一關：獸人＋土元素，20 波，第 5／10／15／20 波 Boss（三路依序各一隻） */
export const WAVES_CH1: WaveDef[] = makeWaves(BOSS_WAVES_CH1);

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
  // Boss：三路依序出場（上 15%、中 40%、下 65%）；最後一波（afterMinions）改由 systems/waves.ts 在小怪清完後出
  if (def.boss && !def.boss.afterMinions) for (const a of def.boss.appear) out.push({ at: def.spawnDuration * a.frac, kind: def.boss.kind, gate: a.gate, boss: true });
  return out.sort((x, y) => x.at - y.at);
}
