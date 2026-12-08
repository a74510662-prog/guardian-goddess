// 主選單「天賦」頁（2026-12-07 第一版）：選角色 → 6 條路線分頁 → 3×4 天賦樹；副職專精天賦格 4 格、5 組方案、測試用點數按鈕。
// 2026-12-07 使用者改版：自己的路線有點就生效（不用戴）；天賦格 4 格都放副職已精通的技能 1～3／共用路線，
// 第 2／3／4 格轉生 1／2／3 次解鎖。
// 2026-12-08：可用點數＝min(90, 場外等級＋5×轉生次數)；轉生讀真實次數。測試用加點、測試用轉生 ±1 保留。
// 2026-12-08 使用者：天賦說明改成滑鼠移到節點上跳出提示小視窗（tl-tip），拿掉右側固定說明框；觸控仍是長按開浮動說明框。
// 用語（2026-12-08 使用者）：介面不用「借用格」，一律叫「副職專精天賦（格）」；程式識別名（borrow…）不改。
// 天賦效果在 core/systems/talent-fx.ts，一棵一棵接進戰鬥中。規格：開發指令七之四「天賦」。
import { HEROES, PLAYABLE_HEROES } from '../core/data/heroes';
import type { HeroKind } from '../core/types';
import {
  BORROWABLE_ROUTES, BREAKTHROUGH_REBIRTHS, ROUTE_SLOT_NAMES, borrowSkillLevel, TALENT_POINT_CAP, TALENT_ROW_GATES, TALENT_SLOT_UNLOCK_REBIRTHS,
  TALENT_TREE_BY_ID, TALENT_TREES, heroTrees, treeMaxPoints, type TalentNode, type TalentRouteSlot, type TalentTree,
} from '../core/data/talents';
import {
  borrowSlots, canAddPoint, canEquip, canRemovePoint, isMastered, masteryAt, nodeLevel, nodeLockReason, pointsAboveRow, presetName,
  activeAlloc, respecConflicts, routePoints, unlockedSlots, usedPoints, withLevel, type HeroTalentState, type TalentAlloc,
} from '../core/systems/talents';
import { heroSkin, spriteThumbCss } from '../assets/manifest';
import {
  REBIRTH_TEST_MAX, clampTalentAllocs, cleanName, getOuter, getRebirths, getTalents, heroName, loadSave, talentPoints, writeSave,
} from '../save/storage';
import { REBIRTH_TALENT_POINTS } from '../core/data/outer-level';
import { SKILLS } from './hero-skills';
import { lockIcon } from './ui-icons';
import { devTestHtml } from './dev-test';

