import { provokeCamp, scheduleCampRespawn } from './camps';
import { ARMOR_K, CRIT_CHANCE, CRIT_MULT, DAMAGE_RANDOM_MAX, DAMAGE_RANDOM_MIN, heroRespawnSeconds } from '../constants';
import { ELITE, ENEMIES, CAMP, HEXER_BOSS } from '../data/enemies';
import { curseHealMult, orcBossControlled, orcDamageHook, orcOnEnemyKilled } from './boss-orc';
import { ELEMENT_STONE } from '../data/items';
import { areaMultFor, elementStoneApplies, hasSkillTag, skillDamageBonus } from '../data/skill-tags';
import { DT } from '../constants';
import { checkLevelUp } from './leveling';
import { recordHeal, recordHealDone } from './stats';
import { random, randRange } from '../rng';
import type { DamageFrom, Enemy, EntityId, GameEvent, GameState, Hero } from '../types';
import { statSkillKey } from '../data/skill-names';
import { rollLoot } from './loot';
import { atkFor, procChance } from '../data/attributes';
import { MERCY_TALENT, casterHealMult, mercyHealFx, priestTakenMult, HOLY_TALENT, holyBoltTalent, holyMarkStats, isMarked, healTakenMult, pioneerOnKill, deathArrowTalent, braveFightOnKill, ARCHER_HIT_SKILLS, eagleGazeDuration, lethalStats, EYE_TALENT, elemBurstRadius, elemDurMult, elemPowerMult, elemStoneDmgMult, ARMOR_BREAK, GUARD_TALENT, OATH_TALENT, auraReduce, hasNeverFall, knightTakenMult, guardTalent, retaliateRatio, MAGE_BURN, WILDFIRE, armorBreakStats, armorPen, isBroken, slashTalent, commonTalentStats, mageBurnStats, talentCritBonus, talentCritDmgBonus, talentDmgBonus, wildfireLevel } from './talent-fx';

/** 系統共用的上下文：目前狀態＋這個 tick 產生的事件 */
export interface Ctx {
  s: GameState;
  events: GameEvent[];
}

/** 傷害公式（暫定）：攻擊力 × 倍率 × 0.9～1.1，基礎暴擊率 CRIT_CHANCE（10%）×1.5 */
/** flat：天賦轉換的額外傷害（護甲／生命上限 × 比例），和攻擊力部分一起吃浮動與暴擊 */
export function rollDamage(ctx: Ctx, atk: number, mult: number, canCrit = true, flat = 0): { amount: number; crit: boolean } {
  const base = (atk * mult + flat) * randRange(ctx.s, DAMAGE_RANDOM_MIN, DAMAGE_RANDOM_MAX);
  const crit = canCrit && random(ctx.s) < CRIT_CHANCE;
  return { amount: Math.max(1, Math.round(crit ? base * CRIT_MULT : base)), crit };
}

export function findHero(s: GameState, id: EntityId): Hero | undefined {
  return s.heroes.find((h) => h.id === id);
}

export function findEnemy(s: GameState, id: EntityId): Enemy | undefined {
  const e = s.enemies.find((en) => en.id === id);
  return e && e.hp > 0 ? e : undefined;
}

/**
 * 元素石的燃燒／凍結這一下會不會觸發（每顆 +5 傷害不受影響，另外算）。
 * 2026-12-07 使用者定：弓箭手索命箭開啟期間（deathMarkUntil 內）所有攻擊都不觸發元素效果，
 * 之後由索命箭天賦把元素效果帶回 —— 天賦接上時改這裡（可用 skill 區分哪些攻擊帶回）。
 */
export function stoneEffectsOn(h: Hero, skill: string, time: number): boolean {
  void skill;
  // 天賦「元素覺醒」：索命箭期間元素效果恢復觸發
  if (time < h.deathMarkUntil && !deathArrowTalent(h).elemAwaken) return false;
  return true;
}

export interface HitOptions {
  time: number;
  sourceHeroId: EntityId;
  skill: string;
  /** 擊退方向（會自動正規化）與初速 */
  knock?: { dx: number; dy: number; speed: number };
  stun?: number;
  /** 這一下算「控場」（2026-12-08 使用者定：只有暈眩＋技能的明顯擊退算，普攻一律不算，含騎士每 3 下重擊）。
   *  控場命中 Boss 會打斷魂靈復甦、讓獸－狂熱歸零、月嚎直接進破綻 */
  cc?: boolean;
  /** 已經算好的傷害直接扣（祖靈薩滿「靈魂連結」轉過來的傷害，2026-12-08）：不再算暴擊、增傷、護甲、碎冰 */
  raw?: boolean;
}

