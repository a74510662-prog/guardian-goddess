// 小地圖（2026-12-05 使用者：優化精細度）
// - 地形（草地紋理、森林每棵樹和岩石、道路、王都石地、城牆、溫泉、野區空地）只畫一次存起來
// - 每幀畫：女神（縮圖＋血量環）、商人（縮圖）、野怪據點（縮圖＋刷新倒數）、敵人（紅點）、Boss（縮圖）、英雄（縮圖）
import { SPRITES, TOMBSTONE_MAP_ICON } from '../assets/manifest';
import { packUrl } from '../assets/packs';
import { CAMP } from '../core/data/enemies';
import { FOREST_DECOR, MAP_ROYAL_CITY } from '../core/data/map';
import type { GameState } from '../core/types';
import type { GameView } from '../render/view';

const map = MAP_ROYAL_CITY;

/** 圖片快取（還沒載好就先不畫） */
const imgs = new Map<string, HTMLImageElement>();
function img(url: string): HTMLImageElement {
  let i = imgs.get(url);
  if (!i) {
    i = new Image();
    i.src = url;
    imgs.set(url, i);
  }
  return i;
}
const ready = (i: HTMLImageElement) => i.complete && i.naturalWidth > 0;

const NPC_THUMB: Record<string, string> = {
  item: packUrl('human', 'npcs', 'npc_item_thumb.webp'),
  weapon: packUrl('human', 'npcs', 'npc_weapon_thumb.webp'),
  armor: packUrl('human', 'npcs', 'npc_armor_thumb.webp'),
  accessory: packUrl('human', 'npcs', 'npc_accessory_thumb.webp'),
};
const GODDESS_THUMB = packUrl('human', 'guardian', 'radiance_goddess_thumb.webp');

/** 多格動作圖：取第一格（Boss、野怪用） */
const SHEET: Record<string, { url: string; frames: number }> = {
  boss: SPRITES.orcWarrior,
  crystalBoar: SPRITES.crystalBoar,
  mossWolf: SPRITES.mossWolf,
  boarKing: SPRITES.boarKing,
} as unknown as Record<string, { url: string; frames: number }>;

export interface MinimapXform {
  k: number;
  X: (x: number) => number;
  Y: (y: number) => number;
}

export class MinimapPainter {
  private bg: HTMLCanvasElement | null = null;
  heroPortrait: (heroId: number) => string | undefined = () => undefined;
  /** 女神剛被打：1＝剛被打，慢慢降到 0（2026-12-05 使用者：受攻擊時地圖上閃紅色光圈） */
  statueHit = 0;

