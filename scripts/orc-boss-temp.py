# 第 10／15 波 Boss（祖靈薩滿、咒幻師）暫代圖（2026-12-08）：python scripts/orc-boss-temp.py
# 批次029 動作圖還沒出圖 → 先用立繪定稿做單張 billboard，定稿後換成動作圖（manifest.ts 換網址＋格數即可）。
#   ORC-H02     祖靈薩滿立繪（白底）       → packs/orc/heroes/orc_shaman_idle.webp
#   ORC-H03     咒幻師立繪（白底）         → packs/orc/heroes/orc_hexer_idle.webp
#   ORC-H03-W1  夜影狼立繪（白底）         → packs/orc/heroes/orc_hexer_wolf.webp
#   血魄圖騰（敵人版）：ORC-H02 法杖頂的面具＋程式畫的木樁、紅色染色 → packs/orc/heroes/orc_blood_totem.webp
# 印出的比例要抄進 manifest.ts。
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

ROOT = os.path.join(os.path.dirname(__file__), '..')
ART = os.environ.get('ART_DIR', 'C:/Users/KHUser/Desktop/AI遊戲工作室/美術/定稿')
DST = os.path.join(ROOT, 'public', 'assets', 'packs', 'orc', 'heroes')
os.makedirs(DST, exist_ok=True)


def cutout(rel):
    """白底去背：從邊緣連通的「接近白色」區域當背景（角色內部的白色不會被挖掉），邊緣柔化"""
    im = Image.open(os.path.join(ART, rel)).convert('RGB')
    a = np.asarray(im).astype(int)
    white = (a.min(axis=2) > 228) & (a.max(axis=2) - a.min(axis=2) < 18)
    lab, _ = ndimage.label(white)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bg = np.isin(lab, list(border))
    alpha = (~bg).astype(np.uint8) * 255
    al = Image.fromarray(alpha).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    out = im.convert('RGBA')
    out.putalpha(al)
    return out


def crop(im):
    box = im.getchannel('A').point(lambda v: 255 if v > 20 else 0).getbbox()
    return im.crop(box)


def save(im, name, height=560):
    w = round(im.width * height / im.height)
    im = im.resize((w, height), Image.LANCZOS)
    im.save(os.path.join(DST, name), 'WEBP', quality=90)
    print(f'{name}: {w}x{height} 寬高比 {w / height:.3f}')


save(crop(cutout('獸人/英雄/祖靈薩滿/ORC-H02.png')), 'orc_shaman_idle.webp')
save(crop(cutout('獸人/英雄/咒幻師/ORC-H03.png')), 'orc_hexer_idle.webp')
save(crop(cutout('獸人/英雄/咒幻師/ORC-H03-W1.png')), 'orc_hexer_wolf.webp', 400)

# 血魄圖騰：取薩滿法杖頂端的面具（x 815～1080、y 20～470），下面程式畫木樁，整體偏血紅
sh = cutout('獸人/英雄/祖靈薩滿/ORC-H02.png')
mask = crop(sh.crop((815, 20, 1080, 470)))
W, H = 300, 900
canvas = Image.new('RGBA', (W, H), (0, 0, 0, 0))
d = ImageDraw.Draw(canvas)
top = mask.height - 40
# 木樁
d.rectangle((W // 2 - 26, top, W // 2 + 26, H - 10), fill=(96, 58, 34, 255), outline=(52, 30, 18, 255), width=5)
for i in range(6):
    y = top + 60 + i * 120
    d.polygon([(W // 2 - 28, y), (W // 2 + 28, y + 30), (W // 2 + 28, y + 52), (W // 2 - 28, y + 22)], fill=(150, 28, 30, 255))
# 底座小石堆
d.ellipse((W // 2 - 90, H - 60, W // 2 + 90, H - 2), fill=(70, 60, 55, 255), outline=(40, 34, 30, 255), width=4)
canvas.alpha_composite(mask, ((W - mask.width) // 2, 0))
# 敵人版染成血紅（玩家版是原色），讓人看得出「這根可以打」
arr = np.asarray(canvas).astype(float)
arr[..., 0] = np.clip(arr[..., 0] * 1.15 + 25, 0, 255)
arr[..., 1] *= 0.55
arr[..., 2] *= 0.55
canvas = crop(Image.fromarray(arr.astype(np.uint8), 'RGBA'))
save(canvas, 'orc_blood_totem.webp', 400)
