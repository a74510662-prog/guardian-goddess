// 天賦戰鬥效果（2026-12-07 起一棵一棵接）：查級數、各技能的增傷／暴擊、法師燃燒參數。
// 配點來源：Hero.talents（進關卡時由 systems/talents.ts effectiveTalents 算好，含借用格）。
// 規則層：不可 import three 或 DOM。數字標「暫定」的是草案沒寫、先由主 Claude 定的，實玩再調。
import type { Enemy, Hero } from '../types';
import { HEROES, skillLv } from '../data/heroes';

/** 某節點的級數（沒點＝0） */
export function tl(h: Pick<Hero, 'talents'> | null | undefined, tree: string, node: string): number {
  return h?.talents[tree]?.[node] ?? 0;
}

// ---------- 火焰法師・普攻「火球術」 ----------
const MAGE_BASIC = 'fireMage.basic';

/** 法師燃燒（天賦草案_火焰法師：持續 3 秒、每秒攻擊力 10%，重複命中刷新時間） */
export const MAGE_BURN = { duration: 3, tick: 1, atkRatio: 0.1 } as const;
/** 野火（暫定）：燃燒中的敵人死亡時爆炸，1～3 級半徑／傷害（攻擊力倍率），並把燃燒傳給範圍內的敵人 */
export const WILDFIRE = { radius: [1.6, 2.0, 2.4], dmg: [0.3, 0.45, 0.6] } as const;

/** 施放者身上的法師燃燒參數：每層每秒傷害倍率（攻擊力×）、持續秒數、層數上限 */
export function mageBurnStats(h: Pick<Hero, 'talents'>): { ratio: number; duration: number; maxStacks: number } {
  return {
    ratio: MAGE_BURN.atkRatio * (1 + 0.1 * tl(h, MAGE_BASIC, 'deepBurn')),
    duration: (MAGE_BURN.duration + 0.6 * tl(h, MAGE_BASIC, 'longBurn')) * durMult(h),
    maxStacks: 1 + tl(h, MAGE_BASIC, 'burnStack'),
  };
}

/** 火球命中會不會點燃（main＝主目標；濺射到的要「濺射點燃」） */
export function fireballIgnites(h: Pick<Hero, 'talents'>, main: boolean): boolean {
  if (tl(h, MAGE_BASIC, 'ignite') <= 0) return false;
  return main || tl(h, MAGE_BASIC, 'splashIgnite') > 0;
}

/** 火球濺射範圍倍率（爆裂：每級 +10%） */
export function fireballSplashMult(h: Pick<Hero, 'talents'>): number {
  return 1 + 0.1 * tl(h, MAGE_BASIC, 'burst');
}

/** 連珠火球：這一發要多射幾顆（每第 3 發，每級 +1 顆）；會推進計數器 */
export function chainBallExtra(h: Pick<Hero, 'talents' | 'talentCount'>): number {
  const lv = tl(h, MAGE_BASIC, 'chainBall');
  if (lv <= 0) return 0;
  const n = (h.talentCount.fireball = (h.talentCount.fireball ?? 0) + 1);
  return n % 3 === 0 ? lv : 0;
}

// ---------- 火焰法師・技能 1「火焰箭」 ----------
const MAGE_ARROW = 'fireMage.skill1';

/** 火焰箭天賦數值（草案；標「暫定」的是草案沒寫的） */
export const FIRE_ARROW_TALENT = {
  /** 爆裂：小圈傷害＝該支的 30%，每級半徑 +0.3 */
  burstRatio: 0.3, burstPerLv: 0.3,
  /** 流星：沒點爆裂時的基礎半徑 */
  meteorRadius: 1.2,
  /** 震波：爆裂小圈的擊退初速（暫定）、每級僵直 */
  shockKnock: 3, shockStunPerLv: 0.1,
  /** 焦土：每級持續 +0.5 秒；半徑＝爆裂半徑，沒有爆裂時 1.0（暫定）；每 0.5 秒點燃一次範圍內敵人（暫定） */
  scorchPerLv: 0.5, scorchRadius: 1.0, scorchTick: 0.5,
  /** 第二輪：1 秒後再落一輪，傷害 50% */
  secondDelay: 1, secondMult: 0.5,
} as const;

/** 多重火箭：多幾支 */
export function fireArrowExtra(h: Pick<Hero, 'talents'>): number {
  return tl(h, MAGE_ARROW, 'multiArrow');
}
/** 流星（0＝沒點） */
export function fireArrowMeteor(h: Pick<Hero, 'talents'>): number {
  return tl(h, MAGE_ARROW, 'meteor');
}
/** 爆裂小圈半徑（還沒乘裝備範圍；0＝沒有） */
export function fireArrowBurstRadius(h: Pick<Hero, 'talents'>): number {
  const r = FIRE_ARROW_TALENT.burstPerLv * tl(h, MAGE_ARROW, 'burst');
  return fireArrowMeteor(h) > 0 ? Math.max(r, FIRE_ARROW_TALENT.meteorRadius) : r;
}
/** 震波：爆裂小圈的僵直秒數（0＝沒點） */
export function fireArrowShockStun(h: Pick<Hero, 'talents'>): number {
  return FIRE_ARROW_TALENT.shockStunPerLv * tl(h, MAGE_ARROW, 'shock');
}
/** 焦土持續秒數（0＝沒點） */
export function fireArrowScorch(h: Pick<Hero, 'talents'>): number {
  return FIRE_ARROW_TALENT.scorchPerLv * tl(h, MAGE_ARROW, 'scorch') * durMult(h);
}
/** 第二輪 */
export function fireArrowSecondVolley(h: Pick<Hero, 'talents'>): boolean {
  return tl(h, MAGE_ARROW, 'secondVolley') > 0;
}

// ---------- 火焰法師・技能 2「火風暴」 ----------
const MAGE_STORM = 'fireMage.skill2';

/** 火風暴天賦數值（草案） */
export const FIRE_STORM_TALENT = {
  durationPerLv: 0.4,
  radiusPerLv: 0.08,
  vulnPerLv: 0.05,
  /** 炎獄漩渦：吸力（原本 1.6 的 50／75／100%）、緩速 */
  pull: [0.8, 1.2, 1.6], slow: [0.15, 0.22, 0.3],
  /** 火焰龍捲：每級每秒半徑 +4% */
  growthPerLv: 0.04,
} as const;

/** 火風暴生成時要帶的天賦參數 */
export function fireStormTalent(h: Pick<Hero, 'talents'>): {
  extraDuration: number; radiusMult: number; extraCount: number; growth: number; pull: number; slow: number; kindle: boolean; vuln: number;
} {
  const T = FIRE_STORM_TALENT;
  const inferno = tl(h, MAGE_STORM, 'infernoVortex');
  return {
    // 長燃旋風；元素共振整段持續 ×（呼叫端用 durMult）
    extraDuration: T.durationPerLv * tl(h, MAGE_STORM, 'longStorm'),
    radiusMult: 1 + T.radiusPerLv * tl(h, MAGE_STORM, 'expand'),
    extraCount: tl(h, MAGE_STORM, 'twinStorm'),
    growth: T.growthPerLv * tl(h, MAGE_STORM, 'tornado'),
    pull: inferno > 0 ? T.pull[inferno - 1] : 0,
    slow: inferno > 0 ? T.slow[inferno - 1] : 0,
    kindle: tl(h, MAGE_STORM, 'kindle') > 0,
    vuln: T.vulnPerLv * tl(h, MAGE_STORM, 'blazeHeart'),
  };
}

// ---------- 火焰法師・技能 3「烈焰新星」 ----------
const MAGE_NOVA = 'fireMage.skill3';

/** 烈焰新星天賦數值（草案；標「暫定」的是草案沒寫的） */
export const FIRE_NOVA_TALENT = {
  spreadPerLv: 0.2,
  /** 二段爆發：0.6 秒後再爆，傷害 30／40／50%；三連爆再隔 0.6 秒，傷害同第二波（暫定） */
  waveGap: 0.6, echoMult: [0.3, 0.4, 0.5],
  ripplePerLv: 0.05,
  /** 衝擊波：被擊退的敵人「撞到」＝擊退方向前方這個距離內有別隻（暫定的簡化判定） */
  shockPerLv: 0.3, shockReach: 1.5,
  /** 餘震：最後一波後 2 秒內平均震出，每次攻擊力 ×0.3、半徑＝新星的 60%（暫定）、擊退初速（暫定） */
  aftershockWindow: 2, aftershockMult: 0.3, aftershockRadius: 0.6, aftershockKnock: 4,
} as const;

