// 商店物品、武器、女神服務的數值表。
import type { BuffKind, HeroKind, ItemId, ItemStack, ShopId, SkillTag } from '../types';
import { HEROES } from './heroes';
import { affixValue } from './affixes';
import { deriveAttrs, type Attrs } from './attributes';
import { CDR_CAP } from '../constants';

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
  /** 技能質變（之後的裝備用，目前沒有物品帶這個）：裝在裝備欄時，替這些技能追加標籤。
   *  例：{ skill: 'fireArrow', tags: ['area'] } → 火焰箭多「範圍」標籤，「傷害範圍 +%」就能套用 */
  addTags?: { skill: string; tags: SkillTag[] }[];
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

// 物理／法術／元素的技能分類已改到 data/skill-tags.ts（2026-12-06 技能標籤）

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
  /** 裝備詞條（2026-12-06）：額外暴擊率、普攻攻速、物理／法術技能傷害、元素傷害、傷害範圍倍率、投射物／目標／次數 +N、召喚物 +N */
  critBonus: number;
  atkSpeed: number;
  physDmg: number;
  spellDmg: number;
  elemDmg: { fire: number; holy: number };
  areaMult: number;
  projExtra: number;
  targetExtra: number;
  timesExtra: number;
  summonExtra: number;
  /** 裝備追加的技能標籤（技能質變；技能代號 → 標籤） */
  addTags: Record<string, SkillTag[]>;
  /** 屬性點（2026-12-07，見 data/attributes.ts）：依傷害類型加的攻擊力（已乘攻擊力 % 與祝福倍率）、
   *  技能傷害 %（普攻也吃）、閃避率、完全迴避率、異常抗性、魔法防禦、特殊效果觸發機率加成 */
  physAtk: number;
  spellAtk: number;
  rangedAtk: number;
  skillDmg: number;
  dodge: number;
  evade: number;
  statusResist: number;
  mdef: number;
  procBonus: number;
}

/** 依英雄、武器、物品算出最終數值（規則層與角色介面共用） */
export function computeStats(kind: HeroKind, items: (ItemStack | null)[], atkMult = 1, level = 1, attrs?: Attrs): HeroStats {
  const def = HEROES[kind];
  const lv = Math.max(0, level - 1);
  // 屬性點（0 點時全部是 0，數值和沒有屬性系統時一樣）
  const ad = deriveAttrs(attrs);
  const out: HeroStats = {
    atk: def.atk + def.growth.atk * lv, armor: def.growth.armor * lv + ad.armor, maxHp: def.maxHp + def.growth.maxHp * lv + ad.maxHp,
    speed: def.speed, regen: 0, cdr: ad.cdr, physBonus: 0, fire: false, ice: false,
    critBonus: ad.crit, atkSpeed: ad.atkSpeed, physDmg: ad.physDmg, spellDmg: 0, elemDmg: { fire: 0, holy: 0 }, areaMult: 1, projExtra: 0, targetExtra: 0, timesExtra: 0, summonExtra: 0, addTags: {},
    physAtk: 0, spellAtk: 0, rangedAtk: 0, skillDmg: ad.skillDmg, dodge: ad.dodge, evade: ad.evade,
    statusResist: ad.statusResist, mdef: ad.mdef, procBonus: ad.procBonus,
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
        case 'skillCount': out.projExtra += v; break;
        case 'targetCount': out.targetExtra += v; break;
        case 'timesCount': out.timesExtra += v; break;
        case 'summon': out.summonExtra += v; break;
      }
    }
    // 技能質變：追加標籤（同技能多件裝備合併、不重複）
    for (const at of ITEMS[id]?.addTags ?? []) {
      const cur = (out.addTags[at.skill] ??= []);
      for (const t of at.tags) if (!cur.includes(t)) cur.push(t);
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
  // 屬性點的攻擊力加成也吃攻擊力 % 與祝福／狂怒倍率（暫定）
  out.physAtk = Math.round(ad.physAtk * (1 + atkPct) * atkMult);
  out.spellAtk = Math.round(ad.spellAtk * (1 + atkPct) * atkMult);
  out.rangedAtk = Math.round(ad.rangedAtk * (1 + atkPct) * atkMult);
  out.speed *= 1 + speedPct;
  out.maxHp = Math.round(out.maxHp);
  // 護甲／魔法防禦取到小數一位（屬性點每點 +0.3，避免浮點誤差；整數時不變）
  out.armor = Math.round(out.armor * 10) / 10;
  out.mdef = Math.round(out.mdef * 10) / 10;
  out.areaMult = 1 + area;
  out.cdr = Math.min(CDR_CAP, out.cdr);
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
