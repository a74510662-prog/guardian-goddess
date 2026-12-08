import type { HeroKind } from '../types';

/** 所有英雄共通的基礎數值（裝備加成另外算） */
export interface HeroBase {
  name: string;
  /** 稱號（角色介面、操作台顯示） */
  title: string;
  maxHp: number;
  atk: number;
  speed: number;
  radius: number;
  /** 每升 1 級增加的數值 */
  growth: { atk: number; maxHp: number; armor: number };
}

/** 等級規則 */
export const LEVELING = {
  /** 關卡內角色等級沒有上限；技能等級上限見 SKILL_MAX_LEVEL／ULT_MAX_LEVEL（2026-12-07 使用者定） */
  /** 技能每升 1 級，傷害增加基礎的 15%（5 級＝1.6 倍、10 級＝2.35 倍、15 級＝3.1 倍） */
  dmgPerSkillLevel: 0.15,
  /** 技能每升 1 級，冷卻再縮短 1/28≈3.57%（2026-12-07 使用者：技能上限改 15 級，15 級剛好碰到下限 0.5；
   *  原本 2026-12-03 定每級 6%） */
  cdPerSkillLevel: 1 / 28,
  cdMinMult: 0.5,
};

/** 從 level 升到下一級需要的經驗：30 + 30 × level */
export function expToNext(level: number): number {
  return 30 + 30 * level;
}

/** 到達某個等級需要的累積經驗 */
export function expForLevel(level: number): number {
  let total = 0;
  for (let l = 1; l < level; l++) total += expToNext(l);
  return total;
}

/** 算戰鬥技能等級需要的欄位 */
export type SkillLvHolder = { skillLevels: Record<string, number>; skillLvBonus?: number; borrowed?: Record<string, number> };

/**
 * 戰鬥用的技能等級：配點的等級＋天賦「技能等級 +N」（法師博學多聞，h.skillLvBonus）。
 * 還沒學（0 級）的技能不會因為加成變成會用。加成可以突破上限（技能 16、絕招 7；2026-12-07 使用者定）。
 * 2026-12-07：skillLvBonus 由 recomputeStats 依天賦（博學多聞）設定。
 * 借用技能（副職專精天賦格，h.borrowed）固定 5／10 級、不吃這個加成（2026-12-08 接進關卡）。
 * 自己的技能和借來的技能代號不會重複（不同職業的技能代號都不同）。
 */
export function skillLv(h: SkillLvHolder, key: string): number {
  const lv = h.skillLevels[key] ?? 0;
  if (lv > 0) return lv + (h.skillLvBonus ?? 0);
  return h.borrowed?.[key] ?? 0;
}

/** 同 skillLv，英雄可能不存在（投射物找不到主人）時回傳 1 */
export function skillLvOf(h: SkillLvHolder | undefined, key: string): number {
  return h ? skillLv(h, key) : 1;
}

/** 技能等級帶來的傷害倍率 */
export function skillLevelMult(level: number): number {
  return 1 + LEVELING.dmgPerSkillLevel * Math.max(0, level - 1);
}

/** 技能等級帶來的冷卻倍率（1 級＝1） */
export function skillCdMult(level: number): number {
  return Math.max(LEVELING.cdMinMult, 1 - LEVELING.cdPerSkillLevel * Math.max(0, level - 1));
}

export interface SkillSlotDef {
  key: string;
  /** 開場的等級（0＝還沒學，升級後花技能點學） */
  startLevel: number;
  /** 技能等級上限（2026-12-07 起每個技能都有：一般 SKILL_MAX_LEVEL、絕招 ULT_MAX_LEVEL） */
  maxLevel: number;
  /** 大招：角色要幾級才能學；之後每升 1 級都要再多這麼多級（6 級學、12 級升 2 級、18 級升 3 級……） */
  unlockLevel?: number;
}

/** 把某個技能從 lv 升到 lv+1 需要的角色等級（沒有限制＝0） */
export function levelNeededFor(def: SkillSlotDef, lv: number): number {
  return def.unlockLevel ? def.unlockLevel * (lv + 1) : 0;
}

/** 火焰箭支數：固定 3 支（2026-12-06 使用者取消「每 3 級多 1 支」，多發改由天賦提供） */
export function fireArrowCount(_level: number): number {
  return FIRE_MAGE.fireArrow.count;
}

/** 大招（第 4 個技能）要角色幾級才能學；之後只有角色等級是它的倍數才能再升級（2026-12-03 使用者定） */
export const ULT_UNLOCK_LEVEL = 6;

