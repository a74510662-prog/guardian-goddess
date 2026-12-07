// 主選單「天賦」頁（2026-12-07 第一版）：選角色 → 6 條路線分頁 → 3×4 天賦樹；天賦格 4 格、5 組方案、測試用點數按鈕。
// 天賦效果還沒接進戰鬥（下一階段）。規格：開發指令七之四「天賦」。
import { HEROES, PLAYABLE_HEROES } from '../core/data/heroes';
import type { HeroKind } from '../core/types';
import {
  ROUTE_SLOT_NAMES, TALENT_POINT_CAP, TALENT_ROW_GATES, TALENT_SLOT_KINDS, TALENT_SLOT_LOCKED, TALENT_SLOT_NAMES,
  TALENT_TREE_BY_ID, heroTrees, treeMaxPoints, type TalentNode, type TalentRouteSlot, type TalentTree,
} from '../core/data/talents';
import {
  canAddPoint, canEquip, canRemovePoint, firstFreeSlot, isMastered, masteryAt, nodeLevel, nodeLockReason, pointsAboveRow, presetName,
  respecConflicts, routePoints, usedPoints, withLevel, type HeroTalentState, type TalentAlloc,
} from '../core/systems/talents';
import { heroSkin, spriteThumbCss } from '../assets/manifest';
import { cleanName, getTalents, heroName, loadSave, writeSave } from '../save/storage';
import { SKILLS } from './hero-skills';

// ---------- 暫定做法（主 Claude 2026-12-07 暫定，使用者還沒最終決定；要改就改這裡） ----------
/** 觸控：長按節點多久打開說明框（說明框裡有＋／−，取代右鍵退點） */
const TOUCH_LONG_PRESS_MS = 450;
/** 觸控：短按節點直接加 1 點（false＝短按只看說明） */
const TOUCH_TAP_ADDS = true;
/** 測試用點數按鈕（場外等級做好後拿掉） */
const TEST_POINT_STEP = 10;
/** 共用路線的程式替代圖示（批次019 GPT 圖交來前） */
const COMMON_ICON: Partial<Record<HeroKind, string>> = { fireMage: '📘', knightLeon: '🛡️', archer: '🧭' };

/**
 * 節點圖示：有 GPT 圖（node.icon）就用圖，沒有就用程式替代（名稱前兩個字，底色依路線）。
 * 批次019 天賦節點圖示交來後，在 talents.ts 的節點加 icon 網址即可，這裡不用改。
 */
function nodeIconHtml(node: TalentNode): string {
  if (node.icon) return `<span class="tl-ic img" style="background-image:url(${node.icon})"></span>`;
  return `<span class="tl-ic">${esc(Array.from(node.name).slice(0, 2).join(''))}</span>`;
}

