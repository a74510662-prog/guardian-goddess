import { CRIT_CHANCE, CRIT_MULT } from '../core/constants';
// 角色介面（標題畫面開啟）：查看能力值、整理裝備。
// 裝備欄（6 格物品＋1 格武器）上的東西才會生效；倉庫（帳號共用）裡的只是放著。
import { HERO_SKINS, heroSkin, itemIcon, spriteThumbCss } from '../assets/manifest';
import { ARCHER, FIRE_MAGE, HEROES, KNIGHT_LEON, ULT_UNLOCK_LEVEL, ULT_MAX_LEVEL, SKILL_MAX_LEVEL, PRIEST } from '../core/data/heroes';
import {
  BAG_SIZE, ITEMS, STORAGE, computeStats, sellPrice, describeItem, isConsumable,
} from '../core/data/items';
import { equipGear, moveGear, unequipGear, type Gear } from '../core/systems/trade';
import type { HeroKind, ItemStack } from '../core/types';
import { NAME_MAX, bestWaveAt, cleanName, getAttrs, getLoadout, getOuter, getRebirths, heroName, loadSave, storageCap, upgradeStorage, writeSave, type SaveData } from '../save/storage';
import { fmtGold } from './format';
import { makeDraggable, makeDropTarget, type DragSrc } from './dnd';
import { affixHtml, qClass, stackNameHtml, stackTooltip } from './item-text';
import { skillTagBadges } from '../core/data/skill-tags';
import { DIFF_PER_ROW, DIFF_ROWS, DIFF_ROW_NAMES, diffTier, type DiffId } from '../core/data/difficulty';
import {
  ATTR_INFO, ATTR_KEYS, ATTR_MAX_EACH, ATTR_MAX_TOTAL, ATTR_PER_REBIRTH, attrAddBlock, attrTotal, emptyAttrs, type AttrKey, type Attrs,
} from '../core/data/attributes';
import { attrPerPointText, attrPointsHtml, derivedHtml } from './attr-text';


type Sel = { from: 'slot' | 'bag'; index: number } | null;

export class CharacterScreen {
  readonly el: HTMLDivElement;
  private hero: HeroKind = 'fireMage';
  private sel: Sel = null;
  private msg = '';
  private renaming = false;
  /** 倉庫目前看第幾頁（0 起算） */
  private page = 0;
  /** 升級倉庫要按第二次確認 */
  private confirmUpgrade = false;
  /** 屬性點：按 + 先暫存在這裡，按「確定分配」才寫進存檔（分配後不能重置） */
  private pending: Attrs = emptyAttrs();
  /** 屬性分配區的提示（成功／失敗） */
  private attrMsg = '';
  private attrMsgBad = false;
  /** 最佳紀錄看哪一排難度（null＝自動：有紀錄的最高一排） */
  private bestRow: DiffId | null = null;
  onClose: () => void = () => {};
  /** 外觀改變（標題畫面要更新角色圖） */
  onSkinChange: () => void = () => {};

