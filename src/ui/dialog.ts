// 交易框：道具商人、武器鍛造師、光輝女神。按鈕只送出指令，結果由規則層決定。
import { SPRITES, itemIcon } from '../assets/manifest';
import {
  BAG_SIZE, GODDESS, GODDESS_RANGE, ITEMS, SHOP_NAMES, SHOP_RANGE, SHOP_STOCK, describeStats, sellPrice,
} from '../core/data/items';
import type { MapDef } from '../core/data/map';
import type { GameState, GoddessService, Hero, ShopId } from '../core/types';

export type DialogKind = ShopId | 'goddess';
export type TradeRequest =
  | { type: 'buy'; shop: ShopId; itemId: string }
  | { type: 'sell'; slot?: number; bagIndex?: number }
  | { type: 'goddess'; service: GoddessService };

const GREETING: Record<ShopId, string> = {
  item: '歡迎光臨！藥水、護符、靴子，守城需要的應有盡有。',
  weapon: '想要更順手的傢伙？我這裡的法杖，每一把都是親手打的。',
  armor: '我在城牆上守了二十年，哪件甲擋得住獸人的斧頭，我最清楚。',
};

const GODDESS_LINES = [
  '我是大地意志……也就是這片魔大陸本身。孩子，謝謝你守在這裡。',
  '元素精靈的怒氣，一直是由我壓著的。但污染不斷侵蝕我，我越來越虛弱了。',
  '獸人並非天生的惡徒。他們的草原與獵場，被人類的開拓一點一點吞沒了。',
  '人類之中，也有選擇守護而非開拓的人。我相信你就是其中之一。',
  '若我倒下，大陸也將隨之崩壞……請替我爭取一點時間。',
];

export class TradeDialog {
  readonly el: HTMLDivElement;
  kind: DialogKind | null = null;
  private tab: 'buy' | 'sell' = 'buy';
  private lineIndex = 0;
  private lastKey = '';
  private readonly head: HTMLDivElement;
  private readonly tabs: HTMLDivElement;
  private readonly body: HTMLDivElement;
  private readonly foot: HTMLDivElement;
  onRequest: (r: TradeRequest) => void = () => {};
  onClose: () => void = () => {};

  private readonly map: MapDef;

