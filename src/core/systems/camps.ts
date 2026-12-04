// 野區據點的野怪（2026-12-05 使用者定）：
// - 開場每個據點放好野怪；被打倒後該格 45 秒重生（每隻各自計時）
// - 不主動攻擊：被英雄打到才反擊（同一據點的會一起反擊）
// - 野怪或牠追的英雄離開據點中心 CAMP.leash 公尺 → 放棄、走回出生點，生命補滿（走回去的途中不受傷害）
import { DT } from '../constants';
import { CAMP, ENEMIES, ENEMY_ATTACK_CD_MULT } from '../data/enemies';
import type { MapDef } from '../data/map';
import { dist } from '../math';
import type { Enemy } from '../types';
import { damageHero, findHero, rollDamage, type Ctx } from './combat';

function slotPos(map: MapDef, campId: 'A' | 'B' | 'C', slot: number): { x: number; y: number } {
  const c = map.camps.find((k) => k.id === campId)!;
  const n = CAMP.mobs[campId].count;
  // 橫向並排：中間（slot 0）是菁英，兩旁是跟班
  const off = slot === 0 ? 0 : (slot % 2 === 1 ? -1 : 1) * Math.ceil(slot / 2) * CAMP.spacing;
  return n === 1 ? { x: c.x, y: c.y } : { x: c.x + off, y: c.y };
}

function spawnCampMob(ctx: Ctx, map: MapDef, campId: 'A' | 'B' | 'C', slot: number): void {
  const s = ctx.s;
  const kind = CAMP.mobs[campId].kind;
  const def = ENEMIES[kind];
  const p = slotPos(map, campId, slot);
  const level = Math.max(1, s.wave.index + 1);
  const hp = Math.round(def.maxHp * CAMP.perLevelHp ** (level - 1));
  const atk = Math.round(def.atk * CAMP.perLevelAtk ** (level - 1));
  const elite = CAMP.mobs[campId].count > 1 && slot === 0;
  // 碰撞半徑跟著畫面上的體型（菁英 ×1.3、跟班 ×0.8）
  const size = CAMP.mobs[campId].count === 1 ? 1 : elite ? 1.3 : 0.8;
  const e: Enemy = {
    id: s.nextId++, kind, x: p.x, y: p.y, px: p.x, py: p.y,
    facing: -1, moving: false,
    hp, maxHp: hp, atk, speed: def.speed,
    radius: def.radius * size, range: def.range, attackCd: def.attackCd * ENEMY_ATTACK_CD_MULT,
    attackReadyAt: 0, knockResist: def.knockResist, stunResist: def.stunResist,
    stunUntil: 0, kvx: 0, kvy: 0,
    targetHeroId: null, targetSummonId: null, inside: true, sprinting: false, lane: 0, wp: 0, attackAnimUntil: 0, tauntUntil: 0, tauntBy: 0,
    elite, boss: false, baseAtk: atk, spinReadyAt: 0, spinUntil: 0, spinTickAt: 0,
    speedBase: def.speed, burnUntil: 0, burnNextAt: 0, burnDmg: 0, burnBy: 0, frozenUntil: 0, freezeReadyAt: 0, slowUntil: 0,
    camp: { campId, slot, homeX: p.x, homeY: p.y, aggroHero: 0, returning: false, level },
  };
  s.enemies.push(e);
  ctx.events.push({ type: 'enemySpawn', time: s.time, enemyId: e.id });
}

/** 野怪被英雄打到：整個據點一起反擊這位英雄 */
export function provokeCamp(ctx: Ctx, e: Enemy, heroId: number): void {
  if (!e.camp || !heroId || !findHero(ctx.s, heroId)) return;
  for (const o of ctx.s.enemies) {
    if (o.hp > 0 && o.camp && o.camp.campId === e.camp.campId && !o.camp.returning && !o.camp.aggroHero) o.camp.aggroHero = heroId;
  }
}

