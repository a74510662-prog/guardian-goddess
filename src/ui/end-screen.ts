// 關卡結算畫面（2026-12-06 使用者大改，同日第二版）：
// - 上方：時間、擊殺、女神剩餘生命、本場金幣、EXP；裝備欄／倉庫格數
// - 左邊：統計表改成分頁（對敵人傷害｜對 Boss 傷害｜承受傷害｜生命恢復｜祭司另有治療輸出），一次看一張，1280×720 也放得下
// - 右邊：本次獲得的裝備（2026-12-06 第三次改回玩家自選）：列出本場全部掉落，可依品質篩選；
//   過關自選 3 件免費帶回、沒過關自選 1 件用 2 倍價（×品質倍率）買回（可以不買）。
//   2026-12-06 第二輪：不再自動賣出；玩家選完後按「賣出其餘 N 件」才賣（市價 50%），
//   沒賣也沒選就離開時跳確認（賣出並離開／直接離開／取消），直接離開的會消失
import { itemIcon } from '../assets/manifest';
import { QUALITY_COLORS, QUALITY_NAMES, qualityOf } from '../core/data/affixes';
import { ITEMS, describeItem } from '../core/data/items';
import { LOOT, lootBuybackPrice, lootSellPrice, marketPrice } from '../core/data/loot';
import { skillDisplayName } from '../core/data/skill-names';
import { diffLabel, diffSummary } from '../core/data/difficulty';
import type { LootEntry } from '../core/systems/loot';
import type { HeroRunStats } from '../core/types';
import { fmtGold } from './format';
import { OUTER_EXP_RATE, OUTER_MAX_LEVEL, fmtOuterExp, outerExpToNext } from '../core/data/outer-level';
import type { OuterGainResult } from '../save/storage';
import { affixHtml, qClass, stackNameHtml, stackTooltip } from './item-text';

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
  /** 本場全部掉落（玩家自選帶回） */
  loot: LootEntry[];
  /** 倉庫還剩幾格（穿在身上的掉落選了會繼續穿著，不佔倉庫） */
  storageFree: number;
  /** 目前的場外金幣（掉落還沒賣） */
  bankGold: number;
  /** 臨時包包裡自己的東西因倉庫滿了被自動賣出（件數、金幣） */
  overflowCount: number;
  overflowGold: number;
  /** 結算後（帶回掉落之前）裝備欄、倉庫已用格數與倉庫總格數 */
  equipUsed: number;
  storageUsed: number;
  storageCap: number;
  bestWave: number;
  cleared: boolean;
  /** 過關可免費帶回幾件（基本 LOOT.keepMax＋天賦「滿載而歸」；沒給＝基本值） */
  keepMax?: number;
  /** 這場的難度階數（2026-12-07；金幣、EXP 已在關卡內乘過難度獎勵倍率） */
  diffTier?: number;
  /** 這場帶回的場外經驗與升級（2026-12-08） */
  outer?: OuterGainResult;
  /** 目前轉生次數（顯示用） */
  rebirths?: number;
}