  constructor(parent: HTMLElement, map: MapDef) {
    this.map = map;
    this.el = document.createElement('div');
    this.el.className = 'trade';
    this.el.style.display = 'none';
    this.el.innerHTML = `
      <div class="trade-head"></div>
      <div class="trade-tabs"><button type="button" data-tab="buy">購買</button><button type="button" data-tab="sell">出售</button></div>
      <div class="trade-body"></div>
      <div class="trade-foot"></div>`;
    parent.appendChild(this.el);
    this.head = this.el.querySelector('.trade-head')!;
    this.tabs = this.el.querySelector('.trade-tabs')!;
    this.body = this.el.querySelector('.trade-body')!;
    this.foot = this.el.querySelector('.trade-foot')!;
    this.tabs.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).dataset.tab as 'buy' | 'sell' | undefined;
      if (t) {
        this.tab = t;
        this.lastKey = '';
      }
    });
    this.body.addEventListener('click', (e) => {
      const card = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
      if (!card || card.classList.contains('disabled')) return;
      const act = card.dataset.act!;
      if (act === 'buy' && this.kind && this.kind !== 'goddess') this.onRequest({ type: 'buy', shop: this.kind, itemId: card.dataset.id! });
      else if (act === 'sell') {
        if (card.dataset.bag !== undefined) this.onRequest({ type: 'sell', bagIndex: Number(card.dataset.bag) });
        else this.onRequest({ type: 'sell', slot: Number(card.dataset.slot) });
      }
      else if (act === 'repair' || act === 'bless') this.onRequest({ type: 'goddess', service: act });
      else if (act === 'talk') {
        this.lineIndex = (this.lineIndex + 1) % GODDESS_LINES.length;
        this.lastKey = '';
      }
    });
    // 交易框內的點擊不要穿透到地面
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
  }

  get isOpen(): boolean {
    return this.kind !== null;
  }

  open(kind: DialogKind): void {
    if (this.kind !== kind) {
      this.tab = 'buy';
      if (kind === 'goddess') this.lineIndex = Math.floor(Math.random() * GODDESS_LINES.length);
    }
    this.kind = kind;
    this.lastKey = '';
    this.el.style.display = '';
  }

  close(): void {
    if (!this.kind) return;
    this.kind = null;
    this.el.style.display = 'none';
    this.onClose();
  }

  /** 英雄是否在交易距離內 */
  inRange(h: Hero, kind: DialogKind): boolean {
    if (kind === 'goddess') return Math.hypot(h.x, h.y) <= GODDESS_RANGE;
    const n = this.map.npcs.find((x) => x.shop === kind);
    return !!n && Math.hypot(h.x - n.x, h.y - n.y) <= SHOP_RANGE;
  }

  update(s: GameState, hero: Hero | undefined, bottomPx: number): void {
    if (!this.kind || !hero) return;
    this.el.style.bottom = `${bottomPx + 14}px`;
    const near = hero.alive && this.inRange(hero, this.kind);
    const blessLeft = Math.max(0, hero.blessUntil - s.time);
    const key = [
      this.kind, this.tab, this.lineIndex, hero.gold, near, hero.weapon, hero.alive,
      hero.items.map((i) => (i ? `${i.id}:${i.charges}` : '-')).join(','),
      hero.bag.map((i) => `${i.id}:${i.charges}`).join(','),
      s.statue.hp, Math.ceil(blessLeft),
    ].join('|');
    if (key === this.lastKey) return;
    this.lastKey = key;
    this.render(s, hero, near, blessLeft);
  }

  private render(s: GameState, h: Hero, near: boolean, blessLeft: number): void {
    const kind = this.kind!;
    const isShop = kind !== 'goddess';
    const portrait = kind === 'goddess' ? SPRITES.statueRadiance.url : { item: SPRITES.npcItem.url, weapon: SPRITES.npcWeapon.url, armor: SPRITES.npcArmor.url }[kind];
    const name = kind === 'goddess' ? '光輝女神・大地意志' : SHOP_NAMES[kind];
    const line = kind === 'goddess' ? GODDESS_LINES[this.lineIndex] : GREETING[kind];
    this.head.innerHTML = `
      <div class="trade-portrait ${kind}" style="background-image:url(${portrait})"></div>
      <div class="trade-who"><div class="trade-name">${name}</div><div class="trade-line">「${line}」</div></div>
      <button type="button" class="trade-close" aria-label="關閉">×</button>`;
    this.head.querySelector('.trade-close')!.addEventListener('click', () => this.close());

    this.tabs.style.display = isShop ? '' : 'none';
    for (const b of this.tabs.querySelectorAll<HTMLButtonElement>('button')) b.classList.toggle('on', b.dataset.tab === this.tab);

    let html = '';
    if (kind === 'goddess') {
      const st = s.statue;
      const rp = GODDESS.repair;
      const bl = GODDESS.bless;
      const full = st.hp >= st.maxHp;
      html += card({
        act: 'repair', icon: itemIcon('svcRepair'), name: rp.name, price: rp.price,
        desc: `女神恢復 ${rp.amount} 點生命（目前 ${Math.ceil(st.hp)} / ${st.maxHp}）`,
        disabled: !near || full || h.gold < rp.price, note: full ? '沒有受傷' : '',
        poor: h.gold < rp.price,
      });
      html += card({
        act: 'bless', icon: itemIcon('svcBless'), name: bl.name, price: bl.price,
        desc: `${bl.duration} 秒內攻擊力 +${Math.round((bl.atkMult - 1) * 100)}%，可疊加時間`,
        disabled: !near || h.gold < bl.price, note: blessLeft > 0 ? `剩 ${Math.ceil(blessLeft)} 秒` : '',
        poor: h.gold < bl.price,
      });
      html += `<div class="t-card talk" data-act="talk"><div class="t-talk">💬 聆聽女神的話</div></div>`;
    } else if (this.tab === 'buy') {
      const full = h.items.every((i) => i !== null);
      const bagFull = h.bag.length >= BAG_SIZE;
      for (const id of SHOP_STOCK[kind]) {
        const def = ITEMS[id];
        const stackable = def.maxCharges && h.items.some((i) => i && i.id === id && i.charges < def.maxCharges!);
        const toBag = def.slot === 'weapon' ? !!h.weapon : full && !stackable;
        const noRoom = toBag && bagFull;
        const wrongHero = !!def.heroes && !def.heroes.includes(h.kind);
        html += card({
          act: 'buy', id, icon: itemIcon(id), name: def.name, price: def.price,
          desc: def.heal ? `回復 ${def.heal} 生命（消耗品）` : describeStats(def.stats),
          flavor: def.desc,
          disabled: !near || noRoom || wrongHero || h.gold < def.price,
          note: noRoom ? '倉庫已滿' : wrongHero ? '無法使用' : toBag ? '會放進倉庫' : '',
          poor: h.gold < def.price,
        });
      }
    } else {
      let any = false;
      if (h.weapon) {
        any = true;
        const def = ITEMS[h.weapon];
        html += card({
          act: 'sell', slot: -1, icon: itemIcon(h.weapon), name: `${def.name}（武器）`, price: sellPrice({ id: h.weapon, charges: 1 }),
          desc: describeStats(def.stats), disabled: !near, sell: true,
        });
      }
      h.items.forEach((it, i) => {
        if (!it) return;
        any = true;
        const def = ITEMS[it.id];
        html += card({
          act: 'sell', slot: i, icon: itemIcon(it.id), name: def.name + (it.charges > 1 ? ` ×${it.charges}` : ''),
          price: sellPrice(it), desc: def.heal ? `回復 ${def.heal} 生命` : describeStats(def.stats), disabled: !near, sell: true,
        });
      });
      h.bag.forEach((it, i) => {
        any = true;
        const def = ITEMS[it.id];
        html += card({
          act: 'sell', bag: i, icon: itemIcon(it.id), name: `${def.name}${it.charges > 1 ? ` ×${it.charges}` : ''}<span class="t-note">倉庫</span>`,
          price: sellPrice(it), desc: def.heal ? `回復 ${def.heal} 生命` : describeStats(def.stats), disabled: !near, sell: true,
        });
      });
      if (!any) html = '<div class="t-empty">裝備欄和倉庫都沒有可以出售的東西</div>';
    }
    this.body.innerHTML = html;

    const rangeMsg = !h.alive
      ? '<span class="t-warn">倒地中，無法交易</span>'
      : near ? '<span class="t-ok">✓ 在交易範圍內</span>' : '<span class="t-warn">距離太遠，正在走過去…（按 WASD 可取消）</span>';
    this.foot.innerHTML = `<span class="t-gold"><i></i>${h.gold}</span>${rangeMsg}<span class="t-hint">${isShop ? `賣出價格為原價 ${50}%　` : ''}Esc 關閉</span>`;
  }
}

function card(o: {
  act: string; id?: string; slot?: number; bag?: number; icon: string; name: string; price: number; desc: string;
  flavor?: string; disabled: boolean; note?: string; poor?: boolean; sell?: boolean;
}): string {
  const data = `data-act="${o.act}"${o.id ? ` data-id="${o.id}"` : ''}${o.slot !== undefined ? ` data-slot="${o.slot}"` : ''}${o.bag !== undefined ? ` data-bag="${o.bag}"` : ''}`;
  return `<div class="t-card${o.disabled ? ' disabled' : ''}" ${data}${o.flavor ? ` title="${o.flavor}"` : ''}>
    <div class="t-icon" style="background-image:url(${o.icon})"></div>
    <div class="t-info">
      <div class="t-name">${o.name}${o.note ? `<span class="t-note">${o.note}</span>` : ''}</div>
      <div class="t-desc">${o.desc}</div>
      ${o.flavor ? `<div class="t-flavor">${o.flavor}</div>` : ''}
    </div>
    <div class="t-price${o.poor ? ' poor' : ''}${o.sell ? ' sell' : ''}">${o.sell ? '+' : ''}${o.price}</div>
  </div>`;
}
