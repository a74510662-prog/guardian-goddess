// 遊戲游標（2026-12-03 使用者定）：像素方格風的手指；指到商人／女神時變成對話框，框內「…」會跳動。
// 瀏覽器內建游標不能做動畫，所以用一個跟著滑鼠走的 DOM 元素，原生游標隱藏（只在有滑鼠的裝置）。

const PX = 2; // 每個像素方格放大倍數

/** 字元圖 → SVG data URL（每格一個方塊，crispEdges 保持方格感） */
function pixelSvg(rows: string[], palette: Record<string, string>): { url: string; w: number; h: number } {
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  let rects = '';
  rows.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      const c = palette[ch];
      if (c) rects += `<rect x="${x}" y="${y}" width="1" height="1" fill="${c}"/>`;
    });
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * PX}" height="${h * PX}" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges">${rects}</svg>`;
  return { url: `url("data:image/svg+xml,${encodeURIComponent(svg)}")`, w: w * PX, h: h * PX };
}

// 手指（指尖在左上 (4,0) 附近）：B 外框、W 皮膚、S 陰影、G 金色袖口
const HAND = pixelSvg(
  [
    '....BB..........',
    '...BWWB.........',
    '...BWSB.........',
    '...BWSB.........',
    '...BWSBBB.......',
    '...BWSBWWBBB....',
    '...BWSBWSBWWBB..',
    'BB.BWWBWSBWSBWB.',
    'BWBBWWWWWWWWBSB.',
    'BWWBWWWWWWWWWSB.',
    '.BWWWWWWWWWWWSB.',
    '.BWWWWWWWWWWWSB.',
    '..BWWWWWWWWWSB..',
    '..BWWWWWWWWWSB..',
    '...BGGGGGGGGB...',
    '...BGGGGGGGDB...',
    '...BBBBBBBBBB...',
  ],
  { B: '#2a1608', W: '#fff2d6', S: '#e0b880', G: '#f0c040', D: '#b07818' },
);

// 對話框（框內的點另外用元素做動畫）
const BUBBLE = pixelSvg(
  [
    '..BBBBBBBBBBBBBBBB..',
    '.BWWWWWWWWWWWWWWWWB.',
    'BWWWWWWWWWWWWWWWWWWB',
    'BWWWWWWWWWWWWWWWWWWB',
    'BWWWWWWWWWWWWWWWWWWB',
    'BWWWWWWWWWWWWWWWWWWB',
    'BWWWWWWWWWWWWWWWWWWB',
    'BWWWWWWWWWWWWWWWWWSB',
    '.BWWWWWWWWWWWWWWWSB.',
    '..BBBBWWBBBBBBBBBB..',
    '.....BWB............',
    '....BWB.............',
    '....BB..............',
  ],
  { B: '#2a1608', W: '#fff8e8', S: '#d8c8a8' },
);

export type CursorMode = 'hand' | 'talk';

export class GameCursor {
  private el = document.createElement('div');
  private mode: CursorMode = 'hand';
  private readonly enabled = window.matchMedia('(pointer: fine)').matches;

  constructor() {
    if (!this.enabled) return;
    const style = document.createElement('style');
    style.textContent = `
      html, html * { cursor: none !important; }
      .game-cursor { position: fixed; left: 0; top: 0; z-index: 2147483647; pointer-events: none;
        image-rendering: pixelated; will-change: transform; display: none; }
      .game-cursor.show { display: block; }
      .game-cursor .gc-hand { width: ${HAND.w}px; height: ${HAND.h}px; background: ${HAND.url};
        filter: drop-shadow(1px 1px 0 rgba(0,0,0,0.45)); }
      .game-cursor.down .gc-hand { transform: translate(1px, 1px); }
      .game-cursor .gc-talk { display: none; position: relative; width: ${BUBBLE.w}px; height: ${BUBBLE.h}px;
        background: ${BUBBLE.url}; filter: drop-shadow(1px 1px 0 rgba(0,0,0,0.45)); }
      .game-cursor.talk .gc-hand { display: none; }
      .game-cursor.talk .gc-talk { display: block; }
      .gc-talk i { position: absolute; top: ${4 * PX}px; width: ${2 * PX}px; height: ${2 * PX}px; background: #2a1608;
        animation: gc-dot 1s steps(1) infinite; }
      .gc-talk i:nth-child(1) { left: ${5 * PX}px; }
      .gc-talk i:nth-child(2) { left: ${9 * PX}px; animation-delay: 0.2s; }
      .gc-talk i:nth-child(3) { left: ${13 * PX}px; animation-delay: 0.4s; }
      @keyframes gc-dot { 0% { transform: translateY(-${PX}px); opacity: 1; } 30% { transform: none; opacity: 1; }
        70% { opacity: 0.25; } }
    `;
    document.head.appendChild(style);
    this.el.className = 'game-cursor';
    this.el.innerHTML = '<div class="gc-hand"></div><div class="gc-talk"><i></i><i></i><i></i></div>';
    document.body.appendChild(this.el);

    const move = (e: PointerEvent | MouseEvent) => {
      // 熱點：手指＝指尖；對話框＝尾巴尖端（左下）
      const [hx, hy] = this.mode === 'talk' ? [4 * PX, 12 * PX] : [4 * PX, 0];
      this.el.style.transform = `translate(${e.clientX - hx}px, ${e.clientY - hy}px)`;
      this.el.classList.add('show');
    };
    window.addEventListener('pointermove', move, { capture: true, passive: true });
    window.addEventListener('pointerdown', (e) => {
      move(e);
      this.el.classList.add('down');
    }, { capture: true, passive: true });
    window.addEventListener('pointerup', () => this.el.classList.remove('down'), { capture: true, passive: true });
    document.documentElement.addEventListener('mouseleave', () => this.el.classList.remove('show'));
    this.lastMove = move;
  }

  private lastMove: ((e: MouseEvent) => void) | null = null;
  private lastXY: [number, number] | null = null;

  /** 切換游標樣式（指到商人／女神時用 talk） */
  setMode(mode: CursorMode, x?: number, y?: number): void {
    if (!this.enabled || mode === this.mode) return;
    this.mode = mode;
    this.el.classList.toggle('talk', mode === 'talk');
    if (x !== undefined && y !== undefined) this.lastXY = [x, y];
    if (this.lastXY && this.lastMove) this.lastMove({ clientX: this.lastXY[0], clientY: this.lastXY[1] } as MouseEvent);
  }
}
