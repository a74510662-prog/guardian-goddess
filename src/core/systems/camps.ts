// 野區據點的野怪（2026-12-05 使用者定）：
// - 開場每個據點放好野怪；被打倒後該格 45 秒重生（每隻各自計時）
// - 不主動攻擊：被英雄打到才反擊（同一據點的會一起反擊）
// - 野怪或牠追的英雄離開據點中心 CAMP.leash 公尺 → 放棄、走回出生點，生命補滿（走回去的途中不受傷害）
import { DT } from '../constants';
import { CAMP, ENEMIES, ENEMY_ARMOR, ENEMY_ATTACK_CD_MULT, armorHpComp, enemyDefense, type EnemyDef } from '../data/enemies';
import { distToSegment, type MapDef } from '../data/map';
import { dist } from '../math';
import type { Enemy, Hero } from '../types';
import { damageHero, findHero, rollDamage, type Ctx } from './combat';

function slotPos(map: MapDef, campId: 'A' | 'B' | 'C', slot: number): { x: number; y: number } {
  const c = map.camps.find((k) => k.id === campId)!;
  const n = CAMP.mobs[campId].count;
  // 橫向並排：中間（slot 0）是菁英，兩旁是跟班
  const off = slot === 0 ? 0 : (slot % 2 === 1 ? -1 : 1) * Math.ceil(slot / 2) * CAMP.spacing;
  return n === 1 ? { x: c.x, y: c.y } : { x: c.x + off, y: c.y };
}

/** 野怪基礎生命上限（乘護甲補償，2026-12-07） */
function campBaseHp(def: EnemyDef): number {
  return def.maxHp * armorHpComp(def.armor ?? ENEMY_ARMOR.elite);
}

function spawnCampMob(ctx: Ctx, map: MapDef, campId: 'A' | 'B' | 'C', slot: number): void {
  const s = ctx.s;
  const kind = CAMP.mobs[campId].kind;
  const def = ENEMIES[kind];
  const p = slotPos(map, campId, slot);
  const level = Math.max(1, s.wave.index + 1);
  // 難度（2026-12-07）：野怪也吃敵人素質倍率（生命上限、攻擊、護甲、魔法防禦）
  const dm = s.diff.enemyMult;
  const hp = Math.round(campBaseHp(def) * CAMP.perLevelHp ** (level - 1) * dm);
  const atk = Math.round(def.atk * CAMP.perLevelAtk ** (level - 1) * dm);
  const { armor, mdef } = enemyDefense(def.armor ?? ENEMY_ARMOR.elite, dm);
  const elite = CAMP.mobs[campId].count > 1 && slot === 0;
  // 碰撞半徑跟著畫面上的體型（菁英 ×1.3、跟班 ×0.8）
  const size = CAMP.mobs[campId].count === 1 ? 1 : elite ? 1.3 : 0.8;
  const e: Enemy = {
    id: s.nextId++, kind, armor, mdef, x: p.x, y: p.y, px: p.x, py: p.y,
    facing: -1, moving: false,
    hp, maxHp: hp, atk, speed: def.speed,
    radius: def.radius * size, range: def.range, attackCd: def.attackCd * ENEMY_ATTACK_CD_MULT,
    attackReadyAt: 0, knockResist: def.knockResist, stunResist: def.stunResist,
    stunUntil: 0, kvx: 0, kvy: 0,
    targetHeroId: null, targetSummonId: null, inside: true, sprinting: false, lane: 0, wp: 0, attackAnimUntil: 0, tauntUntil: 0, tauntBy: 0,
    elite, boss: false, baseAtk: atk, spinReadyAt: 0, spinUntil: 0, spinTickAt: 0,
    speedBase: def.speed, burnUntil: 0, burnNextAt: 0, burnDmg: 0, burnBy: 0, mburnUntil: 0, mburnNextAt: 0, mburnDmg: 0, mburnStacks: 0, mburnBy: 0, brkStacks: 0, brkUntil: 0, brkPer: 0, brkMax: 0, brkCrush: false, brkBy: 0, frozenUntil: 0, freezeReadyAt: 0, shatterBonus: 0, hmStacks: 0, hmUntil: 0, hmPer: 0, hmMax: 0, hmBy: 0, judgeReadyAt: 0, gazeUntil: 0, gazeBy: 0, knockedUntil: 0, knockedBy: 0, markUntil: 0, markBy: 0, slowUntil: 0, zoneSlow: 0, zoneSlowUntil: 0,
    camp: { campId, slot, homeX: p.x, homeY: p.y, aggroHero: 0, returning: false, level, chargeReadyAt: 0, outSince: 0 },
  };
  s.enemies.push(e);
  ctx.events.push({ type: 'enemySpawn', time: s.time, enemyId: e.id });
}

