// 遊戲中的包包面板（按 B 開關）。
// 2026-12-06 使用者：關卡內不顯示場外倉庫，只顯示「臨時包包」（本場掉落、裝備欄放不下的、從裝備欄卸下的）；
// 臨時包包的東西可以直接賣（不用走到商人旁邊，價格同商人收購價，錢進場內金幣）。
// 操作：點一下選取 → 下方按「裝上」或「賣出」（避免誤賣）；雙擊直接裝上；也可以拖到裝備欄某一格互換。
import { itemIcon } from '../assets/manifest';
import { ITEMS, SELL_RATE, describeItem, sellPrice } from '../core/data/items';
import type { Hero } from '../core/types';
import { fmtGold } from './format';
import { makeDraggable, makeDropTarget } from './dnd';
import { affixHtml, qClass, stackNameHtml, stackTooltip } from './item-text';

/** 格子內容 key 不可能出現的值（強制下一次 update 重畫） */
const NEVER_KEY = '\u0000';

export class BagPanel {
  readonly el: HTMLDivElement;
  private readonly grid: HTMLDivElement;
  private readonly detail: HTMLDivElement;
  private hero: Hero | null = null;
  /** 上次畫格子時的內容 key。初值與 toggle 用不可能出現的值：空包包的 key 是 ''，這樣打開空包包才會重畫出「包包是空的」 */
  private lastKey = NEVER_KEY;
  private detailKey = '';
  /** 目前選取的格子（-1＝沒選） */
  private sel = -1;
  /** 臨時包包 → 裝備欄（slot 不填＝自動找位置） */
  onEquip: (bagIndex: number, slot?: number) => void = () => {};
  /** 裝備欄 → 臨時包包 */
  onUnequip: (slot: number) => void = () => {};
  /** 直接賣掉臨時包包裡的東西 */
  onSell: (bagIndex: number) => void = () => {};

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'bag-panel';
    this.el.style.display = 'none';
    this.el.innerHTML = `
      <div class="bag-head"><span class="bag-title loot">臨時包包</span><span class="bag-count"></span>
        <button type="button" class="trade-close bag-close" aria-label="關閉">×</button></div>
      <div class="bag-tip">本場掉落、裝備欄放不下或卸下來的東西（放著不生效）。點一下選取，再按「裝上」或「賣出」；雙擊直接裝上，也可以拖到裝備欄某一格互換。賣出不用找商人（原價 ${Math.round(SELL_RATE * 100)}%）。</div>
      <div class="bag-grid loot-grid"></div>
      <div class="bag-detail"></div>`;
    parent.appendChild(this.el);
    this.grid = this.el.querySelector('.bag-grid')!;
    this.detail = this.el.querySelector('.bag-detail')!;
    // 格子不限數量，有幾件就畫幾格（事件交給外層代理）
    const cellOf = (e: Event) => (e.target as HTMLElement).closest<HTMLElement>('.bag-cell[data-i]');
    this.grid.addEventListener('click', (e) => {
      const c = cellOf(e);
      if (!c) return;
      const i = Number(c.dataset.i);
      this.sel = this.sel === i ? -1 : i;
      // 只換選取框，不重畫格子（重畫會讓雙擊失效）
      this.grid.querySelectorAll('.bag-cell.sel').forEach((x) => x.classList.remove('sel'));
      if (this.sel >= 0) c.classList.add('sel');
      this.detailKey = '';
    });
    this.grid.addEventListener('dblclick', (e) => {
      const c = cellOf(e);
      if (!c) return;
      this.sel = -1;
      this.onEquip(Number(c.dataset.i));
    });
    this.detail.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-do]');
      if (!b || this.sel < 0 || !this.hero?.bag[this.sel]) return;
      const i = this.sel;
      this.sel = -1;
      this.detailKey = '';
      if (b.dataset.do === 'equip') this.onEquip(i);
      else if (b.dataset.do === 'sell') this.onSell(i);
    });
    this.el.querySelector('.bag-close')!.addEventListener('click', () => this.toggle(false));
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
    // 整個面板都可以接收「從裝備欄拖過來」的東西（卸下到臨時包包）
    makeDropTarget(this.el, (s) => s.from === 'slot', (s) => this.onUnequip(s.index));
  }

  get isOpen(): boolean {
    return this.el.style.display !== 'none';
  }

  toggle(open = !this.isOpen): void {
    this.el.style.display = open ? '' : 'none';
    this.sel = -1;
    this.lastKey = NEVER_KEY;
    this.detailKey = '';
  }

  update(hero: Hero | undefined, bottomPx: number): void {
    if (!this.isOpen || !hero) return;
    this.hero = hero;
    this.el.style.bottom = `${bottomPx + 14}px`;
    const key = hero.bag.map((b) => `${b.id}:${b.charges}:${b.loot ? 1 : 0}:${b.q ?? 0}`).join(',');
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.sel = -1;
      this.detailKey = '';
      this.renderGrid(hero);
    }
    const dk = `${this.sel}|${key}`;
    if (dk === this.detailKey) return;
    this.detailKey = dk;
    this.renderDetail(hero);
  }

  private renderGrid(hero: Hero): void {
    (this.el.querySelector('.bag-count') as HTMLElement).textContent = `${hero.bag.length} 件`;
    this.grid.innerHTML = hero.bag.length
      ? hero.bag.map((it, i) => {
        const def = ITEMS[it.id];
        const wrong = def?.heroes && !def.heroes.includes(hero.kind);
        const tip = def ? stackTooltip(it, `${wrong ? '這個英雄無法使用\n' : ''}點一下選取、雙擊裝上`) : '';
        return `<div class="bag-cell ${qClass(it)}" draggable="true" data-i="${i}" title="${tip.replace(/"/g, '&quot;')}" style="background-image:url(${itemIcon(it.id)})">${it.charges > 1 ? `<span>${it.charges}</span>` : ''}${it.loot ? '<em class="loot-tag">掉落</em>' : ''}</div>`;
      }).join('')
      : '<div class="bag-empty">包包是空的</div>';
    // 也可以拖到裝備欄指定的格子（有東西就互換，換下來的回到臨時包包）
    this.grid.querySelectorAll<HTMLElement>('.bag-cell[data-i]').forEach((c) => {
      makeDraggable(c, () => ({ from: 'bag', index: Number(c.dataset.i) }));
    });
  }

  private renderDetail(hero: Hero): void {
    const it = this.sel >= 0 ? hero.bag[this.sel] : undefined;
    const def = it ? ITEMS[it.id] : undefined;
    if (it && def) {
      const wrong = def.heroes && !def.heroes.includes(hero.kind);
      this.detail.innerHTML = `<div class="bd-name">${stackNameHtml(it)}${it.charges > 1 ? ` ×${it.charges}` : ''}${it.loot ? '<em class="bd-loot">本場掉落</em>' : ''}</div>
        <div class="bd-desc">${describeItem(def)}${wrong ? '　<b class="warn">這個英雄無法使用</b>' : ''}</div>${affixHtml(it)}
        <div class="bd-act">
          <button type="button" class="char-btn" data-do="equip"${wrong ? ' disabled' : ''}>裝上</button>
          <button type="button" class="char-btn sell" data-do="sell">賣出 <span class="coin-ic"></span>+${fmtGold(sellPrice(it))}</button>
        </div>`;
    } else {
      this.detail.innerHTML = hero.bag.length ? '<div class="bd-hint">點選物品查看說明、裝上或賣出</div>' : '';
    }
  }
}
