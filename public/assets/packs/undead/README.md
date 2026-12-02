# 不死族模組包（第 4 章）

| 檔案 | 內容 | 狀態 | 備註 |
| --- | --- | --- | --- |
| heroes/death_knight.svg | 死亡騎士（坦） | ⬜ 待製作 |  |
| heroes/soul_ferryman.svg | 靈魂引渡者（補） | ⬜ 待製作 | 技能未設計 |
| heroes/necromancer.svg | 亡靈法師（打） | ⬜ 待製作 |  |
| heroes/wraith.svg | 怨靈（打） | ⬜ 待製作 |  |
| portraits/death_knight.svg | 死亡騎士頭像 | ⬜ 待製作 |  |
| portraits/soul_ferryman.svg | 靈魂引渡者頭像 | ⬜ 待製作 | 技能未設計 |
| portraits/necromancer.svg | 亡靈法師頭像 | ⬜ 待製作 |  |
| portraits/wraith.svg | 怨靈頭像 | ⬜ 待製作 |  |
| guardian/moon_goddess.svg | 冥月女神的化身（守護神，活體） | ⬜ 待製作 |  |
| monsters/skeleton.svg | 骷髏兵 | ⬜ 待製作 | 第 2、5 章敵人 |
| monsters/ghoul.svg | 食屍鬼 | ⬜ 待製作 |  |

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
