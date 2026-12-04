# 把 GPT 一次畫好的「火鳳凰／飛盾／旋風斬」素材總表切成遊戲用的圖（2026-12-03 第一版）。
# 總表：定稿圖/技能特效/鳳凰重生技能特效素材表.png（1536×1024，各區用白線隔開）
# 用法：python scripts/skill-sheet-phoenix.py 總表.png
import importlib.util
import sys
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).parent
def load(name, file):
    spec = importlib.util.spec_from_file_location(name, HERE / file)
    mod = importlib.util.module_from_spec(spec)
    sys.argv, argv = [sys.argv[0]], sys.argv  # 兩個腳本在 import 時不會跑 main（action-sheet 會），先擋掉參數
    try:
        spec.loader.exec_module(mod)
    except (SystemExit, IndexError):
        pass
    sys.argv = argv
    return mod

fx = load('fx_sheet', 'fx-sheet.py')
src = sys.argv[1]
raw = np.asarray(Image.open(src).convert('RGB'))
OUT = HERE.parent / 'public/assets/packs/human/skills'


def black_strip(name, y0, y1, x0, x1, n, cell=512):
    """黑底的 n 格：平均切成 n 格，每格保持原本的相對位置（GPT 畫的動作位置不亂動），轉成透明後排成橫條"""
    w = (x1 - x0) / n
    crops = [raw[y0:y1, int(x0 + i * w):int(x0 + (i + 1) * w)] for i in range(n)]
    # 每格都放進同樣大小的正方形畫布（以這一列最大的寬高為準），保持比例
    side = max(max(c.shape[0], c.shape[1]) for c in crops)
    frames = []
    for c in crops:
        c = fx.clean(c.copy())
        canvas = np.zeros((side, side, 3), np.uint8)
        oy = (side - c.shape[0]) // 2
        ox = (side - c.shape[1]) // 2
        canvas[oy:oy + c.shape[0], ox:ox + c.shape[1]] = c
        frames.append(fx.to_rgba(canvas).resize((cell, cell), Image.LANCZOS))
    sheet = Image.new('RGBA', (cell * n, cell), (0, 0, 0, 0))
    for i, f in enumerate(frames):
        sheet.paste(f, (i * cell, 0))
    sheet.save(OUT / name, quality=90)
    # 內容在格子裡的高度比例（換算遊戲裡的大小用）
    a = np.asarray(sheet)[..., 3] > 30
    ys = np.where(a.any(axis=1))[0]
    print(f'{name}: {n} 格，原始邊長 {side}px，內容高 {(ys.max() - ys.min() + 1) / cell:.3f}，下緣 {(cell - 1 - ys.max()) / cell:.3f}')


def icon(name, x0, x1, y0=762, y1=1005):
    """圖示：位置由欄／列的亮度分布量出來（左右 291～571、629～910、969～1250，上下 762～1005）"""
    c = raw[y0:y1, x0:x1]
    Image.fromarray(c).resize((256, 256), Image.LANCZOS).save(OUT / name, quality=92)
    print(f'{name}: 原始 {c.shape[1]}x{c.shape[0]}')


def magenta_single(name, x0, y0, x1, y1, size=384):
    """洋紅底的實體物品（飛盾）：去背、裁邊、置中放進正方形"""
    c = raw[y0:y1, x0:x1].astype(np.float32)
    r, g, b = c[..., 0], c[..., 1], c[..., 2]
    # 洋紅與混到洋紅的光暈：紅、藍都明顯比綠高
    bg = (np.minimum(r, b) - g > 60) & (np.abs(r - b) < 80)
    alpha = np.where(bg, 0, 255).astype(np.uint8)
    im = Image.fromarray(np.dstack([c.astype(np.uint8), alpha]), 'RGBA')
    bb = im.getchannel('A').point(lambda v: 255 if v > 0 else 0).getbbox()
    im = im.crop(bb)
    side = max(im.size)
    sq = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    sq.paste(im, ((side - im.width) // 2, (side - im.height) // 2))
    sq.resize((size, size), Image.LANCZOS).save(OUT / name, quality=92)
    print(f'{name}: {im.width}x{im.height}')


black_strip('phoenix_fly.webp', 6, 172, 0, 1536, 4)
black_strip('phoenix_egg.webp', 174, 339, 0, 1536, 4)
black_strip('fx_phoenix_rebirth.webp', 348, 523, 0, 1536, 4)
black_strip('fx_whirlwind.webp', 533, 740, 304, 1536, 4)
magenta_single('flying_shield.webp', 4, 532, 292, 741)
icon('phoenix_icon.webp', 291, 571)
icon('shield_throw_icon.webp', 629, 910)
icon('whirlwind_icon.webp', 969, 1250)
