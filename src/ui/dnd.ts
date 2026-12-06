// 裝備拖曳：倉庫 ↔ 裝備欄。只處理滑鼠拖放（電腦版），點擊操作另外處理。

/** 拖曳來源：倉庫第幾格，或裝備欄第幾格 */
export type DragSrc = { from: 'bag'; index: number } | { from: 'slot'; index: number } | { from: 'loot'; index: number };

const MIME = 'application/x-guardian-item';
let current: DragSrc | null = null;

export function makeDraggable(el: HTMLElement, src: () => DragSrc | null): void {
  el.addEventListener('dragstart', (e) => {
    const s = src();
    if (!s || !e.dataTransfer) {
      e.preventDefault();
      return;
    }
    current = s;
    e.dataTransfer.setData(MIME, JSON.stringify(s));
    e.dataTransfer.effectAllowed = 'move';
    el.classList.add('dragging');
  });
  el.addEventListener('dragend', () => {
    current = null;
    el.classList.remove('dragging');
    document.querySelectorAll('.drop-hover').forEach((n) => n.classList.remove('drop-hover'));
  });
}

export function makeDropTarget(el: HTMLElement, accept: (s: DragSrc) => boolean, onDrop: (s: DragSrc) => void): void {
  el.addEventListener('dragover', (e) => {
    if (!current || !accept(current)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    el.classList.add('drop-hover');
  });
  el.addEventListener('dragleave', () => el.classList.remove('drop-hover'));
  el.addEventListener('drop', (e) => {
    el.classList.remove('drop-hover');
    const raw = e.dataTransfer?.getData(MIME);
    if (!raw) return;
    e.preventDefault();
    e.stopPropagation(); // 避免外層的接收區再處理一次
    try {
      const s = JSON.parse(raw) as DragSrc;
      if (accept(s)) onDrop(s);
    } catch {
      // 不是我們的拖曳資料，忽略
    }
  });
}
