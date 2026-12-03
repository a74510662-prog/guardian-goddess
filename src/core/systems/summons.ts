// 召喚物：火焰法師的大招「祕法★火鳳凰」。
// 鳳凰持續 15 秒，自己追敵人、身上的火焰燒周圍、會噴火球；衝進敵群時貼身的敵人會反擊。
// 被打死會變成鳳凰蛋（不會被攻擊），5 秒後復活並爆炸，持續時間重新計算，可以無限次復活。
// 持續時間走完才真正消失，這時法師的大招才開始冷卻。
import { DT } from '../constants';
import { FIRE_MAGE, skillLevelMult } from '../data/heroes';
import { dist } from '../math';
import type { Enemy, Hero, Summon } from '../types';
import { damageEnemy, findEnemy, findHero, rollDamage, type Ctx } from './combat';

const P = FIRE_MAGE.phoenix;

/** 鳳凰的傷害倍率（大招等級越高越痛） */
function levelMult(owner: Hero | undefined): number {
  return skillLevelMult(owner?.skillLevels.phoenix ?? 1);
}

export function summonPhoenix(ctx: Ctx, h: Hero, x: number, y: number): Summon {
  const s = ctx.s;
  const now = s.time;
  const hp = Math.round(h.maxHp * P.hpRatio);
  const m: Summon = {
    id: s.nextId++, kind: 'phoenix', ownerId: h.id, x, y, px: x, py: y,
    hp, maxHp: hp, phase: 'alive', phaseEndsAt: now + P.duration, facing: h.facing,
    targetId: 0, nextAuraAt: now + P.auraTick, nextShotAt: now + 0.3, nextHitAt: now + P.hitTick,
  };
  s.summons.push(m);
  ctx.events.push({ type: 'phoenixSummon', time: now, heroId: h.id, summonId: m.id, x, y });
  return m;
}

export function updateSummons(ctx: Ctx): void {
  const s = ctx.s;
  const now = s.time;
  const keep: Summon[] = [];
  for (const m of s.summons) {
    const owner = findHero(s, m.ownerId);
    if (m.phase === 'egg') {
      if (now >= m.phaseEndsAt) rebirth(ctx, m, owner);
      keep.push(m);
      continue;
    }
    if (now >= m.phaseEndsAt) {
      // 持續時間結束：消失，法師大招開始冷卻
      ctx.events.push({ type: 'phoenixExpire', time: now, summonId: m.id, x: m.x, y: m.y });
      if (owner) owner.skillReadyAt.phoenix = now + P.cooldown * (1 - owner.cdr);
      continue;
    }
    fly(ctx, m, owner);
    const atk = owner?.atk ?? 0;
    const lm = levelMult(owner);
    // 身上的火焰
    if (now >= m.nextAuraAt) {
      m.nextAuraAt += P.auraTick;
      for (const e of s.enemies) {
        if (e.hp <= 0 || !e.inside || dist(m.x, m.y, e.x, e.y) - e.radius > P.auraRadius) continue;
        const { amount, crit } = rollDamage(ctx, atk, P.auraMult * lm);
        damageEnemy(ctx, e, amount, crit, { time: now, sourceHeroId: m.ownerId, skill: 'phoenix' });
      }
    }
    // 噴火球
    if (now >= m.nextShotAt) {
      const t = nearest(s.enemies, m.x, m.y, P.shotRange);
      if (t) {
        m.nextShotAt = now + P.shotInterval;
        const dx = t.x - m.x;
        const dy = t.y - m.y;
        const len = Math.hypot(dx, dy) || 1;
        const sp = FIRE_MAGE.basic.projectileSpeed;
        const id = s.nextId++;
        s.projectiles.push({
          id, kind: 'fireball', team: 'hero', ownerId: m.ownerId, targetId: t.id,
          x: m.x, y: m.y, px: m.x, py: m.y, speed: sp, vx: (dx / len) * sp, vy: (dy / len) * sp,
          damageMult: P.shotMult * lm, baseAtk: atk, splash: FIRE_MAGE.basic.splash, expireAt: now + 2,
        });
        ctx.events.push({ type: 'phoenixShot', time: now, summonId: m.id, projectileId: id });
      }
    }
    // 貼身的敵人反擊
    if (now >= m.nextHitAt) {
      m.nextHitAt += P.hitTick;
      let taken = 0;
      for (const e of s.enemies) {
        if (e.hp <= 0 || !e.inside || now < e.stunUntil) continue;
        // 敵人在自己的攻擊距離內就打得到鳳凰（投斧手可以從遠處丟）
        const reach = Math.max(P.minReach, e.range);
        if (dist(m.x, m.y, e.x, e.y) - e.radius - P.radius > reach) continue;
        taken += rollDamage(ctx, e.atk, P.hitMult, false).amount;
      }
      if (taken > 0) {
        m.hp -= taken;
        ctx.events.push({
          type: 'damage', time: now, targetId: m.id, targetKind: 'summon', amount: taken, crit: false,
          x: m.x, y: m.y, sourceTeam: 'enemy', skill: 'melee',
        });
        if (m.hp <= 0) {
          // 變成鳳凰蛋
          m.hp = 0;
          m.phase = 'egg';
          m.phaseEndsAt = now + P.eggTime;
          ctx.events.push({ type: 'phoenixDeath', time: now, summonId: m.id, x: m.x, y: m.y });
        }
      }
    }
    keep.push(m);
  }
  s.summons = keep;
}

