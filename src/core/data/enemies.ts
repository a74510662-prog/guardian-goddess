import type { EnemyKind } from '../types';
import { ARMOR_K } from '../constants';

export interface EnemyDef {
  name: string;
  maxHp: number;
  atk: number;
  speed: number;
  radius: number;
  range: number; // 攻擊距離（從邊緣算）
  attackCd: number;
  ranged: boolean;
  projectileSpeed?: number;
  knockResist: number;
  stunResist: number;
  gold: number;
  exp: number;
  /** 護甲（沒寫＝一般 ENEMY_ARMOR.normal，菁英用 ELITE.armor） */
  armor?: number;
}

/**
 * 敵人護甲（2026-12-07 使用者選方案 B：所有敵人都有護甲，騎士普攻天賦「破甲」可削減）。
 * 公式和英雄一樣：實際傷害＝原傷害 × ARMOR_K ÷ (ARMOR_K＋護甲)。
 * 為了不改變現有難度，生命上限乘上同樣的比例補償（沒破甲時打起來和加護甲前一樣）。
 */
export const ENEMY_ARMOR = { normal: 15, elite: 25, boss: 40 };

/** 護甲 → 生命上限補償倍率（護甲 15＝×0.8、25＝×0.71、40＝×0.6） */
export function armorHpComp(armor: number): number {
  return ARMOR_K / (ARMOR_K + Math.max(0, armor));
}

/**
 * 敵人魔法防禦（2026-12-07 難度效果定案）：公式同護甲（ARMOR_K ÷（ARMOR_K＋值）），減免法術類傷害；
 * 基礎值同護甲（一般 15、菁英 25、Boss 40，野怪照牠的護甲值）。
 * 加魔法防禦前，護甲是減免「所有」傷害、生命上限再乘 armorHpComp 補償；現在護甲只擋物理、魔法防禦擋法術，
 * 兩者基礎值相同 → 法術打起來仍是同一個減免比例，同一份生命補償就抵銷兩邊，不用再額外補償（不會讓物理職業變簡單）。
 */
export const ENEMY_MDEF_RATIO = 1;

/** 基礎護甲＋難度倍率 → 實際護甲、魔法防禦 */
export function enemyDefense(baseArmor: number, diffMult = 1): { armor: number; mdef: number } {
  return { armor: baseArmor * diffMult, mdef: baseArmor * ENEMY_MDEF_RATIO * diffMult };
}

/** 菁英：同種敵人的強化版 */
export const ELITE = {
  namePrefix: '精銳',
  hp: 8,
  atk: 2,
  radius: 1.35,
  knockResist: 0.6,
  stunResist: 0.4,
  armor: ENEMY_ARMOR.elite,
  gold: 25,
  exp: 25,
};

