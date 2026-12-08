// 關卡外主選單（2026-12-07 使用者定）：左側功能選單＋右側大框。
// 順序：集會所（未開放）、出征、總覽、天賦、裝備（含倉庫）、圖鑑、設定。
// 2026-12-08：場外等級、EXP、轉生接真資料（總覽頁有轉生按鈕與確認視窗）；天賦點數＝min(90, 場外等級＋5×轉生)。
import { CRIT_CHANCE } from '../core/constants';
import { HEROES, PLAYABLE_HEROES } from '../core/data/heroes';
import { SKILLS } from './hero-skills';
import { TalentPage } from './talent-page';
import { TALENT_POINT_CAP, heroHasTalents } from '../core/data/talents';
import { borrowSlots, presetName, usedPoints } from '../core/systems/talents';
import { computeStats, ITEMS } from '../core/data/items';
import { skillTagBadges } from '../core/data/skill-tags';
import type { HeroKind } from '../core/types';
import { ENV_HAZARD } from '../core/data/hazards';
import { diffEffects, diffLabel, diffSummary, diffTier, type DiffId } from '../core/data/difficulty';
import { DIFFICULTIES, DIFF_LEVELS, HERO_RACE, RACES, STAGES, raceName, stageUnlocked, type RaceId, type Stage } from '../core/data/campaign';
import { heroSkin, itemIcon, spriteThumbCss } from '../assets/manifest';
import {
  bestWaveAt, doRebirth, getAttrs, getLoadout, getOuter, getRebirths, getTalents, heroName, loadSave, rebirthPreview, setOuterLevelTest,
  talentPoints, writeSave, type SaveData,
} from '../save/storage';
import { OUTER_MAX_LEVEL, REBIRTH_TALENT_POINTS, TALENT_GRADUATE_REBIRTHS, fmtOuterExp, outerExpToNext } from '../core/data/outer-level';
import { ATTR_MAX_EACH, ATTR_MAX_TOTAL } from '../core/data/attributes';
import { BREAKTHROUGH_REBIRTHS, TALENT_SLOT_UNLOCK_REBIRTHS } from '../core/data/talents';
import { respecConflicts } from '../core/systems/talents';
import { CharacterScreen } from './character';
import { attrPointsHtml } from './attr-text';
import { fmtGold } from './format';
import { devTestHtml } from './dev-test';
import { qClass, stackTooltip } from './item-text';
import type { SettingsPanel } from './settings-panel';
import { autoSkillPanel, loadAutoSkill } from './auto-skill-panel';
import { MENU_ICON, cmdIcon, lockIcon } from './ui-icons';
import { idleAnimAttrs, startIdleAnims } from './idle-anim';

export type HubPage = 'guild' | 'sortie' | 'overview' | 'talent' | 'equip' | 'storage' | 'codex' | 'settings';

/** 大陸地圖地點徽章（批次021 WLD-I01，外框畫在圖裡；同一支 scripts/menu-icons.py 切）；鎖住＝灰階淡化＋右下角共用 UI-I01 鎖頭 */
const MAP_BADGE = (stageId: string) => `${import.meta.env.BASE_URL}assets/shared/ui/map/${stageId}.webp`;
const MENU_IMG = new Set(['guild', 'sortie', 'overview', 'talent', 'equip', 'storage', 'codex', 'settings']);

const NAV: { id: HubPage; icon: string; label: string; locked?: boolean }[] = [
  { id: 'guild', icon: '🏰', label: '集會所', locked: true },
  { id: 'sortie', icon: '⚔️', label: '出征' },
  { id: 'overview', icon: '📜', label: '總覽' },
  { id: 'talent', icon: '✨', label: '天賦' },
  { id: 'equip', icon: '🛡️', label: '裝備' },
  { id: 'storage', icon: '📦', label: '倉庫' },
  { id: 'codex', icon: '📖', label: '圖鑑' },
  { id: 'settings', icon: '⚙️', label: '設定' },
];

