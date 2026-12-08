// 無畫面跑規則層：驗證規則層完全不依賴畫面，並用簡單 AI 測試數值平衡。
// 用法：npx tsx scripts/headless.ts [bot|idle] [seed] [hero] [noshop|stack]
// 2026-12-08 第 1 章改 20 波：波數、Boss 波都讀 data/waves.ts（WAVES_CH1）；Boss 在場時限時暫停、Boss 波後 30 秒整備都在規則層，
// 機器人在休息／整備時間（phase＝break）會去買東西；另外記錄「場上存活敵人最多幾隻」（不含野怪）
import { HERO_SKILLS, levelNeededFor } from '../src/core/data/heroes';
import { GODDESS, ITEMS, SHOP_STOCK, weaponSlot } from '../src/core/data/items';
import { gateDetour } from '../src/core/data/map';
import { Simulation } from '../src/core/sim';
import type { Command, GameEvent } from '../src/core/types';
import { skillDisplayName } from '../src/core/data/skill-names';
import { collectLoot } from '../src/core/systems/loot';
import { TALENT_TREE_BY_ID } from '../src/core/data/talents';
import { diffLabel, parseDiff } from '../src/core/data/difficulty';

const mode = process.argv[2] ?? 'bot';
const seed = Number(process.argv[3] ?? 12345);
const heroKind = (process.argv[4] ?? 'fireMage') as 'fireMage' | 'knightLeon' | 'archer' | 'priest';
// ATTRS=str:60,luk:30：帶屬性點進關卡（2026-12-07 屬性點系統測試用）
const attrs = Object.fromEntries((process.env.ATTRS ?? '').split(',').filter(Boolean).map((kv) => {
  const [k, v] = kv.split(':');
  return [k, Number(v) || 0];
}));
// TALENTS=fireMage.basic（整棵點滿）或 fireMage.basic.ignite:1,fireMage.basic.searing:5（逐節點），可混用
const talents: Record<string, Record<string, number>> = {};
for (const spec of (process.env.TALENTS ?? '').split(',').filter(Boolean)) {
  const [path, lvStr] = spec.split(':');
  const tree = TALENT_TREE_BY_ID[path];
  if (tree) {
    talents[path] = Object.fromEntries(tree.nodes.map((n) => [n.id, n.max]));
    continue;
  }
  const i = path.lastIndexOf('.');
  const t = TALENT_TREE_BY_ID[path.slice(0, i)];
  if (!t) throw new Error(`找不到天賦樹 ${path}`);
  (talents[t.id] ??= {})[path.slice(i + 1)] = Number(lvStr) || 1;
}
// DIFF=hard:3、DIFF=困難3 或 DIFF=13（1～30 階）：指定難度（2026-12-07）；不填＝普通 1
const difficulty = parseDiff(process.env.DIFF);
// 場外等級（2026-12-08）：OUTLV=30 ＝進關卡時有 30 級素質（不填＝1 級，和沒有場外等級時一樣）
const outerLevel = Number(process.env.OUTLV) || 1;
// 副職專精天賦（2026-12-08）：BORROW=fireStorm,smite（固定 5 級）或 BORROW=fireStorm:10；借來路線的天賦另用 TALENTS 帶
const borrowed = Object.fromEntries((process.env.BORROW ?? '').split(',').filter(Boolean).map((kv) => {
  const [k, v] = kv.split(':');
  return [k, Number(v) || 5];
}));
const sim = new Simulation({ seed, players: [{ id: 1, hero: heroKind, attrs, talents, outerLevel, ...(process.env.BORROW ? { borrowed } : {}) }], difficulty });
const evades = { dodge: 0, evade: 0 };
/** 地獄環境傷害：落下次數、打中次數（機器人不會躲） */
const hazard = { n: 0, hit: 0 };

