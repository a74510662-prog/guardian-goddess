"""溫泉場景圖（批次007 HUM-E01～E04）去洋紅底 → public/assets/packs/human/scene/

用法：python scripts/spring-art.py <定稿資料夾（含 HUM-E01.png～HUM-E04.png）>
- 洋紅底用「反混色」去背：越接近 #FF00FF 越透明，邊緣的柔邊（地面貼片的淡出）會保留半透明、不會留粉紅邊
- E01 溫泉池整張輸出，並印出水面範圍（給 world.ts 換算池子大小）
- E02、E03 各 6 格（2×3）輸出單張立體裝飾，E04 6 格地面貼片
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

GAME = Path(__file__).resolve().parent.parent
OUT = GAME / 'public' / 'assets' / 'packs' / 'human' / 'scene'

E02 = ['spring_rock_big', 'spring_rocks_flowers', 'spring_rock_spout', 'spring_fern', 'spring_flowers', 'spring_rock_mushroom']
E03 = ['spring_bucket', 'spring_towel_rack', 'spring_herb_basket', 'spring_jars', 'spring_bench', 'spring_brazier']
E04 = ['decal_wet_stone', 'decal_moss', 'decal_stone_path', 'decal_puddle', 'decal_leaf_grass', 'decal_rock_ground']


def unmix(rgb: np.ndarray, soft=False) -> np.ndarray:
    """洋紅底 → RGBA（反混色）
    soft：地面貼片的柔邊是「土色＋洋紅」混出來的，用線性模型（土色的 min(r,b)-g 約 -25）把洋紅整個扣掉"""
    f = rgb.astype(np.float32)
    r, g, b = f[..., 0], f[..., 1], f[..., 2]
    m = np.minimum(r, b) - g  # 洋紅＝255；棕、綠、藍水都很小或是負的
    if soft:
        a = np.clip((255 - m) / 280, 0, 1)
        a = np.clip((a - 0.08) / 0.92, 0, 1)
    else:
        a = 1 - np.clip((m - 40) / 200, 0, 1)
    a3 = np.maximum(a, 1e-3)[..., None]
    mag = np.array([255, 0, 255], np.float32)
    col = (f - (1 - a)[..., None] * mag) / a3
    col = np.clip(col, 0, 255)
    out = np.dstack([col, a * 255]).astype(np.uint8)
    out[a < 0.03] = 0
    return out


def crop(rgba: np.ndarray, pad=4) -> np.ndarray:
    ys, xs = np.where(rgba[..., 3] > 10)
    y0, y1 = max(0, ys.min() - pad), min(rgba.shape[0], ys.max() + 1 + pad)
    x0, x1 = max(0, xs.min() - pad), min(rgba.shape[1], xs.max() + 1 + pad)
    return rgba[y0:y1, x0:x1]


def cells(path: Path):
    """2 列 × 3 欄，白線分格（往內縮 8 像素避開白線）"""
    im = np.asarray(Image.open(path).convert('RGB'))
    H, W = im.shape[:2]
    for r in range(2):
        for c in range(3):
            yield im[r * H // 2 + 8:(r + 1) * H // 2 - 8, c * W // 3 + 8:(c + 1) * W // 3 - 8]


def save(rgba: np.ndarray, name: str, max_side=512):
    img = Image.fromarray(rgba, 'RGBA')
    s = min(1, max_side / max(img.size))
    if s < 1:
        img = img.resize((round(img.width * s), round(img.height * s)), Image.LANCZOS)
    img.save(OUT / f'{name}.webp', quality=90)
    print(f'  {name}: {img.size[0]}x{img.size[1]} aspect {img.size[0] / img.size[1]:.4f}')


def main(src: Path):
    OUT.mkdir(parents=True, exist_ok=True)
    # 溫泉池：整張（正方形），印出水面中心與半徑（佔圖寬比例）
    im = np.asarray(Image.open(src / 'HUM-E01.png').convert('RGB'))
    rgba = unmix(im)
    f = im.astype(int)
    water = (f[..., 1] > 150) & (f[..., 2] > 150) & (f[..., 0] < 150)
    ys, xs = np.where(water)
    H, W = im.shape[:2]
    print(f'pool water: cx {xs.mean() / W:.3f} cy {ys.mean() / H:.3f} '
          f'w {(np.percentile(xs, 99) - np.percentile(xs, 1)) / W:.3f} h {(np.percentile(ys, 99) - np.percentile(ys, 1)) / H:.3f}')
    save(rgba, 'spring_pool', 1024)
    for name, cell in zip(E02, cells(src / 'HUM-E02.png')):
        save(crop(unmix(cell)), name)
    for name, cell in zip(E03, cells(src / 'HUM-E03.png')):
        save(crop(unmix(cell)), name)
    for name, cell in zip(E04, cells(src / 'HUM-E04.png')):
        save(crop(unmix(cell, soft=True)), name)


if __name__ == '__main__':
    main(Path(sys.argv[1]))
