// 交易與裝備：向商人買賣、使用消耗品、向女神祈求服務、在倉庫與裝備欄之間搬東西。
// 全部經由指令進入規則層。只有「裝備欄」（6 格，道具、防具、武器共用）裡的東西會生效。
// 2026-12-03 使用者定：裝備欄不限制數量，同類型、同一件裝備都可以重複裝（武器也可以裝好幾把），數值全部疊加。
import { MERCY_TALENT, hymnRatio, mercyStats, pioneerStatusResist, commonTalentStats, knightArmorMult, knightRegenAdd, lifeSpringMult, oathStats } from './talent-fx';
import { GUARDIAN, regenUpgradeCost } from '../constants';
import {
  BUFFS, GODDESS, GODDESS_RANGE, ITEMS, SHOP_NAMES, SHOP_RANGE, SHOP_STOCK, computeStats, sellPrice,
} from '../data/items';
import type { MapDef } from '../data/map';
import { dist } from '../math';
import type {
  BuyCommand, Command, EquipCommand, ShopId, GoddessCommand, Hero, ItemStack, SellCommand, UnequipCommand, UseItemCommand,
} from '../types';
import type { Ctx } from './combat';
import { checkLevelUp, learnSkill } from './leveling';
import { expForLevel, skillLv } from '../data/heroes';
import { recordHeal } from './stats';

/** 依裝備欄與祝福重新計算英雄數值（倉庫裡的東西不算）；生命上限提高時，多出來的部分直接補血 */
export function recomputeStats(ctx: Ctx, h: Hero): void {
  const now = ctx.s.time;
  const mult = (now < h.blessUntil ? GODDESS.bless.atkMult : 1) * (now < h.furyUntil ? BUFFS.fury.atkMult! : 1);
  // 場外等級（2026-12-08）1:1 加在素質上：關卡內 L 級＋場外 N 級＝L＋N−1 級的素質
  const st = computeStats(h.kind, h.items, mult, h.level + h.outerLevel - 1, h.attrs);
  if (now < h.hasteUntil) st.speed += BUFFS.haste.speed!;
  // 騎士之誓（借用格戴著也算）：鋼鐵之軀（生命上限）、厚重鎧甲（護甲）、不屈意志（生命恢復＝生命上限×）
  const oath = oathStats(h);
  if (oath.hpMult !== 1) st.maxHp = Math.round(st.maxHp * oath.hpMult);
  st.armor *= oath.armorMult;
  st.regen += st.maxHp * oath.regenRatio;
  if (st.maxHp > h.maxHp && h.alive) h.hp += st.maxHp - h.maxHp;
  h.maxHp = st.maxHp;
  h.hp = Math.min(h.hp, h.maxHp);
  h.atk = st.atk;
  h.speed = st.speed;
  h.regen = st.regen;
  h.cdr = st.cdr;
  h.armor = st.armor;
  h.physBonus = st.physBonus;
  h.elemFire = st.fire;
  h.elemIce = st.ice;
  h.critBonus = st.critBonus;
  h.atkSpeed = st.atkSpeed;
  h.physDmg = st.physDmg;
  h.spellDmg = st.spellDmg;
  h.elemDmg = st.elemDmg;
  h.areaMult = st.areaMult;
  h.projExtra = st.projExtra;
  h.targetExtra = st.targetExtra;
  h.timesExtra = st.timesExtra;
  h.summonExtra = st.summonExtra;
  h.extraSkillTags.item = st.addTags;
  h.physAtk = st.physAtk;
  h.spellAtk = st.spellAtk;
  h.rangedAtk = st.rangedAtk;
  h.skillDmg = st.skillDmg;
  h.dodge = st.dodge;
  h.evade = st.evade;
  // 不羈步伐（開拓者之路）：異常抗性，和屬性點加起來
  // 信仰（慈悲之道）也是異常抗性
  const ms = mercyStats(h);
  h.statusResist = Math.min(1, st.statusResist + pioneerStatusResist(h) + ms.statusResist);
  h.mdef = st.mdef;
  h.procBonus = st.procBonus;
  // 天賦共用路線（2026-12-07，學者之道；借用格戴著也算）
  const tc = commonTalentStats(h);
  h.elemDmg = { ...h.elemDmg, fire: h.elemDmg.fire + tc.fireDmg };
  h.cdr += tc.cdr + ms.cdr;
  h.critBonus += tc.crit;
  h.spellDmg += tc.spellDmg;
  h.skillLvBonus = tc.skillLv;
  h.areaMult += tc.area;
  // 騎士天賦（2026-12-07）：鐵壁等護甲倍率、堅韌之心等額外生命恢復
  h.armor *= knightArmorMult(h, now);
  h.regen += knightRegenAdd(h, now);
  // 守護聖歌（慈悲之道）：附近（含自己）英雄給的生命恢復，多位取最高
  let hymn = 0;
  for (const o of ctx.s.heroes) {
    const r = hymnRatio(o);
    if (r > hymn && o.alive && Math.hypot(o.x - h.x, o.y - h.y) <= MERCY_TALENT.hymnRadius) hymn = r;
  }
  h.regen += h.maxHp * hymn;
  // 生命湧泉：血量低時生命恢復提高
  h.regen *= lifeSpringMult(h);
  // 難度減益（2026-12-07，困難起）：物理防禦（護甲）、魔法防禦、閃避、異常抗性、移動速度 ×（1−減幅）
  const db = ctx.s.diff.heroDebuff;
  if (db > 0) {
    const k = 1 - db;
    h.armor *= k;
    h.mdef *= k;
    h.dodge *= k;
    h.statusResist *= k;
    h.speed *= k;
  }
}

