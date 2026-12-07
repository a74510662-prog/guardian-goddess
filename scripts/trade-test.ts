// 交易與裝備規則測試：npx tsx scripts/trade-test.ts
// 裝備欄 6 格（道具、防具、武器共用，同一件可重複裝、數值疊加），倉庫放著不生效。
import { Simulation } from '../src/core/sim';
import { ITEMS } from '../src/core/data/items';
import { FIRE_MAGE } from '../src/core/data/heroes';
import type { Command, GameEvent } from '../src/core/types';

let pass = 0;
let failCount = 0;
function check(name: string, cond: boolean, extra = ''): void {
  if (cond) pass++;
  else failCount++;
  console.log(`${cond ? '✓' : '✗'} ${name}${extra ? `　${extra}` : ''}`);
}

const sim = new Simulation({
  seed: 1,
  players: [{
    id: 1, hero: 'fireMage', gold: 1000,
    items: [{ id: 'potionHeal', charges: 2 }],
    bag: [{ id: 'ringPower', charges: 1 }],
  }],
});
const h = sim.state.heroes[0];
let tick = 0;
const run = (cmds: Omit<Command, 'tick'>[]): GameEvent[] => sim.step(cmds.map((c) => ({ ...c, tick: ++tick }) as Command));
const msgs = (ev: GameEvent[]) => ev.filter((e) => e.type === 'trade').map((e) => (e as { message: string }).message).join(' / ');
const bagIds = () => h.bag.map((b) => `${b.id}x${b.charges}`).join(',');
const slots = () => h.items.map((i) => i?.id ?? '-').join(',');
const goTo = (shop: string) => {
  const n = sim.map.npcs.find((x) => x.shop === shop)!;
  h.x = h.px = n.x;
  h.y = h.py = n.y + 1.5;
};

// 數值一律從資料讀（2026-12-08：原本寫死攻擊 42、生命 250，法師平衡改過後測試過期）
const BASE_ATK = FIRE_MAGE.atk;
const RING_ATK = ITEMS.ringPower.stats?.atk ?? 0;
const RUBY_ATK = ITEMS.staffRuby.stats?.atk ?? 0;

check('開局帶入金錢、裝備欄、倉庫', h.gold === 1000 && h.items[0]?.charges === 2 && h.bag.length === 1);
check('倉庫裡的戒指不生效', h.atk === BASE_ATK, `攻擊=${h.atk}`);
run([{ type: 'equip', playerId: 1, bagIndex: 0 }]);
check('從倉庫裝上戒指 → 生效', h.atk === BASE_ATK + RING_ATK && h.items[1]?.id === 'ringPower' && h.bag.length === 0, `攻擊=${h.atk}`);
run([{ type: 'unequip', playerId: 1, slot: 1 }]);
check('卸下戒指 → 回倉庫、失效', h.atk === BASE_ATK && h.items[1] === null && h.bag[0]?.id === 'ringPower', `攻擊=${h.atk}`);

let ev = run([{ type: 'buy', playerId: 1, shop: 'weapon', itemId: 'staffRuby' }]);
check('距離太遠不能買', !h.items.some((i) => i?.id === 'staffRuby'), msgs(ev));

goTo('weapon');
ev = run([{ type: 'buy', playerId: 1, shop: 'weapon', itemId: 'staffRuby' }]);
check('武器放進裝備欄空格並生效', h.items[1]?.id === 'staffRuby' && h.gold === 680 && h.atk === BASE_ATK + RUBY_ATK, `${msgs(ev)} 裝備=${slots()}`);

ev = run([{ type: 'buy', playerId: 1, shop: 'weapon', itemId: 'staffApprentice' }]);
check('已有武器 → 第二把也直接裝上、攻擊疊加', h.items.filter((i) => i?.id === 'staffRuby' || i?.id === 'staffApprentice').length === 2 && h.atk > BASE_ATK + RUBY_ATK, `${msgs(ev)} 裝備=${slots()} 攻擊=${h.atk}`);
const atk2 = h.atk;

