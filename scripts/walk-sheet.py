# 把 GPT 畫的 2x2 走路圖（白底或洋紅底）去背、切成 4 格、統一大小並對齊腳底，輸出橫向 4 格長條圖
# 用法：python scripts/walk-sheet.py 原圖.jpg public/assets/packs/<種族>/heroes/xxx_walk.webp
#       攻擊／施法圖加 --action：不逐格統一高度（舉劍、舉杖時外框會變高，硬拉齊角色會忽大忽小）
# 輸出最後的 height_frac＝角色佔圖片高度的比例，用來換算 manifest.ts 裡走路圖的 height
import sys
import numpy as np
from PIL import Image
from collections import deque

def cutout(path):
    im = np.asarray(Image.open(path).convert('RGB')).astype(np.float32)
    H, W, _ = im.shape
    corner = im[2, 2]
    magenta = corner[0] > 200 and corner[1] < 80 and corner[2] > 200
    if magenta:
        d = np.abs(im - np.array([255, 0, 255])).max(axis=2)
        cand = d < 90
    else:
        cand = im.min(axis=2) > 195
    bg = np.zeros((H, W), bool)
    q = deque()
    for x in range(W):
        for y in (0, H - 1):
            if cand[y, x] and not bg[y, x]: bg[y, x] = True; q.append((y, x))
    for y in range(H):
        for x in (0, W - 1):
            if cand[y, x] and not bg[y, x]: bg[y, x] = True; q.append((y, x))
    while q:
        y, x = q.popleft()
        for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
            if 0 <= ny < H and 0 <= nx < W and cand[ny, nx] and not bg[ny, nx]:
                bg[ny, nx] = True; q.append((ny, nx))
    a = np.ones((H, W), np.float32)
    out = im.copy()
    if magenta:
        a[bg] = 0
    else:
        ca = (255 - im).max(axis=2) / 255.0
        a[bg] = ca[bg]
        a = np.clip((a - 0.03) / 0.97, 0, 1)
        col = (im - 255 * (1 - a[..., None])) / np.maximum(a, 1e-3)[..., None]
        out[bg] = np.clip(col[bg], 0, 255)
    return Image.fromarray(np.dstack([out, a * 255]).astype(np.uint8), 'RGBA')

action = '--action' in sys.argv
args = [a for a in sys.argv[1:] if a != '--action']
src, dst, size = args[0], args[1], int(args[2]) if len(args) > 2 else 512
img = cutout(src)
W, H = img.size
hw, hh = W // 2, H // 2
# 依「連在一起的圖塊」分配到四格（角色可能稍微跨過中線，不能硬切）
from scipy import ndimage
arr = np.asarray(img)
A = arr[..., 3] > 8
lab, n = ndimage.label(A, structure=np.ones((3, 3)))
sizes = ndimage.sum(A, lab, range(1, n + 1))
coms = ndimage.center_of_mass(A, lab, range(1, n + 1))
cell_masks = [np.zeros_like(A) for _ in range(4)]
for i, (sz, (cy, cx)) in enumerate(zip(sizes, coms)):
    if sz < 30: continue
    k = (0 if cy < hh else 2) + (0 if cx < hw else 1)
    cell_masks[k] |= lab == (i + 1)
cells, boxes = [], []
for m in cell_masks:
    ys, xs = np.where(m)
    b = (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)
    sub = arr.copy(); sub[~m] = 0
    c = Image.fromarray(sub, 'RGBA').crop(b)
    cells.append(c); boxes.append((0, 0, c.width, c.height))
print('sizes', [c.size for c in cells])
# 四格的角色高度統一（AI 每格大小會差幾 %，播放時會忽大忽小）
target = float(np.median([b[3] - b[1] for b in boxes]))
if not action:
  cells = [c.resize((max(1, round(c.width * target / c.height)), round(target)), Image.LANCZOS) for c in cells]
boxes = [(0, 0, c.width, c.height) for c in cells]
# 水平對齊：以每格「腳的範圍」（最下面 15% 的中心）對齊，避免武器長短影響
feet = []
for c, b in zip(cells, boxes):
    cA = np.asarray(c.getchannel('A')) > 25
    low = cA[b[3] - int((b[3] - b[1]) * 0.15):b[3], :]
    xs = np.where(low.any(axis=0))[0]
    feet.append((xs.min() + xs.max()) / 2)
# 畫布：要放得下四格中最高的、以及腳中心往左右最遠的部位
maxh = max(b[3] - b[1] for b in boxes)
half = max(max(f - b[0], b[2] - f) for f, b in zip(feet, boxes))
S = int(max(maxh / 0.92, half * 2 * 1.04)) + 2
frames = []
for c, b, f in zip(cells, boxes, feet):
    can = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    can.paste(c, (int(S / 2 - f), int(S - S * 0.04 - b[3])), c)
    frames.append(can.resize((size, size), Image.LANCZOS))
strip = Image.new('RGBA', (size * 4, size), (0, 0, 0, 0))
for i, f in enumerate(frames):
    strip.paste(f, (i * size, 0))
strip.save(dst, quality=90, method=6)
print('saved', dst, strip.size, 'height_frac', round(target / S, 4))
