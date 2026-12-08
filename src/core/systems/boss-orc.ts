// 第 10 波 Boss 祖靈薩滿、第 15 波 Boss 咒幻師（2026-12-08 使用者定案照藍圖提案實作，開發指令七「祖靈薩滿」「咒幻師」Boss 版）。
// 共同規則：每招出手前先發 bossWarn（地上預警範圍），時間到才判定；範圍招式只打英雄（不傷女神）；
// 先追英雄、英雄都倒下（或都躲進溫泉）才打女神；遠離溫泉；控場抗性照 ENEMIES。
//
// 祖靈薩滿：中距離施法、魂盾（普攻命中疊盾）、治療之潮（消耗盾補血）、靈魂連結（替小兵分擔傷害並加攻）、
//           血魄圖騰（敵人版可以被打）、魂靈復甦（復活最近 10 秒死掉的小兵＋護盾，預警中被控場打斷）
// 咒幻師：  中距離施法、奉獻印記（身邊小兵死亡 → 靈魂爆裂＋機率幽魂狼）、奉獻詛咒（治療減半＋緩速）、熱血狂熱（加速小兵），
//           半血永久變夜影狼：狼爪扇形、夜影撲擊直線、獸－狂熱（控場歸零）、月嚎破綻（預警中被控場直接進破綻）
import { DT } from '../constants';
import { HEXER_BOSS as HX, SHAMAN_BOSS as SH } from '../data/enemies';
import { FIRE_MAGE } from '../data/heroes';
import type { MapDef } from '../data/map';
import { dist } from '../math';
import { random } from '../rng';
import type { BossWarnSkill, Enemy, EntityId, GameState, Hero, OrcBossState, OrcStrike, Summon } from '../types';
import { inSpringZone, keepOutOfSpring } from './boss';
import { damageHero, damageStatue, rollDamage, statusDuration, type Ctx } from './combat';
import { makeEnemy } from './enemies';
import { resolveObstacles } from './physics';
import { damageSummon, nearestTargetableSummon } from './summons';
import { whirlUnstoppable } from './talent-fx';

export function isOrcCaster(e: Pick<Enemy, 'kind'>): boolean {
  return e.kind === 'orcShaman' || e.kind === 'orcHexer';
}

export function newOrcState(now: number): OrcBossState {
  const first = now + SH.firstSkillDelay;
  return {
    act: null,
    readyAt: { tide: first, link: first + 2, totem: first, revive: 0, curse: first, frenzy: first + 3, retreat: 0, pounce: 0, howl: 0 },
    halfDone: false, linkTaken: 0, linkUntil: 0,
    wolf: false, beast: 0, beastNextAt: 0, breachUntil: 0, drainUntil: 0, drainPerSec: 0, shieldGiven: 0,
  };
}

function world(s: GameState): NonNullable<GameState['orcBoss']> {
  return (s.orcBoss ??= { strikes: [], dead: [], burstHits: {} });
}

function findAlive(s: GameState, id: EntityId): Enemy | undefined {
  const e = s.enemies.find((x) => x.id === id);
  return e && e.hp > 0 ? e : undefined;
}

/** 一般獸人小兵（不含 Boss、野怪、Boss 召喚物） */
function isMinion(e: Enemy): boolean {
  return !e.boss && !e.camp && !e.bossSummon;
}

/** Boss 會鎖定的英雄：活著、不在溫泉禁區 */
function targetHeroes(ctx: Ctx, map: MapDef): Hero[] {
  return ctx.s.heroes.filter((h) => h.alive && !inSpringZone(map, h.x, h.y));
}

function nearestOf<T extends { x: number; y: number }>(list: T[], x: number, y: number): T | undefined {
  let best: T | undefined;
  let bd = Infinity;
  for (const o of list) {
    const d = dist(x, y, o.x, o.y);
    if (d < bd) {
      bd = d;
      best = o;
    }
  }
  return best;
}

function warn(ctx: Ctx, e: Enemy, skill: BossWarnSkill, x: number, y: number, radius: number, until: number, follow: boolean, extra: Record<string, number> = {}): void {
  ctx.events.push({ type: 'bossWarn', time: ctx.s.time, enemyId: e.id, x, y, radius, until, follow, skill, ...extra });
}

/** 圓形範圍內的英雄各受一次傷害（只打英雄，不傷女神）。回傳打中的英雄 */
function hitHeroes(ctx: Ctx, atk: number, x: number, y: number, r: number, mult: number, skill: string, basic = false): Hero[] {
  const now = ctx.s.time;
  const out: Hero[] = [];
  for (const h of ctx.s.heroes) {
    if (!h.alive || dist(x, y, h.x, h.y) - h.radius > r) continue;
    if (damageHero(ctx, h, rollDamage(ctx, atk, mult, false).amount, now, skill, 'boss', { basic })) out.push(h);
  }
  return out;
}

/** 給一隻敵人回血（不超過上限），跳綠字 */
function healEnemy(e: Enemy, amount: number): number {
  const a = Math.max(0, Math.min(e.maxHp - e.hp, Math.round(amount)));
  e.hp += a;
  return a;
}

