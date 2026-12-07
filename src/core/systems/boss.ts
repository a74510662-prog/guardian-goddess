// Boss 獸人戰士（雙斧女戰士，2026-12-04 使用者設計）：強調機動性。
// 每個招式都先在地上顯示預警範圍（bossWarn 事件），時間到才出手，玩家看得到就躲得掉。
//   技能 1 丟擲斧頭（紅斧）：丟向最遠的英雄，落地停留 3 秒成為危險區；Boss 高速衝去撿回，撿到就重置冷卻
//   技能 2 鎖鏈斧頭（藍斧）：英雄靠近時揮轉鎖鏈斧，打自身周圍
//   技能 3 雙斧跳砍：跳向一位英雄，落點 4 倍傷害＋暈眩
//   絕招 龍捲風：半血以下開始用，化成龍捲風追英雄、持續範圍傷害並把人吸進來
//   普攻：近戰平砍附加流血（在 enemies.ts 的 attack 呼叫 applyBleed）
import { DT } from '../constants';
import { BOSS } from '../data/enemies';
import { dist } from '../math';
import { random } from '../rng';
import type { MapDef } from '../data/map';
import type { BossState, Enemy, Hero } from '../types';
import { damageHero, damageStatue, rollDamage, statusDuration, type Ctx } from './combat';
import { whirlUnstoppable } from './talent-fx';

export function newBossState(now: number): BossState {
  const t = now + BOSS.firstSkillDelay;
  return { act: null, throwReadyAt: t, chainReadyAt: t, jumpReadyAt: t + 2, tornadoReadyAt: 0, axe: null };
}

/** Boss 遠離溫泉（2026-12-04 使用者）：這一點在不在溫泉禁區裡 */
export function inSpringZone(map: MapDef, x: number, y: number): boolean {
  return dist(x, y, map.spring.x, map.spring.y) < BOSS.springAvoid;
}

/** Boss 遠離溫泉：被推回禁區外緣 */
export function keepOutOfSpring(map: MapDef, e: Enemy): void {
  const sp = map.spring;
  const d = dist(e.x, e.y, sp.x, sp.y);
  if (d >= BOSS.springAvoid) return;
  const k = d < 0.01 ? 1 : 1 / d;
  const dx = d < 0.01 ? 1 : (e.x - sp.x) * k;
  const dy = d < 0.01 ? 0 : (e.y - sp.y) * k;
  e.x = sp.x + dx * BOSS.springAvoid;
  e.y = sp.y + dy * BOSS.springAvoid;
}

/** Boss 會鎖定的英雄：活著、而且不在溫泉禁區裡 */
function aliveHeroes(ctx: Ctx, map: MapDef): Hero[] {
  return ctx.s.heroes.filter((h) => h.alive && !inSpringZone(map, h.x, h.y));
}

function nearest(list: Hero[], x: number, y: number): Hero | undefined {
  let best: Hero | undefined;
  let bd = Infinity;
  for (const h of list) {
    const d = dist(x, y, h.x, h.y);
    if (d < bd) {
      bd = d;
      best = h;
    }
  }
  return best;
}

function moveToward(e: Enemy, tx: number, ty: number, speed: number): boolean {
  const d = dist(e.x, e.y, tx, ty);
  if (d < 0.05) return true;
  const step = Math.min(d, speed * DT);
  e.x += ((tx - e.x) / d) * step;
  e.y += ((ty - e.y) / d) * step;
  if (Math.abs(tx - e.x) > 0.05) e.facing = tx > e.x ? 1 : -1;
  e.moving = true;
  return step >= d - 1e-6;
}

/** 圓形範圍內的英雄（與女神）各受一次傷害 */
function hitArea(ctx: Ctx, e: Enemy, x: number, y: number, r: number, mult: number, skill: string, hitStatue = true): Hero[] {
  const now = ctx.s.time;
  const hit: Hero[] = [];
  for (const h of ctx.s.heroes) {
    if (!h.alive || dist(x, y, h.x, h.y) - h.radius > r) continue;
    if (damageHero(ctx, h, rollDamage(ctx, e.atk, mult, false).amount, now, skill, 'boss')) hit.push(h);
  }
  const st = ctx.s.statue;
  if (hitStatue && dist(x, y, st.x, st.y) - st.radius <= r) damageStatue(ctx, rollDamage(ctx, e.atk, mult, false).amount, now, skill);
  return hit;
}

/** 普攻流血：疊一層（最多 bleedMax），刷新持續時間 */
export function applyBleed(ctx: Ctx, e: Enemy, h: Hero): void {
  if (!h.alive) return;
  const now = ctx.s.time;
  h.bleedStacks = Math.min(BOSS.bleedMax, (now < h.bleedUntil ? h.bleedStacks : 0) + 1);
  h.bleedUntil = now + statusDuration(h, BOSS.bleedTime);
  h.bleedDmg = Math.max(1, Math.round(e.atk * BOSS.bleedMult));
  if (h.bleedNextAt <= now) h.bleedNextAt = now + 1;
}

