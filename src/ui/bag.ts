// 遊戲中的倉庫面板（按 B 開關）：放在倉庫的東西不生效，拖到或點到裝備欄才會生效。
import { itemIcon } from '../assets/manifest';
import {
  BAG_SIZE, ITEMS, describeItem,
} from '../core/data/items';
import type { Hero } from '../core/types';
import { makeDraggable, makeDropTarget } from './dnd';

export class BagPanel {
  readonly el: HTMLDivElement;
  private readonly grid: HTMLDivElement;
  private readonly cells: HTMLDivElement[] = [];
  private hero: Hero | null = null;
  private lastKey = '';
  /** 倉庫 → 裝備欄（slot 不填＝自動找位置） */
  onEquip: (bagIndex: number, slot?: number) => void = () => {};
  /** 裝備欄 → 倉庫 */
  onUnequip: (slot: number) => void = () => {};
  /** 臨時包包（本場掉落）→ 裝備欄 */
  onEquipLoot: (lootIndex: number, slot?: number) => void = () => {};
  private readonly lootWrap: HTMLDivElement;
  private readonly lootGrid: HTMLDivElement;

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'bag-panel';
    this.el.style.display = 'none';
    this.el.innerHTML = `
      <div class="bag-head"><span class="bag-title">倉庫</span><span class="bag-count"></span>
        <button type="button" class="trade-close bag-close" aria-label="關閉">×</button></div>
      <div class="bag-tip">放在倉庫不會生效。點一下或拖到裝備欄（6 格，道具、防具、武器共用，同一件可以重複裝）才會裝上；裝備欄的東西按右鍵或拖回這裡卸下。</div>
      <div class="bag-grid"></div>
      <div class="bag-loot">
        <div class="bag-head"><span class="bag-title loot">臨時包包</span><span class="bag-count loot-count"></span></div>
        <div class="bag-tip">本場掉落、裝備欄放不下的裝備。點一下放到空格，或拖到裝備欄某一格互換（換下來的放回這裡）；結算時可以選擇帶回。</div>
        <div class="bag-grid loot-grid"></div>
      </div>`;
    parent.appendChild(this.el);
    this.grid = this.el.querySelector('.bag-grid')!;
    this.lootWrap = this.el.querySelector('.bag-loot')!;
    this.lootGrid = this.el.querySelector('.loot-grid')!;
    // 臨時包包的格子不限數量，有幾件就畫幾格（事件交給外層代理）
    this.lootGrid.addEventListener('click', (e) => {
      const c = (e.target as HTMLElement).closest<HTMLElement>('.bag-cell[data-i]');
      if (c) this.onEquipLoot(Number(c.dataset.i));
    });
    this.el.querySelector('.bag-close')!.addEventListener('click', () => this.toggle(false));
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
    for (let i = 0; i < BAG_SIZE; i++) {
      const c = document.createElement('div');
      c.className = 'bag-cell empty';
      c.draggable = true;
      c.addEventListener('click', () => {
        if (this.hero?.bag[i]) this.onEquip(i);
      });
      makeDraggable(c, () => (this.hero?.bag[i] ? { from: 'bag', index: i } : null));
      this.grid.appendChild(c);
      this.cells.push(c);
    }
    // 整個倉庫面板都可以接收「從裝備欄拖過來」的東西
    makeDropTarget(this.el, (s) => s.from === 'slot', (s) => this.onUnequip(s.index));
  }

  get isOpen(): boolean {
    return this.el.style.display !== 'none';
  }

  toggle(open = !this.isOpen): void {
    this.el.style.display = open ? '' : 'none';
    this.lastKey = '';
  }

  update(hero: Hero | undefined, bottomPx: number): void {
    if (!this.isOpen || !hero) return;
    this.hero = hero;
    this.el.style.bottom = `${bottomPx + 14}px`;
    const key = hero.bag.map((b) => `${b.id}:${b.charges}:${b.loot ? 1 : 0}`).join(',') + '|' + hero.lootBag.map((b) => `${b.id}:${b.loot ? 1 : 0}`).join(',');
    if (key === this.lastKey) return;
    this.lastKey = key;
    (this.el.querySelector('.bag-count') as HTMLElement).textContent = `${hero.bag.length} / ${BAG_SIZE}`;
    this.cells.forEach((c, i) => {
      const it = hero.bag[i];
      c.classList.toggle('empty', !it);
      c.style.backgroundImage = it ? `url(${itemIcon(it.id)})` : '';
      c.innerHTML = (it && it.charges > 1 ? `<span>${it.charges}</span>` : '') + (it?.loot ? '<em class="loot-tag">掉落</em>' : '');
      if (it) {
        const def = ITEMS[it.id];
        const wrong = def.heroes && !def.heroes.includes(hero.kind);
        c.title = `${def.name}（${def.slot === 'weapon' ? '武器' : '物品'}）\n${describeItem(def)}${wrong ? '\n這個英雄無法使用' : ''}\n點一下裝上`;
      } else {
        c.title = '';
      }
    });
    // 臨時包包：有東西才顯示
    this.lootWrap.style.display = hero.lootBag.length ? '' : 'none';
    (this.el.querySelector('.loot-count') as HTMLElement).textContent = `${hero.lootBag.length} 件`;
    this.lootGrid.innerHTML = hero.lootBag.map((it, i) => {
      const def = ITEMS[it.id];
      const wrong = def?.heroes && !def.heroes.includes(hero.kind);
      const tip = def ? `${def.name}（${def.slot === 'weapon' ? '武器' : '物品'}）\n${describeItem(def)}${wrong ? '\n這個英雄無法使用' : ''}\n點一下裝上` : '';
      return `<div class="bag-cell" draggable="true" data-i="${i}" title="${tip.replace(/"/g, '&quot;')}" style="background-image:url(${itemIcon(it.id)})">${it.loot ? '<em class="loot-tag">掉落</em>' : ''}</div>`;
    }).join('');
    // 臨時包包也可以拖到裝備欄指定的格子（有東西就互換，換下來的回到臨時包包）
    this.lootGrid.querySelectorAll<HTMLElement>('.bag-cell[data-i]').forEach((c) => {
      makeDraggable(c, () => ({ from: 'loot', index: Number(c.dataset.i) }));
    });
  }
}