export function damageEnemy(ctx: Ctx, e: Enemy, amount: number, crit: boolean, o: HitOptions): void {
  if (e.hp <= 0) return;
  // 野怪走回出生點途中不受傷害；被打到就整個據點反擊
  if (e.camp?.returning) return;
  if (e.camp) provokeCamp(ctx, e, o.sourceHeroId);
  const E = ELEMENT_STONE;
  // 元素石：只對物理技能有效，每顆 +5 傷害（可累加）
  const src = findHero(ctx.s, o.sourceHeroId);
  const phys = !o.raw && !!src && elementStoneApplies(src, o.skill);
  if (src && !o.raw) {
    // 裝備詞條（2026-12-06）：額外暴擊率（基礎暴擊率沒暴擊的那部分裡再擲一次，合計＝基礎 10%＋詞條）
    // 天賦暴擊率（2026-12-07）也在這裡一起擲
    const critExtra = src.critBonus + talentCritBonus(src, o.skill, e, o.time);
    if (!crit && critExtra > 0 && random(ctx.s) < critExtra / (1 - CRIT_CHANCE)) {
      crit = true;
      amount = Math.round(amount * CRIT_MULT);
    }
    // 弓箭手天賦「致命」：連續 N 次物理命中沒暴擊，第 N 次必定暴擊、暴擊倍率改成 n；必殺之眼期間必定暴擊
    const lethal = ARCHER_HIT_SKILLS.has(o.skill) ? lethalStats(src) : null;
    let critBase = CRIT_MULT;
    if (lethal) {
      if (!crit && (o.time < src.killerUntil || src.lethalStacks + 1 >= lethal.n)) {
        if (o.time >= src.killerUntil) {
          critBase = lethal.mult;
          if (lethal.killerEye) src.killerUntil = o.time + EYE_TALENT.killerDuration;
        }
        crit = true;
        amount = Math.round(amount * CRIT_MULT);
      }
      // 任何暴擊都讓層數歸零
      src.lethalStacks = crit ? 0 : src.lethalStacks + 1;
    }
    // 天賦暴擊傷害（2026-12-07）：暴擊倍率 ×1.5 → ×(1.5＋加成)
    if (crit) {
      const cd = talentCritDmgBonus(src, o.skill, e, o.time) + critBase - CRIT_MULT;
      if (cd !== 0) amount = Math.round((amount * (CRIT_MULT + cd)) / CRIT_MULT);
      // 鷹眼凝視：被暴擊的敵人 3 秒內，這位弓箭手對牠的暴擊率提高
      const gaze = eagleGazeDuration(src);
      if (gaze > 0) {
        e.gazeUntil = o.time + gaze;
        e.gazeBy = src.id;
      }
    }
    // 物理／法術技能傷害、元素傷害（都含普攻；2026-12-06 使用者第二輪）
    // 看技能標籤（含裝備／天賦追加的），見 data/skill-tags.ts
    // 天賦增傷（2026-12-07）和詞條同一區相加
    const bonus = skillDamageBonus(src, o.skill) + talentDmgBonus(src, o.skill, e, o.time);
    if (bonus > 0) amount = Math.max(1, Math.round(amount * (1 + bonus)));
  }
  // 元素石每顆 +5（天賦「元素灌注」放大）
  if (phys && src!.physBonus > 0) amount += src!.physBonus * elemStoneDmgMult(src!);
  // 天賦「熾焰之心」：站在有這個天賦的火風暴裡，受到全隊任何來源的傷害提高（多道風暴取最高）
  const vuln = o.raw ? 0 : stormVuln(ctx, e);
  if (vuln > 0) amount = Math.max(1, Math.round(amount * (1 + vuln)));
  // 祭司天賦「聖痕」：每層受到的傷害提高（全隊任何來源）
  if (!o.raw && isMarked(e, o.time)) amount = Math.max(1, Math.round(amount * (1 + e.hmPer * e.hmStacks)));
  // 敵人護甲（2026-12-07）：和英雄同一個公式
  // 魔法防禦（2026-12-07 難度效果定案）：法術類傷害（技能標籤 spell／heal，判斷方式同 atkFor）改用魔法防禦；
  // 其他（物理、沒標籤的元素石燃燒、女神等）用護甲
  // 天賦「弱點解析」：無視部分護甲／魔法防禦（「無視抗性」→ 兩種都算）
  // 騎士天賦「破防」：每層削減一定比例護甲（全隊受益）；「粉碎」：層數到上限時護甲歸零且受到的傷害 +15%
  //   破防目前只削護甲、不削魔法防禦（待使用者確認）；粉碎的 +15% 受到傷害對所有傷害都有效
  const magic = !!src && (hasSkillTag(src, o.skill, 'spell') || hasSkillTag(src, o.skill, 'heal'));
  let armor = (magic ? e.mdef : e.armor) * (src ? 1 - armorPen(src) : 1);
  if (isBroken(e, o.time)) {
    const crushed = e.brkCrush && e.brkStacks >= e.brkMax;
    if (!magic) armor = crushed ? 0 : armor * Math.max(0, 1 - e.brkPer * e.brkStacks);
    if (crushed) amount = Math.max(1, Math.round(amount * (1 + ARMOR_BREAK.crushVuln)));
  }
  if (armor > 0 && !o.raw) amount = Math.max(1, Math.round((amount * ARMOR_K) / (ARMOR_K + armor)));
  // 凍結中再受到傷害（任何來源）：解凍，這一下 ×1.2
  let shattered = false;
  let shatterBonus = 0;
  if (e.frozenUntil > o.time && !o.raw) {
    const before = amount;
    // 碎冰倍率 1.2；凍結時的元素效果強度（弓箭手天賦）放大的是多出來的 0.2
    amount = Math.round(amount * (1 + (e.shatterBonus || E.shatterMult - 1)));
    shatterBonus = amount - before;
    if (e.stunUntil <= e.frozenUntil) e.stunUntil = o.time;
    e.frozenUntil = 0;
    e.freezeReadyAt = o.time + E.freezeImmune;
    shattered = true;
    ctx.events.push({ type: 'shatter', time: o.time, enemyId: e.id, x: e.x, y: e.y });
  }
  // 祖靈薩滿／咒幻師（2026-12-08）：月嚎破綻增傷、靈魂連結轉 40% 給薩滿、護盾先吸收
  let absorbed = 0;
  if (e.orcState || e.linkBy || e.shield || e.shield2) {
    const r = orcDamageHook(ctx, e, amount, o.time, (to, part) => damageEnemy(ctx, to, part, false, { time: o.time, sourceHeroId: o.sourceHeroId, skill: 'soulLink', raw: true }));
    if (r.rest <= 0 && r.absorbed <= 0) return;
    absorbed = r.absorbed;
    amount = r.rest;
  }
  // 結算統計：只算實際扣掉的生命（不含溢出）；碎裂多出來的那部分另外記在「冰原石・碎裂」
  if (src) {
    const eff = Math.min(amount, e.hp) + absorbed;
    const shatterEff = shatterBonus > 0 ? Math.round((eff * shatterBonus) / amount) : 0;
    addDealt(src, e, statSkillKey(o.skill), eff - shatterEff);
    if (shatterEff > 0) addDealt(src, e, 'shatter', shatterEff);
  }
  e.hp -= amount;
  ctx.events.push({
    type: 'damage', time: o.time, targetId: e.id, targetKind: 'enemy', amount: amount + absorbed, crit,
    x: e.x, y: e.y, sourceTeam: 'hero', skill: o.skill,
  });
  let stun = 0;
  if (o.knock) {
    const len = Math.hypot(o.knock.dx, o.knock.dy) || 1;
    const sp = o.knock.speed * (1 - e.knockResist);
    e.kvx += (o.knock.dx / len) * sp;
    e.kvy += (o.knock.dy / len) * sp;
  }
  if (o.stun) {
    stun = o.stun * (1 - e.stunResist);
    e.stunUntil = Math.max(e.stunUntil, o.time + stun);
  }
  if (o.knock || stun > 0) ctx.events.push({ type: 'knock', time: o.time, targetId: e.id, stun });
  // 控場命中 Boss：打斷魂靈復甦、獸－狂熱歸零、月嚎預警直接進破綻
  if (o.cc && (o.knock || stun > 0) && e.orcState) orcBossControlled(ctx, e, o.time);
  if (e.hp <= 0) {
    const burning = e.mburnStacks > 0 && e.mburnUntil > o.time;
    const broken = isBroken(e, o.time);
    killEnemy(ctx, e, o.sourceHeroId, o.time);
    if (burning) wildfire(ctx, e, o.time);
    if (src) elemBurst(ctx, src, e, o.time);
    if (broken) breakFormation(ctx, e, o.time);
    if (isMarked(e, o.time)) restLight(ctx, e, o.time);
    return;
  }
  if (!phys) return;
  // 索命箭期間元素效果被覆蓋（見 stoneEffectsOn）
  if (!stoneEffectsOn(src!, o.skill, o.time)) return;
  // 元素效果的強度與持續時間（弓箭手天賦：元素強化、頑強元素、元素蝕骨、元素延長；沒點＝×1）
  const pow = elemPowerMult(src!, e, o.skill);
  const dur = elemDurMult(src!);
  // 火原石：燃燒（不疊加，只刷新時間；每次傷害取最新施放者的攻擊力）
  if (src!.elemFire) applyStoneBurn(e, o.time, Math.max(1, Math.round(src!.atk * E.burnAtkRatio * pow)), E.burnDuration * dur, src!.id);
  // 冰原石：凍結（Boss 改成緩速）；剛被打碎的這一下不會馬上又凍住
  if (src!.elemIce && !shattered) applyStoneFreeze(ctx, e, o.time, dur, (E.shatterMult - 1) * pow);
}

