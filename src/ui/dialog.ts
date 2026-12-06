// 交易框：道具商人、武器鍛造師、光輝女神。按鈕只送出指令，結果由規則層決定。
import { GUARDIAN, regenUpgradeCost } from '../core/constants';
import { fmtGold } from './format';
import { SPRITES, itemIcon } from '../assets/manifest';
import {
  GODDESS, GODDESS_RANGE, ITEMS, SHOP_NAMES, SHOP_RANGE, SHOP_STOCK, sellPrice, describeItem, isConsumable,
} from '../core/data/items';
import type { MapDef } from '../core/data/map';
import type { GameState, GoddessService, Hero, ShopId } from '../core/types';
import { affixLines, stackNameHtml } from './item-text';
import type { ItemStack } from '../core/types';

/** 詞條附在說明後面（賣東西的卡片） */
const affixText = (it: ItemStack) => (it.affixes?.length ? `；${affixLines(it).join('、')}` : '');

export type DialogKind = ShopId | 'goddess';
export type TradeRequest =
  | { type: 'buy'; shop: ShopId; itemId: string }
  | { type: 'sell'; slot?: number; bagIndex?: number }
  | { type: 'goddess'; service: GoddessService };

const GREETING: Record<ShopId, string> = {
  item: '打仗藥劑都在這！戰場流血可不分派系，先保住命再說吧。',
  weapon: '法杖長劍都是我親手打的。我不站隊，只把兵器磨利交給守城的人。',
  armor: '守城牆二十年，我看得最清楚。誰還在護著王都，我就幫誰把甲敲結實。',
  accessory: '戒指護符各有力量。最近兩派都常來買，大家其實都只是想守護所愛罷了。',
};

