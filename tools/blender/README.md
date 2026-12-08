# Blender 角色出圖流程

角色、怪物都用「程式建模 → 從遊戲視角渲染成 2D 圖」製作。遊戲裡只載入圖片，不跑 3D 模型，
所以怪物上百隻也不會變重（見開發文件的效能評估）。

## 需要
- Blender 5.x（已用 `winget install BlenderFoundation.Blender` 安裝在 `C:\Program Files\Blender Foundation\`）

## 做一個新角色
1. 在 `models/` 新增一支建模腳本，提供 `build(palette=None)` 函式：
   - 模型**正面朝 -Y**、腳底在 z = 0、身高約 3 個單位
   - 回傳 `{'head_center': (x, y, z), 'head_size': 數字}`，拍頭像用（不需要頭像可回傳 `{}`）
   - 可參考 `models/mage.py`（配色用 `PALETTES` 切換）
2. 在 `game` 資料夾執行：

```bash
"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --factory-startup -P tools/blender/render_sprite.py -- ^
  --model tools/blender/models/mage.py --palette flame ^
  --out public/assets/packs/human/heroes/fire_mage_flame.webp ^
  --portrait public/assets/packs/human/portraits/fire_mage_flame.webp
```

3. 在 `src/assets/manifest.ts` 的 `SPRITES` 加一行（`footY: 0.04`），英雄外觀加進 `HERO_SKINS`
4. 在 `src/assets/packs.ts` 把狀態改成 `done`，執行 `npx tsx scripts/make-pack-readmes.ts` 更新 README

## 渲染規格（render_sprite.py 已固定，與遊戲一致）
| 項目 | 設定 |
| --- | --- |
| 相機 | 正交、俯角 36°（和遊戲鏡頭相同） |
| 角色朝向 | 轉 35°：朝右前方；遊戲中朝左時自動翻轉 |
| 構圖 | 自動框住整個模型，腳底在圖片下緣往上 4% |
| 背景 | 透明 |
| 格式 | WebP（含透明度），全身 512×512、頭像 256×256 |
| 燈光 | 主光與遊戲太陽同方向（左上前方）＋背後輪廓光 |

## 建議解析度
- 英雄、Boss、守護神：512
- 一般小怪、NPC：`--size 256`（畫面上看不出差別，記憶體只要四分之一）

## 3D 模型外觀（glTF，2026-12-08）
英雄外觀可以直接用 3D 模型（只用在英雄，小怪仍是 2D 圖）。程式在 `src/render/hero-model.ts`，模型清單在 `src/assets/manifest.ts` 的 `HERO_MODELS`。

暫代模型（火焰法師，工作室自製）：
```bash
"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --factory-startup -P tools/blender/export_mage_glb.py -- ^
  --out public/assets/packs/human/models/fire_mage_lowpoly.glb
```

正式模型規格：
- 格式：glTF 2.0 二進位 `.glb`（網格＋骨架＋全部動作在同一個檔），貼圖內嵌，建議 1024 以下
- 方向：正面朝 +Z（Blender 正面朝 -Y、匯出勾 +Y Up 即可）、腳底在原點；大小不限（遊戲依 `height` 自動縮放）
- 骨架：一般人形骨架即可（骨頭名稱不限），每個頂點最多 4 根骨頭影響
- 動作名稱：在 `HERO_MODELS.clips` 對照（idle、walk 循環；attack、cast、ult、roll、death 播一次，death 停在最後一格）。缺的動作會退回程式動作
- 面數：英雄最多 4 隻同時出現，建議 5,000～15,000 三角面、材質 1～3 個