/** 元素石燃燒（元素爆發擴散也用） */
function applyStoneBurn(e: Enemy, time: number, dmg: number, duration: number, by: EntityId): void {
  if (e.burnUntil <= time) e.burnNextAt = time + ELEMENT_STONE.burnTick;
  e.burnUntil = Math.max(e.burnUntil, time + duration);
  e.burnDmg = dmg;
  e.burnBy = by;
}

/** 元素石凍結（Boss 改成緩速）；dur＝持續時間倍率、shatter＝碎冰多出來的倍率 */
function applyStoneFreeze(ctx: Ctx, e: Enemy, time: number, dur: number, shatter: number): void {
  const E = ELEMENT_STONE;
  if (time < e.freezeReadyAt) return;
  if (e.boss) {
    e.slowUntil = time + E.bossSlowDuration * dur;
    e.freezeReadyAt = e.slowUntil;
    ctx.events.push({ type: 'freeze', time, enemyId: e.id, until: e.slowUntil, slow: true });
  } else {
    e.frozenUntil = time + E.freezeDuration * dur;
    e.freezeReadyAt = e.frozenUntil + E.freezeImmune;
    e.stunUntil = Math.max(e.stunUntil, e.frozenUntil);
    e.shatterBonus = shatter;
    ctx.events.push({ type: 'freeze', time, enemyId: e.id, until: e.frozenUntil, slow: false });
  }
}

