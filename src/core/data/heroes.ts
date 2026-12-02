import type { HeroKind } from '../types';

export interface HeroDef {
  name: string;
  maxHp: number;
  atk: number;
  speed: number;
  radius: number;
  basic: {
    name: string;
    interval: number;
    range: number;
    damageMult: number;
    projectileSpeed: number;
    splash: number;
  };
  fireArrow: {
    name: string;
    cooldown: number;
    range: number;
    castTime: number; // 詠唱
    count: number;
    interval: number; // 每發間隔
    flightTime: number; // 飛行時間
    damageMult: number;
    knockback: number; // 擊退初速
    stun: number; // 僵直秒數
    skyHeight: number;
  };
}

export const HEROES: Record<HeroKind, HeroDef> = {
  fireMage: {
    name: '火焰法師',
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
      castTime: 0.55,
      count: 5,
      interval: 0.09,
      flightTime: 0.2,
      damageMult: 1.0,
      knockback: 5,
      stun: 0.45,
      skyHeight: 5.5,
    },
  },
};
