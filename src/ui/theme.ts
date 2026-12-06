// 介面配色（2026-12-07 使用者：深色太沉重，全部介面改亮色；三套都做，主畫面輪流或隨機）
// 顏色定義在 hub.css 的 :root[data-theme=…]，這裡只負責選哪一套。
export type ThemeId = 'parchment' | 'sky' | 'mint';
export const THEMES: { id: ThemeId; name: string; desc: string }[] = [
  { id: 'parchment', name: '奶油羊皮紙', desc: '米黃、暖白＋金橘，溫暖奇幻' },
  { id: 'sky', name: '晴空淡藍', desc: '淡藍、白＋天藍，清爽明亮' },
  { id: 'mint', name: '薄荷森林', desc: '淡綠、暖白＋翠綠，自然輕快' },
];
/** 設定：rotate＝每次回主畫面換下一套、random＝隨機、或固定某一套 */
export type ThemeMode = 'rotate' | 'random' | ThemeId;
const MODE_KEY = 'gg-theme-mode';
const LAST_KEY = 'gg-theme-last';

export function themeMode(): ThemeMode {
  const m = localStorage.getItem(MODE_KEY);
  return m === 'random' || THEMES.some((t) => t.id === m) ? (m as ThemeMode) : 'rotate';
}

export function setThemeMode(m: ThemeMode): void {
  localStorage.setItem(MODE_KEY, m);
  if (m !== 'rotate' && m !== 'random') apply(m);
}

export function currentTheme(): ThemeId {
  return (document.documentElement.dataset.theme as ThemeId) || 'parchment';
}

function apply(id: ThemeId): void {
  document.documentElement.dataset.theme = id;
  localStorage.setItem(LAST_KEY, id);
}

/** 回到主畫面（或開網頁）時呼叫：依設定換配色 */
export function nextTheme(): void {
  const m = themeMode();
  const last = localStorage.getItem(LAST_KEY) as ThemeId | null;
  const ids = THEMES.map((t) => t.id);
  if (m === 'rotate') {
    const i = last ? ids.indexOf(last) : -1;
    apply(ids[(i + 1) % ids.length]);
  } else if (m === 'random') {
    const others = ids.filter((x) => x !== last);
    apply(others[Math.floor(Math.random() * others.length)]);
  } else apply(m);
}
