// 檢查三路長度：上下路要一樣，中路短約 3 秒（獸人戰士速度 2.7）
import { MAP_ROYAL_CITY as m, laneLength } from '../src/core/data/map';
console.log('出生處', m.spawns.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' | '));
console.log('城門', m.gates.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' | '));
['上', '中', '下'].forEach((n, i) => {
  const L = laneLength(m, i);
  console.log(`${n}路 ${L.toFixed(1)} 公尺，獸人戰士 ${(L / 2.7).toFixed(1)} 秒`);
});
