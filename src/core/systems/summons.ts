// 召喚物：火焰法師的大招「祕法★火鳳凰」。
// 鳳凰持續 15 秒，飛得比法師慢，不跟隨法師：在召喚處附近自己飛向敵群，用火焰吐息一次燒 3 個敵人；敵人會優先鎖定召喚物攻擊（嘲諷 > 召喚物 > 英雄 > 女神）。
// 被打死會變成鳳凰蛋（不會被攻擊），5 秒後復活並爆炸，持續時間重新計算，可以無限次復活。
// 持續時間走完才真正消失。大招召喚完就開始冷卻，場上可以同時有多隻鳳凰（2026-12-03 使用者定）。
import { DT } from '../constants';
import { atkFor } from '../data/attributes';
import { FIRE_MAGE, skillLevelMult, skillLv } from '../data/heroes';
import { dist } from '../math';
import type { Enemy, EntityId, Hero, Summon } from '../types';
import { applyMageBurn, damageEnemy, findEnemy, findHero, rollDamage, type Ctx } from './combat';
import { durMult, phoenixTalent } from './talent-fx';

const P = FIRE_MAGE.phoenix;

/** 鳳凰的傷害倍率（大招等級越高越痛） */
function levelMult(owner: Hero | undefined): number {
  return skillLevelMult(owner ? skillLv(owner, 'phoenix') : 1);
}

export function summonPhoenix(ctx: Ctx, h: Hero, x: number, y: number): Summon {
  const s = ctx.s;
  const now = s.time;
  const tf = phoenixTalent(h);
  const hp = Math.round(h.maxHp * P.hpRatio * tf.hpMult);
  const m: Summon = {
    id: s.nextId++, kind: 'phoenix', ownerId: h.id, x, y, px: x, py: y,
    hp, maxHp: hp, phase: 'alive', phaseEndsAt: now + (P.duration + tf.extraDuration) * durMult(h), facing: h.facing,
    targetId: 0, ax: x, ay: y, nextShotAt: now + 0.5, nextHitAt: now + P.hitTick,
  };
  s.summons.push(m);
  ctx.events.push({ type: 'phoenixSummon', time: now, heroId: h.id, summonId: m.id, x, y });
  return m;
}

/** 敵人打召喚物（2026-12-04：敵人會主動鎖定召喚物攻擊，取代舊的「貼身自動反擊」） */
export function damageSummon(ctx: Ctx, m: Summon, amount: number, skill: string): void {
  if (m.hp <= 0) return;
  const now = ctx.s.time;
  // 天賦「熾羽」：鳳凰（含蛋）受到的傷害降低
  const tf = phoenixTalent(findHero(ctx.s, m.ownerId));
  if (tf.takenMult < 1) amount = Math.max(1, Math.round(amount * tf.takenMult));
  m.hp -= amount;
  ctx.events.push({
    type: 'damage', time: now, targetId: m.id, targetKind: 'summon', amount, crit: false,
    x: m.x, y: m.y, sourceTeam: 'enemy', skill,
  });
  if (m.hp > 0) return;
  if (m.phase === 'egg') {
    // 2026-12-04 使用者：蛋被打破，鳳凰不會再孵化（下一次 updateSummons 移除）
    m.hp = 0;
    ctx.events.push({ type: 'phoenixEggBreak', time: now, summonId: m.id, x: m.x, y: m.y });
    return;
  }
  {
    // 變成鳳凰蛋（蛋有自己的生命，敵人可以打）
    // 天賦「不滅之卵」蛋的生命、「速孵」孵化時間
    m.hp = Math.max(1, Math.round(m.maxHp * (P.eggHpRatio + tf.eggHpRatioAdd)));
    m.phase = 'egg';
    m.phaseEndsAt = now + Math.max(0.5, P.eggTime - tf.hatchCut);
    ctx.events.push({ type: 'phoenixDeath', time: now, summonId: m.id, x: m.x, y: m.y });
  }
}

