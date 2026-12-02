// 商店物品、武器、女神服務的數值表。
import type { BuffKind, HeroKind, ItemId, ItemStack, ShopId } from '../types';
import { HEROES } from './heroes';

export interface ItemStats {
  atk?: number;
  armor?: number;
  maxHp?: number;
  speed?: number;
  regen?: number;
  cdr?: number;
}

export interface ItemDef {
  id: ItemId;
  name: string;
  shop: ShopId;
  slot: 'weapon' | 'item';
  price: number;
  desc: string;
  stats?: ItemStats;
  /** 消耗品：使用後回復生命 */
  heal?: number;
  /** 消耗品：使用後獲得暫時效果 */
  buff?: BuffKind;
  /** 消耗品可疊加的最大數量 */
  maxCharges?: number;
  /** 限定英雄（不填＝全部可用） */
  heroes?: HeroKind[];
}

/** 藥劑的暫時效果 */
export const BUFFS: Record<BuffKind, { name: string; duration: number; speed?: number; atkMult?: number; text: string }> = {
  haste: { name: '疾風', duration: 15, speed: 2, text: '移動速度 +2' },
  fury: { name: '狂怒', duration: 15, atkMult: 1.2, text: '攻擊力 +20%' },
};

/** 裝備欄格數：道具、防具、武器共用 */
export const INVENTORY_SIZE = 6;

/** 裝備欄裡已經擺了武器的格子（沒有回傳 -1）；武器同時只能裝一把 */
export function weaponSlot(items: (ItemStack | null)[]): number {
  return items.findIndex((it) => it !== null && ITEMS[it.id]?.slot === 'weapon');
}
/** 倉庫格數（帳號共用） */
export const BAG_SIZE = 30;
/** 賣回價格比例 */
export const SELL_RATE = 0.5;
/** 和商人交易的距離 */
export const SHOP_RANGE = 4.5;
/** 和女神對話的距離（從女神中心算） */
export const GODDESS_RANGE = 6.5;

