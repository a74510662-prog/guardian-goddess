// 設定頁（2026-12-08 使用者：參考別款遊戲的分類與項目，外觀用我們自己的亮色主題）。
// 分頁：聲音、畫面、遊戲、操作。主選單左側「設定」和關卡內暫停的「設定」都是這一個元件。
import type { Sound } from '../audio/sound';
import {
  DEFAULT_KEYS, KEY_ACTIONS, RESERVED_KEYS, keyLabel, keyOf, resetKeys, setKey, setSetting, settings,
  type KeyAction, type Settings,
} from '../settings';
import { PAD_BINDS, padBindLabel } from '../input/gamepad';
import { THEMES, setThemeMode, themeMode, type ThemeMode } from './theme';

export type SettingsTab = 'sound' | 'video' | 'game' | 'keys';
const TABS: { id: SettingsTab; label: string }[] = [
  { id: 'sound', label: '聲音' },
  { id: 'video', label: '畫面' },
  { id: 'game', label: '遊戲' },
  { id: 'keys', label: '操作' },
];

/** 存檔匯出／匯入用：存檔本體＋進度相關的 localStorage */
const SAVE_KEY = 'guardian-goddess-save';
/** 刪除進度時一起清掉的（設定、音量、配色、測試模式保留） */
const PROGRESS_KEYS = (k: string) => k === SAVE_KEY || k.startsWith('gg-manual-') || k === 'gg-stage' || k === 'gg-diff' || k === 'gg-auto-hunt' || k.startsWith('gg-auto-skill-'); // gg-auto-skill-*：2026-12-08 前的自動配點舊鍵

export interface SettingsPanelCtx {
  sound: Sound;
  /** 現在在關卡內（匯入、刪除進度只能在主選單做） */
  inGame: () => boolean;
  toggleFullscreen: () => void;
  onClose: () => void;
}

export class SettingsPanel {
  readonly el: HTMLDivElement;
  private tab: SettingsTab = 'sound';
  private readonly body: HTMLDivElement;
  private readonly tabsEl: HTMLDivElement;
  /** 改鍵：正在等玩家按新鍵的動作 */
  private capturing: KeyAction | null = null;
  /** 改鍵衝突：要換成的鍵、被佔用的動作 */
  private conflict: { action: KeyAction; code: string; other: KeyAction } | null = null;
  private keyMsg = '';
  /** 刪除進度確認到第幾步（0＝沒在確認） */
  private delStep = 0;
  private saveMsg = '';
  private importData: Record<string, string> | null = null;
  private readonly ctx: SettingsPanelCtx;

  constructor(ctx: SettingsPanelCtx, modal: boolean) {
    this.ctx = ctx;
    this.el = document.createElement('div');
    this.el.className = `set-panel${modal ? ' modal' : ''}`;
    this.el.innerHTML = `
      <div class="set-tabs"></div>
      <div class="set-body"></div>
      <div class="set-foot"><span class="set-esc">Esc：關閉</span><button type="button" class="set-close">關閉</button></div>`;
    this.tabsEl = this.el.querySelector('.set-tabs')!;
    this.body = this.el.querySelector('.set-body')!;
    this.el.addEventListener('click', (e) => this.onClick(e));
    this.el.addEventListener('input', (e) => this.onInput(e));
    this.el.addEventListener('change', (e) => this.onChange(e));
    // 改鍵：用捕獲階段先攔下，避免按下去的鍵同時觸發遊戲動作
    window.addEventListener('keydown', (e) => this.onKey(e), true);
    // M 鍵、操作台按鈕改了靜音 → 設定頁跟著變
    const prev = ctx.sound.onMuteChange;
    ctx.sound.onMuteChange = (m) => {
      prev(m);
      if (this.isShown && this.tab === 'sound') this.render();
    };
    document.addEventListener('fullscreenchange', () => { if (this.isShown && this.tab === 'video') this.render(); });
  }

