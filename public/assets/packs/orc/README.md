# 獸人族模組包（第 3 章）

| 檔案 | 內容 | 狀態 | 備註 |
| --- | --- | --- | --- |
| heroes/iron_chief.svg | 鐵皮酋長（坦） | ⬜ 待製作 | 技能未設計 |
| heroes/shaman.svg | 薩滿（補） | ⬜ 待製作 |  |
| heroes/berserker.svg | 狂戰士（打） | ⬜ 待製作 |  |
| heroes/beastmaster.svg | 馴獸師（打） | ⬜ 待製作 |  |
| portraits/iron_chief.svg | 鐵皮酋長頭像 | ⬜ 待製作 | 技能未設計 |
| portraits/shaman.svg | 薩滿頭像 | ⬜ 待製作 |  |
| portraits/berserker.svg | 狂戰士頭像 | ⬜ 待製作 |  |
| portraits/beastmaster.svg | 馴獸師頭像 | ⬜ 待製作 |  |
| guardian/ancestor_spirit.svg | 先祖之魂的巨靈化身（守護神，活體） | ⬜ 待製作 |  |
| monsters/orc_grunt_idle.webp | 獸人戰士 | ✅ 已有替代圖 | 第 1 章敵人；AI 畫圖：待機／走路（_walk）／攻擊（_attack）各 4 格；倒地（_death）4 格＝批次027 ORC-M01-A2 第 1 列（scripts/batch026-027.py） |
| monsters/orc_axe_idle.webp | 獸人投斧手 | ✅ 已有替代圖 | 第 1 章敵人；AI 畫圖：待機／走路（_walk）／攻擊（_attack）各 4 格；倒地（_death）4 格＝批次027 ORC-M01-A2 第 2 列 |
| monsters/throw_axe.webp | 投擲斧（投射物） | ✅ 已有替代圖 | AI 畫圖：批次026 ORC-S04 洋紅去背（scripts/batch026-027.py），旋轉由程式做；舊 throw_axe.svg 已下架 |
| monsters/orc_shaman_idle.webp | 祖靈薩滿（第 10 波 Boss，放 heroes/） | ✅ 已有替代圖 | AI 畫圖（GPT）批次029 ORC-H02-A1～A4，scripts/batch029-031.py 切成 orc_shaman_{idle,walk,attack,tide,link,totem,revive,death,back_walk,back_idle}.webp |
| monsters/orc_hexer_idle.webp | 咒幻師（第 15 波 Boss，放 heroes/） | ✅ 已有替代圖 | AI 畫圖（GPT）批次029 ORC-H03-A1～A3 → orc_hexer_{idle,walk,attack,frenzy,shift,death,back_walk,back_idle}.webp；夜影狼 ORC-H03-W1-A1～A2 → orc_wolf_{idle,run,claw,death,back_run,back_idle}.webp（scripts/batch029-031.py） |
| monsters/orc_blood_totem.webp | 血魄圖騰・敵人版（放 heroes/） | ✅ 已有替代圖 | 暫代：ORC-H02 法杖頂面具＋程式畫木樁、染血紅；之後請霓虹出圖 |

技能圖示放在 skills/，檔名等技能設計確定後再列出。

## 素材規格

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
- 檔名照下表；**檔名相同就會直接替換**現有的替代圖。換成 PNG 時，請同時修改 `src/assets/manifest.ts` 裡的副檔名
