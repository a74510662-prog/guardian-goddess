import { CDR_CAP, DT } from '../constants';
import { tickBleed } from './boss';
import { curseHealMult, curseSpeedMult, totemInRange } from './boss-orc';
import { ARCHER, FIRE_MAGE, HEAL_WIND_HOP_RANGE, KNIGHT_LEON, PRIEST, archerRange, fireArrowCount, frenzyBonus, skillCdMult, skillLevelMult, skillLv, tauntAt, type SkillLvHolder } from '../data/heroes';
import { insideWall, type MapDef } from '../data/map';
import { dist, normalizeInput } from '../math';
import { randRange } from '../rng';
import type { Enemy, Hero, Projectile, Scheduled } from '../types';
import { applyArmorBreak, applyHolyMark, applyMageBurn, damageEnemy, healHero, rollProc, findEnemy, rollDamage, stoneEffectsOn, type Ctx } from './combat';
import { clampArena, resolveObstacles } from './physics';
import { summonPhoenix } from './summons';
import { recomputeStats } from './trade';
import { recordHeal, recordHealDone } from './stats';
import { areaMultFor, countExtraFor, summonExtraFor } from '../data/skill-tags';
import { atkFor } from '../data/attributes';
import { INPUT_BUFFER_SEC, smoothAnim } from '../data/anim-feel';
import { sanctuaryTalent, WIND_TALENT, healWindTalent, isMarked, SMITE_TALENT, smiteTalent, BEAM_TALENT, MERCY_TALENT, echoPrayerChance, holyBeamTalent, holyBoltTalent, lightShardExtra, pioneerSpeedAdd, vanguardAdd, PIONEER_TALENT, deathArrowTalent, ROLL_TALENT, tumbleTalent, brewSpeedAdd, frenzyTalent, archerRangeAdd, durMult, healTakenMult, shieldWallMult, whirlTalent, WHIRL_TALENT, chargeTalent, CHARGE_TALENT, shieldThrowTalent, slashTalent, guardTalent, GUARD_TALENT, FIRE_ARROW_TALENT, FIRE_NOVA_TALENT, fireNovaTalent, phoenixTalent, fireStormTalent, chainBallExtra, fireArrowBurstRadius, fireArrowExtra, fireArrowMeteor, fireArrowScorch, fireArrowSecondVolley, fireArrowShockStun, fireballSplashMult } from './talent-fx';

export function updateHeroes(ctx: Ctx, map: MapDef): void {
  const s = ctx.s;
  const now = s.time;
  for (const h of s.heroes) {
    if (!h.alive) {
      if (now >= h.respawnAt) respawn(ctx, map, h);
      continue;
    }
    // 祝福到期等狀態變化，每 tick 重算數值；並套用每秒回血
    recomputeStats(ctx, h);
    // 副職專精借來的藥水狂熱（非弓箭手）：攻速加成併進攻擊速度（弓箭手自己在普攻間隔另外乘）
    if (h.kind !== 'archer' && now < h.frenzyUntil) h.atkSpeed += h.frenzyBonus;
    // 弓箭手天賦的移動速度（要地圖判斷城牆內外、隊友位置，所以放這裡）
    h.speed *= 1 + talentSpeedAdd(ctx, map, h);
    // 咒幻師 Boss「奉獻詛咒」：移速 −20%（2026-12-08）
    h.speed *= curseSpeedMult(h, now);
    if (h.regen > 0) {
      const before = h.hp;
      h.hp = Math.min(h.maxHp, h.hp + h.regen * DT);
      recordHeal(h, 'regen', h.hp - before);
    }
    // 持續聖光（祭司天賦）：每秒回復
    if (now < h.lingerUntil + DT / 2 && now >= h.lingerNextAt && h.lingerAmt > 0) {
      h.lingerNextAt += 1;
      healHero(ctx, s.heroes.find((o) => o.id === h.lingerBy), 'lingerLight', h, h.lingerAmt, now);
    }
    // 溫泉：站在裡面快速回血
    const sp = map.spring;
    if (dist(h.x, h.y, sp.x, sp.y) <= sp.r && h.hp < h.maxHp) {
      // 戰地療護：受到的治療提高（溫泉也算）
      const amt = Math.min(h.maxHp - h.hp, h.maxHp * sp.healPerSec * DT * healTakenMult(h) * curseHealMult(h, now));
      h.hp += amt;
      h.springAcc += amt;
      recordHeal(h, 'spring', amt);
    }
    if (now >= h.springNextAt) {
      h.springNextAt = now + 1;
      if (h.springAcc >= 1) ctx.events.push({ type: 'heal', time: now, heroId: h.id, amount: Math.round(h.springAcc) });
      h.springAcc = 0;
    }
    // Boss 普攻的流血；被暈眩時不能移動、攻擊、放技能
    tickBleed(ctx, h);
    if (!h.alive) continue;
    if (now < h.stunUntil) {
      h.moving = false;
      h.casting = null;
      continue;
    }
    if (h.roll) {
      // 翻滾射擊：翻滾中不吃玩家移動，翻完射出 3 支箭
      updateRoll(ctx, h);
      resolveObstacles(s, map, h, h.radius);
      clampArena(map, h, h.radius);
      continue;
    }
    if (h.charge) {
      // 盾牌衝鋒中：不吃玩家移動，直線衝向目標點
      updateCharge(ctx, h);
      resolveObstacles(s, map, h, h.radius);
      clampArena(map, h, h.radius);
      continue;
    }
    const p = s.players.find((pl) => pl.id === h.playerId);
    const [mx, my] = normalizeInput(p?.moveX ?? 0, p?.moveY ?? 0);
    h.x += mx * h.speed * DT;
    h.y += my * h.speed * DT;
    h.moving = Math.hypot(mx, my) > 0.05;
    if (Math.abs(mx) > 0.1) h.facing = mx > 0 ? 1 : -1;
    resolveObstacles(s, map, h, h.radius, 0, { x: mx * h.speed * DT, y: my * h.speed * DT });
    clampArena(map, h, h.radius);

    // 副職專精借來的火焰箭（非法師）：詠唱中跟法師一樣不普攻、不放其他技能
    if (h.kind !== 'fireMage' && h.casting) endFireArrowCast(h, now);
    if (h.kind !== 'fireMage' && h.casting) {
      guardDown(ctx, h);
      resolveCastQueue(ctx, h);
      continue;
    }
    if (h.kind === 'knightLeon') updateKnight(ctx, h);
    else if (h.kind === 'archer') updateArcher(ctx, h, map);
    else if (h.kind === 'priest') updatePriest(ctx, h);
    else updateFireMage(ctx, h);
    updateBorrowed(ctx, h, map);
    resolveCastQueue(ctx, h);
  }
}

/** 天賦給的移動速度倍率加成（0.1＝+10%）：藥水狂熱樹（之後開拓者之路也加在這裡） */
function talentSpeedAdd(ctx: Ctx, map: MapDef, h: Hero): number {
  const now = ctx.s.time;
  // 開路先鋒：附近其他英雄給的加成，多位取最高
  let van = 0;
  for (const o of ctx.s.heroes) {
    if (o === h || !o.alive) continue;
    const v = vanguardAdd(o);
    if (v > van && dist(o.x, o.y, h.x, h.y) <= PIONEER_TALENT.vanguardRadius) van = v;
  }
  return brewSpeedAdd(h, now) + pioneerSpeedAdd(h, now, !insideWall(map, h.x, h.y)) + van;
}

/**
 * 副職專精天賦（2026-12-08）：借來的副職技能在本職動作之後施放，邏輯、特效、天賦效果都沿用原技能
 * （用借用者自己的攻擊力 atkFor、保留原標籤、固定等級見 skillLv）。規則同本職技能：冷卻好＋範圍內有敵人就放，
 * 自動／手動共用 autoCast／castQueue。借來的技能之間、和本職技能之間都不套法術間隔 spellGap。
 * 正在衝鋒／翻滾／詠唱火焰箭／旋風斬時不放（同本職：這些動作期間不放其他技能）。
 */
function updateBorrowed(ctx: Ctx, h: Hero, map: MapDef): void {
  const keys = Object.keys(h.borrowed);
  if (keys.length === 0) return;
  const now = ctx.s.time;
  if (h.kind !== 'knightLeon' && 'taunt' in h.borrowed) guardDown(ctx, h);
  for (const key of keys) {
    if (h.charge || h.roll || h.casting || now < h.spinUntil) return;
    switch (key) {
      case 'fireArrow': castFireArrow(ctx, h); break;
      case 'fireStorm': castFireStorm(ctx, h); break;
      case 'fireNova': castFireNova(ctx, h); break;
      case 'taunt': castGuard(ctx, h); break;
      case 'shieldThrow': castShieldThrow(ctx, h); break;
      case 'shieldCharge': castShieldCharge(ctx, h); break;
      // 鷹眼是被動（射程）：借來只影響用弓箭手射程的技能（翻滾射擊、藥水狂熱的判定範圍）
      case 'eagleEye': break;
      case 'frenzy': castFrenzy(ctx, h, archerRangeOf(h)); break;
      case 'tumble': castTumble(ctx, h, map, archerRangeOf(h)); break;
      case 'holyBeam': castHolyBeam(ctx, h, enemiesInRange(ctx, h.x, h.y, PRIEST.basic.range).length > 0); break;
      case 'smite': castSmite(ctx, h); break;
      case 'healWind': castHealWind(ctx, h, enemiesInRange(ctx, h.x, h.y, PRIEST.basic.range).length > 0); break;
    }
  }
}

/** 這個技能現在可以放嗎：自動施放，或玩家剛按了它 */
function wants(h: Hero, key: string): boolean {
  return h.autoCast[key] !== false || h.castQueue === key;
}

/** 手動施放的結果：放出去了（冷卻開始）就清掉；時間到還放不出來就提示 */
function resolveCastQueue(ctx: Ctx, h: Hero): void {
  const key = h.castQueue;
  if (!key) return;
  const now = ctx.s.time;
  // 預輸入緩衝（2026-12-08 動作流暢度試做，只對 SMOOTH_ANIM_HEROES）：詠唱中（火焰箭約 0.73 秒，比手動佇列的 0.6 秒長）
  // 按下的技能不會先逾時，招一結束後還保留 INPUT_BUFFER_SEC 秒，能放就接著放
  if (h.casting && smoothAnim(h.kind)) h.castQueueUntil = Math.max(h.castQueueUntil, now + INPUT_BUFFER_SEC);
  if ((h.skillReadyAt[key] ?? 0) > now) {
    h.castQueue = null;
  } else if (now >= h.castQueueUntil) {
    h.castQueue = null;
    ctx.events.push({ type: 'trade', time: now, heroId: h.id, ok: false, message: '範圍內沒有敵人' });
  }
}