  private readonly canvas: HTMLCanvasElement;
  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
  }

  xform(): MinimapXform {
    const W = this.canvas.width;
    const H = this.canvas.height;
    const B = map.bounds;
    const cx = (B.x0 + B.x1) / 2;
    const cy = (B.y0 + B.y1) / 2;
    const k = Math.min(W / (B.x1 - B.x0 + 3), H / (B.y1 - B.y0 + 3));
    return { k, X: (x) => W / 2 + (x - cx) * k, Y: (y) => H / 2 + (y - cy) * k };
  }

  /** 地形底圖（只畫一次） */
  private background(): HTMLCanvasElement {
    if (this.bg) return this.bg;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d')!;
    const { k, X, Y } = this.xform();
    const u = H / 300;
    const B = map.bounds;
    let seed = 12345;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

    // 外框（地圖外）
    g.fillStyle = '#1c2a16';
    g.fillRect(0, 0, W, H);
    // 草地＋紋理
    const gx = X(B.x0);
    const gy = Y(B.y0);
    const gw = (B.x1 - B.x0) * k;
    const gh = (B.y1 - B.y0) * k;
    g.fillStyle = '#4a7a32';
    g.fillRect(gx, gy, gw, gh);
    for (let i = 0; i < 2600; i++) {
      const x = gx + rnd() * gw;
      const y = gy + rnd() * gh;
      g.fillStyle = rnd() < 0.5 ? 'rgba(120,170,70,0.25)' : 'rgba(30,60,20,0.22)';
      g.fillRect(x, y, 1.5 * u, 1.5 * u);
    }
    // 野區空地（泥土）
    for (const cp of map.camps) {
      const r = cp.r * k;
      const grd = g.createRadialGradient(X(cp.x), Y(cp.y), r * 0.2, X(cp.x), Y(cp.y), r);
      grd.addColorStop(0, '#9a7a50');
      grd.addColorStop(0.8, '#86683f');
      grd.addColorStop(1, 'rgba(110,90,50,0)');
      g.fillStyle = grd;
      g.beginPath();
      g.arc(X(cp.x), Y(cp.y), r, 0, Math.PI * 2);
      g.fill();
    }
    // 道路：深色路肩＋土色路面＋中間淺色
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const lane = (w: number, col: string) => {
      g.strokeStyle = col;
      g.lineWidth = w;
      map.lanes.forEach((ln, li) => {
        g.beginPath();
        g.moveTo(X(map.spawns[li].x), Y(map.spawns[li].y));
        for (const p of ln) g.lineTo(X(p.x), Y(p.y));
        g.lineTo(X(map.statue.x), Y(map.statue.y));
        g.stroke();
      });
    };
    // 小門 → 野區的小徑（2026-12-08）
    g.strokeStyle = '#9a7c50';
    g.lineWidth = Math.max(1.5 * u, 1.6 * k);
    for (const q of map.posterns) {
      g.beginPath();
      g.moveTo(X(q.x), Y(q.y));
      g.lineTo(X(q.toward.x), Y(q.toward.y));
      g.stroke();
    }
    lane(map.laneWidth * k + 2 * u, '#5a4a30');
    lane(map.laneWidth * k, '#b89a68');
    lane(map.laneWidth * k * 0.35, 'rgba(220,200,150,0.35)');
    // 王都石地＋磚紋
    const C = map.corner;
    const WC = map.wallC;
    const A = (a: number) => a - Math.PI / 2;
    g.save();
    g.beginPath();
    g.moveTo(X(C.x), Y(C.y));
    g.arc(X(WC.x), Y(WC.y), map.wallR * k, A(map.wallA0), A(map.wallA1));
    g.closePath();
    g.fillStyle = '#9a8e76';
    g.fill();
    g.clip();
    g.strokeStyle = 'rgba(60,50,35,0.25)';
    g.lineWidth = 0.8 * u;
    const step = 2.2 * k;
    for (let y = 0; y < H; y += step) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(W, y);
      g.stroke();
      for (let x = (y / step) % 2 ? 0 : step / 2; x < W; x += step) {
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x, y + step);
        g.stroke();
      }
    }
    g.restore();
    // 溫泉：石頭邊＋水面漸層
    const sp = map.spring;
    g.fillStyle = '#8a8278';
    g.beginPath();
    g.arc(X(sp.x), Y(sp.y), sp.r * k + 2.2 * u, 0, Math.PI * 2);
    g.fill();
    const wg = g.createRadialGradient(X(sp.x) - sp.r * k * 0.3, Y(sp.y) - sp.r * k * 0.3, 1, X(sp.x), Y(sp.y), sp.r * k);
    wg.addColorStop(0, '#c8fbff');
    wg.addColorStop(0.5, '#5fd6e6');
    wg.addColorStop(1, '#2a9ab8');
    g.fillStyle = wg;
    g.beginPath();
    g.arc(X(sp.x), Y(sp.y), sp.r * k, 0, Math.PI * 2);
    g.fill();
    // 城牆（城門留空）：深色底＋淺色牆頂
    // 開口：三個城門＋兩個小門（2026-12-08），[角度, 半寬角度]
    const ang = (p: { x: number; y: number }) => Math.atan2(p.x - WC.x, WC.y - p.y);
    const gaps: [number, number][] = [
      ...map.gates.map((gt) => [ang(gt), map.gateHalf / map.wallR] as [number, number]),
      ...map.posterns.map((q) => [ang(q), map.posternHalf / map.wallR] as [number, number]),
    ].sort((a, b) => a[0] - b[0]);
    for (const [w, col] of [[4.5 * u, '#3a342a'], [2.5 * u, '#e0d6c2']] as const) {
      g.strokeStyle = col;
      g.lineWidth = w;
      g.lineCap = 'butt';
      let a0 = map.wallA0;
      for (const [ga, gw2] of [...gaps, [map.wallA1 + 1, 1] as [number, number]]) {
        g.beginPath();
        g.arc(X(WC.x), Y(WC.y), map.wallR * k, A(a0), A(Math.min(map.wallA1, ga - gw2)));
        g.stroke();
        a0 = ga + gw2;
      }
    }
    // 森林：每棵樹、灌木、岩石（只畫有碰撞的；照位置由上往下畫，比較有層次）
    const solids = FOREST_DECOR.filter((d) => d.r > 0).sort((a, b) => a.y - b.y);
    for (const d of solids) {
      const x = X(d.x);
      const y = Y(d.y);
      if (d.art.startsWith('tree')) {
        const r = Math.max(2.2 * u, (d.r + 0.9) * k);
        const dark = d.art === 'tree_pine' ? '#1f4a2a' : '#25521e';
        const lite = d.art === 'tree_pine' ? '#3f7a48' : d.art === 'tree_birch' ? '#8ab848' : '#5c9a34';
        g.fillStyle = 'rgba(0,0,0,0.28)';
        g.beginPath();
        g.arc(x + r * 0.25, y + r * 0.3, r, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = dark;
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = lite;
        g.beginPath();
        g.arc(x - r * 0.25, y - r * 0.3, r * 0.55, 0, Math.PI * 2);
        g.fill();
      } else if (d.art.startsWith('rock')) {
        const r = Math.max(1.6 * u, d.r * k);
        g.fillStyle = '#5e5a52';
        g.beginPath();
        g.ellipse(x, y, r, r * 0.8, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#a8a294';
        g.beginPath();
        g.ellipse(x - r * 0.2, y - r * 0.25, r * 0.5, r * 0.35, 0, 0, Math.PI * 2);
        g.fill();
      } else if (d.art.startsWith('bush')) {
        const r = Math.max(1.5 * u, d.r * k);
        g.fillStyle = '#3a6e26';
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fill();
        if (d.art === 'bush_berry') {
          g.fillStyle = '#d84040';
          g.fillRect(x - 0.5 * u, y - 0.5 * u, 1.2 * u, 1.2 * u);
        }
      } else {
        // 樹樁、倒木
        g.fillStyle = '#6a4a2a';
        const hw = ((d.half ?? 0) + d.r) * k;
        g.fillRect(x - hw, y - d.r * k * 0.6, hw * 2, d.r * k * 1.2);
      }
    }
    // 三個敵營（出怪點）
    for (const s of map.spawns) {
      g.fillStyle = '#4a2a20';
      g.beginPath();
      g.arc(X(s.x), Y(s.y), 6 * u, 0, Math.PI * 2);
      g.fill();
    }
    this.bg = c;
    return c;
  }

  /** 圓形縮圖：圖片 cover 填滿、外框顏色 */
  private disc(g: CanvasRenderingContext2D, x: number, y: number, r: number, border: string, src?: HTMLImageElement,
    sheet?: { frames: number }, opts: { grey?: boolean; bw?: number; top?: number } = {}): void {
    g.save();
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fillStyle = '#1a1a1a';
    g.fill();
    if (src && ready(src)) {
      g.clip();
      const fw = src.naturalWidth / (sheet?.frames ?? 1);
      const fh = src.naturalHeight;
      // 取上半身附近（top＝從圖的哪裡開始取，比例）
      const top = opts.top ?? 0;
      const side = Math.min(fw, fh * (1 - top));
      const sx = (fw - side) / 2;
      const sy = fh * top;
      if (opts.grey) g.filter = 'grayscale(1) brightness(0.6)';
      g.drawImage(src, sx, sy, side, side, x - r, y - r, r * 2, r * 2);
      g.filter = 'none';
    }
    g.restore();
    g.strokeStyle = border;
    g.lineWidth = opts.bw ?? 2;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.stroke();
  }

  draw(s: GameState, view: GameView, localHeroId: number, target: [number, number] | null): void {
    const g = this.canvas.getContext('2d')!;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const u = H / 300;
    const { X, Y } = this.xform();
    g.clearRect(0, 0, W, H);
    g.drawImage(this.background(), 0, 0);
    const pulse = 0.5 + Math.sin(view.vt * 8) * 0.5;

    // 出怪中的路：在路上疊一層閃紅
    if (s.wave.phase === 'spawning') {
      const active = new Set(s.wave.queue.map((q) => q.gate));
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.strokeStyle = `rgba(255,60,40,${0.1 + pulse * 0.18})`;
      g.lineWidth = map.laneWidth * this.xform().k;
      map.lanes.forEach((ln, li) => {
        if (!active.has(li)) return;
        g.beginPath();
        g.moveTo(X(map.spawns[li].x), Y(map.spawns[li].y));
        for (const p of ln) g.lineTo(X(p.x), Y(p.y));
        g.stroke();
      });
      for (const sp of map.spawns) {
        g.fillStyle = `rgba(230,60,40,${0.4 + pulse * 0.6})`;
        g.beginPath();
        g.arc(X(sp.x), Y(sp.y), 4.5 * u, 0, Math.PI * 2);
        g.fill();
      }
    }

    // 野怪據點：縮圖＋刷新倒數
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const cp of map.camps) {
      const kind = CAMP.mobs[cp.id].kind;
      const alive = s.enemies.filter((e) => e.camp?.campId === cp.id && e.hp > 0).length;
      const pend = s.campRespawns.filter((r) => r.campId === cp.id).map((r) => r.at - s.time);
      const sh = SHEET[kind];
      const r = (cp.danger ? 9 : 7.5) * u;
      const x = X(cp.x);
      const y = Y(cp.y);
      const areaR = cp.r * this.xform().k; // 野區空地在小地圖上的半徑
      const timing = pend.length > 0;
      // 倒數中：縮圖淡一點，讓大字看得清楚
      g.globalAlpha = timing ? 0.45 : 1;
      this.disc(g, x, y, r, alive ? (cp.danger ? '#ff6a4a' : '#ffd060') : '#777', img(sh.url), sh, { grey: alive === 0, bw: 1.6 * u, top: 0.15 });
      g.globalAlpha = 1;
      if (timing) {
        // 刷新秒數：大字，寬度剛好貼齊野區範圍（2026-12-05 使用者）
        const t = Math.ceil(Math.max(0, Math.min(...pend)));
        const txt = `${t}`;
        let fs = areaR * 1.25;
        g.font = `900 ${fs}px sans-serif`;
        const tw = g.measureText(txt).width;
        if (tw > areaR * 1.8) fs *= (areaR * 1.8) / tw;
        g.font = `900 ${fs}px sans-serif`;
        g.lineJoin = 'round';
        g.lineWidth = Math.max(3 * u, fs * 0.14);
        g.strokeStyle = 'rgba(0,0,0,0.85)';
        g.strokeText(txt, x, y + fs * 0.05);
        g.fillStyle = alive ? '#ffe08a' : '#ffffff';
        g.fillText(txt, x, y + fs * 0.05);
      }
    }

    // 商人
    for (const n of map.npcs) {
      this.disc(g, X(n.x), Y(n.y), 6 * u, '#5ac8ff', img(NPC_THUMB[n.shop]), undefined, { bw: 1.5 * u });
    }

    // 女神：縮圖＋血量環；被攻擊時外圈閃紅色光圈
    const st = s.statue;
    const sr = Math.max(0, st.hp / st.maxHp);
    const gx = X(st.x);
    const gy = Y(st.y);
    const gr = 10 * u;
    if (this.statueHit > 0) {
      const blink = 0.5 + 0.5 * Math.sin(view.vt * 18);
      const a = this.statueHit * (0.45 + 0.55 * blink);
      const rg = g.createRadialGradient(gx, gy, gr, gx, gy, gr + 12 * u);
      rg.addColorStop(0, `rgba(255,40,30,${a})`);
      rg.addColorStop(1, 'rgba(255,40,30,0)');
      g.fillStyle = rg;
      g.beginPath();
      g.arc(gx, gy, gr + 12 * u, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = `rgba(255,60,40,${a})`;
      g.lineWidth = 3 * u;
      g.beginPath();
      g.arc(gx, gy, gr + 6 * u + blink * 2 * u, 0, Math.PI * 2);
      g.stroke();
    }
    this.disc(g, gx, gy, gr, '#3a2a00', img(GODDESS_THUMB), undefined, { bw: 1.5 * u });
    g.lineWidth = 2.6 * u;
    g.strokeStyle = 'rgba(0,0,0,0.6)';
    g.beginPath();
    g.arc(gx, gy, gr + 2.2 * u, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = sr > 0.5 ? '#ffd860' : sr > 0.25 ? '#ffa040' : `rgba(255,70,50,${0.6 + pulse * 0.4})`;
    g.beginPath();
    g.arc(gx, gy, gr + 2.2 * u, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * sr);
    g.stroke();

    // 敵人：紅點（菁英大一點、橘色）；野怪已經用據點縮圖表示，Boss 另外畫
    // 2026-12-08 起 Boss 波三路各一隻 → 每隻都畫
    const bosses: (typeof s.enemies)[number][] = [];
    for (const e of s.enemies) {
      if (e.camp || e.hp <= 0) continue;
      if (!view.isFogVisible(e.x, e.y)) continue; // 地圖迷霧：霧裡的敵人不顯示
      if (e.boss) {
        bosses.push(e);
        continue;
      }
      const big = e.elite || e.kind === 'earthElemental';
      g.fillStyle = big ? '#ff8a3a' : '#ff3a2a';
      g.strokeStyle = 'rgba(0,0,0,0.85)';
      g.lineWidth = 0.9 * u;
      g.beginPath();
      g.arc(X(e.x), Y(e.y), (big ? 3.4 : 2.4) * u, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    for (const boss of bosses) {
      const r = 10 * u + pulse * 1.2 * u;
      g.fillStyle = `rgba(255,40,20,${0.25 + pulse * 0.25})`;
      g.beginPath();
      g.arc(X(boss.x), Y(boss.y), r + 4 * u, 0, Math.PI * 2);
      g.fill();
      this.disc(g, X(boss.x), Y(boss.y), r, '#ff3a2a', img(SHEET.boss.url), SHEET.boss, { bw: 2.2 * u, top: 0.08 });
    }

    // 英雄：頭像（自己綠框、隊友藍框、倒下灰）
    for (const hh of s.heroes) {
      const me = hh.id === localHeroId;
      const url = this.heroPortrait(hh.id);
      // 倒下時頭像換成墓碑（2026-12-06）
      if (!hh.alive) {
        this.disc(g, X(hh.x), Y(hh.y), (me ? 8.5 : 7.5) * u, '#888', img(TOMBSTONE_MAP_ICON), undefined, { bw: 2 * u, top: 0.12 });
        continue;
      }
      this.disc(g, X(hh.x), Y(hh.y), (me ? 8.5 : 7.5) * u, me ? '#5cff5a' : '#5ab0ff',
        url ? img(url) : undefined, undefined, { bw: 2 * u });
    }

    // 點小地圖設定的目的地：閃動的金色圈
    if (target) {
      const [tx, ty] = target;
      const r = (6 + Math.sin(view.vt * 6) * 1.5) * u;
      g.strokeStyle = '#ffd84a';
      g.lineWidth = 2.5 * u;
      g.beginPath();
      g.arc(X(tx), Y(ty), r, 0, Math.PI * 2);
      g.moveTo(X(tx) - r - 3 * u, Y(ty));
      g.lineTo(X(tx) + r + 3 * u, Y(ty));
      g.moveTo(X(tx), Y(ty) - r - 3 * u);
      g.lineTo(X(tx), Y(ty) + r + 3 * u);
      g.stroke();
    }
    void W;
  }
}
