#!/bin/bash
# 祭司・米拉動作圖（批次015 HUM-H04-A1～A3，1536×1024 洋紅底白線分格）切格；在 game 資料夾執行
# 框都往格線內縮 4 像素，避免白線被當成角色
set -e
S="${1:-C:/Users/KHUser/Desktop/AI遊戲工作室/美術/定稿/人類/英雄/祭司}"
O=public/assets/packs/human/heroes
row4(){ echo "4,$1,380,$2 388,$1,764,$2 772,$1,1148,$2 1156,$1,1532,$2"; }
row6(){ echo "4,$1,252,$2 260,$1,508,$2 516,$1,764,$2 772,$1,1020,$2 1028,$1,1276,$2 1284,$1,1532,$2"; }
python scripts/action-sheet.py "$S/HUM-H04-A1.png" $O/priest_idle.webp $(row4 4 336)        # 待機 4
python scripts/action-sheet.py "$S/HUM-H04-A1.png" $O/priest_walk.webp $(row6 345 667)      # 走路 6
python scripts/action-sheet.py "$S/HUM-H04-A1.png" $O/priest_attack.webp $(row6 676 1020)   # 普攻聖光彈 6
python scripts/action-sheet.py "$S/HUM-H04-A2.png" $O/priest_cast.webp $(row4 4 336)        # 舉杖施法 4
python scripts/action-sheet.py "$S/HUM-H04-A2.png" $O/priest_ult.webp $(row4 344 678)       # 大招神聖祝福 4
python scripts/action-sheet.py "$S/HUM-H04-A2.png" $O/priest_death.webp $(row6 686 1020)    # 倒地 6
python scripts/action-sheet.py "$S/HUM-H04-A3.png" $O/priest_back_walk.webp $(row4 5 507)   # 背面走路 4
python scripts/action-sheet.py "$S/HUM-H04-A3.png" $O/priest_back_idle.webp $(row4 515 1019) # 背面待機 4
python scripts/priest-portrait.py "$S/HUM-H04.png"                                          # 立繪 → 縮圖、頭像
python -c "from PIL import Image; i=Image.open('$O/priest_idle.webp'); i.crop((0,0,i.width//4,i.height)).save('$O/priest_thumb.webp', quality=92)"   # 選角縮圖＝待機第 1 格（同攻箭手）