let tick = 0;
/** 場上存活敵人（不含野怪）最多幾隻、發生在第幾波、時間；每波開始時（＝上一波剩下的）場上幾隻 */
const alive = { max: 0, wave: 0, at: 0 };
const aliveAtWaveStart: string[] = [];
let lastStarted = 0;
/** 女神受到的傷害來源（技能代號／敵人種類） */
const statueBy: Record<string, number> = {};
const statueLast = { wave: 0, by: {} as Record<string, number> };
const stats = { dmg: 0, crit: 0, hits: 0, heroDowns: 0, kills: 0 };
const bySkill: Record<string, number> = {};
const waveLog: string[] = [];
let fireArrowChecked = false;
let lootDrops = 0;
const lootBySrc: Record<string, number> = {};
const lootByQ = [0, 0, 0, 0];
const killBy: Record<string, number> = {};

// 波次之間的補給：請女神回血、換更好的武器、空格買飾品防具（測試用：直接瞬移到 NPC 旁邊）
const bossStat: Record<string, number> = {};
const bossDmg: Record<string, number> = {};
const shopMode = process.argv[5] !== 'noshop';
/** stack：裝備欄全部疊武器（買得起最貴的那把，滿了就把最便宜的賣掉換） */
const stackMode = process.argv[5] === 'stack';
type Act = { at: 'goddess' | 'item' | 'weapon' | 'armor' | 'accessory'; cmd: Omit<Command, 'tick'> };
let acts: Act[] = [];
let plannedFor = -1;
// STONES=fire,ice：先買元素石（例：STONES=fire,ice 買火＋冰各一顆）
const STONE_IDS: Record<string, string> = { fire: 'stoneFire', ice: 'stoneIce' };
const BUY_ORDER = [...(process.env.STONES ?? '').split(',').filter(Boolean).map((k) => STONE_IDS[k]), 'ringPower', 'hourglass', 'amuletGuard', 'necklaceRegen', 'ringGuard', 'armorChain', 'ringSwift'];
function planShopping(): void {
  const s = sim.state;
  const h = s.heroes[0];
  let gold = h.gold;
  acts = [];
  let missing = s.statue.maxHp - s.statue.hp;
  while (missing >= 250 && gold >= GODDESS.repair.price) {
    acts.push({ at: 'goddess', cmd: { type: 'goddess', playerId: 1, service: 'repair' } });
    gold -= GODDESS.repair.price;
    missing -= GODDESS.repair.amount;
  }
  // 武器：買得起更貴的就先賣舊的再買
  const ws = weaponSlot(h.items);
  const curPrice = ws >= 0 ? ITEMS[h.items[ws]!.id].price : 0;
  const better = SHOP_STOCK.weapon.map((id) => ITEMS[id]).filter((d) => d.heroes?.includes(h.kind) && d.price > curPrice)
    .sort((a, b) => b.price - a.price).find((d) => d.price <= gold + (ws >= 0 ? curPrice / 2 : 0));
  if (better) {
    if (ws >= 0) {
      acts.push({ at: 'weapon', cmd: { type: 'sell', playerId: 1, slot: ws } });
      gold += curPrice / 2;
    }
    acts.push({ at: 'weapon', cmd: { type: 'buy', playerId: 1, shop: 'weapon', itemId: better.id } });
    gold -= better.price;
  }
  if (stackMode) {
    const mine = SHOP_STOCK.weapon.map((id) => ITEMS[id]).filter((d) => d.heroes?.includes(h.kind)).sort((a, b) => b.price - a.price);
    // 模擬賣買後的裝備欄（只看價格）
    const slots = h.items.map((x, i) => ({ i, price: x ? ITEMS[x.id].price : 0 }));
    if (better) {
      const w = slots.find((x) => x.i === ws) ?? slots.find((x) => x.price === 0);
      if (w) w.price = better.price;
    }
    for (let n = 0; n < 6; n++) {
      slots.sort((a, b) => a.price - b.price);
      const low = slots[0];
      const pick = mine.find((d) => d.price <= gold + low.price / 2 && d.price > low.price);
      if (!pick) break;
      if (low.price > 0) {
        acts.push({ at: 'weapon', cmd: { type: 'sell', playerId: 1, slot: low.i } });
        gold += low.price / 2;
      }
      acts.push({ at: 'weapon', cmd: { type: 'buy', playerId: 1, shop: 'weapon', itemId: pick.id } });
      gold -= pick.price;
      low.price = pick.price;
    }
    return;
  }
  let empty = h.items.filter((x) => x === null).length - (better && ws < 0 ? 1 : 0);
  for (const id of BUY_ORDER) {
    if (empty <= 0) break;
    const d = ITEMS[id];
    if (h.items.some((x) => x?.id === id) || d.price > gold) continue;
    acts.push({ at: d.shop, cmd: { type: 'buy', playerId: 1, shop: d.shop, itemId: id } });
    gold -= d.price;
    empty -= 1;
  }
}

