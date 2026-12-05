/** 大數字金幣顯示（2026-12-05：後期場外金幣可能上億、上兆）：1 萬以下照寫，之後用 萬／億／兆／京 */
export function fmtGold(n: number): string {
  n = Math.floor(Math.max(0, n));
  if (n < 10000) return n.toLocaleString('en-US');
  const units: [number, string][] = [[1e16, '京'], [1e12, '兆'], [1e8, '億'], [1e4, '萬']];
  for (const [v, u] of units) {
    if (n >= v) {
      const x = n / v;
      return `${x >= 100 ? Math.floor(x) : x >= 10 ? x.toFixed(1).replace(/\.0$/, '') : x.toFixed(2).replace(/\.?0+$/, '')}${u}`;
    }
  }
  return String(n);
}

/** 掉落金幣倍率顯示：×1.52 */
export function fmtMult(m: number): string {
  return `×${m.toFixed(2)}`;
}