/** 在溫泉復活 */
function respawn(ctx: Ctx, map: MapDef, h: Hero): void {
  h.alive = true;
  h.hp = h.maxHp;
  h.x = h.px = map.spring.x;
  h.y = h.py = map.spring.y;
  h.casting = null;
  h.charge = null;
  h.roll = null;
  h.stunUntil = 0;
  h.bleedStacks = 0;
  ctx.events.push({ type: 'heroRespawn', time: ctx.s.time, heroId: h.id });
}

function enemiesInRange(ctx: Ctx, x: number, y: number, range: number): Enemy[] {
  return ctx.s.enemies.filter((e) => e.hp > 0 && e.inside && dist(x, y, e.x, e.y) - e.radius <= range);
}

/** 普攻目標（2026-12-08 使用者）：血魄圖騰正在吸自己的血（自己在圖騰圈內）且在射程內就優先打圖騰，否則最近的敵人 */
function basicTarget(ctx: Ctx, h: Hero, range: number): Enemy | undefined {
  const t = totemInRange(ctx.s, h, range);
  return t ?? nearestEnemy(ctx, h.x, h.y, range);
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

/** 手動佇列裡是自己的技能（不是副職專精借來的）：手動施放才略過法術間隔 */
function ownQueue(h: Hero): boolean {
  return h.castQueue !== null && !(h.castQueue in h.borrowed);
}

/** 火焰箭詠唱＋全部射出後結束施法 */
function endFireArrowCast(h: Hero, now: number): void {
  const fa = FIRE_MAGE.fireArrow;
  const arrows = fireArrowCount(skillLv(h, 'fireArrow')) + countExtraFor(h, 'fireArrow') + fireArrowExtra(h);
  if (h.casting && now >= h.casting.startTime + fa.castTime + (arrows - 1) * fa.interval) h.casting = null;
}

/** 火焰箭：冷卻好＋範圍內有敵人就詠唱（目標＝範圍內血量最多的敵人）；回傳 true＝開始詠唱 */
function castFireArrow(ctx: Ctx, h: Hero): boolean {
  const now = ctx.s.time;
  const fa = FIRE_MAGE.fireArrow;
  if ((skillLv(h, 'fireArrow')) <= 0 || !wants(h, 'fireArrow') || now < (h.skillReadyAt.fireArrow ?? 0)) return false;
  const candidates = enemiesInRange(ctx, h.x, h.y, fa.range);
  if (candidates.length === 0) return false;
  const arrows = fireArrowCount(skillLv(h, 'fireArrow')) + countExtraFor(h, 'fireArrow') + fireArrowExtra(h);
  let target = candidates[0];
  for (const e of candidates) if (e.hp > target.hp) target = e;
  h.casting = { startTime: now, targetId: target.id, tx: target.x, ty: target.y };
  h.skillReadyAt.fireArrow = now + fa.cooldown * (1 - cdrOf(h)) * skillCdMult(skillLv(h, 'fireArrow'));
  h.facing = target.x >= h.x ? 1 : -1;
  ctx.events.push({
    type: 'castStart', time: now, heroId: h.id, skill: 'fireArrow',
    targetId: target.id, tx: target.x, ty: target.y, castTime: fa.castTime, count: arrows,
  });
  // 天賦「第二輪」：1 秒後再落一輪（傷害 50%，不佔施法時間）
  const volleys = fireArrowSecondVolley(h) ? 2 : 1;
  for (let v = 0; v < volleys; v++) {
    for (let i = 0; i < arrows; i++) {
      schedule(ctx, {
        type: 'fireArrowLaunch', at: now + fa.castTime + i * fa.interval + v * FIRE_ARROW_TALENT.secondDelay,
        heroId: h.id, targetId: target.id, index: i, volley: v,
      });
    }
  }
  return true;
}

function updateFireMage(ctx: Ctx, h: Hero): void {
  const s = ctx.s;
  const now = s.time;
  const def = FIRE_MAGE;

  // 詠唱＋五發全部射出後才結束施法（期間不普攻）
  endFireArrowCast(h, now);

  // 招牌技能：火焰箭（自動施放，目標＝範圍內血量最多的敵人）
  if (!h.casting && castFireArrow(ctx, h)) return;

  // 火風暴、大招火鳳凰：瞬發，兩個法術之間至少隔 spellGap 秒
  // 手動按下的法術不受 spellGap 限制（手動按的是副職技能時不算）
  if (!h.casting && (now >= (h.skillReadyAt.spell ?? 0) || ownQueue(h))) {
    if (castFireNova(ctx, h) || castPhoenix(ctx, h) || castFireStorm(ctx, h)) {
      h.skillReadyAt.spell = now + def.spellGap;
    }
  }

  // 普攻：火球（詠唱中不普攻）
  if (!h.casting && now >= h.attackReadyAt) {
    const target = basicTarget(ctx, h, def.basic.range);
    if (target) {
      launchFireball(ctx, h, target);
      // 天賦「連珠火球」：每第 3 發多射幾顆打別隻（優先離法師近的；沒有別隻就打同一隻）
      const extra = chainBallExtra(h);
      if (extra > 0) {
        const others = enemiesInRange(ctx, h.x, h.y, def.basic.range).filter((e) => e !== target)
          .sort((a, b) => dist(h.x, h.y, a.x, a.y) - dist(h.x, h.y, b.x, b.y));
        for (let i = 0; i < extra; i++) launchFireball(ctx, h, others[i] ?? target);
      }
      h.attackReadyAt = now + def.basic.interval / (1 + h.atkSpeed);
      h.facing = target.x >= h.x ? 1 : -1;
    }
  }
}

/** 火焰箭落地：主目標＋天賦（爆裂小圈、震波、焦土）。第二輪傷害 50% */
function fireArrowHit(ctx: Ctx, h: Hero | undefined, a: Extract<Scheduled, { type: 'fireArrowHit' }>): void {
  const s = ctx.s;
  const fa = FIRE_MAGE.fireArrow;
  const target = findEnemy(s, a.targetId);
  const x = target?.x ?? a.x;
  const y = target?.y ?? a.y;
  const burst = h ? fireArrowBurstRadius(h) * areaMultFor(h, 'fireArrow') : 0;
  ctx.events.push({
    type: 'fireArrowImpact', time: a.at, x, y, hit: !!(target && h),
    ...(burst > 0 ? { burst } : {}), ...(h && fireArrowMeteor(h) > 0 ? { meteor: true } : {}),
  });
  if (!h) return;
  const mult = fa.damageMult * skillLevelMult(skillLv(h, 'fireArrow')) * (a.volley ? FIRE_ARROW_TALENT.secondMult : 1);
  const atk = atkFor(h, 'fireArrow');
  if (target) {
    const { amount, crit } = rollDamage(ctx, atk, mult);
    damageEnemy(ctx, target, amount, crit, {
      time: a.at, sourceHeroId: h.id, skill: 'fireArrow',
      knock: { dx: target.x - h.x, dy: target.y - h.y, speed: fa.knockback },
      stun: fa.stun, cc: true,
    });
  }
  // 爆裂：落點炸一小圈（該支傷害 30%，主目標不重複吃）；震波：小圈也擊退＋僵直
  if (burst > 0) {
    const stun = fireArrowShockStun(h);
    for (const e of enemiesInRange(ctx, x, y, burst)) {
      if (e === target) continue;
      const { amount, crit } = rollDamage(ctx, atk, mult * FIRE_ARROW_TALENT.burstRatio);
      damageEnemy(ctx, e, amount, crit, {
        time: a.at, sourceHeroId: h.id, skill: 'fireArrow',
        ...(stun > 0 ? { knock: { dx: e.x - x, dy: e.y - y, speed: FIRE_ARROW_TALENT.shockKnock }, stun, cc: true } : {}),
      });
    }
  }
  // 焦土：落點留下燃燒地面，範圍內的敵人上法師燃燒
  const scorch = fireArrowScorch(h);
  if (scorch > 0) {
    const T = FIRE_ARROW_TALENT;
    s.zones.push({
      id: s.nextId++, kind: 'scorch', ownerId: h.id, x, y, px: x, py: y,
      radius: burst > 0 ? burst : T.scorchRadius * areaMultFor(h, 'fireArrow'),
      endAt: a.at + scorch, nextTickAt: a.at, tickInterval: T.scorchTick,
      damageMult: 0, baseAtk: 0, speed: 0, targetId: 0,
    });
  }
}

/** 射一顆火球（普攻；濺射範圍吃裝備範圍加成與天賦「爆裂」） */
function launchFireball(ctx: Ctx, h: Hero, target: Enemy): void {
  const s = ctx.s;
  const b = FIRE_MAGE.basic;
  const id = s.nextId++;
  const dx = target.x - h.x;
  const dy = target.y - h.y;
  const len = Math.hypot(dx, dy) || 1;
  s.projectiles.push({
    id, kind: 'fireball', team: 'hero', ownerId: h.id, targetId: target.id,
    x: h.x, y: h.y, px: h.x, py: h.y,
    speed: b.projectileSpeed,
    vx: (dx / len) * b.projectileSpeed, vy: (dy / len) * b.projectileSpeed,
    damageMult: b.damageMult, baseAtk: atkFor(h, 'fireball'), splash: b.splash * areaMultFor(h, 'fireball') * fireballSplashMult(h),
    expireAt: s.time + 2,
  });
  ctx.events.push({ type: 'fireballLaunch', time: s.time, projectileId: id, heroId: h.id });
}

/** 火風暴：在法師身旁捲起火焰龍捲風，自己追附近的敵人 */
function castFireStorm(ctx: Ctx, h: Hero): boolean {
  const now = ctx.s.time;
  const fs = FIRE_MAGE.fireStorm;
  const lv = skillLv(h, 'fireStorm');
  if (lv <= 0 || !wants(h, 'fireStorm') || now < (h.skillReadyAt.fireStorm ?? 0)) return false;
  const target = nearestEnemy(ctx, h.x, h.y, fs.range);
  if (!target) return false;
  // 投射物 +N（投射物標籤）：多 N 道龍捲風，依距離追不同的敵人
  // 天賦：雙子風暴（多幾道）、長燃旋風、擴大、火焰龍捲、炎獄漩渦、引火、熾焰之心
  const tf = fireStormTalent(h);
  const n = 1 + countExtraFor(h, 'fireStorm') + tf.extraCount;
  const targets = [target, ...enemiesInRange(ctx, h.x, h.y, fs.range).filter((e) => e !== target)
    .sort((a, b) => dist(h.x, h.y, a.x, a.y) - dist(h.x, h.y, b.x, b.y))].slice(0, n);
  for (let i = 0; i < n; i++) {
    const t = targets[i % targets.length];
    const dx = t.x - h.x;
    const dy = t.y - h.y;
    const len = Math.hypot(dx, dy) || 1;
    // 從法師身前 1 公尺處生成，朝目標出發
    const x = h.x + (dx / len) * 1;
    const y = h.y + (dy / len) * 1;
    const id = ctx.s.nextId++;
    ctx.s.zones.push({
      id, kind: 'fireStorm', ownerId: h.id, x, y, px: x, py: y,
      radius: fs.radius * areaMultFor(h, 'fireStorm') * tf.radiusMult, endAt: now + (fs.duration + tf.extraDuration) * durMult(h), nextTickAt: now + fs.tickInterval, tickInterval: fs.tickInterval,
      damageMult: fs.damageMult * skillLevelMult(lv), baseAtk: atkFor(h, 'fireStorm'), speed: fs.speed, targetId: t.id,
      born: now, baseRadius: fs.radius * areaMultFor(h, 'fireStorm') * tf.radiusMult,
      ...(tf.growth > 0 ? { growth: tf.growth } : {}), ...(tf.pull > 0 ? { pull: tf.pull, slow: tf.slow } : {}),
      ...(tf.kindle ? { kindle: true } : {}), ...(tf.vuln > 0 ? { vuln: tf.vuln } : {}),
    });
    ctx.events.push({ type: 'fireStormCast', time: now, heroId: h.id, zoneId: id, x, y });
  }
  h.skillReadyAt.fireStorm = now + fs.cooldown * (1 - cdrOf(h)) * skillCdMult(skillLv(h, 'fireStorm'));
  h.facing = target.x >= h.x ? 1 : -1;
  return true;
}

/** 烈焰新星：被包圍（周圍 2 隻以上，或有敵人貼得很近）時，以自己為中心爆出火焰圈，擊退並燒傷 */
function castFireNova(ctx: Ctx, h: Hero): boolean {
  const now = ctx.s.time;
  const fn = FIRE_MAGE.fireNova;
  const lv = skillLv(h, 'fireNova');
  if (lv <= 0 || !wants(h, 'fireNova') || now < (h.skillReadyAt.fireNova ?? 0)) return false;
  const tf = fireNovaTalent(h);
  if (enemiesInRange(ctx, h.x, h.y, novaRadius(h, 1)).length === 0) return false;
  novaBurst(ctx, h, 1, false);
  // 天賦：二段爆發／三連爆（每 0.6 秒一波）、餘震（最後一波後 2 秒內平均震出）
  const T = FIRE_NOVA_TALENT;
  for (let w = 2; w <= tf.waves; w++) schedule(ctx, { type: 'novaWave', at: now + (w - 1) * T.waveGap, heroId: h.id, wave: w });
  const last = now + (tf.waves - 1) * T.waveGap;
  for (let i = 1; i <= tf.aftershocks; i++) {
    schedule(ctx, { type: 'novaWave', at: last + (T.aftershockWindow * i) / (tf.aftershocks + 1), heroId: h.id, wave: 0, aftershock: true });
  }
  h.skillReadyAt.fireNova = now + fn.cooldown * (1 - cdrOf(h)) * skillCdMult(skillLv(h, 'fireNova'));
  return true;
}

/** 新星第 wave 波的半徑（擴散；烈焰漣漪：第二波起每波比上一波大） */
function novaRadius(h: Hero, wave: number): number {
  const tf = fireNovaTalent(h);
  return (FIRE_MAGE.fireNova.radius + tf.extraRadius) * areaMultFor(h, 'fireNova') * Math.pow(1 + tf.ripple, Math.max(0, wave - 1));
}

/** 新星爆一波（以法師目前位置為中心）：wave 1＝本體、2／3＝天賦後續波；aftershock＝餘震小波 */
function novaBurst(ctx: Ctx, h: Hero, wave: number, aftershock: boolean): void {
  const now = ctx.s.time;
  const fn = FIRE_MAGE.fireNova;
  const T = FIRE_NOVA_TALENT;
  const tf = fireNovaTalent(h);
  const lvMult = fn.damageMult * skillLevelMult(skillLv(h, 'fireNova'));
  const radius = aftershock ? novaRadius(h, 1) * T.aftershockRadius : novaRadius(h, wave);
  const atk = atkFor(h, 'fireNova');
  const mult = aftershock ? T.aftershockMult : wave > 1 ? lvMult * tf.echoMult : lvMult;
  const knock = aftershock ? T.aftershockKnock : fn.knockback;
  const hit = enemiesInRange(ctx, h.x, h.y, radius);
  for (const e of hit) {
    if (e.hp <= 0) continue;
    // 天賦「點火之環」：被打中的敵人燃燒（先上燃燒，打死也能觸發野火）
    if (tf.ignite) applyMageBurn(h, e, now);
    const { amount, crit } = rollDamage(ctx, atk, mult);
    const dx = e.x - h.x;
    const dy = e.y - h.y;
    damageEnemy(ctx, e, amount, crit, {
      time: now, sourceHeroId: h.id, skill: 'fireNova',
      knock: { dx, dy, speed: knock }, ...(aftershock ? {} : { stun: fn.stun }), cc: true,
    });
    // 天賦「衝擊波」：被擊退的敵人撞到別隻（擊退方向前方一小段內有別隻）時兩隻都受傷
    if (tf.shock > 0) {
      const len = Math.hypot(dx, dy) || 1;
      const other = ctx.s.enemies.find((o) => o !== e && o.hp > 0 && o.inside
        && ((o.x - e.x) * dx + (o.y - e.y) * dy) / len > 0 && dist(e.x, e.y, o.x, o.y) - o.radius <= T.shockReach);
      if (other) {
        for (const v of [e, other]) {
          const r = rollDamage(ctx, atk, mult * tf.shock);
          damageEnemy(ctx, v, r.amount, r.crit, { time: now, sourceHeroId: h.id, skill: 'fireNova' });
        }
      }
    }
  }
  ctx.events.push({ type: 'fireNova', time: now, heroId: h.id, x: h.x, y: h.y, radius });
}

/** 大招・祕法★火鳳凰：附近有敵人、場上沒有自己的鳳凰時召喚（冷卻從鳳凰消失才開始算） */
function castPhoenix(ctx: Ctx, h: Hero): boolean {
  const now = ctx.s.time;
  const ph = FIRE_MAGE.phoenix;
  if ((skillLv(h, 'phoenix')) <= 0 || !wants(h, 'phoenix') || now < (h.skillReadyAt.phoenix ?? 0)) return false;
  const target = nearestEnemy(ctx, h.x, h.y, ph.range);
  if (!target) return false;
  h.facing = target.x >= h.x ? 1 : -1;
  // 召喚完就開始冷卻，場上可以同時有多隻鳳凰
  h.skillReadyAt.phoenix = now + ph.cooldown * (1 - cdrOf(h)) * skillCdMult(skillLv(h, 'phoenix'));
  // 召喚物 +N（召喚標籤）：一次多召喚 N 隻，排在法師身旁
  // 天賦「雙鳳」：每次多 1 隻，可和裝備「召喚物 +1」疊加
  const n = 1 + summonExtraFor(h, 'phoenix') + phoenixTalent(h).extraCount;
  for (let i = 0; i < n; i++) summonPhoenix(ctx, h, h.x + h.facing * 1.2, h.y + (i - (n - 1) / 2) * 1.4);
  return true;
}

/** 火焰燃燒彈（目前沒有英雄使用，留著備用）：丟向範圍內血最多的敵人，命中爆炸後留下燃燒地面 */
export function castFireBomb(ctx: Ctx, h: Hero): boolean {
  const s = ctx.s;
  const now = s.time;
  const fb = FIRE_MAGE.fireBomb;
  const lv = skillLv(h, 'fireBomb');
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
    damageMult: fb.damageMult * skillLevelMult(lv), baseAtk: atkFor(h, 'fireBomb'), splash: 0, expireAt: now + 2.5,
  });
  h.skillReadyAt.fireBomb = now + fb.cooldown * (1 - cdrOf(h)) * skillCdMult(skillLv(h, 'fireBomb'));
  h.facing = dx >= 0 ? 1 : -1;
  ctx.events.push({ type: 'fireBombLaunch', time: now, projectileId: id, heroId: h.id });
  return true;
}