/** 機器人脫困狀態：at＝上次檢查的 tick、x/y＝當時位置、until＝側移到哪個 tick、side＝往左(1)或右(-1)繞 */
const unstuck = { at: 0, x: 0, y: 0, wanted: false, until: -1, side: 1, lastEscape: -1 };

// 20 波約 25～28 分鐘，上限放寬到 45 分鐘
while (tick < 20 * 60 * 45) {
  const s = sim.state;
  const h = s.heroes[0];
  let dx = 0;
  let dy = 0;
  if (mode === 'bot' && h.alive) {
    // 找最靠近神像的敵人，站在它和神像之間、保持 5 單位距離
    let target = null as null | { x: number; y: number };
    let best = Infinity;
    const SX = s.statue.x;
    const SY = s.statue.y;
    for (const e of s.enemies) {
      if (!e.inside) continue;
      const d = Math.hypot(e.x - SX, e.y - SY);
      if (d < best) {
        best = d;
        target = e;
      }
    }
    let gx = SX + 3;
    let gy = SY - 3;
    if (target) {
      const d = Math.hypot(target.x - SX, target.y - SY) || 1;
      // 遠程保持 5 單位；近戰貼上去打
      const keep = heroKind === 'knightLeon' ? 1.0 : heroKind === 'archer' ? 6.5 : heroKind === 'priest' ? 6 : 5;
      const k = Math.max(heroKind === 'knightLeon' ? 0 : 3.5, d - keep) / d;
      gx = SX + (target.x - SX) * k;
      gy = SY + (target.y - SY) * k;
    }
    // 目標在城牆另一側：先走到最近的城門
    const via = gateDetour(sim.map, h.x, h.y, gx, gy);
    if (via) {
      gx = via.x;
      gy = via.y;
    }
    const mx = gx - h.x;
    const my = gy - h.y;
    const ml = Math.hypot(mx, my);
    if (ml > 0.3) {
      dx = mx / ml;
      dy = my / ml;
    }
    // 脫困（2026-12-08）：正面頂到障礙物（例如城門正南方的長條道具 (9.9,-21.6)）時推力互相抵銷會原地卡死。
    // 每 1 秒檢查一次：一直想走卻幾乎沒動（且身邊沒有敵人），就往側面（垂直目標方向）繞 1 秒；連續卡住就換邊。只影響模擬機器人。
    if (dx || dy) {
      if (tick >= unstuck.until) {
        if (tick - unstuck.at >= 20) {
          const moved = Math.hypot(h.x - unstuck.x, h.y - unstuck.y);
          // 身邊有敵人＝在打架被擋（近戰本來就貼著打），不算卡住；只處理被地形卡住
          const crowd = s.enemies.some((e) => Math.hypot(e.x - h.x, e.y - h.y) < 2.5);
          if (unstuck.wanted && moved < 0.3 && !crowd) {
            unstuck.side = unstuck.lastEscape === unstuck.at ? -unstuck.side : unstuck.side;
            unstuck.until = tick + 20;
            unstuck.lastEscape = tick + 20;
          }
          unstuck.at = tick;
          unstuck.x = h.x;
          unstuck.y = h.y;
          unstuck.wanted = true;
        }
      }
      if (tick < unstuck.until) {
        // 側移為主、帶一點往目標的分量，繞過障礙物
        const sx = -dy * unstuck.side;
        const sy = dx * unstuck.side;
        const ex = sx * 0.9 + dx * 0.1;
        const ey = sy * 0.9 + dy * 0.1;
        const el = Math.hypot(ex, ey) || 1;
        dx = ex / el;
        dy = ey / el;
      }
    } else {
      unstuck.wanted = false;
    }
  }
  const cmds: Command[] = [{ type: 'move', tick, playerId: 1, dx, dy }];
  // SHOPANY=1：每波一開始也去買（2026-12-04：每波限時 1 分鐘後，單人幾乎沒有休息時間）
  const shopNow = s.wave.phase === 'break' || (!!process.env.SHOPANY && s.wave.phase === 'spawning');
  if (shopMode && mode === 'bot' && h.alive && shopNow) {
    if (plannedFor !== s.wave.index) {
      plannedFor = s.wave.index;
      planShopping();
    }
    const a = acts.shift();
    if (a) {
      const n = a.at === 'goddess' ? { x: s.statue.x + 3, y: s.statue.y - 3 } : sim.map.npcs.find((x) => x.shop === a.at)!;
      h.x = h.px = n.x + (a.at === 'goddess' ? 0 : 1.5);
      h.y = h.py = n.y;
      cmds.push({ ...a.cmd, tick } as Command);
    }
  }
  // 有技能點就點給目前等級最低的技能
  if (h.skillPoints > 0) {
    const opts = HERO_SKILLS[h.kind].filter((k) => (h.skillLevels[k.key] ?? 0) < k.maxLevel && h.level >= levelNeededFor(k, h.skillLevels[k.key] ?? 0));
    opts.sort((a, b) => (h.skillLevels[a.key] ?? 0) - (h.skillLevels[b.key] ?? 0));
    // 環境變數 SKILLFIRST=frenzy：優先點這個技能（測試用）
    const first = process.env.SKILLFIRST;
    if (first) opts.sort((a, b) => (b.key === first ? 1 : 0) - (a.key === first ? 1 : 0));
    if (opts[0]) cmds.push({ type: 'learnSkill', tick, playerId: 1, skill: opts[0].key });
  }
  const cls = new Map(s.enemies.map((e) => [e.id, e.boss ? 'boss' : e.kind === 'boarKing' ? 'boarKing' : e.camp ? 'camp' : e.elite ? 'elite' : 'normal']));
  const events: GameEvent[] = sim.step(cmds);
  if (process.env.DBG && tick % 900 === 0 && s.time > Number(process.env.DBG)) console.log(`t=${s.time.toFixed(0)} hero=(${h.x.toFixed(1)},${h.y.toFixed(1)}) alive=${h.alive} statue=${s.statue.hp} near=${s.enemies.filter((e) => Math.hypot(e.x - s.statue.x, e.y - s.statue.y) < 5).length} inside=${s.enemies.filter((e) => e.inside).length} total=${s.enemies.length} ${s.enemies.slice(0, 4).map((e) => `${e.kind}(${e.x.toFixed(1)},${e.y.toFixed(1)}) wp${e.wp} lane${e.lane}`).join(" ")}`);
  tick++;
  for (const ev of events) {
    if (ev.type === 'damage' && ev.targetKind === 'enemy') {
      stats.dmg += ev.amount;
      bySkill[ev.skill] = (bySkill[ev.skill] ?? 0) + ev.amount;
      stats.hits++;
      if (ev.crit) stats.crit++;
    }
    if (ev.type === 'damage' && ev.targetKind === 'statue') {
      statueBy[ev.skill] = (statueBy[ev.skill] ?? 0) + ev.amount;
      // 最後一波（失守那波）另外記，含英雄倒地時受的傷害
      if (lastStarted !== statueLast.wave) {
        statueLast.wave = lastStarted;
        statueLast.by = {};
      }
      const key = `${ev.skill}${h.alive ? '' : '(英雄倒地中)'}`;
      statueLast.by[key] = (statueLast.by[key] ?? 0) + ev.amount;
    }
    if (ev.type === 'heroDown') stats.heroDowns++;
    if (ev.type === 'heroEvade') evades[ev.kind]++;
    if (ev.type === 'hazardHit') { hazard.n++; if (ev.hit.length) hazard.hit++; }
    if (ev.type === 'lootDrop') { lootDrops++; lootBySrc[ev.src] = (lootBySrc[ev.src] ?? 0) + 1; lootByQ[ev.quality]++; }
    // Boss 統計（2026-12-04 新 Boss 獸人戰士）
    if (ev.type === 'bossWarn') bossStat[ev.skill] = (bossStat[ev.skill] ?? 0) + 1;
    if (ev.type === 'phoenixDeath') bossStat.phoenixToEgg = (bossStat.phoenixToEgg ?? 0) + 1;
    if (ev.type === 'phoenixEggBreak') bossStat.eggBroken = (bossStat.eggBroken ?? 0) + 1;
    if (ev.type === 'phoenixRebirth') bossStat.eggHatched = (bossStat.eggHatched ?? 0) + 1;
    if (ev.type === 'bossAxePick') bossStat.pick = (bossStat.pick ?? 0) + 1;
    if (ev.type === 'heroStun') bossStat.stun = (bossStat.stun ?? 0) + 1;
    if (ev.type === 'heroDown' && s.enemies.some((e) => e.boss)) bossStat.downs = (bossStat.downs ?? 0) + 1;
    if (ev.type === 'damage' && ev.targetKind === 'hero' && /^boss|bleed|orcBerserker/.test(ev.skill)) bossDmg[ev.skill] = (bossDmg[ev.skill] ?? 0) + ev.amount;
    if (ev.type === 'finalBossIncoming') waveLog.push(`t=${ev.time.toFixed(1)} 最後一波小怪清完，t=${ev.at.toFixed(1)} 出 Boss 神像=${s.statue.hp}`);
    if (ev.type === 'bossSpawn') {
      const b = s.enemies.find((e) => e.id === ev.enemyId);
      waveLog.push(`t=${ev.time.toFixed(1)} Boss 出現（${['上', '中', '下'][b?.lane ?? 1]}路 血${b?.maxHp} 攻${b?.atk}） 神像=${s.statue.hp}`);
    }
    if (ev.type === 'enemyDeath' && cls.get(ev.enemyId) === 'boss') waveLog.push(`t=${ev.time.toFixed(1)} Boss 被擊敗 神像=${s.statue.hp}`);
    if (ev.type === 'enemyDeath') { stats.kills++; const c = cls.get(ev.enemyId) ?? '?'; killBy[c] = (killBy[c] ?? 0) + 1; }
    if (ev.type === 'waveStart') {
      lastStarted = ev.index + 1;
      const n = s.enemies.filter((e) => !e.camp && e.hp > 0).length;
      aliveAtWaveStart.push(`${ev.index + 1}:${n}`);
      waveLog.push(`t=${ev.time.toFixed(1)} 第${ev.index + 1}波開始 神像=${s.statue.hp} 場上殘留=${n} 英雄Lv${h.level}`);
    }
    if (ev.type === 'waveClear') waveLog.push(`t=${ev.time.toFixed(1)} 第${ev.index + 1}波清除 神像=${s.statue.hp} 英雄HP=${h.hp}`);
    if (ev.type === 'castStart' && !fireArrowChecked) {
      fireArrowChecked = true;
      const hits = s.scheduled.map((a) => (a.at - ev.time).toFixed(2));
      console.log('火焰箭排程（相對施法秒數）:', hits.join(', '));
    }
  }
  {
    let n = 0;
    for (const e of s.enemies) if (!e.camp && e.hp > 0) n++;
    if (n > alive.max) {
      alive.max = n;
      alive.wave = lastStarted;
      alive.at = s.time;
    }
  }
  const ph = s.wave.phase;
  if (ph === 'victory' || ph === 'defeat') break;
}

