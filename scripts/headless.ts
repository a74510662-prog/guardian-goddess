// 無畫面跑規則層：驗證規則層完全不依賴畫面，並用簡單 AI 測試數值平衡。
// 用法：npx tsx scripts/headless.ts [bot|idle] [seed] [hero] [noshop|stack]
// 2026-12-08 第 1 章改 20 波：波數、Boss 波都讀 data/waves.ts（WAVES_CH1）；Boss 在場時限時暫停、Boss 波後 30 秒整備都在規則層，
// 機器人在休息／整備時間（phase＝break）會去買東西；另外記錄「場上存活敵人最多幾隻」（不含野怪）
// 2026-12-08 Boss／倒地統計：每隻 Boss 的出場／擊敗時間、英雄技能對 Boss 與對小怪分開的傷害、Boss 依招式對英雄的傷害、
// 每次倒地的致命一擊與前 5 秒受傷來源；BOSSKITE=1 機器人對 Boss 邊退邊打＋躲範圍（A/B 對照用）；JSONOUT=1 多印一行 STATS_JSON
// 2026-12-08 刻度：每隻 Boss 自身回復（生命＋護盾，盾約略值）、對 Boss 召喚物（血魄圖騰、幽魂狼）的傷害另外分類（只加輸出，不改遊戲規則）
import { HERO_SKILLS, levelNeededFor } from '../src/core/data/heroes';
import { GODDESS, ITEMS, SHOP_STOCK, weaponSlot } from '../src/core/data/items';
import { gateDetour } from '../src/core/data/map';
import { Simulation } from '../src/core/sim';
import type { Command, GameEvent } from '../src/core/types';
import { skillDisplayName } from '../src/core/data/skill-names';
import { collectLoot } from '../src/core/systems/loot';
import { TALENT_TREE_BY_ID } from '../src/core/data/talents';
import { diffLabel, parseDiff } from '../src/core/data/difficulty';
import { ENEMIES } from '../src/core/data/enemies';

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

// ---- Boss 與倒地統計（2026-12-08 使用者：法師、祭司打 Boss 弱，先量清楚是輸出不夠還是活不下來） ----
/** BOSSKITE=1：機器人遇到城牆內的 Boss 時改成集中打 Boss、保持普攻射程邊退邊打，並躲開 Boss 招式的預警／持續範圍；預設（不設）維持原本行為，方便 A/B 對照 */
const KITE = !!process.env.BOSSKITE && process.env.BOSSKITE !== '0';
const KITE_FOCUS = process.env.BOSSKITE === 'focus';
/** 邊退邊打時和 Boss 邊緣保持的距離（約普攻射程的 85%；騎士是近戰，貼著打） */
const KITE_KEEP: Record<string, number> = { fireMage: 4.2, archer: 6.8, priest: 6, knightLeon: 1.5 };
/** 每隻 Boss 一筆：出場／倒下時間、英雄各技能對它的傷害、它對英雄的傷害（依招式） */
interface BossRec {
  id: number; kind: string; name: string; wave: number; spawn: number; death: number | null; maxHp: number; hpLeft: number;
  heroDmg: Record<string, number>; toHero: Record<string, number>; downs: number;
  /** 2026-12-08 刻度：Boss 自己回復的量（生命＋護盾增加，含治療之潮、圖騰吸血、魂盾、魂靈復甦護盾） */
  regen: number;
  /** 其中護盾增加的部分（每一步護盾淨增加量，約略值；剩下的是回血） */
  regenShield: number;
}
const bosses = new Map<number, BossRec>();
/** 英雄技能傷害分開記：對 Boss／對小怪（一般、菁英）／對野怪 */
const dmgTo = { boss: {} as Record<string, number>, minion: {} as Record<string, number>, camp: {} as Record<string, number>, summon: {} as Record<string, number> };
/** 2026-12-08 刻度：Boss 召喚物（血魄圖騰、幽魂狼）另外記，不混進小怪 */
const summonDmg: Record<string, number> = {};
/** 英雄受到的傷害：來源分類:招式（Boss 普攻記成 boss:普攻(種類)） */
const heroTaken: Record<string, number> = {};
/** 英雄最近 5 秒受到的傷害（倒地時列出「血量被誰打掉」） */
const recentHits: { t: number; key: string; amt: number }[] = [];
const RECENT_SEC = 5;
interface DownRec { t: number; wave: number; killer: string; boss: string | null; recent: Record<string, number> }
const downs: DownRec[] = [];
let lastHeroHit = '';
/** Boss 招式的危險範圍（預警＋落地／持續中的範圍）：follow＝中心跟著 Boss 走 */
const zones: { enemyId: number; x: number; y: number; r: number; until: number; follow: boolean }[] = [];
const kite = { ticks: 0, dodgeTicks: 0 };