/** 堅守之盾放下：不動如山爆發、守護者之怒待用（借用堅守之盾的副職也要跑） */
function guardDown(ctx: Ctx, h: Hero): void {
  const now = ctx.s.time;
  const gt = guardTalent(h);
  if (h.guardOn && now >= h.guardUntil) {
    h.guardOn = false;
    if (gt.immovable && h.guardAbsorb > 0) {
      const r = GUARD_TALENT.immovableRadius * areaMultFor(h, 'taunt');
      for (const e of enemiesInRange(ctx, h.x, h.y, r)) {
        const { amount, crit } = rollDamage(ctx, h.guardAbsorb, 1);
        damageEnemy(ctx, e, amount, crit, { time: now, sourceHeroId: h.id, skill: 'taunt' });
      }
      ctx.events.push({ type: 'shieldChargeImpact', time: now, heroId: h.id, x: h.x, y: h.y, radius: r });
    }
    h.guardAbsorb = 0;
    if (gt.wrath > 0) h.wrathFlat = h.maxHp * gt.wrath;
  }
}

/** 堅守之盾：冷卻好＋周圍有敵人就舉盾減傷 */
function castGuard(ctx: Ctx, h: Hero): void {
  const now = ctx.s.time;
  const tt = KNIGHT_LEON.taunt;
  const tlv = skillLv(h, 'taunt');
  const ta = tauntAt(tlv);
  const gt = guardTalent(h);
  if (tlv > 0 && wants(h, 'taunt') && now >= (h.skillReadyAt.taunt ?? 0)) {
    const near = enemiesInRange(ctx, h.x, h.y, tt.radius);
    if (near.length > 0) {
      // 持久（每級 +0.3 秒）、元素共振／盾牌之類的持續倍率
      const duration = (ta.duration + gt.extraDuration) * durMult(h) * shieldWallMult(h);
      // 嘲諷（天賦）：怒吼加大嘲諷範圍（範圍標籤加成也吃）
      const tauntR = (tt.radius + gt.roar) * areaMultFor(h, 'taunt');
      if (tt.tauntEnemies || gt.taunt) for (const e of enemiesInRange(ctx, h.x, h.y, tauntR)) {
        e.tauntUntil = now + duration;
        e.tauntBy = h.id;
        e.targetHeroId = h.id;
      }
      h.guardUntil = now + duration;
      h.guardOn = true;
      h.guardAbsorb = 0;
      // 盾衛：減傷上限 60% → 70%
      h.guardReduce = Math.min(gt.reduceAdd > 0 ? GUARD_TALENT.reduceCap : tt.reduceMax, ta.reduce + gt.reduceAdd);
      h.skillReadyAt.taunt = now + tt.cooldown * (1 - cdrOf(h)) * skillCdMult(skillLv(h, 'taunt'));
      ctx.events.push({
        type: 'shieldTaunt', time: now, heroId: h.id, x: h.x, y: h.y,
        radius: tt.radius, duration, count: near.length,
      });
      // 盾震：舉盾瞬間震擊周圍，傷害＝生命上限 ×2%／級
      if (gt.quake > 0) {
        const r = GUARD_TALENT.quakeRadius * areaMultFor(h, 'taunt');
        for (const e of enemiesInRange(ctx, h.x, h.y, r)) {
          const { amount, crit } = rollDamage(ctx, h.maxHp, gt.quake);
          damageEnemy(ctx, e, amount, crit, { time: now, sourceHeroId: h.id, skill: 'taunt' });
        }
      }
    }
  }

}