// ======================================================================
// 每 tick：延遲落地的攻擊、護盾／連結到期、狂熱扣血、獸－狂熱層數
// ======================================================================
export function updateOrcWorld(ctx: Ctx): void {
  const s = ctx.s;
  if (!s.orcBoss && !s.enemies.some((e) => e.orcState || e.bossSummon)) return;
  const w = world(s);
  const now = s.time;
  // 延遲攻擊
  if (w.strikes.length) {
    const due = w.strikes.filter((k) => k.at <= now + 1e-6);
    if (due.length) {
      w.strikes = w.strikes.filter((k) => k.at > now + 1e-6);
      for (const k of due) landStrike(ctx, k);
    }
  }
  // 魂靈復甦紀錄只留 10 秒
  if (w.dead.length) w.dead = w.dead.filter((d) => now - d.at <= SH.reviveWindow);
  for (const e of s.enemies) {
    if (e.hp <= 0) continue;
    if (e.shield2 && now >= (e.shield2Until ?? 0)) e.shield2 = 0;
    // 靈魂連結：到期、薩滿倒下、距離超過 10 公尺就斷線
    if (e.linkBy) {
      const owner = findAlive(s, e.linkBy);
      if (!owner || now >= (e.linkUntil ?? 0) || dist(e.x, e.y, owner.x, owner.y) > SH.linkBreak) {
        e.linkBy = undefined;
        e.linkUntil = 0;
      }
    }
    const o = e.orcState;
    if (!o) continue;
    // 熱血狂熱的代價：每秒扣自己（不會扣死）
    if (now < o.drainUntil && e.hp > 1) e.hp = Math.max(1, e.hp - o.drainPerSec * DT);
    // 連結加攻（連結結束歸零）
    if (e.kind === 'orcShaman') {
      if (now >= o.linkUntil) o.linkTaken = 0;
      const steps = Math.floor(o.linkTaken / (e.maxHp * SH.linkAtkStep));
      e.atk = Math.round(e.baseAtk * (1 + Math.min(SH.linkAtkMax, steps * SH.linkAtkPer)));
    }
    // 獸－狂熱：每秒 +3% 攻速（暈眩中不加）
    if (o.wolf && now >= o.beastNextAt) {
      o.beastNextAt = now + 1;
      if (now >= e.stunUntil) o.beast = Math.min(HX.beastMax, o.beast + HX.beastPerSec);
    }
  }
}

function landStrike(ctx: Ctx, k: OrcStrike): void {
  const s = ctx.s;
  const now = s.time;
  const owner = findAlive(s, k.ownerId);
  switch (k.kind) {
    case 'soulFire':
    case 'hexBolt': {
      const hit = hitHeroes(ctx, k.atk, k.x, k.y, k.r, k.mult, k.kind === 'soulFire' ? 'bossSoulFire' : 'bossHexBolt', true);
      // 普攻打的是召喚物（鳳凰）：還在圈裡就一起打
      if (k.summonId) {
        const m = s.summons.find((x) => x.id === k.summonId && x.hp > 0);
        if (m && dist(k.x, k.y, m.x, m.y) <= k.r + FIRE_MAGE.phoenix.radius) damageSummon(ctx, m, rollDamage(ctx, k.atk, k.mult, false).amount, 'bossBasic');
      }
      // 魂盾：普攻命中英雄才疊（打空不給盾）
      // 魂盾總量上限（2026-12-08）：整場疊出的總量用完就不再疊
      if (k.kind === 'soulFire' && owner && hit.length) {
        const o = owner.orcState;
        const left = o ? Math.max(0, owner.maxHp * SH.shieldTotalCap - o.shieldGiven) : Infinity;
        const cur = owner.shield ?? 0;
        const next = Math.min(owner.maxHp * SH.shieldCap, cur + Math.min(left, owner.maxHp * SH.shieldPerHit));
        if (next > cur) {
          owner.shield = next;
          if (o) o.shieldGiven += next - cur;
        }
      }
      ctx.events.push({ type: 'orcBossFx', time: now, enemyId: k.ownerId, kind: k.kind, x: k.x, y: k.y, r: k.r });
      break;
    }
    case 'curse': {
      for (const h of hitHeroes(ctx, k.atk, k.x, k.y, k.r, k.mult, 'bossCurse')) {
        if (!h.alive) continue;
        h.cursedUntil = now + statusDuration(h, HX.curseTime);
        ctx.events.push({ type: 'heroCursed', time: now, heroId: h.id, until: h.cursedUntil });
      }
      ctx.events.push({ type: 'orcBossFx', time: now, enemyId: k.ownerId, kind: 'curse', x: k.x, y: k.y, r: k.r });
      break;
    }
    case 'burst': {
      // 同一位英雄 0.5 秒內最多吃 3 次爆裂
      const w = world(s);
      for (const h of s.heroes) {
        if (!h.alive || dist(k.x, k.y, h.x, h.y) - h.radius > k.r) continue;
        const list = (w.burstHits[h.id] ?? []).filter((t) => now - t < HX.burstWindow);
        if (list.length >= HX.burstLimit) continue;
        list.push(now);
        w.burstHits[h.id] = list;
        damageHero(ctx, h, rollDamage(ctx, k.atk, k.mult, false).amount, now, 'bossBurst', 'boss');
      }
      ctx.events.push({ type: 'orcBossFx', time: now, enemyId: k.ownerId, kind: 'burst', x: k.x, y: k.y, r: k.r });
      break;
    }
    case 'totem': {
      if (!owner) break;
      if (totemsOf(s, owner.id).length >= SH.totemMax) break;
      const hp = Math.max(1, Math.round(owner.maxHp * SH.totemHp));
      const t = makeEnemy(s, 'bloodTotem', k.x, k.y, {
        hp, maxHp: hp, atk: owner.atk, speed: 0, armor: 0, mdef: 0, inside: true, moving: false, lane: owner.lane,
        bossSummon: { kind: 'totem', ownerId: owner.id, until: now + SH.totemTime, ax: k.x, ay: k.y, tickAt: now + SH.totemTick },
      });
      s.enemies.push(t);
      ctx.events.push({ type: 'enemySpawn', time: now, enemyId: t.id });
      ctx.events.push({ type: 'orcBossFx', time: now, enemyId: t.id, kind: 'totem', x: k.x, y: k.y, r: SH.totemRadius, until: now + SH.totemTime });
      break;
    }
  }
}