type Say = (m: string) => void;

export function applyTradeCommand(ctx: Ctx, map: MapDef, c: Command): void {
  const s = ctx.s;
  const p = s.players.find((pl) => pl.id === c.playerId);
  const h = p ? s.heroes.find((x) => x.id === p.heroId) : undefined;
  if (!h) return;
  const fail: Say = (message) => {
    ctx.events.push({ type: 'trade', time: s.time, heroId: h.id, ok: false, message });
  };
  const ok: Say = (message) => {
    ctx.events.push({ type: 'trade', time: s.time, heroId: h.id, ok: true, message });
  };
  // 測試模式：加等級（補足經驗，照正常升級流程給技能點）、加金幣；倒地時也可以用
  if (c.type === 'cheat') {
    if (c.spawnBoss) {
      s.wave.testBosses = (s.wave.testBosses ?? 0) + 1;
      ok('測試模式：召喚 Boss');
      return;
    }
    if (c.toggleSpawnPause) {
      s.wave.spawnPaused = !s.wave.spawnPaused;
      ok(`測試模式：暫停出怪 ${s.wave.spawnPaused ? '開' : '關'}`);
      return;
    }
    if (c.gold) h.gold += c.gold;
    if (c.levels) {
      h.exp = Math.max(h.exp, expForLevel(h.level + c.levels));
      checkLevelUp(ctx, h);
    }
    ok(`測試模式：${c.levels ? `等級 +${c.levels}` : ''}${c.gold ? `金幣 +${c.gold}` : ''}`);
    return;
  }
  // 切換自動／手動（倒地時也可以）
  if (c.type === 'setAutoCast') {
    if (c.auto) delete h.autoCast[c.skill];
    else h.autoCast[c.skill] = false;
    return;
  }
  // 手動施放：沒學、冷卻中直接提示；其餘排進佇列，0.6 秒內能放就放
  if (c.type === 'castSkill') {
    if (!h.alive) return fail('倒地時無法施放');
    // 副職專精借來的技能也算（skillLv 會回傳固定等級）
    if (skillLv(h, c.skill) <= 0) return fail('還沒學這個技能');
    const left = (h.skillReadyAt[c.skill] ?? 0) - s.time;
    if (left > 0) return fail(`冷卻中（${left.toFixed(1)} 秒）`);
    h.castQueue = c.skill;
    h.castQueueUntil = s.time + 0.6;
    h.castTx = c.tx ?? null;
    h.castTy = c.ty ?? null;
    return;
  }
  // 配點：倒地時也可以點
  if (c.type === 'learnSkill') {
    const err = learnSkill(h, c);
    if (err) fail(err);
    return;
  }
  if (!h.alive) return fail('倒地時無法操作');

  switch (c.type) {
    case 'buy':
      buy(map, h, c, ok, fail);
      break;
    case 'sell':
      sell(map, h, c, ok, fail);
      break;
    case 'useItem':
      useItem(ctx, h, c, fail);
      break;
    case 'goddess':
      goddess(ctx, h, c, ok, fail);
      break;
    case 'equip':
      equip(h, c, fail);
      break;
    case 'unequip':
      unequip(h, c, fail);
      break;
    case 'moveItem':
      moveGear(h, c.from, c.to);
      break;
    default:
      return;
  }
  recomputeStats(ctx, h);
}

