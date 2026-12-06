// 關卡外主選單（2026-12-07 使用者定）：左側功能選單＋右側大框。
// 順序：集會所（未開放）、出征、總覽、天賦、裝備（含倉庫）、圖鑑、設定。
// 場外等級／轉生／天賦點數還沒實作：先顯示預設值（等級 1、轉生 0、天賦 0／90）。
import { CRIT_CHANCE } from '../core/constants';
import { HEROES, PLAYABLE_HEROES, ARCHER, FIRE_MAGE, KNIGHT_LEON, PRIEST } from '../core/data/heroes';
import { computeStats, ITEMS } from '../core/data/items';
import { skillTagBadges } from '../core/data/skill-tags';
import type { HeroKind } from '../core/types';
import { ICONS, heroSkin, itemIcon, spriteThumbCss } from '../assets/manifest';
import { getLoadout, heroName, loadSave, writeSave } from '../save/storage';
import { CharacterScreen } from './character';
import { fmtGold, fmtMult } from './format';
import { qClass, stackTooltip } from './item-text';
import { THEMES, setThemeMode, themeMode, type ThemeMode } from './theme';

export type HubPage = 'guild' | 'sortie' | 'overview' | 'talent' | 'equip' | 'codex' | 'settings';

const NAV: { id: HubPage; icon: string; label: string; locked?: boolean }[] = [
  { id: 'guild', icon: '🏰', label: '集會所', locked: true },
  { id: 'sortie', icon: '⚔️', label: '出征' },
  { id: 'overview', icon: '📜', label: '總覽' },
  { id: 'talent', icon: '✨', label: '天賦' },
  { id: 'equip', icon: '🛡️', label: '裝備' },
  { id: 'codex', icon: '📖', label: '圖鑑' },
  { id: 'settings', icon: '⚙️', label: '設定' },
];

/** 總覽頁的技能列表（普攻、技能 1～3、絕招） */
const SKILLS: Record<HeroKind, { key: string; name: string; icon: string }[]> = {
  fireMage: [
    { key: 'fireball', name: FIRE_MAGE.basic.name, icon: ICONS.fireball },
    { key: 'fireArrow', name: FIRE_MAGE.fireArrow.name, icon: ICONS.fireArrow },
    { key: 'fireStorm', name: FIRE_MAGE.fireStorm.name, icon: ICONS.fireStorm },
    { key: 'fireNova', name: FIRE_MAGE.fireNova.name, icon: ICONS.fireNova },
    { key: 'phoenix', name: FIRE_MAGE.phoenix.name, icon: ICONS.phoenix },
  ],
  knightLeon: [
    { key: 'slash', name: KNIGHT_LEON.slash.name, icon: ICONS.holySlash },
    { key: 'taunt', name: KNIGHT_LEON.taunt.name, icon: ICONS.shieldTaunt },
    { key: 'shieldThrow', name: KNIGHT_LEON.shieldThrow.name, icon: ICONS.shieldThrow },
    { key: 'shieldCharge', name: KNIGHT_LEON.shieldCharge.name, icon: ICONS.shieldCharge },
    { key: 'whirlwind', name: KNIGHT_LEON.whirlwind.name, icon: ICONS.whirlwind },
  ],
  archer: [
    { key: 'arrow', name: ARCHER.basic.name, icon: ICONS.archerArrow },
    { key: 'eagleEye', name: ARCHER.eagleEye.name, icon: ICONS.eagleEye },
    { key: 'frenzy', name: ARCHER.frenzy.name, icon: ICONS.frenzy },
    { key: 'tumble', name: ARCHER.tumble.name, icon: ICONS.tumble },
    { key: 'deathArrow', name: ARCHER.deathArrow.name, icon: ICONS.deathArrow },
  ],
  priest: [
    { key: 'holyBolt', name: PRIEST.basic.name, icon: ICONS.priestBolt },
    { key: 'holyBeam', name: PRIEST.holyBeam.name, icon: ICONS.holyBeam },
    { key: 'smite', name: PRIEST.smite.name, icon: ICONS.smite },
    { key: 'healWind', name: PRIEST.healWind.name, icon: ICONS.healWind },
    { key: 'sanctuary', name: PRIEST.sanctuary.name, icon: ICONS.sanctuary },
  ],
};
const SKILL_SLOT = ['普攻', '技能 1', '技能 2', '技能 3', '絕招'];
const TALENT_SLOTS = ['本職', '本職', '他職專精', '共用'];
/** 天賦點數總上限（開發指令七之四） */
const TALENT_CAP = 90;