/** 技能等級上限（2026-12-07 使用者改版）：技能 1～3 最高 15 級；絕招最高 6 級（角色 6/12/18/24/30/36 級才能學／升）。
 *  法師天賦「博學多聞」（所有技能等級 +1）可以突破上限（技能 16、絕招 7），見 leveling.ts skillLv */
export const SKILL_MAX_LEVEL = 15;
export const ULT_MAX_LEVEL = 6;
/** 關卡內技能點數總上限（2026-12-07 使用者定）：一場最多拿 36 點（含已花掉的；＝15＋15＋6，三個技能點不滿要取捨）。
 *  拿滿之後角色升級只加素質、不再給技能點 */
export const SKILL_POINT_CAP = 36;

/** 一般技能欄位 */
const skill = (key: string): SkillSlotDef => ({ key, startLevel: 0, maxLevel: SKILL_MAX_LEVEL });
/** 絕招欄位 */
const ult = (key: string): SkillSlotDef => ({ key, startLevel: 0, maxLevel: ULT_MAX_LEVEL, unlockLevel: ULT_UNLOCK_LEVEL });

/** 可以配點的技能（普攻不算）。順序＝配點面板的順序 */
export const HERO_SKILLS: Record<HeroKind, SkillSlotDef[]> = {
  fireMage: [skill('fireArrow'), skill('fireStorm'), skill('fireNova'), ult('phoenix')],
  knightLeon: [skill('taunt'), skill('shieldThrow'), skill('shieldCharge'), ult('whirlwind')],
  // 2026-12-04 原本鷹眼上限 10、藥水狂熱上限 5；2026-12-07 改成統一規則（都 15 級）
  archer: [skill('eagleEye'), skill('frenzy'), skill('tumble'), ult('deathArrow')],
  // 2026-12-05 使用者定案技能；數值 2026-12-06 暫定
  priest: [skill('holyBeam'), skill('smite'), skill('healWind'), ult('sanctuary')],
};

/** 弓箭手的攻擊範圍：鷹眼每級 +4/15（15 級＝+4＝12，等於改版前 10 級的射程） */
export function archerRange(eagleLevel: number): number {
  return ARCHER.basic.range + ARCHER.eagleEye.rangePerLevel * Math.max(0, eagleLevel);
}

/** 藥水狂熱各等級的攻速加成 */
export function frenzyBonus(level: number): number {
  const t = ARCHER.frenzy.bonus;
  return t[Math.max(0, Math.min(t.length - 1, level - 1))];
}

/** 堅守之盾各等級：持續時間與減傷。
 *  2026-12-07 使用者改版：減傷 1 級 40%、15 級剛好 60%（每級 +20%/14≈1.43%）；持續時間固定（不再隨等級增加） */
export function tauntAt(level: number): { duration: number; reduce: number } {
  const t = KNIGHT_LEON.taunt;
  const k = Math.max(0, level - 1);
  const per = (t.reduceMax - t.reduce) / (SKILL_MAX_LEVEL - 1);
  return { duration: t.duration, reduce: Math.min(t.reduceMax, t.reduce + per * k) };
}