export function fireNovaTalent(h: Pick<Hero, 'talents'>): {
  extraRadius: number; waves: number; echoMult: number; ripple: number; shock: number; aftershocks: number; ignite: boolean;
} {
  const T = FIRE_NOVA_TALENT;
  const second = tl(h, MAGE_NOVA, 'secondBurst');
  return {
    extraRadius: T.spreadPerLv * tl(h, MAGE_NOVA, 'spread'),
    waves: 1 + (second > 0 ? 1 : 0) + (second > 0 && tl(h, MAGE_NOVA, 'tripleBurst') > 0 ? 1 : 0),
    echoMult: second > 0 ? T.echoMult[second - 1] : 0,
    ripple: T.ripplePerLv * tl(h, MAGE_NOVA, 'ripple'),
    shock: T.shockPerLv * tl(h, MAGE_NOVA, 'shockwave'),
    aftershocks: tl(h, MAGE_NOVA, 'aftershock'),
    ignite: tl(h, MAGE_NOVA, 'ringOfFire') > 0,
  };
}

// ---------- 火焰法師・絕招「火鳳凰」 ----------
const MAGE_PHOENIX = 'fireMage.ult';

/** 火鳳凰天賦（草案）：鳳凰生命、蛋生命、吐息傷害、持續、孵化、受傷減免、浴火爆炸、焚燒吐息、雙鳳、第四道 */
export function phoenixTalent(h: Pick<Hero, 'talents'> | undefined): {
  hpMult: number; eggHpRatioAdd: number; breathMult: number; extraDuration: number; hatchCut: number;
  takenMult: number; blastRadiusAdd: number; blastMult: number; burnBreath: boolean; extraCount: number; extraBreaths: number;
} {
  const lv = (n: string) => (h ? tl(h, MAGE_PHOENIX, n) : 0);
  return {
    hpMult: 1 + 0.1 * lv('bloodline'),
    eggHpRatioAdd: 0.1 * lv('undyingEgg'),
    breathMult: 1 + 0.03 * lv('flameBreath'),
    extraDuration: lv('longevity'),
    hatchCut: 0.5 * lv('quickHatch'),
    takenMult: 1 - 0.1 * lv('blazeFeather'),
    blastRadiusAdd: 0.2 * lv('rebirthBlast'),
    blastMult: 1 + 0.15 * lv('rebirthBlast'),
    burnBreath: lv('burnBreath') > 0,
    extraCount: lv('twinPhoenix'),
    extraBreaths: lv('fourthBreath'),
  };
}

// ---------- 火焰法師・共用「學者之道」（可借用：其他職業戴在借用格也生效） ----------
const SCHOLAR = 'fireMage.common';

/** 共用路線給的全身數值（recomputeStats 每次重算時加上去） */
export function commonTalentStats(h: Pick<Hero, 'talents' | 'attrs'>): {
  expMult: number; fireDmg: number; cdr: number; crit: number; spellDmg: number; skillLv: number; area: number;
} {
  return {
    expMult: 1 + 0.02 * tl(h, SCHOLAR, 'tome'),
    fireDmg: 0.03 * tl(h, SCHOLAR, 'fireAffinity'),
    cdr: 0.02 * tl(h, SCHOLAR, 'meditate'),
    crit: 0.015 * tl(h, SCHOLAR, 'insight'),
    // 睿智之思：智力每 10 點，法術傷害每級 +1%
    spellDmg: Math.floor((h.attrs.int ?? 0) / 10) * 0.01 * tl(h, SCHOLAR, 'inspiration'),
    skillLv: tl(h, SCHOLAR, 'erudite'),
    area: 0.04 * tl(h, SCHOLAR, 'attune'),
  };
}

/** 弱點解析：無視敵人護甲的比例（草案寫「抗性」，敵人目前只有護甲 → 先當護甲穿透，暫定） */
export function armorPen(h: Pick<Hero, 'talents'>): number {
  return 0.07 * tl(h, SCHOLAR, 'weakness');
}

/** 元素共振：所有技能持續時間倍率 */
export function durMult(h: Pick<Hero, 'talents'> | undefined): number {
  return 1 + 0.04 * (h ? tl(h, SCHOLAR, 'resonance') : 0);
}

// ---------- 共用：各技能的增傷／暴擊（damageEnemy 每次命中呼叫） ----------

/** 敵人是否燃燒中（法師燃燒或火原石燃燒都算） */
export function isBurning(e: Enemy, time: number): boolean {
  return (e.mburnStacks > 0 && e.mburnUntil > time) || e.burnUntil > time;
}

/** 天賦增傷（加在技能傷害加成上，0.1＝+10%） */
export function talentDmgBonus(h: Hero, skill: string, e: Enemy, time: number): number {
  return anySkillDmg(h, e, time) + skillDmgBonusOf(h, skill, e, time);
}

function skillDmgBonusOf(h: Hero, skill: string, e: Enemy, time: number): number {
  switch (skill) {
    case 'fireball': return 0.03 * tl(h, MAGE_BASIC, 'searing');
    case 'fireArrow':
      return 0.03 * tl(h, MAGE_ARROW, 'hotTip') + 0.2 * tl(h, MAGE_ARROW, 'meteor')
        + (isBurning(e, time) ? 0.04 * tl(h, MAGE_ARROW, 'chaseBurn') : 0);
    case 'fireNova':
      return 0.03 * tl(h, MAGE_NOVA, 'blast') + (isBurning(e, time) ? 0.06 * tl(h, MAGE_NOVA, 'detonate') : 0);
    case 'slash': return 0.03 * tl(h, KNIGHT_BASIC, 'holyEdge');
    case 'arrow': return arrowDmgBonus(h, e, time);
    case 'smite': return smiteDmgBonus(h);
    // 淨光：神聖共鳴（智力每 10 點）、審判之光（+40%/級）
    case 'holyBeam': return BEAM_TALENT.resonancePerLv * tl(h, PRIEST_BEAM, 'holyResonance') * int10(h) + BEAM_TALENT.judgePerLv * tl(h, PRIEST_BEAM, 'judgeLight');
    // 聖光之力、神聖智慧
    case 'holyBolt': return HOLY_TALENT.powerPerLv * tl(h, PRIEST_BASIC, 'lightPower') + HOLY_TALENT.wisdomPerLv * tl(h, PRIEST_BASIC, 'holyWisdom') * int10(h);
    case 'tumble': return ROLL_TALENT.precisePerLv * tl(h, ARCHER_ROLL, 'preciseVolley');
    // 旋鋒、鋼鐵旋風（犧牲護甲 1% 換旋風傷害 1%）、凝聚旋斬
    case 'whirlwind':
      return WHIRL_TALENT.edgePerLv * tl(h, KNIGHT_WHIRL, 'whirlEdge') + WHIRL_TALENT.steelPerLv * tl(h, KNIGHT_WHIRL, 'steelWhirl')
        + WHIRL_TALENT.focusDmgPerLv * tl(h, KNIGHT_WHIRL, 'focusSpin');
    case 'fireStorm':
      return 0.03 * tl(h, MAGE_STORM, 'stormPower') + (isBurning(e, time) ? 0.04 * tl(h, MAGE_STORM, 'flameVortex') : 0);
    default: return 0;
  }
}

/** 天賦暴擊率（加在詞條暴擊率上） */
export function talentCritBonus(h: Hero, skill: string, e: Enemy, time = Infinity): number {
  return anySkillCrit(h, e, time) + skillCrit(h, skill, e, time);
}

