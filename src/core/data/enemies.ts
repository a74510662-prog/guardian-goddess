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

export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  orcGrunt: {
    name: '獸人戰士',
    maxHp: 60,
    atk: 8,
    speed: 2.7,
    radius: 0.5,
    range: 0.5,
    attackCd: 1.0,
    ranged: false,
    knockResist: 0,
    stunResist: 0,
    gold: 3,
    exp: 5,
  },
  orcAxe: {
    name: '獸人投斧手',
    maxHp: 42,
    atk: 7,
    speed: 2.4,
    radius: 0.45,
    range: 6,
    attackCd: 1.7,
    ranged: true,
    projectileSpeed: 10,
    knockResist: 0,
    stunResist: 0,
    gold: 4,
    exp: 6,
  },
  earthElemental: {
    name: '土元素',
    maxHp: 260,
    atk: 22,
    speed: 1.6,
    radius: 0.9,
    range: 0.6,
    attackCd: 1.6,
    ranged: false,
    knockResist: 0.75,
    stunResist: 0.5,
    gold: 12,
    exp: 20,
  },
};
