// 素材清單：遊戲裡用到的圖片都從這裡載入。
// 圖片依種族放在 public/assets/packs/<種族>/ 的模組包裡（說明見 packs.ts 與各資料夾的 README）。
// 換美術時只要把新圖放進對應資料夾、檔名相同就會直接替換；尺寸不同時調整這裡的 height / footY。
// 角色圖一律畫「朝右」，朝左時程式自動翻轉。
import { packUrl } from './packs';

export interface SpriteAsset {
  url: string;
  /** 在遊戲世界中顯示的高度（單位：公尺） */
  height: number;
  /** 圖片中「腳底」的位置（0 = 圖片最下緣，0.1 = 往上 10%） */
  footY: number;
  /** 影子半徑 */
  shadow: number;
}

const base = import.meta.env.BASE_URL;

export const SPRITES = {
  // 人類模組包
  fireMage: { url: packUrl('human', 'heroes', 'fire_mage.svg'), height: 2.0, footY: 0.06, shadow: 0.55 },
  /** 守護對象：光輝女神的化身（活體） */
  statueRadiance: { url: packUrl('human', 'guardian', 'radiance_goddess.svg'), height: 4.4, footY: 0.02, shadow: 0 },
  npcItem: { url: packUrl('human', 'npcs', 'npc_item.svg'), height: 2.0, footY: 0.06, shadow: 0.6 },
  npcWeapon: { url: packUrl('human', 'npcs', 'npc_weapon.svg'), height: 2.1, footY: 0.06, shadow: 0.6 },
  npcArmor: { url: packUrl('human', 'npcs', 'npc_armor.svg'), height: 2.1, footY: 0.06, shadow: 0.6 },
  // 獸人族模組包（第 1 章的敵人）
  orcGrunt: { url: packUrl('orc', 'monsters', 'orc_grunt.svg'), height: 1.9, footY: 0.06, shadow: 0.6 },
  orcAxe: { url: packUrl('orc', 'monsters', 'orc_axe.svg'), height: 1.8, footY: 0.06, shadow: 0.5 },
  throwAxe: { url: packUrl('orc', 'monsters', 'throw_axe.svg'), height: 0.7, footY: 0.5, shadow: 0.2 },
  // 元素精靈模組包（第 1 章的敵人）
  earthElemental: { url: packUrl('elemental', 'monsters', 'earth_elemental.svg'), height: 3.0, footY: 0.05, shadow: 1.1 },
} satisfies Record<string, SpriteAsset>;

export type SpriteKey = keyof typeof SPRITES;

/** 英雄頭像（正方形） */
export const PORTRAITS = {
  fireMage: packUrl('human', 'portraits', 'fire_mage.svg'),
} as const;

/** 技能圖示（正方形） */
export const ICONS = {
  fireball: packUrl('human', 'skills', 'fireball.svg'),
  fireArrow: packUrl('human', 'skills', 'fire_arrow.svg'),
} as const;

/** 物品與女神服務圖示（各族共用，檔名＝物品 ID） */
export function itemIcon(id: string): string {
  return `${base}assets/shared/items/${id}.svg`;
}
