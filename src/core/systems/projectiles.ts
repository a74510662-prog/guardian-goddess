import { DT } from '../constants';
import { ARCHER, FIRE_MAGE, KNIGHT_LEON, skillLevelMult, skillLvOf } from '../data/heroes';
import { dist } from '../math';
import type { Enemy, Hero, Projectile } from '../types';
import { damageSummon, findTargetableSummon } from './summons';
import { applyHolyMark, applyMageBurn, damageEnemy, healHero, damageHero, damageStatue, findEnemy, findHero, rollDamage, type Ctx } from './combat';
import { HOLY_TALENT, holyBoltTalent, isMarked, DEATH_TALENT, deathArrowTalent, ROLL_TALENT, fireballIgnites, isBroken, shieldThrowTalent, THROW_TALENT } from './talent-fx';
import { areaMultFor } from '../data/skill-tags';
import { atkFor } from '../data/attributes';
import { fireHolyBolt } from './heroes';
import { durMult } from './talent-fx';

export function updateProjectiles(ctx: Ctx): void {
  const s = ctx.s;
  const now = s.time;
  const keep: Projectile[] = [];
  for (const p of s.projectiles) {
    if (p.kind === 'shield') {
      if (updateShield(ctx, p)) keep.push(p);
      continue;
    }
    if (p.kind === 'arrow' || p.kind === 'deathArrow') {
      if (updateArrow(ctx, p)) keep.push(p);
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
      const m = h ? undefined : findTargetableSummon(ctx, p.targetId);
      if (h && h.alive) {
        tx = h.x;
        ty = h.y;
        tr = h.radius;
      } else if (m) {
        tx = m.x;
        ty = m.y;
        tr = FIRE_MAGE.phoenix.radius;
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
  ctx.events.push({ type: 'explode', time: now, x: p.x, y: p.y, kind: p.kind, ownerId: p.ownerId });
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
      damageMult: fb.burnMult * skillLevelMult(skillLvOf(findHero(s, p.ownerId), 'fireBomb')), baseAtk: p.baseAtk, speed: 0, targetId: 0,
    });
    return;
  }
  if (p.team === 'hero') {
    const owner = findHero(s, p.ownerId);
    // 火球：主目標全傷，周圍濺射 60%
    for (const e of s.enemies) {
      if (e.hp <= 0) continue;
      const d = dist(p.x, p.y, e.x, e.y) - e.radius;
      const main = e.id === p.targetId;
      if (!main && d > p.splash) continue;
      // 聖光彈主目標：祭司天賦（審判、聖痕）
      const judge = main && owner && p.kind === 'holyBolt' ? holyBoltOnMain(ctx, owner, e) : 1;
      const { amount, crit } = rollDamage(ctx, p.baseAtk, p.damageMult * (main ? judge : 0.6));
      // 天賦「點燃」「濺射點燃」（只有火球，燃燒彈不算）：先上燃燒再算傷害（打死也能觸發野火）
      if (owner && (p.skill ?? 'fireball') === 'fireball' && p.kind === 'fireball' && fireballIgnites(owner, main)) applyMageBurn(owner, e, now);
      damageEnemy(ctx, e, amount, crit, {
        time: now, sourceHeroId: p.ownerId, skill: p.skill ?? 'fireball',
        knock: { dx: e.x - p.x + p.vx * 0.01, dy: e.y - p.y + p.vy * 0.01, speed: main ? 2 : 1.2 },
      });
    }
    if (owner && p.kind === 'holyBolt') holyBounce(ctx, owner, p);
    return;
  }
  const { amount } = rollDamage(ctx, p.baseAtk, p.damageMult, false);
  if (p.targetId === 0) damageStatue(ctx, amount, now, 'axe');
  else {
    const h = findHero(s, p.targetId);
    if (h) damageHero(ctx, h, amount, now, 'axe', 'enemy', { basic: true });
    else {
      const m = findTargetableSummon(ctx, p.targetId);
      if (m) damageSummon(ctx, m, amount, 'axe');
    }
  }
}

/** 聖光彈打中主目標（祭司天賦）：審判（層數到上限 → 這發 ×3 並治療牠周圍友方，同一隻每 4 秒 1 次）、聖痕（先上再算傷害）。回傳傷害倍率 */
function holyBoltOnMain(ctx: Ctx, owner: Hero, main: Enemy): number {
  const s = ctx.s;
  const now = s.time;
  let mult = 1;
  if (holyBoltTalent(owner).judgment && isMarked(main, now) && main.hmStacks >= main.hmMax && now >= main.judgeReadyAt) {
    main.judgeReadyAt = now + HOLY_TALENT.judgeCd;
    mult = HOLY_TALENT.judgeMult;
    const r = HOLY_TALENT.judgeRadius * areaMultFor(owner, 'holyBolt');
    for (const o of s.heroes) {
      if (o.alive && dist(o.x, o.y, main.x, main.y) <= r) healHero(ctx, owner, 'judgment', o, atkFor(owner, 'holyBolt') * HOLY_TALENT.judgeHeal, now);
    }
    ctx.events.push({ type: 'smite', time: now, heroId: owner.id, x: main.x, y: main.y, radius: r });
  }
  applyHolyMark(owner, main, 1, now);
  return mult;
}

