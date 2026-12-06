// 商店物品、武器、女神服務的數值表。
import type { BuffKind, HeroKind, ItemId, ItemStack, ShopId } from '../types';
import { HEROES } from './heroes';
import { affixValue } from './affixes';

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
  /** 元素石：物理技能附帶的元素（傷害加成見 ELEMENT_STONE） */
  element?: 'fire' | 'ice';
}

/** 元素石（2026-12-04 使用者定）：放裝備欄、不消耗、只對物理技能有效。
 *  每顆物理傷害 +5（可累加）；燃燒／凍結效果不累加，火＋冰兩種效果同時都有 */
export const ELEMENT_STONE = {
  physBonus: 5,
  /** 燃燒：每秒造成施放者攻擊力 20%，持續 3 秒；再中只刷新時間 */
  burnDuration: 3,
  burnTick: 1,
  burnAtkRatio: 0.2,
  /** 凍結：定住 1 秒；被凍結時再受到傷害就解凍，那一下 ×1.2；解凍後 3 秒內不會再被凍結 */
  freezeDuration: 1,
  shatterMult: 1.2,
  freezeImmune: 3,
  /** Boss 不會被凍結，改成緩速 */
  bossSlowDuration: 1.5,
  bossSlowMult: 0.6,
};

/** 物理技能（元素石只對這些有效）。法術（火焰法師的火系）不算 */
export const PHYSICAL_SKILLS = new Set(['slash', 'shieldThrow', 'shieldCharge', 'whirlwind', 'arrow', 'tumble', 'deathArrow']);

/** 普攻（「物理／法術技能傷害」詞條不加普攻；普攻吃「普攻攻速」） */
export const BASIC_ATTACKS = new Set(['slash', 'arrow', 'fireball', 'holyBolt']);
/** 法術技能（「法術技能傷害」詞條）；普攻不算 */
export const SPELL_SKILLS = new Set(['fireArrow', 'fireStorm', 'fireNova', 'phoenix', 'fireBomb', 'burnGround', 'smite']);
/** 技能的元素（「元素傷害」詞條，含普攻） */
export const SKILL_ELEMENT: Record<string, 'fire' | 'holy'> = {
  fireball: 'fire', fireArrow: 'fire', fireStorm: 'fire', fireNova: 'fire', phoenix: 'fire', fireBomb: 'fire', burnGround: 'fire',
  holyBolt: 'holy', smite: 'holy',
};

/** 藥劑的暫時效果 */
export const BUFFS: Record<BuffKind, { name: string; duration: number; speed?: number; atkMult?: number; text: string }> = {
  haste: { name: '疾風', duration: 15, speed: 2, text: '移動速度 +2' },
  fury: { name: '狂怒', duration: 15, atkMult: 1.2, text: '攻擊力 +20%' },
};

/** 裝備欄格數：道具、防具、武器共用 */
export const INVENTORY_SIZE = 6;

