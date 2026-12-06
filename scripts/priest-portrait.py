# 祭司立繪（批次015 HUM-H04，白底 1024×1024）去背 → 選角縮圖 heroes/priest_thumb.webp（512，腳底在下方 4%）、頭像 portraits/priest.webp（256）
# 白底只從外框往內填；被圍起來的白色只挖「幾乎純白」的塊，法杖中央的白色星星保留
# 用法：python scripts/priest-portrait.py 立繪.png
import sys
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

im = np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(int)
mx, mn = im.max(2), im.min(2)
lab, _ = ndimage.label((mn > 200) & (mx - mn < 20))
border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
bg = np.isin(lab, list(border))
strict = (mn > 238) & (mx - mn < 12) & ~bg
l2, n2 = ndimage.label(strict)
if n2:
    cms = ndimage.center_of_mass(strict, l2, range(1, n2 + 1))
    sz = ndimage.sum(strict, l2, range(1, n2 + 1))
    for i, (s, (cy, cx)) in enumerate(zip(sz, cms)):
        # 法杖中央的白色星星（中心約 727,118）不挖
        if s > 40 and np.hypot(cx - 727, cy - 118) > 32:
            bg |= l2 == i + 1
a = Image.fromarray((~bg).astype(np.uint8) * 255).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.6))
full = Image.fromarray(np.dstack([im.astype(np.uint8), np.asarray(a)]), 'RGBA')
A = np.asarray(full.getchannel('A')) > 25
ys, xs = np.where(A)
c = full.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
S = int(max(c.height / 0.92, c.width * 1.04))
can = Image.new('RGBA', (S, S), (0, 0, 0, 0))
can.paste(c, ((S - c.width) // 2, int(S - S * 0.04 - c.height)), c)
can.resize((512, 512), Image.LANCZOS).save('public/assets/packs/human/heroes/priest_thumb.webp', quality=92)
full.crop((310, 30, 710, 430)).resize((256, 256), Image.LANCZOS).save('public/assets/packs/human/portraits/priest.webp', quality=92)
print('ok')
