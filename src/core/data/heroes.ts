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
}

export const FIRE_MAGE = {
  name: '火焰法師',
  title: '人類・王立魔法學院',
  maxHp: 320,
  atk: 42,
  speed: 6,
  radius: 0.45,
  basic: {
    name: '火球',
    interval: 0.6,
    range: 9,
    damageMult: 0.7,
    projectileSpeed: 16,
    splash: 1.4,
  },
  fireArrow: {
    name: '火焰箭',
    cooldown: 6,
    range: 11,
    castTime: 0.55, // 詠唱
    count: 5,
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
    /** 附近要有敵人才會施放 */
    range: 9,
    duration: 6,
    radius: 1.7,
    /** 龍捲風移動速度（比大部分敵人快） */
    speed: 4.5,
    /** 龍捲風每次換目標時，找自己周圍多遠內的敵人 */
    seekRange: 9,
    tickInterval: 0.3,
    damageMult: 0.4,
    /** 把周圍敵人往中心吸的力道 */
    pull: 1.6,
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
  slash: {
    name: '聖劍橫斬',
    interval: 0.65,
    /** 從騎士邊緣算到敵人邊緣的攻擊距離 */
    range: 2.6,
    /** 扇形半角（度） */
    halfArc: 65,
    damageMult: 1.0,
    /** 每第 N 下是重擊：傷害較高並擊退＋僵直 */
    heavyEvery: 3,
    heavyMult: 1.3,
    knockback: 8,
    stun: 0.3,
  },
  taunt: {
    name: '挑釁之盾',
    cooldown: 7,
    radius: 6.5,
    duration: 3,
    /** 期間自己受到的傷害減少比例 */
    reduce: 0.4,
  },
};

export const HEROES: Record<HeroKind, HeroBase> = {
  fireMage: FIRE_MAGE,
  knightLeon: KNIGHT_LEON,
};

/** 可選的英雄（開始畫面順序） */
export const PLAYABLE_HEROES: HeroKind[] = ['fireMage', 'knightLeon'];