function nearShop(map: MapDef, h: Hero, shop?: ShopId): boolean {
  return map.npcs.some((n) => (!shop || n.shop === shop) && dist(h.x, h.y, n.x, n.y) <= SHOP_RANGE);
}

/** 放進包包；消耗品會先疊到同種的格子。cap＝格數上限（關卡內的臨時包包不限）。回傳是否成功 */
export function addToBag(bag: ItemStack[], id: string, charges = 1, cap = Infinity): boolean {
  const max = ITEMS[id]?.maxCharges;
  if (max) {
    const stack = bag.find((b) => b.id === id && b.charges < max);
    if (stack) {
      const add = Math.min(charges, max - stack.charges);
      stack.charges += add;
      charges -= add;
      if (charges <= 0) return true;
    }
  }
  if (bag.length >= cap) return false;
  bag.push({ id, charges });
  return true;
}

/** 放進包包（保留品質與詞條）；消耗品先疊到同種的格子。回傳是否成功 */
export function addStackToBag(bag: ItemStack[], st: ItemStack, cap = Infinity): boolean {
  if (ITEMS[st.id]?.maxCharges) return addToBag(bag, st.id, Math.max(1, st.charges), cap);
  if (bag.length >= cap) return false;
  const copy: ItemStack = { id: st.id, charges: Math.max(1, st.charges) };
  if (st.q) {
    copy.q = st.q;
    copy.affixes = st.affixes?.map((a) => ({ ...a }));
  }
  bag.push(copy);
  return true;
}

function buy(map: MapDef, h: Hero, c: BuyCommand, ok: Say, fail: Say): void {
  const def = ITEMS[c.itemId];
  if (!def || def.shop !== c.shop || !SHOP_STOCK[c.shop].includes(c.itemId)) return fail('這裡沒有賣這個');
  if (!nearShop(map, h, c.shop)) return fail(`離${SHOP_NAMES[c.shop]}太遠了`);
  if (def.heroes && !def.heroes.includes(h.kind)) return fail('這個英雄無法使用');
  if (h.gold < def.price) return fail('金錢不足');

  {
    // 2. 消耗品先疊到裝備欄裡同種的格子
    if (def.maxCharges) {
      const stack = h.items.find((it) => it && it.id === def.id && it.charges < def.maxCharges!);
      if (stack) {
        stack.charges += 1;
        h.gold -= def.price;
        return ok(`買了${def.name}（${stack.charges} 個）`);
      }
    }
    // 3. 裝備欄有空格 → 直接擺上
    const slot = h.items.findIndex((it) => it === null);
    if (slot >= 0) {
      h.items[slot] = { id: def.id, charges: 1 };
      h.gold -= def.price;
      return ok(`${def.slot === 'weapon' ? '裝備' : '買'}了${def.name}`);
    }
  }
  // 4. 沒有位置 → 放進臨時包包（不生效，要自己裝上；結算時放回倉庫）
  if (!addToBag(h.bag, def.id)) return fail('裝備欄和包包都滿了');
  h.gold -= def.price;
  ok(`買了${def.name}，已放進臨時包包（裝上才會生效）`);
}

