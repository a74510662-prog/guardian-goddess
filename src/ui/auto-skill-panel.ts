// 自動配點設定視窗（2026-12-08 使用者要求）：關卡內（配點按鈕右上角的「自動」小鈕／配點提示）、
// 關卡外（總覽頁的技能框）都打開同一個視窗。設定依英雄分開存在存檔 autoSkill（2026-12-08 使用者：跟著角色走；
// 舊版的 localStorage gg-auto-skill-<英雄> 第一次讀取時搬進存檔），下一場沿用。
// 挑技能的規則在規則層 core/systems/auto-skill.ts；這裡只負責存取設定與畫面。
import '../auto-skill.css';
import { HERO_SKILLS } from '../core/data/heroes';
import { autoTarget, normalizeAutoSkill, type AutoSkillConfig } from '../core/systems/auto-skill';
import type { Hero, HeroKind } from '../core/types';
import { SKILLS } from './hero-skills';
import { loadSave, writeSave } from '../save/storage';
import { cmdIcon } from './ui-icons';

/** 舊版存放位置（2026-12-08 前） */
const oldKey = (kind: HeroKind) => `gg-auto-skill-${kind}`;
const cache = new Map<HeroKind, AutoSkillConfig>();

/** 讀某位英雄的自動配點設定（每個 tick 都會查，所以記在記憶體裡） */
export function loadAutoSkill(kind: HeroKind): AutoSkillConfig {
  let c = cache.get(kind);
  if (!c) {
    const save = loadSave();
    const saved = save.autoSkill[kind];
    if (saved) c = normalizeAutoSkill(kind, saved);
    else {
      // 舊設定搬家：localStorage → 存檔；寫進存檔成功才刪舊鍵
      let raw: unknown = null;
      try { raw = JSON.parse(localStorage.getItem(oldKey(kind)) ?? 'null'); } catch { raw = null; }
      c = normalizeAutoSkill(kind, raw);
      if (raw !== null) {
        save.autoSkill[kind] = c;
        if (writeSave(save)) try { localStorage.removeItem(oldKey(kind)); } catch { /* 刪不掉就算了 */ }
      }
    }
    cache.set(kind, c);
  }
  return c;
}

export function saveAutoSkill(kind: HeroKind, cfg: AutoSkillConfig): void {
  const c = normalizeAutoSkill(kind, cfg);
  cache.set(kind, c);
  const save = loadSave();
  save.autoSkill[kind] = c;
  if (writeSave(save)) try { localStorage.removeItem(oldKey(kind)); } catch { /* 刪不掉就算了 */ }
}

const SLOT_NAME = ['技能 1', '技能 2', '技能 3', '絕招'];