/** 野怪死亡：排重生 */
export function scheduleCampRespawn(ctx: Ctx, e: Enemy): void {
  if (!e.camp) return;
  ctx.s.campRespawns.push({ campId: e.camp.campId, slot: e.camp.slot, at: ctx.s.time + CAMP.respawn });
}

function startReturn(ctx: Ctx, e: Enemy): void {
  const c = e.camp!;
  c.aggroHero = 0;
  c.returning = true;
  e.hp = e.maxHp;
  e.burnUntil = 0;
  e.frozenUntil = 0;
  e.slowUntil = 0;
  ctx.events.push({ type: 'campReset', time: ctx.s.time, enemyId: e.id });
}

export function updateCamps(ctx: Ctx, map: MapDef): void {
  const s = ctx.s;
  const now = s.time;
  if (!s.campsReady) {
    s.campsReady = true;
    for (const c of map.camps) for (let i = 0; i < CAMP.mobs[c.id].count; i++) spawnCampMob(ctx, map, c.id, i);
  }
  for (let i = s.campRespawns.length - 1; i >= 0; i--) {
    const r = s.campRespawns[i];
    if (now >= r.at) {
      s.campRespawns.splice(i, 1);
      spawnCampMob(ctx, map, r.campId, r.slot);
    }
  }

  for (const e of s.enemies) {
    const c = e.camp;
    if (!c || e.hp <= 0) continue;
    const center = map.camps.find((k) => k.id === c.campId)!;
    if (e.kvx !== 0 || e.kvy !== 0) {
      e.x += e.kvx * DT;
      e.y += e.kvy * DT;
      e.kvx *= 0.7;
      e.kvy *= 0.7;
      if (Math.hypot(e.kvx, e.kvy) < 0.05) e.kvx = e.kvy = 0;
    }
    if (c.returning) {
      e.hp = e.maxHp;
      const d = dist(e.x, e.y, c.homeX, c.homeY);
      if (d < 0.3) {
        c.returning = false;
        e.moving = false;
        continue;
      }
      if (Math.abs(c.homeX - e.x) > 0.05) e.facing = c.homeX > e.x ? 1 : -1;
      const step = Math.min(e.speedBase * CAMP.returnSpeed * DT, d);
      e.x += ((c.homeX - e.x) / d) * step;
      e.y += ((c.homeY - e.y) / d) * step;
      e.moving = true;
      continue;
    }
    if (now < e.stunUntil) {
      e.moving = false;
      continue;
    }
    const hero = c.aggroHero ? findHero(s, c.aggroHero) : undefined;
    if (c.aggroHero && (!hero || !hero.alive
      || dist(e.x, e.y, center.x, center.y) > CAMP.leash || dist(hero.x, hero.y, center.x, center.y) > CAMP.leash)) {
      startReturn(ctx, e);
      continue;
    }
    if (!hero) {
      e.moving = false;
      continue;
    }
    const d = dist(e.x, e.y, hero.x, hero.y);
    const gap = d - e.radius - hero.radius;
    if (Math.abs(hero.x - e.x) > 0.05) e.facing = hero.x > e.x ? 1 : -1;
    if (gap > e.range) {
      const step = Math.min(e.speed * DT, gap - e.range * 0.8);
      e.x += ((hero.x - e.x) / d) * step;
      e.y += ((hero.y - e.y) / d) * step;
      e.moving = true;
    } else {
      e.moving = false;
      if (now >= e.attackReadyAt) {
        e.attackReadyAt = now + e.attackCd;
        e.attackAnimUntil = now + 0.35;
        ctx.events.push({ type: 'meleeSwing', time: now, enemyId: e.id, tx: hero.x, ty: hero.y });
        const { amount } = rollDamage(ctx, e.atk, 1, false);
        damageHero(ctx, hero, amount, now, e.kind);
      }
    }
  }
}