const s = sim.state;
// 有指定難度才印（普通 1 時輸出和以前一樣）
if (process.env.OUTLV) console.log(`場外等級=${outerLevel}`);
if (process.env.BORROW) console.log(`副職專精=${JSON.stringify(s.heroes[0].borrowed)}`);
if (process.env.DIFF) console.log(`難度=${diffLabel(difficulty)}（第 ${difficulty} 階）${JSON.stringify(s.diff)}${s.diff.envDamage ? ` 環境傷害 落下${hazard.n} 打中${hazard.hit}（機器人不會躲）` : ''}`);
console.log(waveLog.join('\n'));
const bossLeft = s.enemies.filter((e) => e.boss && e.hp > 0);
if (bossLeft.length) console.log(`Boss 剩餘血量=${bossLeft.map((b) => `${Math.round(b.hp)}/${b.maxHp}`).join('、')} 場上敵人=${s.enemies.length}`);
console.log(`場上存活敵人最多=${alive.max}（第 ${alive.wave} 波 t=${alive.at.toFixed(0)}s） 每波開始時殘留=${aliveAtWaveStart.join(' ')}`);
console.log('女神受傷來源:', Object.entries(statueBy).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${Math.round(v)}`).join('  '));
console.log(`女神受傷來源（第 ${statueLast.wave} 波）:`, Object.entries(statueLast.by).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${Math.round(v)}`).join('  '));
// 一行摘要（批次模擬用）：撐到第幾波＝最後開始的那一波；打贏＝全部波數
console.log(`摘要 hero=${heroKind} seed=${seed} 結果=${s.wave.phase} 波=${s.wave.phase === 'victory' ? s.wave.total : lastStarted}/${s.wave.total} 時間=${(s.time / 60).toFixed(1)}分 最大存活=${alive.max}@W${alive.wave} 等級=${s.heroes[0].level} 神像=${s.statue.hp}`);
console.log(`結果=${s.wave.phase} 時間=${s.time.toFixed(1)}s 神像=${s.statue.hp}/${s.statue.maxHp}`);
console.log(`裝備=${s.heroes[0].items.map((i) => i?.id ?? '-').join(',')}`);
console.log(`擊殺=${stats.kills} 命中=${stats.hits} 暴擊率=${(stats.crit / stats.hits * 100).toFixed(1)}% 英雄倒地=${stats.heroDowns} 金錢=${s.heroes[0].gold} 經驗=${s.heroes[0].exp}`);
console.log(`等級=${s.heroes[0].level} 技能=${JSON.stringify(s.heroes[0].skillLevels)} 剩餘點數=${s.heroes[0].skillPoints} 攻擊=${s.heroes[0].atk} 生命=${s.heroes[0].maxHp}`);
console.log('技能傷害占比:', Object.entries(bySkill).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${((v / stats.dmg) * 100).toFixed(0)}%`).join('  '));
console.log('Boss 出招:', JSON.stringify(bossStat), ' Boss 對英雄傷害:', JSON.stringify(bossDmg));
// 屬性點（有帶 ATTRS 才印，0 點時輸出和以前一樣）
if (Object.keys(attrs).length) {
  const h0 = s.heroes[0];
  console.log(`屬性點=${JSON.stringify(h0.attrs)} 物理攻擊+${h0.physAtk} 法術攻擊+${h0.spellAtk} 遠程+${h0.rangedAtk} 閃避=${(h0.dodge * 100).toFixed(1)}% 迴避=${(h0.evade * 100).toFixed(1)}% 異常抗性=${(h0.statusResist * 100).toFixed(1)}% 閃避次數=${evades.dodge} 迴避次數=${evades.evade}`);
}
// 2026-12-06 結算統計（規則層 hero.stats）與掉寶
{
  const h0 = s.heroes[0];
  const fmt = (t: Record<string, number>) => Object.entries(t).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${skillDisplayName(k)} ${Math.round(v)}`).join('、') || '無';
  console.log(`結算統計：EXP=${h0.stats.expEarned} 對敵人=[${fmt(h0.stats.dmgEnemy)}] 對Boss=[${fmt(h0.stats.dmgBoss)}] 承受=${JSON.stringify(h0.stats.taken)}`);
  console.log(`生命恢復=[${fmt(h0.stats.heal)}] 治療輸出=${JSON.stringify(Object.fromEntries(Object.entries(h0.stats.healDone).map(([k, v]) => [skillDisplayName(k), { 自己: Math.round(v.self), 隊友: Math.round(v.ally), 女神: Math.round(v.goddess) }])))}`);
  const loot = collectLoot(h0);
  console.log(`掉落事件 ${lootDrops} 件（含被賣掉的） 來源=${JSON.stringify(lootBySrc)} 擊殺分類=${JSON.stringify(killBy)} 掉寶增益=${s.heroes[0].lootBonus.toFixed(1)} 品質(普/精/稀/傳)=${lootByQ.join('/')}`);
  console.log(`掉落 ${loot.length} 件：${loot.map((l) => `${ITEMS[l.stack.id].name}${l.stack.q ? `[q${l.stack.q}:${(l.stack.affixes ?? []).map((a) => `${a.k}${a.t}`).join(',')}]` : ''}(${l.where})`).join('、') || '無'}`);
}
