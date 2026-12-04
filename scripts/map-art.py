"""地圖美術（批次009 HUM-E05～E14）→ public/assets/packs/human/scene/

用法：python scripts/map-art.py <定稿資料夾（含 HUM-E05.png～HUM-E14.png）>
- E05～E10 無縫貼圖：用「錯位半張再淡入」修邊，保證上下左右接得起來；縮成 512
- E11 樹 6、E12 灌木岩石 6、E13 花草 8：去洋紅底後打包成一張圖集 forest_atlas.webp，
  每格的位置寫到 src/assets/forest-atlas.json（render/forest.ts 讀）
- E14 空地與林地貼片 6：柔邊反混色，各自一張
"""
import importlib.util
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('sa', HERE / 'spring-art.py')
sa = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sa)
GAME = HERE.parent
OUT = GAME / 'public' / 'assets' / 'packs' / 'human' / 'scene'
ATLAS_JSON = GAME / 'src' / 'assets' / 'forest-atlas.json'

TILES = {'HUM-E05': 'tile_grass', 'HUM-E06': 'tile_forest_floor', 'HUM-E07': 'tile_dirt_road',
         'HUM-E08': 'tile_city_paving', 'HUM-E09': 'tile_wall_stone', 'HUM-E10': 'tile_roof_blue'}
E11 = ['tree_oak', 'tree_pine', 'tree_birch', 'tree_ancient', 'tree_round', 'tree_cluster']
E12 = ['bush_round', 'bush_berry', 'log_mossy', 'stump', 'rock_big', 'rock_group']
E13 = ['grass_short', 'grass_tall', 'flower_white', 'flower_yellow', 'fern', 'mushrooms', 'reeds', 'pebbles']
E14 = ['clearing_a', 'clearing_b', 'clearing_c', 'decal_leaves', 'decal_roots', 'decal_mud']
# 圖集裡每種的高度（像素）：樹最大
ATLAS_H = {'tree': 480, 'bush': 260, 'log': 220, 'stump': 220, 'rock': 260}


def seamless(img: Image.Image) -> Image.Image:
    a = np.asarray(img.convert('RGB')).astype(np.float32)
    H, W = a.shape[:2]
    rolled = np.roll(np.roll(a, H // 2, axis=0), W // 2, axis=1)
    # 權重：中間用原圖，靠邊用錯位圖（錯位圖的邊本來就接得起來）
    yy = np.minimum(np.arange(H), H - 1 - np.arange(H)) / (H * 0.16)
    xx = np.minimum(np.arange(W), W - 1 - np.arange(W)) / (W * 0.16)
    w = np.clip(np.minimum(yy[:, None], xx[None, :]), 0, 1)
    w = w * w * (3 - 2 * w)
    out = a * w[..., None] + rolled * (1 - w[..., None])
    return Image.fromarray(out.astype(np.uint8))


def cells(path: Path, rows: int, cols: int):
    im = np.asarray(Image.open(path).convert('RGB'))
    H, W = im.shape[:2]
    for r in range(rows):
        for c in range(cols):
            yield im[r * H // rows + 8:(r + 1) * H // rows - 8, c * W // cols + 8:(c + 1) * W // cols - 8]


def main(src: Path):
    OUT.mkdir(parents=True, exist_ok=True)
    for code, name in TILES.items():
        img = seamless(Image.open(src / f'{code}.png')).resize((512, 512), Image.LANCZOS)
        img.save(OUT / f'{name}.webp', quality=90)
        print(' ', name)
    # 圖集
    sprites = []
    for names, code, rows, cols in ((E11, 'HUM-E11', 2, 3), (E12, 'HUM-E12', 2, 3), (E13, 'HUM-E13', 2, 4)):
        for name, cell in zip(names, cells(src / f'{code}.png', rows, cols)):
            rgba = sa.crop(sa.unmix(cell), pad=2)
            img = Image.fromarray(rgba, 'RGBA')
            h = ATLAS_H.get(name.split('_')[0], 150)
            img = img.resize((max(1, round(img.width * h / img.height)), h), Image.LANCZOS)
            sprites.append((name, img))
    # 一列一列排（高的先排）
    AW = 2048
    sprites.sort(key=lambda s: -s[1].height)
    x = y = rowh = 0
    place = {}
    for name, img in sprites:
        if x + img.width > AW:
            x = 0
            y += rowh + 2
            rowh = 0
        place[name] = (x, y, img)
        x += img.width + 2
        rowh = max(rowh, img.height)
    AH = 1 << (y + rowh - 1).bit_length()
    atlas = Image.new('RGBA', (AW, AH))
    info = {}
    for name, (px, py, img) in place.items():
        atlas.paste(img, (px, py))
        # uv：左、下、寬、高（three.js 的 v 從下往上）
        info[name] = {'uv': [round(px / AW, 5), round(1 - (py + img.height) / AH, 5), round(img.width / AW, 5), round(img.height / AH, 5)],
                      'aspect': round(img.width / img.height, 4)}
    atlas.save(OUT / 'forest_atlas.webp', quality=90)
    ATLAS_JSON.write_text(json.dumps(info, indent=1), encoding='utf-8')
    print('  atlas', AW, AH, len(info))
    for name, cell in zip(E14, cells(src / 'HUM-E14.png', 2, 3)):
        sa.save(sa.crop(sa.unmix(cell, soft=True)), name)


if __name__ == '__main__':
    main(Path(sys.argv[1]))