function totemsOf(s: GameState, ownerId: EntityId): Enemy[] {
  return s.enemies.filter((e) => e.hp > 0 && e.bossSummon?.kind === 'totem' && e.bossSummon.ownerId === ownerId);
}

function wolvesOf(s: GameState, ownerId: EntityId): Enemy[] {
  return s.enemies.filter((e) => e.hp > 0 && e.bossSummon?.kind === 'wolf' && e.bossSummon.ownerId === ownerId);
}

/** Boss 召喚物到期：直接消失（沒有獎勵） */
function expire(ctx: Ctx, e: Enemy): void {
  e.hp = 0;
  ctx.events.push({ type: 'enemyDeath', time: ctx.s.time, enemyId: e.id, kind: e.kind, x: e.x, y: e.y, gold: 0, exp: 0, killerId: 0 });
}

// ======================================================================
// Boss 召喚物：敵方幽魂狼（追英雄，不打女神）、血魄圖騰（不動，每秒打圈內英雄並吸血）
// ======================================================================
export function updateOrcSummon(ctx: Ctx, e: Enemy, map: MapDef): void {
  const s = ctx.s;
  const now = s.time;
  const b = e.bossSummon!;
  if (now >= b.until) {
    expire(ctx, e);
    return;
  }
  if (b.kind === 'totem') {
    e.moving = false;
    if (now < b.tickAt) return;
    b.tickAt += SH.totemTick;
    const owner = findAlive(s, b.ownerId);
    const hit = hitHeroes(ctx, e.atk, e.x, e.y, SH.totemRadius, SH.totemMult, 'bossTotem');
    if (hit.length) {
      // 每打中一位英雄：插它的 Boss 回 1%、圈內小兵各回 2%
      if (owner) healEnemy(owner, owner.maxHp * SH.totemBossHeal * hit.length);
      for (const m of s.enemies) {
        if (m.hp > 0 && isMinion(m) && dist(m.x, m.y, e.x, e.y) <= SH.totemRadius) healEnemy(m, m.maxHp * SH.totemMinionHeal * hit.length);
      }
    }
    return;
  }
  // 幽魂狼：召喚物 > 英雄（不打女神、不進溫泉禁區）
  if (now < e.stunUntil) {
    e.moving = false;
    return;
  }
  let tgt: { x: number; y: number; radius: number; hero?: Hero; summon?: Summon } | undefined;
  const m = nearestTargetableSummon(ctx, e.x, e.y, 999);
  if (m && !inSpringZone(map, m.x, m.y)) tgt = { x: m.x, y: m.y, radius: FIRE_MAGE.phoenix.radius, summon: m };
  else {
    const h = nearestOf(targetHeroes(ctx, map), e.x, e.y);
    if (h) tgt = { x: h.x, y: h.y, radius: h.radius, hero: h };
  }
  if (!tgt) {
    e.moving = false;
    return;
  }
  const d = dist(e.x, e.y, tgt.x, tgt.y);
  const gap = d - e.radius - tgt.radius;
  if (Math.abs(tgt.x - e.x) > 0.05) e.facing = tgt.x > e.x ? 1 : -1;
  if (gap > e.range) {
    const step = Math.min(e.speed * DT, gap - e.range * 0.8);
    e.x += ((tgt.x - e.x) / d) * step;
    e.y += ((tgt.y - e.y) / d) * step;
    e.moving = true;
    keepOutOfSpring(map, e);
    return;
  }
  e.moving = false;
  if (now < e.attackReadyAt) return;
  e.attackReadyAt = now + e.attackCd / (now < (e.frenzyUntil ?? 0) ? 1 + HX.frenzyBonus : 1);
  e.attackAnimUntil = now + 0.25;
  ctx.events.push({ type: 'meleeSwing', time: now, enemyId: e.id, tx: tgt.x, ty: tgt.y });
  const amount = rollDamage(ctx, e.atk, 1, false).amount;
  if (tgt.summon) damageSummon(ctx, tgt.summon, amount, 'ghostWolf');
  else if (tgt.hero) damageHero(ctx, tgt.hero, amount, now, 'ghostWolf', 'boss', { basic: true, attacker: e });
}