// ---------- 暫定做法（主 Claude 2026-12-07 暫定，使用者還沒最終決定；要改就改這裡） ----------
/** 觸控：長按節點多久打開說明框（說明框裡有＋／−，取代右鍵退點） */
const TOUCH_LONG_PRESS_MS = 450;
/** 觸控：短按節點直接加 1 點（false＝短按只看說明） */
const TOUCH_TAP_ADDS = true;
/** 測試用點數按鈕：一次加幾點（加在場外等級＋轉生算出來的點數上，總共仍不超過 90） */
const TEST_POINT_STEP = 10;
/** 共用路線的程式替代圖示（該樹還沒有 GPT 節點圖示時用；法師、騎士 2026-12-08 已換第 1 個節點圖） */
const COMMON_ICON: Partial<Record<HeroKind, string>> = { fireMage: '📘', knightLeon: '🛡️', archer: '🧭', priest: '🕊️' };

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
  /** 目前強調的節點（滑鼠移上去或點過的） */
  private focus: string | null = null;
  /** 滑鼠提示小視窗（每次 render 後重新掛回 this.el，跟著頁面一起顯示／消失） */
  private readonly tip: HTMLDivElement;
  /** 滑鼠目前停在哪個節點上（null＝不在節點上，小視窗收起） */
  private hoverNode: string | null = null;
  private renaming = false;
  private confirmReset = false;
  private msg = '';
  /** 觸控長按 */
  private press: { id: number; x: number; y: number; timer: number; node: string } | null = null;
  private suppressClick = false;
  private lastPointer = 'mouse';
  private popNode: string | null = null;
  /** 正在幫第幾格副職專精天賦格挑路線（null＝沒在挑） */
  private picking: number | null = null;

  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'hub-page hub-talent-page';
    this.tip = document.createElement('div');
    this.tip.className = 'tl-tip';
    this.tip.setAttribute('role', 'tooltip');
    this.el.addEventListener('click', (e) => this.onClick(e));
    this.el.addEventListener('contextmenu', (e) => this.onContext(e));
    this.el.addEventListener('mouseover', (e) => {
      const n = (e.target as HTMLElement).closest<HTMLElement>('[data-node]');
      if (!n || this.lastPointer !== 'mouse') return;
      if (n.dataset.node === this.hoverNode && this.tip.classList.contains('show')) return;
      this.hoverNode = n.dataset.node!;
      this.focus = this.hoverNode;
      this.markFocus();
      this.showTip(n);
    });
    this.el.addEventListener('mouseout', (e) => {
      const from = (e.target as HTMLElement).closest<HTMLElement>('[data-node]');
      if (!from) return;
      // 移到同一個節點裡的子元素（圖示、名稱）不算離開
      const to = (e.relatedTarget as HTMLElement | null)?.closest?.('[data-node]');
      if (to === from) return;
      this.hideTip();
    });
    // 2026-12-08 掃描回報：點節點後整頁重畫，舊節點被移除，滑鼠移開時 mouseout 傳不到 → 提示卡住。
    // 改成整份文件監聽：滑鼠移到任何不是天賦節點的地方（含面板外）就收起提示
    document.addEventListener('mouseover', (e) => {
      if (!this.tip.classList.contains('show') || this.lastPointer !== 'mouse') return;
      const t = e.target as HTMLElement | null;
      if (!t?.closest?.('[data-node]') || !this.el.contains(t)) this.hideTip();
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
    this.el.addEventListener('change', (e) => {
      const sel = (e.target as HTMLElement).closest<HTMLSelectElement>('.tl-preset-sel');
      if (!sel) return;
      const i = Number(sel.value);
      this.switchPreset(i);
      // 取消切換（不確認洗點）時，下拉要跳回目前的方案
      if (this.state().active !== i) this.render();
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

  /** 可用天賦點數（min(90, 場外等級＋5×轉生＋測試加點)） */
  private avail(): number {
    return talentPoints(loadSave(), this.heroKind);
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
   */
  private confirmRespec(before: TalentAlloc, after: TalentAlloc): boolean {
    const save = loadSave();
    const list = respecConflicts(this.heroKind, before, after, save.talents);
    if (!list.length) return true;
    const lines = list.map((c) => `・${heroName(save, c.hero)}：副職專精天賦第 ${c.slot + 1} 格「${TALENT_TREE_BY_ID[c.tree]?.name ?? c.tree}」`).join('\n');
    return window.confirm(`這次洗點會讓下面角色正在使用的副職專精天賦掉到精通門檻以下而失效：\n${lines}\n\n確定要洗點嗎？`);
  }

  // ---------- 操作 ----------
  private addPoint(id: string): void {
    const f = this.findNode(id);
    if (!f) return;
    const st = this.state();
    const p = st.presets[st.active];
    const why = canAddPoint(p.alloc, this.heroKind, this.avail(), f.tree, f.node);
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

  private equip(slot: number, treeId: string): void {
    const tree = TALENT_TREE_BY_ID[treeId];
    if (!tree) return;
    const save = loadSave();
    const st = getTalents(save, this.heroKind);
    const p = st.presets[st.active];
    const why = canEquip(p, this.heroKind, slot, tree, getRebirths(save, this.heroKind), save.talents);
    if (why) { this.msg = why; return this.render(); }
    this.edit((s) => { s.presets[s.active].slots[slot] = tree.id; });
    this.picking = null;
    this.msg = '';
    this.render();
  }

  /** 測試用：調整轉生次數。次數變少時，鎖回去的副職專精天賦格內容清掉（5 組方案都清）；點數不夠的方案配點退回 */
  private setRebirths(n: number): void {
    const save = loadSave();
    const hero = this.heroKind;
    const v = Math.max(0, Math.min(REBIRTH_TEST_MAX, n));
    if (v > 0) save.rebirths[hero] = v; else delete save.rebirths[hero];
    const open = unlockedSlots(v);
    for (const p of getTalents(save, hero).presets) p.slots = p.slots.map((x, i) => (i < open ? x : null));
    clampTalentAllocs(save, hero);
    writeSave(save);
    if (this.picking !== null && this.picking >= open) this.picking = null;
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
      this.focus = null; this.msg = ''; this.renaming = false; this.confirmReset = false; this.popNode = null; this.picking = null;
      return this.render();
    }
    if ((b = d('[data-route]'))) {
      this.route = b.dataset.route as TalentRouteSlot;
      this.focus = null; this.msg = ''; this.popNode = null;
      return this.render();
    }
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
    if ((b = d('[data-unequip]'))) { this.picking = null; return this.unequip(Number(b.dataset.unequip)); }
    if ((b = d('[data-borrow]'))) return this.picking === null ? undefined : this.equip(this.picking, b.dataset.borrow!);
    if (d('.tl-pick-close')) { this.picking = null; return this.render(); }
    if ((b = d('[data-slot]'))) {
      const i = Number(b.dataset.slot);
      this.picking = this.picking === i ? null : i;
      this.msg = '';
      return this.render();
    }
    if ((b = d('[data-goto]'))) {
      // 點副職專精天賦格裡的路線名稱：切到借出角色的那條路線
      const t = TALENT_TREE_BY_ID[b.dataset.goto!];
      if (t) { this.hero = t.hero; this.route = t.slot; this.focus = null; this.picking = null; this.msg = ''; }
      return this.render();
    }
    if (d('.tl-rb-add')) return this.setRebirths(getRebirths(loadSave(), this.heroKind) + 1);
    if (d('.tl-rb-sub')) return this.setRebirths(getRebirths(loadSave(), this.heroKind) - 1);
    if (d('.tl-reset')) {
      if (!this.confirmReset) { this.confirmReset = true; return this.render(); }
      return this.resetAll();
    }
    if (d('.tl-test-add')) {
      this.edit((s) => { s.points = Math.min(TALENT_POINT_CAP, s.points + TEST_POINT_STEP); });
      return this.render();
    }
    if (d('.tl-test-zero')) {
      // 測試加點歸零：剩下場外等級＋轉生的點數；用掉超過的方案整組退回
      const save = loadSave();
      const st = getTalents(save, this.heroKind);
      st.points = 0;
      const over = usedPoints(st.presets[st.active].alloc, this.heroKind) > talentPoints(save, this.heroKind);
      if (over && !this.confirmRespec(st.presets[st.active].alloc, {})) return;
      clampTalentAllocs(save, this.heroKind);
      writeSave(save);
      this.msg = '測試加點已歸零（點數不夠的方案配點已退回）';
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
    if (e.pointerType !== 'mouse') this.hideTip();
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
    const rebirths = getRebirths(save, hero);
    const outerLv = getOuter(save, hero).lv;
    const points = talentPoints(save, hero);
    const tree = this.tree()!;
    // 天賦方案：下拉選單（2026-12-08 使用者要求）；改名時換成輸入框
    const presets = this.renaming
      ? `<input class="tl-rename" maxlength="8" value="${esc(p.name)}" placeholder="方案 ${st.active + 1}">`
      : `<select class="tl-preset-sel" aria-label="天賦方案">${st.presets.map((pr, i) =>
        `<option value="${i}"${i === st.active ? ' selected' : ''}>${esc(presetName(pr, i))}</option>`).join('')}</select>`;

    this.el.innerHTML = `
      <div class="tl-top">
        <div class="tl-chips">${chips}</div>
        <div class="tl-presets"><span class="tl-label">天賦方案</span>${presets}
          <button type="button" class="tl-rename-btn" title="改這組方案的名稱">✎</button></div>
      </div>
      <div class="tl-main">
        <div class="tl-left">
          <div class="tl-routes">${trees.map((t) => this.routeTabHtml(t, p.alloc)).join('')}</div>
          ${this.treeHtml(tree, p.alloc, points)}
        </div>
        <div class="tl-right">
          <div class="hub-box tl-points">
            <div class="hub-box-title">天賦點數 <small>上限 ${TALENT_POINT_CAP}</small></div>
            <div class="tl-pts"><span>已用 <b>${used}</b></span><span>可用 <b>${points - used}</b></span><span>總共 <b>${points}</b></span></div>
            <div class="hub-bar"><i style="width:${points ? (used / points) * 100 : 0}%"></i></div>
            <div class="tl-src">＝場外等級 ${outerLv}＋${REBIRTH_TALENT_POINTS}×轉生 ${rebirths} 次${st.points ? `＋測試 ${st.points}` : ''}${outerLv + REBIRTH_TALENT_POINTS * rebirths + st.points > TALENT_POINT_CAP ? `（上限 ${TALENT_POINT_CAP}）` : ''}</div>
            <button type="button" class="hub-btn small tl-reset${this.confirmReset ? ' confirm' : ''}">${this.confirmReset ? '確定全部重置？' : '全部重置'}</button>
            ${devTestHtml('talent', `<div class="tl-test" title="測試用：不用打關卡就能加點、改轉生次數"><span>加點${st.points ? ` ${st.points}` : ''}</span>
              <button type="button" class="tl-test-add"${points >= TALENT_POINT_CAP ? ' disabled' : ''}>＋${TEST_POINT_STEP} 點</button>
              <button type="button" class="tl-test-zero"${st.points ? '' : ' disabled'}>歸零</button>
              <i class="tl-br"></i><span class="tl-test-rb" title="測試用：直接改轉生次數（不給素質藥水），測副職專精天賦格解鎖與突破">轉生 <b>${rebirths}</b> 次</span>
              <button type="button" class="tl-rb-sub"${rebirths <= 0 ? ' disabled' : ''}>－1</button>
              <button type="button" class="tl-rb-add"${rebirths >= REBIRTH_TEST_MAX ? ' disabled' : ''}>＋1</button></div>`)}
          </div>
          <div class="hub-box tl-borrow-box">
            <div class="hub-box-title">副職專精天賦 <small>放其他職業已精通的路線</small></div>
            ${this.slotsHtml()}
          </div>
        </div>
      </div>
      ${this.msg ? `<div class="tl-msg">${esc(this.msg)}</div>` : ''}
      <div class="hub-hint" title="自己的路線有點就生效・滑鼠移到節點上看說明・左鍵加點・右鍵退一點・觸控：點一下加點、長按看說明（說明框可＋／−）">自己的路線有點就生效・滑鼠移到節點上看說明・左鍵加點・右鍵退一點・觸控：點一下加點、長按看說明（說明框可＋／−）</div>
      ${this.popHtml()}`;
    this.markFocus();
    // 提示小視窗：重畫後掛回去；滑鼠還停在節點上就跟著更新內容（例如加點後等級變了）
    this.el.appendChild(this.tip);
    const n = this.hoverNode && this.lastPointer === 'mouse'
      ? this.el.querySelector<HTMLElement>(`[data-node="${this.hoverNode}"]`) : null;
    // 滑鼠已經不在那個節點上（重畫期間移開）就不要再顯示
    if (n && n.matches(':hover')) this.showTip(n); else this.hideTip();
  }

  private routeTabHtml(t: TalentTree, alloc: TalentAlloc): string {
    const lent = this.borrowers(t).length;
    const pts = routePoints(alloc, t);
    const need = masteryAt(t);
    // 共用路線沒有技能圖示：有 GPT 節點圖示就用第 1 個節點的圖，沒有才用 emoji
    const commonImg = t.slot === 'common' ? t.nodes[0]?.icon : undefined;
    const icon = commonImg
      ? `<span class="tl-route-ic" style="background-image:url(${commonImg})"></span>`
      : t.slot === 'common'
      ? `<span class="tl-route-ic emo">${COMMON_ICON[t.hero] ?? '✦'}</span>`
      : `<span class="tl-route-ic" style="background-image:url(${SKILLS[t.hero].find((s) => s.key === t.skill)?.icon ?? ''})"></span>`;
    return `<button type="button" class="tl-route tl-c-${t.slot}${t.slot === this.route ? ' on' : ''}" data-route="${t.slot}" title="${ROUTE_SLOT_NAMES[t.slot]}：${t.name}${need !== null && isMastered(alloc, t) ? `・已精通（投入 ${pts} 點，門檻 ${need} 點）` : ''}${lent ? `（${lent} 位角色當副職專精天賦使用中）` : ''}">
      ${icon}<span class="tl-route-txt"><small>${ROUTE_SLOT_NAMES[t.slot]}${lent ? ' ⇄' : ''}</small><b${t.name.length >= 5 ? ' class="long"' : ''}>${t.name}</b>
      <em>${need === null ? `${pts} 點` : isMastered(alloc, t) ? `<i class="tl-mastered">★</i>${pts} 點` : `${pts}／${need} 點`}</em></span></button>`;
  }

  private treeHtml(tree: TalentTree, alloc: TalentAlloc, points: number): string {
    const hero = this.heroKind;
    const pts = routePoints(alloc, tree);
    const need = masteryAt(tree);
    const lent = this.borrowers(tree);
    // 精通欄位寫借用規則（開發指令七之四）
    const lendNote = need === null ? '普攻、絕招路線不能當其他角色的副職專精天賦。'
      : tree.slot === 'common'
        ? `精通後其他角色可放進副職專精天賦格（整條路線的天賦效果照這個方案帶過去）`
        : `精通後其他角色可當副職專精天賦整招使用：技能固定 ${borrowSkillLevel(0)} 級（該角色轉生 ${BREAKTHROUGH_REBIRTHS} 次突破後 ${borrowSkillLevel(BREAKTHROUGH_REBIRTHS)} 級）`;
    const lendFull = need === null ? lendNote
      : tree.slot === 'common'
        ? `精通（${need} 點）後，其他角色可以把這條共用路線放進副職專精天賦格，整條路線的天賦效果照這個角色目前方案的配法帶過去。`
        : `精通（${need} 點）後，其他角色可以把「${tree.name}」放進副職專精天賦格，在關卡裡使用整招：技能固定 ${borrowSkillLevel(0)} 級（該角色轉生 ${BREAKTHROUGH_REBIRTHS} 次突破後 ${borrowSkillLevel(BREAKTHROUGH_REBIRTHS)} 級），不用技能點、不能升級、不吃「技能等級 +1」；用該角色自己的攻擊力、保留原本標籤；整條路線的天賦效果照這個角色目前方案帶過去。`;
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
      return `<div class="tl-gate${ok ? ' ok' : ''}">${r === 0 ? '第 1 排' : `第 ${r + 1} 排<small>${ok ? '✓' : lockIcon()} ${g} 點</small>`}</div>`;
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
          <span class="tl-tag ok">有點就生效</span>
        </div>
        <div class="tl-lend" title="${esc(lendFull)}">ⓘ ${esc(lendNote)}${lent.length ? `　<b>使用中：</b>${esc(lent.join('、'))}` : ''}</div>
        <div class="tl-tree">
          <div class="tl-gates">${gates}</div>
          <div class="tl-grid">
            <svg class="tl-lines" viewBox="0 0 3 4" preserveAspectRatio="none">${lines}</svg>
            ${nodes}
          </div>
        </div>
      </div>`;
  }

  /** 目前看的角色的這條路線，被哪些角色放在借用格（使用中的方案） */
  private borrowers(tree: TalentTree): string[] {
    const save = loadSave();
    const out: string[] = [];
    for (const k of PLAYABLE_HEROES) {
      if (k === tree.hero) continue;
      const st = save.talents[k];
      const p = st?.presets[st.active];
      p?.slots.forEach((id, i) => { if (id === tree.id) out.push(`${heroName(save, k)}（第 ${i + 1} 格）`); });
    }
    return out;
  }

  /** 副職專精天賦格 4 格＋挑選清單 */
  private slotsHtml(): string {
    const save = loadSave();
    const hero = this.heroKind;
    const rebirths = getRebirths(save, hero);
    const lv = borrowSkillLevel(rebirths);
    const cells = borrowSlots(hero, save.talents, rebirths).map((b, i) => {
      const label = `<small title="副職專精天賦格 ${i + 1}">第 ${i + 1} 格</small>`; // 右欄 220px，框標題已寫「副職專精天賦」，格子只寫第幾格
      if (b.locked) return `<div class="tl-slot locked">${label}<span>${lockIcon()} ${b.locked}</span></div>`;
      const on = this.picking === i ? ' picking' : '';
      if (!b.tree) {
        return `<button type="button" class="tl-slot empty${on}" data-slot="${i}" title="點一下選要放的副職路線">${label}<span>＋ 放入</span></button>`;
      }
      const t = b.tree;
      const sub = t.slot === 'common' ? '共用路線' : `技能固定 ${lv} 級`;
      return `<div class="tl-slot full tl-c-${t.slot}${on}${b.inactive ? ' inactive' : ''}">
        <button type="button" class="tl-slot-main" data-slot="${i}" title="點一下換別條路線">
          ${label}<b>${esc(t.name)}</b><span>${esc(heroName(save, t.hero))}・${sub}</span>
          ${b.inactive ? `<em class="tl-slot-bad">失效：${esc(b.inactive)}</em>` : ''}</button>
        <button type="button" class="tl-slot-x" data-unequip="${i}" title="卸下">✕</button></div>`;
    }).join('');
    const full = `自己的 6 條路線不用戴，有點就生效。副職專精天賦格放其他職業已精通的技能 1～3 路線（技能 30 點）或共用路線（20 點）；普攻、絕招不能放。`
      + `第 2／3／4 格在轉生 ${TALENT_SLOT_UNLOCK_REBIRTHS.slice(1).join('／')} 次解鎖。副職專精天賦的技能固定 ${borrowSkillLevel(0)} 級，轉生 ${BREAKTHROUGH_REBIRTHS} 次獲得「突破」後固定 ${borrowSkillLevel(BREAKTHROUGH_REBIRTHS)} 級；不用技能點、不能升級。關卡內放在操作台天賦欄：用自己的攻擊力、保留原本標籤，可切換自動／手動，快捷鍵預設 T／Y／G／H（設定頁可改）。`;
    const rule = `<div class="tl-borrow-rule" title="${esc(full)}">副職技能固定 <b>${lv} 級</b>${rebirths >= BREAKTHROUGH_REBIRTHS ? '（已突破）' : `（轉生 ${BREAKTHROUGH_REBIRTHS} 次突破後 ${borrowSkillLevel(BREAKTHROUGH_REBIRTHS)} 級）`}，不用技能點・關卡內在天賦欄施放 ⓘ</div>`;
    return `<div class="tl-slots">${cells}</div>${this.picking === null ? rule : this.pickerHtml()}`;
  }

  /** 挑要借的路線：列出其他職業的技能 1～3／共用路線，沒精通的灰掉並寫原因 */
  private pickerHtml(): string {
    if (this.picking === null) return '';
    const save = loadSave();
    const hero = this.heroKind;
    const st = getTalents(save, hero);
    const p = st.presets[st.active];
    const rebirths = getRebirths(save, hero);
    const list = TALENT_TREES.filter((t) => t.hero !== hero && BORROWABLE_ROUTES.includes(t.slot));
    const rows = list.map((t) => {
      const why = canEquip(p, hero, this.picking!, t, rebirths, save.talents) ?? (p.slots[this.picking!] === t.id ? '已經放在這格' : null);
      const pts = routePoints(activeAlloc(save.talents, t.hero), t);
      return `<button type="button" class="tl-pick tl-c-${t.slot}" data-borrow="${t.id}"${why ? ` disabled title="${esc(why)}"` : ''}>
        <b>${esc(heroName(save, t.hero))}・${ROUTE_SLOT_NAMES[t.slot]}・${esc(t.name)}</b>
        <small>${why ? esc(why) : `★ 已精通（${pts} 點）`}</small></button>`;
    }).join('');
    return `<div class="tl-picker"><div class="tl-picker-head">副職專精天賦格 ${this.picking + 1}：選一條路線
      <button type="button" class="tl-pick-close" aria-label="關閉">✕</button></div>
      ${rows || '<p class="tl-desc muted">目前沒有其他職業的天賦樹。</p>'}</div>`;
  }

  /** 節點說明（滑鼠提示小視窗 tip＋觸控長按的浮動說明框 pop 共用；tip 沒有按鈕，改寫操作提示） */
  private detailHtml(id: string | null, mode: 'tip' | 'pop'): string {
    const f = this.findNode(id);
    if (!f) return '';
    const withClose = mode === 'pop';
    const st = this.state();
    const p = st.presets[st.active];
    const lv = nodeLevel(p.alloc, f.tree, f.node.id);
    const lock = nodeLockReason(p.alloc, f.tree, f.node);
    const addWhy = canAddPoint(p.alloc, this.heroKind, this.avail(), f.tree, f.node);
    const subWhy = canRemovePoint(p.alloc, f.tree, f.node);
    const pre = f.node.req ? f.tree.nodes.find((n) => n.id === f.node.req) : null;
    return `
      <div class="hub-box-title">${esc(f.node.name)} <small>${esc(f.node.kind)}</small>${withClose ? '<button type="button" class="tl-pop-close" aria-label="關閉">✕</button>' : ''}</div>
      <div class="tl-d-lv">等級 <b>${lv}</b> / ${f.node.max}${f.node.ultimate ? '<span class="tl-tag">第 4 排</span>' : ''}</div>
      <p class="tl-desc">${esc(f.node.desc)}</p>
      ${pre ? `<div class="tl-d-req">前置：${esc(pre.name)} ${pre.max} 級</div>` : ''}
      ${f.node.row > 0 ? `<div class="tl-d-req">${esc(f.tree.name)} 投入 ${TALENT_ROW_GATES[f.node.row]} 點</div>` : ''}
      ${lock ? `<div class="tl-d-lock">${lockIcon()} ${esc(lock)}</div>` : ''}
      ${mode === 'tip' ? this.tipFootHtml(lv, f.node.max, lock, addWhy, subWhy) : `<div class="tl-d-btns">
        <button type="button" class="hub-btn small" data-minus="${id}"${subWhy ? ` disabled title="${esc(subWhy)}"` : ''}>− 退一點</button>
        <button type="button" class="hub-btn small primary" data-plus="${id}"${addWhy ? ` disabled title="${esc(addWhy)}"` : ''}>＋ 加一點</button>
      </div>`}`;
  }

  /** 提示小視窗底部：能不能加／退點（鎖住的原因上面已寫，不重複） */
  private tipFootHtml(lv: number, max: number, lock: string | null, addWhy: string | null, subWhy: string | null): string {
    const add = lv >= max ? '已點滿' : addWhy ? (lock ? '' : `不能加點：${addWhy}`) : '左鍵＋1 點';
    const sub = lv <= 0 ? '' : subWhy ? `不能退點：${subWhy}` : '右鍵－1 點';
    const parts = [add, sub].filter(Boolean);
    return parts.length ? `<div class="tl-tip-foot">${parts.map((x) => esc(x)).join('・')}</div>` : '';
  }

  /** 節點強調（名稱底色） */
  private markFocus(): void {
    this.el.querySelectorAll('.tl-node.focus').forEach((n) => n.classList.remove('focus'));
    if (this.focus) this.el.querySelector(`[data-node="${this.focus}"]`)?.classList.add('focus');
  }

  /**
   * 顯示提示小視窗：貼在節點圖示右邊、上緣對齊；右邊放不下翻到左邊，下面放不下往上推，永遠不超出畫面。
   */
  private showTip(nodeEl: HTMLElement): void {
    const html = this.detailHtml(this.hoverNode, 'tip');
    if (!html) return this.hideTip();
    this.tip.innerHTML = html;
    this.tip.classList.add('show');
    const anchor = (nodeEl.querySelector('.tl-ic') ?? nodeEl).getBoundingClientRect();
    const box = this.tip.getBoundingClientRect();
    const vw = window.innerWidth, vh = window.innerHeight, gap = 10, pad = 6;
    let x = anchor.right + gap;
    if (x + box.width > vw - pad) x = anchor.left - gap - box.width;
    x = Math.max(pad, Math.min(x, vw - pad - box.width));
    let y = anchor.top;
    if (y + box.height > vh - pad) y = vh - pad - box.height;
    y = Math.max(pad, y);
    this.tip.style.left = `${Math.round(x)}px`;
    this.tip.style.top = `${Math.round(y)}px`;
  }

  private hideTip(): void {
    this.hoverNode = null;
    this.tip.classList.remove('show');
  }

  private popHtml(): string {
    if (!this.popNode || !this.findNode(this.popNode)) return '';
    return `<div class="tl-pop-wrap"><div class="tl-pop">${this.detailHtml(this.popNode, 'pop')}</div></div>`;
  }
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
