import { DT } from '../constants';
import { FIRE_MAGE, KNIGHT_LEON, skillLevelMult, tauntAt } from '../data/heroes';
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

    if (h.kind === 'knightLeon') updateKnight(ctx, h);
    else updateFireMage(ctx, h);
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
  const def = FIRE_MAGE;
  const fa = def.fireArrow;

  // 詠唱＋五發全部射出後才結束施法（期間不普攻）
  if (h.casting && now >= h.casting.startTime + fa.castTime + (fa.count - 1) * fa.interval) h.casting = null;

  // 招牌技能：火焰箭（自動施放，目標＝範圍內血量最多的敵人）
  if (!h.casting && (h.skillLevels.fireArrow ?? 0) > 0 && now >= (h.skillReadyAt.fireArrow ?? 0)) {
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

  // 火風暴、火焰燃燒彈：瞬發，兩個法術之間至少隔 spellGap 秒
  if (!h.casting && now >= (h.skillReadyAt.spell ?? 0)) {
    if (castFireStorm(ctx, h) || castFireBomb(ctx, h)) {
      h.skillReadyAt.spell = now + def.spellGap;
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

/** 火風暴：在法師身旁捲起火焰龍捲風，自己追附近的敵人 */
function castFireStorm(ctx: Ctx, h: Hero): boolean {
  const now = ctx.s.time;
  const fs = FIRE_MAGE.fireStorm;
  const lv = h.skillLevels.fireStorm ?? 0;
  if (lv <= 0 || now < (h.skillReadyAt.fireStorm ?? 0)) return false;
  const target = nearestEnemy(ctx, h.x, h.y, fs.range);
  if (!target) return false;
  const dx = target.x - h.x;
  const dy = target.y - h.y;
  const len = Math.hypot(dx, dy) || 1;
  // 從法師身前 1 公尺處生成，朝目標出發
  const x = h.x + (dx / len) * 1;
  const y = h.y + (dy / len) * 1;
  const id = ctx.s.nextId++;
  ctx.s.zones.push({
    id, kind: 'fireStorm', ownerId: h.id, x, y, px: x, py: y,
    radius: fs.radius, endAt: now + fs.duration, nextTickAt: now + fs.tickInterval, tickInterval: fs.tickInterval,
    damageMult: fs.damageMult * skillLevelMult(lv), baseAtk: h.atk, speed: fs.speed, targetId: target.id,
  });
  h.skillReadyAt.fireStorm = now + fs.cooldown * (1 - h.cdr);
  h.facing = dx >= 0 ? 1 : -1;
  ctx.events.push({ type: 'fireStormCast', time: now, heroId: h.id, zoneId: id, x, y });
  return true;
}

/** 火焰燃燒彈：丟向範圍內血最多的敵人，命中爆炸後留下燃燒地面 */
function castFireBomb(ctx: Ctx, h: Hero): boolean {
  const s = ctx.s;
  const now = s.time;
  const fb = FIRE_MAGE.fireBomb;
  const lv = h.skillLevels.fireBomb ?? 0;
  if (lv <= 0 || now < (h.skillReadyAt.fireBomb ?? 0)) return false;
  const candidates = enemiesInRange(ctx, h.x, h.y, fb.range);
  if (candidates.length === 0) return false;
  let target = candidates[0];
  for (const e of candidates) if (e.hp > target.hp) target = e;
  const dx = target.x - h.x;
  const dy = target.y - h.y;
  const len = Math.hypot(dx, dy) || 1;
  const id = s.nextId++;
  s.projectiles.push({
    id, kind: 'fireBomb', team: 'hero', ownerId: h.id, targetId: target.id,
    x: h.x, y: h.y, px: h.x, py: h.y, speed: fb.projectileSpeed,
    vx: (dx / len) * fb.projectileSpeed, vy: (dy / len) * fb.projectileSpeed,
    damageMult: fb.damageMult * skillLevelMult(lv), baseAtk: h.atk, splash: 0, expireAt: now + 2.5,
  });
  h.skillReadyAt.fireBomb = now + fb.cooldown * (1 - h.cdr);
  h.facing = dx >= 0 ? 1 : -1;
  ctx.events.push({ type: 'fireBombLaunch', time: now, projectileId: id, heroId: h.id });
  return true;
}

function updateKnight(ctx: Ctx, h: Hero): void {
  const s = ctx.s;
  const now = s.time;
  const def = KNIGHT_LEON;

  // 挑釁之盾：附近有敵人就自動施放，嘲諷範圍內所有敵人並減傷
  const tt = def.taunt;
  const tlv = h.skillLevels.taunt ?? 0;
  const ta = tauntAt(tlv);
  if (tlv > 0 && now >= (h.skillReadyAt.taunt ?? 0)) {
    const near = enemiesInRange(ctx, h.x, h.y, tt.radius);
    if (near.length > 0) {
      for (const e of near) {
        e.tauntUntil = now + ta.duration;
        e.tauntBy = h.id;
        e.targetHeroId = h.id;
      }
      h.guardUntil = now + ta.duration;
      h.guardReduce = ta.reduce;
      h.skillReadyAt.taunt = now + tt.cooldown * (1 - h.cdr);
      ctx.events.push({
        type: 'shieldTaunt', time: now, heroId: h.id, x: h.x, y: h.y,
        radius: tt.radius, duration: ta.duration, count: near.length,
      });
    }
  }

  // 普攻：聖劍橫斬（朝最近的敵人揮出扇形，每第 3 下重擊）
  const sl = def.slash;
  if (now < h.attackReadyAt) return;
  const target = nearestEnemy(ctx, h.x, h.y, sl.range + h.radius);
  if (!target) return;
  const dx = target.x - h.x;
  const dy = target.y - h.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  h.swingCount += 1;
  const heavy = h.swingCount % sl.heavyEvery === 0;
  const cosHalf = Math.cos((sl.halfArc * Math.PI) / 180);
  // 扇形內（貼身的一律算）的敵人，取離騎士最近的 maxTargets 隻
  const hits: { e: (typeof ctx.s.enemies)[number]; ex: number; ey: number; d: number }[] = [];
  for (const e of enemiesInRange(ctx, h.x, h.y, sl.range + h.radius)) {
    const ex = e.x - h.x;
    const ey = e.y - h.y;
    const el = Math.hypot(ex, ey);
    if (el > e.radius + h.radius && (ex * ux + ey * uy) / (el || 1) < cosHalf) continue;
    hits.push({ e, ex, ey, d: el - e.radius });
  }
  hits.sort((a, b) => a.d - b.d);
  for (const { e, ex, ey } of hits.slice(0, sl.maxTargets)) {
    const { amount, crit } = rollDamage(ctx, h.atk, sl.damageMult * (heavy ? sl.heavyMult : 1));
    damageEnemy(ctx, e, amount, crit, {
      time: now, sourceHeroId: h.id, skill: 'slash',
      knock: heavy ? { dx: ex, dy: ey, speed: sl.knockback } : undefined,
      stun: heavy ? sl.stun : undefined,
    });
  }
  h.attackReadyAt = now + sl.interval;
  h.facing = ux >= 0 ? 1 : -1;
  ctx.events.push({ type: 'heroSlash', time: now, heroId: h.id, x: h.x, y: h.y, dirX: ux, dirY: uy, range: sl.range + h.radius, heavy });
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
    const fa = FIRE_MAGE.fireArrow;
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
        const { amount, crit } = rollDamage(ctx, h.atk, fa.damageMult * skillLevelMult(h.skillLevels.fireArrow ?? 1));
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
