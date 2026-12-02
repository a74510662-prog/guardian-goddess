import { DT } from '../constants';
import { HEROES } from '../data/heroes';
import type { MapDef } from '../data/map';
import { dist, normalizeInput } from '../math';
import { randRange } from '../rng';
import type { Enemy, Hero, Scheduled } from '../types';
import { damageEnemy, findEnemy, rollDamage, type Ctx } from './combat';
import { clampArena, resolveObstacles } from './physics';
import { recomputeStats } from './trade';

export function updateHeroes(ctx: Ctx, map: MapDef): void {
  const s = ctx.s;
  const now = s.time;
  for (const h of s.heroes) {
    if (!h.alive) {
      if (now >= h.respawnAt) respawn(ctx, h);
      continue;
    }
    // 祝福到期等狀態變化，每 tick 重算數值；並套用每秒回血
    recomputeStats(ctx, h);
    if (h.regen > 0) h.hp = Math.min(h.maxHp, h.hp + h.regen * DT);
    const p = s.players.find((pl) => pl.id === h.playerId);
    const [mx, my] = normalizeInput(p?.moveX ?? 0, p?.moveY ?? 0);
    h.x += mx * h.speed * DT;
    h.y += my * h.speed * DT;
    h.moving = Math.hypot(mx, my) > 0.05;
    if (Math.abs(mx) > 0.1) h.facing = mx > 0 ? 1 : -1;
    resolveObstacles(s, map, h, h.radius);
    clampArena(map, h, h.radius);

    updateFireMage(ctx, h);
  }
}

function respawn(ctx: Ctx, h: Hero): void {
  const st = ctx.s.statue;
  h.alive = true;
  h.hp = h.maxHp;
  h.x = h.px = st.x;
  h.y = h.py = st.y + st.radius + 1.2;
  h.casting = null;
  ctx.events.push({ type: 'heroRespawn', time: ctx.s.time, heroId: h.id });
}

function enemiesInRange(ctx: Ctx, x: number, y: number, range: number): Enemy[] {
  return ctx.s.enemies.filter((e) => e.hp > 0 && e.inside && dist(x, y, e.x, e.y) - e.radius <= range);
}

function nearestEnemy(ctx: Ctx, x: number, y: number, range: number): Enemy | undefined {
  let best: Enemy | undefined;
  let bestD = Infinity;
  for (const e of enemiesInRange(ctx, x, y, range)) {
    const d = dist(x, y, e.x, e.y);
    if (d < bestD) {
      bestD = d;
      best = e;
    }
  }
  return best;
}

function updateFireMage(ctx: Ctx, h: Hero): void {
  const s = ctx.s;
  const now = s.time;
  const def = HEROES.fireMage;
  const fa = def.fireArrow;

  // 詠唱＋五發全部射出後才結束施法（期間不普攻）
  if (h.casting && now >= h.casting.startTime + fa.castTime + (fa.count - 1) * fa.interval) h.casting = null;

  // 招牌技能：火焰箭（自動施放，目標＝範圍內血量最多的敵人）
  if (!h.casting && now >= (h.skillReadyAt.fireArrow ?? 0)) {
    const candidates = enemiesInRange(ctx, h.x, h.y, fa.range);
    if (candidates.length > 0) {
      let target = candidates[0];
      for (const e of candidates) if (e.hp > target.hp) target = e;
      h.casting = { startTime: now, targetId: target.id, tx: target.x, ty: target.y };
      h.skillReadyAt.fireArrow = now + fa.cooldown * (1 - h.cdr);
      h.facing = target.x >= h.x ? 1 : -1;
      ctx.events.push({
        type: 'castStart', time: now, heroId: h.id, skill: 'fireArrow',
        targetId: target.id, tx: target.x, ty: target.y, castTime: fa.castTime,
      });
      for (let i = 0; i < fa.count; i++) {
        schedule(ctx, {
          type: 'fireArrowLaunch', at: now + fa.castTime + i * fa.interval,
          heroId: h.id, targetId: target.id, index: i,
        });
      }
      return;
    }
  }

  // 普攻：火球（詠唱中不普攻）
  if (!h.casting && now >= h.attackReadyAt) {
    const target = nearestEnemy(ctx, h.x, h.y, def.basic.range);
    if (target) {
      const id = s.nextId++;
      const dx = target.x - h.x;
      const dy = target.y - h.y;
      const len = Math.hypot(dx, dy) || 1;
      s.projectiles.push({
        id, kind: 'fireball', team: 'hero', ownerId: h.id, targetId: target.id,
        x: h.x, y: h.y, px: h.x, py: h.y,
        speed: def.basic.projectileSpeed,
        vx: (dx / len) * def.basic.projectileSpeed, vy: (dy / len) * def.basic.projectileSpeed,
        damageMult: def.basic.damageMult, baseAtk: h.atk, splash: def.basic.splash,
        expireAt: now + 2,
      });
      h.attackReadyAt = now + def.basic.interval;
      h.facing = dx >= 0 ? 1 : -1;
      ctx.events.push({ type: 'fireballLaunch', time: now, projectileId: id, heroId: h.id });
    }
  }
}

