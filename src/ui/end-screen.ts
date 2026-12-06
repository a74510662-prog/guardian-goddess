// 關卡結算畫面（2026-12-06 使用者大改）：
// 原本的數據（時間、擊殺、女神剩餘生命、本場金幣、波數、最佳紀錄、裝備欄／倉庫格數）照常顯示，
// 另外加上：獲得 EXP、各技能對敵人／Boss 的傷害、自身承受傷害、本次獲得的裝備（過關免費選 3 件；沒過關 2 倍價買回 1 件）。
// 不再顯示場外金幣與下一場掉落倍率。
import { itemIcon } from '../assets/manifest';
import { BAG_SIZE, ITEMS, describeItem } from '../core/data/items';
import { LOOT, lootBuybackPrice, lootSellPrice } from '../core/data/loot';
import { skillDisplayName } from '../core/data/skill-names';
import type { LootEntry } from '../core/systems/loot';
import type { HeroRunStats } from '../core/types';
import { fmtGold } from './format';

export interface EndScreenData {
  victory: boolean;
  /** 撐到第幾波 */
  reached: number;
  time: number;
  kills: number;
  /** 女神剩餘生命 0..1 */
  statueRatio: number;
  goldEarned: number;
  stats: HeroRunStats;
  loot: LootEntry[];
  /** 已記錄結算後（掉落全部當作賣掉）的場外金幣：只用來判斷買不買得起，不顯示 */
  bankGold: number;
  /** 結算後裝備欄、倉庫已用格數（不含掉落） */
  equipUsed: number;
  storageUsed: number;
  bestWave: number;
  cleared: boolean;
}