  get isShown(): boolean {
    return this.el.isConnected && this.el.offsetParent !== null;
  }

  /** 正在等玩家按新鍵（這時 Esc 是取消改鍵，不是關閉） */
  get busy(): boolean {
    return this.capturing !== null || this.conflict !== null;
  }

  open(tab?: SettingsTab): void {
    if (tab) this.tab = tab;
    this.capturing = null;
    this.conflict = null;
    this.keyMsg = '';
    this.delStep = 0;
    this.saveMsg = '';
    this.importData = null;
    this.render();
  }

  render(): void {
    this.tabsEl.innerHTML = TABS.map((t) => `<button type="button" class="set-tab${t.id === this.tab ? ' on' : ''}" data-tab="${t.id}">${t.label}</button>`).join('');
    const scroll = this.body.scrollTop;
    this.body.innerHTML = this.tab === 'sound' ? this.soundHtml() : this.tab === 'video' ? this.videoHtml() : this.tab === 'game' ? this.gameHtml() : this.keysHtml();
    this.body.scrollTop = scroll;
  }

  // ---------------- 各分頁 ----------------
  private soundHtml(): string {
    const s = this.ctx.sound;
    const vol = (id: string, name: string, desc: string, v: number) =>
      row(name, desc, `<input type="range" class="set-range" data-vol="${id}" min="0" max="100" step="1" value="${Math.round(v * 100)}"><span class="set-val">${Math.round(v * 100)}%</span>`);
    return card('音量', [
      vol('master', '總音量', '所有聲音的總大小', s.masterVol),
      vol('music', '音樂', '標題與戰鬥背景音樂', s.musicVol),
      vol('sfx', '音效', '攻擊、技能、怪物等戰鬥音效', s.sfxVol),
      vol('ui', '介面音效', '按鈕、開關介面、學技能的聲音', s.uiVol),
    ]) + card('靜音', [
      row('靜音', `快捷鍵 ${keyOf('mute')}（操作台的喇叭按鈕也可以）`, toggle('mute', s.muted, 'data-mute')),
      row('視窗不在前景時靜音', '切到其他視窗或分頁時自動靜音，回來就恢復', toggleSet('muteUnfocused')),
    ]);
  }

  private videoHtml(): string {
    const st = settings();
    const mode = themeMode();
    const themeOpt = (m: ThemeMode, name: string, desc: string, sw = '') => `
      <button type="button" class="hub-theme${mode === m ? ' on' : ''}" data-theme-mode="${m}">${sw}<b>${name}</b><small>${desc}</small></button>`;
    return card('畫質', [
      row('畫質', '低：解析度 1 倍、關閉陰影；中：最多 1.5 倍；高：最清晰', seg('quality', [['low', '低'], ['mid', '中'], ['high', '高']])),
      row('FPS 上限', '限制每秒畫面數，可以省電、降低發熱', seg('fpsCap', [[0, '不限'], [30, '30'], [60, '60'], [120, '120']])),
      row('顯示 FPS', '左上角顯示目前每秒畫面數', toggleSet('showFps')),
      row('全螢幕', `快捷鍵 ${keyOf('fullscreen')}`, toggle('fs', !!document.fullscreenElement, 'data-fs')),
    ]) + card('特效', [
      row('畫面震動', '爆炸、重擊時鏡頭搖晃', toggleSet('shake')),
      row('無閃光', '關閉受擊閃白、受傷紅框、女神受擊紅框、爆炸閃光', toggleSet('noFlash')),
      row('特效數量', '粒子（火花、煙塵等）的數量：全部／減少一半／最低', seg('fxLevel', [['all', '全部'], ['less', '減少'], ['min', '最低']])),
      row('我的特效透明度', '技能特效貼圖與粒子的不透明度', range('fxAlpha', st.fxAlpha, 20, 100)),
      row('隊友特效透明度', '連線組隊開放後生效（目前是單人）', range('allyFxAlpha', st.allyFxAlpha, 20, 100), true),
    ]) + card('介面', [
      row('亮度', '整個遊戲畫面的亮度（不影響介面）', range('brightness', st.brightness, 70, 130)),
      row('介面大小', '操作台、主選單、交易框、包包、暫停與結算視窗的大小', seg('uiScale', [[1, '100%'], [0.9, '90%'], [0.8, '80%']])),
      row('文字大小', '說明框、NPC 名牌、頭上名字與提示訊息的字', seg('textSize', [['normal', '一般'], ['large', '大'], ['xl', '特大']])),
    ]) + `<section class="set-card"><div class="set-card-title">介面配色 <small>固定一套會立刻套用；輪流／隨機在回到主畫面時換</small></div>
      <div class="hub-themes">
        ${themeOpt('rotate', '每次輪流', '每次回主畫面換下一套')}
        ${themeOpt('random', '隨機', '每次回主畫面隨機一套')}
        ${THEMES.map((t) => themeOpt(t.id, t.name, t.desc, `<span class="hub-swatch" data-sw="${t.id}"></span>`)).join('')}
      </div></section>`;
  }