export class AutoSkillPanel {
  readonly el: HTMLDivElement;
  private kind: HeroKind | null = null;
  private getHero: () => Hero | undefined = () => undefined;
  private timer = 0;
  /** 設定改了（關卡內用來立刻補點、更新配點按鈕） */
  onChange: (kind: HeroKind) => void = () => {};

  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'as-pop';
    document.body.appendChild(this.el);
    this.el.addEventListener('click', (e) => this.onClick(e));
    this.el.addEventListener('change', (e) => this.onSelect(e));
    // 視窗裡的按鍵不要傳到遊戲（避免打字時觸發快捷鍵）
    this.el.addEventListener('keydown', (e) => e.stopPropagation());
  }

  get isOpen(): boolean {
    return this.el.classList.contains('open');
  }

  /** 打開某位英雄的設定；getHero 有給（關卡內）時顯示目前技能等級 */
  open(kind: HeroKind, getHero?: () => Hero | undefined, inGame = false): void {
    this.kind = kind;
    this.getHero = getHero ?? (() => undefined);
    this.el.classList.add('open');
    this.el.classList.toggle('in-game', inGame);
    this.render();
    window.clearInterval(this.timer);
    // 關卡內每 0.5 秒刷新「目前等級」
    if (getHero) this.timer = window.setInterval(() => this.refreshLevels(), 500);
  }

  close(): void {
    this.el.classList.remove('open');
    window.clearInterval(this.timer);
    this.timer = 0;
  }

  toggle(kind: HeroKind, getHero?: () => Hero | undefined, inGame = false): void {
    if (this.isOpen) this.close();
    else this.open(kind, getHero, inGame);
  }

  private update(fn: (c: AutoSkillConfig) => void): void {
    if (!this.kind) return;
    const c = structuredClone(loadAutoSkill(this.kind));
    fn(c);
    saveAutoSkill(this.kind, c);
    this.render();
    this.onChange(this.kind);
  }

  private onClick(e: MouseEvent): void {
    const t = e.target as HTMLElement;
    if (!this.kind) return;
    const kind = this.kind;
    if (t.closest('.as-close')) return this.close();
    if (t.closest('.as-switch')) return this.update((c) => { c.on = !c.on; });
    const mode = t.closest<HTMLElement>('[data-mode]');
    if (mode) return this.update((c) => { c.mode = mode.dataset.mode === 'priority' ? 'priority' : 'even'; });
    const step = t.closest<HTMLElement>('[data-step]');
    if (step) {
      const key = step.dataset.key!;
      const def = HERO_SKILLS[kind].find((d) => d.key === key);
      if (!def) return;
      return this.update((c) => {
        const v = autoTarget(c, def) + Number(step.dataset.step);
        c.targets[key] = Math.max(0, Math.min(def.maxLevel, v));
      });
    }
    if (t.closest('.as-allmax')) return this.update((c) => { c.targets = {}; });
    if (t.closest('.as-reset-order')) return this.update((c) => { c.order = HERO_SKILLS[kind].map((d) => d.key); });
  }

  /** 優先度下拉：選了某個順位，就跟原本在那個順位的技能互換 */
  private onSelect(e: Event): void {
    const sel = e.target as HTMLSelectElement;
    const key = sel.dataset.order;
    if (!key) return;
    const to = Number(sel.value) - 1;
    this.update((c) => {
      const from = c.order.indexOf(key);
      if (from < 0 || to < 0 || to >= c.order.length) return;
      [c.order[from], c.order[to]] = [c.order[to], c.order[from]];
    });
  }

  private render(): void {
    if (!this.kind) return;
    const kind = this.kind;
    const c = loadAutoSkill(kind);
    const hero = this.getHero();
    const defs = HERO_SKILLS[kind];
    const names = SKILLS[kind];
    const rows = defs.map((d, i) => {
      const info = names.find((s) => s.key === d.key);
      const tgt = autoTarget(c, d);
      const rank = c.order.indexOf(d.key) + 1;
      const lv = hero ? hero.skillLevels[d.key] ?? 0 : null;
      return `
        <div class="as-row" style="order:${c.mode === 'priority' ? rank : i + 1}">
          <span class="as-ic" style="background-image:url(${info?.icon ?? ''})"></span>
          <span class="as-name"><small>${SLOT_NAME[i] ?? ''}</small>${info?.name ?? d.key}${d.unlockLevel ? `<small>角色 ${d.unlockLevel} 的倍數級才能點</small>` : ''}</span>
          ${lv === null ? '' : `<span class="as-now" data-now="${d.key}">目前 ${lv}</span>`}
          <span class="as-step">
            <button type="button" data-step="-1" data-key="${d.key}"${tgt <= 0 ? ' disabled' : ''}>−</button>
            <b class="${tgt === 0 ? 'as-zero' : ''}">${tgt === 0 ? '不點' : `${tgt}<small>/${d.maxLevel}</small>`}</b>
            <button type="button" data-step="1" data-key="${d.key}"${tgt >= d.maxLevel ? ' disabled' : ''}>＋</button>
          </span>
          ${c.mode === 'priority' ? `<select class="as-rank" data-order="${d.key}" aria-label="優先順位">${defs.map((_, j) =>
            `<option value="${j + 1}"${j + 1 === rank ? ' selected' : ''}>第 ${j + 1}</option>`).join('')}</select>` : ''}
        </div>`;
    }).join('');
    this.el.innerHTML = `
      <div class="as-head">${cmdIcon('auto_skill')}<b>自動配點</b><small>${hero ? '升級拿到技能點時自動升級技能' : '設定會帶進關卡，每位英雄分開存'}</small>
        <button type="button" class="as-close" aria-label="關閉">×</button></div>
      <button type="button" class="as-switch${c.on ? ' on' : ''}"><span class="as-knob"></span>${c.on ? '自動配點：開' : '自動配點：關'}</button>
      <div class="as-modes">
        <button type="button" data-mode="even" class="${c.mode === 'even' ? 'sel' : ''}">平均分配<small>輪流加，等級低的先點</small></button>
        <button type="button" data-mode="priority" class="${c.mode === 'priority' ? 'sel' : ''}">優先度<small>第 1 順位點到目標再點第 2</small></button>
      </div>
      <div class="as-cols"><span>技能</span><span>目標等級</span>${c.mode === 'priority' ? '<span>順位</span>' : ''}</div>
      <div class="as-rows">${rows}</div>
      <div class="as-foot">
        <button type="button" class="as-allmax">目標全部設上限</button>
        ${c.mode === 'priority' ? '<button type="button" class="as-reset-order">順位照技能欄</button>' : ''}
      </div>
      <div class="as-note">學不了的技能（角色等級不夠、絕招還沒開放、已到目標）會先跳過，點數留著，之後能學時自動補上。一場最多 36 點，三個技能點不滿要取捨。手動配點（K）照樣可以用。</div>`;
  }

  private refreshLevels(): void {
    const hero = this.getHero();
    if (!hero) return;
    this.el.querySelectorAll<HTMLElement>('[data-now]').forEach((el) => {
      const txt = `目前 ${hero.skillLevels[el.dataset.now!] ?? 0}`;
      if (el.textContent !== txt) el.textContent = txt;
    });
  }
}

/** 全遊戲共用一個視窗 */
let shared: AutoSkillPanel | null = null;
export function autoSkillPanel(): AutoSkillPanel {
  shared ??= new AutoSkillPanel();
  return shared;
}