const SKILL_SLOT = ['普攻', '技能 1', '技能 2', '技能 3', '絕招'];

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
  private readonly talent = new TalentPage();
  /** 出征分兩步（2026-12-07 使用者）：先選英雄（種族下拉選單），再到大陸地圖選關卡 */
  private step: 'hero' | 'map' = 'hero';
  private race: RaceId | null = null;
  private stageId = localStorage.getItem('gg-stage') || 'ch1';
  /** 難度＋難度條等級 1～10（2026-12-07 使用者；效果見 core/data/difficulty.ts，開始守護時帶進關卡） */
  private diff = (() => {
    const d = (localStorage.getItem('gg-diff') || '').split(':')[0];
    return DIFFICULTIES.some((x) => x.id === d && !x.lockedNote) ? d : 'normal';
  })();
  private diffLv = (() => {
    const [d, lv] = (localStorage.getItem('gg-diff') || '').split(':');
    const n = Number(lv);
    return d === this.diff && n >= 1 && n <= DIFF_LEVELS ? n : 1;
  })();
  /** 目前選的難度階數 1～30（開始守護時帶進規則層） */
  selectedTier(): number {
    return diffTier(this.diff as DiffId, this.diffLv);
  }
  onStart: () => void = () => {};
  /** 設定頁（2026-12-08：和關卡內暫停的設定視窗是同一套元件，main.ts 建好後放進來） */
  settings: SettingsPanel | null = null;
  /** 轉生確認視窗開著 */
  private rebirthAsk = false;
  private rebirthMsg = '';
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
      if (t.closest('.hub-start')) return this.tryStart();
      // 自動配點設定（2026-12-08 使用者要求）：關卡外也能設定，改完更新按鈕上的開／關
      if (t.closest('.hub-auto-skill')) {
        const p = autoSkillPanel();
        p.onChange = () => this.render();
        return p.toggle(loadSave().hero);
      }
      // 轉生（2026-12-08）：按鈕 → 確認視窗 → 確定
      if (t.closest('.hub-rebirth')) { this.rebirthAsk = true; return this.render(); }
      if (t.closest('.rb-cancel') || t.classList.contains('rb-wrap')) { this.rebirthAsk = false; return this.render(); }
      if (t.closest('.rb-ok')) return this.confirmRebirth();
      // 測試用：直接調場外等級（不經過關卡）
      const tl = t.closest<HTMLElement>('[data-outer-test]');
      if (tl) {
        const hero = loadSave().hero;
        setOuterLevelTest(hero, getOuter(loadSave(), hero).lv + Number(tl.dataset.outerTest));
        this.rebirthMsg = '';
        return this.render();
      }
      if (t.closest('[data-step]:not([disabled])')) {
        this.step = (t.closest<HTMLElement>('[data-step]')!.dataset.step as 'hero' | 'map');
        return this.render();
      }
      const stage = t.closest<HTMLElement>('[data-stage]');
      if (stage) {
        this.stageId = stage.dataset.stage!;
        localStorage.setItem('gg-stage', this.stageId);
        return this.render();
      }
      const diff = t.closest<HTMLElement>('[data-diff]:not([disabled])');
      if (diff) {
        this.diff = diff.dataset.diff!;
        this.diffLv = Number(diff.dataset.lv) || 1;
        localStorage.setItem('gg-diff', `${this.diff}:${this.diffLv}`);
        return this.render();
      }
    });
    this.body.addEventListener('change', (e) => {
      const sel = (e.target as HTMLElement).closest<HTMLSelectElement>('.hub-race');
      if (!sel) return;
      this.race = sel.value as RaceId;
      // 換種族：自動選該族第一位英雄
      const first = PLAYABLE_HEROES.find((k) => HERO_RACE[k] === this.race);
      if (first && first !== loadSave().hero) this.pickHero(first);
      else this.render();
    });
    window.addEventListener('keydown', (e) => {
      if (!this.visible || (e.target as HTMLElement).closest('input, textarea')) return;
      // 設定頁：Esc 關閉（回到出征）；正在改鍵時 Esc 是取消改鍵
      if (this.page === 'settings') {
        if (e.key === 'Escape' && !this.settings?.busy) this.go('sortie');
        return;
      }
      if (this.page !== 'sortie') return;
      if (this.step === 'map') {
        if (e.key === 'Enter') this.tryStart();
        else if (e.key === 'Escape' || e.key === 'Backspace') { this.step = 'hero'; this.render(); }
        return;
      }
      const list = this.heroList();
      const cur = list.indexOf(loadSave().hero);
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const d = e.key === 'ArrowLeft' ? -1 : 1;
        this.pickHero(list[(cur + d + list.length) % list.length]);
      } else if (/^[1-9]$/.test(e.key) && list[Number(e.key) - 1]) this.pickHero(list[Number(e.key) - 1]);
      else if (e.key === 'Enter' && list.length) { this.step = 'map'; this.render(); }
    });
  }

  get visible(): boolean {
    return this.el.style.display !== 'none';
  }

  show(page: HubPage = this.page): void {
    this.el.style.display = '';
    this.step = 'hero';
    this.go(page);
  }

  hide(): void {
    this.el.style.display = 'none';
    autoSkillPanel().close();
  }

  go(page: HubPage): void {
    this.page = page;
    this.rebirthAsk = false;
    this.rebirthMsg = '';
    this.render();
  }

  /** 目前種族下拉選單篩出來的英雄 */
  private heroList(): HeroKind[] {
    const race = this.race ?? HERO_RACE[loadSave().hero];
    return PLAYABLE_HEROES.filter((k) => HERO_RACE[k] === race);
  }

  private get stage(): Stage {
    return STAGES.find((s) => s.id === this.stageId) ?? STAGES[0];
  }

  /** 這個地點能不能用目前的英雄出征；不行就回傳原因 */
  private stageBlock(st: Stage, hero: HeroKind): string {
    const cleared = loadSave().clearedChapters;
    if (!stageUnlocked(st, cleared)) return st.hub ? '六族全部通關後開放' : `通關第 ${st.chapter - 1} 章後開放`;
    if (st.hub) return '世界主城之後開放';
    if (!st.ready) return '關卡製作中';
    if (HERO_RACE[hero] !== st.race) return `這一章只能派${raceName(st.race)}英雄出征`;
    return '';
  }

  private tryStart(): void {
    if (this.step !== 'map') {
      this.step = 'map';
      return this.render();
    }
    if (!this.stageBlock(this.stage, loadSave().hero)) this.onStart();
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
        ${MENU_IMG.has(n.id)
          ? `<span class="hub-nav-icw"><span class="hub-nav-ic img" style="background-image:url(${MENU_ICON(n.id)})"></span>${n.locked ? `<i class="hub-nav-lock" style="background-image:url(${MENU_ICON('lock')})"></i>` : ''}</span>`
          : `<span class="hub-nav-ic">${n.icon}</span>`}<span>${n.label}${n.locked && !MENU_IMG.has(n.id) ? ` ${lockIcon()}` : ''}</span></button>`).join('');
    this.el.querySelector('.hub-page-title')!.textContent = item.label;
    const st = this.stage;
    this.el.querySelector('.hub-chapter')!.textContent = st.hub ? st.name : `第 ${st.chapter} 章・${raceName(st.race)}　${st.name}`;
    const hero = loadSave().hero;
    // 裝備頁用角色介面本身；其他頁換掉內容
    for (const c of Array.from(this.body.children)) if (c !== this.character.el) c.remove();
    if (this.page === 'equip' || this.page === 'storage') {
      this.character.open(hero, this.page);
      return;
    }
    this.character.el.style.display = 'none';
    if (this.page === 'settings' && this.settings) {
      const page = document.createElement('div');
      page.className = 'hub-page hub-settings';
      page.appendChild(this.settings.el);
      this.body.appendChild(page);
      this.settings.open();
      return;
    }
    if (this.page === 'talent') {
      this.body.appendChild(this.talent.el);
      this.talent.render();
      return;
    }
    const page = document.createElement('div');
    page.className = `hub-page hub-${this.page}`;
    page.innerHTML = this.pageHtml(this.page, hero);
    this.body.appendChild(page);
    startIdleAnims();
  }

  private pageHtml(p: HubPage, hero: HeroKind): string {
    switch (p) {
      case 'sortie': return this.step === 'map' ? this.mapHtml(hero) : this.sortieHtml(hero);
      case 'overview': return this.overviewHtml(hero);
      case 'guild': return `<div class="hub-empty"><div class="hub-empty-ic img" style="background-image:url(${MENU_ICON('guild')})"></div><b>集會所尚未開放</b>
        <p>六族全部通關後開放世界主城：和其他玩家交流、1～4 人連線組隊、角色配置。</p>
        <button type="button" class="hub-btn" data-go="sortie">回到出征</button></div>`;
      case 'codex': return `<div class="hub-empty"><div class="hub-empty-ic img" style="background-image:url(${MENU_ICON('codex')})"></div><b>圖鑑尚未開放</b><p>之後會收錄遇過的怪物、取得過的裝備。</p></div>`;
      default: return '';
    }
  }

  private cardsHtml(sel: HeroKind): string {
    const save = loadSave();
    const list = this.heroList();
    if (!list.length) return `<div class="hub-empty small"><b>${raceName(this.race!)}英雄製作中</b><p>完成後會出現在這裡。</p></div>`;
    return list.map((k, i) => `
      <button type="button" class="hub-card${k === sel ? ' on' : ''}" data-hero="${k}" title="${i + 1}">
        <span class="hub-badge">${outerBadge(save, k)}</span>
        <span class="hub-card-img" style="${spriteThumbCss(heroSkin(k, save.skins[k]).sprite)}"${idleAnimAttrs(heroSkin(k, save.skins[k]).sprite, i * 1.7)}></span>
        <span class="hub-card-name">${esc(heroName(save, k))}</span>
        <span class="hub-card-job">${HEROES[k].name}</span>
      </button>`).join('');
  }

  private sortieHtml(hero: HeroKind): string {
    const save = loadSave();
    const def = HEROES[hero];
    const outer = getOuter(save, hero);
    const st = computeStats(hero, getLoadout(save, hero).items, 1, outer.lv, getAttrs(save, hero).alloc);
    // 2026-12-08：最佳紀錄依難度分開記，顯示目前所選難度的
    const best = bestWaveAt(save, this.info.chapter, this.selectedTier());
    const cleared = save.clearedChapters.includes(this.info.chapter);
    const race = this.race ?? HERO_RACE[hero];
    const count = (r: RaceId) => PLAYABLE_HEROES.filter((k) => HERO_RACE[k] === r).length;
    return `
      <div class="hub-sortie-top">
        <label class="hub-race-wrap">種族
          <select class="hub-race">${RACES.map((r) => `<option value="${r.id}"${r.id === race ? ' selected' : ''}>${r.name}（${count(r.id) || '製作中'}）</option>`).join('')}</select>
        </label>
      </div>
      <div class="hub-cards">${this.cardsHtml(hero)}</div>${this.heroList().length ? `
      <div class="hub-sortie-row">
        <table class="hub-table">
          <tr><th>名稱</th><td class="hl">${esc(heroName(save, hero))}</td><th>攻擊力</th><td>${Math.round(st.atk)}</td></tr>
          <tr><th>職業</th><td>${def.name}<small>${def.title}</small></td><th>護甲</th><td>${+st.armor.toFixed(1)}</td></tr>
          <tr><th>場外等級</th><td>${outer.lv}<small>${getRebirths(save, hero) ? `轉生 ${getRebirths(save, hero)}` : ''}</small></td><th>生命上限</th><td>${Math.round(st.maxHp)}</td></tr>
          <tr><th>EXP</th><td>${outerBarHtml(outer)}</td><th>移動速度</th><td>${+st.speed.toFixed(1)}</td></tr>
          <tr><th>天賦點數</th><td>${talentPointsText(hero)}</td><th>暴擊率</th><td>${+((CRIT_CHANCE + st.critBonus) * 100).toFixed(1)}%</td></tr>
        </table>
        <div class="hub-sortie-side">
          <div class="hub-record">${cleared ? '<span class="hub-pill">★ 已通關</span>' : ''}<span class="hub-pill" title="目前選的難度：${diffLabel(this.selectedTier())}">最佳（${diffLabel(this.selectedTier())}）${best > 0 ? `第 ${best} 波` : '尚無'}</span></div>
          <div class="hub-gold"><span class="t-gold"><i></i>${fmtGold(save.gold)}</span></div>
          <button type="button" class="hub-start" data-step="map"${this.heroList().length ? '' : ' disabled'}>選擇關卡 ›</button>
        </div>
      </div>
      <div class="hub-hint">←／→ 或 1～${this.heroList().length}：選擇英雄　・　Enter：選擇關卡</div>` : ''}`;
  }

  /** 大陸地圖（程式畫的暫代底圖，之後換 GPT 地圖） */
  private mapHtml(hero: HeroKind): string {
    const save = loadSave();
    const st = this.stage;
    const block = this.stageBlock(st, hero);
    const best = bestWaveAt(save, st.chapter, this.selectedTier());
    const cleared = save.clearedChapters.includes(st.chapter);
    // 2026-12-07 美術提案題 3＝A：未解鎖的地點蓋一層淡霧，解鎖後散開
    const fog = STAGES.filter((s) => !stageUnlocked(s, save.clearedChapters))
      .map((s) => `<span class="hub-fog" style="left:${s.x}%;top:${s.y}%"></span>`).join('');
    const nodes = STAGES.map((s) => {
      const open = stageUnlocked(s, save.clearedChapters);
      const mine = !s.hub && HERO_RACE[hero] === s.race;
      return `<button type="button" class="hub-node${s.id === st.id ? ' on' : ''}${open ? '' : ' locked'}${mine && open && s.ready ? ' mine' : ''}${s.hub ? ' city' : ''}"
        data-stage="${s.id}" style="left:${s.x}%;top:${s.y}%">
        <span class="hub-node-ic"><i class="hub-node-badge" style="background-image:url(${MAP_BADGE(s.id)})"></i>${open ? '' : `<i class="hub-node-lock" style="background-image:url(${MENU_ICON('lock')})"></i>`}</span>
        <span class="hub-node-name">${s.hub ? '' : `第${s.chapter}章・`}${s.name}${save.clearedChapters.includes(s.chapter) ? ' ★' : ''}</span></button>`;
    }).join('');
    return `
      <div class="hub-sortie-top">
        <button type="button" class="hub-btn small" data-step="hero">‹ 換英雄</button>
      </div>
      <div class="hub-mapwrap">
        <div class="hub-map">
          ${fog}
          ${nodes}
        </div>
        <div class="hub-box hub-stage">
          <div class="hub-stage-title">${st.hub ? '' : `第 ${st.chapter} 章　`}${st.name}</div>
          <table class="hub-stage-info">
            <tr><th>種族</th><td>${st.hub ? '各族' : raceName(st.race)}</td></tr>
            <tr><th>場景</th><td>${st.scene}</td></tr>
            ${st.hub ? '' : `<tr><th>守護</th><td>${st.guardian}</td></tr><tr><th>進攻</th><td>${st.attackers}</td></tr>`}
            ${st.ready ? `<tr><th>紀錄</th><td>${cleared ? '★ 已通關　' : ''}${diffLabel(this.selectedTier())} 最佳 ${best > 0 ? `第 ${best} 波` : '尚無'}</td></tr>` : ''}
          </table>
          ${st.hub ? '' : `<div class="hub-box-title">難度</div>
          <div class="hub-diffs">${DIFFICULTIES.map((d) => {
            const on = d.id === this.diff;
            const lock = d.lockedNote ? ` disabled title="${d.lockedNote}"` : '';
            const cells = Array.from({ length: DIFF_LEVELS }, (_, i) => `<button type="button" class="hub-lv${on && i < this.diffLv ? ' fill' : ''}${on && i + 1 === this.diffLv ? ' cur' : ''}" data-diff="${d.id}" data-lv="${i + 1}"${lock} aria-label="${d.name} ${i + 1}" title="${diffFxTitle(diffTier(d.id as DiffId, i + 1))}${d.lockedNote ? `（${d.lockedNote}）` : ''}"></button>`).join('');
            return `<div class="hub-diff-row${on ? ' on' : ''}${d.lockedNote ? ' locked' : ''}"${d.lockedNote ? ` title="${d.lockedNote}"` : ''}>
              <span class="hub-diff">${d.name}${d.lockedNote ? ` ${lockIcon()}` : on ? ` <b>${this.diffLv}</b>` : ''}</span><span class="hub-lvs">${cells}</span></div>`;
          }).join('')}</div>
          ${diffFxHtml(this.selectedTier())}`}
          <div class="hub-stage-gold"><span class="t-gold"><i></i>${fmtGold(save.gold)}</span></div>
          ${block ? `<div class="hub-block">${block}</div>` : ''}
          <button type="button" class="hub-start"${block ? ' disabled' : ''}>開始守護</button>
        </div>
      </div>
      <div class="hub-hint">點地圖上的地點選擇關卡　・　Enter：開始守護　・　Esc：換英雄</div>`;
  }

  private overviewHtml(hero: HeroKind): string {
    const save = loadSave();
    const def = HEROES[hero];
    const lo = getLoadout(save, hero);
    const outer = getOuter(save, hero);
    const rb = getRebirths(save, hero);
    const st = computeStats(hero, lo.items, 1, outer.lv, getAttrs(save, hero).alloc);
    const holder = { extraSkillTags: { item: st.addTags, talent: {} } };
    const stat = (k: string, v: string) => `<div class="hub-stat"><span>${k}</span><b>${v}</b></div>`;
    const pct = (n: number) => `${+(n * 100).toFixed(1)}%`;
    return `
      <div class="hub-ov">
        <div class="hub-box hub-ov-left">
          <div class="hub-ov-img" style="${spriteThumbCss(heroSkin(hero, save.skins[hero]).sprite)}"${idleAnimAttrs(heroSkin(hero, save.skins[hero]).sprite)}></div>
          <div class="hub-ov-name">${esc(heroName(save, hero))}</div>
          <div class="hub-ov-job">${def.name}・${def.title}</div>
          <div class="hub-ov-lv">場外等級 <b>${outer.lv}</b><small> / ${OUTER_MAX_LEVEL}</small></div>
          ${outerBarHtml(outer)}
          <span class="hub-badge big">轉生 ${rb}</span>
          <button type="button" class="hub-btn small${outer.lv >= OUTER_MAX_LEVEL ? ' primary' : ''} hub-rebirth"${outer.lv >= OUTER_MAX_LEVEL ? '' : ` disabled title="場外 ${OUTER_MAX_LEVEL} 級才能轉生"`}>轉生</button>
          <div class="hub-ov-note">${outer.lv >= OUTER_MAX_LEVEL ? '已達 50 級，可以轉生' : `場外 ${OUTER_MAX_LEVEL} 級可轉生`}・進關卡時有場外等級的素質</div>
          ${this.rebirthMsg ? `<div class="hub-ov-note ok">${esc(this.rebirthMsg)}</div>` : ''}
          ${devTestHtml('overview', `<div class="hub-test" title="測試用：直接改場外等級，不用打關卡">場外等級
            <button type="button" data-outer-test="-10">−10</button><button type="button" data-outer-test="-1">−1</button>
            <button type="button" data-outer-test="1">＋1</button><button type="button" data-outer-test="10">＋10</button></div>`)}
        </div>
        <div class="hub-ov-mid">
          <div class="hub-box">
            <div class="hub-box-title">能力值 <small>含場外等級、裝備欄</small></div>
            <div class="hub-stats">
              ${stat('攻擊力', String(Math.round(st.atk)))}${stat('護甲', String(+st.armor.toFixed(1)))}
              ${stat('生命上限', String(Math.round(st.maxHp)))}${stat('生命恢復', `${+st.regen.toFixed(1)}/秒`)}
              ${stat('移動速度', String(+st.speed.toFixed(1)))}${stat('冷卻縮減', pct(st.cdr))}
              ${stat('暴擊率', pct(CRIT_CHANCE + st.critBonus))}${stat('傷害範圍', `×${+st.areaMult.toFixed(2)}`)}
            </div>
            <div class="hub-box-title hub-gap">屬性點 <small>轉生素質・到「裝備」頁分配</small></div>
            <div class="attr-pts">${attrPointsHtml(getAttrs(save, hero).alloc)}</div>
          </div>
          <div class="hub-box">
            <div class="hub-box-title">技能<button type="button" class="hub-btn small hub-auto-skill${loadAutoSkill(hero).on ? ' on' : ''}" title="升級拿到技能點時自動升級技能">${cmdIcon('auto_skill')}自動配點：${loadAutoSkill(hero).on ? '開' : '關'}</button></div>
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
            <div class="hub-box-title">天賦格 <small>${talentPointsText(hero)}</small><span class="hub-more">配點 ›</span></div>
            ${talentSlotsHtml(hero)}
          </div>
        </div>
      </div>
      <div class="hub-foot">
        <button type="button" class="hub-btn" data-go="talent">天賦</button>
        <button type="button" class="hub-btn" data-go="equip">裝備與倉庫</button>
        <span class="hub-foot-note">總覽只顯示；要修改請到天賦、裝備頁</span>
        <button type="button" class="hub-btn primary" data-go="sortie">出征</button>
      </div>
      ${this.rebirthAsk ? this.rebirthDialogHtml(save, hero) : ''}`;
  }

  /** 轉生確認視窗（2026-12-08）：列出轉生後會發生的事 */
  private rebirthDialogHtml(save: SaveData, hero: HeroKind): string {
    const info = rebirthPreview(save, hero);
    if (!info) return '';
    const n = info.rebirths;
    const items: string[] = [
      `場外等級回到 <b>1</b>，經驗歸 0（<b>不保留</b>等級帶來的起始素質）`,
      info.potion
        ? `獲得 <b>1 瓶素質藥水</b>：屬性點 +${info.attrPoints}（到「裝備」頁自選分配，分配後不能重置，只給這個角色）`
        : `素質藥水已全滿（每項 ${ATTR_MAX_EACH}、合計 ${ATTR_MAX_TOTAL}），這次不給藥水（其他獎勵之後開放）`,
      `永久天賦點數 +${REBIRTH_TALENT_POINTS}：轉生後可用 <b>${info.talentPointsAfter}</b> 點（上限 90）`,
      info.talentsReset
        ? `天賦 <b>全部退回</b>（5 組方案的配點都退回，副職專精天賦格保留），要重新配點`
        : `已畢業（第 ${TALENT_GRADUATE_REBIRTHS} 轉起）：天賦<b>不重置</b>`,
    ];
    const slotAt = TALENT_SLOT_UNLOCK_REBIRTHS.indexOf(n as 0 | 1 | 2 | 3);
    if (slotAt > 0) items.push(`解鎖副職專精天賦格第 <b>${slotAt + 1}</b> 格`);
    if (n === BREAKTHROUGH_REBIRTHS) items.push(`獲得「<b>突破</b>」：副職專精天賦的技能固定 10 級`);
    // 天賦全退會讓別的角色副職專精天賦失效：先列出來
    let warn = '';
    if (info.talentsReset) {
      const st = getTalents(save, hero);
      const list = respecConflicts(hero, st.presets[st.active].alloc, {}, save.talents);
      if (list.length) {
        warn = `<div class="rb-warn">⚠ 天賦退回後，下面角色放在副職專精天賦格的路線會失效：<br>${list.map((c) =>
          `・${esc(heroName(save, c.hero))}：第 ${c.slot + 1} 格`).join('<br>')}</div>`;
      }
    }
    return `<div class="rb-wrap"><div class="rb-box" role="dialog" aria-label="轉生確認">
      <div class="rb-title">${esc(heroName(save, hero))}：第 ${n} 次轉生</div>
      <ul class="rb-list">${items.map((x) => `<li>${x}</li>`).join('')}</ul>
      ${warn}
      <div class="rb-btns"><button type="button" class="hub-btn rb-cancel">取消</button>
        <button type="button" class="hub-btn primary rb-ok">確定轉生</button></div>
    </div></div>`;
  }

  private confirmRebirth(): void {
    const hero = loadSave().hero;
    const info = doRebirth(hero);
    this.rebirthAsk = false;
    this.rebirthMsg = info
      ? `轉生完成（第 ${info.rebirths} 次）${info.potion ? `・屬性點 +${info.attrPoints}` : ''}${info.talentsReset ? '・天賦已全部退回' : ''}`
      : '';
    this.render();
  }
}

/** 天賦點數：已用／可用（可用＝min(90, 場外等級＋5×轉生)，另含測試加點） */
function talentPointsText(hero: HeroKind): string {
  const save = loadSave();
  const st = getTalents(save, hero);
  return `已用 ${usedPoints(st.presets[st.active].alloc, hero)} / ${talentPoints(save, hero)} 點（上限 ${TALENT_POINT_CAP}）`;
}

/** 英雄卡角標：場外等級＋轉生 */
function outerBadge(save: SaveData, k: HeroKind): string {
  const rb = getRebirths(save, k);
  return `Lv ${getOuter(save, k).lv}${rb ? `・轉生 ${rb}` : ''}`;
}

/** 場外經驗條 */
function outerBarHtml(o: { lv: number; exp: number }): string {
  if (o.lv >= OUTER_MAX_LEVEL) return `<div class="hub-bar full" title="已達 ${OUTER_MAX_LEVEL} 級，可以轉生"><i style="width:100%"></i></div><small class="hub-exp">滿級・可轉生</small>`;
  const need = outerExpToNext(o.lv);
  return `<div class="hub-bar" title="場外經驗 ${fmtOuterExp(o.exp)} / ${need}"><i style="width:${Math.min(100, (o.exp / need) * 100).toFixed(1)}%"></i></div><small class="hub-exp">${fmtOuterExp(o.exp)} / ${need}</small>`;
}

/** 總覽頁的副職專精天賦格（讀使用中的方案；2026-12-07 改版：4 格都放副職已精通的路線，自己的路線有點就生效） */
function talentSlotsHtml(hero: HeroKind): string {
  if (!heroHasTalents(hero)) return '<div class="hub-ov-note">天賦設計中</div>';
  const save = loadSave();
  const st = getTalents(save, hero);
  const p = st.presets[st.active];
  const cells = borrowSlots(hero, save.talents, getRebirths(save, hero)).map((b, i) => {
    const label = `<small>副職專精天賦 ${i + 1}</small>`;
    if (b.locked) return `<span class="hub-talent">${label}${lockIcon()} ${b.locked}</span>`;
    if (!b.tree) return `<span class="hub-talent">${label}（空）</span>`;
    return `<span class="hub-talent${b.inactive ? '' : ' on'}">${label}<b>${b.tree.name}</b>${esc(heroName(save, b.tree.hero))}${b.inactive ? '・失效' : ''}</span>`;
  }).join('');
  return `<div class="hub-talents">${cells}</div><div class="hub-ov-note">天賦方案：${esc(presetName(p, st.active))}（自己的路線有點就生效）</div>`;
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** 難度格的滑鼠提示（2026-12-07）：「困難 3：敵人素質 ×2.2、英雄減益 −3%、獎勵 230%、掉寶率 +30%」 */
function diffFxTitle(tier: number): string {
  const f = diffSummary(tier);
  return `${diffLabel(tier)}：敵人素質 ${f.enemy}、英雄減益 ${f.debuff}、獎勵 ${f.reward}${f.lootQ !== '無' ? `、掉寶率 ${f.lootQ}` : ''}`;
}

/** 出征頁難度效果摘要（2026-12-07 使用者：難度三排下方顯示目前選擇難度的增益與減益，選不同格即時更新；
 *  減益（敵人變強、英雄減益、環境傷害）紅色、增益（獎勵、掉寶率、特殊材料）綠色） */
function diffFxHtml(tier: number): string {
  const f = diffSummary(tier);
  const d = diffEffects(tier);
  // 2026-12-07 使用者：沒有作用的項目整行不顯示；全部沒變化（普通 1）只留一句說明
  const row = (k: string, v: string, note: string, cls: string) => `<div class="hub-dfx-r ${cls}"><span class="k">${k}</span><b>${v}</b><small>${note}</small></div>`;
  const rows = [
    d.enemyMult > 1 ? row('敵人素質', f.enemy, '生命上限、攻擊、護甲、魔法防禦', 'bad') : '',
    d.heroDebuff > 0 ? row('英雄減益', f.debuff, '物理防禦、魔法防禦、閃避、異常抗性、移動速度', 'bad') : '',
    d.envDamage ? row('環境傷害', '有', `每 ${ENV_HAZARD.intervalMin}～${ENV_HAZARD.intervalMax} 秒、有預警，傷害 ${Math.round(ENV_HAZARD.baseDmg * d.enemyMult)}（無視防禦）`, 'bad') : '',
    d.expMult > 1 ? row('獎勵', f.reward, 'EXP／金幣／掉落數量', 'good') : '',
    d.lootQualityBonus > 0 ? row('掉寶率', f.lootQ, '高品質裝備出現機率', 'good') : '',
    d.specialMaterials ? row('特殊材料', '掉落', '強化、合成用（未開放）', 'good') : '',
  ].filter(Boolean);
  return `<div class="hub-dfx">
    <div class="hub-dfx-t">${diffLabel(tier)}${rows.length ? ' 的效果' : '：基本難度，沒有額外效果'}</div>
    ${rows.join('')}
  </div>`;
}
