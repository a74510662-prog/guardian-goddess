import { HERO_SKILLS } from '../src/core/data/heroes';
// 無畫面跑規則層：驗證規則層完全不依賴畫面，並用簡單 AI 測試數值平衡。
// 用法：npx tsx scripts/headless.ts [bot|idle] [seed]
import { Simulation } from '../src/core/sim';
import type { Command, GameEvent } from '../src/core/types';

const mode = process.argv[2] ?? 'bot';
const seed = Number(process.argv[3] ?? 12345);
const heroKind = (process.argv[4] ?? 'fireMage') as 'fireMage' | 'knightLeon';
const sim = new Simulation({ seed, players: [{ id: 1, hero: heroKind }] });

let tick = 0;
const stats = { dmg: 0, crit: 0, hits: 0, heroDowns: 0, kills: 0 };
const bySkill: Record<string, number> = {};
const waveLog: string[] = [];
let fireArrowChecked = false;

while (tick < 20 * 60 * 15) {
  const s = sim.state;
  const h = s.heroes[0];
  let dx = 0;
  let dy = 0;
  if (mode === 'bot' && h.alive) {
    // 找最靠近神像的敵人，站在它和神像之間、保持 5 單位距離
    let target = null as null | { x: number; y: number };
    let best = Infinity;
    for (const e of s.enemies) {
      if (!e.inside) continue;
      const d = Math.hypot(e.x, e.y);
      if (d < best) {
        best = d;
        target = e;
      }
    }
    let gx = 0;
    let gy = 3.5;
    if (target) {
      const d = Math.hypot(target.x, target.y) || 1;
      // 遠程保持 5 單位；近戰貼上去打
      const keep = heroKind === 'knightLeon' ? 1.0 : 5;
      const k = Math.max(heroKind === 'knightLeon' ? 0 : 3.5, d - keep) / d;
      gx = target.x * k;
      gy = target.y * k;
    }
    const mx = gx - h.x;
    const my = gy - h.y;
    const ml = Math.hypot(mx, my);
    if (ml > 0.3) {
      dx = mx / ml;
      dy = my / ml;
    }
  }
  const cmds: Command[] = [{ type: 'move', tick, playerId: 1, dx, dy }];
  // 有技能點就點給目前等級最低的技能
  if (h.skillPoints > 0) {
    const opts = HERO_SKILLS[h.kind].filter((k) => (h.skillLevels[k.key] ?? 0) < k.maxLevel);
    opts.sort((a, b) => (h.skillLevels[a.key] ?? 0) - (h.skillLevels[b.key] ?? 0));
    if (opts[0]) cmds.push({ type: 'learnSkill', tick, playerId: 1, skill: opts[0].key });
  }
  const events: GameEvent[] = sim.step(cmds);
  tick++;
  for (const ev of events) {
    if (ev.type === 'damage' && ev.targetKind === 'enemy') {
      stats.dmg += ev.amount;
      bySkill[ev.skill] = (bySkill[ev.skill] ?? 0) + ev.amount;
      stats.hits++;
      if (ev.crit) stats.crit++;
    }
    if (ev.type === 'heroDown') stats.heroDowns++;
    if (ev.type === 'enemyDeath') stats.kills++;
    if (ev.type === 'waveStart') waveLog.push(`t=${ev.time.toFixed(1)} 第${ev.index + 1}波開始 神像=${s.statue.hp}`);
    if (ev.type === 'waveClear') waveLog.push(`t=${ev.time.toFixed(1)} 第${ev.index + 1}波清除 神像=${s.statue.hp} 英雄HP=${h.hp}`);
    if (ev.type === 'castStart' && !fireArrowChecked) {
      fireArrowChecked = true;
      const hits = s.scheduled.map((a) => (a.at - ev.time).toFixed(2));
      console.log('火焰箭排程（相對施法秒數）:', hits.join(', '));
    }
  }
  const ph = s.wave.phase;
  if (ph === 'victory' || ph === 'defeat') break;
}

const s = sim.state;
console.log(waveLog.join('\n'));
console.log(`結果=${s.wave.phase} 時間=${s.time.toFixed(1)}s 神像=${s.statue.hp}/${s.statue.maxHp}`);
console.log(`擊殺=${stats.kills} 命中=${stats.hits} 暴擊率=${(stats.crit / stats.hits * 100).toFixed(1)}% 英雄倒地=${stats.heroDowns} 金錢=${s.heroes[0].gold} 經驗=${s.heroes[0].exp}`);
console.log(`等級=${s.heroes[0].level} 技能=${JSON.stringify(s.heroes[0].skillLevels)} 剩餘點數=${s.heroes[0].skillPoints} 攻擊=${s.heroes[0].atk} 生命=${s.heroes[0].maxHp}`);
console.log('技能傷害占比:', Object.entries(bySkill).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${((v / stats.dmg) * 100).toFixed(0)}%`).join('  '));