/** 英雄身上的流血每秒扣血（heroes.ts 每 tick 呼叫） */
export function tickBleed(ctx: Ctx, h: Hero): void {
  const now = ctx.s.time;
  if (h.bleedStacks <= 0) return;
  if (now >= h.bleedUntil) {
    h.bleedStacks = 0;
    return;
  }
  if (now >= h.bleedNextAt) {
    h.bleedNextAt = now + 1;
    damageHero(ctx, h, h.bleedDmg * h.bleedStacks, now, 'bleed', 'boss', { dot: true });
  }
}

/** 地上的紅斧：危險區持續傷害、時間到消失 */
function updateAxe(ctx: Ctx, e: Enemy, b: BossState): void {
  const a = b.axe;
  if (!a) return;
  const now = ctx.s.time;
  if (now >= a.until) {
    b.axe = null;
    return;
  }
  // 落地那一刻：打中落點附近的英雄，之後變成危險區
  if (!a.landed && now >= a.landAt) {
    a.landed = true;
    ctx.events.push({ type: 'bossAxeLand', time: now, enemyId: e.id, x: a.x, y: a.y, radius: BOSS.axeRadius, until: a.until });
    hitArea(ctx, e, a.x, a.y, BOSS.throwHitRadius, BOSS.throwMult, 'bossThrow', false);
  }
  if (now >= a.landAt && now >= a.tickAt) {
    a.tickAt = now + BOSS.axeTick;
    hitArea(ctx, e, a.x, a.y, BOSS.axeRadius, BOSS.axeMult, 'bossAxeZone', false);
  }
}

