// 角色介面（標題畫面開啟）：查看英雄數值、武器、物品欄與保留的金錢，可以賣出不需要的物品。
import { PORTRAITS, itemIcon } from '../assets/manifest';
import { HEROES } from '../core/data/heroes';
import { ITEMS, computeStats, describeStats, sellPrice } from '../core/data/items';
import type { HeroKind } from '../core/types';
import { getLoadout, loadSave, writeSave } from '../save/storage';

const TITLES: Record<HeroKind, string> = { fireMage: '人類・光輝之神的守護者' };

export class CharacterScreen {
  readonly el: HTMLDivElement;
  private hero: HeroKind = 'fireMage';
  private selected: number | null = null; // -1 = 武器
  onClose: () => void = () => {};

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'screen char';
    this.el.style.display = 'none';
    parent.appendChild(this.el);
    this.el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t.closest('.char-close') || t === this.el) return this.close();
      const slot = t.closest<HTMLElement>('[data-slot]');
      if (slot) {
        const i = Number(slot.dataset.slot);
        this.selected = this.selected === i ? null : i;
        return this.render();
      }
      if (t.closest('.char-sell')) this.sellSelected();
    });
  }

  open(hero: HeroKind = 'fireMage'): void {
    this.hero = hero;
    this.selected = null;
    this.render();
    this.el.style.display = '';
  }

  close(): void {
    this.el.style.display = 'none';
    this.onClose();
  }

  get isOpen(): boolean {
    return this.el.style.display !== 'none';
  }

  private sellSelected(): void {
    if (this.selected === null) return;
    const save = loadSave();
    const lo = getLoadout(save, this.hero);
    if (this.selected === -1) {
      if (!lo.weapon) return;
      save.gold += sellPrice({ id: lo.weapon, charges: 1 });
      lo.weapon = null;
    } else {
      const it = lo.items[this.selected];
      if (!it) return;
      save.gold += sellPrice(it);
      lo.items[this.selected] = null;
    }
    save.loadouts[this.hero] = lo;
    writeSave(save);
    this.selected = null;
    this.render();
  }

  private render(): void {
    const save = loadSave();
    const lo = getLoadout(save, this.hero);
    const base = HEROES[this.hero];
    const st = computeStats(this.hero, lo.weapon, lo.items);
    const row = (label: string, v: number, b: number, fmt: (n: number) => string = (n) => String(n)) =>
      `<div class="cs-row"><span>${label}</span><b>${fmt(v)}</b>${v > b + 1e-6 ? `<em class="bonus">+${fmt(v - b)}</em>` : ''}</div>`;

    const slotHtml = (i: number, id: string | null, charges = 1, label = '') => {
      const def = id ? ITEMS[id] : null;
      const tip = def
        ? `${def.name}：${def.heal ? `回復 ${def.heal} 生命` : describeStats(def.stats)}`
        : label || '空';
      return `<div class="cs-slot${id ? '' : ' empty'}${this.selected === i ? ' sel' : ''}" data-slot="${i}" title="${tip}"
        style="${id ? `background-image:url(${itemIcon(id)})` : ''}">${charges > 1 ? `<span>${charges}</span>` : ''}${!id && label ? `<i>${label}</i>` : ''}</div>`;
    };

    let detail = '<div class="cs-detail-empty">點選裝備可查看說明或出售</div>';
    if (this.selected !== null) {
      const id = this.selected === -1 ? lo.weapon : lo.items[this.selected]?.id ?? null;
      const stack = this.selected === -1 ? (lo.weapon ? { id: lo.weapon, charges: 1 } : null) : lo.items[this.selected];
      if (id && stack) {
        const def = ITEMS[id];
        detail = `<div class="cs-detail-name">${def.name}${stack.charges > 1 ? ` ×${stack.charges}` : ''}</div>
          <div class="cs-detail-desc">${def.heal ? `回復 ${def.heal} 生命（消耗品）` : describeStats(def.stats)}</div>
          <div class="cs-detail-flavor">${def.desc}</div>
          <button type="button" class="char-sell">出售（+${sellPrice(stack)} 金）</button>`;
      }
    }

    this.el.innerHTML = `
      <div class="char-card">
        <button type="button" class="char-close" aria-label="關閉">×</button>
        <div class="char-title">角色</div>
        <div class="char-main">
          <div class="cs-left">
            <div class="cs-portrait" style="background-image:url(${PORTRAITS[this.hero]})"></div>
            <div class="cs-name">${base.name}</div>
            <div class="cs-sub">${TITLES[this.hero]}</div>
          </div>
          <div class="cs-mid">
            <div class="cs-head">能力值</div>
            ${row('攻擊力', st.atk, base.atk)}
            ${row('生命上限', st.maxHp, base.maxHp)}
            ${row('移動速度', st.speed, base.speed, (n) => String(+n.toFixed(1)))}
            ${row('每秒回血', st.regen, 0)}
            ${row('技能冷卻縮減', st.cdr, 0, (n) => `${Math.round(n * 100)}%`)}
            <div class="cs-head">技能</div>
            <div class="cs-skill"><b>火球</b>（普攻・自動）攻擊力 × ${base.basic.damageMult}，範圍爆炸</div>
            <div class="cs-skill"><b>火焰箭</b>（招牌・自動）五連發，每發攻擊力 × ${base.fireArrow.damageMult}，冷卻 ${+(base.fireArrow.cooldown * (1 - st.cdr)).toFixed(1)} 秒</div>
          </div>
          <div class="cs-right">
            <div class="cs-head">武器</div>
            <div class="cs-weapon">${slotHtml(-1, lo.weapon, 1, '武器')}</div>
            <div class="cs-head">物品欄</div>
            <div class="cs-grid">${lo.items.map((it, i) => slotHtml(i, it?.id ?? null, it?.charges ?? 1)).join('')}</div>
            <div class="cs-detail">${detail}</div>
          </div>
        </div>
        <div class="char-foot">
          <span class="t-gold"><i></i>${save.gold}</span>
          <span>每場結算後，金錢、武器與物品都會保留到下一場</span>
          <span>遊玩 ${save.plays} 次・最佳第 ${save.bestWave[1] ?? 0} 波</span>
        </div>
      </div>`;
  }
}
