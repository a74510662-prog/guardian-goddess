// 遊戲設定（2026-12-08 使用者：設定頁分聲音／畫面／遊戲／操作四個分頁）。
// 存在 localStorage gg-settings（跟存檔分開：匯出／刪除進度不會動到設定）；
// 預設值＝做設定頁之前的行為，舊玩家打開不會有任何變化（新加的顯示項目除外，見各欄註解）。
// 音量（總音量／音樂／音效／介面音效）與靜音由 audio/sound.ts 自己記，這裡只放其他項目。
// 畫面層（render）、介面（ui）、main.ts 都讀這裡；規則層 core 不讀。

export type Quality = 'low' | 'mid' | 'high';
export type FxLevel = 'all' | 'less' | 'min';
export type DmgNumbers = 'all' | 'less' | 'none';
export type TextSize = 'normal' | 'large' | 'xl';

/** 可以改鍵的動作（順序＝操作分頁列表順序） */
export const KEY_ACTIONS = [
  { id: 'moveUp', name: '往上移動', group: '移動' },
  { id: 'moveDown', name: '往下移動', group: '移動' },
  { id: 'moveLeft', name: '往左移動', group: '移動' },
  { id: 'moveRight', name: '往右移動', group: '移動' },
  { id: 'skill1', name: '技能 1（第一列第 1 格）', group: '技能' },
  { id: 'skill2', name: '技能 2（第一列第 2 格）', group: '技能' },
  { id: 'skill3', name: '技能 3（第一列第 3 格）', group: '技能' },
  { id: 'skill4', name: '技能 4（第一列第 4 格）', group: '技能' },
  { id: 'talent1', name: '副職專精天賦 1（天賦欄左上）', group: '副職專精天賦' },
  { id: 'talent2', name: '副職專精天賦 2（天賦欄右上）', group: '副職專精天賦' },
  { id: 'talent3', name: '副職專精天賦 3（天賦欄左下）', group: '副職專精天賦' },
  { id: 'talent4', name: '副職專精天賦 4（天賦欄右下）', group: '副職專精天賦' },
  { id: 'item1', name: '物品欄 1', group: '物品' },
  { id: 'item2', name: '物品欄 2', group: '物品' },
  { id: 'item3', name: '物品欄 3', group: '物品' },
  { id: 'item4', name: '物品欄 4', group: '物品' },
  { id: 'item5', name: '物品欄 5', group: '物品' },
  { id: 'item6', name: '物品欄 6', group: '物品' },
  { id: 'autoHunt', name: '自動戰鬥 開／關', group: '介面' },
  { id: 'bag', name: '臨時包包', group: '介面' },
  { id: 'learn', name: '技能配點', group: '介面' },
  { id: 'attrs', name: '屬性', group: '介面' },
  { id: 'pause', name: '暫停（Esc 也可以）', group: '介面' },
  { id: 'mute', name: '靜音', group: '介面' },
  { id: 'fullscreen', name: '全螢幕', group: '介面' },
  { id: 'camHome', name: '鏡頭回到角色', group: '介面' },
] as const;
export type KeyAction = (typeof KEY_ACTIONS)[number]['id'];

/** 預設按鍵（KeyboardEvent.code）＝原本寫死在 main.ts／input.ts 的鍵 */
export const DEFAULT_KEYS: Record<KeyAction, string> = {
  moveUp: 'ArrowUp', moveDown: 'ArrowDown', moveLeft: 'ArrowLeft', moveRight: 'ArrowRight',
  skill1: 'KeyQ', skill2: 'KeyW', skill3: 'KeyE', skill4: 'KeyR',
  // 2026-12-08 副職專精天賦：天賦欄 2×2 對應 T Y／G H（暫定，可在設定頁改）
  talent1: 'KeyT', talent2: 'KeyY', talent3: 'KeyG', talent4: 'KeyH',
  item1: 'Digit1', item2: 'Digit2', item3: 'Digit3', item4: 'Digit4', item5: 'Digit5', item6: 'Digit6',
  autoHunt: 'KeyA', bag: 'KeyB', learn: 'KeyK', attrs: 'KeyC', pause: 'KeyP', mute: 'KeyM', fullscreen: 'KeyF', camHome: 'F1',
};

/** 不能拿來綁的鍵：Esc 固定是「關閉／暫停」 */
export const RESERVED_KEYS = new Set(['Escape']);