export const ITEMS: Record<ItemId, ItemDef> = {
  // ---- 武器（武器鍛造師）----
  staffApprentice: {
    id: 'staffApprentice', name: '學徒法杖', shop: 'weapon', slot: 'weapon', price: 120,
    desc: '剛出師的法師都用這把。', stats: { atk: 8 }, heroes: ['fireMage'],
  },
  staffRuby: {
    id: 'staffRuby', name: '紅玉法杖', shop: 'weapon', slot: 'weapon', price: 320,
    desc: '杖頭鑲著會發熱的紅玉。', stats: { atk: 18 }, heroes: ['fireMage'],
  },
  scepterLava: {
    id: 'scepterLava', name: '熔岩權杖', shop: 'weapon', slot: 'weapon', price: 680,
    desc: '取自火山口的黑曜石，詠唱更流暢。', stats: { atk: 30, cdr: 0.1 }, heroes: ['fireMage'],
  },
  staffEternal: {
    id: 'staffEternal', name: '不滅之焰', shop: 'weapon', slot: 'weapon', price: 1300,
    desc: '傳說中永不熄滅的聖火之杖。', stats: { atk: 48, cdr: 0.2, maxHp: 60 }, heroes: ['fireMage'],
  },
  swordIron: {
    id: 'swordIron', name: '騎士長劍', shop: 'weapon', slot: 'weapon', price: 120,
    desc: '騎士團制式配劍，耐用好揮。', stats: { atk: 7, armor: 4 }, heroes: ['knightLeon'],
  },
  swordOak: {
    id: 'swordOak', name: '橡葉闊劍', shop: 'weapon', slot: 'weapon', price: 320,
    desc: '護手刻著橡葉，是守護派騎士的象徵。', stats: { atk: 15, armor: 8, maxHp: 40 }, heroes: ['knightLeon'],
  },
  swordOath: {
    id: 'swordOath', name: '誓約之劍', shop: 'weapon', slot: 'weapon', price: 680,
    desc: '受封時向大地立誓所用的劍。', stats: { atk: 24, armor: 12, maxHp: 80, cdr: 0.1 }, heroes: ['knightLeon'],
  },
  swordHarvest: {
    id: 'swordHarvest', name: '豐穰聖劍', shop: 'weapon', slot: 'weapon', price: 1300,
    desc: '劍身浮現麥穗紋路，據說是大地親手鍛造。', stats: { atk: 38, armor: 18, maxHp: 140, cdr: 0.2 }, heroes: ['knightLeon'],
  },
  // ---- 防具（防具商人）----
  armorLeather: {
    id: 'armorLeather', name: '皮革護甲', shop: 'armor', slot: 'item', price: 110,
    desc: '輕便的硬皮甲，不妨礙施法。', stats: { armor: 12 },
  },
  armorChain: {
    id: 'armorChain', name: '鎖子甲', shop: 'armor', slot: 'item', price: 260,
    desc: '王都衛兵的制式護甲。', stats: { armor: 24, maxHp: 40 },
  },
  armorPlate: {
    id: 'armorPlate', name: '聖騎士板甲', shop: 'armor', slot: 'item', price: 520,
    desc: '很重，但幾乎什麼都擋得住。', stats: { armor: 40, maxHp: 100, speed: -0.4 },
  },
  cloakGuardian: {
    id: 'cloakGuardian', name: '守望者斗篷', shop: 'armor', slot: 'item', price: 340,
    desc: '織入了女神祝福的斗篷。', stats: { armor: 16, regen: 2 },
  },
  shieldBuckler: {
    id: 'shieldBuckler', name: '圓盾', shop: 'armor', slot: 'item', price: 200,
    desc: '小巧的圓盾，掛在手臂上。', stats: { armor: 18 },
  },
  bootsWind: {
    id: 'bootsWind', name: '疾風之靴', shop: 'armor', slot: 'item', price: 150,
    desc: '輕得像羽毛一樣。', stats: { speed: 1.2 },
  },
  // ---- 消耗品（道具商人）----
  potionHeal: {
    id: 'potionHeal', name: '治療藥水', shop: 'item', slot: 'item', price: 40,
    desc: '立即回復生命。同一格最多疊 5 瓶。', heal: 150, maxCharges: 5,
  },
  potionGreater: {
    id: 'potionGreater', name: '強效治療藥水', shop: 'item', slot: 'item', price: 110,
    desc: '聖堂特製的濃縮藥水。同一格最多疊 3 瓶。', heal: 400, maxCharges: 3,
  },
  elixirHaste: {
    id: 'elixirHaste', name: '疾風藥劑', shop: 'item', slot: 'item', price: 60,
    desc: '喝下去腳步變得輕快。同一格最多疊 3 瓶。', buff: 'haste', maxCharges: 3,
  },
  elixirFury: {
    id: 'elixirFury', name: '狂怒藥劑', shop: 'item', slot: 'item', price: 90,
    desc: '一口下肚，全身熱血沸騰。同一格最多疊 3 瓶。', buff: 'fury', maxCharges: 3,
  },
  // ---- 飾品（飾品商人）----
  ringPower: {
    id: 'ringPower', name: '力量戒指', shop: 'accessory', slot: 'item', price: 220,
    desc: '戴上後手臂充滿力量。', stats: { atk: 10 },
  },
  ringGuard: {
    id: 'ringGuard', name: '守護之戒', shop: 'accessory', slot: 'item', price: 240,
    desc: '內圈刻著守護派的誓詞。', stats: { armor: 8, maxHp: 50 },
  },
  ringSwift: {
    id: 'ringSwift', name: '迅捷之戒', shop: 'accessory', slot: 'item', price: 280,
    desc: '銀戒上嵌著一片風精靈的羽毛。', stats: { speed: 0.6, cdr: 0.05 },
  },
  amuletGuard: {
    id: 'amuletGuard', name: '守護護符', shop: 'accessory', slot: 'item', price: 180,
    desc: '聖堂祭司祝福過的護符。', stats: { maxHp: 120 },
  },
  necklaceRegen: {
    id: 'necklaceRegen', name: '再生項鍊', shop: 'accessory', slot: 'item', price: 260,
    desc: '翠綠的寶石緩緩治癒傷口。', stats: { regen: 4 },
  },
  hourglass: {
    id: 'hourglass', name: '時之沙漏', shop: 'accessory', slot: 'item', price: 400,
    desc: '沙子流得比平常慢一點。', stats: { cdr: 0.15 },
  },
};