/** 元素爆發（弓箭手普攻終極）：帶元素效果的敵人死亡時，把身上的元素效果擴散到周圍（看擊殺者的天賦） */
function elemBurst(ctx: Ctx, src: Hero, dead: Enemy, time: number): void {
  const base = elemBurstRadius(src);
  if (base <= 0) return;
  const burning = dead.burnUntil > time;
  const frozen = dead.frozenUntil > time || dead.slowUntil > time;
  if (!burning && !frozen) return;
  const r = base * areaMultFor(src, 'arrow');
  for (const e of ctx.s.enemies) {
    if (e.hp <= 0 || e === dead || e.camp?.returning) continue;
    if (Math.hypot(e.x - dead.x, e.y - dead.y) - e.radius > r) continue;
    if (burning) applyStoneBurn(e, time, dead.burnDmg, dead.burnUntil - time, dead.burnBy);
    if (frozen) applyStoneFreeze(ctx, e, time, elemDurMult(src), dead.shatterBonus || ELEMENT_STONE.shatterMult - 1);
  }
}

/**
 * 法師燃燒（2026-12-07 天賦）：和火原石燃燒分開、傷害疊加。重複命中刷新時間，有「燃燒疊層」時每次 +1 層。
 * 每層每秒傷害＝施放者攻擊力 × 10%（深度燃燒加成）；持續時間吃「長燃」。強化看施放者自己的天賦。
 */
export function applyMageBurn(src: Hero, e: Enemy, time: number): void {
  if (e.hp <= 0 || e.camp?.returning) return;
  const b = mageBurnStats(src);
  const active = e.mburnStacks > 0 && e.mburnUntil > time;
  if (!active) {
    e.mburnStacks = 1;
    e.mburnNextAt = time + MAGE_BURN.tick;
  } else e.mburnStacks = Math.min(b.maxStacks, e.mburnStacks + 1);
  e.mburnUntil = Math.max(active ? e.mburnUntil : 0, time + b.duration);
  e.mburnDmg = Math.max(1, Math.round(atkFor(src, 'mageBurn') * b.ratio));
  e.mburnBy = src.id;
}

/**
 * 破防（2026-12-07 騎士普攻天賦）：給敵人 +n 破防層數，重新計時。每層削減比例、上限、粉碎看這位騎士的天賦
 * （多位騎士時取最後施加者的數值）。沒點「破防」的騎士不會施加。
 */
export function applyArmorBreak(src: Hero, e: Enemy, n: number, time: number, force = false): void {
  if (e.hp <= 0 || e.camp?.returning || n <= 0) return;
  const b = armorBreakStats(src, force);
  if (!b) return;
  const active = isBroken(e, time);
  e.brkPer = b.per;
  e.brkMax = b.max;
  e.brkCrush = b.crush;
  e.brkBy = src.id;
  e.brkStacks = Math.min(b.max, (active ? e.brkStacks : 0) + n);
  e.brkUntil = time + b.duration;
}