function skillCrit(h: Hero, skill: string, e: Enemy, time: number): number {
  switch (skill) {
    case 'slash': return isBroken(e, time) ? 0.02 * tl(h, KNIGHT_BASIC, 'seeThrough') : 0;
    case 'fireball': return 0.02 * tl(h, MAGE_BASIC, 'sharpFlame');
    case 'shieldThrow': return 0.02 * tl(h, KNIGHT_THROW, 'heavyShield');
    case 'fireArrow': return 0.02 * tl(h, MAGE_ARROW, 'precise');
    case 'fireStorm': return 0.02 * tl(h, MAGE_STORM, 'scorchWind');
    case 'fireNova': return 0.02 * tl(h, MAGE_NOVA, 'searPain');
    default: return 0;
  }
}

/** 天賦暴擊傷害（加在暴擊倍率上：0.5＝×1.5 變 ×2.0） */
export function talentCritDmgBonus(h: Hero, skill: string, e?: Enemy, time = 0): number {
  // 精煉詠唱（學者之道）、神射之心（鷹眼）、藥水狂熱樹、翻滾射擊樹
  const all = 0.1 * tl(h, SCHOLAR, 'refined') + anySkillCritDmg(h) + brewCritDmg(h, time) + rollCritDmg(h, skill, e, time);
  switch (skill) {
    case 'fireArrow': return all + 0.15 * tl(h, MAGE_ARROW, 'deadlyFlame');
    default: return all;
  }
}

/** 野火等級（燃燒中敵人死亡時爆炸） */
export function wildfireLevel(h: Pick<Hero, 'talents'>): number {
  return tl(h, MAGE_BASIC, 'wildfire');
}

// ---------- 騎士團長・普攻「聖劍橫斬」：破防 ----------
const KNIGHT_BASIC = 'knightLeon.basic';

/** 破防（天賦草案_騎士團長）：每層護甲 −8%（碎甲每級 +1%）、持續 4 秒；破陣半徑 2＋0.5/級；粉碎易傷 15% */
export const ARMOR_BREAK = {
  duration: 4, perStack: 0.08, shatterPerLv: 0.01,
  heavyDmgPerLv: 0.15, crushVuln: 0.15,
  formationRadius: 2, formationPerLv: 0.5,
} as const;

/** 騎士身上的破防參數（沒點「破防」＝null） */
export function armorBreakStats(h: Pick<Hero, 'talents'>, force = false): { per: number; max: number; crush: boolean; duration: number } | null {
  // force：破防旋斬等其他路線給層數時，沒點普攻「破防」也照基礎數值（每層 8%、上限 1 層）
  if (!force && tl(h, KNIGHT_BASIC, 'armorBreak') <= 0) return null;
  return {
    per: ARMOR_BREAK.perStack + ARMOR_BREAK.shatterPerLv * tl(h, KNIGHT_BASIC, 'shatter'),
    max: 1 + tl(h, KNIGHT_BASIC, 'breakStack'),
    crush: tl(h, KNIGHT_BASIC, 'crush') > 0,
    duration: ARMOR_BREAK.duration * durMult(h),
  };
}

/** 敵人是否破防中 */
export function isBroken(e: Enemy, time: number): boolean {
  return e.brkStacks > 0 && e.brkUntil > time;
}

/** 普攻天賦：重擊傷害倍率、重擊給幾層、攻速加成、破陣半徑（0＝沒點） */
export function slashTalent(h: Pick<Hero, 'talents'>): { heavyMult: number; heavyStacks: number; atkSpeed: number; extraTargets: number; formationR: number } {
  const hb = tl(h, KNIGHT_BASIC, 'heavyBlow');
  const bf = tl(h, KNIGHT_BASIC, 'breakFormation');
  return {
    heavyMult: 1 + ARMOR_BREAK.heavyDmgPerLv * hb,
    heavyStacks: hb > 0 ? 2 : 1,
    atkSpeed: 0.03 * tl(h, KNIGHT_BASIC, 'swordMomentum'),
    extraTargets: tl(h, KNIGHT_BASIC, 'sweep'),
    formationR: bf > 0 ? ARMOR_BREAK.formationRadius + ARMOR_BREAK.formationPerLv * bf : 0,
  };
}

// ---------- 騎士團長・技能 1「堅守之盾」 ----------
const KNIGHT_GUARD = 'knightLeon.skill1';

/** 堅守之盾天賦數值（草案；標「暫定」的是草案沒寫的） */
export const GUARD_TALENT = {
  reducePerLv: 0.02, reduceCap: 0.7, durationPerLv: 0.3, roarPerLv: 1,
  ironWallPerLv: 0.08, retaliatePerLv: 0.4, toughHeartPerLv: 0.004,
  quakeRadius: 3, quakePerLv: 0.02, immovableRatio: 0.3, immovableRadius: 3, wrathPerLv: 0.03,
} as const;

/** 舉盾時要用的天賦參數 */
export function guardTalent(h: Pick<Hero, 'talents'>): {
  taunt: boolean; reduceAdd: number; extraDuration: number; roar: number; quake: number; immovable: boolean; wrath: number;
} {
  const T = GUARD_TALENT;
  return {
    taunt: tl(h, KNIGHT_GUARD, 'taunt') > 0,
    reduceAdd: T.reducePerLv * tl(h, KNIGHT_GUARD, 'shieldGuard'),
    extraDuration: T.durationPerLv * tl(h, KNIGHT_GUARD, 'enduring'),
    roar: T.roarPerLv * tl(h, KNIGHT_GUARD, 'roar'),
    quake: T.quakePerLv * tl(h, KNIGHT_GUARD, 'shieldQuake'),
    immovable: tl(h, KNIGHT_GUARD, 'immovable') > 0,
    wrath: T.wrathPerLv * tl(h, KNIGHT_GUARD, 'guardianWrath'),
  };
}

/** 以牙還牙：反擊傷害＝護甲 ×（0.4×級數）；0＝沒點 */
export function retaliateRatio(h: Pick<Hero, 'talents'>): number {
  return GUARD_TALENT.retaliatePerLv * tl(h, KNIGHT_GUARD, 'retaliate');
}

/** 騎士天賦的護甲倍率（recomputeStats 每 tick 套用）：鐵壁（舉盾中） */
export function knightArmorMult(h: Pick<Hero, 'talents' | 'guardUntil' | 'echoUntil' | 'spinUntil'>, now: number): number {
  let m = 1;
  // 鋼鐵旋風：旋轉中犧牲護甲（每級 10%）
  if (now < h.spinUntil) m -= WHIRL_TALENT.steelPerLv * tl(h, KNIGHT_WHIRL, 'steelWhirl');
  if (now < h.guardUntil) m += GUARD_TALENT.ironWallPerLv * tl(h, KNIGHT_GUARD, 'ironWall');
  // 鐵壁迴響（飛盾回到手上後 4 秒）
  if (now < h.echoUntil) m += THROW_TALENT.echoPerLv * tl(h, KNIGHT_THROW, 'wallEcho');
  return m;
}

/** 騎士天賦的額外生命恢復（每秒，絕對值）：堅韌之心（舉盾中） */
export function knightRegenAdd(h: Pick<Hero, 'talents' | 'guardUntil' | 'maxHp'>, now: number): number {
  let r = 0;
  if (now < h.guardUntil) r += h.maxHp * GUARD_TALENT.toughHeartPerLv * tl(h, KNIGHT_GUARD, 'toughHeart');
  return r;
}

// ---------- 騎士團長・技能 2「飛盾投擲」（增傷一律看護甲） ----------
const KNIGHT_THROW = 'knightLeon.skill2';

/** 飛盾天賦數值（草案；震盪的擊退初速 4、僵直 0.5 秒＝原本體效果；彈射找目標範圍是暫定） */
export const THROW_TALENT = {
  concussKnock: 4, concussStun: 0.5, stunPerLv: 0.2,
  rimPerLv: 0.1, weightPerLv: 0.3, smashPerLv: 0.02,
  soulPer10: 0.05, soulCap: 2, ricochetRange: 8, echoPerLv: 0.03, echoDuration: 4,
} as const;