export const SHOP_STOCK: Record<ShopId, ItemId[]> = {
  weapon: ['staffApprentice', 'staffRuby', 'scepterLava', 'staffEternal', 'swordIron', 'swordOak', 'swordOath', 'swordHarvest'],
  item: ['potionHeal', 'potionGreater', 'elixirHaste', 'elixirFury'],
  armor: ['armorLeather', 'bootsWind', 'shieldBuckler', 'armorChain', 'cloakGuardian', 'armorPlate'],
  accessory: ['amuletGuard', 'ringPower', 'ringGuard', 'necklaceRegen', 'ringSwift', 'hourglass'],
};

export const SHOP_NAMES: Record<ShopId, string> = {
  item: '道具商人',
  weapon: '武器鍛造師',
  armor: '防具商人',
  accessory: '飾品商人',
};

/** 女神的服務 */
export const GODDESS = {
  repair: { name: '女神的休憩', price: 100, amount: 400 },
  bless: { name: '光輝祝福', price: 150, duration: 60, atkMult: 1.25 },
};

/** 賣出一格物品可拿回的金錢 */
export function sellPrice(stack: ItemStack | { id: ItemId; charges: number }): number {
  const def = ITEMS[stack.id];
  if (!def) return 0;
  return Math.floor(def.price * SELL_RATE) * Math.max(1, stack.charges);
}

export interface HeroStats {
  atk: number;
  armor: number;
  maxHp: number;
  speed: number;
  regen: number;
  cdr: number;
}

/** 依英雄、武器、物品算出最終數值（規則層與角色介面共用） */
export function computeStats(kind: HeroKind, items: (ItemStack | null)[], atkMult = 1, level = 1): HeroStats {
  const def = HEROES[kind];
  const lv = Math.max(0, level - 1);
  const out: HeroStats = {
    atk: def.atk + def.growth.atk * lv, armor: def.growth.armor * lv, maxHp: def.maxHp + def.growth.maxHp * lv,
    speed: def.speed, regen: 0, cdr: 0,
  };
  const ids = items.map((i) => i?.id ?? null);
  for (const id of ids) {
    if (!id) continue;
    const st = ITEMS[id]?.stats;
    if (!st) continue;
    out.atk += st.atk ?? 0;
    out.armor += st.armor ?? 0;
    out.maxHp += st.maxHp ?? 0;
    out.speed += st.speed ?? 0;
    out.regen += st.regen ?? 0;
    out.cdr += st.cdr ?? 0;
  }
  out.atk = Math.round(out.atk * atkMult);
  out.cdr = Math.min(0.5, out.cdr);
  return out;
}

/** 可以點擊使用的消耗品（藥水、藥劑） */
export function isConsumable(def: ItemDef | undefined): boolean {
  return !!def && (!!def.heal || !!def.buff);
}

/** 物品效果的一行說明（消耗品寫使用效果，裝備寫數值） */
export function describeItem(def: ItemDef): string {
  if (def.heal) return `回復 ${def.heal} 生命`;
  if (def.buff) {
    const b = BUFFS[def.buff];
    return `${b.text}，持續 ${b.duration} 秒`;
  }
  return describeStats(def.stats);
}

/** 物品的數值說明文字 */
export function describeStats(st: ItemStats | undefined): string {
  if (!st) return '';
  const parts: string[] = [];
  if (st.atk) parts.push(`攻擊力 +${st.atk}`);
  if (st.armor) parts.push(`護甲 +${st.armor}`);
  if (st.maxHp) parts.push(`生命上限 +${st.maxHp}`);
  if (st.speed) parts.push(`移動速度 ${st.speed > 0 ? '+' : ''}${st.speed}`);
  if (st.regen) parts.push(`每秒回血 +${st.regen}`);
  if (st.cdr) parts.push(`技能冷卻 -${Math.round(st.cdr * 100)}%`);
  return parts.join('、');
}