ev = run([{ type: 'buy', playerId: 1, shop: 'weapon', itemId: 'staffRuby' }]);
check('同一把武器再買一把 → 也裝上、再疊加', h.items.filter((i) => i?.id === 'staffRuby').length === 2 && h.atk === atk2 + (ITEMS.staffRuby.stats?.atk ?? 0), `${msgs(ev)} 裝備=${slots()} 攻擊=${h.atk}`);

// 把兩把紅寶石杖收回倉庫，後面的測試沿用
for (let k = 0; k < 2; k++) run([{ type: 'unequip', playerId: 1, slot: h.items.findIndex((i) => i?.id === 'staffRuby') }]);
ev = run([{ type: 'equip', playerId: 1, bagIndex: h.bag.findIndex((b) => b.id === 'staffRuby'), slot: 4 }]);
check('武器拖到任意空格 → 可以裝', h.items[4]?.id === 'staffRuby', `${msgs(ev)} 裝備=${slots()}`);
run([{ type: 'unequip', playerId: 1, slot: 4 }]);
// 回到後面測試要的狀態：裝備欄＝藥水、學徒法杖；倉庫裡只留一把紅玉法杖
h.items[1] = h.items[2];
h.items[2] = null;
h.bag.splice(h.bag.findIndex((b) => b.id === 'staffRuby'), 1);

h.gold = 5000;
ev = run([{ type: 'sell', playerId: 1, bagIndex: h.bag.findIndex((b) => b.id === 'staffRuby') }]);
check('賣出倉庫裡的武器', !h.bag.some((b) => b.id === 'staffRuby') && h.gold === 5160, `${msgs(ev)} 金=${h.gold}`);

// 裝備欄塞滿：藥水、學徒法杖、4 雙靴子
for (let i = 2; i < 6; i++) h.items[i] = { id: 'bootsWind', charges: 1 };
goTo('armor');
ev = run([{ type: 'buy', playerId: 1, shop: 'armor', itemId: 'armorChain' }]);
check('裝備欄滿了 → 防具進倉庫、不生效', h.bag.some((b) => b.id === 'armorChain') && h.armor === 0, `${msgs(ev)} 護甲=${h.armor}`);

run([{ type: 'equip', playerId: 1, bagIndex: h.bag.findIndex((b) => b.id === 'armorChain'), slot: 2 }]);
check('拖到指定格 → 與靴子互換、護甲生效', h.items[2]?.id === 'armorChain' && h.bag.some((b) => b.id === 'bootsWind') && h.armor === 24, `護甲=${h.armor}`);

goTo('item');
ev = run([{ type: 'buy', playerId: 1, shop: 'item', itemId: 'potionHeal' }]);
check('藥水疊到裝備欄同種格子', h.items[0]?.charges === 3, msgs(ev));

// 法師生命上限很低（基礎 80＋鎖子甲 40），回復量會被生命上限封頂
h.hp = 1;
run([{ type: 'useItem', playerId: 1, slot: 0 }]);
check('喝裝備欄的藥水（回復量不超過生命上限）', h.hp === Math.min(1 + (ITEMS.potionHeal.heal ?? 0), h.maxHp) && h.items[0]?.charges === 2, `HP=${h.hp}／${h.maxHp}`);

// 護甲減傷：24 護甲 → 受到 60/(60+24) ≈ 71%
const before = h.hp;
sim.state.statue.hp = sim.state.statue.maxHp;
h.alive = true;
const evs: GameEvent[] = [];
const orig = h.hp;
// 直接呼叫戰鬥：用投斧打英雄
sim.state.projectiles.push({
  id: 9999, kind: 'axe', team: 'enemy', ownerId: 0, targetId: h.id, x: h.x, y: h.y, px: h.x, py: h.y,
  speed: 10, vx: 0, vy: 0, damageMult: 1, baseAtk: 100, splash: 0, expireAt: sim.state.time + 2,
});
evs.push(...run([]));
const dmg = evs.find((e) => e.type === 'damage' && e.targetKind === 'hero') as { amount: number } | undefined;
check('護甲減傷（100×0.9～1.1 傷害 → 64～79）', !!dmg && dmg.amount >= 64 && dmg.amount <= 79, `受到 ${dmg?.amount}（HP ${orig} → ${h.hp}）`);
void before;