function heroHitKey(skill: string, from: string | undefined): string {
  // 敵人普攻的招式名就是敵人種類
  const label = skill in ENEMIES ? `普攻(${skill})` : skill;
  return `${from ?? '?'}:${label}`;
}
function nearestLiveBoss(x: number, y: number): BossRec | null {
  let best: BossRec | null = null;
  let bd = Infinity;
  for (const e of sim.state.enemies) {
    if (!e.boss || e.hp <= 0) continue;
    const d = Math.hypot(e.x - x, e.y - y);
    if (d < bd) { bd = d; best = bosses.get(e.id) ?? null; }
  }
  return best;
}
function trackBoss(id: number): BossRec | null {
  const e = sim.state.enemies.find((x) => x.id === id);
  if (!e || !e.boss) return null;
  let r = bosses.get(id);
  if (!r) {
    r = { id, kind: e.kind, name: ENEMIES[e.kind]?.name ?? e.kind, wave: lastStarted, spawn: sim.state.time, death: null, maxHp: e.maxHp, hpLeft: e.hp, heroDmg: {}, toHero: {}, downs: 0, regen: 0, regenShield: 0 };
    bosses.set(id, r);
  }
  return r;
}

/** 機器人脫困狀態：at＝上次檢查的 tick、x/y＝當時位置、until＝側移到哪個 tick、side＝往左(1)或右(-1)繞 */
const unstuck = { at: 0, x: 0, y: 0, wanted: false, until: -1, side: 1, lastEscape: -1 };