export function shieldThrowTalent(h: Pick<Hero, 'talents' | 'armor'>): {
  knock: number; stun: number; extraShields: number; armorRatio: number; smash: number; widthMult: number; ricochet: number; echo: number;
} {
  const T = THROW_TALENT;
  const concuss = tl(h, KNIGHT_THROW, 'concuss') > 0;
  return {
    knock: concuss ? T.concussKnock : 0,
    stun: concuss ? T.concussStun + T.stunPerLv * tl(h, KNIGHT_THROW, 'stun') : 0,
    extraShields: tl(h, KNIGHT_THROW, 'multiShield'),
    // 精鋼盾緣＋鋼鐵重量：每次命中加護甲 × 比例
    armorRatio: T.rimPerLv * tl(h, KNIGHT_THROW, 'steelRim') + T.weightPerLv * tl(h, KNIGHT_THROW, 'steelWeight'),
    smash: T.smashPerLv * tl(h, KNIGHT_THROW, 'armorSmash'),
    widthMult: tl(h, KNIGHT_THROW, 'shieldSoul') > 0 ? Math.min(T.soulCap, 1 + T.soulPer10 * Math.floor(Math.max(0, h.armor) / 10)) : 1,
    ricochet: tl(h, KNIGHT_THROW, 'ricochet'),
    echo: T.echoPerLv * tl(h, KNIGHT_THROW, 'wallEcho'),
  };
}

// ---------- 騎士團長・技能 3「盾牌衝鋒」（轉換看生命上限） ----------
const KNIGHT_CHARGE = 'knightLeon.skill3';

/** 衝鋒天賦數值（草案；衝撞擊退初速 9＝原本體效果） */
export const CHARGE_TALENT = {
  ramKnock: 9, rushPerLv: 0.005, quakePerLv: 0.08, landStun: [0.7, 1.4, 2], gallopPerLv: 0.04,
  giantPerLv: 0.02, landingPerLv: 0.03, aftershockDelay: 0.5, aftershockMult: 0.5,
  mountainPer500: 0.1, mountainCap: 2, formationPerLv: 0.06, formationDuration: 3,
} as const;

export function chargeTalent(h: Pick<Hero, 'talents' | 'maxHp'>): {
  pathKnock: number; landStun: number; cdMult: number; pathFlat: number; impactFlat: number; radiusMult: number; aftershocks: number; formation: number;
} {
  const T = CHARGE_TALENT;
  const ls = tl(h, KNIGHT_CHARGE, 'landStun');
  const rush = T.rushPerLv * tl(h, KNIGHT_CHARGE, 'rush');
  const mountain = tl(h, KNIGHT_CHARGE, 'mountainFall') > 0 ? Math.min(T.mountainCap, 1 + T.mountainPer500 * Math.floor(h.maxHp / 500)) : 1;
  return {
    pathKnock: tl(h, KNIGHT_CHARGE, 'ram') > 0 ? T.ramKnock : 0,
    landStun: ls > 0 ? T.landStun[ls - 1] : 0,
    cdMult: 1 - T.gallopPerLv * tl(h, KNIGHT_CHARGE, 'gallop'),
    pathFlat: h.maxHp * (rush + T.giantPerLv * tl(h, KNIGHT_CHARGE, 'giantRam')),
    impactFlat: h.maxHp * (rush + T.landingPerLv * tl(h, KNIGHT_CHARGE, 'heavyLanding')),
    radiusMult: (1 + T.quakePerLv * tl(h, KNIGHT_CHARGE, 'quake')) * mountain,
    aftershocks: tl(h, KNIGHT_CHARGE, 'aftershock'),
    formation: T.formationPerLv * tl(h, KNIGHT_CHARGE, 'shieldFormation'),
  };
}

/** 騎士天賦：受到的傷害倍率（damageHero 用）。盾陣（衝鋒落地後 3 秒） */
export function knightTakenMult(h: Pick<Hero, 'talents' | 'formationUntil' | 'spinUntil' | 'hp' | 'maxHp'>, time: number): number {
  let m = 1;
  // 騎士之誓：堅毅（一直有）、堅忍不拔（血量低於生命上限 30%）
  m *= 1 - OATH_TALENT.takenPerLv * tl(h, OATH, 'steadfast');
  if (h.hp < h.maxHp * OATH_TALENT.perseverBelow) m *= 1 - OATH_TALENT.perseverPerLv * tl(h, OATH, 'perseverance');
  if (whirlUnstoppable(h, time)) m *= 1 - WHIRL_TALENT.undyingTaken;
  if (time < h.formationUntil) m *= 1 - CHARGE_TALENT.formationPerLv * tl(h, KNIGHT_CHARGE, 'shieldFormation');
  return m;
}

// ---------- 騎士團長・絕招「旋風迴旋斬」 ----------
const KNIGHT_WHIRL = 'knightLeon.ult';

/** 旋風天賦數值（草案；終結劍氣每道間隔 0.3 秒是暫定） */
export const WHIRL_TALENT = {
  edgePerLv: 0.04, spinPerLv: 0.3, hurricanePerLv: 0.06, quickPerLv: 0.04,
  steelPerLv: 0.1, fleshPerLv: 0.004, focusRadiusPerLv: 0.1, focusDmgPerLv: 0.15,
  undyingTaken: 0.3, waveRadius: 5, waveMult: 2, waveGap: 0.3,
} as const;

export function whirlTalent(h: Pick<Hero, 'talents' | 'maxHp'>): {
  extraDuration: number; radiusMult: number; breakEvery: number; cdMult: number; flat: number; waves: number;
} {
  const T = WHIRL_TALENT;
  const bs = tl(h, KNIGHT_WHIRL, 'breakSpin');
  return {
    extraDuration: T.spinPerLv * tl(h, KNIGHT_WHIRL, 'longSpin'),
    // 颶風加大、凝聚旋斬縮小
    radiusMult: Math.max(0.1, 1 + T.hurricanePerLv * tl(h, KNIGHT_WHIRL, 'hurricane') - T.focusRadiusPerLv * tl(h, KNIGHT_WHIRL, 'focusSpin')),
    // 破防旋斬：1 級每 3 下、2 級每 2 下、3 級每下（0＝沒點）
    breakEvery: bs > 0 ? 4 - bs : 0,
    cdMult: 1 - T.quickPerLv * tl(h, KNIGHT_WHIRL, 'quickSpin'),
    flat: h.maxHp * T.fleshPerLv * tl(h, KNIGHT_WHIRL, 'fleshWhirl'),
    waves: tl(h, KNIGHT_WHIRL, 'finalWave'),
  };
}

/** 不滅旋風：旋轉中霸體（不會被暈眩、拉動） */
export function whirlUnstoppable(h: Pick<Hero, 'talents' | 'spinUntil'>, time: number): boolean {
  return time < h.spinUntil && tl(h, KNIGHT_WHIRL, 'undyingWhirl') > 0;
}

// ---------- 騎士團長・共用「騎士之誓」（可借用：其他職業戴在借用格也生效） ----------
const OATH = 'knightLeon.common';

/** 騎士之誓數值（草案；守護光環範圍 6 公尺是暫定） */
export const OATH_TALENT = {
  hpPerLv: 0.04, takenPerLv: 0.02, regenPerLv: 0.002, armorPerLv: 0.06, wallPerLv: 0.06,
  springBelow: 0.35, springPerLv: 0.3, perseverBelow: 0.3, perseverPerLv: 0.03, carePerLv: 0.08,
  neverFallInvuln: 2, neverFallCd: 90, auraPerLv: 0.03, auraRadius: 6,
} as const;

/** 騎士之誓給的全身數值（recomputeStats 用）：生命上限倍率、護甲倍率、額外生命恢復比例（×生命上限） */
export function oathStats(h: Pick<Hero, 'talents'>): { hpMult: number; armorMult: number; regenRatio: number } {
  const T = OATH_TALENT;
  return {
    hpMult: 1 + T.hpPerLv * tl(h, OATH, 'ironBody'),
    armorMult: 1 + T.armorPerLv * tl(h, OATH, 'heavyArmor'),
    regenRatio: T.regenPerLv * tl(h, OATH, 'unyielding'),
  };
}

/** 生命湧泉：血量（HP）低於生命上限 35% 時生命恢復倍率 */
export function lifeSpringMult(h: Pick<Hero, 'talents' | 'hp' | 'maxHp'>): number {
  if (h.hp >= h.maxHp * OATH_TALENT.springBelow) return 1;
  return 1 + OATH_TALENT.springPerLv * tl(h, OATH, 'lifeSpring');
}

