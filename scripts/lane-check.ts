// 檢查三路長度與抵達女神的時間：上下路要一樣。
// 敵人被動「行軍衝刺」：城牆外、附近沒英雄時速度 × ENEMY_MARCH_MULT；進城後恢復原速。
import { ENEMY_MARCH_MULT } from '../src/core/constants';
import { MAP_ROYAL_CITY as m, laneLength } from '../src/core/data/map';

const SPEEDS: [string, number][] = [['獸人戰士', 2.7], ['投斧手', 2.4], ['土元素', 1.6]];
console.log('出生處', m.spawns.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' | '));
console.log('城門', m.gates.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' | '));
['上', '中', '下'].forEach((n, i) => {
  const L = laneLength(m, i);
  const g = m.gates[i];
  const inside = Math.hypot(g.x - m.statue.x, g.y - m.statue.y);
  const out = L - inside;
  const t = SPEEDS.map(([k, v]) => `${k} ${(out / (v * ENEMY_MARCH_MULT) + inside / v).toFixed(1)} 秒`).join('、');
  console.log(`${n}路 ${L.toFixed(1)} 公尺（城外 ${out.toFixed(1)}＋城內 ${inside.toFixed(1)}）：${t}`);
});