/**
 * 聖痕（2026-12-07 祭司普攻天賦）：給敵人 +n 聖痕層數（toMax＝直接疊到上限），重新計時。
 * force：聖光烙印等其他路線給層數時，沒點「聖痕」也照基礎數值（每層 3%、上限 1 層）。
 */
export function applyHolyMark(src: Hero, e: Enemy, n: number, time: number, force = false, toMax = false): void {
  if (e.hp <= 0 || e.camp?.returning || (n <= 0 && !toMax)) return;
  const b = holyMarkStats(src, force);
  if (!b) return;
  const active = isMarked(e, time);
  e.hmPer = b.per;
  e.hmMax = b.max;
  e.hmBy = src.id;
  e.hmStacks = toMax ? b.max : Math.min(b.max, (active ? e.hmStacks : 0) + n);
  e.hmUntil = time + b.duration;
}

/** 安息之光：帶聖痕的敵人死亡時，治療周圍友方（法術攻擊 × 每級 10% × 聖痕層數） */
function restLight(ctx: Ctx, dead: Enemy, time: number): void {
  const src = findHero(ctx.s, dead.hmBy);
  const r = src ? holyBoltTalent(src).rest : 0;
  if (!src || r <= 0) return;
  const amt = atkFor(src, 'holyBolt') * r * dead.hmStacks;
  for (const o of ctx.s.heroes) {
    if (o.alive && Math.hypot(o.x - dead.x, o.y - dead.y) <= HOLY_TALENT.restRadius * areaMultFor(src, 'holyBolt')) healHero(ctx, src, 'restLight', o, amt, time);
  }
}

/** 祭司治療一位英雄（不超過生命上限），跳綠色數字；記到結算統計（收到的人＋祭司的治療輸出） */
export function healHero(ctx: Ctx, caster: Hero | undefined, skill: string, h: Hero, amount: number, time = ctx.s.time): void {
  if (!h.alive) return;
  // 祭司天賦：治療量（施放者）、受到的治療（目標）
  // 咒幻師「奉獻詛咒」：受到的治療 −50%
  const full = Math.round(amount * (caster ? casterHealMult(caster, h, skill) : 1) * healTakenMult(h) * curseHealMult(h, time));
  const amt = Math.min(h.maxHp - h.hp, full);
  if (caster) {
    const fx = mercyHealFx(caster);
    // 慈悲護盾：過量治療的一部分轉成護盾（最多目標生命上限 10%，4 秒）
    if (fx.shieldRatio > 0 && full > amt) {
      const cap = h.maxHp * MERCY_TALENT.shieldCap;
      const cur = time < h.shieldUntil ? h.shieldHp : 0;
      if (cur < cap) {
        h.shieldHp = Math.min(cap, cur + (full - amt) * fx.shieldRatio);
        h.shieldUntil = Math.max(h.shieldUntil, time + MERCY_TALENT.shieldDuration);
      }
    }
    // 不流血之誓：被治療的友方 3 秒內受到的傷害降低
    if (fx.oath) h.oathUntil = time + MERCY_TALENT.oathDuration;
    // 淨化：機率移除 1 個異常狀態（先暈眩、再流血）
    if (fx.purify > 0 && (h.stunUntil > time || h.bleedStacks > 0) && rollProc(ctx, caster, fx.purify)) {
      if (h.stunUntil > time) h.stunUntil = time;
      else h.bleedStacks = 0;
    }
  }
  if (amt <= 0) return; // 滿血不跳「+0」
  h.hp += amt;
  recordHeal(h, skill, amt);
  if (caster) recordHealDone(caster, skill, caster.id === h.id ? 'self' : 'ally', amt);
  ctx.events.push({ type: 'heal', time, heroId: h.id, amount: amt, source: 'priest' });
}

/** 破陣：破防中的敵人死亡時，周圍敵人 +1 破防層數（看施加破防的騎士的天賦） */
function breakFormation(ctx: Ctx, dead: Enemy, time: number): void {
  const src = findHero(ctx.s, dead.brkBy);
  const r = src ? slashTalent(src).formationR : 0;
  if (!src || r <= 0) return;
  for (const e of ctx.s.enemies) {
    if (e.hp <= 0 || e === dead) continue;
    if (Math.hypot(e.x - dead.x, e.y - dead.y) - e.radius > r) continue;
    applyArmorBreak(src, e, 1, time);
  }
}