  private gameHtml(): string {
    const st = settings();
    const inGame = this.ctx.inGame();
    let saveRows: string[];
    if (this.importData) {
      saveRows = [`<div class="set-confirm">匯入會<b>覆蓋目前全部進度</b>（英雄等級、裝備、倉庫、天賦…），確定嗎？
        <span class="set-confirm-btns"><button type="button" class="set-btn danger" data-save="import-ok">確定匯入</button><button type="button" class="set-btn" data-save="cancel">取消</button></span></div>`];
    } else if (this.delStep > 0) {
      saveRows = [`<div class="set-confirm">${this.delStep === 1
        ? '確定要<b>刪除全部進度</b>嗎？英雄等級、裝備、倉庫、天賦、金幣都會清空（設定保留）。'
        : '<b>最後確認</b>：刪除後無法復原。建議先按「匯出存檔」備份。'}
        <span class="set-confirm-btns"><button type="button" class="set-btn danger" data-save="del-${this.delStep}">${this.delStep === 1 ? '確定刪除' : '永久刪除'}</button><button type="button" class="set-btn" data-save="cancel">取消</button></span></div>`];
    } else {
      saveRows = [
        row('匯出存檔', '下載一個存檔檔案（.json），可以備份或搬到其他電腦', '<button type="button" class="set-btn" data-save="export">匯出</button>'),
        row('匯入存檔', inGame ? '請回到主選單再匯入' : '讀取匯出的存檔檔案，會覆蓋目前進度', `<button type="button" class="set-btn" data-save="import"${inGame ? ' disabled' : ''}>匯入</button><input type="file" accept=".json,application/json" class="set-file" hidden>`),
        row('刪除進度', inGame ? '請回到主選單再刪除' : '清空全部進度，需要確認兩次', `<button type="button" class="set-btn danger" data-save="del-0"${inGame ? ' disabled' : ''}>刪除</button>`),
      ];
    }
    if (this.saveMsg) saveRows.push(`<div class="set-msg">${this.saveMsg}</div>`);
    return card('背景', [
      row('背景遊玩', '切到其他視窗、分頁或最小化時不自動暫停，遊戲繼續進行（自動戰鬥照常運作）', toggleSet('backgroundPlay')),
    ]) + card('戰鬥數字', [
      row('傷害數字', '減少：一般命中不顯示，只顯示暴擊、受傷、治療與閃避', seg('dmgNumbers', [['all', '全部'], ['less', '減少'], ['none', '無']])),
      row('數字透明度', '傷害與治療數字的不透明度', range('dmgAlpha', st.dmgAlpha, 20, 100)),
    ]) + card('頭上資訊', [
      row('英雄頭上血條', '每位英雄頭上顯示血量（HP），倒地時隱藏', toggleSet('heroBar')),
      row('血條數字', '血條上顯示「目前／上限」', toggleSet('heroBarNum'), !st.heroBar),
      row('英雄名稱', '頭上顯示英雄名字', toggleSet('heroName')),
      row('怪物頭上狀態', '燃燒、凍結、破防、聖痕、索命等（預設只有菁英、Boss、野怪）', toggleSet('enemyStatus')),
      row('一般怪物也顯示', '所有怪物都顯示狀態（怪多時會比較雜）', toggleSet('enemyStatusAll'), !st.enemyStatus),
    ]) + card('介面面板', [
      row('小地圖', '操作台左邊的小地圖', toggleSet('showMinimap')),
      row('連擊數', '畫面上的 HIT 連擊數', toggleSet('showCombo')),
      row('女神方向箭頭', '女神不在畫面內時，邊緣顯示方向', toggleSet('showStatueArrow')),
    ]) + card('存檔', saveRows);
  }

