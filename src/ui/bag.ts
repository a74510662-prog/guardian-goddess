// 遊戲中的倉庫面板（按 B 開關）：放在倉庫的東西不生效，拖到或點到裝備欄才會生效。
import { itemIcon } from '../assets/manifest';
import { BAG_SIZE, ITEMS, describeStats } from '../core/data/items';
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

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'bag-panel';
    this.el.style.display = 'none';
    this.el.innerHTML = `
      <div class="bag-head"><span class="bag-title">倉庫</span><span class="bag-count"></span>
        <button type="button" class="trade-close bag-close" aria-label="關閉">×</button></div>
      <div class="bag-tip">放在倉庫不會生效。點一下或拖到裝備欄（6 格，道具、防具、武器共用，武器限一把）才會裝上；裝備欄的東西按右鍵或拖回這裡卸下。</div>
      <div class="bag-grid"></div>`;
    parent.appendChild(this.el);
    this.grid = this.el.querySelector('.bag-grid')!;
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
    const key = hero.bag.map((b) => `${b.id}:${b.charges}`).join(',');
    if (key === this.lastKey) return;
    this.lastKey = key;
    (this.el.querySelector('.bag-count') as HTMLElement).textContent = `${hero.bag.length} / ${BAG_SIZE}`;
    this.cells.forEach((c, i) => {
      const it = hero.bag[i];
      c.classList.toggle('empty', !it);
      c.style.backgroundImage = it ? `url(${itemIcon(it.id)})` : '';
      c.innerHTML = it && it.charges > 1 ? `<span>${it.charges}</span>` : '';
      if (it) {
        const def = ITEMS[it.id];
        const wrong = def.heroes && !def.heroes.includes(hero.kind);
        c.title = `${def.name}（${def.slot === 'weapon' ? '武器' : '物品'}）\n${def.heal ? `回復 ${def.heal} 生命` : describeStats(def.stats)}${wrong ? '\n這個英雄無法使用' : ''}\n點一下裝上`;
      } else {
        c.title = '';
      }
    });
  }
}