/** 盾牆：所有減傷效果（堅守之盾、盾陣）的持續時間倍率 */
export function shieldWallMult(h: Pick<Hero, 'talents'>): number {
  return 1 + OATH_TALENT.wallPerLv * tl(h, OATH, 'shieldWall');
}

/** 戰地療護：受到的治療倍率（祭司、溫泉） */
export function healTakenMult(h: Pick<Hero, 'talents'>): number {
  // 戰地療護（騎士之誓）＋慈愛之手（慈悲之道）
  return 1 + OATH_TALENT.carePerLv * tl(h, OATH, 'fieldCare') + lovingTaken(h);
}

/** 不倒誓言有沒有點 */
export function hasNeverFall(h: Pick<Hero, 'talents'>): boolean {
  return tl(h, OATH, 'neverFall') > 0;
}

/** 守護光環：這位英雄給附近隊友的減傷比例 */
export function auraReduce(h: Pick<Hero, 'talents'>): number {
  return OATH_TALENT.auraPerLv * tl(h, OATH, 'guardAura');
}

// ---------- 弓箭手・普攻「元素箭矢」：元素效果（元素石帶給敵人的狀態）的強度與持續時間 ----------
const ARCHER_BASIC = 'archer.basic';
const ARCHER_ULT = 'archer.ult';

/** 元素箭矢天賦數值（草案）。元素穿透：敵人還沒有元素抗性（之後跟地圖難度一起做），目前沒有效果 */
export const ELEM_TALENT = {
  powerPerLv: 0.06, infusePerLv: 0.1, forgedPerLv: 0.03, extendPerLv: 0.08, piercePerLv: 0.04,
  markPerLv: 0.04, multiPerLv: 0.05, assaultPerLv: 0.06, burstRadius: 2, bossPowerPerLv: 0.1,
} as const;

/** 敵人身上有幾種元素效果（元素石的燃燒、凍結／Boss 緩速；之後的中毒、感電加在這裡） */
export function elemEffectCount(e: Enemy, time: number): number {
  return (e.burnUntil > time ? 1 : 0) + (e.frozenUntil > time || e.slowUntil > time ? 1 : 0);
}

/** 這一下觸發的元素效果強度倍率：元素強化、頑強元素（對 Boss）、元素蝕骨（索命箭追蹤命中） */
export function elemPowerMult(h: Pick<Hero, 'talents'>, e: Enemy, skill: string): number {
  return 1 + ELEM_TALENT.powerPerLv * tl(h, ARCHER_BASIC, 'elemPower')
    + (e.boss ? ELEM_TALENT.bossPowerPerLv * tl(h, ARCHER_BASIC, 'stubbornElem') : 0)
    + (skill === 'deathArrow' ? 0.08 * tl(h, ARCHER_ULT, 'elemCorrode') : 0);
}

/** 元素效果持續時間倍率：元素延長 */
export function elemDurMult(h: Pick<Hero, 'talents'>): number {
  return 1 + ELEM_TALENT.extendPerLv * tl(h, ARCHER_BASIC, 'elemExtend');
}

/** 元素石傷害（每顆 +5）倍率：元素灌注 */
export function elemStoneDmgMult(h: Pick<Hero, 'talents'>): number {
  return 1 + ELEM_TALENT.infusePerLv * tl(h, ARCHER_BASIC, 'elemInfuse');
}

/** 元素爆發半徑（0＝沒點；還沒乘範圍加成） */
export function elemBurstRadius(h: Pick<Hero, 'talents'>): number {
  return tl(h, ARCHER_BASIC, 'elemBurst') > 0 ? ELEM_TALENT.burstRadius : 0;
}

/** 普攻（元素箭矢）的天賦增傷：精鍛箭矢、元素印記、多重元素、強襲箭矢 */
function arrowDmgBonus(h: Hero, e: Enemy, time: number): number {
  const T = ELEM_TALENT;
  const n = elemEffectCount(e, time);
  return T.forgedPerLv * tl(h, ARCHER_BASIC, 'forgedArrow')
    + T.markPerLv * tl(h, ARCHER_BASIC, 'elemMark') * n
    + (h.elemFire && h.elemIce ? T.multiPerLv * tl(h, ARCHER_BASIC, 'multiElem') : 0)
    + (n === 0 ? T.assaultPerLv * tl(h, ARCHER_BASIC, 'assaultArrow') : 0);
}

// ---------- 弓箭手・技能 1「鷹眼」：致命狀態、暴擊率、射程 ----------
const ARCHER_EYE = 'archer.skill1';

/** 鷹眼天賦數值（草案） */
export const EYE_TALENT = {
  lethalN: 10, lethalMult: 1.5, rhythmPerLv: 1, strikePerLv: 0.15, killerDuration: 1,
  keenPerLv: 0.02, farPerLv: 0.3, clairPerLv: 0.5, instinctAbove: 0.8, instinctPerLv: 0.04,
  gazePerLv: 0.03, gazeDuration: 3, visionPerLv: 0.03,
} as const;

/** 弓箭手的物理命中（算致命層數）：普攻、翻滾的箭、索命箭每次追蹤 */
export const ARCHER_HIT_SKILLS: ReadonlySet<string> = new Set(['arrow', 'tumble', 'deathArrow']);

/** 致命狀態參數（沒點「致命」＝null）：需要的層數 N、觸發時的暴擊傷害倍率 n、必殺之眼 */
export function lethalStats(h: Pick<Hero, 'talents'>): { n: number; mult: number; killerEye: boolean } | null {
  if (tl(h, ARCHER_EYE, 'lethal') <= 0) return null;
  const T = EYE_TALENT;
  return {
    n: T.lethalN - T.rhythmPerLv * tl(h, ARCHER_EYE, 'lethalRhythm'),
    mult: T.lethalMult + T.strikePerLv * tl(h, ARCHER_EYE, 'lethalStrike'),
    killerEye: tl(h, ARCHER_EYE, 'killerEye') > 0,
  };
}

/** 天賦加的普攻射程：遠望、千里眼 */
export function archerRangeAdd(h: Pick<Hero, 'talents'>): number {
  return EYE_TALENT.farPerLv * tl(h, ARCHER_EYE, 'farSight') + EYE_TALENT.clairPerLv * tl(h, ARCHER_EYE, 'clairvoyance');
}

/** 鷹眼凝視：被暴擊後標記的秒數（0＝沒點） */
export function eagleGazeDuration(h: Pick<Hero, 'talents'>): number {
  return tl(h, ARCHER_EYE, 'eagleGaze') > 0 ? EYE_TALENT.gazeDuration : 0;
}

/** 所有技能都吃的天賦暴擊率（不分技能）：銳眼、獵人直覺、鷹眼凝視 */
function anySkillCrit(h: Hero, e: Enemy, time: number): number {
  const T = EYE_TALENT;
  return T.keenPerLv * tl(h, ARCHER_EYE, 'keenEye')
    + (e.hp > e.maxHp * T.instinctAbove ? T.instinctPerLv * tl(h, ARCHER_EYE, 'hunterInstinct') : 0)
    + (e.gazeBy === h.id && e.gazeUntil > time ? T.gazePerLv * tl(h, ARCHER_EYE, 'eagleGaze') : 0);
}

/** 所有技能都吃的天賦暴擊傷害：神射之心（靈巧每 10 點 +2%／級） */
function anySkillCritDmg(h: Hero): number {
  return Math.floor((h.attrs.dex ?? 0) / 10) * EYE_TALENT.visionPerLv * tl(h, ARCHER_EYE, 'eagleVision');
}

// ---------- 弓箭手・技能 2「藥水狂熱」：攻速補到 100%、移動速度、暴擊傷害 ----------
const ARCHER_BREW = 'archer.skill2';

/** 藥水狂熱天賦數值（草案） */
export const BREW_TALENT = {
  hastePerLv: 0.08, windPerLv: 0.04, fiercePerLv: 0.12, longPerLv: 1, quickPerLv: 1,
  bravePerLv: 0.2, braveCap: 5, afterglowPerLv: 0.1, afterglowDuration: 3, dosePerLv: 0.03, galePerLv: 0.0075,
} as const;

