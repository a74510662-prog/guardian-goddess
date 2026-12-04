// 守護對象（活體的女神化身）的自衛攻擊：向範圍內最近的敵人射出聖光彈。
// 火力有限，只能幫忙，不能單靠她守住。
import { GUARDIAN } from '../constants';
import { dist } from '../math';
import type { Enemy } from '../types';
import type { Ctx } from './combat';

export function updateGuardian(ctx: Ctx): void {
  const s = ctx.s;
  const st = s.statue;
  // 被動「自癒守護」：每 interval 秒回復 等級×perLevel
  if (st.hp > 0 && s.time >= st.regenAt) {
    st.regenAt += GUARDIAN.regen.interval;
    const amount = Math.min(st.regenLevel * GUARDIAN.regen.perLevel, st.maxHp - st.hp);
    if (amount > 0) {
      st.hp += amount;
      ctx.events.push({ type: 'statueRegen', time: s.time, amount });
    }
  }
  if (st.hp <= 0 || s.time < st.attackReadyAt) return;
  let target: Enemy | undefined;
  let best = Infinity;
  for (const e of s.enemies) {
    if (e.hp <= 0) continue;
    const d = dist(st.x, st.y, e.x, e.y) - e.radius;
    if (d <= st.range && d < best) {
      best = d;
      target = e;
    }
  }
  if (!target) return;
  const id = s.nextId++;
  const dx = target.x - st.x;
  const dy = target.y - st.y;
  const len = Math.hypot(dx, dy) || 1;
  const sp = GUARDIAN.projectileSpeed;
  // 從女神身前發射，避免一出生就卡在她身上
  const sx = st.x + (dx / len) * (st.radius + 0.2);
  const sy = st.y + (dy / len) * (st.radius + 0.2);
  s.projectiles.push({
    id, kind: 'holyBolt', team: 'hero', ownerId: st.id, targetId: target.id,
    x: sx, y: sy, px: sx, py: sy, speed: sp, vx: (dx / len) * sp, vy: (dy / len) * sp,
    damageMult: 1, baseAtk: st.atk, splash: 0, expireAt: s.time + 2,
  });
  st.attackReadyAt = s.time + st.attackInterval;
  ctx.events.push({ type: 'guardianAttack', time: s.time, projectileId: id, targetId: target.id });
}
