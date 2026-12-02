// 交易規則測試：npx tsx scripts/trade-test.ts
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
  players: [{ id: 1, hero: 'fireMage', gold: 1000, weapon: null, items: [{ id: 'potionHeal', charges: 2 }] }],
});
const h = sim.state.heroes[0];
let tick = 0;
const run = (cmds: Omit<Command, 'tick'>[]): GameEvent[] => sim.step(cmds.map((c) => ({ ...c, tick: ++tick }) as Command));
const msgs = (ev: GameEvent[]) => ev.filter((e) => e.type === 'trade').map((e) => (e as { message: string }).message).join(' / ');

check('開局帶入金錢與物品', h.gold === 1000 && h.items[0]?.charges === 2);

let ev = run([{ type: 'buy', playerId: 1, shop: 'weapon', itemId: 'staffRuby' }]);
check('距離太遠不能買', h.weapon === null, msgs(ev));

// 往右走到武器鍛造師旁
for (let i = 0; i < 6; i++) run([{ type: 'move', playerId: 1, dx: 1, dy: 0 }]);
run([{ type: 'move', playerId: 1, dx: 0, dy: 0 }]);
ev = run([{ type: 'buy', playerId: 1, shop: 'weapon', itemId: 'staffRuby' }]);
check('靠近後買武器', h.weapon === 'staffRuby' && h.gold === 680 && h.atk === 42 + 18, `${msgs(ev)} 攻擊=${h.atk}`);

ev = run([{ type: 'buy', playerId: 1, shop: 'weapon', itemId: 'scepterLava' }]);
check('換武器時舊武器半價賣回', h.weapon === 'scepterLava' && h.gold === 680 - 680 + 160 && h.cdr === 0.1, `${msgs(ev)} 金=${h.gold}`);

ev = run([{ type: 'buy', playerId: 1, shop: 'item', itemId: 'potionHeal' }]);
check('在武器鍛造師旁不能買道具', h.items[0]?.charges === 2, msgs(ev));

ev = run([{ type: 'buy', playerId: 1, shop: 'weapon', itemId: 'staffEternal' }]);
check('金錢不足', h.weapon === 'scepterLava', msgs(ev));

ev = run([{ type: 'sell', playerId: 1, slot: 0 }]);
check('賣出藥水（2 瓶 × 20）', h.items[0] === null && h.gold === 160 + 40, `${msgs(ev)} 金=${h.gold}`);

h.hp = 100;
h.items[1] = { id: 'potionHeal', charges: 1 };
ev = run([{ type: 'useItem', playerId: 1, slot: 1 }]);
check('喝藥水回血、用完消失', h.hp === 250 && h.items[1] === null, `HP=${h.hp}`);

sim.state.statue.hp = 1000;
ev = run([{ type: 'goddess', playerId: 1, service: 'repair' }]);
check('修復聖像', sim.state.statue.hp === 1400 && h.gold === 100, `${msgs(ev)} 聖像=${sim.state.statue.hp}`);

const atkBefore = h.atk;
h.gold = 500;
ev = run([{ type: 'goddess', playerId: 1, service: 'bless' }]);
check('光輝祝福攻擊 +25%', h.atk === Math.round(atkBefore * 1.25), `${atkBefore} → ${h.atk}`);
for (let i = 0; i < 20 * 61; i++) {
  run([]);
  if (sim.state.wave.phase === 'defeat') break;
}
check('祝福 60 秒後結束', h.atk === atkBefore || !h.alive, `攻擊=${h.atk}`);

console.log(`\n${pass} 通過，${failCount} 失敗`);
process.exit(failCount ? 1 : 0);
