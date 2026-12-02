import { DT, ENEMY_AGGRO_RANGE, ENEMY_LEASH_RANGE } from '../constants';
import { ENEMIES } from '../data/enemies';
import type { MapDef } from '../data/map';
import { dist } from '../math';
import { randRange } from '../rng';
import type { Enemy, EnemyKind, Hero } from '../types';
import { damageHero, damageStatue, findHero, rollDamage, type Ctx } from './combat';
import { resolveObstacles } from './physics';

export function spawnEnemy(ctx: Ctx, map: MapDef, kind: EnemyKind, gate: number): void {
  const s = ctx.s;
  const def = ENEMIES[kind];
  const a = map.gateAngles[gate] + randRange(s, -map.gateHalfWidth * 0.7, map.gateHalfWidth * 0.7);
  const r = map.spawnRadius + randRange(s, 0, 2);
  const x = Math.cos(a) * r;
  const y = Math.sin(a) * r;
  const e: Enemy = {
    id: s.nextId++, kind, x, y, px: x, py: y,
    facing: x > 0 ? -1 : 1, moving: true,
    hp: def.maxHp, maxHp: def.maxHp, atk: def.atk, speed: def.speed * randRange(s, 0.92, 1.08),
    radius: def.radius, range: def.range, attackCd: def.attackCd,
    attackReadyAt: s.time + randRange(s, 0, 0.5),
    knockResist: def.knockResist, stunResist: def.stunResist, stunUntil: 0, kvx: 0, kvy: 0,
    targetHeroId: null, inside: false, attackAnimUntil: 0, tauntUntil: 0, tauntBy: 0,
  };
  s.enemies.push(e);
  ctx.events.push({ type: 'enemySpawn', time: s.time, enemyId: e.id });
}

function nearestAliveHero(heroes: Hero[], x: number, y: number, range: number): Hero | undefined {
  let best: Hero | undefined;
  let bestD = range;
  for (const h of heroes) {
    if (!h.alive) continue;
    const d = dist(x, y, h.x, h.y);
    if (d <= bestD) {
      bestD = d;
      best = h;
    }
  }
  return best;
}

export function updateEnemies(ctx: Ctx, map: MapDef): void {
  const s = ctx.s;
  const now = s.time;
  const st = s.statue;

  for (const e of s.enemies) {
    if (e.hp <= 0) continue;

    // 擊退：速度逐 tick 衰減
    if (e.kvx !== 0 || e.kvy !== 0) {
      e.x += e.kvx * DT;
      e.y += e.kvy * DT;
      e.kvx *= 0.7;
      e.kvy *= 0.7;
      if (Math.hypot(e.kvx, e.kvy) < 0.05) e.kvx = e.kvy = 0;
    }
    if (now < e.stunUntil) {
      e.moving = false;
      continue;
    }

    // 選目標：英雄靠近就轉打英雄，追太遠就放棄回頭打神像
    // 被嘲諷時只追打嘲諷者（不受放棄距離限制）
    const taunter = now < e.tauntUntil ? findHero(s, e.tauntBy) : undefined;
    let hero: Hero | undefined = taunter?.alive ? taunter : e.targetHeroId !== null ? findHero(s, e.targetHeroId) : undefined;
    if (hero && hero !== taunter && (!hero.alive || dist(e.x, e.y, hero.x, hero.y) > ENEMY_LEASH_RANGE)) hero = undefined;
    if (!hero && e.inside) hero = nearestAliveHero(s.heroes, e.x, e.y, ENEMY_AGGRO_RANGE);
    e.targetHeroId = hero ? hero.id : null;

    const tx = hero ? hero.x : st.x;
    const ty = hero ? hero.y : st.y;
    const tr = hero ? hero.radius : st.radius;
    const d = dist(e.x, e.y, tx, ty);
    const gap = d - e.radius - tr;

    if (Math.abs(tx - e.x) > 0.05) e.facing = tx > e.x ? 1 : -1;

    if (gap > e.range) {
      const step = Math.min(e.speed * DT, gap - e.range * 0.8);
      e.x += ((tx - e.x) / d) * step;
      e.y += ((ty - e.y) / d) * step;
      e.moving = true;
    } else {
      e.moving = false;
      if (now >= e.attackReadyAt) attack(ctx, e, hero);
    }
  }

  separate(ctx, map);
}

function attack(ctx: Ctx, e: Enemy, hero: Hero | undefined): void {
  const s = ctx.s;
  const now = s.time;
  const def = ENEMIES[e.kind];
  e.attackReadyAt = now + e.attackCd;
  e.attackAnimUntil = now + 0.25;
  if (def.ranged) {
    const tx = hero ? hero.x : s.statue.x;
    const ty = hero ? hero.y : s.statue.y;
    const dx = tx - e.x;
    const dy = ty - e.y;
    const len = Math.hypot(dx, dy) || 1;
    const sp = def.projectileSpeed ?? 10;
    s.projectiles.push({
      id: s.nextId++, kind: 'axe', team: 'enemy', ownerId: e.id, targetId: hero ? hero.id : 0,
      x: e.x, y: e.y, px: e.x, py: e.y, speed: sp, vx: (dx / len) * sp, vy: (dy / len) * sp,
      damageMult: 1, baseAtk: e.atk, splash: 0, expireAt: now + 2,
    });
    return;
  }
  const tx = hero ? hero.x : s.statue.x;
  const ty = hero ? hero.y : s.statue.y;
  ctx.events.push({ type: 'meleeSwing', time: now, enemyId: e.id, tx, ty });
  const { amount } = rollDamage(ctx, e.atk, 1, false);
  if (hero) damageHero(ctx, hero, amount, now, e.kind);
  else damageStatue(ctx, amount, now, e.kind);
}

/** 敵人彼此推開、不穿過英雄、繞過柱子，進城後不會再走出城牆 */
function separate(ctx: Ctx, map: MapDef): void {
  const s = ctx.s;
  const list = s.enemies.filter((e) => e.hp > 0);
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const min = a.radius + b.radius;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min) continue;
      const d = Math.sqrt(d2) || 0.001;
      const push = (min - d) * 0.5;
      // 重的被推得少
      const wa = 1 - a.knockResist * 0.6;
      const wb = 1 - b.knockResist * 0.6;
      const nx = dx / d;
      const ny = dy / d;
      a.x -= nx * push * wa;
      a.y -= ny * push * wa;
      b.x += nx * push * wb;
      b.y += ny * push * wb;
    }
  }
  for (const e of list) {
    for (const h of s.heroes) {
      if (!h.alive) continue;
      const dx = e.x - h.x;
      const dy = e.y - h.y;
      const min = e.radius + h.radius;
      const d = Math.hypot(dx, dy);
      if (d < min && d > 1e-4) {
        e.x = h.x + (dx / d) * min;
        e.y = h.y + (dy / d) * min;
      }
    }
    resolveObstacles(s, map, e, e.radius, e.id % 2 === 0 ? 0.08 : -0.08);
    const r = Math.hypot(e.x, e.y);
    if (!e.inside && r < map.arenaRadius - 1) e.inside = true;
    if (e.inside && r > map.arenaRadius - e.radius) {
      const max = map.arenaRadius - e.radius;
      e.x = (e.x / r) * max;
      e.y = (e.y / r) * max;
    }
  }
}
