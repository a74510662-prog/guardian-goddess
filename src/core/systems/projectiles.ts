import { DT } from '../constants';
import { FIRE_MAGE, KNIGHT_LEON, skillLevelMult } from '../data/heroes';
import { dist } from '../math';
import type { Projectile } from '../types';
import { damageEnemy, damageHero, damageStatue, findEnemy, findHero, rollDamage, type Ctx } from './combat';

export function updateProjectiles(ctx: Ctx): void {
  const s = ctx.s;
  const now = s.time;
  const keep: Projectile[] = [];
  for (const p of s.projectiles) {
    if (p.kind === 'shield') {
      if (updateShield(ctx, p)) keep.push(p);
      continue;
    }
    // 找追蹤目標的位置
    let tx: number | undefined;
    let ty: number | undefined;
    let tr = 0.3;
    if (p.team === 'hero') {
      const e = findEnemy(s, p.targetId);
      if (e) {
        tx = e.x;
        ty = e.y;
        tr = e.radius;
      }
    } else if (p.targetId === 0) {
      tx = s.statue.x;
      ty = s.statue.y;
      tr = s.statue.radius;
    } else {
      const h = findHero(s, p.targetId);
      if (h && h.alive) {
        tx = h.x;
        ty = h.y;
        tr = h.radius;
      }
    }
    if (tx !== undefined && ty !== undefined) {
      const dx = tx - p.x;
      const dy = ty - p.y;
      const len = Math.hypot(dx, dy) || 1;
      p.vx = (dx / len) * p.speed;
      p.vy = (dy / len) * p.speed;
    }
    p.x += p.vx * DT;
    p.y += p.vy * DT;

    const arrived = tx !== undefined && ty !== undefined && dist(p.x, p.y, tx, ty) <= tr + 0.35;
    if (arrived) {
      impact(ctx, p);
      continue;
    }
    if (now >= p.expireAt) {
      if (p.kind === 'fireball' || p.kind === 'fireBomb') impact(ctx, p);
      continue;
    }
    keep.push(p);
  }
  s.projectiles = keep;
}

function impact(ctx: Ctx, p: Projectile): void {
  const s = ctx.s;
  const now = s.time;
  ctx.events.push({ type: 'explode', time: now, x: p.x, y: p.y, kind: p.kind });
  if (p.kind === 'fireBomb') {
    // 燃燒彈：只炸主目標，落點留下燃燒地面
    const main = findEnemy(s, p.targetId);
    if (main) {
      const { amount, crit } = rollDamage(ctx, p.baseAtk, p.damageMult);
      damageEnemy(ctx, main, amount, crit, {
        time: now, sourceHeroId: p.ownerId, skill: 'fireBomb',
        knock: { dx: p.vx, dy: p.vy, speed: 2.5 },
      });
    }
    const fb = FIRE_MAGE.fireBomb;
    s.zones.push({
      id: s.nextId++, kind: 'burnGround', ownerId: p.ownerId, x: p.x, y: p.y, px: p.x, py: p.y,
      radius: fb.burnRadius, endAt: now + fb.burnDuration, nextTickAt: now + fb.burnTick, tickInterval: fb.burnTick,
      damageMult: fb.burnMult * skillLevelMult(findHero(s, p.ownerId)?.skillLevels.fireBomb ?? 1), baseAtk: p.baseAtk, speed: 0, targetId: 0,
    });
    return;
  }
  if (p.team === 'hero') {
    // 火球：主目標全傷，周圍濺射 60%
    for (const e of s.enemies) {
      if (e.hp <= 0) continue;
      const d = dist(p.x, p.y, e.x, e.y) - e.radius;
      const main = e.id === p.targetId;
      if (!main && d > p.splash) continue;
      const { amount, crit } = rollDamage(ctx, p.baseAtk, p.damageMult * (main ? 1 : 0.6));
      damageEnemy(ctx, e, amount, crit, {
        time: now, sourceHeroId: p.ownerId, skill: 'fireball',
        knock: { dx: e.x - p.x + p.vx * 0.01, dy: e.y - p.y + p.vy * 0.01, speed: main ? 2 : 1.2 },
      });
    }
    return;
  }
  const { amount } = rollDamage(ctx, p.baseAtk, p.damageMult, false);
  if (p.targetId === 0) damageStatue(ctx, amount, now, 'axe');
  else {
    const h = findHero(s, p.targetId);
    if (h) damageHero(ctx, h, amount, now, 'axe');
  }
}

/** 飛盾：去程直線飛到最遠，回程追著騎士飛回來；去程、回程各打一次路徑上的敵人。回傳 false＝收回 */
function updateShield(ctx: Ctx, p: Projectile): boolean {
  const s = ctx.s;
  const now = s.time;
  const st = KNIGHT_LEON.shieldThrow;
  const owner = findHero(s, p.ownerId);
  if (!owner || !owner.alive || now >= p.expireAt) return false;
  if (p.returning) {
    const dx = owner.x - p.x;
    const dy = owner.y - p.y;
    const len = Math.hypot(dx, dy) || 1;
    if (len <= owner.radius + 0.4) return false;
    p.vx = (dx / len) * p.speed;
    p.vy = (dy / len) * p.speed;
  }
  p.x += p.vx * DT;
  p.y += p.vy * DT;
  if (!p.returning && dist(p.x, p.y, p.ox ?? p.x, p.oy ?? p.y) >= (p.maxDist ?? st.range)) {
    p.returning = true;
    p.hitIds = [];
  }
  const hit = p.hitIds ?? (p.hitIds = []);
  for (const e of s.enemies) {
    if (e.hp <= 0 || hit.includes(e.id)) continue;
    if (dist(p.x, p.y, e.x, e.y) - e.radius > st.hitRadius) continue;
    hit.push(e.id);
    const { amount, crit } = rollDamage(ctx, p.baseAtk, p.damageMult);
    damageEnemy(ctx, e, amount, crit, {
      time: now, sourceHeroId: p.ownerId, skill: 'shieldThrow',
      knock: p.returning ? undefined : { dx: p.vx, dy: p.vy, speed: st.knockback },
      stun: p.returning ? undefined : st.stun,
    });
  }
  return true;
}
