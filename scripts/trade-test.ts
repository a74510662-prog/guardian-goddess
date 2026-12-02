// 交易與裝備規則測試：npx tsx scripts/trade-test.ts
import { Simulation } from '../src/core/sim';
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
    id: 1, hero: 'fireMage', gold: 1000, weapon: null,
    items: [{ id: 'potionHeal', charges: 2 }],
    bag: [{ id: 'ringPower', charges: 1 }],
  }],
});
const h = sim.state.heroes[0];
let tick = 0;
const run = (cmds: Omit<Command, 'tick'>[]): GameEvent[] => sim.step(cmds.map((c) => ({ ...c, tick: ++tick }) as Command));
const msgs = (ev: GameEvent[]) => ev.filter((e) => e.type === 'trade').map((e) => (e as { message: string }).message).join(' / ');
const bagIds = () => h.bag.map((b) => `${b.id}x${b.charges}`).join(',');

check('開局帶入金錢、物品欄、倉庫', h.gold === 1000 && h.items[0]?.charges === 2 && h.bag.length === 1);
check('倉庫裡的戒指不生效', h.atk === 42, `攻擊=${h.atk}`);

let ev = run([{ type: 'equip', playerId: 1, bagIndex: 0 }]);
check('從倉庫裝上戒指 → 生效', h.atk === 52 && h.items[1]?.id === 'ringPower' && h.bag.length === 0, `攻擊=${h.atk}`);
ev = run([{ type: 'unequip', playerId: 1, slot: 1 }]);
check('卸下戒指 → 回倉庫、失效', h.atk === 42 && h.items[1] === null && h.bag[0]?.id === 'ringPower', `攻擊=${h.atk}`);

ev = run([{ type: 'buy', playerId: 1, shop: 'weapon', itemId: 'staffRuby' }]);
check('距離太遠不能買', h.weapon === null, msgs(ev));

const goTo = (shop: string) => {
  const n = sim.map.npcs.find((x) => x.shop === shop)!;
  h.x = h.px = n.x;
  h.y = h.py = n.y + 1.5;
};
goTo('weapon');
ev = run([{ type: 'buy', playerId: 1, shop: 'weapon', itemId: 'staffRuby' }]);
check('武器欄空著 → 直接裝上', h.weapon === 'staffRuby' && h.gold === 680 && h.atk === 60, msgs(ev));

ev = run([{ type: 'buy', playerId: 1, shop: 'weapon', itemId: 'staffApprentice' }]);
check('已有武器 → 新武器進倉庫、不生效', h.weapon === 'staffRuby' && h.bag.some((b) => b.id === 'staffApprentice') && h.atk === 60, `${msgs(ev)} 倉庫=${bagIds()}`);

const idx = h.bag.findIndex((b) => b.id === 'staffApprentice');
run([{ type: 'equip', playerId: 1, bagIndex: idx }]);
check('從倉庫換武器 → 舊武器回倉庫', h.weapon === 'staffApprentice' && h.bag.some((b) => b.id === 'staffRuby') && h.atk === 50, `倉庫=${bagIds()}`);

ev = run([{ type: 'equip', playerId: 1, bagIndex: h.bag.findIndex((b) => b.id === 'ringPower'), slot: -1 }]);
check('戒指不能放武器欄', h.weapon === 'staffApprentice', msgs(ev));

// 把物品欄塞滿，再買東西 → 進倉庫
h.gold = 5000;
for (let i = 1; i < 6; i++) h.items[i] = { id: 'bootsWind', charges: 1 };
ev = run([{ type: 'sell', playerId: 1, bagIndex: h.bag.findIndex((b) => b.id === 'staffRuby') }]);
check('賣出倉庫裡的武器', !h.bag.some((b) => b.id === 'staffRuby') && h.gold === 5160, `${msgs(ev)} 金=${h.gold}`);

// 走到道具商人旁
goTo('item');
ev = run([{ type: 'buy', playerId: 1, shop: 'item', itemId: 'amuletGuard' }]);
check('物品欄滿了 → 買的東西進倉庫', h.bag.some((b) => b.id === 'amuletGuard') && h.maxHp === 320, `${msgs(ev)} 生命上限=${h.maxHp}`);
ev = run([{ type: 'buy', playerId: 1, shop: 'item', itemId: 'potionHeal' }]);
check('藥水疊到物品欄同種格子', h.items[0]?.charges === 3, msgs(ev));

ev = run([{ type: 'equip', playerId: 1, bagIndex: h.bag.findIndex((b) => b.id === 'amuletGuard'), slot: 2 }]);
check('拖到指定格 → 與原本的靴子互換', h.items[2]?.id === 'amuletGuard' && h.bag.some((b) => b.id === 'bootsWind') && h.maxHp === 440, `生命上限=${h.maxHp}`);

h.hp = 100;
run([{ type: 'useItem', playerId: 1, slot: 0 }]);
check('喝物品欄的藥水', h.hp === 250 && h.items[0]?.charges === 2, `HP=${h.hp}`);

console.log(`\n${pass} 通過，${failCount} 失敗`);
process.exit(failCount ? 1 : 0);