/** 施放時用：攻速加成、持續秒數加成、冷卻秒數減少、藥效爆發 */
export function frenzyTalent(h: Pick<Hero, 'talents'>): { hasteAdd: number; extraDuration: number; cdCut: number; resetTumble: boolean } {
  const T = BREW_TALENT;
  return {
    hasteAdd: T.hastePerLv * tl(h, ARCHER_BREW, 'frenzyBrew'),
    extraDuration: T.longPerLv * tl(h, ARCHER_BREW, 'longBrew'),
    cdCut: T.quickPerLv * tl(h, ARCHER_BREW, 'quickMix'),
    resetTumble: tl(h, ARCHER_BREW, 'brewBurst') > 0,
  };
}

/** 越戰越勇：藥效期間擊殺時延長（每次施放最多 5 秒）。killEnemy 呼叫 */
export function braveFightOnKill(h: Hero, time: number): void {
  const lv = tl(h, ARCHER_BREW, 'braveFight');
  if (lv <= 0 || time >= h.frenzyUntil) return;
  const add = Math.min(BREW_TALENT.bravePerLv * lv, BREW_TALENT.braveCap - h.frenzyExt);
  if (add <= 0) return;
  h.frenzyExt += add;
  h.frenzyUntil += add;
}

/** 移動速度比基礎（角色本身的速度）高幾 %（0.1＝10%；疾風烈性、開拓者之道用） */
export function speedAboveBase(h: Pick<Hero, 'kind' | 'speed'>): number {
  return Math.max(0, h.speed / HEROES[h.kind].speed - 1);
}

/** 藥水狂熱樹的移動速度倍率加成（0.1＝+10%）：疾風藥劑（藥效期間）、餘勁（藥效結束後 3 秒） */
export function brewSpeedAdd(h: Pick<Hero, 'talents' | 'frenzyUntil'>, now: number): number {
  if (now < h.frenzyUntil) return BREW_TALENT.windPerLv * tl(h, ARCHER_BREW, 'windBrew');
  if (h.frenzyUntil > 0 && now < h.frenzyUntil + BREW_TALENT.afterglowDuration) return BREW_TALENT.afterglowPerLv * tl(h, ARCHER_BREW, 'afterglow');
  return 0;
}

/** 藥水狂熱樹的暴擊傷害（所有技能）：烈性藥劑、致死劑量（藥效期間）、疾風烈性（一直有） */
function brewCritDmg(h: Hero, time: number): number {
  const T = BREW_TALENT;
  let cd = T.galePerLv * tl(h, ARCHER_BREW, 'galeFierce') * Math.floor(speedAboveBase(h) * 100);
  if (time < h.frenzyUntil) {
    cd += T.fiercePerLv * tl(h, ARCHER_BREW, 'fierceBrew');
    cd += T.dosePerLv * tl(h, ARCHER_BREW, 'lethalDose') * Math.floor((h.frenzyBonus + h.atkSpeed) * 10 + 1e-9);
  }
  return cd;
}

// ---------- 弓箭手・技能 3「翻滾射擊」 ----------
const ARCHER_ROLL = 'archer.skill3';

/** 翻滾射擊天賦數值（草案；擊退距離換算成初速：敵人擊退每 tick ×0.7 衰減，總距離≈初速 ÷ 6；Boss 緩速 0.5 秒是暫定） */
export const ROLL_TALENT = {
  swiftPerLv: 0.5, knockDist: [1, 1.5, 2], knockSpeedPerM: 6, bossSlow: 0.5, knockedDuration: 2,
  precisePerLv: 0.08, snipePerLv: 0.12, snipeWindow: 2, focusPerLv: 0.04, lethalRollPerLv: 0.15, shockPerLv: 0.15,
  pierceHits: 2, pierceSeek: 5, chainPerLv: 0.1,
} as const;

export function tumbleTalent(h: Pick<Hero, 'talents'>): {
  extraArrows: number; cdCut: number; knockSpeed: number; focus: number; pierce: boolean; chainChance: number;
} {
  const T = ROLL_TALENT;
  const ia = tl(h, ARCHER_ROLL, 'impactArrow');
  return {
    extraArrows: tl(h, ARCHER_ROLL, 'multiShot'),
    cdCut: T.swiftPerLv * tl(h, ARCHER_ROLL, 'swiftRoll'),
    knockSpeed: ia > 0 ? T.knockDist[ia - 1] * T.knockSpeedPerM : 0,
    focus: T.focusPerLv * tl(h, ARCHER_ROLL, 'focusFire'),
    pierce: tl(h, ARCHER_ROLL, 'arrowStorm') > 0,
    chainChance: T.chainPerLv * tl(h, ARCHER_ROLL, 'chainRoll'),
  };
}

/** 翻滾射擊樹的暴擊傷害：回身狙擊（翻滾後 2 秒內的普攻）、致命翻滾（翻滾的箭）、震退（被衝擊箭擊退 2 秒內） */
function rollCritDmg(h: Hero, skill: string, e: Enemy | undefined, time: number): number {
  const T = ROLL_TALENT;
  let cd = 0;
  if (skill === 'arrow' && time < h.rollEndAt + T.snipeWindow) cd += T.snipePerLv * tl(h, ARCHER_ROLL, 'turnSnipe');
  if (skill === 'tumble') cd += T.lethalRollPerLv * tl(h, ARCHER_ROLL, 'lethalRoll');
  if (e && e.knockedBy === h.id && e.knockedUntil > time) cd += T.shockPerLv * tl(h, ARCHER_ROLL, 'knockShock');
  return cd;
}

// ---------- 弓箭手・絕招「索命箭」（ARCHER_ULT 宣告在普攻那段） ----------
/** 索命箭天賦數值（草案） */
export const DEATH_TALENT = {
  chainPerLv: 0.04, huntPerLv: 2, relentlessPerLv: 0.6, entanglePerLv: 0.3, coldPerLv: 2.4,
  endlessCap: 3, markPerLv: 0.04, markDuration: 3,
} as const;

export function deathArrowTalent(h: Pick<Hero, 'talents'>): {
  extraHits: number; elemAwaken: boolean; extraDuration: number; multAdd: number; seekAdd: number; entangle: number; cdCut: number; endless: boolean; mark: boolean;
} {
  const T = DEATH_TALENT;
  return {
    extraHits: tl(h, ARCHER_ULT, 'soulChase'),
    elemAwaken: tl(h, ARCHER_ULT, 'elemAwaken') > 0,
    extraDuration: T.huntPerLv * tl(h, ARCHER_ULT, 'huntTime'),
    multAdd: T.chainPerLv * tl(h, ARCHER_ULT, 'deathChain'),
    seekAdd: T.relentlessPerLv * tl(h, ARCHER_ULT, 'relentless'),
    entangle: T.entanglePerLv * tl(h, ARCHER_ULT, 'elemEntangle'),
    cdCut: T.coldPerLv * tl(h, ARCHER_ULT, 'coldHunter'),
    endless: tl(h, ARCHER_ULT, 'endlessHunt') > 0,
    mark: tl(h, ARCHER_ULT, 'deathMark') > 0,
  };
}

/** 所有技能都吃的天賦增傷：索命印記（被索命箭打中 3 秒內，受到這位弓箭手所有傷害提高） */
function anySkillDmg(h: Hero, e: Enemy, time: number): number {
  // 神聖激勵：被神聖祝福的英雄造成的傷害提高
  return (time < h.sancUntil ? h.sancInspire : 0) + e.markBy === h.id && e.markUntil > time ? DEATH_TALENT.markPerLv * tl(h, ARCHER_ULT, 'deathMark') : 0;
}

// ---------- 弓箭手・共用「開拓者之路」（可借用：其他職業戴在借用格也生效） ----------
const PIONEER = 'archer.common';

/** 開拓者之路數值（草案）。掉落率加成是「相對」的（基礎掉落率 ×（1＋加成）），開路先鋒範圍 6 公尺是暫定 */
export const PIONEER_TALENT = {
  swiftPerLv: 0.03, scavPerLv: 0.04, wildPerLv: 0.04, dashPerLv: 0.04, dashDuration: 3, treasurePerLv: 0.06,
  freePerLv: 0.1, lightAbove: 0.8, lightPerLv: 0.04, pioneerPerPct: 0.005, vanguardPerLv: 0.03, vanguardRadius: 6,
} as const;