/** Boss 獸人戰士（2026-12-04 使用者設計，數值暫定、實測後再調）。每個招式出手前都先在地上顯示預警範圍 */
export const BOSS = {
  /** 普攻：流血，每層每秒 攻擊力 × bleedMult，持續 bleedTime 秒，最多 bleedMax 層 */
  bleedMult: 0.15,
  bleedTime: 4,
  bleedMax: 3,
  /** 技能 1 丟擲斧頭（紅斧）：丟向射程內最遠的英雄；預警 throwWarn 秒→飛行 throwFlight 秒；
   *  落地打中 throwHitRadius 內（攻擊力 × throwMult），之後停留 axeStay 秒，危險區 axeRadius 內每 axeTick 秒 攻擊力 × axeMult；
   *  Boss 會高速（速度 × fetchSpeed）衝去撿回，撿到就重置冷卻（只等 fetchCd 秒） */
  throwRange: 12,
  throwMinRange: 4,
  throwWarn: 0.6,
  throwFlight: 0.45,
  throwHitRadius: 1.5,
  throwMult: 1.5,
  axeStay: 3,
  axeRadius: 2,
  axeTick: 0.5,
  axeMult: 0.3,
  fetchSpeed: 2.5,
  throwCd: 8,
  fetchCd: 1.5,
  /** 技能 2 鎖鏈斧頭（藍斧）：英雄進到 chainTrigger 內；預警 chainWarn 秒→揮轉 chainTime 秒，半徑 chainRadius 內每 chainTick 秒 攻擊力 × chainMult */
  chainTrigger: 3.5,
  chainWarn: 0.6,
  chainTime: 1.5,
  chainRadius: 4,
  chainTick: 0.3,
  chainMult: 0.5,
  chainCd: 10,
  /** 技能 3 雙斧跳砍：跳向 jumpRange 內的英雄（離太近不跳）；預警 jumpWarn 秒（紅圈鎖定位置）→跳躍 jumpTime 秒；
   *  落點 jumpRadius 內 攻擊力 × jumpMult、暈眩 jumpStun 秒 */
  jumpRange: 10,
  jumpMinRange: 3,
  jumpWarn: 0.8,
  jumpTime: 0.4,
  jumpRadius: 1.8,
  jumpMult: 4,
  jumpStun: 1.5,
  jumpCd: 12,
  /** 絕招 龍捲風：血量 tornadoHp 以下開始用，之後每 tornadoCd 秒；預警 tornadoWarn 秒→持續 tornadoTime 秒，
   *  速度 × tornadoSpeed 追英雄，半徑 tornadoRadius 內每 tornadoTick 秒 攻擊力 × tornadoMult，並把英雄往中心吸 */
  tornadoHp: 0.5,
  tornadoCd: 30,
  tornadoWarn: 0.8,
  tornadoTime: 5,
  tornadoSpeed: 2,
  tornadoRadius: 3.5,
  tornadoTick: 0.25,
  tornadoMult: 0.4,
  tornadoPull: 1.5,
  /** 出場後第一次能出招的時間 */
  firstSkillDelay: 3,
  /** 2026-12-04 使用者：Boss 遠離溫泉——溫泉中心這個半徑內不會進去，也不會鎖定裡面的英雄／召喚物 */
  springAvoid: 8,
};

/**
 * 第 10 波 Boss 祖靈薩滿（2026-12-08 使用者定案照藍圖提案實作；數值是實作起點，之後由模擬調）。
 * 「生命 %」都是她自己的生命上限。每招出手前地上先顯示預警範圍；範圍招式只打英雄（不傷女神）。
 */
export const SHAMAN_BOSS = {
  /** 中距離站位：和最近的英雄保持 keepDist（從邊緣算，給 ENEMIES.range）；英雄貼到 retreatTrigger 內就後退一步（retreatTime 秒，冷卻 retreatCd） */
  keepDist: 6,
  retreatTrigger: 3.5,
  retreatTime: 0.6,
  retreatCd: 3,
  /** 普攻・魂體轉換：射程 basicRange；預警小圈 basicRadius、basicWarn 秒（位置鎖定）後魂火落下 */
  basicRange: 7,
  basicCd: 1.4,
  basicWarn: 0.5,
  basicRadius: 1.0,
  basicMult: 1.0,
  /** 被動・魂盾：普攻命中英雄每下 +3% 生命，上限 15% */
  shieldPerHit: 0.03,
  shieldCap: 0.15,
  /** 魂盾總量上限（2026-12-08 使用者定）：整場疊出的魂盾加總最多＝自身最大生命 ×此比例，用完不再疊（治療之潮照舊） */
  shieldTotalCap: 1.0,
  /** 治療之潮：盾 ≥ 9% 才放；中心預警圈；消耗全部護盾 → 小兵回 盾×2、其他 Boss 回 盾×1（每次最多對方生命 10%）、自己回 盾×0.5 */
  tideMinShield: 0.09,
  tideCd: 10,
  tideWarn: 1.2,
  tideRadius: 8,
  tideMinion: 2,
  tideBoss: 1,
  tideSelf: 0.5,
  tideCap: 0.1,
  /** 靈魂連結：圈內最多 linkMax 隻小兵與其他 Boss，linkTime 秒；被連結的少受 linkShare 傷害、轉給她；
   *  她每吃到 linkAtkStep 生命的連結傷害攻擊 +linkAtkPer（最多 +linkAtkMax）；距離超過 linkBreak 斷線 */
  linkCd: 18,
  linkWarn: 0.8,
  linkRadius: 7,
  linkMax: 8,
  linkTime: 8,
  linkShare: 0.4,
  linkBreak: 10,
  linkAtkStep: 0.02,
  linkAtkPer: 0.05,
  linkAtkMax: 0.5,
  /** 血魄圖騰（敵人版，2026-12-08 使用者：可以被打）：插在 totemRange 內最近英雄的位置；每 1 秒打圈內英雄 攻擊×0.4，
   *  每打中一位英雄：插它的 Boss 回 1%、圈內小兵各回 2%。圖騰生命＝Boss 生命上限 5%、護甲 0、不吃控場、沒有獎勵 */
  totemCd: 14,
  totemMax: 2,
  totemRange: 10,
  totemWarn: 1.0,
  totemRadius: 3.5,
  totemTime: 12,
  totemTick: 1,
  totemMult: 0.4,
  totemHp: 0.05,
  totemBossHeal: 0.01,
  totemMinionHeal: 0.02,
  /** 絕招・魂靈復甦：半血以下第一次立刻放，之後冷卻 40 秒；圈內最近 10 秒死掉的獸人小兵復活（60% 生命、最多 12 隻），
   *  她和圈內其他 Boss 得到 20% 護盾（10 秒）。預警期間被暈眩／擊退／僵直命中 → 打斷，冷卻改 20 秒 */
  reviveHp: 0.5,
  reviveCd: 40,
  reviveWarn: 1.5,
  reviveRadius: 8,
  reviveWindow: 10,
  reviveHpRatio: 0.6,
  reviveMax: 12,
  reviveShield: 0.2,
  reviveShieldTime: 10,
  reviveCutCd: 20,
  firstSkillDelay: 3,
};