// 20 波約 25～28 分鐘，上限放寬到 45 分鐘
while (tick < 20 * 60 * 45) {
  const s = sim.state;
  const h = s.heroes[0];
  let dx = 0;
  let dy = 0;
  // 過期的危險範圍、超過 5 秒的受傷紀錄清掉
  for (let i = zones.length - 1; i >= 0; i--) if (zones[i].until < s.time) zones.splice(i, 1);
  while (recentHits.length && recentHits[0].t < s.time - RECENT_SEC) recentHits.shift();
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
    if (KITE) {
      // 邊退邊打：城牆內有 Boss 就集中打它，站在 Boss 邊緣外 KITE_KEEP 的距離（太近就退、太遠就靠近）；退的方向略偏向女神，避免退去撞牆
      // BOSSKITE=1：照原本目標（最靠近女神的敵人）站位，只是不靠近 Boss（站位點落在 Boss 保持距離內就推到圈外）＋躲範圍；
      // BOSSKITE=focus：另外改成集中打城牆內的 Boss
      let boss = null as null | (typeof s.enemies)[number];
      let bd = Infinity;
      for (const e of s.enemies) {
        if (!e.boss || e.hp <= 0 || !e.inside) continue;
        const d = Math.hypot(e.x - h.x, e.y - h.y);
        if (d < bd) { bd = d; boss = e; }
      }
      const want = boss ? (KITE_KEEP[heroKind] ?? 5) + boss.radius : 0;
      if (boss && (KITE_FOCUS || Math.hypot(gx - boss.x, gy - boss.y) < want)) {
        kite.ticks++;
        let vx = h.x - boss.x;
        let vy = h.y - boss.y;
        const vl = Math.hypot(vx, vy) || 1;
        vx /= vl;
        vy /= vl;
        if (vl < want) {
          const tx = SX - h.x;
          const ty = SY - h.y;
          const tl = Math.hypot(tx, ty) || 1;
          vx += (tx / tl) * 0.4;
          vy += (ty / tl) * 0.4;
          const l2 = Math.hypot(vx, vy) || 1;
          vx /= l2;
          vy /= l2;
        }
        gx = boss.x + vx * want;
        gy = boss.y + vy * want;
      }
      // 躲範圍：站在任何 Boss 招式範圍（＋1.2 緩衝）內就往外跑，優先於上面的站位
      let ax = 0;
      let ay = 0;
      for (const z of zones) {
        const b = z.follow ? s.enemies.find((e) => e.id === z.enemyId && e.hp > 0) : null;
        const cx = b ? b.x : z.x;
        const cy = b ? b.y : z.y;
        const dd = Math.hypot(h.x - cx, h.y - cy);
        const edge = z.r + 1.2;
        if (dd >= edge) continue;
        // 剛好站在中心：往女神方向跑
        const ux = dd > 0.01 ? (h.x - cx) / dd : (SX - h.x) / (Math.hypot(SX - h.x, SY - h.y) || 1);
        const uy = dd > 0.01 ? (h.y - cy) / dd : (SY - h.y) / (Math.hypot(SX - h.x, SY - h.y) || 1);
        ax += ux * (edge - dd + 1);
        ay += uy * (edge - dd + 1);
      }
      if (ax || ay) {
        kite.dodgeTicks++;
        const al = Math.hypot(ax, ay);
        gx = h.x + (ax / al) * 3;
        gy = h.y + (ay / al) * 3;
      }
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
  const cls = new Map(s.enemies.map((e) => [e.id, e.boss ? 'boss' : e.bossSummon ? e.bossSummon.kind : e.kind === 'boarKing' ? 'boarKing' : e.camp ? 'camp' : e.elite ? 'elite' : 'normal']));
  for (const e of s.enemies) if (e.boss && !bosses.has(e.id)) trackBoss(e.id);
  // Boss 回復量：step 前後（生命＋護盾）差額＋這一步受到的傷害
  const bossPool = new Map<number, number>();
  const bossSh = new Map<number, number>();
  for (const e of s.enemies) if (e.boss && e.hp > 0) { bossPool.set(e.id, e.hp + (e.shield ?? 0) + (e.shield2 ?? 0)); bossSh.set(e.id, (e.shield ?? 0) + (e.shield2 ?? 0)); }
  const events: GameEvent[] = sim.step(cmds);
  {
    const taken = new Map<number, number>();
    for (const ev of events) if (ev.type === 'damage' && ev.targetKind === 'enemy' && bossPool.has(ev.targetId)) taken.set(ev.targetId, (taken.get(ev.targetId) ?? 0) + ev.amount);
    for (const [id, before] of bossPool) {
      const e = s.enemies.find((x) => x.id === id);
      const br = bosses.get(id);
      if (!e || !br || e.hp <= 0) continue;
      const g = e.hp + (e.shield ?? 0) + (e.shield2 ?? 0) - before + (taken.get(id) ?? 0);
      if (g > 0.5) {
        br.regen += g;
        const sd = (e.shield ?? 0) + (e.shield2 ?? 0) - (bossSh.get(id) ?? 0);
        if (sd > 0) br.regenShield += Math.min(sd, g);
      }
    }
  }
  if (process.env.DBG && tick % 900 === 0 && s.time > Number(process.env.DBG)) console.log(`t=${s.time.toFixed(0)} hero=(${h.x.toFixed(1)},${h.y.toFixed(1)}) alive=${h.alive} statue=${s.statue.hp} near=${s.enemies.filter((e) => Math.hypot(e.x - s.statue.x, e.y - s.statue.y) < 5).length} inside=${s.enemies.filter((e) => e.inside).length} total=${s.enemies.length} ${s.enemies.slice(0, 4).map((e) => `${e.kind}(${e.x.toFixed(1)},${e.y.toFixed(1)}) wp${e.wp} lane${e.lane}`).join(" ")}`);
  tick++;
  for (const ev of events) {
    // ---- Boss／倒地統計 ----
    if (ev.type === 'bossSpawn') trackBoss(ev.enemyId);
    if (ev.type === 'damage' && ev.targetKind === 'enemy') {
      const br = bosses.get(ev.targetId) ?? (cls.get(ev.targetId) === 'boss' ? trackBoss(ev.targetId) : null);
      if (br) br.heroDmg[ev.skill] = (br.heroDmg[ev.skill] ?? 0) + ev.amount;
      const c0 = cls.get(ev.targetId) ?? (s.enemies.find((x) => x.id === ev.targetId)?.bossSummon?.kind);
      if (c0 === 'totem' || c0 === 'wolf') summonDmg[c0] = (summonDmg[c0] ?? 0) + ev.amount;
      const bucket = br ? dmgTo.boss : c0 === 'totem' || c0 === 'wolf' ? dmgTo.summon : c0 === 'camp' || c0 === 'boarKing' ? dmgTo.camp : dmgTo.minion;
      bucket[ev.skill] = (bucket[ev.skill] ?? 0) + ev.amount;
    }
    if (ev.type === 'damage' && ev.targetKind === 'hero') {
      const key = heroHitKey(ev.skill, ev.from);
      heroTaken[key] = (heroTaken[key] ?? 0) + ev.amount;
      recentHits.push({ t: ev.time, key, amt: ev.amount });
      lastHeroHit = key;
      if (ev.from === 'boss') {
        const br = nearestLiveBoss(ev.x, ev.y);
        if (br) {
          const k = key.slice(5);
          br.toHero[k] = (br.toHero[k] ?? 0) + ev.amount;
        }
      }
    }
    if (ev.type === 'heroDown') {
      const recent: Record<string, number> = {};
      for (const r of recentHits) recent[r.key] = (recent[r.key] ?? 0) + r.amt;
      const live = [...bosses.values()].filter((b) => b.death === null && s.enemies.some((e) => e.id === b.id && e.hp > 0));
      for (const b of live) b.downs++;
      downs.push({ t: ev.time, wave: lastStarted, killer: lastHeroHit, boss: live.length ? live.map((b) => `W${b.wave}${b.kind}`).join('+') : null, recent });
    }
    if (ev.type === 'enemyDeath' && bosses.has(ev.enemyId)) {
      const br = bosses.get(ev.enemyId)!;
      br.death = ev.time;
      br.hpLeft = 0;
    }
    // Boss 招式範圍（預警、落地斧頭、旋風／鎖鏈持續中…）：有 radius＋until 的 boss* 事件都算，新 Boss 的招式也會自動收進來
    if (KITE && ev.type.startsWith('boss')) {
      const z = ev as unknown as { enemyId?: number; x?: number; y?: number; radius?: number; until?: number; follow?: boolean };
      if (typeof z.radius === 'number' && typeof z.until === 'number' && typeof z.enemyId === 'number') {
        const follow = z.follow ?? typeof z.x !== 'number';
        // 多留 0.8 秒：跳躍等預警結束後才落地
        zones.push({ enemyId: z.enemyId, x: z.x ?? 0, y: z.y ?? 0, r: z.radius, until: z.until + 0.8, follow });
      }
    }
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
// ---- Boss／倒地統計輸出（2026-12-08） ----
const pct = (v: number, t: number) => (t > 0 ? `${((v / t) * 100).toFixed(0)}%` : '0%');
const sumOf = (t: Record<string, number>) => Object.values(t).reduce((a, b) => a + b, 0);
const sorted = (t: Record<string, number>) => Object.entries(t).sort((a, b) => b[1] - a[1]);
for (const b of bosses.values()) {
  if (b.death === null) b.hpLeft = Math.max(0, Math.round(s.enemies.find((e) => e.id === b.id)?.hp ?? 0));
}
for (const b of bosses.values()) { b.regen = Math.round(b.regen); b.regenShield = Math.round(b.regenShield); }
const bossList = [...bosses.values()].sort((a, b) => a.spawn - b.spawn);
bossList.forEach((b, i) => {
  const life = (b.death ?? s.time) - b.spawn;
  const hd = sumOf(b.heroDmg);
  const th = sumOf(b.toHero);
  console.log(`Boss${i + 1} W${b.wave} ${b.kind}(${b.name}) 血=${b.maxHp} 出場=${b.spawn.toFixed(1)}s ${b.death !== null ? `擊敗=${b.death.toFixed(1)}s 存活=${life.toFixed(1)}s` : `未擊敗 已存活=${life.toFixed(1)}s 剩血=${b.hpLeft}`} DPS=${(hd / Math.max(1, life)).toFixed(0)} 英雄倒地=${b.downs} 自身回復(血+盾)=${Math.round(b.regen)}（盾約${Math.round(b.regenShield)}）`);
  console.log(`  英雄對它的傷害=${Math.round(hd)}:`, sorted(b.heroDmg).map(([k, v]) => `${k} ${Math.round(v)}(${pct(v, hd)})`).join('  ') || '無');
  console.log(`  它對英雄的傷害=${Math.round(th)}:`, sorted(b.toHero).map(([k, v]) => `${k} ${Math.round(v)}(${pct(v, th)})`).join('  ') || '無');
});
{
  const tb = sumOf(dmgTo.boss);
  const tm = sumOf(dmgTo.minion);
  const tc = sumOf(dmgTo.camp);
  const keys = [...new Set([...Object.keys(dmgTo.boss), ...Object.keys(dmgTo.minion), ...Object.keys(dmgTo.camp)])]
    .sort((a, b) => (dmgTo.boss[b] ?? 0) - (dmgTo.boss[a] ?? 0) || (dmgTo.minion[b] ?? 0) - (dmgTo.minion[a] ?? 0));
  console.log(`技能傷害（對Boss ${Math.round(tb)}／對小怪 ${Math.round(tm)}／對野怪 ${Math.round(tc)}）:`, keys.map((k) => `${k} B${pct(dmgTo.boss[k] ?? 0, tb)}/M${pct(dmgTo.minion[k] ?? 0, tm)}`).join('  '));
  const tt = sumOf(heroTaken);
  if (Object.keys(summonDmg).length) console.log(`對Boss召喚物傷害（不算在小怪）: 圖騰 ${Math.round(summonDmg.totem ?? 0)}  幽魂狼 ${Math.round(summonDmg.wolf ?? 0)}`);
  console.log(`英雄受傷來源=${Math.round(tt)}:`, sorted(heroTaken).map(([k, v]) => `${k} ${Math.round(v)}(${pct(v, tt)})`).join('  ') || '無');
}
downs.forEach((d, i) => {
  console.log(`倒地${i + 1} t=${d.t.toFixed(1)}s W${d.wave} 致命一擊=${d.killer || '?'} Boss在場=${d.boss ?? '否'} 前${RECENT_SEC}秒受傷:`, sorted(d.recent).map(([k, v]) => `${k} ${Math.round(v)}`).join('  '));
});
if (KITE) console.log(`BOSSKITE：對 Boss 站位 ${(kite.ticks / 20).toFixed(0)} 秒、躲範圍 ${(kite.dodgeTicks / 20).toFixed(0)} 秒`);
// 一行摘要（批次模擬用）：撐到第幾波＝最後開始的那一波；打贏＝全部波數
const bossSum = bossList.map((b) => `W${b.wave}:${b.death !== null ? `${(b.death - b.spawn).toFixed(0)}s` : `未擊敗(剩${b.hpLeft})`}`).join(',') || '-';
const bossDowns = downs.filter((d) => d.boss).length;
const topKiller = sorted(downs.reduce((m, d) => ({ ...m, [d.killer]: (m[d.killer] ?? 0) + 1 }), {} as Record<string, number>))[0];
const dmgAll = sumOf(dmgTo.boss) + sumOf(dmgTo.minion) + sumOf(dmgTo.camp) + sumOf(dmgTo.summon);
console.log(`摘要 hero=${heroKind} seed=${seed} 結果=${s.wave.phase} 波=${s.wave.phase === 'victory' ? s.wave.total : lastStarted}/${s.wave.total} 時間=${(s.time / 60).toFixed(1)}分 最大存活=${alive.max}@W${alive.wave} 等級=${s.heroes[0].level} 神像=${s.statue.hp} kite=${KITE ? 1 : 0} Boss擊敗=${bossList.filter((b) => b.death !== null).length}/${bossList.length} Boss存活=${bossSum} 對Boss傷害=${Math.round(sumOf(dmgTo.boss))}(${pct(sumOf(dmgTo.boss), dmgAll)}) Boss對英雄=${Math.round(bossList.reduce((a, b) => a + sumOf(b.toHero), 0))} 倒地=${downs.length}(Boss在場${bossDowns}) 倒地主因=${topKiller ? `${topKiller[0]}x${topKiller[1]}` : '-'}`);
// JSONOUT=1：多印一行完整統計（STATS_JSON 開頭），給批次分析用
if (process.env.JSONOUT) {
  console.log(`STATS_JSON ${JSON.stringify({
    hero: heroKind, seed, kite: KITE, result: s.wave.phase, wave: s.wave.phase === 'victory' ? s.wave.total : lastStarted, total: s.wave.total, time: +s.time.toFixed(1),
    bosses: bossList.map((b) => ({ ...b, life: +((b.death ?? s.time) - b.spawn).toFixed(1), heroDmg: Object.fromEntries(sorted(b.heroDmg).map(([k, v]) => [k, Math.round(v)])), toHero: Object.fromEntries(sorted(b.toHero).map(([k, v]) => [k, Math.round(v)])) })),
    dmgToBoss: Object.fromEntries(sorted(dmgTo.boss).map(([k, v]) => [k, Math.round(v)])),
    dmgToMinion: Object.fromEntries(sorted(dmgTo.minion).map(([k, v]) => [k, Math.round(v)])),
    dmgToCamp: Object.fromEntries(sorted(dmgTo.camp).map(([k, v]) => [k, Math.round(v)])),
    dmgToSummon: Object.fromEntries(sorted(dmgTo.summon).map(([k, v]) => [k, Math.round(v)])), summonDmg: Object.fromEntries(Object.entries(summonDmg).map(([k, v]) => [k, Math.round(v)])),
    heroTaken: Object.fromEntries(sorted(heroTaken).map(([k, v]) => [k, Math.round(v)])),
    downs: downs.map((d) => ({ ...d, t: +d.t.toFixed(1), recent: Object.fromEntries(sorted(d.recent).map(([k, v]) => [k, Math.round(v)])) })),
  })}`);
}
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