/** 野火：燃燒中的敵人死亡時爆炸，傷害周圍並把燃燒傳過去（看最後點燃牠的人的天賦） */
function wildfire(ctx: Ctx, dead: Enemy, time: number): void {
  const src = findHero(ctx.s, dead.mburnBy);
  const lv = src ? wildfireLevel(src) : 0;
  if (!src || lv <= 0) return;
  const r = WILDFIRE.radius[lv - 1];
  ctx.events.push({ type: 'explode', time, x: dead.x, y: dead.y, kind: 'fireball', ownerId: src.id });
  for (const e of ctx.s.enemies) {
    if (e.hp <= 0 || e === dead) continue;
    if (Math.hypot(e.x - dead.x, e.y - dead.y) - e.radius > r) continue;
    const { amount, crit } = rollDamage(ctx, atkFor(src, 'wildfire'), WILDFIRE.dmg[lv - 1]);
    applyMageBurn(src, e, time);
    damageEnemy(ctx, e, amount, crit, { time, sourceHeroId: src.id, skill: 'wildfire' });
  }
}

/** 敵人站在「熾焰之心」火風暴裡的易傷比例 */
function stormVuln(ctx: Ctx, e: Enemy): number {
  let v = 0;
  for (const z of ctx.s.zones) {
    if (!z.vuln || z.vuln <= v || ctx.s.time >= z.endAt) continue;
    if (Math.hypot(z.x - e.x, z.y - e.y) - e.radius <= z.radius) v = z.vuln;
  }
  return v;
}

/** 記一筆輸出傷害（Boss 與一般敵人分開；野怪算一般敵人） */
function addDealt(h: Hero, e: Enemy, key: string, amount: number): void {
  if (amount <= 0) return;
  const t = e.boss ? h.stats.dmgBoss : h.stats.dmgEnemy;
  t[key] = (t[key] ?? 0) + amount;
}

/** 每 tick 更新敵人身上的狀態：燃燒跳傷害、緩速 */
export function updateEnemyStatus(ctx: Ctx): void {
  const now = ctx.s.time;
  for (const e of ctx.s.enemies) {
    if (e.hp <= 0) continue;
    e.speed = e.speedBase * (now < e.slowUntil ? ELEMENT_STONE.bossSlowMult : 1) * (now < e.zoneSlowUntil ? 1 - e.zoneSlow : 1)
      * (now < (e.frenzyUntil ?? 0) ? 1 + HEXER_BOSS.frenzyBonus : 1);
    if (e.burnUntil > 0 && now >= e.burnNextAt && e.burnNextAt <= e.burnUntil + DT / 2) {
      e.burnNextAt += ELEMENT_STONE.burnTick;
      damageEnemy(ctx, e, e.burnDmg, false, { time: now, sourceHeroId: e.burnBy, skill: 'burn' });
    }
    if (e.brkStacks > 0 && now > e.brkUntil) e.brkStacks = 0;
    if (e.hmStacks > 0 && now > e.hmUntil) e.hmStacks = 0;
    if (e.hp > 0 && e.mburnStacks > 0) {
      if (now > e.mburnUntil + DT / 2) e.mburnStacks = 0;
      else if (now >= e.mburnNextAt) {
        e.mburnNextAt += MAGE_BURN.tick;
        damageEnemy(ctx, e, e.mburnDmg * e.mburnStacks, false, { time: now, sourceHeroId: e.mburnBy, skill: 'mageBurn' });
      }
    }
  }
}

