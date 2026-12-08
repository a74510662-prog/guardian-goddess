// 介面上的角色待機動畫（2026-12-08 使用者：出征頁選英雄卡＋總覽大圖播正面待機）
// 用法：元素加上 idleAnimAttrs(角色圖, 起始格)，畫好 DOM 後呼叫 startIdleAnims()。
// 每格 0.4 秒＋交叉淡化（兩層疊圖，每格最後 35% 的時間淡到下一格）；圖以「contain、靠底置中」縮放，和原本縮圖一樣。
// 沒有多格待機圖的角色不會加屬性（維持原本的靜態縮圖）。
import { SPRITES, type HeroSkin } from '../assets/manifest';

const FRAME_MS = 400;
const BLEND = 0.35;

/** 給元素的屬性字串；單張圖、3D 模型外觀（用靜態縮圖）回傳空字串 */
export function idleAnimAttrs(skin: HeroSkin, phase = 0): string {
  if (skin.thumb) return '';
  const a = SPRITES[skin.sprite] as { url: string; frames?: number };
  const n = a.frames ?? 1;
  if (n <= 1) return '';
  return ` data-idle="${a.url}" data-frames="${n}" data-phase="${phase}"`;
}

let running = false;

/** 開始（或繼續）播放畫面上所有 [data-idle] 元素；沒有元素時自己停掉 */
export function startIdleAnims(): void {
  if (running) return;
  running = true;
  requestAnimationFrame(tick);
}

function tick(now: number): void {
  const els = document.querySelectorAll<HTMLElement>('[data-idle]');
  if (!els.length) {
    running = false;
    return;
  }
  for (const el of els) draw(el, now);
  requestAnimationFrame(tick);
}

function draw(el: HTMLElement, now: number): void {
  // 看不到（所在頁面被隱藏）就不算
  const w = el.clientWidth;
  const h = el.clientHeight;
  if (!w || !h) return;
  let a = el.firstElementChild as HTMLElement | null;
  if (!a || !a.classList.contains('idle-layer')) {
    const url = el.dataset.idle!;
    a = document.createElement('i');
    const b = document.createElement('i');
    a.className = b.className = 'idle-layer';
    a.style.backgroundImage = b.style.backgroundImage = `url(${url})`;
    el.prepend(a, b);
    el.style.backgroundImage = 'none';
  }
  const b = a.nextElementSibling as HTMLElement;
  const n = +el.dataset.frames!;
  const t = now / FRAME_MS + +(el.dataset.phase ?? 0);
  const f = Math.floor(t) % n;
  const frac = t - Math.floor(t);
  const k = Math.max(0, Math.min(1, (frac - (1 - BLEND)) / BLEND));
  const s = Math.min(w, h);
  const ox = (w - s) / 2;
  const oy = h - s;
  // 每層剛好是一格大小的正方形（不然左右會露出相鄰的格子）
  for (const [layer, fr] of [[a, f], [b, (f + 1) % n]] as [HTMLElement, number][]) {
    const st = layer.style;
    st.left = `${ox}px`;
    st.top = `${oy}px`;
    st.width = st.height = `${s}px`;
    st.backgroundSize = `${s * n}px ${s}px`;
    st.backgroundPosition = `${-fr * s}px 0`;
  }
  b.style.opacity = String(k * k * (3 - 2 * k));
}
