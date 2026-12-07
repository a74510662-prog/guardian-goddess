// 輸入層：鍵盤（方向鍵；2026-12-03 取消 WASD，讓 QWER 給技能用）＋手機虛擬搖桿，只輸出「移動方向」，
// 再由主迴圈包成指令交給規則層。畫面座標：x 往右、y 往下（對應地圖的 +y）。

import { settings } from '../settings';

export class InputManager {
  private readonly keys = new Set<string>();
  private joyActive = false;
  private joyId = -1;
  private joyX = 0;
  private joyY = 0;
  private originX = 0;
  private originY = 0;
  private readonly base: HTMLDivElement;
  private readonly knob: HTMLDivElement;
  private readonly radius = 56;
  private mouseHeld = false;
  private mouseX = 0;
  private mouseY = 0;
  enabled = true;
  /** 滑鼠左鍵按下時先問：是否點到可互動物件（回傳 true 就不移動） */
  pickHandler: (x: number, y: number, touch?: boolean) => boolean = () => false;
  /** 雙指手勢（2026-12-06 使用者：手機平板調視距、轉視角）：縮放倍率（>1 拉遠）、旋轉（弧度）、兩指輕點＝轉回預設 */
  onPinchZoom: (ratio: number) => void = () => {};
  onTwist: (rad: number) => void = () => {};
  onTwoFingerTap: () => void = () => {};

  private clickPos: [number, number] | null = null;
  /** 取出最近一次左鍵點地面的螢幕座標（快速點一下、同一格畫面內就放開也抓得到） */
  takeClick(): [number, number] | null {
    const c = this.clickPos;
    this.clickPos = null;
    return this.enabled ? c : null;
  }

  /** 滑鼠左鍵按住時的螢幕座標；沒按住回傳 null */
  mouseScreen(): [number, number] | null {
    return this.enabled && this.mouseHeld ? [this.mouseX, this.mouseY] : null;
  }

  /** 停止所有輸入（暫停、結束時用） */
  release(): void {
    this.keys.clear();
    this.mouseHeld = false;
    this.clickPos = null;
  }