export interface HubInfo {
  chapter: number;
  chapterName: string;
  goldMult: (gold: number) => number;
}

export class Hub {
  readonly el: HTMLDivElement;
  private page: HubPage = 'sortie';
  private readonly body: HTMLDivElement;
  private readonly nav: HTMLElement;
  private readonly character: CharacterScreen;
  onStart: () => void = () => {};
  /** 換了出征英雄（標題背景要換角色） */
  onHeroChange: (kind: HeroKind) => void = () => {};
  /** 外觀或名字改了 */
  onSkinChange: () => void = () => {};

  private readonly info: HubInfo;
  constructor(parent: HTMLElement, info: HubInfo) {
    this.info = info;
    this.el = document.createElement('div');
    this.el.className = 'screen hub';
    this.el.innerHTML = `
      <div class="hub-frame">
        <nav class="hub-nav"></nav>
        <section class="hub-main">
          <header class="hub-head"><span class="hub-logo">守護女神</span><span class="hub-page-title"></span><span class="hub-chapter">${info.chapterName}</span></header>
          <div class="hub-body"></div>
        </section>
      </div>`;
    parent.appendChild(this.el);
    this.nav = this.el.querySelector('.hub-nav')!;
    this.body = this.el.querySelector('.hub-body')!;
    // 裝備頁：沿用原本的角色介面（裝備欄＋倉庫＋外觀＋改名）
    this.character = new CharacterScreen(this.body, true);
    this.character.onSkinChange = () => this.onSkinChange();
    this.character.onClose = () => this.go('sortie');

    this.nav.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-nav]');
      if (b) this.go(b.dataset.nav as HubPage);
    });
    this.body.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const card = t.closest<HTMLElement>('[data-hero]');
      if (card) return this.pickHero(card.dataset.hero as HeroKind);
      const go = t.closest<HTMLElement>('[data-go]');
      if (go) return this.go(go.dataset.go as HubPage);
      if (t.closest('.hub-start')) return this.onStart();
      const th = t.closest<HTMLElement>('[data-theme-mode]');
      if (th) {
        setThemeMode(th.dataset.themeMode as ThemeMode);
        return this.render();
      }
    });
    window.addEventListener('keydown', (e) => {
      if (!this.visible || (e.target as HTMLElement).closest('input, textarea')) return;
      if (this.page !== 'sortie') return;
      const list = PLAYABLE_HEROES;
      const cur = list.indexOf(loadSave().hero);
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const d = e.key === 'ArrowLeft' ? -1 : 1;
        this.pickHero(list[(cur + d + list.length) % list.length]);
      } else if (/^[1-9]$/.test(e.key) && list[Number(e.key) - 1]) this.pickHero(list[Number(e.key) - 1]);
      else if (e.key === 'Enter') this.onStart();
    });
  }

  get visible(): boolean {
    return this.el.style.display !== 'none';
  }

  show(page: HubPage = this.page): void {
    this.el.style.display = '';
    this.go(page);
  }

  hide(): void {
    this.el.style.display = 'none';
  }

  go(page: HubPage): void {
    this.page = page;
    this.render();
  }

  private pickHero(kind: HeroKind): void {
    const save = loadSave();
    if (save.hero === kind) return;
    save.hero = kind;
    writeSave(save);
    this.onHeroChange(kind);
    this.render();
  }

  render(): void {
    const item = NAV.find((n) => n.id === this.page)!;
    this.nav.innerHTML = NAV.map((n, i) => `
      ${i === 2 ? '<div class="hub-nav-sep"></div>' : ''}
      <button type="button" class="hub-nav-btn${n.id === this.page ? ' on' : ''}${n.locked ? ' locked' : ''}" data-nav="${n.id}">
        <span class="hub-nav-ic">${n.icon}</span><span>${n.label}${n.locked ? ' 🔒' : ''}</span></button>`).join('');
    this.el.querySelector('.hub-page-title')!.textContent = item.label;
    const hero = loadSave().hero;
    // 裝備頁用角色介面本身；其他頁換掉內容
    for (const c of Array.from(this.body.children)) if (c !== this.character.el) c.remove();
    if (this.page === 'equip') {
      this.character.open(hero);
      return;
    }
    this.character.el.style.display = 'none';
    const page = document.createElement('div');
    page.className = `hub-page hub-${this.page}`;
    page.innerHTML = this.pageHtml(this.page, hero);
    this.body.appendChild(page);
  }

  private pageHtml(p: HubPage, hero: HeroKind): string {
    switch (p) {
      case 'sortie': return this.sortieHtml(hero);
      case 'overview': return this.overviewHtml(hero);
      case 'talent': return `<div class="hub-empty"><div class="hub-empty-ic">✨</div><b>天賦樹製作中</b>
        <p>6 條路線（普攻、技能 1～3、絕招、共用）、3 欄 × 4 排天賦樹、天賦格 4 格、5 組天賦方案。<br>天賦點數＝場外等級＋5 × 轉生次數（上限 ${TALENT_CAP}）。</p></div>`;
      case 'guild': return `<div class="hub-empty"><div class="hub-empty-ic">🏰</div><b>集會所尚未開放</b>
        <p>全部章節通關後開放世界主城：和其他玩家交流、1～4 人連線組隊、角色配置。</p>
        <button type="button" class="hub-btn" data-go="sortie">回到出征</button></div>`;
      case 'codex': return `<div class="hub-empty"><div class="hub-empty-ic">📖</div><b>圖鑑尚未開放</b><p>之後會收錄遇過的怪物、取得過的裝備。</p></div>`;
      case 'settings': return this.settingsHtml();
      default: return '';
    }
  }

  private cardsHtml(sel: HeroKind): string {
    const save = loadSave();
    return PLAYABLE_HEROES.map((k, i) => `
      <button type="button" class="hub-card${k === sel ? ' on' : ''}" data-hero="${k}" title="${i + 1}">
        <span class="hub-badge">轉生 0</span>
        <span class="hub-card-img" style="${spriteThumbCss(heroSkin(k, save.skins[k]).sprite)}"></span>
        <span class="hub-card-name">${esc(heroName(save, k))}</span>
        <span class="hub-card-job">${HEROES[k].name}</span>
      </button>`).join('');
  }

  private sortieHtml(hero: HeroKind): string {
    const save = loadSave();
    const def = HEROES[hero];
    const st = computeStats(hero, getLoadout(save, hero).items);
    const best = save.bestWave[this.info.chapter] ?? 0;
    const cleared = save.clearedChapters.includes(this.info.chapter);
    return `
      <div class="hub-cards">${this.cardsHtml(hero)}</div>
      <div class="hub-sortie-row">
        <table class="hub-table">
          <tr><th>名稱</th><td class="hl">${esc(heroName(save, hero))}</td><th>攻擊力</th><td>${Math.round(st.atk)}</td></tr>
          <tr><th>職業</th><td>${def.name}<small>${def.title}</small></td><th>護甲</th><td>${+st.armor.toFixed(1)}</td></tr>
          <tr><th>場外等級</th><td>1 <small>（尚未開放）</small></td><th>生命上限</th><td>${Math.round(st.maxHp)}</td></tr>
          <tr><th>EXP</th><td><div class="hub-bar"><i style="width:0%"></i></div></td><th>移動速度</th><td>${+st.speed.toFixed(1)}</td></tr>
          <tr><th>天賦點數</th><td>0 / ${TALENT_CAP}</td><th>暴擊率</th><td>${+((CRIT_CHANCE + st.critBonus) * 100).toFixed(1)}%</td></tr>
        </table>
        <div class="hub-sortie-side">
          <div class="hub-record">${cleared ? '<span class="hub-pill">★ 已通關</span>' : ''}<span class="hub-pill">最佳 ${best > 0 ? `第 ${best} 波` : '尚無'}</span></div>
          <div class="hub-gold"><span class="t-gold"><i></i>${fmtGold(save.gold)}</span><small>怪物掉落金幣 ${fmtMult(this.info.goldMult(save.gold))}</small></div>
          <button type="button" class="hub-start">開始守護</button>
        </div>
      </div>
      <div class="hub-hint">←／→ 或 1～${PLAYABLE_HEROES.length}：選擇英雄　・　Enter：開始守護</div>`;
  }

  private overviewHtml(hero: HeroKind): string {
    const save = loadSave();
    const def = HEROES[hero];
    const lo = getLoadout(save, hero);
    const st = computeStats(hero, lo.items);
    const holder = { extraSkillTags: { item: st.addTags, talent: {} } };
    const stat = (k: string, v: string) => `<div class="hub-stat"><span>${k}</span><b>${v}</b></div>`;
    const pct = (n: number) => `${+(n * 100).toFixed(1)}%`;
    return `
      <div class="hub-ov">
        <div class="hub-box hub-ov-left">
          <div class="hub-ov-img" style="${spriteThumbCss(heroSkin(hero, save.skins[hero]).sprite)}"></div>
          <div class="hub-ov-name">${esc(heroName(save, hero))}</div>
          <div class="hub-ov-job">${def.name}・${def.title}</div>
          <div class="hub-ov-lv">場外等級 <b>1</b></div>
          <div class="hub-bar"><i style="width:0%"></i></div>
          <span class="hub-badge big">轉生 0</span>
          <div class="hub-ov-note">場外等級、轉生之後開放</div>
        </div>
        <div class="hub-ov-mid">
          <div class="hub-box">
            <div class="hub-box-title">能力值 <small>含裝備欄</small></div>
            <div class="hub-stats">
              ${stat('攻擊力', String(Math.round(st.atk)))}${stat('護甲', String(+st.armor.toFixed(1)))}
              ${stat('生命上限', String(Math.round(st.maxHp)))}${stat('生命恢復', `${+st.regen.toFixed(1)}/秒`)}
              ${stat('移動速度', String(+st.speed.toFixed(1)))}${stat('冷卻縮減', pct(st.cdr))}
              ${stat('暴擊率', pct(CRIT_CHANCE + st.critBonus))}${stat('傷害範圍', `×${+st.areaMult.toFixed(2)}`)}
            </div>
          </div>
          <div class="hub-box">
            <div class="hub-box-title">技能</div>
            ${SKILLS[hero].map((s, i) => `
              <div class="hub-skill"><span class="hub-skill-ic" style="background-image:url(${s.icon})"></span>
                <span class="hub-skill-slot">${SKILL_SLOT[i]}</span><b>${s.name}</b>${skillTagBadges(holder, s.key)}</div>`).join('')}
          </div>
        </div>
        <div class="hub-ov-right">
          <div class="hub-box hub-link" data-go="equip">
            <div class="hub-box-title">裝備欄 <small>${lo.items.filter(Boolean).length} / 6</small><span class="hub-more">整理 ›</span></div>
            <div class="hub-slots">${lo.items.map((it) => it
              ? `<span class="hub-slot ${qClass(it)}" title="${stackTooltip(it).replace(/"/g, '&quot;')}" style="background-image:url(${itemIcon(it.id)})">${it.charges > 1 ? `<i>${it.charges}</i>` : ''}</span>`
              : '<span class="hub-slot empty"></span>').join('')}</div>
            <div class="hub-ov-items">${lo.items.filter(Boolean).map((it) => ITEMS[it!.id].name).join('、') || '還沒有裝備'}</div>
          </div>
          <div class="hub-box hub-link" data-go="talent">
            <div class="hub-box-title">天賦格 <small>0 / ${TALENT_CAP} 點</small><span class="hub-more">配點 ›</span></div>
            <div class="hub-talents">${TALENT_SLOTS.map((n) => `<span class="hub-talent"><small>${n}</small>（空）</span>`).join('')}</div>
            <div class="hub-ov-note">天賦方案：尚未建立</div>
          </div>
        </div>
      </div>
      <div class="hub-foot">
        <button type="button" class="hub-btn" data-go="talent">天賦</button>
        <button type="button" class="hub-btn" data-go="equip">裝備與倉庫</button>
        <span class="hub-foot-note">總覽只顯示；要修改請到天賦、裝備頁</span>
        <button type="button" class="hub-btn primary" data-go="sortie">出征</button>
      </div>`;
  }

  private settingsHtml(): string {
    const mode = themeMode();
    const opt = (m: ThemeMode, name: string, desc: string, sw = '') => `
      <button type="button" class="hub-theme${mode === m ? ' on' : ''}" data-theme-mode="${m}">
        ${sw}<b>${name}</b><small>${desc}</small></button>`;
    return `
      <div class="hub-box">
        <div class="hub-box-title">介面配色 <small>回到主畫面時套用</small></div>
        <div class="hub-themes">
          ${opt('rotate', '每次輪流', '每次回主畫面換下一套')}
          ${opt('random', '隨機', '每次回主畫面隨機一套')}
          ${THEMES.map((t) => opt(t.id, t.name, t.desc, `<span class="hub-swatch" data-sw="${t.id}"></span>`)).join('')}
        </div>
      </div>`;
  }
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
