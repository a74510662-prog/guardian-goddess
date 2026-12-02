// 依 src/assets/packs.ts 產生各種族模組包資料夾的 README 與空資料夾佔位檔。
// 用法：npx tsx scripts/make-pack-readmes.ts
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RACE_PACKS, type PackEntry } from '../src/assets/packs';

const ROOT = join(import.meta.dirname, '..', 'public', 'assets', 'packs');
const SUBS = ['heroes', 'portraits', 'skills', 'monsters', 'guardian', 'npcs'] as const;

const SPEC = `## 素材規格

| 資料夾 | 內容 | 規格 |
| --- | --- | --- |
| heroes/ | 可操作英雄的全身圖 | 透明背景、**角色朝右**、腳底貼近圖片下緣；建議 512×512 以上，SVG 或 PNG |
| portraits/ | 英雄頭像 | 正方形，臉在上半部中央，可以有背景 |
| skills/ | 技能圖示 | 正方形，建議 128×128 以上，深色背景 |
| monsters/ | 這一族當敵人時的怪物 | 同 heroes/：透明背景、朝右 |
| guardian/ | 這一族要守護的活體守護神 | 透明背景、正面或朝右；直式圖（寬:高 約 2:3）最好 |
| npcs/ | 商人等 NPC | 同 heroes/ |

- 不需要畫連續動畫：走路彈跳、受擊閃白、漂浮都由程式處理
- 朝左的畫面由程式把朝右的圖翻轉
- 不可使用任何現有遊戲（暴雪、RO 等）的素材
- 檔名照下表；**檔名相同就會直接替換**現有的替代圖。換成 PNG 時，請同時修改 \`src/assets/manifest.ts\` 裡的副檔名
`;

const mark = (e: PackEntry) => (e.status === 'done' ? '✅ 已有替代圖' : '⬜ 待製作');
const row = (sub: string, e: PackEntry, extra = '') =>
  `| ${sub}/${e.file} | ${e.name}${extra} | ${mark(e)} | ${e.note ?? ''} |`;

let index = `# 素材模組包\n\n每個種族一個資料夾，裡面放這一族的英雄、怪物、守護神與 NPC 圖。\n清單來源：\`src/assets/packs.ts\`（改清單後執行 \`npx tsx scripts/make-pack-readmes.ts\` 重新產生 README）。\n\n| 資料夾 | 種族 | 章節 | 已完成 / 總數 |\n| --- | --- | --- | --- |\n`;

for (const pack of RACE_PACKS) {
  const dir = join(ROOT, pack.id);
  for (const sub of SUBS) {
    const p = join(dir, sub);
    if (!existsSync(p)) mkdirSync(p, { recursive: true });
    // 空資料夾放佔位檔，讓 git 保留資料夾
    const files = readdirSync(p).filter((f) => f !== '.gitkeep');
    if (files.length === 0) writeFileSync(join(p, '.gitkeep'), '');
  }
  const all: PackEntry[] = [...pack.heroes, pack.guardian, ...pack.monsters, ...pack.npcs];
  const done = all.filter((e) => e.status === 'done').length;
  index += `| ${pack.id}/ | ${pack.name} | 第 ${pack.chapter} 章 | ${done} / ${all.length} |\n`;

  const lines = [
    `# ${pack.name}模組包（第 ${pack.chapter} 章）`,
    '',
    '| 檔案 | 內容 | 狀態 | 備註 |',
    '| --- | --- | --- | --- |',
    ...pack.heroes.map((h) => row('heroes', h, `（${h.role}）`)),
    ...pack.heroes.map((h) => row('portraits', { ...h, name: `${h.name}頭像` })),
    row('guardian', pack.guardian, '（守護神，活體）'),
    ...pack.monsters.map((m) => row('monsters', m)),
    ...pack.npcs.map((n) => row('npcs', n)),
    '',
    '技能圖示放在 skills/，檔名等技能設計確定後再列出。',
    '',
    SPEC,
  ];
  writeFileSync(join(dir, 'README.md'), lines.join('\n'));
}

writeFileSync(join(ROOT, 'README.md'), `${index}\n${SPEC}`);
console.log(`已產生 ${RACE_PACKS.length} 個模組包的 README`);