// ======================================================================
// 普攻（enemies.ts attack() 呼叫）：回傳 true＝已處理
// ======================================================================
export function orcBossAttack(ctx: Ctx, e: Enemy, hero: Hero | undefined, summon: Summon | undefined): boolean {
  const o = e.orcState!;
  const s = ctx.s;
  const now = s.time;
  const haste = (now < (e.frenzyUntil ?? 0) ? HX.frenzyBonus : 0) + (o.wolf ? o.beast : 0);
  if (now < o.breachUntil) {
    e.attackReadyAt = now + 0.1;
    return true;
  }
  if (o.wolf) {
    // 英雄都倒下：照一般近戰打女神
    if (!hero && !summon) return false;
    const t = summon ?? hero!;
    const dx = t.x - e.x;
    const dy = t.y - e.y;
    const l = Math.hypot(dx, dy) || 1;
    e.attackReadyAt = now + HX.clawCd / (1 + haste);
    e.facing = dx >= 0 ? 1 : -1;
    const warnUntil = now + HX.clawWarn;
    o.act = { kind: 'claw', warnUntil, dirX: dx / l, dirY: dy / l };
    warn(ctx, e, 'claw', e.x, e.y, HX.clawRadius, warnUntil, true, { angle: Math.atan2(dy, dx), arc: HX.clawArc });
    return true;
  }
  const shaman = e.kind === 'orcShaman';
  const P = shaman ? SH : HX;
  e.attackReadyAt = now + P.basicCd / (1 + haste);
  e.attackAnimUntil = now + 0.3;
  if (!hero && !summon) {
    // 英雄都倒下（或都在溫泉）：直接打女神（普攻照舊，不是範圍招式）
    const st = s.statue;
    damageStatue(ctx, rollDamage(ctx, e.atk, 1, false).amount, now, e.kind);
    ctx.events.push({ type: 'orcBossFx', time: now, enemyId: e.id, kind: 'bolt', x: e.x, y: e.y, r: 0, tx: st.x, ty: st.y });
    return true;
  }
  const t = summon ?? hero!;
  const at = now + P.basicWarn;
  world(s).strikes.push({
    at, x: t.x, y: t.y, r: P.basicRadius, ownerId: e.id, atk: e.atk, mult: P.basicMult,
    kind: shaman ? 'soulFire' : 'hexBolt', summonId: summon?.id,
  });
  e.facing = t.x >= e.x ? 1 : -1;
  warn(ctx, e, shaman ? 'soulFire' : 'hexBolt', t.x, t.y, P.basicRadius, at, false);
  return true;
}

// ======================================================================
// 控場命中（combat.ts damageEnemy 呼叫）：打斷魂靈復甦、獸－狂熱歸零、月嚎預警直接進破綻
// ======================================================================
export function orcBossControlled(ctx: Ctx, e: Enemy, time: number): void {
  const o = e.orcState;
  if (!o || e.hp <= 0) return;
  if (e.kind === 'orcShaman' && o.act?.kind === 'revive' && time < o.act.warnUntil) {
    o.act = null;
    o.readyAt.revive = time + SH.reviveCutCd;
    ctx.events.push({ type: 'orcBossFx', time, enemyId: e.id, kind: 'reviveCut', x: e.x, y: e.y, r: SH.reviveRadius });
  }
  if (e.kind === 'orcHexer' && o.wolf) {
    o.beast = 0;
    if (o.act?.kind === 'howl' && time < o.act.warnUntil) {
      o.act = null;
      startBreach(ctx, e, time);
    }
  }
}

function startBreach(ctx: Ctx, e: Enemy, time: number): void {
  const o = e.orcState!;
  o.breachUntil = time + HX.breachTime;
  ctx.events.push({ type: 'orcBossFx', time, enemyId: e.id, kind: 'breach', x: e.x, y: e.y, r: 0, until: o.breachUntil });
}

/**
 * 受到傷害前（combat.ts damageEnemy 扣血前呼叫）：月嚎破綻增傷、靈魂連結轉傷、護盾吸收。
 * 回傳 { rest：要扣生命的量, absorbed：護盾吃掉的量 }；轉給薩滿的部分由 redirect 回呼處理（走 damageEnemy 的 raw 模式）
 */
export function orcDamageHook(
  ctx: Ctx, e: Enemy, amount: number, time: number,
  redirect: (to: Enemy, part: number) => void,
): { rest: number; absorbed: number } {
  let a = amount;
  if (e.orcState && time < e.orcState.breachUntil) a = Math.round(a * (1 + HX.breachVuln));
  if (e.linkBy && time < (e.linkUntil ?? 0)) {
    const owner = findAlive(ctx.s, e.linkBy);
    if (owner && owner !== e) {
      const part = Math.round(a * SH.linkShare);
      if (part > 0) {
        a -= part;
        if (owner.orcState) owner.orcState.linkTaken += part;
        redirect(owner, part);
      }
    }
  }
  let absorbed = 0;
  for (const key of ['shield2', 'shield'] as const) {
    const v = e[key] ?? 0;
    if (v <= 0 || a <= 0) continue;
    const ab = Math.min(v, a);
    e[key] = v - ab;
    a -= ab;
    absorbed += ab;
  }
  return { rest: a, absorbed };
}