/** 回傳 true＝這個 tick 由 Boss 技能接管（不走一般的追擊／普攻） */
export function updateBossSkills(ctx: Ctx, e: Enemy, map: MapDef): boolean {
  const s = ctx.s;
  const now = s.time;
  const b = (e.bossState ??= newBossState(now));
  updateAxe(ctx, e, b);
  const act = b.act;

  if (act) {
    switch (act.kind) {
      case 'throw': {
        e.moving = false;
        if (now < act.until) return true;
        // 出手：斧頭飛向預警位置
        const landAt = now + BOSS.throwFlight;
        b.axe = { x: act.tx, y: act.ty, landAt, until: landAt + BOSS.axeStay, tickAt: landAt + BOSS.axeTick, landed: false };
        ctx.events.push({ type: 'bossThrow', time: now, enemyId: e.id, fx: e.x, fy: e.y, tx: act.tx, ty: act.ty, landAt });
        b.act = { kind: 'fetch', until: landAt + BOSS.axeStay };
        return true;
      }
      case 'fetch': {
        // 等斧頭落地後衝過去撿；斧頭消失（時間到）就放棄，冷卻照常
        const a = b.axe;
        if (!a || now >= act.until) {
          b.act = null;
          return false;
        }
        if (now < a.landAt) {
          e.moving = false;
          return true;
        }
        if (moveToward(e, a.x, a.y, e.speed * BOSS.fetchSpeed) || dist(e.x, e.y, a.x, a.y) < 0.6) {
          ctx.events.push({ type: 'bossAxePick', time: now, enemyId: e.id, x: a.x, y: a.y });
          b.axe = null;
          b.act = null;
          b.throwReadyAt = now + BOSS.fetchCd; // 撿回斧頭：重置冷卻
        }
        return true;
      }
      case 'chain': {
        e.moving = false;
        if (now < act.warnUntil) return true;
        if (now >= act.until) {
          b.act = null;
          e.spinUntil = 0;
          return false;
        }
        if (now >= act.tickAt) {
          act.tickAt = now + BOSS.chainTick;
          hitArea(ctx, e, e.x, e.y, BOSS.chainRadius, BOSS.chainMult, 'bossChain');
        }
        return true;
      }
      case 'jump': {
        if (now < act.warnUntil) {
          e.moving = false;
          return true;
        }
        const t = Math.min(1, (now - act.warnUntil) / BOSS.jumpTime);
        e.x = act.fx + (act.tx - act.fx) * t;
        e.y = act.fy + (act.ty - act.fy) * t;
        e.moving = true;
        if (t >= 1) {
          ctx.events.push({ type: 'bossJumpLand', time: now, enemyId: e.id, x: act.tx, y: act.ty, radius: BOSS.jumpRadius });
          for (const h of hitArea(ctx, e, act.tx, act.ty, BOSS.jumpRadius, BOSS.jumpMult, 'bossJump')) {
            // 騎士天賦「不滅旋風」：旋轉中霸體
            if (!h.alive || whirlUnstoppable(h, now)) continue;
            h.stunUntil = Math.max(h.stunUntil, now + statusDuration(h, BOSS.jumpStun));
            ctx.events.push({ type: 'heroStun', time: now, heroId: h.id, until: h.stunUntil });
          }
          b.act = null;
        }
        return true;
      }
      case 'tornado': {
        if (now < act.warnUntil) {
          e.moving = false;
          return true;
        }
        if (now >= act.until) {
          b.act = null;
          e.spinUntil = 0;
          return false;
        }
        const target = nearest(aliveHeroes(ctx, map), e.x, e.y);
        const tx = target ? target.x : s.statue.x;
        const ty = target ? target.y : s.statue.y;
        if (dist(e.x, e.y, tx, ty) > 0.5) moveToward(e, tx, ty, e.speed * BOSS.tornadoSpeed);
        // 把範圍內的英雄往中心吸
        for (const h of s.heroes) {
          if (!h.alive || whirlUnstoppable(h, now)) continue;
          const d = dist(e.x, e.y, h.x, h.y);
          if (d > BOSS.tornadoRadius || d < 0.3) continue;
          const k = Math.min(d - 0.3, BOSS.tornadoPull * DT);
          h.x += ((e.x - h.x) / d) * k;
          h.y += ((e.y - h.y) / d) * k;
        }
        if (now >= act.tickAt) {
          act.tickAt = now + BOSS.tornadoTick;
          hitArea(ctx, e, e.x, e.y, BOSS.tornadoRadius, BOSS.tornadoMult, 'bossTornado');
        }
        return true;
      }
    }
  }

  // ---- 選下一招（照優先順序）----
  const heroes = aliveHeroes(ctx, map);
  if (heroes.length === 0) return false;
  const near = nearest(heroes, e.x, e.y)!;
  const dNear = dist(e.x, e.y, near.x, near.y);

  // 絕招：半血以下，冷卻好就放
  if (e.hp <= e.maxHp * BOSS.tornadoHp && now >= b.tornadoReadyAt && dNear <= BOSS.jumpRange) {
    b.tornadoReadyAt = now + BOSS.tornadoCd;
    const warnUntil = now + BOSS.tornadoWarn;
    const until = warnUntil + BOSS.tornadoTime;
    b.act = { kind: 'tornado', warnUntil, until, tickAt: warnUntil };
    e.spinUntil = until;
    ctx.events.push({ type: 'bossWarn', time: now, enemyId: e.id, x: e.x, y: e.y, radius: BOSS.tornadoRadius, until: warnUntil, follow: true, skill: 'tornado' });
    ctx.events.push({ type: 'bossTornado', time: warnUntil, enemyId: e.id, radius: BOSS.tornadoRadius, until });
    return true;
  }
  // 雙斧跳砍：跳向射程內（不要太近）的英雄，落點鎖定在預警當下的位置
  if (now >= b.jumpReadyAt) {
    const cand = heroes.filter((h) => {
      const d = dist(e.x, e.y, h.x, h.y);
      return d >= BOSS.jumpMinRange && d <= BOSS.jumpRange;
    });
    const t = cand.length ? cand[Math.floor(random(s) * cand.length)] : undefined;
    if (t) {
      b.jumpReadyAt = now + BOSS.jumpCd;
      const warnUntil = now + BOSS.jumpWarn;
      b.act = { kind: 'jump', warnUntil, until: warnUntil + BOSS.jumpTime, fx: e.x, fy: e.y, tx: t.x, ty: t.y };
      e.facing = t.x > e.x ? 1 : -1;
      ctx.events.push({ type: 'bossWarn', time: now, enemyId: e.id, x: t.x, y: t.y, radius: BOSS.jumpRadius, until: warnUntil, follow: false, skill: 'jump' });
      ctx.events.push({ type: 'bossJump', time: warnUntil, enemyId: e.id, fx: e.x, fy: e.y, tx: t.x, ty: t.y, landAt: warnUntil + BOSS.jumpTime });
      return true;
    }
  }
  // 鎖鏈斧頭：英雄貼近時
  if (now >= b.chainReadyAt && dNear <= BOSS.chainTrigger) {
    b.chainReadyAt = now + BOSS.chainCd;
    const warnUntil = now + BOSS.chainWarn;
    const until = warnUntil + BOSS.chainTime;
    b.act = { kind: 'chain', warnUntil, until, tickAt: warnUntil };
    e.spinUntil = until;
    ctx.events.push({ type: 'bossWarn', time: now, enemyId: e.id, x: e.x, y: e.y, radius: BOSS.chainRadius, until: warnUntil, follow: true, skill: 'chain' });
    ctx.events.push({ type: 'bossChain', time: warnUntil, enemyId: e.id, radius: BOSS.chainRadius, until });
    return true;
  }
  // 丟擲斧頭：射程內最遠的英雄
  if (now >= b.throwReadyAt && !b.axe) {
    let far: Hero | undefined;
    let fd = -1;
    for (const h of heroes) {
      const d = dist(e.x, e.y, h.x, h.y);
      if (d >= BOSS.throwMinRange && d <= BOSS.throwRange && d > fd) {
        fd = d;
        far = h;
      }
    }
    if (far) {
      b.throwReadyAt = now + BOSS.throwCd;
      const until = now + BOSS.throwWarn;
      b.act = { kind: 'throw', until, tx: far.x, ty: far.y };
      e.facing = far.x > e.x ? 1 : -1;
      // 預警圈＝斧頭落地後的危險區大小
      ctx.events.push({ type: 'bossWarn', time: now, enemyId: e.id, x: far.x, y: far.y, radius: BOSS.axeRadius, until: until + BOSS.throwFlight, follow: false, skill: 'throw' });
      return true;
    }
  }
  return false;
}