/** 開拓者之路的移動速度加成（0.1＝+10%，不含開路先鋒）：疾行、荒野行者（城牆外）、獵殺衝刺、輕裝疾走 */
export function pioneerSpeedAdd(h: Pick<Hero, 'talents' | 'killDashUntil' | 'hp' | 'maxHp'>, now: number, outsideWall: boolean): number {
  const T = PIONEER_TALENT;
  return T.swiftPerLv * tl(h, PIONEER, 'swiftPace')
    + (outsideWall ? T.wildPerLv * tl(h, PIONEER, 'wildWalker') : 0)
    + (now < h.killDashUntil ? T.dashPerLv * tl(h, PIONEER, 'killDash') : 0)
    + (h.hp > h.maxHp * T.lightAbove ? T.lightPerLv * tl(h, PIONEER, 'lightRun') : 0);
}

/** 開路先鋒：這位英雄給附近隊友的移動速度加成 */
export function vanguardAdd(h: Pick<Hero, 'talents'>): number {
  return PIONEER_TALENT.vanguardPerLv * tl(h, PIONEER, 'vanguard');
}

/** 擊殺時：獵殺衝刺計時 */
export function pioneerOnKill(h: Hero, time: number): void {
  if (tl(h, PIONEER, 'killDash') > 0) h.killDashUntil = time + PIONEER_TALENT.dashDuration;
}

/** 掉落率倍率（第 1 層）：拾荒者、獵寶人（菁英與野怪據點）、開拓者之道（移動速度比基礎高 1%＝+0.5%） */
export function dropRateMult(h: Hero, eliteOrCamp: boolean): number {
  const T = PIONEER_TALENT;
  let add = T.scavPerLv * tl(h, PIONEER, 'scavenger');
  if (eliteOrCamp) add += T.treasurePerLv * tl(h, PIONEER, 'treasureHunter');
  if (tl(h, PIONEER, 'pioneerWay') > 0) add += T.pioneerPerPct * Math.floor(speedAboveBase(h) * 100);
  return 1 + add;
}

/** 不羈步伐：異常抗性加成 */
export function pioneerStatusResist(h: Pick<Hero, 'talents'>): number {
  return PIONEER_TALENT.freePerLv * tl(h, PIONEER, 'freeStep');
}

/** 滿載而歸：過關可免費帶回的件數加成 */
export function extraKeep(h: Pick<Hero, 'talents'>): number {
  return tl(h, PIONEER, 'fullLoad');
}

// ---------- 祭司・普攻「聖光彈」：聖痕 ----------
const PRIEST_BASIC = 'priest.basic';

/** 聖光彈天賦數值（草案；聖光彈跳找下一隻的範圍 5 公尺是暫定） */
export const HOLY_TALENT = {
  markDuration: 4, perStack: 0.03, deepenPerLv: 0.006, powerPerLv: 0.03, chantPerLv: 0.03, wisdomPerLv: 0.01,
  bounceMult: 0.5, bounceRange: 5, judgeMult: 3, judgeHeal: 0.5, judgeRadius: 3, judgeCd: 4, restPerLv: 0.1, restRadius: 3,
} as const;

/** 聖痕參數（沒點「聖痕」且不是 force＝null；force：其他路線給層數時照基礎數值） */
export function holyMarkStats(h: Pick<Hero, 'talents'>, force = false): { per: number; max: number; duration: number } | null {
  if (!force && tl(h, PRIEST_BASIC, 'holyMark') <= 0) return null;
  return {
    per: HOLY_TALENT.perStack + HOLY_TALENT.deepenPerLv * tl(h, PRIEST_BASIC, 'markDeepen'),
    max: 1 + tl(h, PRIEST_BASIC, 'markStack'),
    duration: HOLY_TALENT.markDuration * durMult(h),
  };
}

export function isMarked(e: Enemy, time: number): boolean {
  return e.hmStacks > 0 && e.hmUntil > time;
}

/** 聖光彈：攻速、光之碎片（每第 3 發多幾顆，會推進計數）、聖光彈跳次數、審判、安息之光 */
export function holyBoltTalent(h: Pick<Hero, 'talents'>): { atkSpeed: number; bounces: number; judgment: boolean; rest: number } {
  return {
    atkSpeed: HOLY_TALENT.chantPerLv * tl(h, PRIEST_BASIC, 'swiftChant'),
    bounces: tl(h, PRIEST_BASIC, 'boltBounce'),
    judgment: tl(h, PRIEST_BASIC, 'judgment') > 0,
    rest: HOLY_TALENT.restPerLv * tl(h, PRIEST_BASIC, 'restLight'),
  };
}
export function lightShardExtra(h: Pick<Hero, 'talents' | 'talentCount'>): number {
  const lv = tl(h, PRIEST_BASIC, 'lightShard');
  if (lv <= 0) return 0;
  const n = (h.talentCount.holyBolt = (h.talentCount.holyBolt ?? 0) + 1);
  return n % 3 === 0 ? lv : 0;
}

/** 智力每 10 點的層數（神聖智慧、神聖共鳴、睿智裁決、智慧之光、信仰之力共用） */
export function int10(h: Pick<Hero, 'attrs'>): number {
  return Math.floor((h.attrs.int ?? 0) / 10);
}

// ---------- 祭司・共用「慈悲之道」（可借用）＋祭司治療流程 ----------
const MERCY = 'priest.common';
const PRIEST_BEAM = 'priest.skill1';
const PRIEST_WIND = 'priest.skill3';

/** 慈悲之道數值（草案；守護聖歌範圍 6 公尺是暫定） */
export const MERCY_TALENT = {
  lovePerLv: 0.03, faithPerLv: 0.04, prayerPerLv: 0.02, carePerLv: 0.06, careBelow: 0.5, purifyPerLv: 0.15,
  shieldPerLv: 0.2, shieldCap: 0.1, shieldDuration: 4, wisdomPerLv: 0.01, echoPerLv: 0.04, echoMult: 0.5,
  oathReduce: 0.1, oathDuration: 3, hymnPerLv: 0.002, hymnRadius: 6,
} as const;

/** 施放者這次治療的倍率（healHero 用）：慈愛之手、深切關懷（目標血量低於 50%）、智慧之光，加上各技能樹的治療量 */
export function casterHealMult(c: Hero, target: Pick<Hero, 'hp' | 'maxHp'>, skill: string): number {
  const T = MERCY_TALENT;
  let m = 1 + T.lovePerLv * tl(c, MERCY, 'lovingHand') + T.wisdomPerLv * tl(c, MERCY, 'wisdomLight') * int10(c);
  if (target.hp < target.maxHp * T.careBelow) m += T.carePerLv * tl(c, MERCY, 'deepCare');
  if (skill === 'holyBeam') m += 0.04 * tl(c, PRIEST_BEAM, 'lightSpring') + 0.01 * tl(c, PRIEST_BEAM, 'holyResonance') * int10(c) - 0.15 * tl(c, PRIEST_BEAM, 'judgeLight');
  if (skill === 'healWind') m += 0.04 * tl(c, PRIEST_WIND, 'breeze');
  return Math.max(0, m);
}

/** 治療的附帶效果參數：淨化機率、慈悲護盾比例、不流血之誓 */
export function mercyHealFx(c: Pick<Hero, 'talents'>): { purify: number; shieldRatio: number; oath: boolean } {
  const T = MERCY_TALENT;
  return {
    purify: T.purifyPerLv * tl(c, MERCY, 'purify'),
    shieldRatio: T.shieldPerLv * tl(c, MERCY, 'mercyShield'),
    oath: tl(c, MERCY, 'bloodlessOath') > 0,
  };
}

/** 迴響祈禱：施放治療技能後再放一次的機率 */
export function echoPrayerChance(c: Pick<Hero, 'talents'>): number {
  return MERCY_TALENT.echoPerLv * tl(c, MERCY, 'echoPrayer');
}

