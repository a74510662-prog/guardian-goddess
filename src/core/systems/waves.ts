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
  // 測試模式：召喚 Boss（從中路出發，和第 10 波一樣）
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
          w.index += 1;
          w.phase = 'break';
          w.phaseEndsAt = now + BREAK_SECONDS;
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
  if (w.index >= w.total - 1 || ctx.s.time - w.waveStartTime < WAVE_TIME_LIMIT) return false;
  w.index += 1;
  startWave(ctx, waves);
  return true;
}

function startWave(ctx: Ctx, waves: WaveDef[]): void {
  const w = ctx.s.wave;
  w.phase = 'spawning';
  w.waveStartTime = ctx.s.time;
  w.queue = buildSpawnQueue(waves[w.index]);
  ctx.events.push({ type: 'waveStart', time: ctx.s.time, index: w.index, total: w.total });
}