/** 裝備欄裡第一把武器的格子（沒有回傳 -1）；武器可以裝好幾把 */
export function weaponSlot(items: (ItemStack | null)[]): number {
  return items.findIndex((it) => it !== null && ITEMS[it.id]?.slot === 'weapon');
}
/** 倉庫一頁的格數（帳號共用） */
export const BAG_SIZE = 30;
/** 倉庫升級（2026-12-06 使用者）：起始 1 頁、最多 10 頁，每升一次花 30 萬場外金幣加一頁 30 格 */
export const STORAGE = { startPages: 1, maxPages: 10, upgradeCost: 300000 };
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
  bowHunter: {
    id: 'bowHunter', name: '獵弓', shop: 'weapon', slot: 'weapon', price: 120,
    desc: '獵戶常用的短弓，輕巧好拉。', stats: { atk: 7 }, heroes: ['archer'],
  },
  bowLong: {
    id: 'bowLong', name: '紫杉長弓', shop: 'weapon', slot: 'weapon', price: 320,
    desc: '王國弓兵隊的制式長弓。', stats: { atk: 16 }, heroes: ['archer'],
  },
  bowComposite: {
    id: 'bowComposite', name: '角筋複合弓', shop: 'weapon', slot: 'weapon', price: 680,
    desc: '層層貼合獸角與筋腱，拉力驚人。', stats: { atk: 27, cdr: 0.1 }, heroes: ['archer'],
  },
  bowWindsong: {
    id: 'bowWindsong', name: '風語者之弓', shop: 'weapon', slot: 'weapon', price: 1300,
    desc: '弓弦一響，風會替箭指路。', stats: { atk: 44, cdr: 0.2, maxHp: 60 }, heroes: ['archer'],
  },
  // 2026-12-06 祭司武器（暫定，比照法杖四階）
  rodPrayer: {
    id: 'rodPrayer', name: '祈禱木杖', shop: 'weapon', slot: 'weapon', price: 120,
    desc: '大聖堂見習神職者的木杖，杖頭繞著一圈銅環。', stats: { atk: 7, maxHp: 20 }, heroes: ['priest'],
  },
  rodSilver: {
    id: 'rodSilver', name: '白銀聖杖', shop: 'weapon', slot: 'weapon', price: 320,
    desc: '銀環中央嵌著一顆清澈的晶石。', stats: { atk: 15, maxHp: 40 }, heroes: ['priest'],
  },
  rodDawn: {
    id: 'rodDawn', name: '晨星權杖', shop: 'weapon', slot: 'weapon', price: 680,
    desc: '杖頭的四芒星在黎明時最亮。', stats: { atk: 24, maxHp: 60, cdr: 0.1 }, heroes: ['priest'],
  },
  rodCathedral: {
    id: 'rodCathedral', name: '大聖堂聖杖', shop: 'weapon', slot: 'weapon', price: 1300,
    desc: '歷代大祭司傳承的聖杖，據說點燃過聖火。', stats: { atk: 40, maxHp: 100, cdr: 0.2 }, heroes: ['priest'],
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
  // 元素石（2026-12-04 使用者：道具商人販售、不消耗、所有英雄可用，只對物理技能有效）
  stoneFire: {
    id: 'stoneFire', name: '火原石', shop: 'item', slot: 'item', price: 300,
    desc: '握在手裡微微發燙。物理攻擊附帶燃燒。', element: 'fire',
  },
  stoneIce: {
    id: 'stoneIce', name: '冰原石', shop: 'item', slot: 'item', price: 300,
    desc: '表面結著永不融化的霜。物理攻擊附帶凍結。', element: 'ice',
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
  weapon: ['staffApprentice', 'staffRuby', 'scepterLava', 'staffEternal', 'swordIron', 'swordOak', 'swordOath', 'swordHarvest', 'bowHunter', 'bowLong', 'bowComposite', 'bowWindsong', 'rodPrayer', 'rodSilver', 'rodDawn', 'rodCathedral'],
  item: ['potionHeal', 'potionGreater', 'elixirHaste', 'elixirFury', 'stoneFire', 'stoneIce'],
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
  // 2026-12-05 使用者：花金幣的服務加冷卻（治癒 5 秒、強化 30 秒，每位英雄各自計算）
  repair: { name: '女神的休憩', price: 100, amount: 400, cooldown: 5 },
  bless: { name: '光輝祝福', price: 150, duration: 60, atkMult: 1.25, cooldown: 30 },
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
  /** 元素石：物理傷害加成與元素 */
  physBonus: number;
  fire: boolean;
  ice: boolean;
  /** 裝備詞條（2026-12-06）：額外暴擊率、普攻攻速、物理／法術技能傷害、元素傷害、傷害範圍倍率、各技能數量 +N */
  critBonus: number;
  atkSpeed: number;
  physDmg: number;
  spellDmg: number;
  elemDmg: { fire: number; holy: number };
  areaMult: number;
  skillExtra: Record<string, number>;
}

/** 依英雄、武器、物品算出最終數值（規則層與角色介面共用） */
export function computeStats(kind: HeroKind, items: (ItemStack | null)[], atkMult = 1, level = 1): HeroStats {
  const def = HEROES[kind];
  const lv = Math.max(0, level - 1);
  const out: HeroStats = {
    atk: def.atk + def.growth.atk * lv, armor: def.growth.armor * lv, maxHp: def.maxHp + def.growth.maxHp * lv,
    speed: def.speed, regen: 0, cdr: 0, physBonus: 0, fire: false, ice: false,
    critBonus: 0, atkSpeed: 0, physDmg: 0, spellDmg: 0, elemDmg: { fire: 0, holy: 0 }, areaMult: 1, skillExtra: {},
  };
  let atkPct = 0;
  let speedPct = 0;
  let area = 0;
  for (const it of items) {
    if (!it) continue;
    const id = it.id;
    // 詞條（掉落的精良以上才有）
    for (const a of it.affixes ?? []) {
      const v = affixValue(a);
      switch (a.k) {
        case 'atkPct': atkPct += v; break;
        case 'armor': out.armor += v; break;
        case 'maxHp': out.maxHp += v; break;
        case 'regen': out.regen += v; break;
        case 'speedPct': speedPct += v; break;
        case 'cdr': out.cdr += v; break;
        case 'crit': out.critBonus += v; break;
        case 'atkSpeed': out.atkSpeed += v; break;
        case 'physDmg': out.physDmg += v; break;
        case 'spellDmg': out.spellDmg += v; break;
        case 'elemDmg': if (a.elem) out.elemDmg[a.elem] += v; break;
        case 'area': area += v; break;
        case 'skillCount': if (a.skill) out.skillExtra[a.skill] = (out.skillExtra[a.skill] ?? 0) + v; break;
      }
    }
    const el = ITEMS[id]?.element;
    if (el) {
      out.physBonus += ELEMENT_STONE.physBonus;
      if (el === 'fire') out.fire = true;
      else out.ice = true;
    }
    const st = ITEMS[id]?.stats;
    if (!st) continue;
    out.atk += st.atk ?? 0;
    out.armor += st.armor ?? 0;
    out.maxHp += st.maxHp ?? 0;
    out.speed += st.speed ?? 0;
    out.regen += st.regen ?? 0;
    out.cdr += st.cdr ?? 0;
  }
  out.atk = Math.round(out.atk * (1 + atkPct) * atkMult);
  out.speed *= 1 + speedPct;
  out.maxHp = Math.round(out.maxHp);
  out.areaMult = 1 + area;
  out.cdr = Math.min(0.5, out.cdr);
  out.critBonus = Math.min(0.8, out.critBonus);
  return out;
}

/** 可以點擊使用的消耗品（藥水、藥劑） */
export function isConsumable(def: ItemDef | undefined): boolean {
  return !!def && (!!def.heal || !!def.buff);
}

/** 物品效果的一行說明（消耗品寫使用效果，裝備寫數值） */
export function describeItem(def: ItemDef): string {
  if (def.heal) return `回復 ${def.heal} 生命`;
  if (def.element) {
    const E = ELEMENT_STONE;
    const eff = def.element === 'fire'
      ? `燃燒：每秒攻擊力 ${Math.round(E.burnAtkRatio * 100)}%，持續 ${E.burnDuration} 秒`
      : `凍結 ${E.freezeDuration} 秒，再受到傷害時解凍並受到 ${E.shatterMult} 倍傷害（同一目標 ${E.freezeImmune} 秒內不再凍結；Boss 改為緩速）`;
    return `物理技能傷害 +${E.physBonus}（可疊加）、${eff}。不會消耗`;
  }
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