/** 敵人死亡（combat.ts killEnemy 呼叫）：記錄小兵給魂靈復甦、咒幻師奉獻印記（爆裂＋幽魂狼） */
export function orcOnEnemyKilled(ctx: Ctx, e: Enemy, time: number): void {
  const s = ctx.s;
  if (!isMinion(e)) return;
  let hexer: Enemy | undefined;
  let hd = Infinity;
  let shaman = false;
  for (const b of s.enemies) {
    if (b.hp <= 0 || !b.boss) continue;
    if (b.kind === 'orcShaman') shaman = true;
    if (b.kind === 'orcHexer') {
      const d = dist(b.x, b.y, e.x, e.y);
      if (d <= HX.markRadius && d < hd) {
        hd = d;
        hexer = b;
      }
    }
  }
  if (shaman) {
    const w = world(s);
    w.dead.push({ e, at: time });
    if (w.dead.length > 400) w.dead.splice(0, w.dead.length - 400);
  }
  if (!hexer) return;
  // 奉獻印記（範圍重疊時一隻小兵只算一次：取最近的咒幻師）
  const at = time + HX.burstWarn;
  world(s).strikes.push({ at, x: e.x, y: e.y, r: HX.burstRadius, ownerId: hexer.id, atk: hexer.atk, mult: HX.burstMult, kind: 'burst' });
  warn(ctx, hexer, 'burst', e.x, e.y, HX.burstRadius, at, false);
  if (random(s) < HX.wolfChance && wolvesOf(s, hexer.id).length < HX.wolfMax) {
    const hp = Math.max(1, Math.round(hexer.maxHp * HX.wolfHp));
    const w = makeEnemy(s, 'ghostWolf', e.x, e.y, {
      hp, maxHp: hp, atk: Math.max(1, Math.round(hexer.baseAtk * HX.wolfAtk)), speed: HX.wolfSpeed, armor: 0, mdef: 0,
      inside: e.inside, lane: e.lane, attackReadyAt: time + 0.4,
      bossSummon: { kind: 'wolf', ownerId: hexer.id, until: time + HX.wolfTime, ax: e.x, ay: e.y, tickAt: 0 },
    });
    s.enemies.push(w);
    ctx.events.push({ type: 'enemySpawn', time, enemyId: w.id });
    ctx.events.push({ type: 'orcBossFx', time, enemyId: w.id, kind: 'wolfSpawn', x: e.x, y: e.y, r: 1 });
  }
}

/** 被詛咒的英雄受到的治療倍率（治療 −50%） */
export function curseHealMult(h: Hero, time: number): number {
  return time < (h.cursedUntil ?? 0) ? 1 - HX.curseHeal : 1;
}

/** 被詛咒的英雄移速倍率（−20%） */
export function curseSpeedMult(h: Hero, time: number): number {
  return time < (h.cursedUntil ?? 0) ? 1 - HX.curseSlow : 1;
}

/** 普攻優先打血魄圖騰：2026-12-08 使用者改成只在圖騰正在吸「這位英雄」的血（英雄在圖騰圈內）時才優先，
 *  取射程內、圈住這位英雄的最近圖騰 */
export function totemInRange(s: GameState, h: Pick<Hero, 'x' | 'y' | 'radius'>, range: number): Enemy | undefined {
  const { x, y } = h;
  let best: Enemy | undefined;
  let bd = Infinity;
  for (const e of s.enemies) {
    if (e.hp <= 0 || e.bossSummon?.kind !== 'totem') continue;
    const d = dist(x, y, e.x, e.y);
    // 和 updateOrcSummon 的吸血判定一致（hitHeroes：距離－英雄半徑 ≤ 圖騰半徑）
    if (d - h.radius > SH.totemRadius) continue;
    if (d - e.radius <= range && d < bd) {
      bd = d;
      best = e;
    }
  }
  return best;
}

