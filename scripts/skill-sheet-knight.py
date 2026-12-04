"""騎士團長技能總表（GPT 批次002 HUM-S03，1536×1024，黑底、白線分區）切成遊戲用貼圖。

用法：python scripts/skill-sheet-knight.py <knight_skill_sheet.png>
輸出到 public/assets/packs/human/skills/：
  fx_holy_slash.webp      聖劍橫斬劍光 4 格（開口朝左、往右彎）
  fx_taunt_wave.webp      挑釁之盾嘲諷光波 4 格（斜 30 度橢圓）
  fx_guard_ring.webp      減傷護盾光環 4 格循環
  fx_charge_front.webp    盾牌衝鋒衝撞光 4 格循環（朝右）
  fx_charge_impact.webp   盾牌衝鋒落地衝擊 4 格
  holy_slash_icon.webp / shield_taunt_icon.webp / shield_charge_icon.webp  技能圖示 256
每組 4 格用同一個外框（4 格的聯集）裁切，位置才不會跳；格子寬高比印出來給 manifest 用。
"""
import importlib.util
import sys
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('fx', HERE / 'fx-sheet.py')
fx = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fx)
OUT = HERE.parent / 'public' / 'assets' / 'packs' / 'human' / 'skills'


def runs(mask: np.ndarray, min_len: int):
    out, start = [], None
    for i, v in enumerate(list(mask) + [False]):
        if v and start is None:
            start = i
        elif not v and start is not None:
            if i - start >= min_len:
                out.append((start, i))
            start = None
    return out


def strip(cells: list[np.ndarray], name: str, cell_h: int = 384) -> None:
    """4 格用聯集外框裁切後縮成同高，橫排成一條"""
    cleaned = [fx.clean(c) for c in cells]
    boxes = [fx.bbox(c) for c in cleaned]
    x0 = min(b[0] for b in boxes); y0 = min(b[1] for b in boxes)
    x1 = max(b[2] for b in boxes); y1 = max(b[3] for b in boxes)
    pad = 6
    h, w = cleaned[0].shape[:2]
    x0, y0, x1, y1 = max(0, x0 - pad), max(0, y0 - pad), min(w, x1 + pad), min(h, y1 + pad)
    frames = [fx.to_rgba(c[y0:y1, x0:x1]) for c in cleaned]
    fw, fh = frames[0].size
    s = cell_h / fh
    fw2 = round(fw * s)
    sheet = Image.new('RGBA', (fw2 * len(frames), cell_h))
    for i, f in enumerate(frames):
        sheet.paste(f.resize((fw2, cell_h), Image.LANCZOS), (i * fw2, 0))
    sheet.save(OUT / name, quality=88)
    print(f'{name}: {len(frames)} 格，每格 {fw2}x{cell_h} aspect(w/h)={fw2 / cell_h:.4f}')


def main(src: str) -> None:
    raw = np.asarray(Image.open(src).convert('RGB'))
    H, W = raw.shape[:2]
    white = raw.min(axis=2) > 200
    rows = runs(white.mean(axis=1) < 0.5, 40)
    print('列', rows)
    assert len(rows) == 5, rows
    def quarters(y0, y1, x0, x1):
        cw = (x1 - x0) / 4
        m = 5  # 白色分隔線的反鋸齒邊會殘留，四邊各內縮幾像素
        return [raw[y0 + m:y1 - m, round(x0 + i * cw) + m:round(x0 + (i + 1) * cw) - m] for i in range(4)]
    (a0, a1), (b0, b1), (c0, c1), (d0, d1), (e0, e1) = rows
    strip(quarters(a0, a1, 0, W), 'fx_holy_slash.webp')
    strip(quarters(b0, b1, 0, W), 'fx_taunt_wave.webp')
    # 第 3 列用白色直線分左右
    mid_white = white[c0:c1].mean(axis=0)
    split = int(np.argmax(mid_white[W // 4: W * 3 // 4])) + W // 4
    strip(quarters(c0, c1, 0, split - 3), 'fx_guard_ring.webp')
    strip(quarters(c0, c1, split + 4, W), 'fx_charge_front.webp')
    strip(quarters(d0, d1, 0, W), 'fx_charge_impact.webp')
    # 圖示：第 5 列找 3 個不是黑色的方塊
    band = raw[e0:e1]
    filled = band.max(axis=2) > 30
    cols = runs(filled.mean(axis=0) > 0.3, 60)
    print('圖示欄', cols)
    assert len(cols) == 3, cols
    for (x0, x1), name in zip(cols, ['holy_slash_icon.webp', 'shield_taunt_icon.webp', 'shield_charge_icon.webp']):
        sub = filled[:, x0:x1]
        ys = np.where(sub.mean(axis=1) > 0.3)[0]
        im = Image.fromarray(band[ys[0]:ys[-1] + 1, x0:x1]).resize((256, 256), Image.LANCZOS)
        im.save(OUT / name, quality=90)
        print(name, (x1 - x0, ys[-1] - ys[0] + 1))


if __name__ == '__main__':
    main(sys.argv[1])