function updateKnight(ctx: Ctx, h: Hero): void {
  const s = ctx.s;
  const now = s.time;
  const def = KNIGHT_LEON;

  // 堅守之盾：附近有敵人就自動舉盾減傷（嘲諷要天賦才有，tauntEnemies）
  guardDown(ctx, h);
  castGuard(ctx, h);

  // 大招・旋風迴旋斬：旋轉中不普攻，每 tick 打周圍所有敵人
  if (updateWhirlwind(ctx, h)) return;

  // 飛盾投擲、盾牌衝鋒
  castShieldThrow(ctx, h);
  if (castShieldCharge(ctx, h)) return;

  // 普攻：聖劍橫斬（朝最近的敵人揮出扇形，每第 3 下重擊）
  const sl = def.slash;
  if (now < h.attackReadyAt) return;
  const target = basicTarget(ctx, h, sl.range + h.radius);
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
  // 天賦：橫掃（多打幾隻）、沉重一擊（重擊增傷、重擊給 +2 破防層數）、劍勢（攻速）
  const st = slashTalent(h);
  for (const { e, ex, ey } of hits.slice(0, sl.maxTargets + countExtraFor(h, 'slash') + st.extraTargets)) {
    const { amount, crit } = rollDamage(ctx, atkFor(h, 'slash'), sl.damageMult * (heavy ? sl.heavyMult * st.heavyMult : 1));
    // 先上破防再算傷害：這一下就吃到削減
    applyArmorBreak(h, e, heavy ? st.heavyStacks : 1, now);
    damageEnemy(ctx, e, amount, crit, {
      time: now, sourceHeroId: h.id, skill: 'slash',
      knock: heavy ? { dx: ex, dy: ey, speed: sl.knockback } : undefined,
      stun: heavy ? sl.stun : undefined,
    });
  }
  h.attackReadyAt = now + sl.interval / (1 + h.atkSpeed + st.atkSpeed);
  h.facing = ux >= 0 ? 1 : -1;
  ctx.events.push({ type: 'heroSlash', time: now, heroId: h.id, x: h.x, y: h.y, dirX: ux, dirY: uy, range: sl.range + h.radius, heavy });
}

/** 旋風迴旋斬：周圍有敵人就開始旋轉；回傳 true＝正在旋轉 */
function updateWhirlwind(ctx: Ctx, h: Hero): boolean {
  const s = ctx.s;
  const now = s.time;
  const ww = KNIGHT_LEON.whirlwind;
  const lv = skillLv(h, 'whirlwind');
  const wt = whirlTalent(h);
  const radius = ww.radius * areaMultFor(h, 'whirlwind') * wt.radiusMult;
  // 旋轉結束：終結劍氣（每道間隔 0.3 秒）
  if (h.spinOn && now >= h.spinUntil) {
    h.spinOn = false;
    for (let i = 0; i < wt.waves; i++) schedule(ctx, { type: 'whirlWave', at: now + WHIRL_TALENT.waveGap * i, heroId: h.id });
  }
  if (now >= h.spinUntil && lv > 0 && wants(h, 'whirlwind') && now >= (h.skillReadyAt.whirlwind ?? 0)) {
    const near = enemiesInRange(ctx, h.x, h.y, radius);
    if (near.length > 0) {
      // 長旋（每級 +0.3 秒）
      const duration = (ww.duration + wt.extraDuration + countExtraFor(h, 'whirlwind') * ww.tick) * durMult(h);
      h.spinUntil = now + duration;
      h.spinTickAt = now;
      h.spinTicks = 0;
      h.spinOn = true;
      // 急旋：冷卻 −4%／級
      h.skillReadyAt.whirlwind = now + ww.cooldown * (1 - cdrOf(h)) * skillCdMult(skillLv(h, 'whirlwind')) * wt.cdMult;
      ctx.events.push({ type: 'whirlwind', time: now, heroId: h.id, radius, duration });
    }
  }
  if (now >= h.spinUntil) return false;
  if (now >= h.spinTickAt) {
    h.spinTickAt += ww.tick;
    h.spinTicks += 1;
    // 破防旋斬：每 N 下給 +1 破防層數（沒點普攻「破防」也照基礎數值）
    const brk = wt.breakEvery > 0 && h.spinTicks % wt.breakEvery === 0;
    for (const e of enemiesInRange(ctx, h.x, h.y, radius + h.radius)) {
      const { amount, crit } = rollDamage(ctx, atkFor(h, 'whirlwind'), ww.damageMult * skillLevelMult(lv), true, wt.flat);
      if (brk) applyArmorBreak(h, e, 1, now, true);
      damageEnemy(ctx, e, amount, crit, {
        time: now, sourceHeroId: h.id, skill: 'whirlwind',
        knock: ww.knockback > 0 ? { dx: e.x - h.x, dy: e.y - h.y, speed: ww.knockback } : undefined, cc: true,
      });
    }
  }
  return true;
}

/** 盾牌衝鋒：衝向 10 公尺內敵人最密集的地方 */
function castShieldCharge(ctx: Ctx, h: Hero): boolean {
  const now = ctx.s.time;
  const sc = KNIGHT_LEON.shieldCharge;
  const lv = skillLv(h, 'shieldCharge');
  if (lv <= 0 || !wants(h, 'shieldCharge') || now < (h.skillReadyAt.shieldCharge ?? 0) || now < h.spinUntil) return false;
  const cands = enemiesInRange(ctx, h.x, h.y, sc.range);
  if (cands.length === 0) return false;
  let best = cands[0];
  let bestN = -1;
  for (const c of cands) {
    let n = 0;
    for (const e of cands) if (dist(c.x, c.y, e.x, e.y) <= sc.impactRadius) n++;
    if (n > bestN) {
      bestN = n;
      best = c;
    }
  }
  // 衝到目標身前（不重疊）
  const dx = best.x - h.x;
  const dy = best.y - h.y;
  const len = Math.hypot(dx, dy) || 1;
  const stop = Math.max(0, len - best.radius - h.radius);
  const tx = h.x + (dx / len) * stop;
  const ty = h.y + (dy / len) * stop;
  // 守護者之怒：這次衝鋒的路線與落地每次命中都加上（用掉就沒了）
  h.charge = { tx, ty, endAt: now + stop / sc.speed + 0.15, hit: [], flat: h.wrathFlat };
  h.wrathFlat = 0;
  // 疾馳（天賦）：冷卻 −4%／級
  h.skillReadyAt.shieldCharge = now + sc.cooldown * (1 - cdrOf(h)) * skillCdMult(skillLv(h, 'shieldCharge')) * chargeTalent(h).cdMult;
  h.facing = dx >= 0 ? 1 : -1;
  h.moving = true;
  ctx.events.push({ type: 'shieldChargeStart', time: now, heroId: h.id, tx, ty });
  return true;
}