/** 慈悲之道給自己的數值（recomputeStats 用）：異常抗性、冷卻縮短 */
export function mercyStats(h: Pick<Hero, 'talents'>): { statusResist: number; cdr: number } {
  return { statusResist: MERCY_TALENT.faithPerLv * tl(h, MERCY, 'faith'), cdr: MERCY_TALENT.prayerPerLv * tl(h, MERCY, 'prayer') };
}

/** 慈愛之手：受到的治療（接在 healTakenMult） */
function lovingTaken(h: Pick<Hero, 'talents'>): number {
  return MERCY_TALENT.lovePerLv * tl(h, MERCY, 'lovingHand');
}

/** 守護聖歌：這位英雄給附近隊友（含自己）的生命恢復比例（×生命上限） */
export function hymnRatio(h: Pick<Hero, 'talents'>): number {
  return MERCY_TALENT.hymnPerLv * tl(h, MERCY, 'guardHymn');
}

/** 祭司天賦給英雄的受到傷害倍率（damageHero 用）：不流血之誓、護佑之風 */
export function priestTakenMult(h: Pick<Hero, 'oathUntil' | 'windGuardUntil' | 'windGuardPct'>, time: number): number {
  let m = 1;
  if (time < h.oathUntil) m *= 1 - MERCY_TALENT.oathReduce;
  if (time < h.windGuardUntil) m *= 1 - h.windGuardPct;
  return m;
}

// ---------- 祭司・技能 1「聖光束」 ----------
/** 聖光束天賦數值（草案） */
export const BEAM_TALENT = {
  radiusPerLv: 0.08, purgePerLv: 0.2, lingerPerLv: 0.04, lingerDuration: 4, devotionPerLv: 0.3,
  barrierPerLv: 0.3, barrierDuration: 4, secondDelay: 1.5, secondMult: 0.5, judgePerLv: 0.4, resonancePerLv: 0.01,
} as const;

export function holyBeamTalent(h: Pick<Hero, 'talents'>): {
  radiusMult: number; purge: number; linger: number; cdCut: number; barrier: number; brand: number; second: boolean;
} {
  const T = BEAM_TALENT;
  return {
    radiusMult: 1 + T.radiusPerLv * tl(h, PRIEST_BEAM, 'radiance'),
    purge: T.purgePerLv * tl(h, PRIEST_BEAM, 'purgeLight'),
    linger: T.lingerPerLv * tl(h, PRIEST_BEAM, 'lingerLight'),
    cdCut: T.devotionPerLv * tl(h, PRIEST_BEAM, 'devotion'),
    barrier: T.barrierPerLv * tl(h, PRIEST_BEAM, 'lightBarrier'),
    brand: tl(h, PRIEST_BEAM, 'lightBrand'),
    second: tl(h, PRIEST_BEAM, 'secondBeam') > 0,
  };
}

// ---------- 祭司・技能 2「懲戒術」 ----------
const PRIEST_SMITE = 'priest.skill2';

/** 懲戒術天賦數值（草案） */
export const SMITE_TALENT = {
  powerPerLv: 0.03, areaPerLv: 0.08, aweStun: 0.2, mightPerLv: 0.2, linkPerLv: 0.024, swiftPerLv: 0.2,
  burstPerLv: 0.04, verdictPerLv: 0.01, chainDelay: 0.5, chainMult: 0.4,
} as const;

export function smiteTalent(h: Pick<Hero, 'talents'>): { radiusMult: number; stun: number; cdCut: number; burst: number; doom: boolean; chains: number } {
  const T = SMITE_TALENT;
  const awe = tl(h, PRIEST_SMITE, 'awe') > 0;
  return {
    radiusMult: 1 + T.areaPerLv * tl(h, PRIEST_SMITE, 'wrathArea'),
    stun: awe ? T.aweStun + T.mightPerLv * tl(h, PRIEST_SMITE, 'divineMight') : 0,
    cdCut: T.swiftPerLv * tl(h, PRIEST_SMITE, 'swiftSmite'),
    burst: T.burstPerLv * tl(h, PRIEST_SMITE, 'markBurst'),
    doom: tl(h, PRIEST_SMITE, 'doom') > 0,
    chains: tl(h, PRIEST_SMITE, 'chainSmite'),
  };
}

/** 懲戒術增傷：懲戒之力、聖光聯動（聖光束每 1 級）、睿智裁決（智力每 10 點） */
function smiteDmgBonus(h: Hero): number {
  const T = SMITE_TALENT;
  return T.powerPerLv * tl(h, PRIEST_SMITE, 'smitePower')
    + T.linkPerLv * tl(h, PRIEST_SMITE, 'beamLink') * skillLv(h, 'holyBeam')
    + T.verdictPerLv * tl(h, PRIEST_SMITE, 'wiseVerdict') * int10(h);
}

// ---------- 祭司・技能 3「治癒之風」（PRIEST_WIND 宣告在慈悲之道那段） ----------
/** 治癒之風天賦數值（草案） */
export const WIND_TALENT = {
  verdictMult: 1.0, flowPerLv: 0.006, galePerLv: 0.6, ceaselessPerLv: 0.1, guardPerLv: 0.02, guardDuration: 3,
  rainRadius: 4, stormPerLv: 0.5,
} as const;

export function healWindTalent(h: Pick<Hero, 'talents'>): {
  extraHops: number; enemyHops: number; flow: number; cdCut: number; ceaseless: number; guard: number; mark: number; rain: boolean; storm: number;
} {
  const T = WIND_TALENT;
  return {
    extraHops: tl(h, PRIEST_WIND, 'endless'),
    enemyHops: tl(h, PRIEST_WIND, 'windVerdict'),
    flow: T.flowPerLv * tl(h, PRIEST_WIND, 'lifeFlow'),
    cdCut: T.galePerLv * tl(h, PRIEST_WIND, 'gale'),
    ceaseless: T.ceaselessPerLv * tl(h, PRIEST_WIND, 'ceaseless'),
    guard: T.guardPerLv * tl(h, PRIEST_WIND, 'blessWind'),
    mark: tl(h, PRIEST_WIND, 'markWind'),
    rain: tl(h, PRIEST_WIND, 'sweetRain') > 0,
    storm: T.stormPerLv * tl(h, PRIEST_WIND, 'storm'),
  };
}

// ---------- 祭司・絕招「神聖祝福」 ----------
const PRIEST_ULT = 'priest.ult';

/** 神聖祝福天賦數值（草案） */
export const SANC_TALENT = {
  extendPerLv: 0.6, swiftPerLv: 2.4, glowPerLv: 0.3, glowRadius: 3, wingsPerLv: 0.03, wingsRadius: 3,
  inspirePerLv: 0.04, sanctumPerLv: 1, faithPerLv: 0.005, spreadPerLv: 1,
} as const;

export function sanctuaryTalent(h: Pick<Hero, 'talents' | 'attrs'>): {
  extraDuration: number; cdCut: number; cdMult: number; glow: number; glowRadius: number; glowMarks: number;
  wings: number; wingsRadius: number; inspire: number; double: boolean; miracle: boolean;
} {
  const T = SANC_TALENT;
  const spread = tl(h, PRIEST_ULT, 'burstSpread');
  return {
    extraDuration: T.extendPerLv * tl(h, PRIEST_ULT, 'graceExtend'),
    cdCut: T.swiftPerLv * tl(h, PRIEST_ULT, 'swiftGrace'),
    cdMult: 1 - T.faithPerLv * tl(h, PRIEST_ULT, 'faithPower') * int10(h),
    glow: T.glowPerLv * tl(h, PRIEST_ULT, 'afterglow'),
    glowRadius: T.glowRadius + T.spreadPerLv * spread,
    glowMarks: spread,
    wings: T.wingsPerLv * tl(h, PRIEST_ULT, 'guardWings'),
    wingsRadius: T.wingsRadius + T.sanctumPerLv * tl(h, PRIEST_ULT, 'sanctum'),
    inspire: T.inspirePerLv * tl(h, PRIEST_ULT, 'inspire'),
    double: tl(h, PRIEST_ULT, 'doubleBless') > 0,
    miracle: tl(h, PRIEST_ULT, 'miracle') > 0,
  };
}