function killEnemy(ctx: Ctx, e: Enemy, killerId: EntityId, time: number): void {
  const def = ENEMIES[e.kind];
  // Boss 召喚物（幽魂狼、血魄圖騰）：沒有金錢、經驗、掉落，也不算擊殺數
  if (e.bossSummon) {
    ctx.events.push({ type: 'enemyDeath', time, enemyId: e.id, kind: e.kind, x: e.x, y: e.y, gold: 0, exp: 0, killerId });
    return;
  }
  orcOnEnemyKilled(ctx, e, time);
  // 野區的菁英不吃一般菁英的獎勵（照野怪自己的數值）
  // 野怪：每級獎勵 +10%
  const lvMult = e.camp ? 1 + CAMP.perLevelReward * (e.camp.level - 1) : 1;
  // 難度獎勵（2026-12-07）：EXP、金幣乘難度倍率（普通 1＝×1）
  const dd = ctx.s.diff;
  // Boss 波的 Boss（2026-12-08）：每隻照那一波的獎勵（waves.ts BOSS_WAVES_CH1）
  const br = e.bossReward;
  // 魂靈復甦復活的小兵（2026-12-08 使用者定）：再被殺不給金錢、經驗、掉落（擊殺數與擊殺觸發的天賦照算）
  const noReward = !!e.revived;
  const baseGold = noReward ? 0 : br ? br.gold : e.elite && !e.camp ? ELITE.gold : def.gold * lvMult;
  const exp = noReward ? 0 : Math.round((br ? br.exp : e.elite && !e.camp ? ELITE.exp : Math.round(def.exp * lvMult)) * dd.expMult);
  const killer = findHero(ctx.s, killerId);
  // 掉落金幣倍率（場外金幣決定）×難度
  const gold = Math.round(baseGold * (killer?.goldMult ?? 1) * dd.goldMult);
  if (killer) {
    killer.gold += gold;
    killer.goldEarned += gold;
    // 天賦「學院典籍」：經驗加成
    const gain = Math.round(exp * commonTalentStats(killer).expMult);
    killer.exp += gain;
    killer.stats.expEarned += gain;
    killer.kills += 1;
    // 弓箭手天賦：越戰越勇（藥效期間擊殺延長）
    braveFightOnKill(killer, time);
    pioneerOnKill(killer, time);
    checkLevelUp(ctx, killer);
    // 野怪：本場掉寶機率 +10%
    // 2026-12-05 使用者：只有菁英（中間那隻）和野豬王給掉寶增益，跟班不給
    if (e.camp && (e.elite || e.kind === 'boarKing')) {
      killer.lootBonus += CAMP.lootPerKill;
      ctx.events.push({ type: 'campLoot', time, heroId: killer.id, bonus: killer.lootBonus });
    }
  }
  scheduleCampRespawn(ctx, e);
  ctx.events.push({
    type: 'enemyDeath', time, enemyId: e.id, kind: e.kind, x: e.x, y: e.y,
    gold, exp, killerId,
  });
  // 簡易掉寶（2026-12-06）：放在死亡事件之後，畫面先播死亡再噴裝備
  if (killer && !noReward) rollLoot(ctx, e, killer, time);
}

/** 英雄受到的傷害種類（屬性點用，2026-12-07）：
 *  basic＝敵人的一般攻擊（普攻、投射物），可以被「閃避」；
 *  magic＝敵人的法術類型傷害，用魔法防禦代替護甲（目前沒有敵人有法術攻擊）；
 *  dot＝持續傷害（流血跳血），不能閃避也不能完全迴避（躲的是施加的那一下） */
export interface HeroHitOptions {
  basic?: boolean;
  magic?: boolean;
  dot?: boolean;
  /** 近戰攻擊者（騎士天賦「以牙還牙」反擊用） */
  attacker?: Enemy;
  /** 無視防禦、一律打滿（2026-12-07 地獄環境傷害）：不吃閃避／迴避、舉盾、減傷、護甲；無敵與護盾照常 */
  pure?: boolean;
}

/** from：傷害來源分類（結算的「自身承受傷害」用）。
 *  回傳 false＝被閃避／完全迴避（附帶效果如流血、暈眩也不會發生）；其他情況（含無敵、已倒地）回傳 true，維持原本行為 */
export function damageHero(ctx: Ctx, h: Hero, raw: number, time: number, skill: string, from: DamageFrom = 'enemy', o: HeroHitOptions = {}): boolean {
  if (!h.alive) return true;
  // 祭司絕招・神聖祝福：無敵期間不受任何傷害
  if (time < h.invulnUntil) return true;
  // 屬性點：完全迴避（幸運，所有傷害含 Boss 招式）→ 閃避（敏捷，只有一般攻擊）。
  // 機率是 0 時不擲骰子，0 點的戰鬥亂數序列和沒有屬性系統時一樣
  if (!o.dot && !o.pure) {
    if (h.evade > 0 && random(ctx.s) < h.evade) {
      ctx.events.push({ type: 'heroEvade', time, heroId: h.id, kind: 'evade' });
      return false;
    }
    if (o.basic && h.dodge > 0 && random(ctx.s) < h.dodge) {
      ctx.events.push({ type: 'heroEvade', time, heroId: h.id, kind: 'dodge' });
      return false;
    }
  }
  const guard = time < h.guardUntil ? 1 - h.guardReduce : 1;
  // 物理防禦＝護甲；法術傷害改用魔法防禦（公式比照護甲，暫定）
  const def = o.magic ? h.mdef : h.armor;
  // 騎士天賦的減傷（盾陣等），和舉盾減傷相乘
  const taken = knightTakenMult(h, time) * (1 - auraFor(ctx, h)) * priestTakenMult(h, time) * (1 - wingsFor(ctx, h, time));
  let amount = o.pure ? Math.max(1, Math.round(raw)) : Math.max(1, Math.round((raw * guard * taken * ARMOR_K) / (ARMOR_K + Math.max(0, def))));
  // 護盾（祭司天賦）：先扣護盾
  if (h.shieldHp > 0 && time < h.shieldUntil) {
    const ab = Math.min(h.shieldHp, amount);
    h.shieldHp -= ab;
    amount -= ab;
    if (amount <= 0) return true;
  }
  h.stats.taken[from] = (h.stats.taken[from] ?? 0) + Math.min(amount, Math.max(0, h.hp));
  h.hp -= amount;
  // 騎士天賦（舉盾中）：不動如山累積受到的傷害 30%；以牙還牙反擊近戰攻擊者（傷害＝護甲 × 比例）
  if (h.guardOn && time < h.guardUntil) {
    if (guardTalent(h).immovable) h.guardAbsorb += amount * GUARD_TALENT.immovableRatio;
    const rr = retaliateRatio(h);
    if (rr > 0 && o.attacker && o.attacker.hp > 0) {
      const r = rollDamage(ctx, h.armor, rr);
      damageEnemy(ctx, o.attacker, r.amount, r.crit, { time, sourceHeroId: h.id, skill: 'taunt' });
    }
  }
  ctx.events.push({
    type: 'damage', time, targetId: h.id, targetKind: 'hero', amount, crit: false,
    x: h.x, y: h.y, sourceTeam: 'enemy', skill, from,
  });
  // 不倒誓言：受到致命傷害時保留 1 點血量並無敵 2 秒（冷卻 90 秒）
  if (h.hp <= 0 && hasNeverFall(h) && time >= h.neverFallAt) {
    h.hp = 1;
    h.neverFallAt = time + OATH_TALENT.neverFallCd;
    h.invulnUntil = Math.max(h.invulnUntil, time + OATH_TALENT.neverFallInvuln);
    ctx.events.push({ type: 'trade', time, heroId: h.id, ok: true, message: '不倒誓言！' });
  }
  if (h.hp <= 0) {
    h.hp = 0;
    h.alive = false;
    h.moving = false;
    h.casting = null;
    h.respawnAt = time + heroRespawnSeconds(h.level);
    ctx.events.push({ type: 'heroDown', time, heroId: h.id, respawnAt: h.respawnAt });
  }
  return true;
}

