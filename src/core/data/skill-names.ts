// 傷害統計用：技能代號 → 中文名（2026-12-06 結算畫面）。
// 召喚物、附加效果都歸到產生它的技能／裝備：火鳳凰吐息與復活爆炸＝火鳳凰；燃燒地面＝火焰燃燒彈。
import { ARCHER, FIRE_MAGE, KNIGHT_LEON, PRIEST } from './heroes';

const NAMES: Record<string, string> = {
  // 火焰法師
  fireball: FIRE_MAGE.basic.name,
  fireArrow: FIRE_MAGE.fireArrow.name,
  fireStorm: FIRE_MAGE.fireStorm.name,
  fireNova: FIRE_MAGE.fireNova.name,
  phoenix: FIRE_MAGE.phoenix.name,
  fireBomb: FIRE_MAGE.fireBomb.name,
  burnGround: FIRE_MAGE.fireBomb.name,
  // 騎士團長
  slash: KNIGHT_LEON.slash.name,
  taunt: KNIGHT_LEON.taunt.name,
  shieldThrow: KNIGHT_LEON.shieldThrow.name,
  shieldCharge: KNIGHT_LEON.shieldCharge.name,
  whirlwind: KNIGHT_LEON.whirlwind.name,
  // 弓箭手
  arrow: ARCHER.basic.name,
  tumble: ARCHER.tumble.name,
  deathArrow: ARCHER.deathArrow.name,
  // 祭司
  holyBolt: PRIEST.basic.name,
  smite: PRIEST.smite.name,
  holyBeam: PRIEST.holyBeam.name,
  healWind: PRIEST.healWind.name,
  sanctuary: PRIEST.sanctuary.name,
  // 生命恢復來源（2026-12-06 結算畫面）
  spring: '溫泉',
  potion: '藥水',
  regen: '每秒回血（裝備）',
  // 元素石（裝備效果）
  burn: '火原石・燃燒',
  shatter: '冰原石・碎裂',
  // 天賦（2026-12-07）
  mageBurn: '法師燃燒',
  wildfire: '野火',
  restLight: '安息之光',
  judgment: '審判',
  lingerLight: '持續聖光',
};

/** 統計時要合併的代號（同一個技能的不同部分） */
const MERGE: Record<string, string> = { burnGround: 'fireBomb' };

/** 統計用的技能代號（合併同技能的不同部分） */
export function statSkillKey(skill: string): string {
  return MERGE[skill] ?? skill;
}

/** 技能中文名；不認得的顯示「其他」，不讓英文 key 出現在畫面上 */
export function skillDisplayName(skill: string): string {
  return NAMES[skill] ?? '其他';
}