export interface Settings {
  // ---- 聲音 ----
  /** 視窗不在前景時靜音 */
  muteUnfocused: boolean;
  // ---- 畫面 ----
  /** 畫質：低＝解析度 1 倍、關陰影；中＝最多 1.5 倍、陰影；高＝原本（最多 2 倍、陰影） */
  quality: Quality;
  /** FPS 上限（0＝不限，跟著螢幕更新率） */
  fpsCap: number;
  showFps: boolean;
  /** 畫面震動 */
  shake: boolean;
  /** 無閃光：關閉受擊閃白、受傷紅框、女神受擊紅框、爆炸閃光 */
  noFlash: boolean;
  /** 特效數量（粒子：全部／減少一半／最低 20%） */
  fxLevel: FxLevel;
  /** 我的特效透明度 0.2～1 */
  fxAlpha: number;
  /** 隊友特效透明度（連線後才生效，先存著） */
  allyFxAlpha: number;
  /** 亮度 0.7～1.3 */
  brightness: number;
  /** 介面大小 1／0.9／0.8 */
  uiScale: number;
  textSize: TextSize;
  // ---- 遊戲 ----
  /** 背景遊玩：切到其他視窗、分頁或最小化時不暫停，遊戲繼續跑（2026-12-08 使用者） */
  backgroundPlay: boolean;
  dmgNumbers: DmgNumbers;
  /** 數字透明度 0.2～1 */
  dmgAlpha: number;
  /** 英雄頭上血條（2026-12-08 使用者追加，預設開） */
  heroBar: boolean;
  /** 血條上的數字 */
  heroBarNum: boolean;
  /** 英雄名稱 */
  heroName: boolean;
  /** 怪物頭上狀態（燃燒、聖痕、破防…）：預設菁英／Boss／野怪顯示 */
  enemyStatus: boolean;
  /** 一般怪物也顯示 */
  enemyStatusAll: boolean;
  /** 面板：小地圖、連擊數、女神方向箭頭 */
  showMinimap: boolean;
  showCombo: boolean;
  showStatueArrow: boolean;
  // ---- 操作 ----
  keys: Record<KeyAction, string>;
}

export const DEFAULT_SETTINGS: Settings = {
  muteUnfocused: false,
  quality: 'high', fpsCap: 0, showFps: false, shake: true, noFlash: false, fxLevel: 'all', fxAlpha: 1, allyFxAlpha: 1,
  brightness: 1, uiScale: 1, textSize: 'normal',
  backgroundPlay: false, dmgNumbers: 'all', dmgAlpha: 1, heroBar: true, heroBarNum: true, heroName: true, enemyStatus: true, enemyStatusAll: false,
  showMinimap: true, showCombo: true, showStatueArrow: true,
  keys: { ...DEFAULT_KEYS },
};

const KEY = 'gg-settings';
let cur: Settings = load();
const listeners: ((s: Settings) => void)[] = [];

function load(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    return { ...DEFAULT_SETTINGS, ...raw, keys: { ...DEFAULT_KEYS, ...(raw.keys ?? {}) } };
  } catch {
    return { ...DEFAULT_SETTINGS, keys: { ...DEFAULT_KEYS } };
  }
}

/** 目前設定（唯讀用；要改請用 setSetting） */
export function settings(): Readonly<Settings> {
  return cur;
}

export function setSetting<K extends keyof Settings>(k: K, v: Settings[K]): void {
  cur = { ...cur, [k]: v };
  save();
}

export function setKey(action: KeyAction, code: string): void {
  cur = { ...cur, keys: { ...cur.keys, [action]: code } };
  save();
}

export function resetKeys(): void {
  cur = { ...cur, keys: { ...DEFAULT_KEYS } };
  save();
}

/** 設定改變時呼叫（套用到畫面、聲音） */
export function onSettings(fn: (s: Settings) => void): void {
  listeners.push(fn);
}

function save(): void {
  try { localStorage.setItem(KEY, JSON.stringify(cur)); } catch { /* 存不了就算了 */ }
  for (const fn of listeners) fn(cur);
}

/** 這個按鍵是哪個動作（沒有就 null）；物品欄綁數字鍵時，數字鍵盤的同一個數字也算 */
export function actionFor(code: string): KeyAction | null {
  for (const a of KEY_ACTIONS) {
    const k = cur.keys[a.id];
    if (k === code) return a.id;
    if (/^Digit[0-9]$/.test(k) && code === `Numpad${k.slice(5)}`) return a.id;
  }
  return null;
}

/** 按鍵代碼 → 給人看的名字 */
export function keyLabel(code: string): string {
  if (!code) return '（未設定）';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `數字鍵盤 ${code.slice(6)}`;
  const map: Record<string, string> = {
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: '空白鍵', Enter: 'Enter', Tab: 'Tab',
    ShiftLeft: '左 Shift', ShiftRight: '右 Shift', ControlLeft: '左 Ctrl', ControlRight: '右 Ctrl', AltLeft: '左 Alt', AltRight: '右 Alt',
    Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'",
    Comma: ',', Period: '.', Slash: '/', Backspace: 'Backspace', CapsLock: 'Caps Lock',
  };
  return map[code] ?? code;
}

/** 這個動作目前綁的鍵（給提示文字用，例如「快捷鍵：B」） */
export function keyOf(action: KeyAction): string {
  return keyLabel(cur.keys[action]);
}