/**
 * 第 15 波 Boss 咒幻師（2026-12-08 使用者定案照藍圖提案實作；獸化改「半血後永久變夜影狼」、
 * 狼形弱點用「月嚎破綻」（不做護甲減半）、加入「夜影撲擊」。數值是實作起點）。
 */
export const HEXER_BOSS = {
  keepDist: 7,
  retreatTrigger: 4,
  retreatTime: 0.6,
  retreatCd: 3,
  /** 普攻・靈魂奉獻 */
  basicRange: 7,
  basicCd: 1.3,
  basicWarn: 0.6,
  basicRadius: 1.5,
  basicMult: 1.0,
  /** 被動・奉獻印記：她身邊 markRadius 內的獸人小兵死亡 → 靈魂爆裂（只打英雄、不連鎖；同一位英雄 burstWindow 秒內最多 burstLimit 次）＋機率召喚幽魂狼 */
  markRadius: 10,
  burstWarn: 0.6,
  burstRadius: 1.8,
  burstMult: 0.6,
  burstLimit: 3,
  burstWindow: 0.5,
  /** 敵方幽魂狼：生命＝她生命上限 3%、攻擊＝她攻擊 30%、移速 6、存在 6 秒；每隻 Boss 最多 6 隻；不打女神 */
  wolfChance: 0.25,
  wolfMax: 6,
  wolfHp: 0.03,
  wolfAtk: 0.3,
  wolfSpeed: 6,
  wolfTime: 6,
  /** 奉獻詛咒：最近英雄（curseRange 內）腳下預警圈；命中 攻擊×1.5 並「被詛咒」5 秒：受到的治療 −50%、移速 −20% */
  curseCd: 9,
  curseRange: 12,
  curseWarn: 1.0,
  curseRadius: 3,
  curseMult: 1.5,
  curseTime: 5,
  curseHeal: 0.5,
  curseSlow: 0.2,
  /** 熱血狂熱：中心紅色預警圈；圈內小兵、幽魂狼、其他 Boss 攻速／移速 +30% 6 秒；她 6 秒內共扣 6% 生命（不會扣死） */
  frenzyCd: 15,
  frenzyWarn: 0.8,
  frenzyRadius: 8,
  frenzyBonus: 0.3,
  frenzyTime: 6,
  frenzyCost: 0.06,
  /** 絕招・幻化獸身：半血以下放一次（整場一次），預警後衝擊波 攻擊×1.0，之後永久夜影狼；變身時洗掉身上所有減益 */
  shiftHp: 0.5,
  shiftWarn: 1.2,
  shiftRadius: 4,
  shiftMult: 1.0,
  /** 夜影狼：移速、近戰距離（從邊緣算） */
  wolfFormSpeed: 5.0,
  wolfFormRange: 0.6,
  /** 普攻・夜影狼爪：前方 90° 扇形半徑 2.5 */
  clawRadius: 2.5,
  clawArc: Math.PI / 2,
  clawWarn: 0.4,
  clawMult: 1.2,
  clawCd: 0.9,
  /** 夜影撲擊：4～9 公尺內的英雄，直線預警（寬 1.5）後撲過去 */
  pounceCd: 10,
  pounceMin: 4,
  pounceMax: 9,
  pounceWidth: 1.5,
  pounceWarn: 0.8,
  pounceTime: 0.25,
  pounceMult: 1.6,
  /** 被動・獸－狂熱：每秒攻速 +3%（最多 +45%），被暈眩／擊退／僵直命中歸零 */
  beastPerSec: 0.03,
  beastMax: 0.45,
  /** 月嚎破綻（取代原提案的獸化護甲減半；護甲／魔防維持 40）：每 15 秒（第一次變身後 8 秒）嚎叫，預警 1.0 秒，
   *  半徑 5 內英雄 攻擊×0.8 並擊退；之後 3 秒破綻：不能動、不能攻擊、受到的傷害 +50%。預警中被控場 → 不出傷害、直接進破綻 */
  howlCd: 15,
  howlFirst: 8,
  howlWarn: 1.0,
  howlRadius: 5,
  howlMult: 0.8,
  howlKnock: 2.5,
  breachTime: 3,
  breachVuln: 0.5,
  /** 舊提案的「獸化護甲／魔防 −50%」保留成常數（1＝不減；使用者 2026-12-08 改用月嚎破綻，不做減半） */
  wolfDefMult: 1,
  firstSkillDelay: 3,
};

