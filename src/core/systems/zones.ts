import { DT } from '../constants';
import { FIRE_MAGE } from '../data/heroes';
import { dist } from '../math';
import type { Enemy, Zone } from '../types';
import { applyMageBurn, damageEnemy, findEnemy, findHero, rollDamage, type Ctx } from './combat';

/** 持續性範圍效果：火焰龍捲風追著敵人跑、燃燒地面原地燒，每隔一段時間對範圍內敵人造成傷害 */
export function updateZones(ctx: Ctx): void {
  const s = ctx.s;
  const now = s.time;
  const keep: Zone[] = [];
  for (const z of s.zones) {
    if (now >= z.endAt) continue;
    // 天賦「火焰龍捲」：風暴越久越大
    if (z.growth && z.baseRadius && z.born !== undefined) z.radius = z.baseRadius * (1 + z.growth * (now - z.born));
    if (z.kind === 'fireStorm') moveStorm(ctx, z);
    // 天賦「炎獄漩渦」：風暴內敵人緩速（每 tick 刷新，離開後 0.2 秒恢復）
    if (z.slow) {
      for (const e of s.enemies) {
        if (e.hp <= 0 || !e.inside || dist(z.x, z.y, e.x, e.y) - e.radius > z.radius) continue;
        e.zoneSlow = now < e.zoneSlowUntil ? Math.max(e.zoneSlow, z.slow) : z.slow;
        e.zoneSlowUntil = now + 0.2;
      }
    }
    if (now >= z.nextTickAt) {
      z.nextTickAt += z.tickInterval;
      // 焦土（天賦）：不直接傷害，只點燃範圍內敵人（法師燃燒）
      const owner = z.kind === 'scorch' || z.kindle ? findHero(s, z.ownerId) : undefined;
      for (const e of s.enemies) {
        if (e.hp <= 0 || !e.inside) continue;
        if (dist(z.x, z.y, e.x, e.y) - e.radius > z.radius) continue;
        if (z.kind === 'scorch') {
          if (owner) applyMageBurn(owner, e, now);
          continue;
        }
        // 天賦「引火」：被風暴碰到的敵人燃燒
        if (z.kindle && owner) applyMageBurn(owner, e, now);
        const { amount, crit } = rollDamage(ctx, z.baseAtk, z.damageMult);
        damageEnemy(ctx, e, amount, crit, { time: now, sourceHeroId: z.ownerId, skill: z.kind });
      }
    }
    keep.push(z);
  }
  s.zones = keep;
}

/** 龍捲風：追最近的敵人（吸引效果 2026-12-06 取消，pull＝0） */
function moveStorm(ctx: Ctx, z: Zone): void {
  const s = ctx.s;
  let target = findEnemy(s, z.targetId);
  if (!target || !target.inside) {
    target = undefined;
    let best = FIRE_MAGE.fireStorm.seekRange;
    for (const e of s.enemies) {
      if (e.hp <= 0 || !e.inside) continue;
      const d = dist(z.x, z.y, e.x, e.y);
      if (d < best) {
        best = d;
        target = e;
      }
    }
    z.targetId = target?.id ?? 0;
  }
  // 2026-12-03 使用者：不再跟著法師；附近沒敵人就停在原地
  const goal = target;
  if (goal) {
    const dx = goal.x - z.x;
    const dy = goal.y - z.y;
    const len = Math.hypot(dx, dy);
    // 到目標身上就停住（靠吸力把周圍的敵人拉進來）
    if (len > 0.3) {
      const step = Math.min(len, z.speed * DT);
      z.x += (dx / len) * step;
      z.y += (dy / len) * step;
    }
  }
  const pullK = z.pull ?? FIRE_MAGE.fireStorm.pull;
  if (pullK > 0) pull(s.enemies, z, pullK);
}

function pull(enemies: Enemy[], z: Zone, strength: number): void {
  const reach = z.radius * 1.8;
  for (const e of enemies) {
    if (e.hp <= 0 || !e.inside) continue;
    const dx = z.x - e.x;
    const dy = z.y - e.y;
    const d = Math.hypot(dx, dy);
    if (d > reach || d < 0.35) continue;
    // 吸力：越靠近外圈越弱，耐擊退的敵人較不受影響
    const k = strength * (1 - d / reach) * (1 - e.knockResist) * DT;
    e.x += (dx / d) * k;
    e.y += (dy / d) * k;
  }
}