function sell(map: MapDef, h: Hero, c: SellCommand, ok: Say, fail: Say): void {
  // 2026-12-06 使用者：臨時包包的東西在關卡內可以直接賣（價格同商人收購價），裝備欄的仍要到商人旁邊
  const remote = c.remote && c.bagIndex !== undefined;
  if (!remote && !nearShop(map, h)) return fail('要在商人旁邊才能賣東西');
  if (c.bagIndex !== undefined) {
    const stack = h.bag[c.bagIndex];
    if (!stack) return fail('包包這格是空的');
    const gold = sellPrice(stack);
    h.bag.splice(c.bagIndex, 1);
    h.gold += gold;
    return ok(`賣出${ITEMS[stack.id]?.name ?? '物品'}，得到 ${gold} 金`);
  }
  const stack = c.slot !== undefined ? h.items[c.slot] : null;
  if (!stack || c.slot === undefined) return fail('這格是空的');
  const gold = sellPrice(stack);
  h.items[c.slot] = null;
  h.gold += gold;
  ok(`賣出${ITEMS[stack.id]?.name ?? '物品'}，得到 ${gold} 金`);
}

/** 有裝備欄與包包的對象（遊戲中的英雄＋臨時包包，或角色介面裡的存檔＋倉庫） */
export interface Gear {
  kind: Hero['kind'];
  items: (ItemStack | null)[];
  bag: ItemStack[];
  /** 包包格數上限（場外倉庫＝頁數 × 30；關卡內臨時包包不填＝不限） */
  cap?: number;
}

/** 倉庫 → 裝備欄。目標格有東西時互換。成功回傳 null，失敗回傳原因 */
export function equipGear(g: Gear, bagIndex: number, slot?: number): string | null {
  const stack = g.bag[bagIndex];
  if (!stack) return '這格是空的';
  const def = ITEMS[stack.id];
  if (!def) return '未知的物品';
  if (def.heroes && !def.heroes.includes(g.kind)) return `${def.name}這個英雄無法使用`;
  // 不限制同類型、同裝備的數量：放到指定格（有東西就互換），沒指定就放第一個空格
  const target = slot ?? g.items.findIndex((it) => it === null);
  if (target < 0 || target >= g.items.length) return '物品欄已滿，先卸下一樣東西';
  const old = g.items[target];
  g.items[target] = stack;
  if (old) g.bag[bagIndex] = old;
  else g.bag.splice(bagIndex, 1);
  return null;
}

/** 裝備欄 → 倉庫／臨時包包。成功回傳 null，失敗回傳原因 */
export function unequipGear(g: Gear, slot: number): string | null {
  if (g.bag.length >= (g.cap ?? Infinity)) return '倉庫滿了';
  const stack = g.items[slot];
  if (!stack) return null;
  g.bag.push(stack);
  g.items[slot] = null;
  return null;
}

/** 裝備欄 → 裝備欄：搬到另一格，目標格有東西就互換 */
export function moveGear(g: Gear, from: number, to: number): string | null {
  if (from === to || !g.items[from] || to < 0 || to >= g.items.length) return null;
  [g.items[from], g.items[to]] = [g.items[to], g.items[from]];
  return null;
}

function equip(h: Hero, c: EquipCommand, fail: Say): void {
  // 臨時包包 → 裝備欄：換下來的東西回到臨時包包
  const err = equipGear(h, c.bagIndex, c.slot);
  if (err) fail(err);
}