function schedule(ctx: Ctx, a: Scheduled): void {
  ctx.s.scheduled.push(a);
}

/** 處理到期的排程動作，事件時間用排程的精確時間，畫面層才能照毫秒時間軸播放 */
export function processScheduled(ctx: Ctx): void {
  const s = ctx.s;
  const due = s.scheduled.filter((a) => a.at <= s.time + 1e-9).sort((a, b) => a.at - b.at);
  if (due.length === 0) return;
  s.scheduled = s.scheduled.filter((a) => a.at > s.time + 1e-9);
  for (const a of due) {
    const h = s.heroes.find((x) => x.id === a.heroId);
    const fa = HEROES.fireMage.fireArrow;
    if (a.type === 'fireArrowLaunch') {
      // 原目標死了 → 改打法師射程內、離原目標最近的敵人
      let target = findEnemy(s, a.targetId);
      const cast = h?.casting;
      const cx = target?.x ?? cast?.tx ?? h?.x ?? 0;
      const cy = target?.y ?? cast?.ty ?? h?.y ?? 0;
      if (!target && h) {
        let bestD = Infinity;
        for (const e of enemiesInRange(ctx, h.x, h.y, fa.range + 2)) {
          const d = dist(cx, cy, e.x, e.y);
          if (d < bestD) {
            bestD = d;
            target = e;
          }
        }
      }
      const hitTime = a.at + fa.flightTime;
      const fromX = (cast?.tx ?? cx) + randRange(s, -0.6, 0.6);
      const fromY = (cast?.ty ?? cy) + randRange(s, -0.6, 0.6);
      ctx.events.push({
        type: 'fireArrowLaunch', time: a.at, heroId: a.heroId, targetId: target?.id ?? 0,
        index: a.index, hitTime, fromX, fromY,
      });
      ctx.s.scheduled.push({
        type: 'fireArrowHit', at: hitTime, heroId: a.heroId, targetId: target?.id ?? 0,
        index: a.index, x: target?.x ?? cx, y: target?.y ?? cy,
      });
    } else if (a.type === 'fireArrowHit') {
      const target = findEnemy(s, a.targetId);
      if (target && h) {
        const { amount, crit } = rollDamage(ctx, h.atk, fa.damageMult);
        ctx.events.push({ type: 'fireArrowImpact', time: a.at, x: target.x, y: target.y, hit: true });
        damageEnemy(ctx, target, amount, crit, {
          time: a.at, sourceHeroId: h.id, skill: 'fireArrow',
          knock: { dx: target.x - h.x, dy: target.y - h.y, speed: fa.knockback },
          stun: fa.stun,
        });
      } else {
        ctx.events.push({ type: 'fireArrowImpact', time: a.at, x: a.x, y: a.y, hit: false });
      }
    }
  }
}
