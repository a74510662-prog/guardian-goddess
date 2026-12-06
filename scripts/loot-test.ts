// 掉落四層判定自我檢查（2026-12-06）：品質分布（方案 A）、詞條限制、詞條數值套用到 computeStats。
// 用法：npx tsx scripts/loot-test.ts
import { AFFIXES, AFFIX_COUNT, rollAffixes, rollQuality, describeAffix } from '../src/core/data/affixes';
import { ITEMS, computeStats } from '../src/core/data/items';
import { lootBuybackPrice, lootPool } from '../src/core/data/loot';
import type { HeroKind, ItemStack } from '../src/core/types';

let seed = 12345;
// mulberry32（簡單 LCG 低位不夠亂，分布會偏）
const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
let fail = 0;
const check = (ok: boolean, msg: string) => { if (!ok) { fail++; console.log('✗', msg); } };

// 1. 品質分布：掉寶 0／10 層／30 層
for (const bonus of [0, 1, 3]) {
  const n = 200000;
  const c = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) c[rollQuality(rnd, bonus)]++;
  console.log(`掉寶增益 ${bonus * 10} 層：普通/精良/稀有/傳說＝${c.map((x) => ((x / n) * 100).toFixed(1) + '%').join(' / ')}`);
}

// 2. 詞條限制
const heroes: HeroKind[] = ['fireMage', 'knightLeon', 'archer', 'priest'];
const tierCount = [0, 0, 0, 0];
const keyCount: Record<string, number> = {};
for (const h of heroes) {
  for (const { id } of lootPool(h)) {
    const def = ITEMS[id];
    for (let q = 1 as 1 | 2 | 3; q <= 3; q = (q + 1) as 1 | 2 | 3) {
      for (let k = 0; k < 300; k++) {
        const aff = rollAffixes(rnd, id, q, 0, h);
        check(aff.length === AFFIX_COUNT[q] || aff.length < AFFIX_COUNT[q], `${id} q${q} 條數 ${aff.length}`);
        check(new Set(aff.map((a) => a.k)).size === aff.length, `${id} 重複詞條`);
        check(aff.filter((a) => AFFIXES[a.k].skillGroup).length <= 1, `${id} 技能類（數量／範圍／召喚物）超過 1 條`);
        for (const a of aff) {
          tierCount[a.t - 1]++;
          keyCount[a.k] = (keyCount[a.k] ?? 0) + 1;
          check(a.t <= q + 1, `${id} q${q} 詞條階 ${a.t} 超過品質`);
          const part = def.slot === 'weapon' ? 'weapon' : def.shop === 'armor' ? 'armor' : 'accessory';
          check(AFFIXES[a.k].parts.includes(part as never), `${id} 部位不能出 ${a.k}`);
          if (AFFIXES[a.k].rareUp) check(q >= 2, `${id} q${q} 出了稀有以上才有的 ${a.k}`);
          if (a.k === 'atkSpeed' || a.k === 'physDmg') check(['knightLeon', 'archer'].includes(def.heroes?.[0] ?? ''), `${id} 物理系詞條出錯`);
          if (a.k === 'spellDmg' || a.k === 'elemDmg') check(['fireMage', 'priest'].includes(def.heroes?.[0] ?? ''), `${id} 法術系詞條出錯`);
        }
      }
    }
  }
}
console.log('詞條階分布（全部品質混合）:', tierCount.join(' / '));
console.log('詞條出現次數:', JSON.stringify(keyCount));

// 3. 套用到數值
const sword: ItemStack = { id: 'swordIron', charges: 1, q: 3, affixes: [{ k: 'atkPct', t: 4 }, { k: 'crit', t: 2 }, { k: 'skillCount', t: 1 }] };
const base = computeStats('knightLeon', [{ id: 'swordIron', charges: 1 }]);
const st = computeStats('knightLeon', [sword]);
console.log(`騎士長劍 普通 atk=${base.atk}；傳說（攻擊 4 階、暴擊 2 階、技能數量 +1）atk=${st.atk} crit=${st.critBonus} countExtra=${st.countExtra}`);
check(st.atk > base.atk && Math.abs(st.critBonus - 0.045) < 1e-9 && st.countExtra === 1, '詞條沒有套用');
const staff = computeStats('fireMage', [{ id: 'staffRuby', charges: 1, q: 2, affixes: [{ k: 'summon', t: 1 }, { k: 'spellDmg', t: 1 }] }]);
check(staff.summonExtra === 1 && staff.spellDmg > 0, '召喚物 +1 沒有套用');
// 買回價：品質倍率
for (const q of [0, 1, 2, 3] as const) console.log(`  紅玉法杖（市價 320）${['普通', '精良', '稀有', '傳說'][q]} 買回價 ${lootBuybackPrice({ id: 'staffRuby', q })}`);
for (const a of sword.affixes!) console.log('  ', describeAffix(a));

console.log(fail ? `失敗 ${fail} 項` : '全部通過');
process.exit(fail ? 1 : 0);