export class TalentPage {
  readonly el: HTMLDivElement;
  private hero: HeroKind | null = null;
  private route: TalentRouteSlot = 'basic';
  /** 說明框顯示的節點（滑鼠移上去或點過的） */
  private focus: string | null = null;
  private renaming = false;
  private confirmReset = false;
  private msg = '';
  /** 觸控長按 */
  private press: { id: number; x: number; y: number; timer: number; node: string } | null = null;
  private suppressClick = false;
  private lastPointer = 'mouse';
  private popNode: string | null = null;

  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'hub-page hub-talent-page';
    this.el.addEventListener('click', (e) => this.onClick(e));
    this.el.addEventListener('contextmenu', (e) => this.onContext(e));
    this.el.addEventListener('mouseover', (e) => {
      const n = (e.target as HTMLElement).closest<HTMLElement>('[data-node]');
      if (n && n.dataset.node !== this.focus && this.lastPointer === 'mouse') {
        this.focus = n.dataset.node!;
        this.renderDetail();
      }
    });
    this.el.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    this.el.addEventListener('pointermove', (e) => {
      if (this.press && e.pointerId === this.press.id && Math.hypot(e.clientX - this.press.x, e.clientY - this.press.y) > 10) this.cancelPress();
    });
    this.el.addEventListener('pointerup', () => this.cancelPress());
    this.el.addEventListener('pointercancel', () => this.cancelPress());
    this.el.addEventListener('keydown', (e) => {
      const inp = (e.target as HTMLElement).closest<HTMLInputElement>('.tl-rename');
      if (!inp) return;
      if (e.key === 'Enter') this.commitRename(inp.value);
      else if (e.key === 'Escape') { this.renaming = false; this.render(); }
    });
    this.el.addEventListener('focusout', (e) => {
      const inp = (e.target as HTMLElement).closest<HTMLInputElement>('.tl-rename');
      if (inp && this.renaming) this.commitRename(inp.value);
    });
  }

  // ---------- 存檔讀寫 ----------
  private get heroKind(): HeroKind {
    return this.hero ?? loadSave().hero;
  }

  /** 讀出這個角色的天賦狀態，改完自動寫回 */
  private edit(fn: (st: HeroTalentState) => void): void {
    const save = loadSave();
    fn(getTalents(save, this.heroKind));
    writeSave(save);
  }

  private state(): HeroTalentState {
    return getTalents(loadSave(), this.heroKind);
  }

  private trees(): TalentTree[] {
    return heroTrees(this.heroKind);
  }

  private tree(): TalentTree | undefined {
    return this.trees().find((t) => t.slot === this.route);
  }

  private findNode(id: string | null): { tree: TalentTree; node: TalentNode } | null {
    if (!id) return null;
    const [tid, nid] = id.split('|');
    const tree = TALENT_TREE_BY_ID[tid];
    const node = tree?.nodes.find((n) => n.id === nid);
    return tree && node ? { tree, node } : null;
  }

  /**
   * 洗點提醒（開發指令七之四）：會讓別的角色借用中的精通路線失效時，先列出角色請玩家確認。
   * 副職借用這一版還沒開放，respecConflicts 一律回傳空陣列＝直接通過。
   */
  private confirmRespec(before: TalentAlloc, after: TalentAlloc): boolean {
    const list = respecConflicts(this.heroKind, before, after, loadSave().talents);
    if (!list.length) return true;
    const names = [...new Set(list.map((c) => heroName(loadSave(), c.hero)))].join('、');
    return window.confirm(`這次洗點會讓 ${names} 借用中的精通路線失效，確定要洗點嗎？`);
  }

  // ---------- 操作 ----------
  private addPoint(id: string): void {
    const f = this.findNode(id);
    if (!f) return;
    const st = this.state();
    const p = st.presets[st.active];
    const why = canAddPoint(p.alloc, this.heroKind, st.points, f.tree, f.node);
    if (why) { this.msg = why; return this.render(); }
    this.edit((s) => {
      const pr = s.presets[s.active];
      pr.alloc = withLevel(pr.alloc, f.tree, f.node.id, nodeLevel(pr.alloc, f.tree, f.node.id) + 1);
    });
    this.msg = '';
    this.render();
  }

  private removePoint(id: string): void {
    const f = this.findNode(id);
    if (!f) return;
    const st = this.state();
    const p = st.presets[st.active];
    const why = canRemovePoint(p.alloc, f.tree, f.node);
    if (why) { this.msg = why; return this.render(); }
    const after = withLevel(p.alloc, f.tree, f.node.id, nodeLevel(p.alloc, f.tree, f.node.id) - 1);
    if (!this.confirmRespec(p.alloc, after)) return;
    this.edit((s) => { s.presets[s.active].alloc = after; });
    this.msg = '';
    this.render();
  }

  private resetAll(): void {
    const st = this.state();
    if (!this.confirmRespec(st.presets[st.active].alloc, {})) return;
    this.edit((s) => { s.presets[s.active].alloc = {}; });
    this.confirmReset = false;
    this.msg = '已全部重置（這組方案）';
    this.render();
  }

  private switchPreset(i: number): void {
    const st = this.state();
    if (i === st.active) return;
    if (!this.confirmRespec(st.presets[st.active].alloc, st.presets[i].alloc)) return;
    this.edit((s) => { s.active = i; });
    this.renaming = false;
    this.confirmReset = false;
    this.msg = '';
    this.render();
  }

  private commitRename(v: string): void {
    this.renaming = false;
    this.edit((s) => { s.presets[s.active].name = cleanName(v); });
    this.render();
  }

  private equip(slot: number): void {
    const tree = this.tree();
    if (!tree) return;
    const st = this.state();
    const p = st.presets[st.active];
    const why = canEquip(p, this.heroKind, slot, tree);
    if (why) { this.msg = why; return this.render(); }
    this.edit((s) => { s.presets[s.active].slots[slot] = tree.id; });
    this.msg = '';
    this.render();
  }

  private unequip(slot: number): void {
    this.edit((s) => { s.presets[s.active].slots[slot] = null; });
    this.render();
  }

  // ---------- 事件 ----------
  private onClick(e: MouseEvent): void {
    const t = e.target as HTMLElement;
    if (this.suppressClick) { this.suppressClick = false; return; }
    const d = (sel: string) => t.closest<HTMLElement>(sel);
    let b: HTMLElement | null;
    if ((b = d('[data-tl-hero]'))) {
      this.hero = b.dataset.tlHero as HeroKind;
      this.focus = null; this.msg = ''; this.renaming = false; this.confirmReset = false; this.popNode = null;
      return this.render();
    }
    if ((b = d('[data-route]'))) {
      this.route = b.dataset.route as TalentRouteSlot;
      this.focus = null; this.msg = ''; this.popNode = null;
      return this.render();
    }
    if ((b = d('[data-preset]'))) return this.switchPreset(Number(b.dataset.preset));
    if (d('.tl-rename-btn')) { this.renaming = true; this.render(); this.el.querySelector<HTMLInputElement>('.tl-rename')?.focus(); return; }
    if ((b = d('[data-plus]'))) return this.addPoint(b.dataset.plus!);
    if ((b = d('[data-minus]'))) return this.removePoint(b.dataset.minus!);
    // 浮動說明框：按 ✕ 或點框外的暗底關閉
    if (d('.tl-pop-close') || t.classList.contains('tl-pop-wrap')) { this.popNode = null; return this.render(); }
    if ((b = d('[data-node]'))) {
      this.focus = b.dataset.node!;
      if (this.lastPointer !== 'mouse' && !TOUCH_TAP_ADDS) return this.render();
      return this.addPoint(b.dataset.node!);
    }
    if ((b = d('[data-unequip]'))) return this.unequip(Number(b.dataset.unequip));
    if ((b = d('[data-slot]'))) {
      const i = Number(b.dataset.slot);
      const st = this.state();
      const p = st.presets[st.active];
      const cur = p.slots[i];
      const tree = this.tree();
      // 目前看的路線戴得進這格 → 戴上（有東西就替換）；戴不進、格子裡有自己的路線 → 切到那條路線
      if (tree && cur !== tree.id && !canEquip(p, this.heroKind, i, tree)) return this.equip(i);
      const ct = cur ? TALENT_TREE_BY_ID[cur] : null;
      if (ct && ct.hero === this.heroKind) { this.route = ct.slot; this.focus = null; this.msg = ''; return this.render(); }
      return this.equip(i);
    }
    if (d('.tl-equip')) {
      const tree = this.tree();
      if (!tree) return;
      const st = this.state();
      const p = st.presets[st.active];
      const at = p.slots.indexOf(tree.id);
      if (at >= 0) return this.unequip(at);
      const free = firstFreeSlot(p, this.heroKind, tree);
      if (free < 0) { this.msg = '能戴的天賦格都滿了：點天賦格可以替換'; return this.render(); }
      return this.equip(free);
    }
    if (d('.tl-reset')) {
      if (!this.confirmReset) { this.confirmReset = true; return this.render(); }
      return this.resetAll();
    }
    if (d('.tl-test-add')) {
      this.edit((s) => { s.points = Math.min(TALENT_POINT_CAP, s.points + TEST_POINT_STEP); });
      return this.render();
    }
    if (d('.tl-test-zero')) {
      // 可用點數歸零：已點的也全部退掉（5 組方案都退），否則會超過可用點數
      this.edit((s) => { s.points = 0; for (const p of s.presets) p.alloc = {}; });
      this.msg = '測試：點數歸零，5 組方案的配點都已退回';
      return this.render();
    }
    if (this.confirmReset && !d('.tl-reset')) { this.confirmReset = false; this.render(); }
  }

  private onContext(e: MouseEvent): void {
    const n = (e.target as HTMLElement).closest<HTMLElement>('[data-node]');
    if (!n) return;
    e.preventDefault();
    // 觸控長按在部分瀏覽器會觸發 contextmenu：觸控不用右鍵退點（改用說明框的－）
    if (this.lastPointer !== 'mouse') return;
    this.focus = n.dataset.node!;
    this.removePoint(n.dataset.node!);
  }

  private onPointerDown(e: PointerEvent): void {
    this.lastPointer = e.pointerType;
    // 新的一次按壓：清掉上一次長按留下的「吞掉 click」旗標（長按放開後不一定會有 click）
    this.suppressClick = false;
    if (e.pointerType === 'mouse') return;
    const n = (e.target as HTMLElement).closest<HTMLElement>('[data-node]');
    if (!n) return;
    this.cancelPress();
    const node = n.dataset.node!;
    const timer = window.setTimeout(() => {
      this.press = null;
      this.suppressClick = true;
      this.focus = node;
      this.popNode = node;
      this.render();
    }, TOUCH_LONG_PRESS_MS);
    this.press = { id: e.pointerId, x: e.clientX, y: e.clientY, timer, node };
  }

  private cancelPress(): void {
    if (this.press) window.clearTimeout(this.press.timer);
    this.press = null;
  }

  // ---------- 畫面 ----------
  render(): void {
    const save = loadSave();
    const hero = this.heroKind;
    const trees = this.trees();
    const chips = PLAYABLE_HEROES.map((k) => {
      const has = heroTrees(k).length > 0;
      return `<button type="button" class="tl-chip${k === hero ? ' on' : ''}" data-tl-hero="${k}">
        <span class="tl-chip-img" style="${spriteThumbCss(heroSkin(k, save.skins[k]).sprite)}"></span>
        <span><b>${esc(heroName(save, k))}</b><small>${has ? HEROES[k].name : '天賦設計中'}</small></span></button>`;
    }).join('');
    if (!trees.length) {
      this.el.innerHTML = `<div class="tl-top"><div class="tl-chips">${chips}</div></div>
        <div class="hub-empty"><div class="hub-empty-ic">✨</div><b>${HEROES[hero].name}：天賦設計中</b>
        <p>6 條路線（普攻、技能 1～3、絕招、共用）設計好後會出現在這裡。</p></div>`;
      return;
    }
    if (!trees.some((t) => t.slot === this.route)) this.route = trees[0].slot;
    const st = getTalents(save, hero);
    const p = st.presets[st.active];
    const used = usedPoints(p.alloc, hero);
    const tree = this.tree()!;
    const presets = st.presets.map((pr, i) => i === st.active && this.renaming
      ? `<input class="tl-rename" maxlength="8" value="${esc(pr.name)}" placeholder="方案 ${i + 1}">`
      : `<button type="button" class="tl-preset${i === st.active ? ' on' : ''}" data-preset="${i}">${esc(presetName(pr, i))}</button>`).join('');

    this.el.innerHTML = `
      <div class="tl-top">
        <div class="tl-chips">${chips}</div>
        <div class="tl-presets"><span class="tl-label">天賦方案</span>${presets}
          <button type="button" class="tl-rename-btn" title="改這組方案的名稱">✎</button></div>
      </div>
      <div class="tl-main">
        <div class="tl-left">
          <div class="tl-routes">${trees.map((t) => this.routeTabHtml(t, p.alloc, p.slots)).join('')}</div>
          ${this.treeHtml(tree, p.alloc, st.points, p.slots)}
        </div>
        <div class="tl-right">
          <div class="hub-box tl-points">
            <div class="hub-box-title">天賦點數 <small>上限 ${TALENT_POINT_CAP}</small></div>
            <div class="tl-pts"><span>已用 <b>${used}</b></span><span>可用 <b>${st.points - used}</b></span><span>總共 <b>${st.points}</b></span></div>
            <div class="hub-bar"><i style="width:${st.points ? (used / st.points) * 100 : 0}%"></i></div>
            <button type="button" class="hub-btn small tl-reset${this.confirmReset ? ' confirm' : ''}">${this.confirmReset ? '確定全部重置？' : '全部重置'}</button>
            <div class="tl-test" title="場外等級還沒做，先用這兩個按鈕測試"><span>測試用點數</span>
              <button type="button" class="tl-test-add"${st.points >= TALENT_POINT_CAP ? ' disabled' : ''}>＋${TEST_POINT_STEP} 點</button>
              <button type="button" class="tl-test-zero">歸零</button></div>
          </div>
          <div class="hub-box">
            <div class="hub-box-title">天賦格 <small>戴上才生效</small></div>
            <div class="tl-slots">${p.slots.map((s, i) => this.slotHtml(i, s, tree)).join('')}</div>
          </div>
          <div class="hub-box tl-detail"></div>
        </div>
      </div>
      ${this.msg ? `<div class="tl-msg">${esc(this.msg)}</div>` : ''}
      <div class="hub-hint">左鍵加點・右鍵退一點・觸控：點一下加點、長按看說明（說明框可＋／−）　｜　天賦效果下一階段才接進戰鬥</div>
      ${this.popHtml()}`;
    this.renderDetail();
  }

  private routeTabHtml(t: TalentTree, alloc: TalentAlloc, slots: (string | null)[]): string {
    const pts = routePoints(alloc, t);
    const need = masteryAt(t);
    const icon = t.slot === 'common'
      ? `<span class="tl-route-ic emo">${COMMON_ICON[t.hero] ?? '✦'}</span>`
      : `<span class="tl-route-ic" style="background-image:url(${SKILLS[t.hero].find((s) => s.key === t.skill)?.icon ?? ''})"></span>`;
    return `<button type="button" class="tl-route tl-c-${t.slot}${t.slot === this.route ? ' on' : ''}" data-route="${t.slot}" title="${ROUTE_SLOT_NAMES[t.slot]}：${t.name}">
      ${icon}<span class="tl-route-txt"><small>${ROUTE_SLOT_NAMES[t.slot]}${slots.includes(t.id) ? '・已戴' : ''}</small><b${t.name.length >= 5 ? ' class="long"' : ''}>${t.name}</b>
      <em>${pts} 點${need === null ? '' : isMastered(alloc, t) ? '・<i class="tl-mastered">★精通</i>' : `／精通 ${need}`}</em></span></button>`;
  }

  private treeHtml(tree: TalentTree, alloc: TalentAlloc, points: number, slots: (string | null)[]): string {
    const hero = this.heroKind;
    const pts = routePoints(alloc, tree);
    const need = masteryAt(tree);
    const at = slots.indexOf(tree.id);
    const mastery = need === null ? '<span class="tl-tag">不能精通</span>'
      : isMastered(alloc, tree) ? `<span class="tl-tag ok">★ 已精通（${need} 點）</span>`
        : `<span class="tl-tag">精通 ${pts} / ${need}</span>`;
    // 前置連線
    const lines = tree.nodes.filter((n) => n.req).map((n) => {
      const pre = tree.nodes.find((x) => x.id === n.req)!;
      const on = nodeLevel(alloc, tree, pre.id) >= pre.max;
      return `<line class="${on ? 'on' : ''}" x1="${pre.col + 0.5}" y1="${pre.row + 0.5}" x2="${n.col + 0.5}" y2="${n.row + 0.5}" />`;
    }).join('');
    const gates = TALENT_ROW_GATES.map((g, r) => {
      const ok = pointsAboveRow(alloc, tree, r) >= g;
      return `<div class="tl-gate${ok ? ' ok' : ''}">${r === 0 ? '第 1 排' : `第 ${r + 1} 排<small>${ok ? '✓' : '🔒'} ${g} 點</small>`}</div>`;
    }).join('');
    const nodes = tree.nodes.map((n) => {
      const lv = nodeLevel(alloc, tree, n.id);
      const lock = nodeLockReason(alloc, tree, n);
      const addable = !canAddPoint(alloc, hero, points, tree, n);
      const cls = lv >= n.max ? 'max' : lock ? 'locked' : addable ? 'can' : lv > 0 ? 'some' : 'idle';
      const id = `${tree.id}|${n.id}`;
      return `<button type="button" class="tl-node ${cls}${n.ultimate ? ' ult' : ''}${this.focus === id ? ' focus' : ''}" data-node="${id}"
        style="grid-column:${n.col + 1};grid-row:${n.row + 1}" aria-label="${esc(n.name)} ${lv}/${n.max}">
        ${nodeIconHtml(n)}<span class="tl-lv">${lv}/${n.max}</span><span class="tl-name">${esc(n.name)}</span></button>`;
    }).join('');
    return `
      <div class="hub-box tl-tree-box tl-c-${tree.slot}">
        <div class="tl-tree-head">
          <b>${ROUTE_SLOT_NAMES[tree.slot]}・${tree.name}</b>
          <span class="tl-tag">投入 ${pts} 點（全滿 ${treeMaxPoints(tree)}）</span>${mastery}
          <button type="button" class="hub-btn small tl-equip">${at >= 0 ? `卸下（${TALENT_SLOT_NAMES[TALENT_SLOT_KINDS[at]]}格）` : '戴到天賦格'}</button>
        </div>
        <div class="tl-tree">
          <div class="tl-gates">${gates}</div>
          <div class="tl-grid">
            <svg class="tl-lines" viewBox="0 0 3 4" preserveAspectRatio="none">${lines}</svg>
            ${nodes}
          </div>
        </div>
      </div>`;
  }

  private slotHtml(i: number, cur: string | null, viewing: TalentTree): string {
    const kind = TALENT_SLOT_KINDS[i];
    const lockNote = TALENT_SLOT_LOCKED[kind];
    const st = this.state();
    const p = st.presets[st.active];
    if (lockNote) {
      return `<div class="tl-slot locked"><small>${TALENT_SLOT_NAMES[kind]}</small><span>🔒 ${lockNote}</span></div>`;
    }
    const t = cur ? TALENT_TREE_BY_ID[cur] : null;
    const fits = !canEquip(p, this.heroKind, i, viewing) && cur !== viewing.id;
    if (!t) {
      return `<button type="button" class="tl-slot empty${fits ? ' fits' : ''}" data-slot="${i}" title="${fits ? `把「${viewing.name}」戴到這格` : ''}">
        <small>${TALENT_SLOT_NAMES[kind]}</small><span>${fits ? `＋ 戴上 ${esc(viewing.name)}` : '（空）'}</span></button>`;
    }
    const pts = routePoints(p.alloc, t);
    return `<div class="tl-slot full tl-c-${t.slot}${fits ? ' fits' : ''}">
      <button type="button" class="tl-slot-main" data-slot="${i}" title="${fits ? `點一下換成「${viewing.name}」` : '切到這條路線'}">
        <small>${TALENT_SLOT_NAMES[kind]}</small><b>${esc(t.name)}</b><span>${pts} 點${isMastered(p.alloc, t) ? '・★' : ''}</span></button>
      <button type="button" class="tl-slot-x" data-unequip="${i}" title="卸下">✕</button></div>`;
  }

  /** 節點說明（右側說明框＋觸控長按的浮動說明框共用） */
  private detailHtml(id: string | null, withClose = false): string {
    const f = this.findNode(id);
    if (!f) return `<div class="hub-box-title">天賦說明</div><p class="tl-desc muted">滑鼠移到節點上看說明。</p>`;
    const st = this.state();
    const p = st.presets[st.active];
    const lv = nodeLevel(p.alloc, f.tree, f.node.id);
    const lock = nodeLockReason(p.alloc, f.tree, f.node);
    const addWhy = canAddPoint(p.alloc, this.heroKind, st.points, f.tree, f.node);
    const subWhy = canRemovePoint(p.alloc, f.tree, f.node);
    const pre = f.node.req ? f.tree.nodes.find((n) => n.id === f.node.req) : null;
    return `
      <div class="hub-box-title">${esc(f.node.name)} <small>${esc(f.node.kind)}</small>${withClose ? '<button type="button" class="tl-pop-close" aria-label="關閉">✕</button>' : ''}</div>
      <div class="tl-d-lv">等級 <b>${lv}</b> / ${f.node.max}${f.node.ultimate ? '<span class="tl-tag">第 4 排</span>' : ''}</div>
      <p class="tl-desc">${esc(f.node.desc)}</p>
      ${pre ? `<div class="tl-d-req">前置：${esc(pre.name)}（要點滿 ${pre.max} 級）</div>` : ''}
      ${f.node.row > 0 ? `<div class="tl-d-req">第 ${f.node.row + 1} 排：上面幾排投入 ${TALENT_ROW_GATES[f.node.row]} 點</div>` : ''}
      ${lock ? `<div class="tl-d-lock">🔒 ${esc(lock)}</div>` : ''}
      <div class="tl-d-btns">
        <button type="button" class="hub-btn small" data-minus="${id}"${subWhy ? ` disabled title="${esc(subWhy)}"` : ''}>− 退一點</button>
        <button type="button" class="hub-btn small primary" data-plus="${id}"${addWhy ? ` disabled title="${esc(addWhy)}"` : ''}>＋ 加一點</button>
      </div>`;
  }

  private renderDetail(): void {
    const box = this.el.querySelector('.tl-detail');
    if (box) box.innerHTML = this.detailHtml(this.focus);
    this.el.querySelectorAll('.tl-node.focus').forEach((n) => n.classList.remove('focus'));
    if (this.focus) this.el.querySelector(`[data-node="${this.focus}"]`)?.classList.add('focus');
  }

  private popHtml(): string {
    if (!this.popNode || !this.findNode(this.popNode)) return '';
    return `<div class="tl-pop-wrap"><div class="tl-pop">${this.detailHtml(this.popNode, true)}</div></div>`;
  }
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