/** 光輝女神＝大地意志分出的分靈（2026-12-06 世界觀改設定） */
const GODDESS_LINES = [
  '我是光輝女神，大地意志分出的一縷晨曦。孩子，謝謝你守在這裡。',
  '母親——大地意志——一直壓著元素精靈的怒氣。但污染侵蝕著她，我也跟著虛弱了。',
  '獸人並非天生的惡徒。他們的草原被開拓吞沒，而他們的先祖之魂，與我同出一源。',
  '取之有度，方得長久——這是我與你們先祖立下的契約。守護也好，開拓也罷，別忘了它。',
  '若我倒下，母親會更加衰弱，大陸也將隨之崩壞……請替我爭取一點時間。',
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
  /** 剛按下的卡片（重畫後用來找回同一張卡片繼續閃） */
  private pressed: { act: string; id?: string; slot?: string; bag?: string; until: number } | null = null;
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
    // 2026-12-06 使用者：點了有時沒反應、要能快速連點 → 一律在「按下」時觸發。
    // 交易框會因為金錢、女神血量、冷卻秒數變動而一直重畫，用 click（按下＋放開在同一個元素）時，
    // 按下和放開之間剛好重畫，元素被換掉，那一下就不算。
    this.tabs.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const t = (e.target as HTMLElement).dataset.tab as 'buy' | 'sell' | undefined;
      if (t) {
        this.tab = t;
        this.lastKey = '';
      }
    });
    // 2026-12-06 使用者：手機平板上下滑看商品時，手指一按下就買／賣了
    // → 滑鼠照舊按下觸發；觸控改成「輕點」（放開時移動不到 10px、0.5 秒內）才觸發，滑動交給捲動
    let touchTap: { id: number; x: number; y: number; t: number; d: DOMStringMap } | null = null;
    this.body.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const card = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
      if (!card || card.classList.contains('disabled')) return;
      if (e.pointerType !== 'mouse') {
        touchTap = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), d: { ...card.dataset } };
        return;
      }
      e.preventDefault();
      this.doAct(card.dataset);
    });
    this.body.addEventListener('pointermove', (e) => {
      if (touchTap && e.pointerId === touchTap.id && Math.hypot(e.clientX - touchTap.x, e.clientY - touchTap.y) > 10) touchTap = null;
    });
    this.body.addEventListener('pointerup', (e) => {
      const tp = touchTap;
      touchTap = null;
      if (!tp || e.pointerId !== tp.id) return;
      if (Math.hypot(e.clientX - tp.x, e.clientY - tp.y) > 10 || performance.now() - tp.t > 500) return;
      this.doAct(tp.d);
    });
    // 瀏覽器開始捲動時會送 pointercancel → 這一下不算
    this.body.addEventListener('pointercancel', () => (touchTap = null));
    // 關閉鈕在 head 裡、head 也會重畫 → 用委派＋按下觸發
    this.head.addEventListener('pointerdown', (e) => {
      if (e.button === 0 && (e.target as HTMLElement).closest('.trade-close')) this.close();
    });
    // 交易框內的點擊不要穿透到地面
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
  }

  /** 執行卡片動作（買、賣、女神服務、對話） */
  private doAct(d: DOMStringMap): void {
    // 按下的回饋：卡片閃一下（重畫後的新卡片也接著閃，連點時看得出每一下都有按到）
    this.pressed = { act: d.act!, id: d.id, slot: d.slot, bag: d.bag, until: performance.now() + 160 };
    this.flashPressed();
    const act = d.act!;
    if (act === 'buy' && this.kind && this.kind !== 'goddess') this.onRequest({ type: 'buy', shop: this.kind, itemId: d.id! });
    else if (act === 'sell') {
      if (d.bag !== undefined) this.onRequest({ type: 'sell', bagIndex: Number(d.bag) });
      else this.onRequest({ type: 'sell', slot: Number(d.slot) });
    }
    else if (act === 'repair' || act === 'bless' || act === 'regen') this.onRequest({ type: 'goddess', service: act });
    else if (act === 'talk') {
      this.lineIndex = (this.lineIndex + 1) % GODDESS_LINES.length;
      this.lastKey = '';
    }
  }

  private flashPressed(): void {
    const p = this.pressed;
    if (!p || performance.now() > p.until) return;
    for (const c of this.body.querySelectorAll<HTMLElement>('[data-act]')) {
      const d = c.dataset;
      if (d.act === p.act && d.id === p.id && d.slot === p.slot && d.bag === p.bag) {
        c.classList.remove('pressed');
        void c.offsetWidth;
        c.classList.add('pressed');
      }
    }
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
    if (kind === 'goddess') return Math.hypot(h.x - this.map.statue.x, h.y - this.map.statue.y) <= GODDESS_RANGE;
    const n = this.map.npcs.find((x) => x.shop === kind);
    return !!n && Math.hypot(h.x - n.x, h.y - n.y) <= SHOP_RANGE;
  }

  update(s: GameState, hero: Hero | undefined, bottomPx: number): void {
    if (!this.kind || !hero) return;
    this.el.style.bottom = `${bottomPx + 14}px`;
    // 手機矮螢幕：對話框高度不能超出操作台上方的空間（2026-12-06 橫向頂端被切掉）
    this.el.style.setProperty('--avail', `${Math.max(140, window.innerHeight - bottomPx - 24)}px`);
    const near = hero.alive && this.inRange(hero, this.kind);
    const blessLeft = Math.max(0, hero.blessUntil - s.time);
    const key = [
      this.kind, this.tab, this.lineIndex, hero.gold, near, hero.alive,
      hero.items.map((i) => (i ? `${i.id}:${i.charges}` : '-')).join(','),
      hero.bag.map((i) => `${i.id}:${i.charges}`).join(','),
      s.statue.hp, Math.ceil(blessLeft), s.statue.regenLevel,
      Math.ceil(hero.goddessReadyAt.repair - s.time), Math.ceil(hero.goddessReadyAt.bless - s.time),
    ].join('|');
    if (key === this.lastKey) return;
    this.lastKey = key;
    this.render(s, hero, near, blessLeft);
  }

  private render(s: GameState, h: Hero, near: boolean, blessLeft: number): void {
    const kind = this.kind!;
    const isShop = kind !== 'goddess';
    const portrait = kind === 'goddess' ? SPRITES.statueRadiance.url.replace('_idle.webp', '_thumb.webp') : { item: SPRITES.npcItem.url, weapon: SPRITES.npcWeapon.url, armor: SPRITES.npcArmor.url, accessory: SPRITES.npcAccessory.url }[kind].replace('_idle.webp', '_thumb.webp'); // 商人是 4 格待機圖，頭像用第 1 格
    const name = kind === 'goddess' ? '光輝女神・大地意志' : SHOP_NAMES[kind];
    const line = kind === 'goddess' ? GODDESS_LINES[this.lineIndex] : GREETING[kind];
    this.head.innerHTML = `
      <div class="trade-portrait ${kind}" style="background-image:url(${portrait})"></div>
      <div class="trade-who"><div class="trade-name">${name}</div><div class="trade-line">「${line}」</div></div>
      <button type="button" class="trade-close" aria-label="關閉">×</button>`;


    this.tabs.style.display = isShop ? '' : 'none';
    for (const b of this.tabs.querySelectorAll<HTMLButtonElement>('button')) b.classList.toggle('on', b.dataset.tab === this.tab);

    let html = '';
    if (kind === 'goddess') {
      const st = s.statue;
      const rp = GODDESS.repair;
      const bl = GODDESS.bless;
      const full = st.hp >= st.maxHp;
      // 2026-12-05 使用者：花金幣的服務加冷卻（治癒 5 秒、強化 30 秒）
      const rpCd = Math.max(0, h.goddessReadyAt.repair - s.time);
      const blCd = Math.max(0, h.goddessReadyAt.bless - s.time);
      html += card({
        act: 'repair', icon: itemIcon('svcRepair'), name: rp.name, price: rp.price,
        desc: `女神恢復 ${rp.amount} 點生命（目前 ${Math.ceil(st.hp)} / ${st.maxHp}）｜冷卻 ${rp.cooldown} 秒`,
        disabled: !near || full || rpCd > 0 || h.gold < rp.price, note: rpCd > 0 ? `冷卻中 ${Math.ceil(rpCd)} 秒` : full ? '沒有受傷' : '',
        poor: h.gold < rp.price,
      });
      html += card({
        act: 'bless', icon: itemIcon('svcBless'), name: bl.name, price: bl.price,
        desc: `${bl.duration} 秒內攻擊力 +${Math.round((bl.atkMult - 1) * 100)}%，可疊加時間｜冷卻 ${bl.cooldown} 秒`,
        disabled: !near || blCd > 0 || h.gold < bl.price,
        note: [blCd > 0 ? `冷卻中 ${Math.ceil(blCd)} 秒` : '', blessLeft > 0 ? `效果剩 ${Math.ceil(blessLeft)} 秒` : ''].filter(Boolean).join('・'),
        poor: h.gold < bl.price,
      });
      // 被動「自癒守護」升級（2026-12-04 使用者）
      const rg = GUARDIAN.regen;
      const maxed = st.regenLevel >= rg.maxLevel;
      const rc = maxed ? 0 : regenUpgradeCost(st.regenLevel);
      html += card({
        act: 'regen', icon: itemIcon('svcRegen'), name: `${rg.name} Lv${st.regenLevel}${maxed ? '（MAX）' : ` → ${st.regenLevel + 1}`}`, price: rc,
        desc: maxed
          ? `被動：每 ${rg.interval} 秒回復 ${st.regenLevel * rg.perLevel} 生命`
          : `被動：每 ${rg.interval} 秒回復 ${st.regenLevel * rg.perLevel} → ${(st.regenLevel + 1) * rg.perLevel} 生命（每升一級費用加倍，等級不限）`,
        disabled: !near || maxed || h.gold < rc, note: maxed ? '已達最高等級' : '',
        poor: !maxed && h.gold < rc,
      });
      html += `<div class="t-card talk" data-act="talk"><div class="t-talk">💬 聆聽女神的話</div></div>`;
    } else if (this.tab === 'buy') {
      const full = h.items.every((i) => i !== null);
      for (const id of SHOP_STOCK[kind]) {
        const def = ITEMS[id];
        // 其他英雄專用的武器不列出來
        if (def.heroes && !def.heroes.includes(h.kind)) continue;
        const stackable = def.maxCharges && h.items.some((i) => i && i.id === id && i.charges < def.maxCharges!);
        const toBag = full && !stackable;
        const noRoom = false; // 臨時包包不限格數
        const wrongHero = !!def.heroes && !def.heroes.includes(h.kind);
        html += card({
          act: 'buy', id, icon: itemIcon(id), name: def.name, price: def.price,
          desc: describeItem(def) + (isConsumable(def) ? '（消耗品）' : ''),
          flavor: def.desc,
          disabled: !near || noRoom || wrongHero || h.gold < def.price,
          note: noRoom ? '包包已滿' : wrongHero ? '無法使用' : toBag ? '會放進臨時包包' : '',
          poor: h.gold < def.price,
        });
      }
    } else {
      let any = false;
      h.items.forEach((it, i) => {
        if (!it) return;
        any = true;
        const def = ITEMS[it.id];
        html += card({
          act: 'sell', slot: i, icon: itemIcon(it.id), name: stackNameHtml(it) + (it.charges > 1 ? ` ×${it.charges}` : ''),
          price: sellPrice(it), desc: describeItem(def) + affixText(it), disabled: !near, sell: true,
        });
      });
      h.bag.forEach((it, i) => {
        any = true;
        const def = ITEMS[it.id];
        html += card({
          act: 'sell', bag: i, icon: itemIcon(it.id), name: `${stackNameHtml(it)}${it.charges > 1 ? ` ×${it.charges}` : ''}<span class="t-note">包包</span>`,
          price: sellPrice(it), desc: describeItem(def) + affixText(it), disabled: !near, sell: true,
        });
      });
      if (!any) html = '<div class="t-empty">裝備欄和臨時包包都沒有可以出售的東西</div>';
    }
    this.body.innerHTML = html;
    this.flashPressed();

    const rangeMsg = !h.alive
      ? '<span class="t-warn">倒地中，無法交易</span>'
      : near ? '<span class="t-ok">✓ 在交易範圍內</span>' : '<span class="t-warn">距離太遠，正在走過去…（按方向鍵可取消）</span>';
    this.foot.innerHTML = `<span class="t-gold"><i></i>${fmtGold(h.gold)}</span>${rangeMsg}<span class="t-hint">${isShop ? `賣出價格為原價 ${50}%　` : ''}Esc 關閉</span>`;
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