/** 蛋孵化：滿血復活、持續時間重新計算，並對周圍爆炸 */
function rebirth(ctx: Ctx, m: Summon, owner: Hero | undefined): void {
  const s = ctx.s;
  const now = s.time;
  if (owner) m.maxHp = Math.round(owner.maxHp * P.hpRatio);
  m.hp = m.maxHp;
  m.phase = 'alive';
  m.phaseEndsAt = now + P.duration;
  m.nextAuraAt = now + P.auraTick;
  m.nextShotAt = now + 0.3;
  m.nextHitAt = now + P.hitTick;
  ctx.events.push({ type: 'phoenixRebirth', time: now, summonId: m.id, x: m.x, y: m.y, radius: P.rebirthRadius });
  for (const e of s.enemies) {
    if (e.hp <= 0 || dist(m.x, m.y, e.x, e.y) - e.radius > P.rebirthRadius) continue;
    const { amount, crit } = rollDamage(ctx, owner?.atk ?? 0, P.rebirthMult * levelMult(owner));
    damageEnemy(ctx, e, amount, crit, {
      time: now, sourceHeroId: m.ownerId, skill: 'phoenix',
      knock: { dx: e.x - m.x, dy: e.y - m.y, speed: 5 }, stun: 0.4,
    });
  }
}

/** 飛行：衝向法師附近敵人最密集的地方（目標死了才換），沒有敵人就回法師身邊盤旋 */
function fly(ctx: Ctx, m: Summon, owner: Hero | undefined): void {
  const s = ctx.s;
  const ox = owner?.alive ? owner.x : m.x;
  const oy = owner?.alive ? owner.y : m.y;
  let target = findEnemy(s, m.targetId);
  if (!target || !target.inside || dist(ox, oy, target.x, target.y) > P.leash) {
    target = densest(s.enemies, ox, oy, P.leash, P.auraRadius);
    m.targetId = target?.id ?? 0;
  }
  let gx: number;
  let gy: number;
  if (target) {
    gx = target.x;
    gy = target.y;
  } else {
    // 法師身後上方盤旋
    const a = s.time * 1.6;
    gx = ox + Math.cos(a) * 1.8;
    gy = oy + Math.sin(a) * 1.2;
  }
  const dx = gx - m.x;
  const dy = gy - m.y;
  const len = Math.hypot(dx, dy);
  if (len > 0.2) {
    const step = Math.min(len, P.speed * DT);
    m.x += (dx / len) * step;
    m.y += (dy / len) * step;
    if (Math.abs(dx) > 0.1) m.facing = dx > 0 ? 1 : -1;
  }
}

function nearest(enemies: Enemy[], x: number, y: number, range: number): Enemy | undefined {
  let best: Enemy | undefined;
  let bestD = range;
  for (const e of enemies) {
    if (e.hp <= 0 || !e.inside) continue;
    const d = dist(x, y, e.x, e.y) - e.radius;
    if (d <= bestD) {
      bestD = d;
      best = e;
    }
  }
  return best;
}

/** 範圍內「周圍敵人最多」的敵人（鳳凰衝進敵群用） */
function densest(enemies: Enemy[], x: number, y: number, range: number, around: number): Enemy | undefined {
  const cands = enemies.filter((e) => e.hp > 0 && e.inside && dist(x, y, e.x, e.y) - e.radius <= range);
  let best: Enemy | undefined;
  let bestN = -1;
  for (const c of cands) {
    let n = 0;
    for (const e of cands) if (dist(c.x, c.y, e.x, e.y) <= around) n++;
    if (n > bestN) {
      bestN = n;
      best = c;
    }
  }
  return best;
}
