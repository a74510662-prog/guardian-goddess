// 各英雄的技能列表（普攻、技能 1～3、絕招）：總覽頁與天賦頁共用
import { ARCHER, FIRE_MAGE, KNIGHT_LEON, PRIEST } from '../core/data/heroes';
import type { HeroKind } from '../core/types';
import { ICONS } from '../assets/manifest';

/** 總覽頁的技能列表（普攻、技能 1～3、絕招） */
export const SKILLS: Record<HeroKind, { key: string; name: string; icon: string }[]> = {
  fireMage: [
    { key: 'fireball', name: FIRE_MAGE.basic.name, icon: ICONS.fireball },
    { key: 'fireArrow', name: FIRE_MAGE.fireArrow.name, icon: ICONS.fireArrow },
    { key: 'fireStorm', name: FIRE_MAGE.fireStorm.name, icon: ICONS.fireStorm },
    { key: 'fireNova', name: FIRE_MAGE.fireNova.name, icon: ICONS.fireNova },
    { key: 'phoenix', name: FIRE_MAGE.phoenix.name, icon: ICONS.phoenix },
  ],
  knightLeon: [
    { key: 'slash', name: KNIGHT_LEON.slash.name, icon: ICONS.holySlash },
    { key: 'taunt', name: KNIGHT_LEON.taunt.name, icon: ICONS.shieldTaunt },
    { key: 'shieldThrow', name: KNIGHT_LEON.shieldThrow.name, icon: ICONS.shieldThrow },
    { key: 'shieldCharge', name: KNIGHT_LEON.shieldCharge.name, icon: ICONS.shieldCharge },
    { key: 'whirlwind', name: KNIGHT_LEON.whirlwind.name, icon: ICONS.whirlwind },
  ],
  archer: [
    { key: 'arrow', name: ARCHER.basic.name, icon: ICONS.archerArrow },
    { key: 'eagleEye', name: ARCHER.eagleEye.name, icon: ICONS.eagleEye },
    { key: 'frenzy', name: ARCHER.frenzy.name, icon: ICONS.frenzy },
    { key: 'tumble', name: ARCHER.tumble.name, icon: ICONS.tumble },
    { key: 'deathArrow', name: ARCHER.deathArrow.name, icon: ICONS.deathArrow },
  ],
  priest: [
    { key: 'holyBolt', name: PRIEST.basic.name, icon: ICONS.priestBolt },
    { key: 'holyBeam', name: PRIEST.holyBeam.name, icon: ICONS.holyBeam },
    { key: 'smite', name: PRIEST.smite.name, icon: ICONS.smite },
    { key: 'healWind', name: PRIEST.healWind.name, icon: ICONS.healWind },
    { key: 'sanctuary', name: PRIEST.sanctuary.name, icon: ICONS.sanctuary },
  ],
};
