"""城牆小門美術（批次025 HUM-E16～E17）→ public/assets/packs/human/scene/

用法：python scripts/postern-art.py <定稿資料夾（含 HUM-E16.png、HUM-E17.png）>
- E16 王都切石無縫貼圖：原圖已經四邊無縫，直接縮成 512 → tile_cut_stone.webp
- E17 小門裝飾總表（洋紅底，優先用 原圖/HUM-E17.png）：上排 3 格 512×512（徽記小盾、提燈正面、提燈正側面）、
  下排 2 格 768×512（拱心石金飾、石球連石座）；用 spring-art.py 的反混色去背、裁掉空白，各存一張
  每張的寬高比寫到 src/assets/postern-art.json（render/postern.ts 讀）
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
INFO_JSON = GAME / 'src' / 'assets' / 'postern-art.json'

# (名稱, 左, 上, 右, 下)：E17 的格子（像素）；往內縮 MARGIN 避開分隔線
E17 = [
    ('postern_crest', 0, 0, 512, 512),
    ('postern_lantern_front', 512, 0, 1024, 512),
    ('postern_lantern_side', 1024, 0, 1536, 512),
    ('postern_keystone', 0, 512, 768, 1024),
    ('postern_ball', 768, 512, 1536, 1024),
]
MARGIN = 14


def largest_blob(rgba: np.ndarray) -> np.ndarray:
    """只留最大的一塊（分隔線殘渣、雜點去掉）"""
    from collections import deque
    a = rgba[..., 3] > 10
    H, W = a.shape
    lab = np.zeros((H, W), np.int32)
    best, best_n, n = 0, 0, 0
    for y0, x0 in zip(*np.where(a)):
        if lab[y0, x0]:
            continue
        n += 1
        q = deque([(y0, x0)])
        lab[y0, x0] = n
        cnt = 0
        while q:
            y, x = q.popleft()
            cnt += 1
            for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= yy < H and 0 <= xx < W and a[yy, xx] and not lab[yy, xx]:
                    lab[yy, xx] = n
                    q.append((yy, xx))
        if cnt > best_n:
            best, best_n = n, cnt
    out = rgba.copy()
    # 半透明的柔邊（alpha<=10）沒有標記，保留靠近主體的
    keep = lab == best
    near = np.zeros_like(keep)
    ys, xs = np.where(keep)
    near[max(0, ys.min() - 2):ys.max() + 3, max(0, xs.min() - 2):xs.max() + 3] = True
    out[(lab != best) & (lab != 0)] = 0
    out[~near] = 0
    return out


def despill(rgba: np.ndarray) -> np.ndarray:
    """半透明邊緣去洋紅殘色：r、b 都比 g 高出 10 以上的（偏洋紅）壓回去；太淡的邊直接透明"""
    out = rgba.astype(np.int32)
    a = out[..., 3]
    edge = (a > 0) & (a < 250)
    r, g, b = out[..., 0], out[..., 1], out[..., 2]
    lim = g + 10
    out[..., 0] = np.where(edge & (np.minimum(r, b) > lim), np.minimum(r, lim + (r - np.minimum(r, b))), r)
    out[..., 2] = np.where(edge & (np.minimum(r, b) > lim), np.minimum(b, lim + (b - np.minimum(r, b))), b)
    out[a < 60] = 0
    return out.clip(0, 255).astype(np.uint8)


def main(src: Path):
    OUT.mkdir(parents=True, exist_ok=True)
    Image.open(src / 'HUM-E16.png').convert('RGB').resize((512, 512), Image.LANCZOS).save(OUT / 'tile_cut_stone.webp', quality=90)
    print('  tile_cut_stone 512x512')
    # 2026-12-08 定稿檔曾被工具壓成 24 色 → 有原圖就用原圖（洋紅約 (248,4,248)）
    e17 = src / '原圖' / 'HUM-E17.png'
    if not e17.exists():
        e17 = src / 'HUM-E17.png'
    im = np.asarray(Image.open(e17).convert('RGB'))
    info = {}
    for name, x0, y0, x1, y1 in E17:
        cell = im[y0 + MARGIN:y1 - MARGIN, x0 + MARGIN:x1 - MARGIN]
        rgba = sa.crop(despill(largest_blob(sa.unmix(cell))), pad=2)
        sa.save(rgba, name)
        info[name] = {'aspect': round(rgba.shape[1] / rgba.shape[0], 4)}
    INFO_JSON.write_text(json.dumps(info, indent=1), encoding='utf-8')


if __name__ == '__main__':
    main(Path(sys.argv[1]))