/** 衝鋒移動：撞開路線上的敵人，到達（或時間到）時落地範圍傷害＋暈眩 */
function updateCharge(ctx: Ctx, h: Hero): void {
  const s = ctx.s;
  const now = s.time;
  const sc = KNIGHT_LEON.shieldCharge;
  const c = h.charge!;
  const lm = skillLevelMult(skillLv(h, 'shieldCharge'));
  const ct = chargeTalent(h);
  const pathKnock = sc.pathKnock + ct.pathKnock;
  const dx = c.tx - h.x;
  const dy = c.ty - h.y;
  const len = Math.hypot(dx, dy);
  const step = Math.min(len, sc.speed * DT);
  const ux = len > 0 ? dx / len : 0;
  const uy = len > 0 ? dy / len : 0;
  h.x += ux * step;
  h.y += uy * step;
  // 路線上的敵人：往兩側＋前方撞開
  for (const e of enemiesInRange(ctx, h.x, h.y, sc.pathWidth + h.radius)) {
    if (c.hit.includes(e.id)) continue;
    c.hit.push(e.id);
    const ex = e.x - h.x;
    const ey = e.y - h.y;
    const side = ex * -uy + ey * ux >= 0 ? 1 : -1;
    const { amount, crit } = rollDamage(ctx, atkFor(h, 'shieldCharge'), sc.pathMult * lm, true, (c.flat ?? 0) + ct.pathFlat);
    damageEnemy(ctx, e, amount, crit, {
      time: now, sourceHeroId: h.id, skill: 'shieldCharge',
      knock: pathKnock > 0 ? { dx: -uy * side + ux * 0.6, dy: ux * side + uy * 0.6, speed: pathKnock } : undefined, cc: true,
    });
  }
  if (len - step > 0.05 && now < c.endAt) return;
  // 落地衝擊
  h.charge = null;
  h.moving = false;
  // 震地、泰山壓頂：落地半徑；落地暈眩；重量落地、猛衝：落地加生命上限×
  const impactR = sc.impactRadius * areaMultFor(h, 'shieldCharge') * ct.radiusMult;
  const stun = sc.impactStun + ct.landStun;
  const impactFlat = (c.flat ?? 0) + ct.impactFlat;
  for (const e of enemiesInRange(ctx, h.x, h.y, impactR)) {
    const { amount, crit } = rollDamage(ctx, atkFor(h, 'shieldCharge'), sc.impactMult * lm, true, impactFlat);
    damageEnemy(ctx, e, amount, crit, {
      time: now, sourceHeroId: h.id, skill: 'shieldCharge',
      knock: sc.impactKnock > 0 ? { dx: e.x - h.x, dy: e.y - h.y, speed: sc.impactKnock } : undefined,
      stun: stun > 0 ? stun : undefined, cc: true,
    });
  }
  ctx.events.push({ type: 'shieldChargeImpact', time: now, heroId: h.id, x: h.x, y: h.y, radius: impactR });
  // 盾陣：落地後 3 秒受到的傷害降低
  if (ct.formation > 0) h.formationUntil = now + CHARGE_TALENT.formationDuration * durMult(h) * shieldWallMult(h);
  // 餘震：每 0.5 秒再震一次（傷害 50%），次數標籤 +N 也算
  const shocks = ct.aftershocks > 0 ? ct.aftershocks + countExtraFor(h, 'shieldCharge') : 0;
  for (let i = 1; i <= shocks; i++) {
    schedule(ctx, { type: 'chargeAftershock', at: now + CHARGE_TALENT.aftershockDelay * i, heroId: h.id, x: h.x, y: h.y, radius: impactR, flat: impactFlat });
  }
}

/** 終結劍氣：旋轉結束時放出衝擊波（半徑 5 公尺、攻擊力 ×2，吃旋風的天賦增傷與範圍加成） */
function whirlWave(ctx: Ctx, h: Hero, time: number): void {
  const r = WHIRL_TALENT.waveRadius * areaMultFor(h, 'whirlwind');
  for (const e of enemiesInRange(ctx, h.x, h.y, r)) {
    const { amount, crit } = rollDamage(ctx, atkFor(h, 'whirlwind'), WHIRL_TALENT.waveMult);
    damageEnemy(ctx, e, amount, crit, { time, sourceHeroId: h.id, skill: 'whirlwind' });
  }
  ctx.events.push({ type: 'shieldChargeImpact', time, heroId: h.id, x: h.x, y: h.y, radius: r });
}

/** 餘震：在落地點再震一次，傷害＝落地的 50%（不再暈眩） */
function chargeAftershock(ctx: Ctx, h: Hero, a: Extract<Scheduled, { type: 'chargeAftershock' }>): void {
  const sc = KNIGHT_LEON.shieldCharge;
  const lm = skillLevelMult(skillLv(h, 'shieldCharge'));
  for (const e of enemiesInRange(ctx, a.x, a.y, a.radius)) {
    const { amount, crit } = rollDamage(ctx, atkFor(h, 'shieldCharge'), sc.impactMult * lm * CHARGE_TALENT.aftershockMult, true, a.flat * CHARGE_TALENT.aftershockMult);
    damageEnemy(ctx, e, amount, crit, { time: a.at, sourceHeroId: h.id, skill: 'shieldCharge' });
  }
  ctx.events.push({ type: 'shieldChargeImpact', time: a.at, heroId: h.id, x: a.x, y: a.y, radius: a.radius });
}

/** 飛盾投擲：朝「一直線上敵人最多」的方向丟出盾牌，飛到最遠再飛回來 */
function castShieldThrow(ctx: Ctx, h: Hero): void {
  const s = ctx.s;
  const now = s.time;
  const st = KNIGHT_LEON.shieldThrow;
  const lv = skillLv(h, 'shieldThrow');
  if (lv <= 0 || !wants(h, 'shieldThrow') || now < (h.skillReadyAt.shieldThrow ?? 0)) return;
  if (s.projectiles.some((p) => p.kind === 'shield' && p.ownerId === h.id)) return;
  const cands = enemiesInRange(ctx, h.x, h.y, st.range);
  if (cands.length === 0) return;
  let best = cands[0];
  let bestCount = -1;
  for (const c of cands) {
    const cx = c.x - h.x;
    const cy = c.y - h.y;
    const cl = Math.hypot(cx, cy) || 1;
    const ux = cx / cl;
    const uy = cy / cl;
    let n = 0;
    for (const e of cands) {
      const ex = e.x - h.x;
      const ey = e.y - h.y;
      const along = ex * ux + ey * uy;
      if (along < 0 || along > st.range) continue;
      if (Math.abs(ex * uy - ey * ux) <= st.hitRadius + e.radius) n++;
    }
    if (n > bestCount) {
      bestCount = n;
      best = c;
    }
  }
  const dx = best.x - h.x;
  const dy = best.y - h.y;
  const base = Math.atan2(dy, dx);
  // 投射物 +N（投射物標籤）：多丟 N 面盾，依序偏 +20°、-20°、+40°…
  // 多重飛盾（天賦）和投射物 +N 疊加
  const n = 1 + countExtraFor(h, 'shieldThrow') + shieldThrowTalent(h).extraShields;
  // 守護者之怒：盾放下後的下一次飛盾，每次命中加上生命上限 ×3%／級（用掉就沒了）
  const flat = h.wrathFlat;
  h.wrathFlat = 0;
  for (let i = 0; i < n; i++) {
    const off = i === 0 ? 0 : Math.ceil(i / 2) * (i % 2 ? 1 : -1) * (Math.PI / 9);
    const ux = Math.cos(base + off);
    const uy = Math.sin(base + off);
    const id = s.nextId++;
    s.projectiles.push({
      id, kind: 'shield', team: 'hero', ownerId: h.id, targetId: 0,
      x: h.x, y: h.y, px: h.x, py: h.y, speed: st.speed,
      vx: ux * st.speed, vy: uy * st.speed,
      damageMult: st.damageMult * skillLevelMult(lv), baseAtk: atkFor(h, 'shieldThrow'), splash: 0, expireAt: now + 4,
      returning: false, hitIds: [], ox: h.x, oy: h.y, maxDist: st.range, flatDmg: flat,
    });
    ctx.events.push({ type: 'shieldThrow', time: now, heroId: h.id, projectileId: id, dirX: ux, dirY: uy });
  }
  h.skillReadyAt.shieldThrow = now + st.cooldown * (1 - cdrOf(h)) * skillCdMult(skillLv(h, 'shieldThrow'));
  h.facing = dx >= 0 ? 1 : -1;
}

// ================= 弓箭手 =================

/** 弓箭手目前的攻擊範圍（鷹眼） */
export function archerRangeOf(h: Hero): number {
  return archerRange(skillLv(h, 'eagleEye')) + archerRangeAdd(h);
}

function updateArcher(ctx: Ctx, h: Hero, map: MapDef): void {
  const now = ctx.s.time;
  const A = ARCHER;
  const range = archerRangeOf(h);
  const near = () => enemiesInRange(ctx, h.x, h.y, range);

  // 藥水狂熱：範圍內有敵人就喝，攻速提升
  castFrenzy(ctx, h, range);

  // 大招・索命箭：範圍內有敵人就開啟，期間射出的箭都會追蹤、各打 3 次
  const dlv = skillLv(h, 'deathArrow');
  if (dlv > 0 && wants(h, 'deathArrow') && now >= (h.skillReadyAt.deathArrow ?? 0) && near().length > 0) {
    // 天賦：獵殺時刻（持續 +2 秒／級）、冷酷獵手（冷卻 −2.4 秒／級）
    const dt = deathArrowTalent(h);
    h.deathMarkUntil = now + (A.deathArrow.duration + dt.extraDuration) * durMult(h);
    h.skillReadyAt.deathArrow = now + (A.deathArrow.cooldown - dt.cdCut) * (1 - cdrOf(h)) * skillCdMult(dlv);
    ctx.events.push({ type: 'deathMark', time: now, heroId: h.id, until: h.deathMarkUntil });
  }

  // 翻滾射擊
  if (castTumble(ctx, h, map, range)) return;

  // 普攻：元素箭矢（單體、追蹤）
  if (now < h.attackReadyAt) return;
  const target = basicTarget(ctx, h, range);
  if (!target) return;
  shootArrow(ctx, h, target, 'arrow', A.basic.damageMult, range);
  const haste = now < h.frenzyUntil ? h.frenzyBonus : 0;
  h.attackReadyAt = now + A.basic.interval / (1 + haste) / (1 + h.atkSpeed);
}

/** 藥水狂熱：冷卻好＋射程內有敵人就喝，攻速提升（天賦：狂熱藥劑、藥效延長、快速調配、藥效爆發） */
function castFrenzy(ctx: Ctx, h: Hero, range: number): void {
  const now = ctx.s.time;
  const A = ARCHER;
  const flv = skillLv(h, 'frenzy');
  if (flv > 0 && wants(h, 'frenzy') && now >= (h.skillReadyAt.frenzy ?? 0) && enemiesInRange(ctx, h.x, h.y, range).length > 0) {
    const ft = frenzyTalent(h);
    h.frenzyUntil = now + (A.frenzy.duration + ft.extraDuration) * durMult(h);
    h.frenzyBonus = frenzyBonus(flv) + ft.hasteAdd;
    h.frenzyExt = 0;
    h.skillReadyAt.frenzy = now + (A.frenzy.cooldown - ft.cdCut) * (1 - cdrOf(h));
    if (ft.resetTumble) h.skillReadyAt.tumble = now;
    ctx.events.push({ type: 'frenzy', time: now, heroId: h.id, until: h.frenzyUntil, bonus: h.frenzyBonus });
  }
}

