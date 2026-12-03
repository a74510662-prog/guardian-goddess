// 三人各守一路的模擬（2026-12-04 使用者問：三隻法師各守一路，每波清完要多久）
// 用法：npx tsx scripts/tri-lane.ts [hero=fireMage] [seed]
import { HERO_SKILLS, levelNeededFor } from '../src/core/data/heroes';
import { GODDESS, ITEMS, SHOP_STOCK, weaponSlot } from '../src/core/data/items';
import { gateDetour } from '../src/core/data/map';
import { Simulation } from '../src/core/sim';
import type { Command, GameEvent, Hero } from '../src/core/types';

const heroKind = (process.argv[2] ?? 'fireMage') as 'fireMage' | 'knightLeon';
const seed = Number(process.argv[3] ?? 12345);
const IDS = [1, 2, 3];
const sim = new Simulation({ seed, players: IDS.map((id) => ({ id, hero: heroKind })) });
const map = sim.map;

/** 每個人的崗位：城門往女神方向退 3 公尺 */
const posts = map.gates.map((g) => {
  const dx = map.statue.x - g.x;
  const dy = map.statue.y - g.y;
  const d = Math.hypot(dx, dy);
  return { x: g.x + (dx / d) * 3, y: g.y + (dy / d) * 3 };
});

type Act = { at: 'goddess' | 'weapon' | 'armor' | 'accessory' | 'item'; cmd: Omit<Command, 'tick'> };
const BUY_ORDER = ['ringPower', 'hourglass', 'amuletGuard', 'necklaceRegen', 'ringGuard', 'armorChain', 'ringSwift'];
const acts = new Map<number, Act[]>();
let plannedFor = -1;
function plan(h: Hero, first: boolean): Act[] {
  const s = sim.state;
  let gold = h.gold;
  const out: Act[] = [];
  let missing = s.statue.maxHp - s.statue.hp;
  while (first && missing >= 250 && gold >= GODDESS.repair.price) {
    out.push({ at: 'goddess', cmd: { type: 'goddess', playerId: h.playerId, service: 'repair' } });
    gold -= GODDESS.repair.price;
    missing -= GODDESS.repair.amount;
  }
  const ws = weaponSlot(h.items);
  const curPrice = ws >= 0 ? ITEMS[h.items[ws]!.id].price : 0;
  const better = SHOP_STOCK.weapon.map((id) => ITEMS[id]).filter((d) => d.heroes?.includes(h.kind) && d.price > curPrice)
    .sort((a, b) => b.price - a.price).find((d) => d.price <= gold + (ws >= 0 ? curPrice / 2 : 0));
  if (better) {
    if (ws >= 0) {
      out.push({ at: 'weapon', cmd: { type: 'sell', playerId: h.playerId, slot: ws } });
      gold += curPrice / 2;
    }
    out.push({ at: 'weapon', cmd: { type: 'buy', playerId: h.playerId, shop: 'weapon', itemId: better.id } });
    gold -= better.price;
  }
  let empty = h.items.filter((x) => x === null).length - (better && ws < 0 ? 1 : 0);
  for (const id of BUY_ORDER) {
    if (empty <= 0) break;
    const d = ITEMS[id];
    if (h.items.some((x) => x?.id === id) || d.price > gold) continue;
    out.push({ at: d.shop, cmd: { type: 'buy', playerId: h.playerId, shop: d.shop, itemId: id } });
    gold -= d.price;
    empty -= 1;
  }
  return out;
}

