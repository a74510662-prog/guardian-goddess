// 交易：向商人買賣、使用消耗品、向女神祈求服務。全部經由指令進入規則層。
import { GODDESS, GODDESS_RANGE, INVENTORY_SIZE, ITEMS, SHOP_NAMES, SHOP_RANGE, SHOP_STOCK, computeStats, sellPrice } from '../data/items';
import type { MapDef } from '../data/map';
import { dist } from '../math';
import type { BuyCommand, Command, GoddessCommand, Hero, SellCommand, UseItemCommand } from '../types';
import type { Ctx } from './combat';

/** 依裝備與祝福重新計算英雄數值；生命上限提高時，多出來的部分直接補血 */
export function recomputeStats(ctx: Ctx, h: Hero): void {
  const mult = ctx.s.time < h.blessUntil ? GODDESS.bless.atkMult : 1;
  const st = computeStats(h.kind, h.weapon, h.items, mult);
  if (st.maxHp > h.maxHp && h.alive) h.hp += st.maxHp - h.maxHp;
  h.maxHp = st.maxHp;
  h.hp = Math.min(h.hp, h.maxHp);
  h.atk = st.atk;
  h.speed = st.speed;
  h.regen = st.regen;
  h.cdr = st.cdr;
}

export function applyTradeCommand(ctx: Ctx, map: MapDef, c: Command): void {
  const s = ctx.s;
  const p = s.players.find((pl) => pl.id === c.playerId);
  const h = p ? s.heroes.find((x) => x.id === p.heroId) : undefined;
  if (!h) return;
  const fail = (message: string): void => {
    ctx.events.push({ type: 'trade', time: s.time, heroId: h.id, ok: false, message });
  };
  const ok = (message: string): void => {
    ctx.events.push({ type: 'trade', time: s.time, heroId: h.id, ok: true, message });
  };
  if (!h.alive) return fail('倒地時無法交易');

  switch (c.type) {
    case 'buy':
      buy(ctx, map, h, c, ok, fail);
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
    default:
      return;
  }
  recomputeStats(ctx, h);
}

type Say = (m: string) => void;

function nearShop(map: MapDef, h: Hero, shop?: 'item' | 'weapon'): boolean {
  return map.npcs.some((n) => (!shop || n.shop === shop) && dist(h.x, h.y, n.x, n.y) <= SHOP_RANGE);
}

function buy(ctx: Ctx, map: MapDef, h: Hero, c: BuyCommand, ok: Say, fail: Say): void {
  const def = ITEMS[c.itemId];
  if (!def || def.shop !== c.shop || !SHOP_STOCK[c.shop].includes(c.itemId)) return fail('這裡沒有賣這個');
  if (!nearShop(map, h, c.shop)) return fail(`離${SHOP_NAMES[c.shop]}太遠了`);
  if (def.heroes && !def.heroes.includes(h.kind)) return fail('這個英雄無法使用');
  if (h.gold < def.price) return fail('金錢不足');

  if (def.slot === 'weapon') {
    let refund = 0;
    if (h.weapon) refund = sellPrice({ id: h.weapon, charges: 1 });
    h.gold -= def.price;
    h.gold += refund;
    const old = h.weapon ? ITEMS[h.weapon]?.name : null;
    h.weapon = def.id;
    return ok(old ? `裝備了${def.name}（${old}以 ${refund} 金賣回）` : `裝備了${def.name}`);
  }

  // 消耗品先疊到同種的格子
  if (def.maxCharges) {
    const stack = h.items.find((it) => it && it.id === def.id && it.charges < def.maxCharges!);
    if (stack) {
      stack.charges += 1;
      h.gold -= def.price;
      return ok(`買了${def.name}（${stack.charges} 個）`);
    }
  }
  const slot = h.items.findIndex((it) => it === null);
  if (slot < 0 || slot >= INVENTORY_SIZE) return fail('物品欄已滿');
  h.items[slot] = { id: def.id, charges: 1 };
  h.gold -= def.price;
  ok(`買了${def.name}`);
  void ctx;
}

function sell(map: MapDef, h: Hero, c: SellCommand, ok: Say, fail: Say): void {
  if (!nearShop(map, h)) return fail('要在商人旁邊才能賣東西');
  if (c.slot === -1) {
    if (!h.weapon) return fail('沒有裝備武器');
    const gold = sellPrice({ id: h.weapon, charges: 1 });
    const name = ITEMS[h.weapon]?.name ?? '武器';
    h.weapon = null;
    h.gold += gold;
    return ok(`賣出${name}，得到 ${gold} 金`);
  }
  const stack = h.items[c.slot];
  if (!stack) return fail('這格是空的');
  const gold = sellPrice(stack);
  h.items[c.slot] = null;
  h.gold += gold;
  ok(`賣出${ITEMS[stack.id]?.name ?? '物品'}，得到 ${gold} 金`);
}

function useItem(ctx: Ctx, h: Hero, c: UseItemCommand, fail: Say): void {
  const stack = h.items[c.slot];
  if (!stack) return;
  const def = ITEMS[stack.id];
  if (!def?.heal) return fail(`${def?.name ?? '這個物品'}是被動效果，帶在身上就有用`);
  if (h.hp >= h.maxHp) return fail('生命已經是滿的');
  const amount = Math.min(def.heal, h.maxHp - h.hp);
  h.hp += amount;
  stack.charges -= 1;
  if (stack.charges <= 0) h.items[c.slot] = null;
  ctx.events.push({ type: 'heal', time: ctx.s.time, heroId: h.id, amount: Math.round(amount) });
}

function goddess(ctx: Ctx, h: Hero, c: GoddessCommand, ok: Say, fail: Say): void {
  const st = ctx.s.statue;
  if (dist(h.x, h.y, st.x, st.y) > GODDESS_RANGE) return fail('離女神太遠了');
  if (c.service === 'repair') {
    const sv = GODDESS.repair;
    if (st.hp >= st.maxHp) return fail('聖像完好無缺');
    if (h.gold < sv.price) return fail('金錢不足');
    const amount = Math.min(sv.amount, st.maxHp - st.hp);
    st.hp += amount;
    h.gold -= sv.price;
    ctx.events.push({ type: 'statueRepair', time: ctx.s.time, amount });
    return ok(`聖像恢復了 ${amount} 點耐久`);
  }
  if (c.service === 'bless') {
    const sv = GODDESS.bless;
    if (h.gold < sv.price) return fail('金錢不足');
    h.gold -= sv.price;
    h.blessUntil = Math.max(h.blessUntil, ctx.s.time) + sv.duration;
    ctx.events.push({ type: 'bless', time: ctx.s.time, heroId: h.id, until: h.blessUntil });
    return ok(`獲得光輝祝福：攻擊力 +${Math.round((sv.atkMult - 1) * 100)}%`);
  }
}
