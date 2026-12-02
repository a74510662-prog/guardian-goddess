import { DT } from '../constants';
import { FIRE_MAGE } from '../data/heroes';
import { dist } from '../math';
import type { Enemy, Zone } from '../types';
import { damageEnemy, findEnemy, rollDamage, type Ctx } from './combat';

/** 持續性範圍效果：火焰龍捲風追著敵人跑、燃燒地面原地燒，每隔一段時間對範圍內敵人造成傷害 */
export function updateZones(ctx: Ctx): void {
  const s = ctx.s;
  const now = s.time;
  const keep: Zone[] = [];
  for (const z of s.zones) {
    if (now >= z.endAt) continue;
    if (z.kind === 'fireStorm') moveStorm(ctx, z);
    if (now >= z.nextTickAt) {
      z.nextTickAt += z.tickInterval;
      for (const e of s.enemies) {
        if (e.hp <= 0 || !e.inside) continue;
        if (dist(z.x, z.y, e.x, e.y) - e.radius > z.radius) continue;
        const { amount, crit } = rollDamage(ctx, z.baseAtk, z.damageMult);
        damageEnemy(ctx, e, amount, crit, { time: now, sourceHeroId: z.ownerId, skill: z.kind });
      }
    }
    keep.push(z);
  }
  s.zones = keep;
}

/** 龍捲風：追最近的敵人，並把周圍的敵人往中心吸 */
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
  // 附近沒敵人：回到法師身邊待命
  const owner = target ? undefined : s.heroes.find((h) => h.id === z.ownerId && h.alive);
  const goal = target ?? owner;
  if (goal) {
    const dx = goal.x - z.x;
    const dy = goal.y - z.y;
    const len = Math.hypot(dx, dy);
    // 到目標身上就停住（靠吸力把周圍的敵人拉進來）；回法師身邊時停在 1.5 公尺外
    if (len > (target ? 0.3 : 1.5)) {
      const step = Math.min(len, z.speed * DT);
      z.x += (dx / len) * step;
      z.y += (dy / len) * step;
    }
  }
  pull(s.enemies, z);
}

function pull(enemies: Enemy[], z: Zone): void {
  const reach = z.radius * 1.8;
  for (const e of enemies) {
    if (e.hp <= 0 || !e.inside) continue;
    const dx = z.x - e.x;
    const dy = z.y - e.y;
    const d = Math.hypot(dx, dy);
    if (d > reach || d < 0.35) continue;
    // 吸力：越靠近外圈越弱，耐擊退的敵人較不受影響
    const k = FIRE_MAGE.fireStorm.pull * (1 - d / reach) * (1 - e.knockResist) * DT;
    e.x += (dx / d) * k;
    e.y += (dy / d) * k;
  }
}