  constructor(surface: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (isMoveKey(e.code) && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
        this.keys.add(e.code);
        e.preventDefault();
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    // 浮動式搖桿：在畫面左側 60% 任意位置按下就出現
    this.base = document.createElement('div');
    this.base.className = 'joy-base';
    this.knob = document.createElement('div');
    this.knob.className = 'joy-knob';
    this.base.appendChild(this.knob);
    surface.appendChild(this.base);

    // 滑鼠：按住左鍵，英雄朝游標方向移動
    surface.addEventListener('contextmenu', (e) => e.preventDefault());
    surface.addEventListener('pointerdown', (e) => {
      if (!this.enabled || e.pointerType !== 'mouse' || e.button !== 0) return;
      // 點到商人、女神等可互動物件時，不當作移動
      if (this.pickHandler(e.clientX, e.clientY)) return;
      this.mouseHeld = true;
      this.clickPos = [e.clientX, e.clientY];
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
      try {
        surface.setPointerCapture(e.pointerId);
      } catch {
        // 忽略
      }
    });
    surface.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
    });
    const mouseUp = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') this.mouseHeld = false;
    };
    surface.addEventListener('pointerup', mouseUp);
    surface.addEventListener('pointercancel', mouseUp);
    window.addEventListener('blur', () => (this.mouseHeld = false));

    // 2026-12-05 使用者：手機、平板點不到 NPC → 觸控「輕點」（移動不到 14px、0.4 秒內放開）當作點選
    const taps = new Map<number, { x: number; y: number; t: number }>();
    surface.addEventListener('pointerdown', (e) => {
      if (!this.enabled || e.pointerType === 'mouse' || this.gesture) return;
      taps.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now() });
    });
    const tapEnd = (e: PointerEvent) => {
      const tp = taps.get(e.pointerId);
      taps.delete(e.pointerId);
      if (!tp || !this.enabled || e.type !== 'pointerup') return;
      if (Math.hypot(e.clientX - tp.x, e.clientY - tp.y) > 14 || performance.now() - tp.t > 400) return;
      if (this.pickHandler(tp.x, tp.y, true)) return;
      // 2026-12-05 使用者：手機平板可以點螢幕移動 → 輕點地面＝走到那裡（和滑鼠點一下一樣）
      const el = document.elementFromPoint(tp.x, tp.y);
      if (el && ((el.tagName === 'CANVAS' && !el.classList.contains('minimap')) || el.closest('.overlay'))) this.clickPos = [tp.x, tp.y];
    };
    surface.addEventListener('pointerup', tapEnd);
    surface.addEventListener('pointercancel', tapEnd);

    surface.addEventListener('pointerdown', (e) => {
      if (!this.enabled || e.pointerType === 'mouse' || this.joyActive || this.gesture || this.touches.size > 1) return;
      if (e.clientX > surface.clientWidth * 0.6) return;
      this.joyActive = true;
      this.joyId = e.pointerId;
      this.originX = e.clientX;
      this.originY = e.clientY;
      this.joyX = this.joyY = 0;
      this.base.style.display = 'block';
      this.base.style.transform = `translate(${e.clientX - 70}px, ${e.clientY - 70}px)`;
      this.knob.style.transform = 'translate(0px, 0px)';
      try {
        surface.setPointerCapture(e.pointerId);
      } catch {
        // 某些瀏覽器不支援，忽略
      }
    });
    surface.addEventListener('pointermove', (e) => {
      if (!this.joyActive || e.pointerId !== this.joyId) return;
      let dx = e.clientX - this.originX;
      let dy = e.clientY - this.originY;
      const len = Math.hypot(dx, dy);
      if (len > this.radius) {
        dx = (dx / len) * this.radius;
        dy = (dy / len) * this.radius;
      }
      this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
      // 小於 15% 的晃動視為沒推；推超過 85% 視為全速
      const mag = Math.min(1, len / this.radius);
      const eff = mag < 0.15 ? 0 : Math.min(1, (mag - 0.15) / 0.7);
      this.joyX = len > 0 ? (dx / Math.min(len, this.radius)) * eff : 0;
      this.joyY = len > 0 ? (dy / Math.min(len, this.radius)) * eff : 0;
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== this.joyId) return;
      this.joyActive = false;
      this.joyId = -1;
      this.joyX = this.joyY = 0;
      this.base.style.display = 'none';
    };
    surface.addEventListener('pointerup', end);
    surface.addEventListener('pointercancel', end);

    // ---- 雙指手勢：捏合縮放、轉動旋轉、兩指輕點轉回預設 ----
    // 第二根手指放上去就收起搖桿、取消輕點；兩指都放開才恢復移動，避免縮放時角色亂走
    surface.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.touches.size === 2 && !this.gesture) {
        const [a, b] = [...this.touches.values()];
        const dist = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
        this.gesture = { dist, ang: Math.atan2(b.y - a.y, b.x - a.x), t0: performance.now(), moved: 0, startDist: dist };
        this.joyActive = false;
        this.joyId = -1;
        this.joyX = this.joyY = 0;
        this.base.style.display = 'none';
        taps.clear();
        this.clickPos = null;
      }
    });
    surface.addEventListener('pointermove', (e) => {
      const tp = this.touches.get(e.pointerId);
      if (!tp) return;
      const g = this.gesture;
      if (g) g.moved += Math.hypot(e.clientX - tp.x, e.clientY - tp.y);
      tp.x = e.clientX;
      tp.y = e.clientY;
      if (!g || this.touches.size < 2 || !this.enabled) return;
      const [a, b] = [...this.touches.values()];
      const dist = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      let da = ang - g.ang;
      if (da > Math.PI) da -= Math.PI * 2;
      if (da < -Math.PI) da += Math.PI * 2;
      this.onPinchZoom(g.dist / dist);
      this.onTwist(da);
      g.dist = dist;
      g.ang = ang;
    });
    const touchEnd = (e: PointerEvent) => {
      if (!this.touches.delete(e.pointerId)) return;
      const g = this.gesture;
      if (g && this.touches.size === 0) {
        this.gesture = null;
        // 兩指輕點：0.3 秒內放開、幾乎沒移動
        if (e.type === 'pointerup' && performance.now() - g.t0 < 300 && g.moved < 24 && this.enabled) this.onTwoFingerTap();
      }
    };
    surface.addEventListener('pointerup', touchEnd);
    surface.addEventListener('pointercancel', touchEnd);
  }

  private readonly touches = new Map<number, { x: number; y: number }>();
  private gesture: { dist: number; ang: number; t0: number; moved: number; startDist: number } | null = null;

  /** 搖桿或鍵盤的移動方向（未正規化，規則層會修正斜走速度）；滑鼠方向由主程式換算 */
  direction(): [number, number] {
    if (!this.enabled) return [0, 0];
    if (this.joyActive && (this.joyX !== 0 || this.joyY !== 0)) return [this.joyX, this.joyY];
    let x = 0;
    let y = 0;
    // 2026-12-08：移動鍵可在設定頁改（預設方向鍵）
    const k = settings().keys;
    if (this.keys.has(k.moveLeft)) x -= 1;
    if (this.keys.has(k.moveRight)) x += 1;
    if (this.keys.has(k.moveUp)) y -= 1;
    if (this.keys.has(k.moveDown)) y += 1;
    return [x, y];
  }
}

function isMoveKey(code: string): boolean {
  const k = settings().keys;
  return code === k.moveUp || code === k.moveDown || code === k.moveLeft || code === k.moveRight;
}