/** 2026-12-04 使用者：怪物攻擊速度加快，逼玩家買裝備 → 所有敵人（含 Boss）的攻擊間隔 × 這個倍率 */
export const ENEMY_ATTACK_CD_MULT = 0.7;

/** 野區（2026-12-05 使用者定：金幣經驗＝菁英的 3 倍、死後 45 秒各自重生、不主動攻擊、離開範圍回出生點補滿血、
 *  每殺一隻本場掉寶機率 +10%；其他數字照藍圖建議暫定） */
export const CAMP = {
  /** 每個據點放什麼、幾隻 */
  // 2026-12-05 使用者：野豬、苔狼都 3 隻並排，中間那隻是菁英（體型大、發金光），兩旁是體型較小的跟班；只有菁英（和野豬王）給掉寶增益
  mobs: { A: { kind: 'crystalBoar', count: 3 }, B: { kind: 'mossWolf', count: 3 }, C: { kind: 'boarKing', count: 1 } } as const,
  /** 並排時每隻的間距（公尺） */
  spacing: 3,
  /** 野怪或牠追的英雄離開據點中心超過這個距離就放棄、走回去 */
  leash: 12,
  respawn: 45,
  lootPerKill: 0.1,
  /** 2026-12-05 野豬王卡在樹林：野怪不離開據點範圍；英雄站在據點外超過這麼久（秒）→ 野怪放棄、回家補滿血 */
  outGiveUp: 3,
  /** 野豬王技能「野豬突擊」（2026-12-05 使用者）：先在地上顯示直線預警，時間到沿直線衝刺，路徑上的英雄受傷（每次衝刺每人一次） */
  charge: { cooldown: 9, firstDelay: 2.5, warn: 1.1, length: 11, width: 2.6, speed: 20, mult: 2 },
  /** 走回出生點的速度倍率 */
  returnSpeed: 1.8,
  /** 出生點離據點中心多遠（多隻時排成一圈） */
  ring: 2.6,
  /** 等級成長（2026-12-05 使用者同意藍圖建議）：等級＝出生時的波數；每級血 ×1.08、攻 ×1.05（和一般敵人每波一樣），金幣經驗每級 +10% */
  perLevelHp: 1.08,
  perLevelAtk: 1.05,
  perLevelReward: 0.1,
};