  private keysHtml(): string {
    const keys = settings().keys;
    const groups = [...new Set(KEY_ACTIONS.map((a) => a.group))];
    const fixed = card('固定操作', [
      row('移動', '滑鼠左鍵點地面或按住', '<span class="set-key fixed">左鍵</span>'),
      row('轉動視角', '右鍵拖曳；右鍵點一下轉回預設', '<span class="set-key fixed">右鍵</span>'),
      row('縮放視角', '', '<span class="set-key fixed">滾輪</span>'),
      row('關閉／暫停', '先關開著的視窗，沒有就暫停', '<span class="set-key fixed">Esc</span>'),
    ]);
    // 2026-12-08 使用者：遊戲手把（按鈕跟著上面的鍵盤動作走，改鍵後手把照樣對應同一個動作）
    const padCard = card('遊戲手把（接上就能用；按住 LB／RB 換成另一組，畫面下方會顯示對照）', [
      row('移動', '', '<span class="set-key fixed">左搖桿／十字鍵</span>'),
      row('轉動／縮放視角', '左右轉視角、上下拉近拉遠', '<span class="set-key fixed">右搖桿</span>'),
      ...PAD_BINDS.map((p) => row(p.act === 'Escape' ? '關閉／暫停' : actionName(p.act), '', `<span class="set-key fixed">${padBindLabel(p)}</span>`)),
    ]);
    const msg = this.conflict
      ? `<div class="set-confirm">「${keyLabel(this.conflict.code)}」已經用在「${actionName(this.conflict.other)}」，要互換嗎？
          <span class="set-confirm-btns"><button type="button" class="set-btn" data-key-op="swap">互換</button><button type="button" class="set-btn" data-key-op="cancel">取消</button></span></div>`
      : this.keyMsg ? `<div class="set-msg">${this.keyMsg}</div>` : '';
    return `<div class="set-keys-head"><span>點「修改」再按新的按鍵；物品欄綁數字鍵時，數字鍵盤也可以用</span>
        <button type="button" class="set-btn" data-key-op="reset">全部還原</button></div>${msg}`
      + groups.map((g) => card(g, KEY_ACTIONS.filter((a) => a.group === g).map((a) => {
        const cap = this.capturing === a.id;
        const changed = keys[a.id] !== DEFAULT_KEYS[a.id];
        return row(a.name, changed ? `預設：${keyLabel(DEFAULT_KEYS[a.id])}` : '',
          `<span class="set-key${cap ? ' wait' : ''}">${cap ? '請按新的按鍵…（Esc 取消）' : keyLabel(keys[a.id])}</span>
           <button type="button" class="set-btn" data-key="${a.id}">${cap ? '取消' : '修改'}</button>`);
      }))).join('') + fixed + padCard;
  }