  /** 2026-12-07 使用者：倉庫獨立成主選單一個分頁 → equip＝裝備頁（右邊留給轉生素質）、
   *  storage＝倉庫頁（裝備欄＋倉庫，可拖曳換裝）、all＝舊的獨立視窗（全部都有） */
  private mode: 'all' | 'equip' | 'storage' = 'all';
  /** embedded＝放在主選單「裝備」頁裡（2026-12-07），不是獨立全螢幕視窗 */
  private readonly embedded: boolean;
  constructor(parent: HTMLElement, embedded = false) {
    this.embedded = embedded;
    this.el = document.createElement('div');
    this.el.className = embedded ? 'char char-embed' : 'screen char';
    this.el.style.display = 'none';
    parent.appendChild(this.el);
    this.el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t.closest('.char-close') || (!this.embedded && t === this.el)) return this.close();
      const nameBtn = t.closest<HTMLElement>('[data-name]');
      if (nameBtn) return this.rename(nameBtn.dataset.name!);
      const skinBtn = t.closest<HTMLElement>('[data-skin]');
      if (skinBtn) {
        const save = loadSave();
        save.skins[this.hero] = skinBtn.dataset.skin!;
        writeSave(save);
        this.onSkinChange();
        return this.render();
      }
      const pageBtn = t.closest<HTMLElement>('[data-page]');
      if (pageBtn) {
        this.page = Number(pageBtn.dataset.page);
        this.confirmUpgrade = false;
        return this.render();
      }
      const rowBtn = t.closest<HTMLElement>('[data-best-row]');
      if (rowBtn) {
        this.bestRow = rowBtn.dataset.bestRow as DiffId;
        return this.render();
      }
      if (t.closest('[data-upgrade]')) return this.upgrade();
      const attrBtn = t.closest<HTMLElement>('[data-attr]');
      if (attrBtn) return this.attrAct(attrBtn.dataset.attr!);
      const btn = t.closest<HTMLElement>('[data-do]');
      if (btn) return this.act(btn.dataset.do!);
      const cell = t.closest<HTMLElement>('[data-from]');
      if (cell) {
        const s: Sel = { from: cell.dataset.from as 'slot' | 'bag', index: Number(cell.dataset.index) };
        const same = this.sel && this.sel.from === s.from && this.sel.index === s.index;
        this.sel = same ? null : s;
        this.msg = '';
        this.render();
      }
    });
    this.el.addEventListener('contextmenu', (e) => {
      const cell = (e.target as HTMLElement).closest<HTMLElement>('[data-from="slot"]');
      if (!cell) return;
      e.preventDefault();
      this.mutate((g) => unequipGear(g, Number(cell.dataset.index)));
    });
  }

  /** 2026-12-04 使用者：角色初始用職業名，在角色介面可以自訂名字 */
  private rename(what: string): void {
    if (what === 'edit') {
      this.renaming = true;
      this.render();
      const input = this.el.querySelector<HTMLInputElement>('.cs-name-input');
      input?.focus();
      input?.select();
      input?.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') this.rename('ok');
        else if (e.key === 'Escape') { this.renaming = false; this.render(); }
      });
      return;
    }
    const save = loadSave();
    const input = this.el.querySelector<HTMLInputElement>('.cs-name-input');
    const name = what === 'reset' ? '' : cleanName(input?.value ?? '');
    if (name && name !== HEROES[this.hero].name) save.names[this.hero] = name;
    else delete save.names[this.hero];
    writeSave(save);
    this.renaming = false;
    this.onSkinChange();
    this.render();
  }

  /** 2026-12-06 使用者：倉庫升級，每次 30 萬場外金幣加一頁 30 格，最多 10 頁；按兩次確認避免誤按 */
  private upgrade(): void {
    if (!this.confirmUpgrade) {
      this.confirmUpgrade = true;
      this.msg = '';
      return this.render();
    }
    this.confirmUpgrade = false;
    const err = upgradeStorage();
    if (err) this.msg = err;
    else {
      this.msg = '';
      this.page = loadSave().storagePages - 1;
    }
    this.render();
  }

  /** 屬性點分配（2026-12-07）：add:<屬性>＝暫存 +1、ok＝確定、cancel＝取消暫存、test＝測試用 +3 點 */
  private attrAct(what: string): void {
    const save = loadSave();
    const st = getAttrs(save, this.hero);
    const pend = attrTotal(this.pending);
    if (what.startsWith('add:')) {
      const k = what.slice(4) as AttrKey;
      const sum = { ...st.alloc };
      for (const x of ATTR_KEYS) sum[x] += this.pending[x];
      const err = attrAddBlock(sum, k, st.free - pend);
      if (err) { this.attrMsg = err; this.attrMsgBad = true; }
      else {
        this.pending[k] += 1;
        this.attrMsg = '';
      }
    } else if (what === 'cancel') {
      this.pending = emptyAttrs();
      this.attrMsg = '';
    } else if (what === 'ok') {
      if (pend <= 0) return;
      for (const x of ATTR_KEYS) st.alloc[x] += this.pending[x];
      st.free -= pend;
      writeSave(save);
      this.pending = emptyAttrs();
      this.attrMsg = `已分配 ${pend} 點屬性`;
      this.attrMsgBad = false;
    } else if (what === 'test') {
      // 測試用（不用轉生）：+3 點，可分配＋已分配不超過六項合計上限
      const room = ATTR_MAX_TOTAL - attrTotal(st.alloc) - st.free;
      if (room <= 0) { this.attrMsg = `屬性點已達合計上限 ${ATTR_MAX_TOTAL} 點`; this.attrMsgBad = true; }
      else {
        st.free += Math.min(ATTR_PER_REBIRTH, room);
        writeSave(save);
        this.attrMsg = '';
      }
    }
    this.render();
  }

  open(hero: HeroKind = 'fireMage', mode: 'all' | 'equip' | 'storage' = 'all'): void {
    if (hero !== this.hero) this.pending = emptyAttrs();
    this.attrMsg = '';
    if (mode !== this.mode || hero !== this.hero) this.page = 0;
    this.mode = mode;
    this.confirmUpgrade = false;
    this.renaming = false;
    this.hero = hero;
    this.sel = null;
    this.msg = '';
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

  /** 用規則層同一套裝備規則修改存檔 */
  private mutate(fn: (g: Gear, save: SaveData) => string | null): void {
    const save = loadSave();
    const lo = getLoadout(save, this.hero);
    const g: Gear = { kind: this.hero, items: lo.items, bag: save.storage, cap: storageCap(save) };
    const err = fn(g, save);
    if (err) {
      this.msg = err;
    } else {
      save.loadouts[this.hero] = { items: g.items };
      save.storage = g.bag;
      writeSave(save);
      this.msg = '';
      this.sel = null;
    }
    this.render();
  }

  private act(what: string): void {
    const sel = this.sel;
    if (!sel) return;
    if (what === 'equip' && sel.from === 'bag') this.mutate((g) => equipGear(g, sel.index));
    else if (what === 'unequip' && sel.from === 'slot') this.mutate((g) => unequipGear(g, sel.index));
    else if (what === 'sell') {
      this.mutate((g, save) => {
        let stack: ItemStack | null = null;
        if (sel.from === 'bag') {
          stack = g.bag[sel.index] ?? null;
          if (stack) g.bag.splice(sel.index, 1);
        } else {
          stack = g.items[sel.index];
          g.items[sel.index] = null;
        }
        if (!stack) return '沒有東西可以賣';
        save.gold += sellPrice(stack);
        return null;
      });
    }
  }

  private onDrop(src: DragSrc, to: { from: 'slot' | 'bag'; index: number }): void {
    if (src.from === 'bag' && to.from === 'slot') this.mutate((g) => equipGear(g, src.index, to.index));
    else if (src.from === 'slot' && to.from === 'bag') this.mutate((g) => unequipGear(g, src.index));
    else if (src.from === 'slot' && to.from === 'slot') this.mutate((g) => moveGear(g, src.index, to.index));
  }

  private render(): void {
    const save = loadSave();
    const lo = getLoadout(save, this.hero);
    const base = HEROES[this.hero];
    const attrSt = getAttrs(save, this.hero);
    // 2026-12-08：顯示含場外等級的起始素質
    const st = computeStats(this.hero, lo.items, 1, getOuter(save, this.hero).lv, attrSt.alloc);
    const row = (label: string, v: number, b: number, fmt: (n: number) => string = (n) => String(n)) =>
      `<div class="cs-row"><span>${label}</span><b>${fmt(v)}</b>${v > b + 1e-6 ? `<em class="bonus">+${fmt(v - b)}</em>` : ''}</div>`;

    const pct = (n: number) => `${+(n * 100).toFixed(1)}%`;
    const cell = (from: 'slot' | 'bag', index: number, it: ItemStack | null, label = '') => {
      const def = it ? ITEMS[it.id] : null;
      const tip = it && def ? stackTooltip(it).replace(/"/g, '&quot;') : label || '空';
      const selected = this.sel && this.sel.from === from && this.sel.index === index;
      return `<div class="cs-slot ${qClass(it)}${it ? '' : ' empty'}${selected ? ' sel' : ''}" data-from="${from}" data-index="${index}"
        ${it ? 'draggable="true"' : ''} title="${tip}" style="${it ? `background-image:url(${itemIcon(it.id)})` : ''}">
        ${it && it.charges > 1 ? `<span>${it.charges}</span>` : ''}${!it && label ? `<i>${label}</i>` : ''}</div>`;
    };

    // 選取的物品說明＋操作按鈕
    let detail = this.mode === 'equip'
      ? '<div class="cs-detail-empty">點選物品查看說明；裝備欄的格子可以互相拖曳換位置，按右鍵卸下到倉庫。從倉庫拿裝備請到「倉庫」頁</div>'
      : '<div class="cs-detail-empty">點選物品查看說明；拖曳可在倉庫與裝備欄之間移動，裝備欄的格子也能互換，裝備欄的東西也可以按右鍵卸下</div>';
    const sel = this.sel;
    if (sel) {
      const stack = sel.from === 'bag' ? save.storage[sel.index] : lo.items[sel.index];
      if (stack) {
        const def = ITEMS[stack.id];
        const wrong = def.heroes && !def.heroes.includes(this.hero);
        detail = `<div class="cs-detail-name">${stackNameHtml(stack)}${stack.charges > 1 ? ` ×${stack.charges}` : ''}
            <span class="cs-where">${sel.from === 'bag' ? '倉庫（未生效）' : '裝備中（生效）'}</span></div>
          <div class="cs-detail-desc">${describeItem(def)}${isConsumable(def) ? '（消耗品）' : ''}</div>${affixHtml(stack)}
          <div class="cs-detail-flavor">${def.desc}${wrong ? '　<b class="warn">這個英雄無法使用</b>' : ''}</div>
          <div class="cs-actions">
            ${sel.from === 'bag' ? '<button type="button" class="char-btn" data-do="equip">裝上</button>' : '<button type="button" class="char-btn" data-do="unequip">卸下到倉庫</button>'}
            <button type="button" class="char-btn sub" data-do="sell">出售（+${sellPrice(stack)} 金）</button>
          </div>`;
      }
    }

    // 倉庫分頁：每頁 30 格，第 p 頁顯示 storage[p×30 ..]
    const pages = save.storagePages;
    if (this.page >= pages) this.page = pages - 1;
    const p0 = this.page * BAG_SIZE;
    const bagCells = Array.from({ length: BAG_SIZE }, (_, i) => cell('bag', p0 + i, save.storage[p0 + i] ?? null)).join('');
    const pageUsed = (p: number) => Math.max(0, Math.min(BAG_SIZE, save.storage.length - p * BAG_SIZE));
    const pageTabs = Array.from({ length: pages }, (_, p) =>
      `<button type="button" class="cs-page${p === this.page ? ' on' : ''}" data-page="${p}" title="第 ${p + 1} 頁（${pageUsed(p)} / ${BAG_SIZE}）">${p + 1}</button>`).join('');
    const maxed = pages >= STORAGE.maxPages;
    const poor = save.gold < STORAGE.upgradeCost;
    const upBtn = maxed
      ? `<span class="cs-up-max">已達 ${STORAGE.maxPages} 頁上限</span>`
      : `<button type="button" class="char-btn cs-upgrade${this.confirmUpgrade ? ' confirm' : ''}" data-upgrade="1"${poor ? ' disabled' : ''}
          title="每次花 ${fmtGold(STORAGE.upgradeCost)} 倉庫金幣，增加一頁 ${BAG_SIZE} 格（最多 ${STORAGE.maxPages} 頁）">
          ${this.confirmUpgrade ? `確定花 ${fmtGold(STORAGE.upgradeCost)} 金？` : `升級倉庫 +${BAG_SIZE} 格`}<small><span class="coin-ic"></span>${fmtGold(STORAGE.upgradeCost)}</small></button>`;

    // 技能標籤徽章（含裝備追加的；天賦還沒實作）
    const tagHolder = { extraSkillTags: { item: st.addTags, talent: {} } };
    const tg = (skill: string) => skillTagBadges(tagHolder, skill);
    this.el.innerHTML = `
      <div class="char-card">
        ${this.embedded ? '' : '<button type="button" class="char-close" aria-label="關閉">×</button><div class="char-title">角色</div>'}
        <div class="char-main mode-${this.mode}">
          ${this.mode === 'storage' ? '' : `<div class="cs-left">
            <div class="cs-id">
            <div class="cs-portrait" style="background-image:url(${heroSkin(this.hero, save.skins[this.hero]).portrait})"></div>
            ${this.renaming
              ? `<div class="cs-rename"><input class="cs-name-input" maxlength="${NAME_MAX}" value="${esc(heroName(save, this.hero))}" placeholder="${base.name}">
                 <button type="button" data-name="ok">確定</button><button type="button" data-name="reset" title="改回職業名">預設</button></div>`
              : `<div class="cs-name">${esc(heroName(save, this.hero))}<button type="button" class="cs-rename-btn" data-name="edit" title="自訂名字">✎</button></div>`}
            <div class="cs-sub">${save.names[this.hero] ? `${base.name}・` : ''}${base.title}</div>
            <div class="cs-head cs-gap">外觀 <small>純外觀，不影響數值</small></div>
            <div class="cs-skins">${HERO_SKINS[this.hero].map((sk) => `
              <div class="cs-skin${heroSkin(this.hero, save.skins[this.hero]).id === sk.id ? ' on' : ''}" data-skin="${sk.id}" title="${sk.name}">
                <div class="cs-skin-img" style="${spriteThumbCss(sk.sprite)}"></div><span>${sk.name}</span></div>`).join('')}
            </div>
            </div>
            <div class="cs-head cs-gap">能力值（場外等級＋裝備欄）</div>
            <div class="cs-stats">
            ${row('攻擊力', st.atk, base.atk)}
            ${row('護甲', st.armor, 0, (n) => String(+n.toFixed(1)))}
            ${row('生命上限', st.maxHp, base.maxHp)}
            ${row('移動速度', st.speed, base.speed, (n) => String(+n.toFixed(1)))}
            ${row('每秒回血', st.regen, 0)}
            ${row('冷卻縮減', st.cdr, 0, pct)}
            ${row('暴擊率', CRIT_CHANCE + st.critBonus, CRIT_CHANCE, (n) => `${+(n * 100).toFixed(1)}%`)}
            ${st.atkSpeed > 0 ? row('普攻攻速', st.atkSpeed, 0, pct) : ''}
            ${st.physDmg > 0 ? row('物理技能傷害', st.physDmg, 0, pct) : ''}
            ${st.spellDmg > 0 ? row('法術技能傷害', st.spellDmg, 0, pct) : ''}
            ${st.elemDmg.fire > 0 ? row('火焰傷害', st.elemDmg.fire, 0, pct) : ''}
            ${st.elemDmg.holy > 0 ? row('聖光傷害', st.elemDmg.holy, 0, pct) : ''}
            ${st.areaMult > 1 ? row('傷害範圍', st.areaMult - 1, 0, pct) : ''}
            ${row('暴擊傷害', CRIT_MULT, CRIT_MULT, (n) => `×${n}`)}
            </div>
            <div class="cs-head cs-gap">屬性點 <small>轉生素質；滑鼠移上看每點效果</small></div>
            <div class="attr-pts">${attrPointsHtml(attrSt.alloc)}</div>
            <div class="cs-head cs-gap">屬性衍生數值 <small>含裝備欄</small></div>
            <div class="attr-dvs">${derivedHtml(st)}</div>
          </div>`}
          <div class="cs-mid">
            ${this.mode === 'storage' ? `<div class="cs-who"><div class="cs-who-img" style="background-image:url(${heroSkin(this.hero, save.skins[this.hero]).portrait})"></div><b>${esc(heroName(save, this.hero))}</b><small>${base.name}・換英雄請到「出征」</small></div>` : ''}
            <div class="cs-head">裝備欄 <small>6 格，道具、防具、武器共用（同一件可以重複裝、效果疊加），擺上去才會生效</small></div>
            <div class="cs-equip">
              <div class="cs-grid">${lo.items.map((it, i) => cell('slot', i, it)).join('')}</div>
            </div>
            <div class="cs-detail">${detail}${this.msg ? `<div class="cs-msg">${this.msg}</div>` : ''}</div>
            ${this.mode === 'storage' ? '' : `<div class="cs-head">技能 <small>標籤決定裝備詞條能不能套用；虛線框＝裝備／天賦追加</small></div>
            ${this.hero === 'priest' ? `
            <div class="cs-skill"><b>${PRIEST.basic.name}</b>${tg('holyBolt')}（普攻・自動）射向最近的敵人，攻擊力 × ${PRIEST.basic.damageMult}，聖屬性</div>
            <div class="cs-skill"><b>${PRIEST.holyBeam.name}</b>${tg('holyBeam')}（招牌・自動）附近有敵人時治療周圍 ${PRIEST.holyBeam.radius} 公尺內的友方，攻擊力 × ${PRIEST.holyBeam.healMult}；女神只回 ${PRIEST.holyBeam.goddessRatio * 100}%，冷卻 ${+(PRIEST.holyBeam.cooldown * (1 - st.cdr)).toFixed(1)} 秒</div>
            <div class="cs-skill"><b>${PRIEST.smite.name}</b>${tg('smite')}（自動）聖光落在敵群，攻擊力 × ${PRIEST.smite.damageMult}，冷卻 ${+(PRIEST.smite.cooldown * (1 - st.cdr)).toFixed(1)} 秒</div>
            <div class="cs-skill"><b>${PRIEST.healWind.name}</b>${tg('healWind')}（自動）金色光流在友方之間連鎖跳 ${PRIEST.healWind.hops} 次，每跳攻擊力 × ${PRIEST.healWind.healMult}，冷卻 ${+(PRIEST.healWind.cooldown * (1 - st.cdr)).toFixed(1)} 秒</div>
            <div class="cs-skill"><b>${PRIEST.sanctuary.name}</b>${tg('sanctuary')}（大招・自動／按 R 指定，${ULT_UNLOCK_LEVEL} 級可學、每 ${ULT_UNLOCK_LEVEL} 級可升 1 級，最高 ${ULT_MAX_LEVEL} 級）補滿一位友方的生命並無敵 ${PRIEST.sanctuary.duration} 秒，冷卻 ${+(PRIEST.sanctuary.cooldown * (1 - st.cdr)).toFixed(1)} 秒</div>` : this.hero === 'archer' ? `
            <div class="cs-skill"><b>${ARCHER.basic.name}</b>${tg('arrow')}（普攻・自動）射向最近的敵人，攻擊力 × ${ARCHER.basic.damageMult}；裝備元素石時帶燃燒／凍結</div>
            <div class="cs-skill"><b>${ARCHER.eagleEye.name}</b>${tg('eagleEye')}（被動，最高 ${SKILL_MAX_LEVEL} 級）射程 ${ARCHER.basic.range} 起，每級 +${+ARCHER.eagleEye.rangePerLevel.toFixed(2)}（${SKILL_MAX_LEVEL} 級 +${+(ARCHER.eagleEye.rangePerLevel * SKILL_MAX_LEVEL).toFixed(1)}）</div>
            <div class="cs-skill"><b>${ARCHER.frenzy.name}</b>${tg('frenzy')}（自動，最高 ${SKILL_MAX_LEVEL} 級）攻速 1 級 +${Math.round(ARCHER.frenzy.bonus[0] * 100)}%～${SKILL_MAX_LEVEL} 級 +${Math.round(ARCHER.frenzy.bonus[ARCHER.frenzy.bonus.length - 1] * 100)}%（天賦「狂熱藥劑」可再 +40%），持續 ${ARCHER.frenzy.duration} 秒，冷卻 ${+(ARCHER.frenzy.cooldown * (1 - st.cdr)).toFixed(1)} 秒</div>
            <div class="cs-skill"><b>${ARCHER.tumble.name}</b>${tg('tumble')}（自動／按 E 往滑鼠方向）翻滾後射出 ${ARCHER.tumble.arrows} 支箭，每支攻擊力 × ${ARCHER.tumble.damageMult}，冷卻 ${+(ARCHER.tumble.cooldown * (1 - st.cdr)).toFixed(1)} 秒</div>
            <div class="cs-skill"><b>${ARCHER.deathArrow.name}</b>${tg('deathArrow')}（大招・自動，${ULT_UNLOCK_LEVEL} 級可學、每 ${ULT_UNLOCK_LEVEL} 級可升 1 級，最高 ${ULT_MAX_LEVEL} 級）${ARCHER.deathArrow.duration} 秒內的箭都會追蹤並造成 ${ARCHER.deathArrow.hits} 次傷害，冷卻 ${+(ARCHER.deathArrow.cooldown * (1 - st.cdr)).toFixed(1)} 秒</div>` : this.hero === 'knightLeon' ? `
            <div class="cs-skill"><b>${KNIGHT_LEON.slash.name}</b>${tg('slash')}（普攻・自動）前方扇形斬擊，攻擊力 × ${KNIGHT_LEON.slash.damageMult}，每第 ${KNIGHT_LEON.slash.heavyEvery} 下擊退</div>
            <div class="cs-skill"><b>${KNIGHT_LEON.taunt.name}</b>${tg('taunt')}（招牌・自動）周圍有敵人時舉盾 ${KNIGHT_LEON.taunt.duration} 秒，減傷 ${KNIGHT_LEON.taunt.reduce * 100}%，冷卻 ${+(KNIGHT_LEON.taunt.cooldown * (1 - st.cdr)).toFixed(1)} 秒</div>
            <div class="cs-skill"><b>${KNIGHT_LEON.shieldThrow.name}</b>${tg('shieldThrow')}（自動）盾牌直線飛出 ${KNIGHT_LEON.shieldThrow.range} 公尺再飛回，去回各打一次，攻擊力 × ${KNIGHT_LEON.shieldThrow.damageMult}，冷卻 ${+(KNIGHT_LEON.shieldThrow.cooldown * (1 - st.cdr)).toFixed(1)} 秒</div>
            <div class="cs-skill"><b>${KNIGHT_LEON.shieldCharge.name}</b>${tg('shieldCharge')}（自動）舉盾衝向敵群，路上與落地範圍的敵人受傷，冷卻 ${+(KNIGHT_LEON.shieldCharge.cooldown * (1 - st.cdr)).toFixed(1)} 秒</div>
            <div class="cs-skill"><b>${KNIGHT_LEON.whirlwind.name}</b>${tg('whirlwind')}（大招・自動，${ULT_UNLOCK_LEVEL} 級可學、每 ${ULT_UNLOCK_LEVEL} 級可升 1 級，最高 ${ULT_MAX_LEVEL} 級）旋轉 ${KNIGHT_LEON.whirlwind.duration} 秒，每 ${KNIGHT_LEON.whirlwind.tick} 秒打周圍所有敵人，攻擊力 × ${KNIGHT_LEON.whirlwind.damageMult}，冷卻 ${+(KNIGHT_LEON.whirlwind.cooldown * (1 - st.cdr)).toFixed(1)} 秒</div>` : `
            <div class="cs-skill"><b>${FIRE_MAGE.basic.name}</b>${tg('fireball')}（普攻・自動）攻擊力 × ${FIRE_MAGE.basic.damageMult}，範圍爆炸</div>
            <div class="cs-skill"><b>火焰箭</b>${tg('fireArrow')}（招牌・自動）3 支，每發攻擊力 × ${FIRE_MAGE.fireArrow.damageMult}，冷卻 ${+(FIRE_MAGE.fireArrow.cooldown * (1 - st.cdr)).toFixed(1)} 秒</div>
            <div class="cs-skill"><b>${FIRE_MAGE.fireStorm.name}</b>${tg('fireStorm')}（自動）火焰龍捲風追著敵人跑 ${FIRE_MAGE.fireStorm.duration} 秒，每 ${FIRE_MAGE.fireStorm.tickInterval} 秒攻擊力 × ${FIRE_MAGE.fireStorm.damageMult}，冷卻 ${+(FIRE_MAGE.fireStorm.cooldown * (1 - st.cdr)).toFixed(1)} 秒</div>
            <div class="cs-skill"><b>${FIRE_MAGE.fireNova.name}</b>${tg('fireNova')}（自動）周圍有敵人就爆出火焰圈，攻擊力 × ${FIRE_MAGE.fireNova.damageMult} 並擊退，冷卻 ${+(FIRE_MAGE.fireNova.cooldown * (1 - st.cdr)).toFixed(1)} 秒</div>
            <div class="cs-skill"><b>${FIRE_MAGE.phoenix.name}</b>${tg('phoenix')}（大招・自動，${ULT_UNLOCK_LEVEL} 級可學、每 ${ULT_UNLOCK_LEVEL} 級可升 1 級，最高 ${ULT_MAX_LEVEL} 級）召喚火鳳凰 ${FIRE_MAGE.phoenix.duration} 秒，被打倒變成鳳凰蛋，${FIRE_MAGE.phoenix.eggTime} 秒後復活並重新計時，召喚完就開始冷卻（可同時多隻），冷卻 ${+(FIRE_MAGE.phoenix.cooldown * (1 - st.cdr)).toFixed(1)} 秒</div>`}`}
          </div>
          ${this.mode === 'equip' ? `<div class="cs-right">
            ${this.attrPanelHtml(attrSt.alloc, attrSt.free)}
          </div>` : `<div class="cs-right">
            <div class="cs-head">倉庫 <small>${save.storage.length} / ${storageCap(save)}・${pages} 頁・放著不生效</small></div>
            <div class="cs-bank"><span class="t-gold"><i></i>倉庫金幣 <b>${fmtGold(save.gold)}</b></span></div>
            <div class="cs-pages">${pageTabs}</div>
            <div class="cs-bag">${bagCells}</div>
            <div class="cs-upbar">${upBtn}${poor && !maxed ? '<span class="cs-up-poor">倉庫金幣不足</span>' : ''}</div>
          </div>`}
        </div>
        <div class="char-foot">
          <span class="t-gold"><i></i>${fmtGold(save.gold)}</span>
          <span>每場結算後，金錢、裝備欄與倉庫都會保留到下一場</span>
          <span>遊玩 ${save.plays} 次</span>${this.bestHtml(save)}
        </div>
      </div>`;

    // 拖放
    this.el.querySelectorAll<HTMLElement>('[data-from]').forEach((c) => {
      const from = c.dataset.from as 'slot' | 'bag';
      const index = Number(c.dataset.index);
      makeDraggable(c, () => (c.classList.contains('empty') ? null : { from, index }));
      // 裝備欄之間也能互相拖曳換位置（2026-12-07 使用者）
      makeDropTarget(c, (s) => s.from !== from || (from === 'slot' && s.index !== index), (s) => this.onDrop(s, { from, index }));
    });
    const bagArea = this.el.querySelector<HTMLElement>('.cs-bag');
    if (bagArea) makeDropTarget(bagArea, (s) => s.from === 'slot', (s) => this.onDrop(s, { from: 'bag', index: -1 }));
  }

  /**
   * 最佳紀錄依難度分開顯示（2026-12-08 使用者；存檔本來就是每章×每難度 bestByDiff）：
   * 普通／困難／地獄三個切換鈕，列出這一排有紀錄的格子（第 1 章；之後有更多章再加章節切換）
   */
  private bestHtml(save: SaveData): string {
    const chapter = 1;
    const lvs = Array.from({ length: DIFF_PER_ROW }, (_, i) => i + 1);
    const hasRow = (r: DiffId) => lvs.some((lv) => bestWaveAt(save, chapter, diffTier(r, lv)) > 0);
    const row = this.bestRow ?? [...DIFF_ROWS].reverse().find(hasRow) ?? 'normal';
    const tabs = DIFF_ROWS.map((r) => `<button type="button" class="cs-page cs-best-row${r === row ? ' on' : ''}" data-best-row="${r}"${hasRow(r) ? '' : ' title="這一排還沒有紀錄"'}>${DIFF_ROW_NAMES[r]}</button>`).join('');
    const items = lvs.map((lv) => [lv, bestWaveAt(save, chapter, diffTier(row, lv))] as const).filter(([, w]) => w > 0)
      .map(([lv, w]) => `<span class="cs-best-item">${DIFF_ROW_NAMES[row]} ${lv}<b>第 ${w} 波</b></span>`).join('');
    return `<span class="cs-best"><span class="cs-best-label">最佳紀錄</span>${tabs}<span class="cs-best-list">${items || '<span class="cs-best-none">尚無紀錄</span>'}</span></span>`;
  }

  /** 裝備頁右側：轉生素質（屬性點分配） */
  private attrPanelHtml(alloc: Attrs, free: number): string {
    const pend = attrTotal(this.pending);
    const left = free - pend;
    const total = attrTotal(alloc) + pend;
    const rows = ATTR_KEYS.map((k) => {
      const v = alloc[k];
      const sum = { ...alloc };
      for (const x of ATTR_KEYS) sum[x] += this.pending[x];
      const block = attrAddBlock(sum, k, left);
      return `<div class="attr-row" title="${attrPerPointText(k)}">
        <span class="attr-abbr">${ATTR_INFO[k].abbr}</span>
        <span class="attr-main"><b>${ATTR_INFO[k].name}</b><small>${ATTR_INFO[k].desc}</small></span>
        <span class="attr-val">${v}${this.pending[k] ? `<em>+${this.pending[k]}</em>` : ''}<small>/${ATTR_MAX_EACH}</small></span>
        <button type="button" class="attr-add" data-attr="add:${k}"${block ? ` disabled title="${block}"` : ''} aria-label="${ATTR_INFO[k].name} +1">+</button>
      </div>`;
    }).join('');
    return `
      <div class="cs-head">轉生素質 <small>屬性點・每位角色各自分配</small></div>
      <div class="attr-free">可分配 <b>${left}</b> 點<small>合計 ${total} / ${ATTR_MAX_TOTAL}・每項最多 ${ATTR_MAX_EACH}</small></div>
      <div class="attr-rows">${rows}</div>
      <div class="attr-acts">
        <button type="button" class="char-btn" data-attr="ok"${pend ? '' : ' disabled'}>確定分配${pend ? `（${pend} 點）` : ''}</button>
        <button type="button" class="char-btn sub" data-attr="cancel"${pend ? '' : ' disabled'}>取消</button>
      </div>
      ${this.attrMsg ? `<div class="attr-msg${this.attrMsgBad ? ' bad' : ''}">${this.attrMsg}</div>` : ''}
      <div class="attr-note">素質藥水：每次轉生得到 1 瓶（+${ATTR_PER_REBIRTH} 點，只給這個角色；目前轉生 ${getRebirths(loadSave(), this.hero)} 次），分配後<b>不能重置</b>。場外 50 級可到「總覽」轉生。</div>
      <button type="button" class="char-btn sub attr-test" data-attr="test" title="測試用：不用轉生直接加點">＋${ATTR_PER_REBIRTH} 點（測試用）</button>`;
  }
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