/** 可以被敵人攻擊的召喚物（2026-12-04 起鳳凰蛋也可以被攻擊） */
export function findTargetableSummon(ctx: Ctx, id: EntityId | null): Summon | undefined {
  if (id === null) return undefined;
  const m = ctx.s.summons.find((x) => x.id === id);
  return m && m.hp > 0 ? m : undefined;
}

export function nearestTargetableSummon(ctx: Ctx, x: number, y: number, range: number): Summon | undefined {
  let best: Summon | undefined;
  let bd = range;
  for (const m of ctx.s.summons) {
    if (m.hp <= 0) continue;
    const d = dist(x, y, m.x, m.y);
    if (d <= bd) {
      bd = d;
      best = m;
    }
  }
  return best;
}

export function updateSummons(ctx: Ctx): void {
  const s = ctx.s;
  const now = s.time;
  const keep: Summon[] = [];
  for (const m of s.summons) {
    const owner = findHero(s, m.ownerId);
    if (m.phase === 'egg') {
      if (m.hp <= 0) continue; // 蛋被打破了
      if (now >= m.phaseEndsAt) rebirth(ctx, m, owner);
      keep.push(m);
      continue;
    }
    if (now >= m.phaseEndsAt) {
      // 持續時間結束：消失（冷卻在召喚時就開始算了）
      ctx.events.push({ type: 'phoenixExpire', time: now, summonId: m.id, x: m.x, y: m.y });
      continue;
    }
    fly(ctx, m, owner);
    const atk = owner ? atkFor(owner, 'phoenix') : 0;
    const tf = phoenixTalent(owner);
    const lm = levelMult(owner) * tf.breathMult;
    // 火焰吐息：固定三道，各打不同敵人、各自有傷害（2026-12-04 使用者定）
    if (now >= m.nextShotAt) {
      const streams = breathStreams(s.enemies, m, P.breathTargets + tf.extraBreaths);
      if (streams.length > 0) {
        m.nextShotAt = now + P.breathInterval;
        m.facing = streams[0].x >= m.x ? 1 : -1;
        ctx.events.push({ type: 'phoenixBreath', time: now, summonId: m.id, targets: streams.map((t) => ({ x: t.x, y: t.y, hit: t.hits.length > 0, targetId: t.hits[0]?.id ?? 0 })) });
        for (const t of streams) {
          for (const e of t.hits) {
            // 天賦「焚燒吐息」：被吐息打到的敵人燃燒
            if (tf.burnBreath && owner) applyMageBurn(owner, e, now);
            const { amount, crit } = rollDamage(ctx, atk, P.breathMult * lm);
            damageEnemy(ctx, e, amount, crit, { time: now, sourceHeroId: m.ownerId, skill: 'phoenix' });
          }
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
  const tf = phoenixTalent(owner);
  if (owner) m.maxHp = Math.round(owner.maxHp * P.hpRatio * tf.hpMult);
  m.hp = m.maxHp;
  m.phase = 'alive';
  m.phaseEndsAt = now + (P.duration + tf.extraDuration) * durMult(owner);
  // 天賦「浴火爆炸」：半徑＋傷害
  const radius = P.rebirthRadius + tf.blastRadiusAdd;
  m.nextShotAt = now + 0.5;
  m.nextHitAt = now + P.hitTick;
  ctx.events.push({ type: 'phoenixRebirth', time: now, summonId: m.id, x: m.x, y: m.y, radius });
  for (const e of s.enemies) {
    if (e.hp <= 0 || dist(m.x, m.y, e.x, e.y) - e.radius > radius) continue;
    const { amount, crit } = rollDamage(ctx, owner ? atkFor(owner, 'phoenix') : 0, P.rebirthMult * levelMult(owner) * tf.blastMult);
    damageEnemy(ctx, e, amount, crit, {
      time: now, sourceHeroId: m.ownerId, skill: 'phoenix',
      knock: { dx: e.x - m.x, dy: e.y - m.y, speed: 5 }, stun: 0.4, cc: true,
    });
  }
}

/** 飛行：衝向法師附近敵人最密集的地方（目標死了才換），沒有敵人就回法師身邊盤旋 */
function fly(ctx: Ctx, m: Summon, owner: Hero | undefined): void {
  const s = ctx.s;
  // 2026-12-04 使用者：鳳凰不再跟隨法師 → 以召喚位置為中心找敵人、沒敵人就在召喚處盤旋
  void owner;
  const ox = m.ax;
  const oy = m.ay;
  let target = findEnemy(s, m.targetId);
  if (!target || !target.inside || dist(ox, oy, target.x, target.y) > P.leash) {
    target = densest(s.enemies, ox, oy, P.leash, P.breathRange * 0.6);
    m.targetId = target?.id ?? 0;
  }
  let gx: number;
  let gy: number;
  if (target) {
    gx = target.x;
    gy = target.y;
    m.hx = undefined;
    m.hy = undefined;
  } else {
    // 2026-12-04 使用者：沒敵人時不飛回召喚處 → 在目前位置就地盤旋
    if (m.hx === undefined || m.hy === undefined) {
      m.hx = m.x;
      m.hy = m.y;
    }
    const a = s.time * 1.6;
    gx = m.hx + Math.cos(a) * 1.8;
    gy = m.hy + Math.sin(a) * 1.2;
  }
  const dx = gx - m.x;
  const dy = gy - m.y;
  const len = Math.hypot(dx, dy);
  // 追敵人時飛到吐息範圍內就停下來噴（不用貼上去）
  if (len > (target ? P.breathRange * 0.55 : 0.2)) {
    const step = Math.min(len, P.speed * DT);
    m.x += (dx / len) * step;
    m.y += (dy / len) * step;
    if (Math.abs(dx) > 0.1) m.facing = dx > 0 ? 1 : -1;
  }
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

/** 三道吐息的落點與各自打到的敵人。
 *  1. 吐息範圍內最近的敵人，一道一隻；2. 不足三道時找稍遠的其他敵人；
 *  3. 還不足就以主要目標方向往左右散開，末端燒一小圈（不重複打已被吐息打到的敵人）。
 *  吐息範圍內沒有敵人就不吐。 */
export function breathStreams(enemies: Enemy[], m: Summon, count: number = P.breathTargets): { x: number; y: number; hits: Enemy[] }[] {
  const alive = enemies.filter((e) => e.hp > 0 && e.inside);
  const d = (e: Enemy) => dist(m.x, m.y, e.x, e.y) - e.radius;
  const byDist = alive.filter((e) => d(e) <= P.breathFarRange).sort((p, q) => d(p) - d(q));
  if (byDist.length === 0 || d(byDist[0]) > P.breathRange) return [];
  const picked = byDist.slice(0, count);
  const out = picked.map((e) => ({ x: e.x, y: e.y, hits: [e] }));
  if (out.length < count) {
    const used = new Set(picked);
    const main = picked[0];
    const base = Math.atan2(main.y - m.y, main.x - m.x);
    let side = 1;
    if (picked.length > 1) {
      const da = Math.atan2(picked[1].y - m.y, picked[1].x - m.x) - base;
      side = Math.sin(da) > 0 ? -1 : 1;
    }
    // 缺幾道就往兩側依序散開（3 道時同原本；天賦「第四道」多的再往外散）
    const spreads: number[] = [];
    for (let i = 0; spreads.length < count - out.length; i++) spreads.push((i % 2 === 0 ? side : -side) * (Math.floor(i / 2) + 1));
    for (const sgn of spreads) {
      const a = base + sgn * P.breathSpread;
      const x = m.x + Math.cos(a) * P.breathRange;
      const y = m.y + Math.sin(a) * P.breathRange;
      const hits = alive.filter((e) => !used.has(e) && dist(x, y, e.x, e.y) - e.radius <= P.breathEndRadius);
      for (const e of hits) used.add(e);
      out.push({ x, y, hits });
    }
  }
  return out;
}
