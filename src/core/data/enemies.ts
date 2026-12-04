import type { EnemyKind } from '../types';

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
}

/** 菁英：同種敵人的強化版 */
export const ELITE = {
  namePrefix: '精銳',
  hp: 8,
  atk: 2,
  radius: 1.35,
  knockResist: 0.6,
  stunResist: 0.4,
  gold: 25,
  exp: 25,
};

/** Boss 技能數值 */
export const BOSS_SKILL = {
  /** 旋風斧：冷卻、持續、範圍、每次傷害間隔與倍率 */
  spinCooldown: 8,
  spinDuration: 2.2,
  spinRadius: 3,
  spinTick: 0.35,
  spinMult: 0.6,
  /** 英雄進到這個距離內才會開始轉 */
  spinTrigger: 4,
};

/** 2026-12-04 使用者：怪物攻擊速度加快，逼玩家買裝備 → 所有敵人（含 Boss）的攻擊間隔 × 這個倍率 */
export const ENEMY_ATTACK_CD_MULT = 0.7;

export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  orcGrunt: {
    name: '獸人戰士',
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
  /** 第一章 Boss：獸人族英雄（血越少攻擊越高，會用旋風斧） */
  orcBerserker: {
    name: '獸人狂戰士',
    maxHp: 7000,
    atk: 40,
    speed: 2.6,
    radius: 1.2,
    range: 0.8,
    attackCd: 1.3,
    ranged: false,
    knockResist: 0.95,
    stunResist: 0.85,
    gold: 300,
    exp: 0,
  },
};
