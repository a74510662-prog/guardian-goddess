# 把 GPT 畫的「火焰法師技能素材總表」切成遊戲用的圖（2026-12-03 第一版，沒有烈焰新星）。
# 總表：定稿圖/技能特效/fire_mage_skill_sheet.png（1536×1024，5 區用白線隔開，位置由亮度分布量出）
# 用法：python scripts/skill-sheet-mage.py 總表.png
import importlib.util
import sys
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).parent
spec = importlib.util.spec_from_file_location('fx_sheet', HERE / 'fx-sheet.py')
fx = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fx)

raw = np.asarray(Image.open(sys.argv[1]).convert('RGB'))
OUT = HERE.parent / 'public/assets/packs/human/skills'


def strip(name, y0, y1, xs, cell=512):
    """黑底多格：每格依 xs 的左右範圍切出，放進同樣大小的正方形（保持相對位置），轉透明後排成橫條"""
    crops = [raw[y0:y1, a:b] for a, b in xs]
    side = max(max(c.shape[0], c.shape[1]) for c in crops)
    sheet = Image.new('RGBA', (cell * len(crops), cell), (0, 0, 0, 0))
    for i, c in enumerate(crops):
        c = fx.clean(c.copy())
        can = np.zeros((side, side, 3), np.uint8)
        oy, ox = (side - c.shape[0]) // 2, (side - c.shape[1]) // 2
        can[oy:oy + c.shape[0], ox:ox + c.shape[1]] = c
        sheet.paste(fx.to_rgba(can).resize((cell, cell), Image.LANCZOS), (i * cell, 0))
    sheet.save(OUT / name, quality=90)
    print(f'{name}: {len(crops)} 格，原始邊長 {side}px')


def even(x0, x1, n):
    w = (x1 - x0) / n
    return [(int(x0 + i * w), int(x0 + (i + 1) * w)) for i in range(n)]


def single(name, y0, y1, x0, x1, stretch_y=1.0, longest=768):
    """黑底單張：裁黑邊；stretch_y＞1 時把斜看的橢圓拉回正圓（要平貼地面用）"""
    a = fx.clean(raw[y0:y1, x0:x1].copy())
    bx0, by0, bx1, by1 = fx.bbox(a)
    im = fx.to_rgba(a[by0:by1, bx0:bx1])
    if stretch_y != 1.0:
        im = im.resize((im.width, round(im.height * stretch_y)), Image.LANCZOS)
    s = longest / max(im.size)
    im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    im.save(OUT / name, quality=90)
    print(f'{name}: {im.width}x{im.height} aspect={im.width / im.height:.4f}')


def icon(name, x0, x1, y0=759, y1=1001):
    Image.fromarray(raw[y0:y1, x0:x1]).resize((256, 256), Image.LANCZOS).save(OUT / name, quality=92)
    print(name)


strip('fx_fireball.webp', 4, 175, even(3, 1533, 4))
strip('fx_fireball_hit.webp', 180, 353, even(3, 1533, 4))
single('fx_fire_arrow.webp', 358, 551, 60, 240)
strip('fx_fire_arrow_impact.webp', 358, 551, [(290, 525), (530, 815), (820, 1075)])
# 法陣：寬是高的約 2.2 倍（斜 30 度看），拉回正圓後平貼地面
a = raw[358:551, 1100:1530]
m = a.max(axis=2) > 30
ys, xs = np.where(m)
ratio = (xs.max() - xs.min()) / (ys.max() - ys.min())
single('fx_fire_circle.webp', 358, 551, 1100, 1530, stretch_y=ratio)
strip('fx_phoenix_breath.webp', 556, 733, even(3, 1533, 4))
icon('fireball_icon.webp', 320, 568)
icon('fire_arrow_icon.webp', 643, 892)
icon('fire_storm_icon.webp', 967, 1216)
