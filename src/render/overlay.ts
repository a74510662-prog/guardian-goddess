// 疊在 3D 畫面上的 DOM 文字：傷害數字、血條、「僵直」標籤。
// 傷害數字用「格位」排列：同一個目標的數字由下往上一格一格放，保證不重疊。
// 2026-12-08：英雄頭上血條＋名稱、怪物頭上狀態小標；傷害數字依設定（全部／減少／無、透明度）。
import { settings } from '../settings';

export type NumberStyle = 'hero' | 'crit' | 'hurt' | 'statue' | 'heal' | 'dodge';

interface NumEl {
  el: HTMLDivElement;
  born: number;
  life: number;
}

interface Group {
  sx: number;
  sy: number;
  visible: boolean;
  slots: (NumEl | undefined)[];
}

const SLOT_HEIGHT = 30;
const MAX_SLOTS = 6;

export class Overlay {
  readonly el: HTMLDivElement;
  private readonly groups = new Map<number, Group>();
  private readonly bars = new Map<number, { root: HTMLDivElement; fill: HTMLDivElement; stun: HTMLDivElement; tags?: HTMLDivElement; tagHtml?: string }>();
  private readonly heroBars = new Map<number, { root: HTMLDivElement; name: HTMLDivElement; bar: HTMLDivElement; fill: HTMLDivElement; num: HTMLSpanElement; key: string }>();
  private readonly pool: HTMLDivElement[] = [];

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'overlay';
    parent.appendChild(this.el);
  }

  /** 更新某個目標（數字的錨點）的螢幕座標 */
  setAnchor(id: number, sx: number, sy: number, visible: boolean): void {
    let g = this.groups.get(id);
    if (!g) {
      g = { sx, sy, visible, slots: [] };
      this.groups.set(id, g);
    }
    g.sx = sx;
    g.sy = sy;
    g.visible = visible;
  }

  /** amount 給字串＝直接顯示文字（例：英雄閃避時的「閃避」「迴避」，2026-12-07） */
  spawnNumber(id: number, amount: number | string, style: NumberStyle, now: number): void {
    const g = this.groups.get(id);
    if (!g) return;
    // 設定「傷害數字」：無＝都不跳；減少＝一般命中不跳（暴擊、受傷、治療、閃避照跳）
    const mode = settings().dmgNumbers;
    if (mode === 'none' || (mode === 'less' && style === 'hero')) return;
    const word = typeof amount === 'string' ? amount : null;
    // 2026-12-06 使用者：傷害與治癒數字不顯示小數點（四捨五入；治療不到 1 就不跳）
    const n = word === null ? Math.round(amount as number) : 0;
    if (style === 'heal' && word === null && n < 1) return;
    // 找最低的空格；全滿就把最舊的提早移除
    let slot = g.slots.findIndex((s) => !s);
    if (slot === -1) {
      if (g.slots.length < MAX_SLOTS) slot = g.slots.length;
      else {
        let oldest = 0;
        for (let i = 1; i < g.slots.length; i++) if (g.slots[i]!.born < g.slots[oldest]!.born) oldest = i;
        this.release(g.slots[oldest]!);
        slot = oldest;
      }
    }
    const el = this.pool.pop() ?? document.createElement('div');
    el.className = `dmg dmg-${style}`;
    el.textContent = word ?? (style === 'heal' ? `+${n}` : `${n}`);
    this.el.appendChild(el);
    g.slots[slot] = { el, born: now, life: style === 'crit' ? 1.05 : 0.85 };
  }

  /** 頭上置中的大字（例：升級時的 LEVEL UP!），往上飄後淡出 */
  private readonly banners: { id: number; el: HTMLDivElement; born: number; life: number }[] = [];
  spawnBanner(id: number, text: string, cls: string, now: number, life = 1.6): void {
    // 一次升好幾級時只顯示一個（同一目標同一行字 0.3 秒內不重複）
    if (this.banners.some((b) => b.id === id && b.el.textContent === text && now - b.born < 0.3)) return;
    const el = document.createElement('div');
    el.className = `head-banner ${cls}`;
    el.textContent = text;
    this.el.appendChild(el);
    this.banners.push({ id, el, born: now, life });
  }

  private release(n: NumEl): void {
    n.el.remove();
    this.pool.push(n.el);
  }

  /** 敵人血條＋僵直標籤 */
  /** level：野怪等級（有給就一直顯示血條，左邊標 Lv） */
  setBar(id: number, sx: number, sy: number, ratio: number, stunned: boolean, visible: boolean, level?: number, tags = ''): void {
    let b = this.bars.get(id);
    if (!b) {
      const root = document.createElement('div');
      root.className = 'hpbar';
      const fill = document.createElement('div');
      fill.className = 'hpbar-fill';
      const stun = document.createElement('div');
      stun.className = 'stun-tag';
      stun.textContent = '僵直';
      root.append(fill, stun);
      if (level !== undefined) {
        const lv = document.createElement('div');
        lv.className = 'lv-tag';
        root.append(lv);
      }
      this.el.appendChild(root);
      b = { root, fill, stun };
      this.bars.set(id, b);
    }
    const show = visible && (ratio < 0.999 || stunned || level !== undefined || tags !== '');
    b.root.style.display = show ? 'block' : 'none';
    if (!show) return;
    if (tags !== (b.tagHtml ?? '')) {
      if (!b.tags) {
        b.tags = document.createElement('div');
        b.tags.className = 'st-tags';
        b.root.append(b.tags);
      }
      b.tags.innerHTML = tags;
      b.tagHtml = tags;
    }
    b.root.style.transform = `translate3d(${sx - 22}px, ${sy}px, 0)`;
    b.fill.style.width = `${Math.max(0, ratio) * 100}%`;
    b.fill.style.background = ratio > 0.5 ? '#5fd35a' : ratio > 0.25 ? '#f0c22e' : '#f0482e';
    b.stun.style.display = stunned ? 'block' : 'none';
    // 野怪等級會跟著波數升級，文字要跟著換
    if (level !== undefined) {
      const lv = b.root.querySelector('.lv-tag');
      const txt = `Lv${level}`;
      if (lv && lv.textContent !== txt) lv.textContent = txt;
    }
  }

  private readonly labels = new Map<string, HTMLDivElement>();

  /** 點到哪個名牌（2026-12-05：手機點名牌也能開 NPC）；pad＝四周放寬的像素 */
  labelAt(x: number, y: number, pad = 0): string | null {
    for (const [key, el] of this.labels) {
      if (el.style.display === 'none') continue;
      const r = el.getBoundingClientRect();
      if (x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad) return key;
    }
    return null;
  }

  /** NPC 名牌（hover 時發亮） */
  setLabel(key: string, text: string, sx: number, sy: number, visible: boolean, highlight: boolean): void {
    let el = this.labels.get(key);
    if (!el) {
      el = document.createElement('div');
      el.className = 'npc-label';
      el.textContent = text;
      this.el.appendChild(el);
      this.labels.set(key, el);
    }
    if (el.textContent !== text) el.textContent = text;
    el.style.display = visible ? 'block' : 'none';
    el.classList.toggle('hl', highlight);
    el.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -100%)`;
  }

  /** 英雄頭上血條（2026-12-08 使用者）：bar＝顯示血條、num＝血條上的數字、name＝名稱（空字串＝不顯示） */
  setHeroBar(id: number, sx: number, sy: number, ratio: number, hp: number, maxHp: number, bar: boolean, num: boolean, name: string, local: boolean, visible: boolean): void {
    let b = this.heroBars.get(id);
    if (!b) {
      const root = document.createElement('div');
      root.className = 'hero-head';
      const nameEl = document.createElement('div');
      nameEl.className = 'hero-head-name';
      const barEl = document.createElement('div');
      barEl.className = 'hero-head-bar';
      const fill = document.createElement('div');
      fill.className = 'hero-head-fill';
      const numEl = document.createElement('span');
      numEl.className = 'hero-head-num';
      barEl.append(fill, numEl);
      root.append(nameEl, barEl);
      this.el.appendChild(root);
      b = { root, name: nameEl, bar: barEl, fill, num: numEl, key: '' };
      this.heroBars.set(id, b);
    }
    b.root.style.display = visible ? 'flex' : 'none';
    if (!visible) return;
    b.root.classList.toggle('local', local);
    b.root.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -100%)`;
    const key = `${bar ? 1 : 0}${num ? 1 : 0}|${name}|${hp}/${maxHp}`;
    if (key === b.key) return;
    b.key = key;
    b.name.style.display = name ? '' : 'none';
    if (b.name.textContent !== name) b.name.textContent = name;
    b.bar.style.display = bar ? '' : 'none';
    b.bar.classList.toggle('with-num', num);
    b.fill.style.width = `${Math.max(0, Math.min(1, ratio)) * 100}%`;
    b.fill.className = `hero-head-fill${ratio <= 0.25 ? ' low' : ratio <= 0.5 ? ' mid' : ''}`;
    b.num.style.display = num ? '' : 'none';
    b.num.textContent = `${hp} / ${maxHp}`;
  }

  hideHeroBar(id: number): void {
    const b = this.heroBars.get(id);
    if (b) b.root.style.display = 'none';
  }

  removeBar(id: number): void {
    const b = this.bars.get(id);
    if (b) {
      b.root.remove();
      this.bars.delete(id);
    }
  }

  update(now: number): void {
    const dmgAlpha = settings().dmgAlpha;
    for (const [id, g] of this.groups) {
      let alive = 0;
      for (let i = 0; i < g.slots.length; i++) {
        const n = g.slots[i];
        if (!n) continue;
        const t = now - n.born;
        if (t >= n.life) {
          this.release(n);
          g.slots[i] = undefined;
          continue;
        }
        alive++;
        // 彈出：0.12 秒內從 1.6 倍縮回 1 倍；最後 0.25 秒淡出
        const pop = t < 0.12 ? 1.6 - (t / 0.12) * 0.6 : 1;
        const fade = Math.min(1, (n.life - t) / 0.25);
        const x = g.sx + 26;
        const y = g.sy - i * SLOT_HEIGHT;
        n.el.style.transform = `translate3d(${x}px, ${y}px, 0) translate(0, -50%) scale(${pop})`;
        n.el.style.opacity = g.visible ? String(fade * dmgAlpha) : '0';
      }
      while (g.slots.length > 0 && !g.slots[g.slots.length - 1]) g.slots.pop();
      if (alive === 0 && g.slots.length === 0 && !this.liveAnchors.has(id)) this.groups.delete(id);
    }
    for (let i = this.banners.length - 1; i >= 0; i--) {
      const b = this.banners[i];
      const t = now - b.born;
      const g = this.groups.get(b.id);
      if (t >= b.life || !g) {
        b.el.remove();
        this.banners.splice(i, 1);
        continue;
      }
      // 0.15 秒內從 0.4 倍彈到 1.15 倍再回 1 倍；慢慢往上飄；最後 0.35 秒淡出
      const pop = t < 0.15 ? 0.4 + (t / 0.15) * 0.75 : t < 0.3 ? 1.15 - ((t - 0.15) / 0.15) * 0.15 : 1;
      const fade = Math.min(1, (b.life - t) / 0.35);
      const y = g.sy - 34 - t * 22;
      b.el.style.transform = `translate3d(${g.sx}px, ${y}px, 0) translate(-50%, -100%) scale(${pop})`;
      b.el.style.opacity = g.visible ? String(fade) : '0';
    }
    this.liveAnchors.clear();
  }

  /** 這一幀還活著的目標（沒有數字時也保留錨點） */
  private readonly liveAnchors = new Set<number>();
  markLive(id: number): void {
    this.liveAnchors.add(id);
  }

  clear(): void {
    for (const g of this.groups.values()) for (const n of g.slots) if (n) this.release(n);
    this.groups.clear();
    for (const id of [...this.bars.keys()]) this.removeBar(id);
    for (const b of this.heroBars.values()) b.root.remove();
    this.heroBars.clear();
  }
}
