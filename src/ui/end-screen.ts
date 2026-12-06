// 關卡結算畫面（2026-12-06 使用者大改，同日第二版）：
// - 上方：時間、擊殺、女神剩餘生命、本場金幣、EXP；裝備欄／倉庫格數
// - 左邊：統計表改成分頁（對敵人傷害｜對 Boss 傷害｜承受傷害｜生命恢復｜祭司另有治療輸出），一次看一張，1280×720 也放得下
// - 右邊：本次獲得的裝備，由系統決定只顯示「免費帶回的 3 件」（過關）或「可 2 倍價買回的 1 件」（沒過關），其餘自動賣出
import { itemIcon } from '../assets/manifest';
import { ITEMS, describeItem } from '../core/data/items';
import { LOOT, lootBuybackPrice } from '../core/data/loot';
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
  /** 系統挑出來要顯示的掉落：過關＝已免費帶回的；沒過關＝可買回的那 1 件（0～1 件） */
  shown: LootEntry[];
  /** 本場掉落總件數 */
  lootTotal: number;
  /** 自動賣出的件數與金幣（沒過關時不含可買回的那件） */
  soldCount: number;
  soldGold: number;
  /** 沒過關且有掉落、但付不起任何一件的買回價 */
  cantAfford: boolean;
  /** 因為倉庫滿了沒能帶回、改成自動賣出的掉落件數 */
  storageBlocked: number;
  /** 臨時包包裡自己的東西因倉庫滿了被自動賣出（件數、金幣） */
  overflowCount: number;
  overflowGold: number;
  /** 結算後（帶回掉落之前）裝備欄、倉庫已用格數與倉庫總格數 */
  equipUsed: number;
  storageUsed: number;
  storageCap: number;
  bestWave: number;
  cleared: boolean;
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
  const total = t.enemy + t.boss + t.camp;
  return `<div class="es-h">自身承受的傷害<small>合計 ${num(total)}</small></div>
    ${row('一般敵人', t.enemy, total, 'taken')}${row('Boss', t.boss, total, 'taken')}${row('野怪', t.camp, total, 'taken')}`;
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
  /** 沒過關時按「2 倍價買回」：回傳是否成功 */
  onBuyback: () => boolean,
  onDone: (action: 'again' | 'menu') => void,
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

  const tipLine = d.victory
    ? `系統自動帶回市價最高的 ${LOOT.keepMax} 件（免費；穿在身上的繼續穿著，其餘放進倉庫）`
    : `沒有守住：系統挑出付得起的最好 1 件，可用市價 ${LOOT.buybackMult} 倍買回（付場外金幣）`;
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
      </div>
      <div class="end-keep es-keep"></div>
      <div class="es-body">
        <div class="es-col es-dmg">
          <div class="es-tabs">${tabs.map((t, i) => `<button type="button" class="es-tab${i === 0 ? ' on' : ''}" data-tab="${t.key}">${t.label}</button>`).join('')}</div>
          <div class="es-box es-panel">${tabs[0].html}</div>
        </div>
        <div class="es-col es-loot">
          <div class="es-box">
            <div class="es-h">本次獲得的裝備<small>${d.lootTotal ? `這場掉落 ${d.lootTotal} 件` : ''}</small></div>
            ${d.lootTotal ? `<div class="es-tip">${tipLine}</div>` : ''}
            <div class="es-items"></div>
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

  // 分頁切換
  const panel = root.querySelector('.es-panel') as HTMLElement;
  root.querySelectorAll<HTMLElement>('.es-tab').forEach((b) => b.addEventListener('click', () => {
    root.querySelectorAll('.es-tab').forEach((x) => x.classList.toggle('on', x === b));
    panel.innerHTML = tabs.find((t) => t.key === b.dataset.tab)!.html;
  }));

  let bought = false;
  const list = root.querySelector('.es-items') as HTMLElement;
  const draw = () => {
    if (!d.lootTotal) list.innerHTML = '<div class="es-none">這場沒有撿到裝備</div>';
    else if (!d.shown.length) list.innerHTML = `<div class="es-none">${d.victory ? '倉庫已滿，沒有帶回任何裝備' : d.cantAfford ? `場外金幣不夠用 ${LOOT.buybackMult} 倍價買回任何一件，全部自動賣出` : '倉庫已滿，無法買回'}</div>`;
    else {
      list.innerHTML = d.shown.map((l) => {
        const def = ITEMS[l.stack.id];
        const price = lootBuybackPrice(l.stack.id);
        const act = d.victory
          ? `<span class="es-free">${l.where === 'slot' ? '繼續穿著' : '免費帶回'}</span>`
          : bought ? '<span class="es-buy on">✓ 已買回</span>'
            : `<button type="button" class="es-buy es-buyback">${LOOT.buybackMult} 倍價買回<br><small>${coin}${fmtGold(price)}</small></button>`;
        return `<div class="es-item${d.victory || bought ? ' on' : ''}" title="市價 ${def?.price ?? 0} 金">
          <div class="es-icon" style="background-image:url(${itemIcon(l.stack.id)})"></div>
          <div class="es-info"><b>${esc(def?.name ?? l.stack.id)}</b><span class="es-where">${l.where === 'slot' ? '穿在身上' : '放進倉庫'}</span>
            <small>${esc(def ? describeItem(def) : '')}</small></div>
          <div class="es-act">${act}</div></div>`;
      }).join('');
      list.querySelector('.es-buyback')?.addEventListener('click', () => {
        if (bought) return;
        if (onBuyback()) {
          bought = true;
          draw();
        }
      });
    }
    // 底部：自動賣出的總結與倉庫提示
    const warn: string[] = [];
    if (d.storageBlocked) warn.push(`倉庫已滿，已自動賣出 ${d.storageBlocked} 件原本可以帶回的裝備（角色介面可以升級倉庫）`);
    if (d.overflowCount) warn.push(`倉庫已滿，臨時包包裡自己的 ${d.overflowCount} 件東西已自動賣出 +${fmtGold(d.overflowGold)}`);
    (root.querySelector('.es-warn') as HTMLElement).innerHTML = warn.join('<br>');
    const pending = !d.victory && d.shown.length && !bought;
    (root.querySelector('.es-sell') as HTMLElement).innerHTML = d.lootTotal
      ? (d.soldCount ? `其餘 ${d.soldCount} 件自動賣出 <b class="t-gold">${coin}+${fmtGold(d.soldGold)}</b>` : d.victory ? '全部帶回' : '')
        + (pending ? `<small class="es-sub">（沒買回的話，這件也會自動賣出）</small>` : '')
      : '';
    const eq = d.equipUsed + d.shown.filter((l) => l.where === 'slot' && (d.victory || bought)).length;
    const stUsed = d.storageUsed + (d.victory || bought ? d.shown.filter((l) => l.where !== 'slot').length : 0);
    (root.querySelector('.es-keep') as HTMLElement).textContent = `裝備欄 ${eq} 格・倉庫 ${stUsed} / ${d.storageCap} 格`;
  };
  draw();

  let done = false;
  const finish = (action: 'again' | 'menu') => {
    if (done) return;
    done = true;
    onDone(action);
  };
  root.querySelector('.btn-again')!.addEventListener('click', () => finish('again'));
  root.querySelector('.btn-menu')!.addEventListener('click', () => finish('menu'));
}
