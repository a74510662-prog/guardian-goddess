// 遊戲手把（2026-12-08 使用者：新增手把操作）。
// 用瀏覽器 Gamepad API（標準配置：Xbox／PS／Switch Pro 經瀏覽器都會轉成同一套按鈕編號）。
// 做法：左搖桿／十字鍵＝移動方向（交給 InputManager.direction()）；
// 其他按鈕＝「按下那一刻」送出一個對應快捷鍵的 keydown，沿用 main.ts 的鍵盤處理
// （所以配點模式 QWER 升級、設定頁改鍵等規則全部自動適用）。
// 右搖桿：左右＝轉視角、上下＝拉近拉遠。

import { settings, type KeyAction } from '../settings';

// 2026-12-08 使用者：按鍵太多 → 改成組合按法。LB、RB 是「換檔鍵」：
// 單按 A/B/X/Y＝技能；按住 LB＋A/B/X/Y＝物品欄 1～4；按住 RB＋A/B/X/Y＝介面功能。
// 按住換檔鍵時畫面下方會顯示這一組的對照。

/** 換檔鍵：null＝不用按、4＝LB、5＝RB */
export type PadMod = null | 4 | 5;
export interface PadBind { mod: PadMod; btn: number; act: KeyAction | 'Escape' }

const FACE = ['A', 'B', 'X', 'Y'];
const FACE_PS = ['✕', '○', '□', '△'];
export const PAD_MOD_NAME: Record<4 | 5, string> = { 4: 'LB（L1）', 5: 'RB（R1）' };
const BTN_NAME: Record<number, string> = {
  6: 'LT（L2）', 7: 'RT（R2）', 8: 'View／Select', 9: 'Menu／Start', 10: '按下左搖桿（L3）', 11: '按下右搖桿（R3）',
};
export function padBtnName(btn: number): string {
  return btn <= 3 ? `${FACE[btn]}（PS：${FACE_PS[btn]}）` : BTN_NAME[btn] ?? `按鈕 ${btn}`;
}
export function padBindLabel(b: PadBind): string {
  return (b.mod ? `按住 ${PAD_MOD_NAME[b.mod].replace(/（.*）/, '')} ＋ ` : '') + padBtnName(b.btn);
}

export const PAD_BINDS: PadBind[] = [
  { mod: null, btn: 0, act: 'skill1' },
  { mod: null, btn: 1, act: 'skill2' },
  { mod: null, btn: 2, act: 'skill3' },
  { mod: null, btn: 3, act: 'skill4' },
  { mod: 4, btn: 0, act: 'item1' },
  { mod: 4, btn: 1, act: 'item2' },
  { mod: 4, btn: 2, act: 'item3' },
  { mod: 4, btn: 3, act: 'item4' },
  { mod: 5, btn: 0, act: 'autoHunt' },
  { mod: 5, btn: 1, act: 'bag' },
  { mod: 5, btn: 2, act: 'attrs' },
  { mod: 5, btn: 3, act: 'learn' },
  { mod: null, btn: 6, act: 'item5' },
  { mod: null, btn: 7, act: 'item6' },
  { mod: null, btn: 8, act: 'camHome' },
  { mod: null, btn: 9, act: 'Escape' },
];

const DEAD = 0.25;
const TRIGGER = 0.5;

export class GamepadInput {
  private prev: boolean[] = [];
  private dir: [number, number] = [0, 0];
  /** 右搖桿：轉視角（弧度／秒）、縮放 */
  onRotate: (rad: number) => void = () => {};
  onZoom: (ratio: number) => void = () => {};
  /** 手把接上／拔掉 */
  onConnect: (name: string, connected: boolean) => void = () => {};
  private last = performance.now();
  /** 動作中文名（由 main.ts 給，避免這裡依賴設定頁） */
  actionName: (a: KeyAction) => string = (a) => a;
  /** 現在能不能顯示提示（關卡進行中） */
  canHint: () => boolean = () => true;
  private hint: HTMLDivElement | null = null;
  private hintMod: PadMod = null;

  private showHint(mod: PadMod): void {
    if (!this.canHint()) mod = null;
    if (mod === this.hintMod) return;
    this.hintMod = mod;
    if (!this.hint) {
      this.hint = document.createElement('div');
      this.hint.className = 'pad-hint';
      document.body.appendChild(this.hint);
    }
    if (!mod) {
      this.hint.style.display = 'none';
      return;
    }
    this.hint.innerHTML = `<b>${PAD_MOD_NAME[mod]}</b>` + PAD_BINDS.filter((x) => x.mod === mod)
      .map((x) => `<span><i>${FACE[x.btn]}</i>${x.act === 'Escape' ? '暫停' : this.actionName(x.act)}</span>`).join('');
    this.hint.style.display = 'flex';
  }

  constructor() {
    window.addEventListener('gamepadconnected', (e) => this.onConnect(e.gamepad.id, true));
    window.addEventListener('gamepaddisconnected', (e) => {
      this.onConnect(e.gamepad.id, false);
      this.prev = [];
      this.dir = [0, 0];
    });
    const loop = () => {
      this.poll();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  /** 目前移動方向（畫面方向，-1..1）；沒有手把或沒推搖桿回傳 [0,0] */
  direction(): [number, number] {
    return this.dir;
  }

  private pad(): Gamepad | null {
    const list = navigator.getGamepads?.() ?? [];
    for (const g of list) if (g && g.connected) return g;
    return null;
  }

  private poll(): void {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const g = this.pad();
    if (!g) {
      this.dir = [0, 0];
      this.showHint(null);
      return;
    }
    // ---- 移動：左搖桿（有死區）、十字鍵（12 上 13 下 14 左 15 右）----
    let x = g.axes[0] ?? 0;
    let y = g.axes[1] ?? 0;
    const m = Math.hypot(x, y);
    if (m < DEAD) x = y = 0;
    else {
      const k = Math.min(1, (m - DEAD) / (1 - DEAD)) / m;
      x *= k;
      y *= k;
    }
    const b = (i: number) => !!g.buttons[i] && (g.buttons[i].pressed || g.buttons[i].value > TRIGGER);
    if (x === 0 && y === 0) {
      if (b(14)) x -= 1;
      if (b(15)) x += 1;
      if (b(12)) y -= 1;
      if (b(13)) y += 1;
    }
    this.dir = [x, y];

    // ---- 右搖桿：轉視角／縮放 ----
    const rx = g.axes[2] ?? 0;
    const ry = g.axes[3] ?? 0;
    if (Math.abs(rx) > DEAD) this.onRotate(rx * 2.2 * dt);
    if (Math.abs(ry) > DEAD) this.onZoom(Math.exp(ry * 1.2 * dt));

    // ---- 按鈕：只在「剛按下」時送一次；按住 LB／RB 時 A/B/X/Y 換成那一組 ----
    const mod: PadMod = b(4) ? 4 : b(5) ? 5 : null;
    this.showHint(mod);
    for (let i = 0; i < 16; i++) {
      const down = b(i);
      if (down && !this.prev[i]) {
        const bind = PAD_BINDS.find((x) => x.btn === i && (i <= 3 ? x.mod === mod : true));
        if (bind) {
          const code = bind.act === 'Escape' ? 'Escape' : settings().keys[bind.act];
          if (code) window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true }));
        }
      }
      this.prev[i] = down;
    }
  }
}
