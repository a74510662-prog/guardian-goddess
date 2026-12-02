// 素材清單：所有圖片都從這裡載入。
// 換美術時只要把新圖放進 public/assets/，改這裡的 url（必要時調 height / footY）即可。
// 角色圖一律畫「朝右」，朝左時程式自動翻轉。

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
  fireMage: { url: `${base}assets/sprites/fire_mage.svg`, height: 2.0, footY: 0.06, shadow: 0.55 },
  orcGrunt: { url: `${base}assets/sprites/orc_grunt.svg`, height: 1.9, footY: 0.06, shadow: 0.6 },
  orcAxe: { url: `${base}assets/sprites/orc_axe.svg`, height: 1.8, footY: 0.06, shadow: 0.5 },
  earthElemental: { url: `${base}assets/sprites/earth_elemental.svg`, height: 3.0, footY: 0.05, shadow: 1.1 },
  statueRadiance: { url: `${base}assets/sprites/statue_radiance.svg`, height: 5.6, footY: 0.03, shadow: 0 },
  throwAxe: { url: `${base}assets/sprites/throw_axe.svg`, height: 0.7, footY: 0.5, shadow: 0.2 },
  npcItem: { url: `${base}assets/sprites/npc_item.svg`, height: 2.0, footY: 0.06, shadow: 0.6 },
  npcWeapon: { url: `${base}assets/sprites/npc_weapon.svg`, height: 2.1, footY: 0.06, shadow: 0.6 },
} satisfies Record<string, SpriteAsset>;

export type SpriteKey = keyof typeof SPRITES;

/** 底部操作台的英雄頭像（正方形） */
export const PORTRAITS = {
  fireMage: `${base}assets/portraits/fire_mage.svg`,
} as const;

/** 技能圖示（正方形） */
export const ICONS = {
  fireball: `${base}assets/icons/fireball.svg`,
  fireArrow: `${base}assets/icons/fire_arrow.svg`,
} as const;

/** 物品與女神服務圖示（檔名＝物品 ID） */
export function itemIcon(id: string): string {
  return `${base}assets/icons/items/${id}.svg`;
}