// ======================================================================
// Boss 本體 AI（enemies.ts 呼叫）：回傳 true＝這個 tick 由招式接管（不走一般追擊／普攻）
// ======================================================================
export function updateOrcBoss(ctx: Ctx, e: Enemy, map: MapDef): boolean {
  const s = ctx.s;
  const now = s.time;
  const o = e.orcState!;
  // 月嚎破綻：不能動、不能攻擊
  if (now < o.breachUntil) {
    e.moving = false;
    return true;
  }
  if (o.act && runAct(ctx, e, map, o)) return true;

  const heroes = targetHeroes(ctx, map);
  if (heroes.length === 0) return false;
  const near = nearestOf(heroes, e.x, e.y)!;
  const dNear = dist(e.x, e.y, near.x, near.y);
  const gapNear = dNear - e.radius - near.radius;
  const hpRatio = e.hp / e.maxHp;

  if (e.kind === 'orcShaman') {
    // 絕招・魂靈復甦：半血以下第一次立刻放，之後冷卻 40 秒
    if (hpRatio <= SH.reviveHp && (!o.halfDone || now >= o.readyAt.revive)) {
      o.halfDone = true;
      o.readyAt.revive = now + SH.reviveCd;
      return startCentered(ctx, e, o, 'revive', SH.reviveWarn, SH.reviveRadius);
    }
    // 治療之潮：魂盾 ≥ 9% 才放
    if (now >= o.readyAt.tide && (e.shield ?? 0) >= e.maxHp * SH.tideMinShield) {
      o.readyAt.tide = now + SH.tideCd;
      return startCentered(ctx, e, o, 'tide', SH.tideWarn, SH.tideRadius);
    }
    // 靈魂連結：圈內有小兵或其他 Boss
    if (now >= o.readyAt.link && linkCandidates(s, e).length > 0) {
      o.readyAt.link = now + SH.linkCd;
      return startCentered(ctx, e, o, 'link', SH.linkWarn, SH.linkRadius);
    }
    // 血魄圖騰：插在 10 公尺內最近英雄的位置（每隻最多 2 根）
    if (now >= o.readyAt.totem && dNear <= SH.totemRange && totemsOf(s, e.id).length < SH.totemMax) {
      o.readyAt.totem = now + SH.totemCd;
      const at = now + SH.totemWarn;
      world(s).strikes.push({ at, x: near.x, y: near.y, r: SH.totemRadius, ownerId: e.id, atk: e.atk, mult: 0, kind: 'totem' });
      warn(ctx, e, 'totem', near.x, near.y, SH.totemRadius, at, false);
      // 不佔動作，照常移動／普攻
    }
    return retreat(ctx, e, o, near, gapNear, SH);
  }

  // ---- 咒幻師 ----
  if (!o.wolf) {
    // 絕招・幻化獸身：半血以下放一次，之後永久夜影狼
    if (hpRatio <= HX.shiftHp && !o.halfDone) {
      o.halfDone = true;
      return startCentered(ctx, e, o, 'shift', HX.shiftWarn, HX.shiftRadius);
    }
    if (now >= o.readyAt.curse && dNear <= HX.curseRange) {
      o.readyAt.curse = now + HX.curseCd;
      const at = now + HX.curseWarn;
      world(s).strikes.push({ at, x: near.x, y: near.y, r: HX.curseRadius, ownerId: e.id, atk: e.atk, mult: HX.curseMult, kind: 'curse' });
      warn(ctx, e, 'curse', near.x, near.y, HX.curseRadius, at, false);
    }
    if (now >= o.readyAt.frenzy && frenzyTargets(s, e).length > 0) {
      o.readyAt.frenzy = now + HX.frenzyCd;
      return startCentered(ctx, e, o, 'frenzy', HX.frenzyWarn, HX.frenzyRadius);
    }
    return retreat(ctx, e, o, near, gapNear, HX);
  }
  // 夜影狼：月嚎（每 15 秒）→ 夜影撲擊 → 一般追擊＋狼爪
  if (now >= o.readyAt.howl) {
    o.readyAt.howl = now + HX.howlCd;
    return startCentered(ctx, e, o, 'howl', HX.howlWarn, HX.howlRadius);
  }
  if (now >= o.readyAt.pounce) {
    const cand = heroes.filter((h) => {
      const d = dist(e.x, e.y, h.x, h.y);
      return d >= HX.pounceMin && d <= HX.pounceMax;
    });
    const t = nearestOf(cand, e.x, e.y);
    if (t) {
      o.readyAt.pounce = now + HX.pounceCd;
      const warnUntil = now + HX.pounceWarn;
      o.act = { kind: 'pounce', warnUntil, until: warnUntil + HX.pounceTime, fx: e.x, fy: e.y, tx: t.x, ty: t.y, hit: [] };
      e.facing = t.x >= e.x ? 1 : -1;
      e.moving = false;
      warn(ctx, e, 'pounce', e.x, e.y, HX.pounceWidth / 2, warnUntil, false, { tx: t.x, ty: t.y, width: HX.pounceWidth });
      return true;
    }
  }
  return false;
}

function startCentered(ctx: Ctx, e: Enemy, o: OrcBossState, kind: 'tide' | 'link' | 'revive' | 'frenzy' | 'shift' | 'howl', warnTime: number, r: number): boolean {
  const warnUntil = ctx.s.time + warnTime;
  o.act = { kind, warnUntil };
  e.moving = false;
  warn(ctx, e, kind, e.x, e.y, r, warnUntil, true);
  return true;
}

/** 中距離施法者：英雄貼太近就後退一步（不會一直逃） */
function retreat(ctx: Ctx, e: Enemy, o: OrcBossState, near: Hero, gap: number, P: { retreatTrigger: number; retreatTime: number; retreatCd: number }): boolean {
  const now = ctx.s.time;
  if (gap > P.retreatTrigger || now < o.readyAt.retreat) return false;
  o.readyAt.retreat = now + P.retreatCd;
  const d = dist(e.x, e.y, near.x, near.y) || 1;
  o.act = { kind: 'retreat', until: now + P.retreatTime, dx: (e.x - near.x) / d, dy: (e.y - near.y) / d };
  return true;
}