export const FIRE_MAGE = {
  name: '火焰法師',
  title: '人類・王立魔法學院',
  // 2026-12-04 使用者：火焰法師血量減半（基礎 320→160、每級成長 22→11）
  // 同日再減半：160→80、成長 11→6（逼玩家買裝備）
  maxHp: 80,
  atk: 36,
  speed: 6,
  radius: 0.45,
  growth: { atk: 3, maxHp: 6, armor: 0 },
  basic: {
    name: '火球術',
    interval: 0.6,
    // 2026-12-03 使用者：攻擊距離都調低一點；2026-12-04 使用者：普攻不可大於烈焰新星 → 4，再 +1 → 5
    range: 5,
    damageMult: 0.7,
    projectileSpeed: 16,
    splash: 1.4,
  },
  fireArrow: {
    name: '火焰箭',
    cooldown: 6,
    range: 9.5,
    castTime: 0.55, // 詠唱
    /** 固定 3 支；2026-12-06 使用者取消「每 3 級多 1 支」，多發改到天賦（裝備的「數量」詞條仍有效） */
    count: 3,
    interval: 0.09, // 每發間隔
    flightTime: 0.2, // 飛行時間
    damageMult: 1.0,
    knockback: 5, // 擊退初速
    stun: 0.45, // 僵直秒數
    skyHeight: 5.5,
  },
  fireStorm: {
    name: '火風暴',
    cooldown: 15,
    /** 判斷距離（2026-12-03 使用者定 11） */
    range: 11,
    duration: 6,
    radius: 1.7,
    /** 龍捲風移動速度（比法師走路 6 還快，換目標時很快就撲過去） */
    speed: 8,
    /** 龍捲風每次換目標時，找自己周圍多遠內的敵人 */
    seekRange: 9,
    tickInterval: 0.3,
    damageMult: 0.4,
    /** 把周圍敵人往中心吸的力道。2026-12-06 使用者：取消吸引效果，緩速改由天賦提供（養成遊戲，不求 1 級輕鬆過關）→ 0 */
    pull: 0,
  },
  /** 烈焰新星（2026-12-03 使用者選定）：以自己為中心爆出一圈火焰，擊退並燒傷周圍敵人。
   *  2026-12-03 取消施放條件：冷卻好、範圍內有敵人就放 */
  fireNova: {
    name: '烈焰新星',
    cooldown: 9,
    // 2026-12-04 使用者：3.2 時法師站位碰不到敵人、幾乎不觸發 → 6.5（蓋住法師平常的站位距離）
    // 2026-12-04 使用者：縮到 5.5（普攻 4 不大於它）
    radius: 5.5,
    damageMult: 1.3,
    knockback: 8,
    stun: 0.3,
  },
  /** 大招：祕法★火鳳凰（2026-12-03 取代燃燒彈；燃燒彈的數值留著，之後可能當裝備或其他英雄的技能） */
  phoenix: {
    name: '祕法★火鳳凰',
    /** 2026-12-03 使用者：召喚完就開始冷卻，場上可以同時有多隻鳳凰 */
    cooldown: 25,
    range: 9,
    duration: 15,
    /** 死亡後變成鳳凰蛋，幾秒後復活（復活後持續時間重新計算，無限次） */
    eggTime: 5,
    /** 2026-12-04 使用者：怪物可以打蛋；蛋的生命＝鳳凰生命上限 × 這個比例（暫定），蛋被打破就不會孵化，鳳凰直接消失 */
    eggHpRatio: 0.5,
    /** 鳳凰生命＝法師生命上限 × 這個比例 */
    hpRatio: 0.6,
    radius: 0.7,
    /** 2026-12-03 使用者：再慢一些 5→3.5；2026-12-04 使用者：索敵範圍加大後要飛快一點 → 7（比法師走路 6 快） */
    speed: 7,
    /** 鳳凰找敵人的範圍（從召喚處算起）；2026-12-04 使用者：增加一倍 11→22 */
    leash: 22,
    /** 火焰吐息（2026-12-03 使用者定）：一次對 3 個敵人造成傷害 */
    /** 2026-12-04 使用者：攻擊速度加快 1.0→0.6 */
    breathInterval: 0.6,
    /** 2026-12-03 使用者：攻擊範圍縮一點 4.5→3.5 */
    breathRange: 3.5,
    breathTargets: 3,
    breathMult: 0.45,
    /** 2026-12-04 使用者：三道吐息各打不同敵人、各自有傷害。
     *  吐息範圍內不足三隻時，其餘幾道去找稍遠（breathFarRange 內）的其他敵人；
     *  再找不到就往左右散開（breathSpread），在末端燒一小圈（breathEndRadius） */
    breathFarRange: 6,
    breathSpread: (25 * Math.PI) / 180,
    breathEndRadius: 1.3,
    /** 攻擊距離內的敵人會反擊（每 hitTick 秒，每隻造成攻擊力 × hitMult；近戰敵人至少算 minReach 公尺） */
    hitTick: 0.5,
    hitMult: 0.5,
    minReach: 1.2,
    /** 復活瞬間的爆炸 */
    rebirthRadius: 3,
    rebirthMult: 1.5,
  },
  fireBomb: {
    name: '火焰燃燒彈',
    cooldown: 10,
    range: 10,
    projectileSpeed: 11,
    /** 命中單一目標的爆炸傷害 */
    damageMult: 1.8,
    /** 落地後的燃燒範圍 */
    burnRadius: 2.3,
    burnDuration: 4,
    burnTick: 0.5,
    burnMult: 0.3,
  },
  /** 法術之間的最短間隔，避免同一瞬間全部放出 */
  spellGap: 0.35,
};

