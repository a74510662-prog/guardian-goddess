# 把 GPT 畫的「一張圖裡好幾格動作」去背、依指定格子切出、對齊腳底，輸出橫向多格長條圖
# 背景可以是白底、洋紅底、黑底，或 GPT 假裝透明畫出來的灰白格子
# 用法：python scripts/action-sheet.py 原圖.png 輸出.webp "x0,y0,x1,y1" "x0,y0,x1,y1" ...
#   每個框是一格（依播放順序），座標是原圖像素；框只要大致包住角色即可
#   一格一張圖時：格子寫成「圖檔路徑」或「圖檔路徑@x0,y0,x1,y1」（原圖那個參數可以填 -）
# 輸出最後的 height_frac＝角色佔每格高度的比例，用來換算 manifest.ts 的 height
import sys
from collections import deque
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage


def background_mask(im):
    H, W, _ = im.shape
    mx, mn = im.max(axis=2), im.min(axis=2)
    corner = im[2, 2]
    if corner[0] > 200 and corner[1] < 80 and corner[2] > 200:
        # 環境變數 MAGENTA_TOL：衣服是紫色時要調小（2026-12-04 商人的紫色罩衫被挖掉，用 45）
        cand = np.abs(im - np.array([255, 0, 255])).max(axis=2) < int(__import__('os').environ.get('MAGENTA_TOL', 90))
    elif corner.max() < 40:
        # 黑底（2026-12-04 弓箭手）：只從外框往內填「幾乎全黑」的像素，深色衣服、靴子不會被挖空
        cand = mx < 14
    else:
        # 白底／灰白格子：很亮、幾乎沒有顏色
        cand = (mn > 200) & (mx - mn < 20)
    bg = np.zeros((H, W), bool)
    q = deque()
    for x in range(W):
        for y in (0, H - 1):
            if cand[y, x] and not bg[y, x]:
                bg[y, x] = True; q.append((y, x))
    for y in range(H):
        for x in (0, W - 1):
            if cand[y, x] and not bg[y, x]:
                bg[y, x] = True; q.append((y, x))
    while q:
        y, x = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < H and 0 <= nx < W and cand[ny, nx] and not bg[ny, nx]:
                bg[ny, nx] = True; q.append((ny, nx))
    # 被角色圍起來的小塊背景（腋下、披風縫）：夠大、夠亮的也挖掉
    if corner.max() < 40:
        # 被角色圍起來的純黑大塊（弓和弓弦之間）也挖掉；披風暗面不是純黑，不會被挖
        lab, n = ndimage.label((mx < 10) & ~bg)
        if n:
            sizes = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
            for i, sz in enumerate(sizes):
                if sz > 300:
                    bg |= lab == i + 1
        return bg
    lab, n = ndimage.label(cand & ~bg)
    if n:
        sizes = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
        # 白底：環境變數 WHITE_HOLE_MIN＝被圍住的小塊「無彩色」白也挖掉（2026-12-08 夜影狼尾巴與身體之間的縫）；
        # 牙齒、骨頭、白毛偏暖色（紅比藍高），不會被挖
        hole_min = int(__import__('os').environ.get('WHITE_HOLE_MIN', 0)) if corner.min() > 200 else 0
        if hole_min:
            chroma = ndimage.mean(mx - mn, lab, range(1, n + 1))
            warm = ndimage.mean(im[..., 0] - im[..., 2], lab, range(1, n + 1))
        for i, sz in enumerate(sizes):
            if sz > (30 if __import__('os').environ.get('MAGENTA_EDGE_ONLY') else 400):
                bg |= lab == i + 1
            elif hole_min and sz > hole_min and chroma[i] < 6 and warm[i] < 4:
                bg |= lab == i + 1
    return bg


def cut_image(path):
    im = np.asarray(Image.open(path).convert('RGB')).astype(np.float32)
    bg = background_mask(im)
    if im[2, 2, 0] > 200 and im[2, 2, 1] < 80 and im[2, 2, 2] > 200:
        # 洋紅底：混到洋紅的半透明殘影、霧氣、邊緣（紅和藍都明顯比綠高）一起去掉
        r, g, b = im[..., 0], im[..., 1], im[..., 2]
        spill = (np.minimum(r, b) - g > 45) & (np.abs(r - b) < 70)
        if __import__('os').environ.get('MAGENTA_EDGE_ONLY'):
            # 角色穿紫色衣服時（2026-12-04 防具／飾品商人）：只清背景旁邊 4 像素內的洋紅殘邊，衣服本身不動
            spill &= ndimage.binary_dilation(bg, iterations=4)
        bg |= spill
    # 邊緣：往內收 1 像素去掉色邊，再稍微柔化
    a = (~bg).astype(np.uint8) * 255
    a = Image.fromarray(a).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.6))
    return Image.fromarray(np.dstack([im.astype(np.uint8), np.asarray(a)]), 'RGBA')


def main():
    src, dst = sys.argv[1], sys.argv[2]
    cache = {}

    def get(path):
        if path not in cache:
            cache[path] = cut_image(path)
        return cache[path]

    cells = []
    for spec in sys.argv[3:]:
        if '@' in spec or not spec[0].isdigit():
            path, _, box = spec.partition('@')
            full = get(path)
            x0, y0, x1, y1 = (int(v) for v in box.split(',')) if box else (0, 0, full.width, full.height)
        else:
            full = get(src)
            x0, y0, x1, y1 = (int(v) for v in spec.split(','))
        c = full.crop((x0, y0, x1, y1))
        A = np.asarray(c.getchannel('A')) > 25
        # 只留這格裡最大的幾塊（去掉鄰格跨進來的碎片）
        lab, n = ndimage.label(A, structure=np.ones((3, 3)))
        sizes = ndimage.sum(A, lab, range(1, n + 1))
        keep = np.zeros_like(A)
        big = max(sizes)
        for i, sz in enumerate(sizes):
            if sz > big * 0.02:
                keep |= lab == i + 1
        arr = np.asarray(c).copy()
        arr[~keep] = 0
        ys, xs = np.where(keep)
        c = Image.fromarray(arr, 'RGBA').crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
        cells.append(c)
    print('sizes', [c.size for c in cells])
    # 水平對齊：每格「腳的範圍」（最下面 12%）的中心
    feet = []
    for c in cells:
        A = np.asarray(c.getchannel('A')) > 25
        low = A[int(c.height * 0.88):, :]
        xs = np.where(low.any(axis=0))[0]
        feet.append((xs.min() + xs.max()) / 2)
    maxh = max(c.height for c in cells)
    half = max(max(f, c.width - f) for f, c in zip(feet, cells))
    S = int(max(maxh / 0.92, half * 2 * 1.04)) + 2
    size = 512
    strip = Image.new('RGBA', (size * len(cells), size), (0, 0, 0, 0))
    for i, (c, f) in enumerate(zip(cells, feet)):
        can = Image.new('RGBA', (S, S), (0, 0, 0, 0))
        can.paste(c, (int(S / 2 - f), int(S - S * 0.04 - c.height)), c)
        strip.paste(can.resize((size, size), Image.LANCZOS), (i * size, 0))
    strip.save(dst, quality=92)
    print('height_frac', round(float(np.median([c.height for c in cells])) / S, 4), 'S', S)


main()
