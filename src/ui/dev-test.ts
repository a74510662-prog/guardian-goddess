// 開發期間的測試按鈕收納區（2026-12-08 使用者：測試按鈕開發期間留著，收進可折疊的「測試」區、預設收起）。
// 頁面常整頁重畫，開合狀態記在記憶體（重新整理遊戲後回到收起）。

const open = new Set<string>();
let listening = false;

/** 包一層可折疊的「測試」區；key 區分不同頁面的測試區 */
export function devTestHtml(key: string, inner: string, extraClass = ''): string {
  if (!listening && typeof document !== 'undefined') {
    listening = true;
    // toggle 事件不會冒泡，用捕捉階段在 document 統一接
    document.addEventListener('toggle', (e) => {
      const d = e.target as HTMLElement;
      if (!(d instanceof HTMLDetailsElement) || !d.dataset.devTest) return;
      if (d.open) open.add(d.dataset.devTest);
      else open.delete(d.dataset.devTest);
    }, true);
  }
  return `<details class="dev-test ${extraClass}" data-dev-test="${key}"${open.has(key) ? ' open' : ''}>
    <summary title="開發期間測試用，正式版會拿掉">測試</summary>${inner}</details>`;
}