const waveStart: number[] = [];
const waveClear: number[] = [];
const spawnEnd: number[] = [];
const statueAt: number[] = [];
let downs = 0;
const kills = new Map<number, number>();
let tick = 0;
while (tick < 20 * 60 * 40) {
  const s = sim.state;
  const cmds: Command[] = [];
  if (!process.env.NOSHOP && s.wave.phase === 'break' && plannedFor !== s.wave.index) {
    plannedFor = s.wave.index;
    s.heroes.forEach((h, i) => acts.set(h.id, plan(h, i === 0)));
  }
  s.heroes.forEach((h, i) => {
    let dx = 0;
    let dy = 0;
    const post = posts[i];
    const gate = map.gates[i];
    if (h.alive) {
      // 自己這一路：城牆內的、或離城門 10 公尺內的敵人，打最靠近女神的那隻
      let target: { x: number; y: number } | null = null;
      let best = Infinity;
      for (const e of s.enemies) {
        if (e.hp <= 0) continue;
        const mine = e.lane === i && (e.inside || Math.hypot(e.x - gate.x, e.y - gate.y) < 10);
        // 別路漏進來、已經靠近女神的也幫忙打
        const leak = e.inside && Math.hypot(e.x - map.statue.x, e.y - map.statue.y) < 8;
        if (!mine && !leak) continue;
        const d = Math.hypot(e.x - map.statue.x, e.y - map.statue.y);
        if (d < best) {
          best = d;
          target = e;
        }
      }
      let gx = post.x;
      let gy = post.y;
      if (target) {
        const keep = heroKind === 'knightLeon' ? 1 : 5;
        const tx = target.x - h.x;
        const ty = target.y - h.y;
        const d = Math.hypot(tx, ty) || 1;
        if (d > keep) {
          gx = target.x - (tx / d) * keep;
          gy = target.y - (ty / d) * keep;
        } else {
          gx = h.x;
          gy = h.y;
        }
      }
      const via = gateDetour(map, h.x, h.y, gx, gy);
      if (via) {
        gx = via.x;
        gy = via.y;
      }
      const ml = Math.hypot(gx - h.x, gy - h.y);
      if (ml > 0.3) {
        dx = (gx - h.x) / ml;
        dy = (gy - h.y) / ml;
      }
    }
    cmds.push({ type: 'move', tick, playerId: h.playerId, dx, dy });
    if (h.alive && s.wave.phase === 'break') {
      const a = acts.get(h.id)?.shift();
      if (a) {
        const n = a.at === 'goddess' ? { x: s.statue.x + 3, y: s.statue.y - 3 } : map.npcs.find((x) => x.shop === a.at)!;
        h.x = h.px = n.x + (a.at === 'goddess' ? 0 : 1.5);
        h.y = h.py = n.y;
        cmds.push({ ...a.cmd, tick } as Command);
      }
    }
    if (h.skillPoints > 0) {
      const opts = HERO_SKILLS[h.kind].filter((k) => (k.maxLevel === undefined || (h.skillLevels[k.key] ?? 0) < k.maxLevel) && h.level >= levelNeededFor(k, h.skillLevels[k.key] ?? 0));
      opts.sort((a, b) => (h.skillLevels[a.key] ?? 0) - (h.skillLevels[b.key] ?? 0));
      if (opts[0]) cmds.push({ type: 'learnSkill', tick, playerId: h.playerId, skill: opts[0].key });
    }
  });
  const events: GameEvent[] = sim.step(cmds);
  tick++;
  for (const ev of events) {
    if (ev.type === 'waveStart') waveStart[ev.index] = ev.time;
    if (ev.type === 'waveClear') {
      waveClear[ev.index] = ev.time;
      statueAt[ev.index] = s.statue.hp;
    }
    if (ev.type === 'heroDown') downs++;
    if (ev.type === 'enemyDeath' && 'heroId' in ev) kills.set(ev.heroId as number, (kills.get(ev.heroId as number) ?? 0) + 1);
  }
  if (s.wave.phase === 'clearing' && spawnEnd[s.wave.index] === undefined) spawnEnd[s.wave.index] = s.time;
  if (s.wave.phase === 'victory' || s.wave.phase === 'defeat') break;
}

const s = sim.state;
console.log(`三隻${heroKind === 'fireMage' ? '火焰法師' : '騎士'}各守一路（seed ${seed}）`);
console.log('波次  出怪完畢  清完  ｜ 女神血量');
for (let i = 0; i < waveStart.length; i++) {
  const a = waveStart[i];
  const c = waveClear[i];
  const sp = spawnEnd[i];
  console.log(`第${String(i + 1).padStart(2)}波  ${sp !== undefined ? (sp - a).toFixed(0).padStart(4) + ' 秒' : '   - '}  ${c !== undefined ? (c - a).toFixed(0).padStart(4) + ' 秒' : '  未清'}  ｜ ${statueAt[i] ?? s.statue.hp}`);
}
console.log(`結果=${s.wave.phase} 總時間=${(s.time / 60).toFixed(1)} 分 女神=${s.statue.hp}/${s.statue.maxHp} 倒地=${downs}`);
console.log(`等級=${s.heroes.map((h) => h.level).join('/')}`);
