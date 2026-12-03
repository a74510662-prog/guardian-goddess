import type { MapDef } from '../data/map';
import { BREAK_SECONDS, WAVE_TIME_LIMIT, buildSpawnQueue, type WaveDef } from '../data/waves';
import type { Ctx } from './combat';
import { spawnEnemy } from './enemies';

export function updateWaves(ctx: Ctx, map: MapDef, waves: WaveDef[]): void {
  const s = ctx.s;
  const w = s.wave;
  const now = s.time;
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
      if (s.enemies.every((e) => e.hp <= 0)) {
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
