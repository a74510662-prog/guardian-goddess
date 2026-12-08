import type { MapDef } from '../data/map';
import { DT } from '../constants';
import { BREAK_SECONDS, LANE_MID, WAVE_TIME_LIMIT, buildSpawnQueue, type WaveDef } from '../data/waves';
import type { Ctx } from './combat';
import { spawnEnemy } from './enemies';

export function updateWaves(ctx: Ctx, map: MapDef, waves: WaveDef[]): void {
  const s = ctx.s;
  const w = s.wave;
  const now = s.time;
  if (w.phase === 'victory' || w.phase === 'defeat') return;
  // 測試模式：召喚 Boss（從中路出發，用 ENEMIES 的舊數值）
  while ((w.testBosses ?? 0) > 0) {
    w.testBosses! -= 1;
    spawnEnemy(ctx, map, { at: 0, kind: 'orcBerserker', gate: LANE_MID, boss: true }, waves[w.index]);
  }
  // 測試模式：暫停出怪——波次時間整個停住（不出怪、不會時間到換下一波、休息倒數也不走）
  if (w.spawnPaused) {
    w.waveStartTime += DT;
    w.phaseEndsAt += DT;
    if (w.phase === 'spawning' || w.phase === 'prepare' || w.phase === 'break') return;
  }
  // 2026-12-08 使用者：場上還有 Boss 時，本波 70 秒限時暫停（Boss 全倒後才繼續倒數）
  if ((w.phase === 'spawning' || w.phase === 'clearing') && s.enemies.some((e) => e.boss && e.hp > 0)) {
    w.limitPaused = (w.limitPaused ?? 0) + DT;
  }
  switch (w.phase) {
    case 'prepare':
    case 'break':
      if (now >= w.phaseEndsAt) startWave(ctx, waves);
      break;
    case 'spawning': {
      const elapsed = now - w.waveStartTime;
      if (timeUp(ctx, waves)) break;
      while (w.queue.length > 0 && w.queue[0].at <= elapsed) {
        const entry = w.queue.shift()!;
        spawnEnemy(ctx, map, entry, waves[w.index]);
      }
      if (w.queue.length === 0) w.phase = 'clearing';
      break;
    }
    case 'clearing':
      if (timeUp(ctx, waves)) break;
      if (s.enemies.every((e) => e.hp <= 0 || e.camp)) {
        ctx.events.push({ type: 'waveClear', time: now, index: w.index });
        if (w.index >= w.total - 1) {
          w.phase = 'victory';
          ctx.events.push({ type: 'victory', time: now });
        } else {
          // Boss 波（第 5／10／15 波）打完固定 30 秒整備；一般波提前清完倒數 20 秒
          const prep = waves[w.index].prepAfter;
          w.index += 1;
          w.phase = 'break';
          w.phaseEndsAt = now + (prep ?? BREAK_SECONDS);
          w.prepBreak = prep !== undefined;
        }
      }
      break;
    default:
      break;
  }
}

/** 這波已經 WAVE_TIME_LIMIT 秒：還沒清完也直接出下一波（最後一波沒有下一波，要清完才勝利） */
function timeUp(ctx: Ctx, waves: WaveDef[]): boolean {
  const w = ctx.s.wave;
  if (w.index >= w.total - 1 || ctx.s.time - w.waveStartTime - (w.limitPaused ?? 0) < WAVE_TIME_LIMIT) return false;
  // Boss 波限時到（Boss 已全倒、小怪還沒清完）：一樣進 30 秒整備，剩下的小怪留在場上
  const prep = waves[w.index].prepAfter;
  w.index += 1;
  if (prep !== undefined) {
    w.phase = 'break';
    w.phaseEndsAt = ctx.s.time + prep;
    w.prepBreak = true;
    return true;
  }
  startWave(ctx, waves);
  return true;
}

function startWave(ctx: Ctx, waves: WaveDef[]): void {
  const w = ctx.s.wave;
  w.phase = 'spawning';
  w.waveStartTime = ctx.s.time;
  w.limitPaused = 0;
  w.prepBreak = false;
  w.queue = buildSpawnQueue(waves[w.index]);
  ctx.events.push({ type: 'waveStart', time: ctx.s.time, index: w.index, total: w.total });
}