/** 野怪被英雄打到：整個據點一起反擊這位英雄 */
export function provokeCamp(ctx: Ctx, e: Enemy, heroId: number): void {
  if (!e.camp || !heroId || !findHero(ctx.s, heroId)) return;
  for (const o of ctx.s.enemies) {
    if (o.hp > 0 && o.camp && o.camp.campId === e.camp.campId && !o.camp.returning && !o.camp.aggroHero) {
      o.camp.aggroHero = heroId;
      o.camp.chargeReadyAt = ctx.s.time + CAMP.charge.firstDelay;
    }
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
  c.outSince = 0;
  c.returning = true;
  c.charge = undefined;
  e.hp = e.maxHp;
  e.burnUntil = 0;
  e.mburnUntil = 0;
  e.mburnStacks = 0;
  e.brkStacks = 0;
  e.hmStacks = 0;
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

  // 等級跟著目前波數一起升（2026-12-05 使用者：不是重生才升級，第 5 波時場上野怪全部變 Lv5）
  const waveLevel = Math.max(1, s.wave.index + 1);
  for (const e of s.enemies) {
    const c = e.camp;
    if (!c || e.hp <= 0 || c.level >= waveLevel) continue;
    const def = ENEMIES[e.kind];
    const size = e.maxHp / Math.round(campBaseHp(def) * CAMP.perLevelHp ** (c.level - 1));
    const ratio = e.hp / e.maxHp;
    c.level = waveLevel;
    e.maxHp = Math.round(campBaseHp(def) * CAMP.perLevelHp ** (waveLevel - 1) * size);
    e.hp = Math.max(1, Math.round(e.maxHp * ratio)); // 血量比例不變
    e.atk = e.baseAtk = Math.round(def.atk * CAMP.perLevelAtk ** (waveLevel - 1));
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
    // 英雄站在據點外（野怪出不去、打不到）太久 → 放棄
    if (dist(hero.x, hero.y, center.x, center.y) > center.r + hero.radius + 0.5) {
      if (!c.outSince) c.outSince = now;
      else if (now - c.outSince > CAMP.outGiveUp) {
        startReturn(ctx, e);
        continue;
      }
    } else c.outSince = 0;
    if (e.kind === 'boarKing' && updateCharge(ctx, e, hero, center)) {
      keepInCamp(e, center);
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
        damageHero(ctx, hero, amount, now, e.kind, 'camp', { basic: true, attacker: e });
      }
    }
    keepInCamp(e, center);
  }
}

/** 野怪不離開據點的圓形範圍（據點裡面沒有樹和岩石，所以不會卡住） */
function keepInCamp(e: Enemy, center: { x: number; y: number; r: number }): void {
  const lim = Math.max(0.5, center.r - e.radius * 0.6);
  const d = dist(e.x, e.y, center.x, center.y);
  if (d > lim) {
    e.x = center.x + ((e.x - center.x) / d) * lim;
    e.y = center.y + ((e.y - center.y) / d) * lim;
  }
}

/** 野豬王「野豬突擊」：冷卻好就出（不設施放條件）。回傳 true＝這一刻在放技能，不做一般追擊 */
function updateCharge(ctx: Ctx, e: Enemy, hero: Hero, center: { x: number; y: number; r: number }): boolean {
  const s = ctx.s;
  const now = s.time;
  const c = e.camp!;
  const C = CAMP.charge;
  const ch = c.charge;
  if (ch) {
    if (ch.phase === 'warn') {
      e.moving = false;
      if (now >= ch.at) {
        ch.phase = 'dash';
        const len = dist(ch.fx, ch.fy, ch.tx, ch.ty);
        ch.at = now + len / C.speed;
        ctx.events.push({ type: 'campCharge', time: now, enemyId: e.id, tx: ch.tx, ty: ch.ty, until: ch.at });
      }
      return true;
    }
    // 衝刺中
    const d = dist(e.x, e.y, ch.tx, ch.ty);
    const step = Math.min(C.speed * DT, d);
    if (d > 1e-4) {
      e.x += ((ch.tx - e.x) / d) * step;
      e.y += ((ch.ty - e.y) / d) * step;
    }
    e.moving = true;
    for (const h of s.heroes) {
      if (!h.alive || ch.hit.includes(h.id)) continue;
      if (distToSegment(h, { x: ch.fx, y: ch.fy }, e) <= C.width / 2 + h.radius) {
        ch.hit.push(h.id);
        const { amount } = rollDamage(ctx, e.atk * C.mult, 1, false);
        damageHero(ctx, h, amount, now, 'boarCharge', 'camp');
      }
    }
    if (d - step <= 1e-3) {
      c.charge = undefined;
      e.attackReadyAt = now + 0.8;
    }
    return true;
  }
  if (now < c.chargeReadyAt) return false;
  // 開始預警：朝英雄方向畫一條直線；終點不超過據點範圍（不然衝出去就脫離了）
  const dd = Math.max(0.01, dist(e.x, e.y, hero.x, hero.y));
  const ux = (hero.x - e.x) / dd;
  const uy = (hero.y - e.y) / dd;
  let len = C.length;
  // 終點留在據點範圍內（撞到據點邊緣就停）
  const lim = Math.max(0.5, center.r - e.radius * 0.6);
  while (len > 1 && dist(e.x + ux * len, e.y + uy * len, center.x, center.y) > lim) len -= 0.25;
  c.chargeReadyAt = now + C.cooldown;
  c.charge = { phase: 'warn', at: now + C.warn, fx: e.x, fy: e.y, tx: e.x + ux * len, ty: e.y + uy * len, hit: [] };
  if (Math.abs(ux) > 0.05) e.facing = ux > 0 ? 1 : -1;
  e.moving = false;
  ctx.events.push({ type: 'campChargeWarn', time: now, enemyId: e.id, fx: e.x, fy: e.y, tx: c.charge.tx, ty: c.charge.ty, width: C.width, until: now + C.warn });
  return true;
}