/** 守護之翼（神聖祝福天賦）：被祝福的英雄周圍其他友方的減傷，多位取最高 */
function wingsFor(ctx: Ctx, h: Hero, time: number): number {
  let best = 0;
  for (const o of ctx.s.heroes) {
    if (o === h || !o.alive || time >= o.sancUntil || o.sancWings <= best) continue;
    if (Math.hypot(o.x - h.x, o.y - h.y) <= o.sancWingsR) best = o.sancWings;
  }
  return best;
}

/** 守護光環：附近（6 公尺內，暫定）英雄身上光環的減傷，含自己（2026-12-07 使用者選 B），多位取最高 */
function auraFor(ctx: Ctx, h: Hero): number {
  let best = 0;
  for (const o of ctx.s.heroes) {
    if (!o.alive) continue;
    const r = auraReduce(o);
    if (r > best && Math.hypot(o.x - h.x, o.y - h.y) <= OATH_TALENT.auraRadius) best = r;
  }
  return best;
}

/**
 * 英雄方機率型效果的共用判定（2026-12-07 使用者：幸運的「特殊效果觸發機率」也套用在天賦的機率效果）。
 * base＝原本的機率（0.03＝3%），實際機率＝procChance（base ×（1＋幸運加成），最高 100%）。
 * 機率是 0 時不擲骰子。天賦的機率效果接進戰鬥時一律用這個，例如：
 * - 法師「學者之道」靈感 inspiration：每級 3% 施放技能後冷卻立刻轉好
 * - 弓箭手翻滾射擊「連續翻滾」chainRoll：每級 10% 翻滾後重置冷卻
 * - 之後祭司天賦的機率效果
 */
export function rollProc(ctx: Ctx, h: Hero, base: number): boolean {
  if (base <= 0) return false;
  return random(ctx.s) < procChance(h, base);
}

/** 異常狀態持續時間（屬性點・異常抗性：體質＋智力，2026-12-07）：目前用在 Boss 跳砍暈眩、Boss 普攻流血 */
export function statusDuration(h: Hero, base: number): number {
  return base * (1 - h.statusResist);
}

export function damageStatue(ctx: Ctx, amount: number, time: number, skill: string): void {
  const st = ctx.s.statue;
  if (st.hp <= 0) return;
  st.hp = Math.max(0, st.hp - amount);
  ctx.events.push({
    type: 'damage', time, targetId: st.id, targetKind: 'statue', amount, crit: false,
    x: st.x, y: st.y, sourceTeam: 'enemy', skill,
  });
  if (st.hp <= 0 && ctx.s.wave.phase !== 'defeat' && ctx.s.wave.phase !== 'victory') {
    ctx.s.wave.phase = 'defeat';
    ctx.events.push({ type: 'defeat', time });
  }
}