function linkCandidates(s: GameState, e: Enemy): Enemy[] {
  return s.enemies
    .filter((m) => m.hp > 0 && m !== e && !m.camp && !m.bossSummon && dist(m.x, m.y, e.x, e.y) - m.radius <= SH.linkRadius)
    .sort((a, b) => dist(a.x, a.y, e.x, e.y) - dist(b.x, b.y, e.x, e.y))
    .slice(0, SH.linkMax);
}

function frenzyTargets(s: GameState, e: Enemy): Enemy[] {
  return s.enemies.filter((m) => m.hp > 0 && m !== e && !m.camp && m.bossSummon?.kind !== 'totem' && dist(m.x, m.y, e.x, e.y) - m.radius <= HX.frenzyRadius);
}

/** 進行中的招式；回傳 true＝這個 tick 由招式接管 */
function runAct(ctx: Ctx, e: Enemy, map: MapDef, o: OrcBossState): boolean {
  const s = ctx.s;
  const now = s.time;
  const act = o.act!;
  if (act.kind === 'retreat') {
    if (now >= act.until) {
      o.act = null;
      return false;
    }
    e.x += act.dx * e.speed * DT;
    e.y += act.dy * e.speed * DT;
    e.moving = true;
    return true;
  }
  if (act.kind === 'pounce') {
    if (now < act.warnUntil) {
      e.moving = false;
      return true;
    }
    const k = Math.min(1, (now - act.warnUntil) / HX.pounceTime);
    e.x = act.fx + (act.tx - act.fx) * k;
    e.y = act.fy + (act.ty - act.fy) * k;
    e.moving = true;
    // 撲過去的路上碰到的英雄各吃一次
    for (const h of s.heroes) {
      if (!h.alive || act.hit.includes(h.id) || dist(e.x, e.y, h.x, h.y) - h.radius > HX.pounceWidth / 2 + e.radius * 0.5) continue;
      act.hit.push(h.id);
      damageHero(ctx, h, rollDamage(ctx, e.atk, HX.pounceMult, false).amount, now, 'bossPounce', 'boss');
    }
    if (k >= 1) {
      ctx.events.push({ type: 'orcBossFx', time: now, enemyId: e.id, kind: 'pounce', x: e.x, y: e.y, r: HX.pounceWidth });
      o.act = null;
    }
    return true;
  }
  e.moving = false;
  if (now < act.warnUntil) return true;
  o.act = null;
  switch (act.kind) {
    case 'claw': {
      // 前方 90° 扇形
      for (const h of s.heroes) {
        if (!h.alive) continue;
        const dx = h.x - e.x;
        const dy = h.y - e.y;
        const d = Math.hypot(dx, dy);
        if (d - h.radius > HX.clawRadius) continue;
        if (d > 0.3 && (dx * act.dirX + dy * act.dirY) / d < Math.cos(HX.clawArc / 2)) continue;
        damageHero(ctx, h, rollDamage(ctx, e.atk, HX.clawMult, false).amount, now, 'bossClaw', 'boss', { basic: true, attacker: e });
      }
      ctx.events.push({ type: 'orcBossFx', time: now, enemyId: e.id, kind: 'claw', x: e.x, y: e.y, r: HX.clawRadius, tx: e.x + act.dirX, ty: e.y + act.dirY });
      return false;
    }
    case 'tide': fireTide(ctx, e); return false;
    case 'link': fireLink(ctx, e, o); return false;
    case 'revive': fireRevive(ctx, e); return false;
    case 'frenzy': {
      const ids: EntityId[] = [];
      for (const m of frenzyTargets(s, e)) {
        m.frenzyUntil = now + HX.frenzyTime;
        ids.push(m.id);
      }
      o.drainUntil = now + HX.frenzyTime;
      o.drainPerSec = (e.maxHp * HX.frenzyCost) / HX.frenzyTime;
      ctx.events.push({ type: 'orcBossFx', time: now, enemyId: e.id, kind: 'frenzy', x: e.x, y: e.y, r: HX.frenzyRadius, until: now + HX.frenzyTime, ids });
      return false;
    }
    case 'shift': {
      hitHeroes(ctx, e.atk, e.x, e.y, HX.shiftRadius, HX.shiftMult, 'bossShift');
      // 變身時洗掉身上所有減益（整場一次）
      e.burnUntil = 0;
      e.mburnStacks = 0;
      e.mburnUntil = 0;
      e.brkStacks = 0;
      e.hmStacks = 0;
      e.frozenUntil = 0;
      e.slowUntil = 0;
      e.zoneSlowUntil = 0;
      e.stunUntil = 0;
      e.markUntil = 0;
      e.gazeUntil = 0;
      e.knockedUntil = 0;
      e.tauntUntil = 0;
      e.kvx = e.kvy = 0;
      // 永久夜影狼（2026-12-08 使用者）：近戰、移速 5；護甲不減（改用月嚎破綻）
      o.wolf = true;
      o.beast = 0;
      o.beastNextAt = now + 1;
      o.readyAt.howl = now + HX.howlFirst;
      o.readyAt.pounce = now + 2;
      e.speedBase = HX.wolfFormSpeed;
      e.range = HX.wolfFormRange;
      e.armor *= HX.wolfDefMult;
      e.mdef *= HX.wolfDefMult;
      e.attackReadyAt = now + 0.5;
      ctx.events.push({ type: 'orcBossFx', time: now, enemyId: e.id, kind: 'shift', x: e.x, y: e.y, r: HX.shiftRadius });
      return false;
    }
    case 'howl': {
      // 月嚎：圈內英雄受傷並擊退，之後 3 秒破綻
      for (const h of hitHeroes(ctx, e.atk, e.x, e.y, HX.howlRadius, HX.howlMult, 'bossHowl')) {
        if (!h.alive || whirlUnstoppable(h, now)) continue;
        const d = dist(e.x, e.y, h.x, h.y) || 1;
        h.x += ((h.x - e.x) / d) * HX.howlKnock;
        h.y += ((h.y - e.y) / d) * HX.howlKnock;
        resolveObstacles(s, map, h, h.radius, 0);
      }
      ctx.events.push({ type: 'orcBossFx', time: now, enemyId: e.id, kind: 'howl', x: e.x, y: e.y, r: HX.howlRadius });
      startBreach(ctx, e, now);
      return true;
    }
  }
  return false;
}