/** 聖光彈跳：從主目標彈到附近沒打過的敵人（傷害 50%，只減一次） */
function holyBounce(ctx: Ctx, owner: Hero, p: Projectile): void {
  const s = ctx.s;
  if ((p.bounces ?? 0) <= 0) return;
  const main = s.enemies.find((e) => e.id === p.targetId);
  if (!main) return;
  const hit = [...(p.hitIds ?? []), main.id];
  const next = s.enemies
    .filter((e) => e.hp > 0 && !hit.includes(e.id) && dist(main.x, main.y, e.x, e.y) <= HOLY_TALENT.bounceRange)
    .sort((a, b) => dist(main.x, main.y, a.x, a.y) - dist(main.x, main.y, b.x, b.y))[0];
  if (!next) return;
  const dx = next.x - main.x;
  const dy = next.y - main.y;
  const l = Math.hypot(dx, dy) || 1;
  const first = !(p.hitIds && p.hitIds.length > 0);
  fireHolyBolt(ctx, owner, main.x, main.y, next, first ? p.damageMult * HOLY_TALENT.bounceMult : p.damageMult, dx / l, dy / l, p.bounces! - 1, hit);
}

/** 飛盾：去程直線飛到最遠，回程追著騎士飛回來；去程、回程各打一次路徑上的敵人。回傳 false＝收回 */
function updateShield(ctx: Ctx, p: Projectile): boolean {
  const s = ctx.s;
  const now = s.time;
  const st = KNIGHT_LEON.shieldThrow;
  const owner = findHero(s, p.ownerId);
  if (!owner || !owner.alive || now >= p.expireAt) return false;
  const tt = shieldThrowTalent(owner);
  if (p.returning) {
    const dx = owner.x - p.x;
    const dy = owner.y - p.y;
    const len = Math.hypot(dx, dy) || 1;
    if (len <= owner.radius + 0.4) {
      shieldCaught(ctx, p, owner, tt);
      return false;
    }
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
  // 重盾之魂：護甲越高路線越寬（最多 2 倍）；有範圍標籤後也吃範圍加成
  const hitR = st.hitRadius * tt.widthMult * areaMultFor(owner, 'shieldThrow');
  const knock = st.knockback + tt.knock;
  const stun = st.stun + tt.stun;
  for (const e of s.enemies) {
    if (e.hp <= 0 || hit.includes(e.id)) continue;
    if (dist(p.x, p.y, e.x, e.y) - e.radius > hitR) continue;
    hit.push(e.id);
    shieldHit(ctx, p, owner, tt, e, !p.returning && knock > 0 ? { dx: p.vx, dy: p.vy, speed: knock } : undefined, !p.returning && stun > 0 ? stun : undefined);
  }
  return true;
}

/** 飛盾打中一隻：攻擊力部分＋天賦轉換（護甲 × 比例、破甲重擊看破防層數、守護者之怒） */
function shieldHit(ctx: Ctx, p: Projectile, owner: Hero, tt: ReturnType<typeof shieldThrowTalent>, e: Enemy,
  knock?: { dx: number; dy: number; speed: number }, stun?: number): void {
  const now = ctx.s.time;
  const stacks = isBroken(e, now) ? e.brkStacks : 0;
  const flat = (p.flatDmg ?? 0) + Math.max(0, owner.armor) * (tt.armorRatio + tt.smash * stacks);
  const { amount, crit } = rollDamage(ctx, p.baseAtk, p.damageMult, true, flat);
  damageEnemy(ctx, e, amount, crit, { time: now, sourceHeroId: p.ownerId, skill: 'shieldThrow', knock, stun, cc: true });
}

/** 飛盾回到手上：鐵壁迴響（護甲加成 4 秒）、彈射（多彈向附近敵人，每隻一次） */
function shieldCaught(ctx: Ctx, p: Projectile, owner: Hero, tt: ReturnType<typeof shieldThrowTalent>): void {
  const now = ctx.s.time;
  if (tt.echo > 0) owner.echoUntil = now + THROW_TALENT.echoDuration * durMult(owner);
  if (tt.ricochet <= 0) return;
  const cands = ctx.s.enemies
    .filter((e) => e.hp > 0 && e.inside && dist(owner.x, owner.y, e.x, e.y) - e.radius <= THROW_TALENT.ricochetRange)
    .sort((a, b) => dist(owner.x, owner.y, a.x, a.y) - dist(owner.x, owner.y, b.x, b.y))
    .slice(0, tt.ricochet);
  for (const e of cands) {
    shieldHit(ctx, p, owner, tt, e);
    ctx.events.push({ type: 'shieldThrow', time: now, heroId: owner.id, projectileId: p.id, dirX: e.x - owner.x, dirY: e.y - owner.y });
  }
}

/** 弓箭手的箭：追蹤目標。普通箭打一次就消失；索命箭打 3 次（目標死了就在攻擊範圍內找最近的敵人打剩下的次數）。回傳 false＝消失 */
function updateArrow(ctx: Ctx, p: Projectile): boolean {
  const s = ctx.s;
  const now = s.time;
  const death = p.kind === 'deathArrow';
  if (now >= p.expireAt) return false;
  let target = findEnemy(s, p.targetId);
  if (!target) {
    if (!death) return false;
    target = nearestTo(s.enemies, p.x, p.y, p.seekRange ?? 8);
    if (!target) return false;
    p.targetId = target.id;
  }
  const dx = target.x - p.x;
  const dy = target.y - p.y;
  const len = Math.hypot(dx, dy) || 1;
  const reach = target.radius + 0.35;
  if (len > reach) {
    p.vx = (dx / len) * p.speed;
    p.vy = (dy / len) * p.speed;
    const step = Math.min(len, p.speed * DT);
    p.x += (dx / len) * step;
    p.y += (dy / len) * step;
    if (dist(p.x, p.y, target.x, target.y) > reach) return true;
  } else {
    // 黏在目標身上（索命箭連打時）
    p.x = target.x - (p.vx / p.speed) * reach * 0.5;
    p.y = target.y - (p.vy / p.speed) * reach * 0.5;
  }
  if (now < (p.nextHitAt ?? 0)) return true;
  const { amount, crit } = rollDamage(ctx, p.baseAtk, p.damageMult);
  ctx.events.push({ type: 'arrowHit', time: now, x: target.x, y: target.y, death });
  // 衝擊箭（翻滾射擊天賦）：擊退較遠；Boss 改成短暫緩速；標記「被擊退」給震退用
  let knock = 0.8;
  if (p.knock) {
    if (target.boss) target.slowUntil = Math.max(target.slowUntil, now + ROLL_TALENT.bossSlow);
    else knock = p.knock;
    target.knockedUntil = now + ROLL_TALENT.knockedDuration;
    target.knockedBy = p.ownerId;
  }
  damageEnemy(ctx, target, amount, crit, {
    time: now, sourceHeroId: p.ownerId, skill: death ? 'deathArrow' : p.skill ?? 'arrow',
    knock: { dx: p.vx, dy: p.vy, speed: knock },
    // 只有翻滾射擊的衝擊箭（天賦震退）算控場；一般箭的小擊退不算
    cc: !!p.knock,
  });
  p.hitsLeft = (p.hitsLeft ?? 1) - 1;
  p.nextHitAt = now + ARCHER_HIT_GAP;
  const owner = death ? findHero(s, p.ownerId) : undefined;
  if (owner) {
    const dt = deathArrowTalent(owner);
    // 無盡追獵：擊殺時追蹤次數 +1（每支最多 +3）
    if (dt.endless && target.hp <= 0 && (p.bonusHits ?? 0) < DEATH_TALENT.endlessCap) {
      p.bonusHits = (p.bonusHits ?? 0) + 1;
      p.hitsLeft += 1;
    }
    if (target.hp > 0) {
      // 索命印記：3 秒內受到這位弓箭手所有傷害提高
      if (dt.mark) {
        target.markUntil = now + DEATH_TALENT.markDuration;
        target.markBy = owner.id;
      }
      // 元素纏身：目標身上的元素效果延長
      if (dt.entangle > 0) {
        if (target.burnUntil > now) target.burnUntil += dt.entangle;
        if (target.frozenUntil > now) {
          target.frozenUntil += dt.entangle;
          target.stunUntil = Math.max(target.stunUntil, target.frozenUntil);
          target.freezeReadyAt += dt.entangle;
        }
        if (target.slowUntil > now) target.slowUntil += dt.entangle;
      }
    }
  }
  // 萬箭齊發：穿透的箭改追附近還沒打過的敵人
  if (!death && p.hitsLeft > 0) {
    const hit = p.hitIds ?? (p.hitIds = []);
    hit.push(target.id);
    const next = s.enemies
      .filter((e) => e.hp > 0 && !hit.includes(e.id) && dist(p.x, p.y, e.x, e.y) <= ROLL_TALENT.pierceSeek)
      .sort((a, b) => dist(p.x, p.y, a.x, a.y) - dist(p.x, p.y, b.x, b.y))[0];
    if (!next) return false;
    p.targetId = next.id;
    p.nextHitAt = 0;
  }
  return p.hitsLeft > 0;
}

const ARCHER_HIT_GAP = ARCHER.deathArrow.hitGap;

function nearestTo(enemies: Enemy[], x: number, y: number, range: number): Enemy | undefined {
  let best: Enemy | undefined;
  let bestD = Infinity;
  for (const e of enemies) {
    if (e.hp <= 0 || !e.inside) continue;
    const d = dist(x, y, e.x, e.y) - e.radius;
    if (d <= range && d < bestD) {
      bestD = d;
      best = e;
    }
  }
  return best;
}