// 商品分類：道具商人只賣消耗品，飾品在飾品商人
goTo('item');
ev = run([{ type: 'buy', playerId: 1, shop: 'item', itemId: 'ringGuard' }]);
check('道具商人不賣戒指', !h.items.some((i) => i?.id === 'ringGuard') && !h.bag.some((b) => b.id === 'ringGuard'), msgs(ev));
goTo('accessory');
const goldBefore = h.gold;
ev = run([{ type: 'buy', playerId: 1, shop: 'accessory', itemId: 'ringGuard' }]);
check('向飾品商人買守護之戒', h.gold === goldBefore - 240 && (h.items.some((i) => i?.id === 'ringGuard') || h.bag.some((b) => b.id === 'ringGuard')), msgs(ev));

// 狂怒藥劑：攻擊 +20%，15 秒後恢復
h.items[3] = { id: 'elixirFury', charges: 2 };
const atk0 = h.atk;
run([{ type: 'useItem', playerId: 1, slot: 3 }]);
check('喝狂怒藥劑 → 攻擊 +20%', h.atk === Math.round(atk0 * 1.2) && h.items[3]?.charges === 1, `攻擊 ${atk0} → ${h.atk}`);
for (let i = 0; i < 16 / 0.05 + 2; i++) run([]);
check('狂怒 15 秒後結束', h.atk === atk0, `攻擊=${h.atk}`);

// 疾風藥劑：速度 +2
h.items[4] = { id: 'elixirHaste', charges: 1 };
run([]);
const sp0 = h.speed;
run([{ type: 'useItem', playerId: 1, slot: 4 }]);
check('喝疾風藥劑 → 速度 +2、用完格子清空', Math.abs(h.speed - sp0 - 2) < 1e-9 && h.items[4] === null, `速度 ${sp0} → ${h.speed}`);

// 2026-12-06 使用者：臨時包包的東西在關卡內可以直接賣（不用找商人）；裝備欄的仍要到商人旁邊
h.x = h.px = sim.map.statue.x;
h.y = h.py = sim.map.statue.y;
h.bag.push({ id: 'ringGuard', charges: 1, loot: true });
const g0 = h.gold;
const nb = h.bag.length;
ev = run([{ type: 'sell', playerId: 1, bagIndex: h.bag.length - 1, remote: true }]);
check('遠離商人直接賣臨時包包的東西', h.gold === g0 + Math.floor(ITEMS.ringGuard.price / 2) && h.bag.length === nb - 1, `${msgs(ev)} 金 ${g0} → ${h.gold}`);
h.items[5] = { id: 'ringGuard', charges: 1 };
ev = run([{ type: 'sell', playerId: 1, slot: 5, remote: true }]);
check('裝備欄的東西不能遠端賣', h.items[5]?.id === 'ringGuard', msgs(ev));
h.items.fill(null);
h.items[0] = { id: 'ringGuard', charges: 1 };
const n0 = h.bag.length;
run([{ type: 'unequip', playerId: 1, slot: 0 }]);
check('卸下放進臨時包包（不限格數）', h.bag.length === n0 + 1 && h.items[0] === null);
h.items.fill(null);
h.items[0] = { id: 'ringGuard', charges: 1 };
run([{ type: 'moveItem', playerId: 1, from: 0, to: 3 }]);
check('裝備欄搬到空格', h.items[0] === null && h.items[3]?.id === 'ringGuard', slots());
h.items[1] = { id: 'armorChain', charges: 1 };
run([{ type: 'moveItem', playerId: 1, from: 1, to: 3 }]);
check('裝備欄互換', h.items[1]?.id === 'ringGuard' && h.items[3]?.id === 'armorChain', slots());

console.log(`\n${pass} 通過，${failCount} 失敗`);
process.exit(failCount ? 1 : 0);