/** 射出一支箭（索命箭期間會變成追蹤 3 次的索命箭） */
function shootArrow(ctx: Ctx, h: Hero, target: Enemy, skill: string, mult: number, range: number): Projectile {
  const s = ctx.s;
  const now = s.time;
  const A = ARCHER;
  const death = now < h.deathMarkUntil;
  const dx = target.x - h.x;
  const dy = target.y - h.y;
  const len = Math.hypot(dx, dy) || 1;
  const sp = A.basic.projectileSpeed;
  const id = s.nextId++;
  // 索命連環：每次追蹤倍率 +0.04／級；追魂：追蹤次數 +1／級；不死不休：找下一隻的範圍
  const dt = deathArrowTalent(h);
  const dmg = death ? mult * (A.deathArrow.damageMult + dt.multAdd) * skillLevelMult(skillLv(h, 'deathArrow')) : mult;
  s.projectiles.push({
    id, kind: death ? 'deathArrow' : 'arrow', team: 'hero', ownerId: h.id, targetId: target.id,
    x: h.x, y: h.y, px: h.x, py: h.y, speed: sp, vx: (dx / len) * sp, vy: (dy / len) * sp,
    damageMult: dmg, baseAtk: atkFor(h, skill), splash: 0, expireAt: now + (death ? 8 : 2),
    skill, hitsLeft: death ? A.deathArrow.hits + countExtraFor(h, 'deathArrow') + dt.extraHits : 1, nextHitAt: 0, seekRange: range + (death ? dt.seekAdd : 0),
  });
  h.facing = dx >= 0 ? 1 : -1;
  const elem = stoneEffectsOn(h, skill, now);
  ctx.events.push({ type: 'arrowLaunch', time: now, heroId: h.id, projectileId: id, skill, death, fire: h.elemFire && elem, ice: h.elemIce && elem });
  return s.projectiles[s.projectiles.length - 1];
}

/** 翻滾射擊：自動施放翻向最近敵人但保持距離（太近就往遠離方向翻）；手動（按 E）往滑鼠位置翻。回傳 true＝開始翻滾 */
function castTumble(ctx: Ctx, h: Hero, map: MapDef, range: number): boolean {
  const now = ctx.s.time;
  const T = ARCHER.tumble;
  const lv = skillLv(h, 'tumble');
  if (lv <= 0 || !wants(h, 'tumble') || now < (h.skillReadyAt.tumble ?? 0)) return false;
  const manual = h.castQueue === 'tumble' && h.castTx !== null && h.castTy !== null;
  let dx: number;
  let dy: number;
  let d: number;
  if (manual) {
    dx = h.castTx! - h.x;
    dy = h.castTy! - h.y;
    d = Math.min(T.distance, Math.hypot(dx, dy));
  } else {
    const e = nearestEnemy(ctx, h.x, h.y, range);
    if (!e) return false;
    // 落點和最近敵人保持「射程 × keepRatio」（射程 8～12 → 4～6 公尺）
    const keep = range * T.keepRatio;
    const gap = dist(h.x, h.y, e.x, e.y) - keep;
    if (gap >= T.minAdvance) {
      // 離得夠遠：往牠翻，最多翻到保持距離為止
      dx = e.x - h.x;
      dy = e.y - h.y;
      d = Math.min(T.distance, gap);
    } else {
      // 已經在保持距離內（或差不到 1 公尺）：照舊往遠離牠的方向翻滿距離
      dx = h.x - e.x;
      dy = h.y - e.y;
      d = T.distance;
    }
  }
  const len = Math.hypot(dx, dy);
  const ux = len > 0.01 ? dx / len : h.facing;
  const uy = len > 0.01 ? dy / len : 0;
  const tx = h.x + ux * d;
  const ty = h.y + uy * d;
  h.roll = { tx, ty, endAt: now + d / T.speed + 0.05 };
  // 迅捷翻滾：冷卻 −0.5 秒／級
  h.skillReadyAt.tumble = now + (T.cooldown - tumbleTalent(h).cdCut) * (1 - cdrOf(h)) * skillCdMult(lv);
  h.castTx = h.castTy = null;
  h.moving = true;
  if (Math.abs(ux) > 0.1) h.facing = ux > 0 ? 1 : -1;
  ctx.events.push({ type: 'archerRoll', time: now, heroId: h.id, fromX: h.x, fromY: h.y, tx, ty, endAt: h.roll.endAt });
  void map;
  return true;
}

/** 翻滾移動：到了（或時間到）就射出 3 支箭 */
function updateRoll(ctx: Ctx, h: Hero): void {
  const now = ctx.s.time;
  const T = ARCHER.tumble;
  const r = h.roll!;
  const dx = r.tx - h.x;
  const dy = r.ty - h.y;
  const len = Math.hypot(dx, dy);
  const step = Math.min(len, T.speed * DT);
  if (len > 0) {
    h.x += (dx / len) * step;
    h.y += (dy / len) * step;
  }
  if (len - step > 0.05 && now < r.endAt) return;
  h.roll = null;
  h.moving = false;
  h.rollEndAt = now;
  const rt = tumbleTalent(h);
  // 連續翻滾：機率立刻重置冷卻
  if (rt.chainChance > 0 && rollProc(ctx, h, rt.chainChance)) h.skillReadyAt.tumble = now;
  // 3 支箭：3 隻以上各打一隻；2 隻＝2＋1；1 隻＝3 支都打牠
  const range = archerRangeOf(h);
  const arrows = T.arrows + countExtraFor(h, 'tumble') + rt.extraArrows;
  const targets = enemiesInRange(ctx, h.x, h.y, range)
    .sort((a, b) => dist(h.x, h.y, a.x, a.y) - dist(h.x, h.y, b.x, b.y))
    .slice(0, arrows);
  if (targets.length === 0) return;
  const mult = T.damageMult * skillLevelMult(skillLv(h, 'tumble'));
  // 目標比箭少時輪流分配（3 支：2 隻＝2＋1、1 隻＝全打牠）
  // 集火：同一隻被多支箭打時，每多 1 支，打牠的箭傷害 +4%／級
  for (let i = 0; i < arrows; i++) {
    const per = Math.floor(arrows / targets.length) + ((i % targets.length) < arrows % targets.length ? 1 : 0);
    const focus = 1 + rt.focus * Math.max(0, per - 1);
    const p = shootArrow(ctx, h, targets[i % targets.length], 'tumble', mult * focus, range);
    if (rt.knockSpeed > 0) p.knock = rt.knockSpeed;
    // 萬箭齊發：穿透，每支最多打 2 隻（目標標籤 +N 也算）
    if (rt.pierce && p.kind === 'arrow') p.hitsLeft = ROLL_TALENT.pierceHits + h.targetExtra;
  }
}

// ================= 祭司 =================

/** 冷卻縮短（屬性＋裝備＋之後的天賦），合計不超過 CDR_CAP（2026-12-07 使用者：50%，暫定） */
export function cdrOf(h: Pick<Hero, 'cdr'>): number {
  return Math.min(CDR_CAP, h.cdr);
}

/** 冷卻秒數（含冷卻縮減與技能等級） */
function cdOf(h: Hero, key: string, base: number): number {
  return base * (1 - cdrOf(h)) * skillCdMult(skillLv(h, key));
}

function hpRatio(h: Hero): number {
  return h.hp / Math.max(1, h.maxHp);
}

function updatePriest(ctx: Ctx, h: Hero): void {
  const s = ctx.s;
  const now = s.time;
  const P = PRIEST;
  const range = P.basic.range;
  const enemyNear = enemiesInRange(ctx, h.x, h.y, range).length > 0;

  // 技能（含絕招）：冷卻好＋範圍內有敵人就放；兩個法術之間至少隔 spellGap 秒（手動按的不受限）
  if (now >= (h.skillReadyAt.spell ?? 0) || ownQueue(h)) {
    if (castSanctuary(ctx, h, enemyNear) || castHolyBeam(ctx, h, enemyNear) || castHealWind(ctx, h, enemyNear) || castSmite(ctx, h)) {
      h.skillReadyAt.spell = now + FIRE_MAGE.spellGap;
    }
  }

  // 普攻・聖光彈
  if (now < h.attackReadyAt) return;
  const target = basicTarget(ctx, h, range);
  if (!target) return;
  const dx = target.x - h.x;
  const dy = target.y - h.y;
  const len = Math.hypot(dx, dy) || 1;
  const ht = holyBoltTalent(h);
  // 光之碎片：每第 3 發多射幾顆，打附近別隻（不夠就不射）
  const others = enemiesInRange(ctx, h.x, h.y, range).filter((e) => e !== target)
    .sort((a, b) => dist(h.x, h.y, a.x, a.y) - dist(h.x, h.y, b.x, b.y)).slice(0, lightShardExtra(h));
  for (const t of [target, ...others]) {
    const tx = t.x - h.x;
    const ty = t.y - h.y;
    const tl2 = Math.hypot(tx, ty) || 1;
    const id = fireHolyBolt(ctx, h, h.x, h.y, t, P.basic.damageMult, tx / tl2, ty / tl2, ht.bounces);
    ctx.events.push({ type: 'priestBolt', time: now, heroId: h.id, projectileId: id });
  }
  // 詠唱迅捷：攻速
  h.attackReadyAt = now + P.basic.interval / (1 + h.atkSpeed + ht.atkSpeed);
  h.facing = dx >= 0 ? 1 : -1;
  void len;
}

/** 射出一顆聖光彈（聖光彈跳也用：從被打中的敵人身上彈出去） */
export function fireHolyBolt(ctx: Ctx, h: Hero, x: number, y: number, target: Enemy, mult: number, ux: number, uy: number, bounces: number, hitIds?: number[]): number {
  const s = ctx.s;
  const sp = PRIEST.basic.projectileSpeed;
  const id = s.nextId++;
  s.projectiles.push({
    id, kind: 'holyBolt', team: 'hero', ownerId: h.id, targetId: target.id,
    x, y, px: x, py: y, speed: sp, vx: ux * sp, vy: uy * sp,
    damageMult: mult, baseAtk: atkFor(h, 'holyBolt'), splash: 0, expireAt: s.time + 2, skill: 'holyBolt',
    ...(bounces > 0 ? { bounces, hitIds: hitIds ?? [] } : {}),
  });
  return id;
}