function fireTide(ctx: Ctx, e: Enemy): void {
  const s = ctx.s;
  const now = s.time;
  const S = e.shield ?? 0;
  if (S <= 0) {
    // 預警期間盾被打光 → 潮汐落空（冷卻照算）
    ctx.events.push({ type: 'orcBossFx', time: now, enemyId: e.id, kind: 'tideMiss', x: e.x, y: e.y, r: SH.tideRadius });
    return;
  }
  e.shield = 0;
  const ids: EntityId[] = [];
  for (const m of s.enemies) {
    if (m.hp <= 0 || m === e || m.camp || m.bossSummon || dist(m.x, m.y, e.x, e.y) - m.radius > SH.tideRadius) continue;
    const amt = Math.min(S * (m.boss ? SH.tideBoss : SH.tideMinion), m.maxHp * SH.tideCap);
    if (healEnemy(m, amt) > 0) ids.push(m.id);
  }
  healEnemy(e, S * SH.tideSelf);
  ctx.events.push({ type: 'orcBossFx', time: now, enemyId: e.id, kind: 'tide', x: e.x, y: e.y, r: SH.tideRadius, ids });
}

function fireLink(ctx: Ctx, e: Enemy, o: OrcBossState): void {
  const now = ctx.s.time;
  const list = linkCandidates(ctx.s, e);
  const until = now + SH.linkTime;
  for (const m of list) {
    m.linkBy = e.id;
    m.linkUntil = until;
  }
  o.linkUntil = until;
  o.linkTaken = 0;
  ctx.events.push({ type: 'orcBossFx', time: now, enemyId: e.id, kind: 'link', x: e.x, y: e.y, r: SH.linkRadius, until, ids: list.map((m) => m.id) });
}

function fireRevive(ctx: Ctx, e: Enemy): void {
  const s = ctx.s;
  const now = s.time;
  const w = world(s);
  // ① 圈內最近 10 秒死掉的獸人小兵復活（新的先，最多 12 隻）
  const cand = w.dead
    .filter((d) => now - d.at <= SH.reviveWindow && dist(d.e.x, d.e.y, e.x, e.y) <= SH.reviveRadius)
    .sort((a, b) => b.at - a.at)
    .slice(0, SH.reviveMax);
  const ids: EntityId[] = [];
  for (const d of cand) {
    const src = d.e;
    const m = makeEnemy(s, src.kind, src.x, src.y, {
      armor: src.armor, mdef: src.mdef, hp: Math.max(1, Math.round(src.maxHp * SH.reviveHpRatio)), maxHp: src.maxHp,
      atk: src.baseAtk, speed: src.speedBase, radius: src.radius, range: src.range, attackCd: src.attackCd,
      attackReadyAt: now + 0.6, knockResist: src.knockResist, stunResist: src.stunResist,
      inside: src.inside, lane: src.lane, wp: src.wp, elite: src.elite, facing: src.facing, revived: true,
    });
    s.enemies.push(m);
    ids.push(m.id);
    ctx.events.push({ type: 'enemySpawn', time: now, enemyId: m.id });
  }
  w.dead = w.dead.filter((d) => !cand.includes(d));
  // ② 她和圈內其他 Boss 得到 20% 護盾（10 秒，可超過魂盾上限）
  for (const b of s.enemies) {
    if (b.hp <= 0 || !b.boss || (b !== e && dist(b.x, b.y, e.x, e.y) - b.radius > SH.reviveRadius)) continue;
    b.shield2 = Math.max(b.shield2 ?? 0, b.maxHp * SH.reviveShield);
    b.shield2Until = now + SH.reviveShieldTime;
  }
  ctx.events.push({ type: 'orcBossFx', time: now, enemyId: e.id, kind: 'revive', x: e.x, y: e.y, r: SH.reviveRadius, ids });
}

/** 畫面／頭上標籤用：Boss 目前的護盾量 */
export function enemyShield(e: Enemy): number {
  return (e.shield ?? 0) + (e.shield2 ?? 0);
}