  // ---------------- 事件 ----------------
  private onClick(e: MouseEvent): void {
    const t = e.target as HTMLElement;
    if (t.closest('.set-close')) return this.ctx.onClose();
    const tab = t.closest<HTMLElement>('[data-tab]');
    if (tab) {
      this.tab = tab.dataset.tab as SettingsTab;
      this.capturing = null;
      this.conflict = null;
      this.body.scrollTop = 0;
      return this.render();
    }
    const tg = t.closest<HTMLElement>('[data-set-toggle]');
    if (tg && !tg.closest('.disabled')) {
      const k = tg.dataset.setToggle as keyof Settings;
      setSetting(k, !settings()[k] as never);
      return this.render();
    }
    const sg = t.closest<HTMLElement>('[data-seg]');
    if (sg) {
      const k = sg.dataset.seg as keyof Settings;
      const raw = sg.dataset.val!;
      setSetting(k, (typeof DEFAULT_NUM[k as string] === 'number' ? Number(raw) : raw) as never);
      return this.render();
    }
    if (t.closest('[data-mute]')) {
      this.ctx.sound.setMuted(!this.ctx.sound.muted);
      return this.render();
    }
    if (t.closest('[data-fs]')) return this.ctx.toggleFullscreen();
    const th = t.closest<HTMLElement>('[data-theme-mode]');
    if (th) {
      setThemeMode(th.dataset.themeMode as ThemeMode);
      return this.render();
    }
    const sv = t.closest<HTMLElement>('[data-save]:not([disabled])');
    if (sv) return this.saveOp(sv.dataset.save!);
    const kb = t.closest<HTMLElement>('[data-key]');
    if (kb) {
      const a = kb.dataset.key as KeyAction;
      this.capturing = this.capturing === a ? null : a;
      this.conflict = null;
      this.keyMsg = '';
      return this.render();
    }
    const op = t.closest<HTMLElement>('[data-key-op]');
    if (op) {
      const o = op.dataset.keyOp;
      if (o === 'reset') { resetKeys(); this.keyMsg = '已全部還原成預設按鍵'; }
      else if (o === 'swap' && this.conflict) {
        const { action, code, other } = this.conflict;
        const old = settings().keys[action];
        setKey(other, old);
        setKey(action, code);
        this.keyMsg = `已互換：「${actionName(action)}」＝${keyLabel(code)}、「${actionName(other)}」＝${keyLabel(old)}`;
      } else this.keyMsg = '';
      this.capturing = null;
      this.conflict = null;
      return this.render();
    }
  }

  private onInput(e: Event): void {
    const t = e.target as HTMLInputElement;
    if (t.type !== 'range') return;
    const v = Number(t.value) / 100;
    const out = t.parentElement?.querySelector('.set-val');
    if (out) out.textContent = `${t.value}%`;
    const s = this.ctx.sound;
    switch (t.dataset.vol) {
      case 'master': return s.setMasterVol(v);
      case 'music': return s.setMusicVol(v);
      case 'sfx': return s.setSfxVol(v);
      case 'ui': return s.setUiVol(v);
      default:
        if (t.dataset.setRange) setSetting(t.dataset.setRange as keyof Settings, v as never);
    }
  }

  private onChange(e: Event): void {
    const t = e.target as HTMLInputElement;
    if (!t.classList.contains('set-file') || !t.files?.[0]) return;
    t.files[0].text().then((txt) => {
      try {
        const j = JSON.parse(txt) as { format?: string; data?: Record<string, string> };
        if (j.format !== 'guardian-goddess-save' || !j.data || typeof j.data[SAVE_KEY] !== 'string') throw new Error('格式不對');
        this.importData = j.data;
        this.saveMsg = '';
      } catch {
        this.saveMsg = '這個檔案不是守護女神的存檔';
      }
      this.render();
    }).catch(() => undefined);
  }