/** 聖光束：冷卻好＋附近（普攻射程內）有敵人就放，跟其他技能一致（2026-12-07）；治療範圍內所有英雄（女神只回 2%） */
function castHolyBeam(ctx: Ctx, h: Hero, enemyNear: boolean): boolean {
  const now = ctx.s.time;
  const B = PRIEST.holyBeam;
  const lv = skillLv(h, 'holyBeam');
  if (lv <= 0 || !wants(h, 'holyBeam') || now < (h.skillReadyAt.holyBeam ?? 0) || !enemyNear) return false;
  const bt = holyBeamTalent(h);
  beamPulse(ctx, h, 1);
  // 二度聖光：1.5 秒後再放一次 50%；迴響祈禱：機率再放一次 50%（吃幸運）
  if (bt.second) schedule(ctx, { type: 'beamPulse', at: now + BEAM_TALENT.secondDelay, heroId: h.id, mult: BEAM_TALENT.secondMult });
  const echo = echoPrayerChance(h);
  if (echo > 0 && rollProc(ctx, h, echo)) schedule(ctx, { type: 'beamPulse', at: now + 0.3, heroId: h.id, mult: MERCY_TALENT.echoMult });
  // 虔誠祈禱：冷卻 −0.3 秒／級
  h.skillReadyAt.holyBeam = now + cdOf(h, 'holyBeam', B.cooldown - bt.cdCut);
  return true;
}

/** 聖光束放一次：治療範圍內英雄（光之屏障、持續聖光）、女神 2%、淨光打敵人（聖光烙印） */
function beamPulse(ctx: Ctx, h: Hero, mult: number): void {
  const now = ctx.s.time;
  const B = PRIEST.holyBeam;
  const lv = Math.max(1, skillLv(h, 'holyBeam'));
  const bt = holyBeamTalent(h);
  const radius = B.radius * areaMultFor(h, 'holyBeam') * bt.radiusMult;
  const spell = atkFor(h, 'holyBeam');
  const amount = spell * B.healMult * skillLevelMult(lv) * mult;
  const targets = ctx.s.heroes.filter((o) => o.alive && dist(h.x, h.y, o.x, o.y) <= radius);
  for (const o of targets) {
    healHero(ctx, h, 'holyBeam', o, amount);
    // 光之屏障：護盾（法術攻擊 ×0.3／級，4 秒）
    if (bt.barrier > 0) {
      o.shieldHp = (now < o.shieldUntil ? o.shieldHp : 0) + spell * bt.barrier * mult;
      o.shieldUntil = now + BEAM_TALENT.barrierDuration * durMult(h);
    }
    // 持續聖光：之後 4 秒每秒再回復（法術攻擊 ×4%／級）
    if (bt.linger > 0) {
      if (now >= o.lingerUntil) o.lingerNextAt = now + 1;
      o.lingerAmt = spell * bt.linger * mult;
      o.lingerUntil = now + BEAM_TALENT.lingerDuration * durMult(h);
      o.lingerBy = h.id;
    }
  }
  // 2026-12-05 使用者特例：聖光束可以幫女神回血，量只有一般角色的 2%
  const st = ctx.s.statue;
  const statueIn = st.hp > 0 && dist(h.x, h.y, st.x, st.y) - st.radius <= radius;
  if (statueIn) {
    const amt = Math.min(st.maxHp - st.hp, Math.round(amount * B.goddessRatio));
    if (amt > 0) {
      st.hp += amt;
      recordHealDone(h, 'holyBeam', 'goddess', amt);
      ctx.events.push({ type: 'statueRegen', time: now, amount: amt });
    }
  }
  // 淨光：同時對範圍內敵人造成聖屬性傷害；聖光烙印：被打到的敵人 +聖痕層數
  if (bt.purge > 0) {
    for (const e of enemiesInRange(ctx, h.x, h.y, radius)) {
      if (bt.brand > 0) applyHolyMark(h, e, bt.brand, now, true);
      const { amount: d, crit } = rollDamage(ctx, spell, bt.purge * mult);
      damageEnemy(ctx, e, d, crit, { time: now, sourceHeroId: h.id, skill: 'holyBeam' });
    }
  }
  ctx.events.push({ type: 'holyBeam', time: now, heroId: h.id, x: h.x, y: h.y, radius, targets: targets.map((o) => o.id), statue: statueIn });
}

/** 懲戒術：落在範圍內敵人最密集的地方（2026-12-07：本體只剩範圍傷害，僵直與聖光束聯動移到天賦） */
function castSmite(ctx: Ctx, h: Hero): boolean {
  const now = ctx.s.time;
  const S = PRIEST.smite;
  const lv = skillLv(h, 'smite');
  if (lv <= 0 || !wants(h, 'smite') || now < (h.skillReadyAt.smite ?? 0)) return false;
  const cands = enemiesInRange(ctx, h.x, h.y, S.range);
  if (cands.length === 0) return false;
  const st = smiteTalent(h);
  // 神罰範圍：半徑 +8%／級
  const sr = S.radius * areaMultFor(h, 'smite') * st.radiusMult;
  // 2026-12-08 使用者定：範圍內有 Boss 就以 Boss 為中心落下（多隻取最近的）；沒有 Boss 照舊落在最密集處。手動、自動都一樣
  let best = cands[0];
  const bosses = cands.filter((e) => e.boss);
  if (bosses.length) {
    best = bosses.reduce((a, b) => (dist(h.x, h.y, b.x, b.y) < dist(h.x, h.y, a.x, a.y) ? b : a));
  } else {
    let bestN = -1;
    for (const c of cands) {
      let n = 0;
      for (const e of cands) if (dist(c.x, c.y, e.x, e.y) <= sr) n++;
      if (n > bestN) {
        bestN = n;
        best = c;
      }
    }
  }
  smiteStrike(ctx, h, best.x, best.y, 1);
  // 連續懲戒：每 0.5 秒在同一處再落一次（40%）
  for (let i = 1; i <= st.chains; i++) schedule(ctx, { type: 'smitePulse', at: now + SMITE_TALENT.chainDelay * i, heroId: h.id, x: best.x, y: best.y, mult: SMITE_TALENT.chainMult });
  // 迅捷懲戒：冷卻 −0.2 秒／級
  h.skillReadyAt.smite = now + cdOf(h, 'smite', S.cooldown - st.cdCut);
  h.facing = best.x >= h.x ? 1 : -1;
  return true;
}

/** 懲戒術落下一次：天譴（聖痕疊滿）、聖痕引爆（每層加法術攻擊 ×4%／級）、震懾／神威（僵直） */
function smiteStrike(ctx: Ctx, h: Hero, x: number, y: number, m: number): void {
  const now = ctx.s.time;
  const st = smiteTalent(h);
  const sr = PRIEST.smite.radius * areaMultFor(h, 'smite') * st.radiusMult;
  const mult = smiteMult(h) * m;
  const atk = atkFor(h, 'smite');
  for (const e of ctx.s.enemies) {
    if (e.hp <= 0 || dist(x, y, e.x, e.y) - e.radius > sr) continue;
    if (st.doom) applyHolyMark(h, e, 0, now, true, true);
    const flat = st.burst > 0 && isMarked(e, now) ? atk * st.burst * e.hmStacks * m : 0;
    const { amount, crit } = rollDamage(ctx, atk, mult, true, flat);
    damageEnemy(ctx, e, amount, crit, { time: now, sourceHeroId: h.id, skill: 'smite', stun: st.stun > 0 ? st.stun : undefined, cc: true });
  }
  ctx.events.push({ type: 'smite', time: now, heroId: h.id, x, y, radius: sr });
}

/** 懲戒術的傷害倍率（技能等級） */
export function smiteMult(h: SkillLvHolder): number {
  const S = PRIEST.smite;
  return S.damageMult * skillLevelMult(Math.max(1, skillLv(h, 'smite')));
}

/** 治癒之風：範圍內有敵人就放。先跳生命比例最低的友方，之後在角色之間輪流跳，共 5 次；只有自己一人時只跳一次 */
function castHealWind(ctx: Ctx, h: Hero, enemyNear: boolean): boolean {
  const now = ctx.s.time;
  const W = PRIEST.healWind;
  const lv = skillLv(h, 'healWind');
  if (lv <= 0 || !wants(h, 'healWind') || now < (h.skillReadyAt.healWind ?? 0) || !enemyNear) return false;
  if (!planHealWind(ctx, h, 1, 0)) return false;
  // 迴響祈禱：機率 0.3 秒後再放一次 50%
  const echo = echoPrayerChance(h);
  if (echo > 0 && rollProc(ctx, h, echo)) planHealWind(ctx, h, MERCY_TALENT.echoMult, 0.3);
  // 疾風：冷卻 −0.6 秒／級
  h.skillReadyAt.healWind = now + cdOf(h, 'healWind', W.cooldown - healWindTalent(h).cdCut);
  ctx.events.push({ type: 'healWindCast', time: now, heroId: h.id });
  return true;
}

/** 排好一次治癒之風的每一跳。天賦：連綿（多跳）、風之裁決（最後幾跳改跳敵人；只有自己時剩下全跳敵人） */
function planHealWind(ctx: Ctx, h: Hero, mult: number, delay: number): boolean {
  const now = ctx.s.time;
  const W = PRIEST.healWind;
  const lv = Math.max(1, skillLv(h, 'healWind'));
  const wt = healWindTalent(h);
  const alive = ctx.s.heroes.filter((o) => o.alive);
  const amount = Math.round(atkFor(h, 'healWind') * W.healMult * skillLevelMult(lv) * mult);
  // 預估治療後的生命，讓之後幾跳去找還缺血的人
  const hp = new Map(alive.map((o) => [o.id, o.hp]));
  const ratio = (o: Hero) => (hp.get(o.id) ?? 0) / Math.max(1, o.maxHp);
  const pick = (cx: number, cy: number, notId: EntityIdLike) => alive
    .filter((o) => o.id !== notId && dist(cx, cy, o.x, o.y) <= HEAL_WIND_HOP_RANGE)
    .sort((a, b) => ratio(a) - ratio(b))[0];
  let from: { id: number; x: number; y: number } = h;
  let cur = pick(h.x, h.y, -1);
  if (!cur) return false;
  const total = W.hops + countExtraFor(h, 'healWind') + wt.extraHops;
  const solo = alive.length <= 1;
  // 跳友方的次數：一般＝總跳數 − 風之裁決級數；只有自己時本體只跳 1 次
  const allyHops = solo ? 1 : Math.max(1, total - wt.enemyHops);
  const enemyHops = wt.enemyHops > 0 ? (solo ? total - 1 : total - allyHops) : 0;
  const count = new Map<number, number>();
  let i = 0;
  for (; i < allyHops && cur; i++) {
    const nth = (count.get(cur.id) ?? 0) + 1;
    count.set(cur.id, nth);
    schedule(ctx, { type: 'healWindHop', at: now + delay + i * W.hopGap, heroId: h.id, fromId: from.id, toId: cur.id, index: i, amount, nth,
      last: i === allyHops - 1 && enemyHops === 0 });
    hp.set(cur.id, Math.min(cur.maxHp, (hp.get(cur.id) ?? 0) + amount));
    from = cur;
    cur = pick(from.x, from.y, from.id);
  }
  // 風之裁決：跳到敵人身上（離上一跳最近、還沒跳過的優先）
  const used: number[] = [];
  for (let k = 0; k < enemyHops; k++, i++) {
    const fx = from.x;
    const fy = from.y;
    const cands = enemiesInRange(ctx, fx, fy, HEAL_WIND_HOP_RANGE).sort((a, b) => dist(fx, fy, a.x, a.y) - dist(fx, fy, b.x, b.y));
    const e = cands.find((c) => !used.includes(c.id)) ?? cands[0];
    if (!e) break;
    used.push(e.id);
    schedule(ctx, { type: 'healWindHop', at: now + delay + i * W.hopGap, heroId: h.id, fromId: from.id, toId: e.id, index: i,
      amount: Math.round(atkFor(h, 'healWind') * WIND_TALENT.verdictMult * mult), enemy: true, last: k === enemyHops - 1 });
    from = e;
  }
  return true;
}

