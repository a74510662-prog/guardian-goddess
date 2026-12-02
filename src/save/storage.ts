// 進度存檔（localStorage）。所有讀寫都包 try/catch：
// 無痕模式、儲存空間滿、資料損毀時都不會讓遊戲當掉。

const KEY = 'guardian-goddess-save';
const VERSION = 1;

export interface SaveData {
  version: number;
  /** 已通關的章節（1 = 人類） */
  clearedChapters: number[];
  /** 各章最高撐到第幾波 */
  bestWave: Record<number, number>;
  plays: number;
}

function defaults(): SaveData {
  return { version: VERSION, clearedChapters: [], bestWave: {}, plays: 0 };
}

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    const data = JSON.parse(raw) as Partial<SaveData>;
    if (typeof data !== 'object' || data === null) return defaults();
    return {
      ...defaults(),
      ...data,
      clearedChapters: Array.isArray(data.clearedChapters) ? data.clearedChapters : [],
      bestWave: typeof data.bestWave === 'object' && data.bestWave ? data.bestWave : {},
      version: VERSION,
    };
  } catch (err) {
    console.warn('讀取存檔失敗，使用新存檔', err);
    return defaults();
  }
}

export function writeSave(data: SaveData): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch (err) {
    console.warn('寫入存檔失敗', err);
    return false;
  }
}

/** 記錄一場結果 */
export function recordResult(chapter: number, reachedWave: number, cleared: boolean): SaveData {
  const data = loadSave();
  data.plays += 1;
  data.bestWave[chapter] = Math.max(data.bestWave[chapter] ?? 0, reachedWave);
  if (cleared && !data.clearedChapters.includes(chapter)) data.clearedChapters.push(chapter);
  writeSave(data);
  return data;
}