  private onKey(e: KeyboardEvent): void {
    if (!this.capturing || !this.isShown) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.code === 'Escape') {
      this.capturing = null;
      return this.render();
    }
    if (RESERVED_KEYS.has(e.code)) return;
    const action = this.capturing;
    const keys = settings().keys;
    const other = (Object.keys(keys) as KeyAction[]).find((k) => k !== action && keys[k] === e.code);
    this.capturing = null;
    if (other) {
      this.conflict = { action, code: e.code, other };
    } else {
      setKey(action, e.code);
      this.keyMsg = `「${actionName(action)}」改成 ${keyLabel(e.code)}`;
    }
    this.render();
  }

  private saveOp(op: string): void {
    if (op === 'export') {
      const data: Record<string, string> = {};
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)!;
        if (k === SAVE_KEY || k.startsWith('gg-')) data[k] = localStorage.getItem(k)!;
      }
      const blob = new Blob([JSON.stringify({ format: 'guardian-goddess-save', version: 1, exportedAt: new Date().toISOString(), data }, null, 1)], { type: 'application/json' });
      const a = document.createElement('a');
      const d = new Date();
      a.href = URL.createObjectURL(blob);
      a.download = `守護女神存檔_${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      this.saveMsg = '已匯出存檔檔案';
      return this.render();
    }
    if (op === 'import') return (this.body.querySelector('.set-file') as HTMLInputElement | null)?.click();
    if (op === 'cancel') {
      this.importData = null;
      this.delStep = 0;
      this.saveMsg = '';
      return this.render();
    }
    if (op === 'import-ok' && this.importData) {
      // 先清掉目前的進度，再寫入檔案裡的（設定也一起換成檔案裡的）
      for (const k of Object.keys(localStorage)) if (PROGRESS_KEYS(k)) localStorage.removeItem(k);
      for (const [k, v] of Object.entries(this.importData)) if (k === SAVE_KEY || k.startsWith('gg-')) localStorage.setItem(k, v);
      location.reload();
      return;
    }
    if (op === 'del-0') { this.delStep = 1; return this.render(); }
    if (op === 'del-1') { this.delStep = 2; return this.render(); }
    if (op === 'del-2') {
      for (const k of Object.keys(localStorage)) if (PROGRESS_KEYS(k)) localStorage.removeItem(k);
      location.reload();
    }
  }
}

/** 數字型的設定（分段按鈕的值要轉成數字） */
const DEFAULT_NUM: Record<string, unknown> = { fpsCap: 0, uiScale: 1 };

function actionName(a: KeyAction): string {
  return KEY_ACTIONS.find((x) => x.id === a)?.name ?? a;
}

function card(title: string, rows: string[]): string {
  return `<section class="set-card"><div class="set-card-title">${title}</div>${rows.join('')}</section>`;
}

function row(name: string, desc: string, ctl: string, disabled = false): string {
  return `<div class="set-row${disabled ? ' disabled' : ''}"><div class="set-label"><b>${name}</b>${desc ? `<small>${desc}</small>` : ''}</div><div class="set-ctl">${ctl}</div></div>`;
}

function toggle(_id: string, on: boolean, attr: string): string {
  return `<button type="button" class="set-toggle${on ? ' on' : ''}" ${attr} aria-pressed="${on}"><i></i><span>${on ? '開' : '關'}</span></button>`;
}

function toggleSet(k: keyof Settings): string {
  return toggle(k, !!settings()[k], `data-set-toggle="${k}"`);
}

function seg(k: keyof Settings, opts: [string | number, string][]): string {
  const cur = settings()[k];
  return `<div class="set-seg">${opts.map(([v, label]) => `<button type="button" class="${cur === v ? 'on' : ''}" data-seg="${k}" data-val="${v}">${label}</button>`).join('')}</div>`;
}

function range(k: keyof Settings, v: number, min: number, max: number): string {
  const p = Math.round(v * 100);
  return `<input type="range" class="set-range" data-set-range="${k}" min="${min}" max="${max}" step="5" value="${p}"><span class="set-val">${p}%</span>`;
}