/** 騎士團長・雷歐恩（坦）：近戰扇形斬擊＋嘲諷減傷，把敵人從女神身邊拉開 */
export const KNIGHT_LEON = {
  name: '騎士團長',
  title: '人類・守護派騎士團',
  maxHp: 650,
  atk: 44,
  speed: 5.4,
  radius: 0.55,
  growth: { atk: 4, maxHp: 45, armor: 1 },
  slash: {
    name: '聖劍橫斬',
    interval: 0.65,
    /** 從騎士邊緣算到敵人邊緣的攻擊距離 */
    range: 3.0,
    /** 扇形半角（度） */
    halfArc: 80,
    /** 一次最多砍幾隻（離騎士最近的優先） */
    maxTargets: 3,
    damageMult: 1.2,
    /** 每第 N 下是重擊：傷害較高並擊退＋僵直 */
    heavyEvery: 3,
    heavyMult: 1.3,
    knockback: 8,
    stun: 0.3,
  },
  taunt: {
    name: '堅守之盾',
    cooldown: 7,
    /** 周圍這麼遠有敵人才舉盾（嘲諷範圍也沿用） */
    radius: 6.5,
    /** 2026-12-06 使用者：挑釁之盾改成堅守之盾，嘲諷改由天賦提供（本體只剩減傷） */
    tauntEnemies: false,
    duration: 3,
    /** 期間自己受到的傷害減少比例（1 級） */
    reduce: 0.4,
    /** 減傷上限（15 級剛好到） */
    reduceMax: 0.6,
  },
  /** 飛盾投擲：盾牌直線飛出再飛回來，去程和回程各打一次路徑上的敵人 */
  shieldThrow: {
    name: '飛盾投擲',
    cooldown: 7,
    range: 9,
    speed: 17,
    /** 範圍傷害（2026-12-03 使用者定）：飛行直線左右各這麼寬內的敵人都會被打到（整條路線約 3.6 公尺寬） */
    hitRadius: 1.8,
    damageMult: 1.1,
    /** 2026-12-06 使用者：飛盾本體只剩範圍傷害，擊退／僵直改由天賦提供（0＝沒有） */
    knockback: 0,
    stun: 0,
  },
  /** 盾牌衝鋒（2026-12-03 使用者定）：舉盾向前高速衝撞，撞飛路線上的敵人，抵達時落地範圍傷害並暈眩 2 秒 */
  shieldCharge: {
    name: '盾牌衝鋒',
    cooldown: 10,
    /** 找衝鋒目標的範圍（2026-12-03 取消「太近不衝」的條件） */
    range: 10,
    speed: 20,
    /** 路線上被撞到的判定寬度、傷害、擊退（往兩側撞開） */
    pathWidth: 1.2,
    pathMult: 0.8,
    /** 2026-12-06 使用者：衝鋒的特殊效果（撞開、暈眩）改由天賦提供，本體只剩傷害（0＝沒有） */
    pathKnock: 0,
    /** 抵達時的落地衝擊 */
    impactRadius: 2.8,
    impactMult: 1.4,
    impactKnock: 0,
    impactStun: 0,
  },
  /** 大招：旋風迴旋斬，以自己為中心揮劍旋轉，周圍敵人持續受傷（可以邊轉邊走） */
  whirlwind: {
    name: '旋風迴旋斬',
    cooldown: 30,
    duration: 4,
    radius: 3.4,
    tick: 0.25,
    damageMult: 0.55,
    /** 2026-12-07 使用者：旋風不外推（0＝不推） */
    knockback: 0,
    /** 2026-12-03 使用者：取消施放條件，範圍內有敵人就轉 */
  },
};