function unequip(h: Hero, c: UnequipCommand, fail: Say): void {
  const err = unequipGear(h, c.slot);
  if (err) fail(err);
}

function useItem(ctx: Ctx, h: Hero, c: UseItemCommand, fail: Say): void {
  const stack = h.items[c.slot];
  if (!stack) return;
  const def = ITEMS[stack.id];
  if (def?.buff) {
    const until = ctx.s.time + BUFFS[def.buff].duration;
    if (def.buff === 'haste') h.hasteUntil = until;
    else h.furyUntil = until;
    stack.charges -= 1;
    if (stack.charges <= 0) h.items[c.slot] = null;
    ctx.events.push({ type: 'buff', time: ctx.s.time, heroId: h.id, kind: def.buff, until });
    return;
  }
  if (!def?.heal) return fail(`${def?.name ?? '這個物品'}是被動效果，擺在物品欄就有用`);
  if (h.hp >= h.maxHp) return fail('生命已經是滿的');
  const amount = Math.min(def.heal, h.maxHp - h.hp);
  h.hp += amount;
  recordHeal(h, 'potion', amount);
  stack.charges -= 1;
  if (stack.charges <= 0) h.items[c.slot] = null;
  ctx.events.push({ type: 'heal', time: ctx.s.time, heroId: h.id, amount: Math.round(amount), source: 'potion' });
}

function goddess(ctx: Ctx, h: Hero, c: GoddessCommand, ok: Say, fail: Say): void {
  const st = ctx.s.statue;
  if (dist(h.x, h.y, st.x, st.y) > GODDESS_RANGE) return fail('離女神太遠了');
  if (c.service === 'repair') {
    const sv = GODDESS.repair;
    if (st.hp >= st.maxHp) return fail('女神沒有受傷');
    if (ctx.s.time < h.goddessReadyAt.repair) return fail(`冷卻中（${Math.ceil(h.goddessReadyAt.repair - ctx.s.time)} 秒）`);
    if (h.gold < sv.price) return fail('金錢不足');
    h.goddessReadyAt.repair = ctx.s.time + sv.cooldown;
    const amount = Math.min(sv.amount, st.maxHp - st.hp);
    st.hp += amount;
    h.gold -= sv.price;
    ctx.events.push({ type: 'statueRepair', time: ctx.s.time, amount });
    return ok(`女神恢復了 ${amount} 點生命`);
  }
  if (c.service === 'regen') {
    const rg = GUARDIAN.regen;
    if (st.regenLevel >= rg.maxLevel) return fail(`${rg.name}已經是最高等級`);
    const cost = regenUpgradeCost(st.regenLevel);
    if (h.gold < cost) return fail('金錢不足');
    h.gold -= cost;
    st.regenLevel += 1;
    ctx.events.push({ type: 'statueRegenUp', time: ctx.s.time, level: st.regenLevel });
    return ok(`${rg.name}升到 ${st.regenLevel} 級：每 ${rg.interval} 秒回復 ${st.regenLevel * rg.perLevel} 生命`);
  }
  if (c.service === 'bless') {
    const sv = GODDESS.bless;
    if (ctx.s.time < h.goddessReadyAt.bless) return fail(`冷卻中（${Math.ceil(h.goddessReadyAt.bless - ctx.s.time)} 秒）`);
    if (h.gold < sv.price) return fail('金錢不足');
    h.goddessReadyAt.bless = ctx.s.time + sv.cooldown;
    h.gold -= sv.price;
    h.blessUntil = Math.max(h.blessUntil, ctx.s.time) + sv.duration;
    ctx.events.push({ type: 'bless', time: ctx.s.time, heroId: h.id, until: h.blessUntil });
    return ok(`獲得光輝祝福：攻擊力 +${Math.round((sv.atkMult - 1) * 100)}%`);
  }
}