/** 治癒之風的一跳落下（友方治療／敵人傷害），含生命之流、源源不絕、護佑之風、聖痕之風、狂風、甘霖 */
function healWindLand(ctx: Ctx, h: Hero | undefined, a: Extract<Scheduled, { type: 'healWindHop' }>): void {
  const s = ctx.s;
  const wt = h ? healWindTalent(h) : null;
  const healOne = (o: Hero) => {
    const extra = wt ? o.maxHp * wt.flow : 0;
    const nthBonus = wt && (a.nth ?? 1) >= 2 ? 1 + wt.ceaseless : 1;
    healHero(ctx, h, 'healWind', o, (a.amount + extra) * nthBonus, a.at);
    if (wt && wt.guard > 0) {
      // 護佑之風：多位祭司時取較高的
      const prev = a.at < o.windGuardUntil ? o.windGuardPct : 0;
      o.windGuardPct = Math.max(prev, wt.guard);
      o.windGuardUntil = a.at + WIND_TALENT.guardDuration;
    }
  };
  const hitEnemy = (e: Enemy) => {
    if (!h || e.hp <= 0) return;
    if (wt && wt.mark > 0) applyHolyMark(h, e, wt.mark, a.at, true);
    const { amount, crit } = rollDamage(ctx, a.amount, 1);
    damageEnemy(ctx, e, amount, crit, { time: a.at, sourceHeroId: h.id, skill: 'healWind' });
  };
  let x: number;
  let y: number;
  if (a.enemy) {
    const e = s.enemies.find((en) => en.id === a.toId && en.hp > 0);
    if (!e) return;
    ctx.events.push({ type: 'healWindHop', time: a.at, heroId: a.heroId, fromId: a.fromId, toId: a.toId, index: a.index });
    x = e.x;
    y = e.y;
    hitEnemy(e);
    // 狂風：落點周圍的敵人一起受傷
    if (wt && wt.storm > 0) for (const o of enemiesInRange(ctx, x, y, wt.storm)) if (o !== e) hitEnemy(o);
  } else {
    const to = s.heroes.find((o) => o.id === a.toId);
    if (!to || !to.alive) return;
    ctx.events.push({ type: 'healWindHop', time: a.at, heroId: a.heroId, fromId: a.fromId, toId: a.toId, index: a.index });
    x = to.x;
    y = to.y;
    healOne(to);
    // 狂風：落點周圍的友方一起治療
    if (wt && wt.storm > 0) for (const o of s.heroes) if (o !== to && o.alive && dist(x, y, o.x, o.y) <= wt.storm) healOne(o);
  }
  // 甘霖：最後一跳落下時，治療周圍 4 公尺所有友方一次
  if (a.last && wt?.rain && h) {
    const r = WIND_TALENT.rainRadius * areaMultFor(h, 'healWind');
    const amt = Math.round(atkFor(h, 'healWind') * PRIEST.healWind.healMult * skillLevelMult(Math.max(1, skillLv(h, 'healWind'))));
    for (const o of s.heroes) if (o.alive && dist(x, y, o.x, o.y) <= r) healHero(ctx, h, 'healWind', o, amt, a.at);
  }
}
type EntityIdLike = number;

/** 絕招・神聖祝福：補滿生命＋無敵 3 秒。
 *  自動：範圍內生命比例較低的友軍 > 生命較高的友軍 > 自己；手動：放在滑鼠點的位置最近的角色身上。
 *  天賦：神蹟（可以放在倒地的友方身上，自動時倒地的最優先）、雙重祝福（第 2 位＝生命比例次低） */
function castSanctuary(ctx: Ctx, h: Hero, enemyNear: boolean): boolean {
  const now = ctx.s.time;
  const U = PRIEST.sanctuary;
  const lv = skillLv(h, 'sanctuary');
  if (lv <= 0 || !wants(h, 'sanctuary') || now < (h.skillReadyAt.sanctuary ?? 0) || !enemyNear) return false;
  const ut = sanctuaryTalent(h);
  const inRange = ctx.s.heroes.filter((o) => (o.alive || (ut.miracle && o !== h)) && dist(h.x, h.y, o.x, o.y) <= HEAL_WIND_HOP_RANGE);
  let target: Hero | undefined;
  if (h.castQueue === 'sanctuary' && h.castTx !== null && h.castTy !== null) {
    const tx = h.castTx;
    const ty = h.castTy;
    target = inRange.slice().sort((a, b) => dist(tx, ty, a.x, a.y) - dist(tx, ty, b.x, b.y))[0];
  }
  const order = inRange.filter((o) => o.id !== h.id).sort((a, b) => (a.alive ? hpRatio(a) : -1) - (b.alive ? hpRatio(b) : -1));
  if (!target) target = order[0] ?? h;
  const targets = [target];
  if (ut.double) {
    const second = [...order, h].find((o) => o !== target);
    if (second) targets.push(second);
  }
  h.castTx = h.castTy = null;
  // 恩典延長：無敵 +0.6 秒／級，總長不超過 maxDuration（6 秒）
  const duration = Math.min(U.maxDuration, (U.duration + ut.extraDuration) * durMult(h));
  for (const t of targets) {
    if (!t.alive) {
      // 神蹟：倒地的友方立刻原地復活
      t.alive = true;
      t.hp = 1;
      t.stunUntil = 0;
      t.bleedStacks = 0;
      ctx.events.push({ type: 'heroRespawn', time: now, heroId: t.id });
    }
    healHero(ctx, h, 'sanctuary', t, t.maxHp);
    t.invulnUntil = now + duration;
    t.sancBy = h.id;
    t.sancUntil = now + duration;
    t.sancInspire = ut.inspire;
    t.sancWings = ut.wings;
    t.sancWingsR = ut.wingsRadius * areaMultFor(h, 'sanctuary');
    if (ut.glow > 0) schedule(ctx, { type: 'sanctuaryEnd', at: now + duration, heroId: h.id, targetId: t.id });
    ctx.events.push({ type: 'sanctuary', time: now, heroId: h.id, targetId: t.id, until: t.invulnUntil });
  }
  // 迅捷恩典（−2.4 秒／級）、信仰之力（智力每 10 點 −0.5%／級）
  h.skillReadyAt.sanctuary = now + cdOf(h, 'sanctuary', U.cooldown - ut.cdCut) * ut.cdMult;
  if (target.id !== h.id) h.facing = target.x >= h.x ? 1 : -1;
  return true;
}

/** 神聖餘輝：祝福結束時在被祝福者身上光爆，治療周圍友方並對敵人造成同量傷害；光爆擴散給聖痕 */
function sanctuaryEnd(ctx: Ctx, h: Hero, t: Hero | undefined, time: number): void {
  if (!t || !t.alive) return;
  const ut = sanctuaryTalent(h);
  const r = ut.glowRadius * areaMultFor(h, 'sanctuary');
  const amt = atkFor(h, 'sanctuary') * ut.glow;
  for (const o of ctx.s.heroes) if (o.alive && dist(t.x, t.y, o.x, o.y) <= r) healHero(ctx, h, 'sanctuary', o, amt, time);
  for (const e of enemiesInRange(ctx, t.x, t.y, r)) {
    if (ut.glowMarks > 0) applyHolyMark(h, e, ut.glowMarks, time, true);
    const { amount, crit } = rollDamage(ctx, amt, 1);
    damageEnemy(ctx, e, amount, crit, { time, sourceHeroId: h.id, skill: 'sanctuary' });
  }
  ctx.events.push({ type: 'smite', time, heroId: h.id, x: t.x, y: t.y, radius: r });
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
    if (a.type === 'sanctuaryEnd') {
      if (h) sanctuaryEnd(ctx, h, s.heroes.find((o) => o.id === a.targetId), a.at);
      continue;
    }
    if (a.type === 'smitePulse') {
      if (h?.alive) smiteStrike(ctx, h, a.x, a.y, a.mult);
      continue;
    }
    if (a.type === 'beamPulse') {
      if (h?.alive) beamPulse(ctx, h, a.mult);
      continue;
    }
    if (a.type === 'whirlWave') {
      if (h?.alive) whirlWave(ctx, h, a.at);
      continue;
    }
    if (a.type === 'chargeAftershock') {
      if (h?.alive) chargeAftershock(ctx, h, a);
      continue;
    }
    if (a.type === 'novaWave') {
      if (h?.alive) novaBurst(ctx, h, a.wave, !!a.aftershock);
      continue;
    }
    if (a.type === 'healWindHop') {
      healWindLand(ctx, h, a);
      continue;
    }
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
        index: a.index, hitTime, fromX, fromY, ...(h && fireArrowMeteor(h) > 0 ? { meteor: true } : {}),
      });
      ctx.s.scheduled.push({
        type: 'fireArrowHit', at: hitTime, heroId: a.heroId, targetId: target?.id ?? 0,
        index: a.index, x: target?.x ?? cx, y: target?.y ?? cy, volley: a.volley,
      });
    } else if (a.type === 'fireArrowHit') {
      fireArrowHit(ctx, h, a);
    }
  }
}