/** 弓箭手（打，物理遠程）：2026-12-04 使用者定案。單體快速射擊，元素石讓箭帶燃燒／凍結 */
export const ARCHER = {
  name: '弓箭手',
  title: '人類・王國弓兵',
  maxHp: 220,
  atk: 34,
  speed: 6.2,
  radius: 0.45,
  growth: { atk: 3, maxHp: 12, armor: 0 },
  /** 普攻・元素箭矢：單體、追蹤 */
  basic: {
    name: '元素箭矢',
    interval: 0.3,
    /** 鷹眼 0 級時的射程（從角色中心算到敵人邊緣） */
    range: 8,
    damageMult: 1.0,
    projectileSpeed: 24,
  },
  /** 鷹眼（被動）：每級攻擊範圍 +4/15≈0.267（2026-12-07 技能上限改 15 級：15 級＝改版前 10 級的 +4；原本每級 +0.4） */
  eagleEye: { name: '鷹眼', rangePerLevel: 4 / 15 },
  /** 藥水狂熱（增益）：持續 15 秒、冷卻 30 秒（不隨等級縮短，等級提高的是攻速）
   *  2026-12-07 使用者定：本體最高 +60%，其餘由天賦補到 +100%；同日技能上限改 15 級，表格攤成 15 級
   *  （1 級 10%、15 級 60%，前期偏強：每級 +6/6/5/5/4/4/3/3/3/3/2/2/2/2%） */
  frenzy: { name: '藥水狂熱', duration: 15, cooldown: 30, bonus: [0.1, 0.16, 0.22, 0.27, 0.32, 0.36, 0.4, 0.43, 0.46, 0.49, 0.52, 0.54, 0.56, 0.58, 0.6] },
  /** 翻滾射擊：翻滾後射出 3 支箭。
   *  自動施放（2026-12-07 使用者定）：翻向最近的敵人，但落點和牠保持 keepRatio × 射程（約 4～6 公尺），不衝進怪物群；
   *  已經比這距離近就往遠離牠的方向翻。手動按鍵時往滑鼠位置翻 */
  tumble: {
    name: '翻滾射擊',
    cooldown: 8,
    distance: 4.5,
    /** 翻滾速度（4.5 公尺約 0.3 秒） */
    speed: 15,
    arrows: 3,
    damageMult: 1.2,
    /** 自動翻滾時落點與最近敵人保持的距離＝射程 × 這個比例 */
    keepRatio: 0.5,
    /** 離保持距離不到這麼遠就不往前翻（改往遠離方向翻），避免原地小碎步 */
    minAdvance: 1,
  },
  /** 大招・索命箭：持續 30 秒、冷卻 60 秒；期間每支箭自動追蹤、造成 3 次傷害 */
  deathArrow: {
    name: '索命箭',
    cooldown: 60,
    duration: 30,
    hits: 3,
    /** 同一支箭兩次傷害之間的間隔 */
    hitGap: 0.15,
    /** 每次傷害的倍率（再乘大招等級倍率） */
    damageMult: 0.8,
  },
};

/** 祭司・米拉（補，也要有傷害）：2026-12-05 使用者定案技能，數值 2026-12-06 暫定 */
export const PRIEST = {
  name: '祭司',
  title: '人類・大聖堂',
  maxHp: 200,
  atk: 36,
  speed: 5.8,
  radius: 0.45,
  growth: { atk: 3, maxHp: 12, armor: 0 },
  /** 普攻・聖光彈：遠程單體，聖屬性 */
  basic: { name: '聖光彈', interval: 0.45, range: 7, damageMult: 1.0, projectileSpeed: 15 },
  /** 聖光束：治療範圍內的友方（含召喚物）；女神只回一般角色的 2%（使用者特例） */
  holyBeam: { name: '聖光束', cooldown: 8, radius: 7, healMult: 1.6, goddessRatio: 0.02 },
  /** 懲戒術：對目標周圍的敵人造成傷害（2026-12-07：命中僵直、聖光束等級聯動都移到天賦） */
  smite: { name: '懲戒術', cooldown: 5, range: 8, radius: 2.8, damageMult: 2.0 },
  /** 治癒之風：連鎖跳 5 次（一人時只跳一次）；跳躍範圍＝攻擊範圍 × 2 */
  healWind: { name: '治癒之風', cooldown: 12, hops: 5, hopGap: 0.22, healMult: 1.0 },
  /** 絕招・神聖祝福：補滿生命並無敵 8 秒 */
  /** 2026-12-07 使用者：無敵時間 8 秒太久 → 本體 3 秒；天賦「恩典延長」每級 +0.6 秒，最多到 6 秒（sanctuaryMaxDuration） */
  sanctuary: { name: '神聖祝福', cooldown: 60, duration: 3, maxDuration: 6 },
};

/** 治癒之風的跳躍範圍（攻擊範圍的 2 倍） */
export const HEAL_WIND_HOP_RANGE = PRIEST.basic.range * 2;

export const HEROES: Record<HeroKind, HeroBase> = {
  fireMage: FIRE_MAGE,
  knightLeon: KNIGHT_LEON,
  archer: ARCHER,
  priest: PRIEST,
};

/** 可選的英雄（開始畫面順序） */
export const PLAYABLE_HEROES: HeroKind[] = ['fireMage', 'knightLeon', 'archer', 'priest'];