export interface EndScreenResult {
  picks: { id: string; slot?: number }[];
  goldDelta: number;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** 一張傷害表：依傷害由高到低，附百分比長條 */
function dmgTable(title: string, t: Record<string, number>, cls: string): string {
  const rows = Object.entries(t).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const total = rows.reduce((a, [, v]) => a + v, 0);
  const body = rows.length
    ? rows.map(([k, v]) => {
      const pct = total > 0 ? (v / total) * 100 : 0;
      return `<div class="es-row"><span class="es-name">${esc(skillDisplayName(k))}</span>
        <span class="es-bar"><i style="width:${pct.toFixed(1)}%"></i></span>
        <b>${Math.round(v).toLocaleString('en-US')}</b><em>${pct.toFixed(pct >= 10 ? 0 : 1)}%</em></div>`;
    }).join('')
    : '<div class="es-none">沒有造成傷害</div>';
  return `<div class="es-box ${cls}"><div class="es-h">${title}<small>合計 ${Math.round(total).toLocaleString('en-US')}</small></div>${body}</div>`;
}

function takenBox(st: HeroRunStats): string {
  const t = st.taken;
  const total = t.enemy + t.boss + t.camp;
  const part = (name: string, v: number) => {
    const pct = total > 0 ? (v / total) * 100 : 0;
    return `<div class="es-row"><span class="es-name">${name}</span><span class="es-bar taken"><i style="width:${pct.toFixed(1)}%"></i></span>
      <b>${Math.round(v).toLocaleString('en-US')}</b><em>${pct.toFixed(pct >= 10 ? 0 : 1)}%</em></div>`;
  };
  return `<div class="es-box es-taken"><div class="es-h">自身承受的傷害<small>合計 ${Math.round(total).toLocaleString('en-US')}</small></div>
    ${part('一般敵人', t.enemy)}${part('Boss', t.boss)}${part('野怪', t.camp)}</div>`;
}

export function renderEndScreen(root: HTMLElement, d: EndScreenData, onDone: (r: EndScreenResult, action: 'again' | 'menu') => void): void {
  const picked = new Set<number>();
  const maxPick = d.victory ? LOOT.keepMax : LOOT.buybackMax;
  const min = Math.floor(d.time / 60);
  const sec = Math.floor(d.time % 60);
  const coin = '<span class="coin-ic"></span>';
  root.innerHTML = `
    <div class="end-card es-card ${d.victory ? 'win' : 'lose'}">
      <div class="end-title">${d.victory ? '守護成功' : '女神倒下了'}</div>
      <div class="end-sub">${d.victory ? '光輝女神安然無恙，王都度過了這次危機。' : `撐到第 ${d.reached} 波。獸人的戰吼響徹王都……`}</div>
      <div class="end-stats es-stats">
        <div><span>時間</span><b>${min}:${String(sec).padStart(2, '0')}</b></div>
        <div><span>擊殺</span><b>${d.kills}</b></div>
        <div><span>女神剩餘生命</span><b>${Math.round(d.statueRatio * 100)}%</b></div>
        <div><span>本場獲得金幣</span><b class="es-gold">${coin}${fmtGold(d.goldEarned)}</b></div>
        <div><span>獲得 EXP</span><b class="es-exp">${Math.round(d.stats.expEarned).toLocaleString('en-US')}</b></div>
      </div>
      <div class="end-keep es-keep"></div>
      <div class="es-body">
        <div class="es-col es-dmg">
          ${dmgTable('各技能對敵人的傷害', d.stats.dmgEnemy, 'es-enemy')}
          ${dmgTable('各技能對 Boss 的傷害', d.stats.dmgBoss, 'es-boss')}
          ${takenBox(d.stats)}
        </div>
        <div class="es-col es-loot">
          <div class="es-box">
            <div class="es-h">本次獲得的裝備<small class="es-pickcount"></small></div>
            <div class="es-tip">${d.victory
              ? `點選最多 ${LOOT.keepMax} 件免費帶回（穿在身上的繼續穿著，其餘放進倉庫）`
              : `沒有守住：可用市價 ${LOOT.buybackMult} 倍買回 ${LOOT.buybackMax} 件（付場外金幣）`}</div>
            <div class="es-items">${d.loot.length ? '' : '<div class="es-none">這場沒有撿到裝備</div>'}</div>
            <div class="es-warn"></div>
            <div class="es-sell"></div>
          </div>
        </div>
      </div>
      <div class="end-record">最佳紀錄：第 ${d.bestWave} 波${d.cleared ? '（已通關）' : ''}</div>
      <div class="end-buttons">
        <button type="button" class="btn-again">再玩一次</button>
        <button type="button" class="btn-menu">回到標題</button>
      </div>
    </div>`;

  const list = root.querySelector('.es-items') as HTMLElement;
  const cards: HTMLElement[] = [];
  d.loot.forEach((l, i) => {
    const def = ITEMS[l.stack.id];
    const c = document.createElement('div');
    c.className = 'es-item';
    const where = l.where === 'slot' ? '穿在身上' : l.where === 'bag' ? '倉庫' : '臨時包包';
    c.innerHTML = `<div class="es-icon" style="background-image:url(${itemIcon(l.stack.id)})"></div>
      <div class="es-info"><b>${esc(def?.name ?? l.stack.id)}</b><span class="es-where">${where}</span>
        <small>${esc(def ? describeItem(def) : '')}</small></div>
      <div class="es-act"></div>`;
    c.title = `市價 ${def?.price ?? 0} 金；沒選的自動以 ${Math.round(LOOT.sellRate * 100)}% 賣出（${lootSellPrice(l.stack.id)} 金）`;
    c.addEventListener('click', () => toggle(i));
    list.appendChild(c);
    cards.push(c);
  });

  /** 要放進倉庫（不是放回原本格子）的件數 */
  const needStorage = (set: Set<number>) => [...set].filter((i) => d.loot[i].where !== 'slot').length;
  const storageFree = Math.max(0, BAG_SIZE - d.storageUsed);
  const sellOf = (i: number) => lootSellPrice(d.loot[i].stack.id);
  /** 買回 i 之後還付不付得起（場外金幣要扣掉原本算進去的賣出金額） */
  const affordable = (i: number) => d.bankGold - sellOf(i) >= lootBuybackPrice(d.loot[i].stack.id);

  function toggle(i: number): void {
    if (picked.has(i)) {
      picked.delete(i);
    } else {
      if (!d.victory && !affordable(i)) return;
      if (d.loot[i].where !== 'slot' && needStorage(picked) + 1 > storageFree) return;
      if (picked.size >= maxPick) {
        if (maxPick !== 1) return;
        picked.clear(); // 只能選 1 件：直接換選
      }
      picked.add(i);
    }
    refresh();
  }

  function refresh(): void {
    const full = needStorage(picked) >= storageFree;
    cards.forEach((c, i) => {
      const on = picked.has(i);
      const l = d.loot[i];
      const blockedStorage = !on && l.where !== 'slot' && full;
      const blockedMax = !on && picked.size >= maxPick && maxPick !== 1;
      const poor = !d.victory && !affordable(i);
      c.classList.toggle('on', on);
      c.classList.toggle('off', blockedStorage || blockedMax || poor);
      const act = c.querySelector('.es-act') as HTMLElement;
      if (d.victory) act.innerHTML = `<span class="es-check">${on ? '✓' : ''}</span>`;
      else {
        const price = lootBuybackPrice(l.stack.id);
        act.innerHTML = `<span class="es-buy${on ? ' on' : ''}${poor ? ' poor' : ''}">${on ? '✓ 已選買回' : poor ? '金幣不足' : '2 倍價買回'}<br><small>${coin}${fmtGold(price)}</small></span>`;
      }
    });
    (root.querySelector('.es-pickcount') as HTMLElement).textContent = d.loot.length
      ? `共 ${d.loot.length} 件・${d.victory ? '已選' : '買回'} ${picked.size}/${maxPick}` : '';
    const warn = root.querySelector('.es-warn') as HTMLElement;
    warn.textContent = d.loot.length && storageFree === 0
      ? `倉庫已滿（${BAG_SIZE} 格），只能選穿在身上的裝備`
      : d.loot.length && full && picked.size < maxPick ? `倉庫只剩 ${storageFree} 格，已經放滿` : '';
    const rest = d.loot.map((_, i) => i).filter((i) => !picked.has(i));
    const sell = rest.reduce((a, i) => a + sellOf(i), 0);
    const cost = [...picked].reduce((a, i) => a + (d.victory ? 0 : lootBuybackPrice(d.loot[i].stack.id)), 0);
    (root.querySelector('.es-sell') as HTMLElement).innerHTML = d.loot.length
      ? `${rest.length ? `其餘 ${rest.length} 件自動賣出 <b class="t-gold">${coin}+${fmtGold(sell)}</b>` : '全部帶回'}${cost ? `　買回花費 <b class="es-cost">${coin}-${fmtGold(cost)}</b>` : ''}`
      : '';
    const eq = d.equipUsed + [...picked].filter((i) => d.loot[i].where === 'slot').length;
    const st = d.storageUsed + needStorage(picked);
    (root.querySelector('.es-keep') as HTMLElement).textContent = `裝備欄 ${eq} 格・倉庫 ${st} 格`;
  }
  refresh();

  let done = false;
  const finish = (action: 'again' | 'menu') => {
    if (done) return;
    done = true;
    const picks = [...picked].map((i) => {
      const l = d.loot[i];
      return { id: l.stack.id, ...(l.where === 'slot' ? { slot: l.index } : {}) };
    });
    // 已經先當成全部賣掉記帳了：選中的扣回賣出金額；沒過關再扣買回價
    const goldDelta = -[...picked].reduce((a, i) => a + sellOf(i) + (d.victory ? 0 : lootBuybackPrice(d.loot[i].stack.id)), 0);
    onDone({ picks, goldDelta }, action);
  };
  root.querySelector('.btn-again')!.addEventListener('click', () => finish('again'));
  root.querySelector('.btn-menu')!.addEventListener('click', () => finish('menu'));
}
