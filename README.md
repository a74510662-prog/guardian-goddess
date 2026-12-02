# 守護女神（暫名）

守護地圖中央神像、抵擋一波波敵人的網頁遊戲。Vite + TypeScript + Three.js，電腦與手機都能玩。

## 指令

```bash
npm install
npm run dev        # 開發伺服器 http://localhost:5180
npm run build      # 打包到 dist/
npm run sim        # 無畫面跑規則層（簡單 AI 自動打一場，用來驗證數值）
```

測試用網址參數：`?wave=4` 直接從第 4 波開始。

## 架構

```
src/
  core/      規則層（純 TS，不碰 three.js / DOM，固定每秒 20 次 step）
    sim.ts         入口：step(指令) → 新狀態 + 事件
    types.ts       狀態、指令、事件的型別
    data/          英雄、敵人、波次、地圖數值表（調平衡改這裡）
    systems/       英雄技能、敵人 AI、投射物、波次、戰鬥公式
  render/    畫面層：讀狀態補幀、依事件精確時間播特效
  input/     鍵盤＋虛擬搖桿 → 移動方向（主迴圈包成指令）
  ui/        HUD
  save/      localStorage 存檔（try/catch）
  assets/manifest.ts   素材清單（換美術只改這裡）
public/assets/sprites/ 替代圖（原創 SVG，角色一律畫朝右）
```

- 玩家輸入一律轉成 `{ type: 'move', tick, playerId, dx, dy }` 指令。
- 玩家存放在 `state.players` 清單，單人版也一樣。
- 技能時間軸用「排程動作」精確到毫秒，畫面層依事件時間播放；規則層在對應 tick 結算。
