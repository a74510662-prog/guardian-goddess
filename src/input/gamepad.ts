// 遊戲手把（2026-12-08 使用者：新增手把操作）。
// 用瀏覽器 Gamepad API（標準配置：Xbox／PS／Switch Pro 經瀏覽器都會轉成同一套按鈕編號）。
// 做法：左搖桿／十字鍵＝移動方向（交給 InputManager.direction()）；
// 其他按鈕＝「按下那一刻」送出一個對應快捷鍵的 keydown，沿用 main.ts 的鍵盤處理
// （所以配點模式 QWER 升級、設定頁改鍵等規則全部自動適用）。
// 右搖桿：左右＝轉視角、上下＝拉近拉遠。

import { settings, type KeyAction } from '../settings';

/** 標準配置按鈕編號 → 動作（'Escape'＝暫停／關閉） */
export const PAD_BUTTONS: { btn: number; act: KeyAction | 'Escape'; label: string }[] = [
  { btn: 0, act: 'skill1', label: 'A（PS：✕）' },
  { btn: 1, act: 'skill2', label: 'B（PS：○）' },
  { btn: 2, act: 'skill3', label: 'X（PS：□）' },
  { btn: 3, act: 'skill4', label: 'Y（PS：△）' },
  { btn: 4, act: 'learn', label: 'LB（L1）' },
  { btn: 5, act: 'autoHunt', label: 'RB（R1）' },
  { btn: 6, act: 'item1', label: 'LT（L2）' },
  { btn: 7, act: 'item2', label: 'RT（R2）' },
  { btn: 8, act: 'bag', label: 'View／Select（Share）' },
  { btn: 9, act: 'Escape', label: 'Menu／Start（Options）' },
  { btn: 10, act: 'attrs', label: '按下左搖桿（L3）' },
  { btn: 11, act: 'camHome', label: '按下右搖桿（R3）' },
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

    // ---- 按鈕：只在「剛按下」時送一次 ----
    for (const { btn, act } of PAD_BUTTONS) {
      const now = b(btn);
      if (now && !this.prev[btn]) {
        const code = act === 'Escape' ? 'Escape' : settings().keys[act];
        if (code) window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true }));
      }
      this.prev[btn] = now;
    }
  }
}