export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  orcGrunt: {
    name: '獸人步兵',
    maxHp: 22,
    atk: 3,
    speed: 2.7,
    radius: 0.5,
    range: 0.5,
    attackCd: 1.0,
    ranged: false,
    knockResist: 0,
    stunResist: 0,
    gold: 2,
    exp: 2,
  },
  orcAxe: {
    name: '獸人投斧手',
    maxHp: 16,
    atk: 3,
    speed: 2.4,
    radius: 0.45,
    range: 6,
    attackCd: 1.7,
    ranged: true,
    projectileSpeed: 10,
    knockResist: 0,
    stunResist: 0,
    gold: 2,
    exp: 2,
  },
  earthElemental: {
    name: '土元素',
    maxHp: 110,
    atk: 8,
    speed: 1.6,
    radius: 0.9,
    range: 0.6,
    attackCd: 1.6,
    ranged: false,
    knockResist: 0.75,
    stunResist: 0.5,
    gold: 6,
    exp: 6,
  },
  /** 第一章 Boss：獸人戰士（雙斧女戰士，2026-12-04 使用者設計；技能見 BOSS） */
  orcBerserker: {
    name: '獸人戰士',
    maxHp: 24000, // 2026-12-04 使用者：Boss 血量 ×3（8000→24000）
    atk: 40,
    speed: 3.2,
    radius: 1.2,
    range: 0.8,
    attackCd: 1.3,
    ranged: false,
    knockResist: 0.95,
    stunResist: 0.85,
    armor: ENEMY_ARMOR.boss,
    gold: 300,
    exp: 0,
  },
  /** 第 10 波 Boss：祖靈薩滿（2026-12-08，招式見 SHAMAN_BOSS；生命／攻擊照 Boss 波表 waves.ts） */
  orcShaman: {
    name: '祖靈薩滿', maxHp: 9000, atk: 25, speed: 3.0, radius: 1.1, range: 6, attackCd: 1.4, ranged: false,
    knockResist: 0.95, stunResist: 0.85, armor: ENEMY_ARMOR.boss, gold: 150, exp: 0,
  },
  /** 第 15 波 Boss：咒幻師（2026-12-08，招式見 HEXER_BOSS） */
  orcHexer: {
    name: '咒幻師', maxHp: 14000, atk: 35, speed: 3.2, radius: 1.1, range: 7, attackCd: 1.3, ranged: false,
    knockResist: 0.95, stunResist: 0.85, armor: ENEMY_ARMOR.boss, gold: 225, exp: 0,
  },
  /** 咒幻師召喚的敵方幽魂狼（生命、攻擊照咒幻師換算；沒有獎勵） */
  ghostWolf: {
    name: '幽魂狼', maxHp: 100, atk: 5, speed: 6, radius: 0.6, range: 0.5, attackCd: 1.0, ranged: false,
    knockResist: 0.2, stunResist: 0, armor: 0, gold: 0, exp: 0,
  },
  /** 祖靈薩滿的血魄圖騰（敵人版可以被打；生命＝Boss 5%、護甲 0、不吃控場、沒有獎勵） */
  bloodTotem: {
    name: '血魄圖騰', maxHp: 100, atk: 0, speed: 0, radius: 0.5, range: 0, attackCd: 99, ranged: false,
    knockResist: 1, stunResist: 1, armor: 0, gold: 0, exp: 0,
  },
  // ---- 第 1 章野區野怪（2026-12-05，A、B 約第 3 波菁英，C 是 A 的 3 倍血；獎勵＝菁英 25 的 3 倍，野豬王再 ×2）
  //      2026-12-05 使用者：血量 ×5、傷害 ×2 ----
  crystalBoar: {
    name: '結晶野豬', maxHp: 1100, atk: 14, speed: 3.0, radius: 0.8, range: 0.6, attackCd: 1.4, ranged: false,
    knockResist: 0.5, stunResist: 0.3, gold: 75, exp: 75, armor: ENEMY_ARMOR.elite,
  },
  mossWolf: {
    name: '苔狼', maxHp: 800, atk: 12, speed: 4.0, radius: 0.7, range: 0.6, attackCd: 1.1, ranged: false,
    knockResist: 0.3, stunResist: 0.2, gold: 75, exp: 75, armor: ENEMY_ARMOR.elite,
  },
  boarKing: {
    // 2026-12-05 使用者：野豬王血 ×10、傷害 ×2（3300/28 → 33000/56）
    name: '野豬王', maxHp: 33000, atk: 56, speed: 2.8, radius: 1.3, range: 0.8, attackCd: 1.8, ranged: false,
    knockResist: 0.85, stunResist: 0.6, gold: 150, exp: 150, armor: ENEMY_ARMOR.boss,
  },
};
