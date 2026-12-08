# 人類模組包（第 1 章）

| 檔案 | 內容 | 狀態 | 備註 |
| --- | --- | --- | --- |
| heroes/knight_leon_idle.webp | 騎士團長・雷歐恩（坦） | ✅ 已有替代圖 | AI 畫圖（GPT）；正面待機 6 格＝批次031 HUM-H02-A9（scripts/batch029-031.py，縮圖 knight_leon_thumb.webp；舊單張 knight_leon.webp 留作備用）；舉盾動作 knight_leon_shield.webp（4 格）；技能：聖劍橫斬、堅守之盾、飛盾投擲、盾牌衝鋒、大招旋風迴旋斬 |
| heroes/priest_idle.webp | 祭司・米拉（補） | ✅ 已有替代圖 | AI 畫圖（GPT）批次015 HUM-H04-A1～A3，scripts/priest-sheets.sh 切成 priest_{walk,attack,cast,ult,death,back_walk,back_idle}.webp；正面待機 6 格 priest_idle.webp＝批次031 HUM-H04-A4（scripts/batch029-031.py；舊 4 格改名 priest_idle_old4.webp）；選角縮圖 priest_thumb.webp＝待機第 1 格；立繪 HUM-H04 去背成頭像 portraits/priest.webp（2026-12-07 替代圖 priest.svg 下架）。技能圖示與特效：批次017 HUM-S17～S22（2026-12-07），scripts/skill-sheet-priest.py 切成 skills/{priest_bolt,holy_beam,smite,heal_wind,sanctuary}_icon.webp 與 fx_priest_bolt*／fx_holy_beam_*／fx_smite_*／fx_heal_wind_*／fx_sanctuary_*.webp（5 個 svg 替代圖下架）。技能：聖光彈｜聖光束、懲戒術、治癒之風｜神聖祝福 |
| heroes/fire_mage.svg | 火焰法師・艾琳（打） | ✅ 已有替代圖 |  |
| heroes/fire_mage_idle.webp | 火焰法師・艾琳（手繪插畫，預設）（打） | ✅ 已有替代圖 | AI 畫圖（GPT），已去背對齊；正面待機 6 格＝批次031 HUM-H01-A6（scripts/batch029-031.py，縮圖 fire_mage_thumb.webp；舊單張 fire_mage_painted.webp 留作備用）；技能特效與圖示在 skills/（scripts/skill-sheet-mage.py 切） |
| heroes/fire_mage_flame.webp | 火焰法師・艾琳（3D 火焰外觀）（打） | ✅ 已有替代圖 | Blender 渲染：tools/blender/models/mage.py |
| heroes/fire_mage_arcane.webp | 火焰法師・艾琳（3D 秘法外觀）（打） | ✅ 已有替代圖 | Blender 渲染：tools/blender/models/mage.py |
| heroes/archer.webp | 弓箭手（打） | ✅ 已有替代圖 | AI 畫圖（GPT），定稿圖/英雄/弓箭手/archer_{walk,draw_attack,death}.png（黑底 6 格）經 scripts/action-sheet.py 切成 archer*.webp；正面待機 6 格 archer_idle.webp＝批次031 HUM-H03-A3（scripts/batch029-031.py；舊 4 格改名 archer_idle_old4.webp），縮圖 archer_thumb.webp＝第 1 格。技能：元素箭矢｜鷹眼、藥水狂熱、翻滾射擊｜索命箭 |
| portraits/knight_leon_idle.webp | 騎士團長・雷歐恩頭像 | ✅ 已有替代圖 | AI 畫圖（GPT）；正面待機 6 格＝批次031 HUM-H02-A9（scripts/batch029-031.py，縮圖 knight_leon_thumb.webp；舊單張 knight_leon.webp 留作備用）；舉盾動作 knight_leon_shield.webp（4 格）；技能：聖劍橫斬、堅守之盾、飛盾投擲、盾牌衝鋒、大招旋風迴旋斬 |
| portraits/priest_idle.webp | 祭司・米拉頭像 | ✅ 已有替代圖 | AI 畫圖（GPT）批次015 HUM-H04-A1～A3，scripts/priest-sheets.sh 切成 priest_{walk,attack,cast,ult,death,back_walk,back_idle}.webp；正面待機 6 格 priest_idle.webp＝批次031 HUM-H04-A4（scripts/batch029-031.py；舊 4 格改名 priest_idle_old4.webp）；選角縮圖 priest_thumb.webp＝待機第 1 格；立繪 HUM-H04 去背成頭像 portraits/priest.webp（2026-12-07 替代圖 priest.svg 下架）。技能圖示與特效：批次017 HUM-S17～S22（2026-12-07），scripts/skill-sheet-priest.py 切成 skills/{priest_bolt,holy_beam,smite,heal_wind,sanctuary}_icon.webp 與 fx_priest_bolt*／fx_holy_beam_*／fx_smite_*／fx_heal_wind_*／fx_sanctuary_*.webp（5 個 svg 替代圖下架）。技能：聖光彈｜聖光束、懲戒術、治癒之風｜神聖祝福 |
| portraits/fire_mage.svg | 火焰法師・艾琳頭像 | ✅ 已有替代圖 |  |
| portraits/fire_mage_idle.webp | 火焰法師・艾琳（手繪插畫，預設）頭像 | ✅ 已有替代圖 | AI 畫圖（GPT），已去背對齊；正面待機 6 格＝批次031 HUM-H01-A6（scripts/batch029-031.py，縮圖 fire_mage_thumb.webp；舊單張 fire_mage_painted.webp 留作備用）；技能特效與圖示在 skills/（scripts/skill-sheet-mage.py 切） |
| portraits/fire_mage_flame.webp | 火焰法師・艾琳（3D 火焰外觀）頭像 | ✅ 已有替代圖 | Blender 渲染：tools/blender/models/mage.py |
| portraits/fire_mage_arcane.webp | 火焰法師・艾琳（3D 秘法外觀）頭像 | ✅ 已有替代圖 | Blender 渲染：tools/blender/models/mage.py |
| portraits/archer.webp | 弓箭手頭像 | ✅ 已有替代圖 | AI 畫圖（GPT），定稿圖/英雄/弓箭手/archer_{walk,draw_attack,death}.png（黑底 6 格）經 scripts/action-sheet.py 切成 archer*.webp；正面待機 6 格 archer_idle.webp＝批次031 HUM-H03-A3（scripts/batch029-031.py；舊 4 格改名 archer_idle_old4.webp），縮圖 archer_thumb.webp＝第 1 格。技能：元素箭矢｜鷹眼、藥水狂熱、翻滾射擊｜索命箭 |
| guardian/radiance_goddess_idle.webp | 光輝女神的化身（守護神，活體） | ✅ 已有替代圖 | AI 畫圖（GPT）：待機＋施法（_cast）各 4 格；舊的 radiance_goddess.svg 留作備用 |
| monsters/lumberjack.svg | 人類伐木軍 | ⬜ 待製作 | 第 2 章敵人 |
| monsters/settler.svg | 人類拓荒軍 | ⬜ 待製作 | 第 3 章敵人 |
| monsters/holy_knight.svg | 聖騎士團 | ⬜ 待製作 | 第 4 章敵人 |
| monsters/navy_sailor.svg | 人類艦隊水兵 | ⬜ 待製作 | 第 6 章敵人 |
| npcs/npc_item.svg | 道具商人 | ✅ 已有替代圖 |  |
| npcs/npc_weapon.svg | 武器鍛造師 | ✅ 已有替代圖 |  |
| npcs/npc_armor.svg | 防具商人 | ✅ 已有替代圖 |  |
| npcs/npc_accessory.svg | 飾品商人 | ✅ 已有替代圖 |  |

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