/** 場外經驗列（2026-12-08）：帶回多少、等級前後、經驗條、升級提示 */
function outerHtml(d: EndScreenData): string {
  const o = d.outer;
  if (!o) return '';
  const rate = d.victory ? OUTER_EXP_RATE.win : OUTER_EXP_RATE.lose;
  const max = o.after.lv >= OUTER_MAX_LEVEL;
  const need = outerExpToNext(o.after.lv);
  const pct = max ? 100 : Math.min(100, (o.after.exp / need) * 100);
  const lvTxt = o.levels > 0 ? `場外等級 <b>${o.before.lv}</b> → <b class="es-up">${o.after.lv}</b>` : `場外等級 <b>${o.after.lv}</b>`;
  const hint = o.levels > 0
    ? `<span class="es-lvup">▲ 升級！${o.levels > 1 ? `（+${o.levels} 級）` : ''}起始素質提高、天賦點數 +${o.levels}${max ? '・已達 50 級，可以到「總覽」轉生' : ''}</span>`
    : max ? '<span class="es-lvup">已達 50 級，可以到「總覽」轉生</span>' : '';
  return `<div class="es-outer" title="打贏帶回關卡內經驗的 ${OUTER_EXP_RATE.win * 100}%、打輸 ${OUTER_EXP_RATE.lose * 100}%（畫面放大 100 倍）；已含難度 EXP 倍率">
    <span class="es-o-gain">場外經驗 <b>+${fmtOuterExp(o.gain)}</b><small>（${d.victory ? '打贏' : '打輸'}帶回 ${+(rate * 100).toFixed(3)}%）</small></span>
    <span class="es-o-lv">${lvTxt}${d.rebirths ? `<small>・轉生 ${d.rebirths}</small>` : ''}</span>
    <span class="es-o-bar"><i style="width:${pct.toFixed(1)}%"></i></span>
    <span class="es-o-num">${max ? '滿級' : `${fmtOuterExp(o.after.exp)} / ${need}`}</span>
    ${hint}
  </div>`;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const num = (v: number) => Math.round(v).toLocaleString('en-US');

/** 一列：名稱、百分比長條、數值、百分比；extra＝數值下方的小字（治療輸出分對象用） */
function row(name: string, v: number, total: number, barCls = '', extra = ''): string {
  const pct = total > 0 ? (v / total) * 100 : 0;
  return `<div class="es-row"><span class="es-name">${esc(name)}</span>
    <span class="es-bar ${barCls}"><i style="width:${pct.toFixed(1)}%"></i></span>
    <b>${num(v)}</b><em>${pct.toFixed(pct >= 10 || pct === 0 ? 0 : 1)}%</em>${extra ? `<small class="es-extra">${extra}</small>` : ''}</div>`;
}

/** 依數值由高到低的表；none＝沒有資料時顯示的字 */
function table(title: string, t: Record<string, number>, barCls: string, none: string): string {
  const rows = Object.entries(t).filter(([, v]) => v >= 0.5).sort((a, b) => b[1] - a[1]);
  const total = rows.reduce((a, [, v]) => a + v, 0);
  const body = rows.length ? rows.map(([k, v]) => row(skillDisplayName(k), v, total, barCls)).join('') : `<div class="es-none">${none}</div>`;
  return `<div class="es-h">${title}<small>合計 ${num(total)}</small></div>${body}`;
}

function takenTable(st: HeroRunStats): string {
  const t = st.taken;
  const env = t.env ?? 0;
  const total = t.enemy + t.boss + t.camp + env;
  return `<div class="es-h">自身承受的傷害<small>合計 ${num(total)}</small></div>
    ${row('一般敵人', t.enemy, total, 'taken')}${row('Boss', t.boss, total, 'taken')}${row('野怪', t.camp, total, 'taken')}${env > 0 ? row('環境傷害', env, total, 'taken') : ''}`;
}

/** 祭司的治療輸出：依技能，下方小字分自己／隊友／女神 */
function healDoneTable(st: HeroRunStats): string {
  const rows = Object.entries(st.healDone).map(([k, v]) => ({ k, v, sum: v.self + v.ally + v.goddess })).filter((r) => r.sum >= 0.5).sort((a, b) => b.sum - a.sum);
  const total = rows.reduce((a, r) => a + r.sum, 0);
  const ally = rows.reduce((a, r) => a + r.v.ally, 0);
  const goddess = rows.reduce((a, r) => a + r.v.goddess, 0);
  const body = rows.length
    ? rows.map((r) => row(skillDisplayName(r.k), r.sum, total, 'heal',
      `自己 ${num(r.v.self)}・隊友 ${num(r.v.ally)}・女神 ${num(r.v.goddess)}`)).join('')
    : '<div class="es-none">沒有治療到任何人</div>';
  return `<div class="es-h">治療輸出（依技能）<small>合計 ${num(total)}・隊友 ${num(ally)}・女神 ${num(goddess)}</small></div>${body}
    <div class="es-note">只算實際回到的生命（滿血溢出不算）</div>`;
}

export function renderEndScreen(
  root: HTMLElement, d: EndScreenData,
  /** 按「賣出其餘」：把這些掉落（d.loot 的索引）賣掉，回傳賣完後的場外金幣 */
  onSell: (indices: number[]) => number,
  /** 離開結算畫面：picks＝玩家選的掉落（d.loot 的索引），由外面領取（沒過關要付買回價） */
  onDone: (action: 'again' | 'menu', picks: number[]) => void,
  /** 讓外面在網頁關閉時也能領取已選的（回傳一個「現在領取」的函式） */
  onRegister?: (commitNow: () => void) => void,
): void {
  const min = Math.floor(d.time / 60);
  const sec = Math.floor(d.time % 60);
  const coin = '<span class="coin-ic"></span>';
  const isPriest = Object.keys(d.stats.healDone).length > 0;
  const tabs: { key: string; label: string; html: string }[] = [
    { key: 'enemy', label: '對敵人傷害', html: table('各技能對敵人的傷害', d.stats.dmgEnemy, '', '沒有造成傷害') },
    { key: 'boss', label: '對 Boss 傷害', html: table('各技能對 Boss 的傷害', d.stats.dmgBoss, '', '沒有對 Boss 造成傷害') },
    { key: 'taken', label: '承受傷害', html: takenTable(d.stats) },
    { key: 'heal', label: '生命恢復', html: `${table('自身的生命恢復', d.stats.heal, 'heal', '這場沒有恢復生命')}<div class="es-note">溫泉、藥水、裝備的每秒回血、祭司技能；只算實際回到的生命（滿血溢出不算）</div>` },
  ];
  if (isPriest) tabs.push({ key: 'healDone', label: '治療輸出', html: healDoneTable(d.stats) });

  const max = d.victory ? (d.keepMax ?? LOOT.keepMax) : LOOT.buybackMax;
  const tipLine = d.victory
    ? `過關：自選 ${max} 件免費帶回（穿在身上的繼續穿著，其餘放進倉庫）`
    : `沒有守住：可自選 1 件買回（市價 ${LOOT.buybackMult} 倍 × 品質倍率，付倉庫金幣，可以不買）`;
  root.innerHTML = `
    <div class="end-card es-card ${d.victory ? 'win' : 'lose'}">
      <div class="end-title">${d.victory ? '守護成功' : '女神倒下了'}</div>
      <div class="end-sub">${d.victory ? '光輝女神安然無恙，王都度過了這次危機。' : `撐到第 ${d.reached} 波。獸人的戰吼響徹王都……`}</div>
      <div class="end-stats es-stats">
        <div><span>時間</span><b>${min}:${String(sec).padStart(2, '0')}</b></div>
        <div><span>擊殺</span><b>${d.kills}</b></div>
        <div><span>女神剩餘生命</span><b>${Math.round(d.statueRatio * 100)}%</b></div>
        <div><span>本場獲得金幣</span><b class="es-gold">${coin}${fmtGold(d.goldEarned)}</b></div>
        <div><span>獲得 EXP</span><b class="es-exp">${num(d.stats.expEarned)}</b></div>
        <div title="金幣、EXP、掉落數量已含難度獎勵"><span>難度</span><b>${diffLabel(d.diffTier ?? 1)}</b><small class="es-diff">獎勵 ${diffSummary(d.diffTier ?? 1).reward}</small></div>
      </div>
      ${outerHtml(d)}
      <div class="end-keep es-keep"></div>
      <div class="es-body">
        <div class="es-col es-dmg">
          <div class="es-tabs">${tabs.map((t, i) => `<button type="button" class="es-tab${i === 0 ? ' on' : ''}" data-tab="${t.key}">${t.label}</button>`).join('')}</div>
          <div class="es-box es-panel">${tabs[0].html}</div>
        </div>
        <div class="es-col es-loot">
          <div class="es-box">
            <div class="es-h">本次獲得的裝備<small>${d.loot.length ? `這場掉落 ${d.loot.length} 件` : ''}</small></div>
            ${d.loot.length ? `<div class="es-tip">${tipLine}</div><div class="es-qtabs"></div>` : ''}
            <div class="es-items"></div>
            <div class="es-warn"></div>
            <div class="es-sell"></div>
            <div class="es-sellbar"></div>
          </div>
        </div>
      </div>
      <div class="end-record">最佳紀錄（${diffLabel(d.diffTier ?? 1)}）：第 ${d.bestWave} 波${d.cleared ? '（已通關）' : ''}</div>
      <div class="end-buttons">
        <button type="button" class="btn-again">再玩一次</button>
        <button type="button" class="btn-menu">回到主選單</button>
      </div>
      <div class="es-confirm" style="display:none"></div>
    </div>`;

  // 分頁切換
  const panel = root.querySelector('.es-panel') as HTMLElement;
  root.querySelectorAll<HTMLElement>('.es-tab').forEach((b) => b.addEventListener('click', () => {
    root.querySelectorAll('.es-tab').forEach((x) => x.classList.toggle('on', x === b));
    panel.innerHTML = tabs.find((t) => t.key === b.dataset.tab)!.html;
  }));

  // 掉落清單：品質高的在前，同品質市價高的在前
  const order = d.loot.map((_, i) => i).sort((x, y) => qualityOf(d.loot[y].stack) - qualityOf(d.loot[x].stack)
    || marketPrice(d.loot[y].stack.id) - marketPrice(d.loot[x].stack.id));
  const picks: number[] = [];
  const sold = new Set<number>();
  let bank = d.bankGold;
  let filter = -1; // -1＝全部，0～3＝品質
  const cost = (i: number) => lootBuybackPrice(d.loot[i].stack);
  const storageNeed = (arr: number[]) => arr.filter((i) => d.loot[i].where !== 'slot').length;
  /** 沒選也還沒賣的 */
  const leftover = () => d.loot.map((_, i) => i).filter((i) => !picks.includes(i) && !sold.has(i));
  /** 這件現在能不能選（回傳原因；null＝可以） */
  const blockReason = (i: number): string | null => {
    if (picks.includes(i)) return null;
    const l = d.loot[i];
    if (l.where !== 'slot' && storageNeed(picks) >= d.storageFree) return '倉庫已滿';
    if (!d.victory && bank < cost(i)) return '金幣不足';
    if (picks.length >= max && max > 1) return `最多 ${max} 件`;
    return null;
  };
  const list = root.querySelector('.es-items') as HTMLElement;
  const qtabs = root.querySelector('.es-qtabs') as HTMLElement | null;
  const sellbar = root.querySelector('.es-sellbar') as HTMLElement;
  const draw = () => {
    const alive = d.loot.map((_, i) => i).filter((i) => !sold.has(i));
    if (qtabs) {
      const cnt = [0, 0, 0, 0];
      for (const i of alive) cnt[qualityOf(d.loot[i].stack)]++;
      const tab = (q: number, label: string, n: number, color = '') => `<button type="button" class="es-qtab${filter === q ? ' on' : ''}" data-q="${q}"${n ? '' : ' disabled'}${color ? ` style="--qc:${color}"` : ''}>${label}<b>${n}</b></button>`;
      qtabs.innerHTML = tab(-1, '全部', alive.length) + [3, 2, 1, 0].map((q) => tab(q, QUALITY_NAMES[q], cnt[q], QUALITY_COLORS[q])).join('');
    }
    const shown = order.filter((i) => !sold.has(i) && (filter < 0 || qualityOf(d.loot[i].stack) === filter));
    if (!d.loot.length) list.innerHTML = '<div class="es-none">這場沒有撿到裝備</div>';
    else if (!alive.length) list.innerHTML = '<div class="es-none">其餘的掉落都賣掉了</div>';
    else if (!shown.length) list.innerHTML = '<div class="es-none">這個品質沒有掉落</div>';
    else {
      list.innerHTML = shown.map((i) => {
        const l = d.loot[i];
        const def = ITEMS[l.stack.id];
        const on = picks.includes(i);
        const why = blockReason(i);
        const act = d.victory
          ? `<span class="es-pick${on ? ' on' : ''}">${on ? '✓ 帶回' : why ?? '選擇'}</span>`
          : `<span class="es-buy${on ? ' on' : why ? ' poor' : ''}">${on ? '✓ 買回' : why ?? '買回'}<br><small>${coin}${fmtGold(cost(i))}</small></span>`;
        return `<div class="es-item es-sel ${qClass(l.stack)}${on ? ' on' : ''}${why ? ' off' : ''}" data-i="${i}" title="${esc(stackTooltip(l.stack, `市價 ${fmtGold(def?.price ?? 0)} 金・賣出 ${fmtGold(lootSellPrice(l.stack.id))} 金`))}">
          <div class="es-icon" style="background-image:url(${itemIcon(l.stack.id)})"></div>
          <div class="es-info"><b>${stackNameHtml(l.stack)}</b><span class="es-where">${l.where === 'slot' ? '穿在身上' : '臨時包包'}</span>
            <small>${esc(def ? describeItem(def) : '')}</small>${affixHtml(l.stack)}</div>
          <div class="es-act">${act}</div></div>`;
      }).join('');
    }
    const warn: string[] = [];
    if (d.loot.length && d.storageFree <= 0) warn.push('倉庫已滿，只能選穿在身上的掉落（角色介面可以升級倉庫）');
    if (d.overflowCount) warn.push(`倉庫已滿，臨時包包裡自己的 ${d.overflowCount} 件東西已自動賣出 +${fmtGold(d.overflowGold)}`);
    (root.querySelector('.es-warn') as HTMLElement).innerHTML = warn.join('<br>');
    // 已選幾件、買回要付多少
    const pay = d.victory ? 0 : picks.reduce((a, i) => a + cost(i), 0);
    const soldGold = [...sold].reduce((a, i) => a + lootSellPrice(d.loot[i].stack.id), 0);
    (root.querySelector('.es-sell') as HTMLElement).innerHTML = d.loot.length
      ? `已選 <b>${picks.length} / ${max}</b> 件${pay ? `（買回 <span class="es-cost">${coin}-${fmtGold(pay)}</span>）` : ''}`
        + (sold.size ? `・已賣出 ${sold.size} 件 <b class="t-gold">${coin}+${fmtGold(soldGold)}</b>` : '')
        + `・倉庫金幣 ${coin}${fmtGold(bank)}`
        + '<small class="es-sub">按下方「再玩一次／回到主選單」時才帶回；沒選的可以按「賣出其餘」換金幣（市價 50%），不賣的離開後會消失</small>'
      : '';
    // 賣出其餘按鈕
    const rest = leftover();
    const restGold = rest.reduce((a, i) => a + lootSellPrice(d.loot[i].stack.id), 0);
    sellbar.innerHTML = d.loot.length && rest.length
      ? `<button type="button" class="es-sellrest">賣出其餘 ${rest.length} 件 <span class="es-sellgold">${coin}+${fmtGold(restGold)}</span></button>`
      : '';
    const eq = d.equipUsed + picks.filter((i) => d.loot[i].where === 'slot').length;
    const stUsed = d.storageUsed + storageNeed(picks);
    (root.querySelector('.es-keep') as HTMLElement).textContent = `裝備欄 ${eq} 格・倉庫 ${stUsed} / ${d.storageCap} 格`;
  };
  const sellRest = () => {
    const rest = leftover();
    if (!rest.length) return;
    bank = onSell(rest);
    for (const i of rest) sold.add(i);
    draw();
  };
  sellbar.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('.es-sellrest')) sellRest();
  });
  list.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('.es-sel[data-i]');
    if (!el) return;
    const i = Number(el.dataset.i);
    const at = picks.indexOf(i);
    if (at >= 0) picks.splice(at, 1);
    else {
      // 只能選 1 件時，點別件直接換過去
      if (max === 1 && picks.length) picks.length = 0;
      if (blockReason(i)) return draw();
      picks.push(i);
    }
    draw();
  });
  qtabs?.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('.es-qtab');
    if (!b || b.hasAttribute('disabled')) return;
    filter = Number(b.dataset.q);
    draw();
  });
  draw();

  let done = false;
  const finish = (action: 'again' | 'menu') => {
    if (done) return;
    done = true;
    onDone(action, picks.slice());
  };
  // 離開前：還有沒選也沒賣的 → 確認（賣出並離開／直接離開／取消）
  const box = root.querySelector('.es-confirm') as HTMLElement;
  const tryLeave = (action: 'again' | 'menu') => {
    const rest = leftover();
    if (!rest.length) return finish(action);
    const gold = rest.reduce((a, i) => a + lootSellPrice(d.loot[i].stack.id), 0);
    box.innerHTML = `<div class="es-confirm-card">
        <div class="es-confirm-title">還有 ${rest.length} 件未選也未賣出</div>
        <div class="es-confirm-text">離開後這些裝備會消失。要先賣掉嗎？</div>
        <div class="es-confirm-btns">
          <button type="button" data-c="sell">賣出並離開 <span class="es-sellgold">${coin}+${fmtGold(gold)}</span></button>
          <button type="button" data-c="leave">直接離開</button>
          <button type="button" data-c="cancel">取消</button>
        </div></div>`;
    box.style.display = '';
    box.onclick = (e) => {
      const c = (e.target as HTMLElement).closest<HTMLElement>('[data-c]')?.dataset.c;
      if (!c) return;
      box.style.display = 'none';
      if (c === 'cancel') return;
      if (c === 'sell') sellRest();
      finish(action);
    };
  };
  root.querySelector('.btn-again')!.addEventListener('click', () => tryLeave('again'));
  root.querySelector('.btn-menu')!.addEventListener('click', () => tryLeave('menu'));
  // 網頁被關掉時：已選的照樣領取（沒賣的消失，和「直接離開」一樣），不會因為中途關網頁而吃掉玩家選好的裝備
  onRegister?.(() => {
    if (done) return;
    done = true;
    onDone('menu', picks.slice());
  });
}
