"""把 GPT 畫的黑底特效圖整理成遊戲用貼圖：黑色轉成透明（RGBA），遊戲用一般混合顯示。

為什麼不用發光疊加：淺色石板地上疊加會整片泛白，暗紅、餘燼也會跟著發亮。
轉成透明度之後，暗紅就是半透明的暗紅，火焰在亮地板上也有對比。

用法：
  python scripts/fx-sheet.py single  <輸入圖> <輸出.webp> [最長邊=768]
      單張：裁掉多餘黑邊後輸出，並印出寬高比與底部位置
  python scripts/fx-sheet.py grid    <輸入圖> <輸出.webp> [每格=512]
      多格：自動找出格子（格子之間可以是白色或黑色間隔），依由左到右、由上到下排成一條橫向長圖

處理：
- 暗部壓成純黑（JPEG 雜訊在疊加時會變成一層霧）
- 白色間隔、白邊一律去掉（疊加時白色會整片發光）
"""
import sys

import numpy as np
from PIL import Image

BLACK_CUT = 14  # 亮度低於這個值視為黑


def clean(a: np.ndarray) -> np.ndarray:
    """暗部壓黑：亮度 < BLACK_CUT 歸零，其餘平滑拉回，避免邊緣出現硬邊"""
    lum = a.max(axis=2, keepdims=True).astype(np.float32)
    k = np.clip((lum - BLACK_CUT) / 18.0, 0, 1)
    return (a.astype(np.float32) * k).astype(np.uint8)


def to_rgba(a: np.ndarray) -> Image.Image:
    """黑底轉透明：透明度＝最亮的顏色通道，顏色除以透明度還原（黑色漸層變成半透明）"""
    f = a.astype(np.float32)
    alpha = f.max(axis=2, keepdims=True)
    rgb = np.where(alpha > 0, f * 255.0 / np.maximum(alpha, 1), 0)
    out = np.concatenate([rgb, alpha], axis=2).clip(0, 255).astype(np.uint8)
    return Image.fromarray(out, 'RGBA')


def bbox(a: np.ndarray, thr: int = 24):
    m = a.max(axis=2) > thr
    ys, xs = np.where(m)
    return xs.min(), ys.min(), xs.max() + 1, ys.max() + 1


def single(src: str, dst: str, longest: int = 768) -> None:
    a = clean(np.asarray(Image.open(src).convert('RGB')))
    x0, y0, x1, y1 = bbox(a)
    pad = int(max(x1 - x0, y1 - y0) * 0.04)
    x0, y0 = max(0, x0 - pad), max(0, y0 - pad)
    x1, y1 = min(a.shape[1], x1 + pad), min(a.shape[0], y1 + pad)
    im = to_rgba(a[y0:y1, x0:x1])
    s = longest / max(im.size)
    im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    im.save(dst, quality=88)
    print(f'{dst}: {im.width}x{im.height} aspect(w/h)={im.width / im.height:.4f}')


def segments(white_frac: np.ndarray, min_len: int):
    """白色比例低的連續區段＝格子"""
    inside = white_frac < 0.5
    out, start = [], None
    for i, v in enumerate(list(inside) + [False]):
        if v and start is None:
            start = i
        elif not v and start is not None:
            if i - start >= min_len:
                out.append((start, i))
            start = None
    return out


def grid(src: str, dst: str, cell: int = 512) -> None:
    raw = np.asarray(Image.open(src).convert('RGB'))
    white = raw.min(axis=2) > 200
    cols = segments(white.mean(axis=0), raw.shape[1] // 10)
    rows = segments(white.mean(axis=1), raw.shape[0] // 10)
    if len(cols) * len(rows) <= 1:
        raise SystemExit('找不到白色間隔，請改用平均切格')
    print(f'找到 {len(cols)} 欄 × {len(rows)} 列')
    frames = []
    for (r0, r1) in rows:
        for (c0, c1) in cols:
            inset = 6  # 去掉格子邊緣殘留的白邊
            f = raw[r0 + inset:r1 - inset, c0 + inset:c1 - inset].copy()
            # 只清掉格子外圈 12px 內殘留的白邊；中間的白色是火焰核心，要保留
            band = np.ones(f.shape[:2], bool)
            band[12:-12, 12:-12] = False
            f[band & (f.min(axis=2) > 200)] = 0
            frames.append(to_rgba(clean(f)).resize((cell, cell), Image.LANCZOS))
    sheet = Image.new('RGBA', (cell * len(frames), cell), (0, 0, 0, 0))
    for i, f in enumerate(frames):
        sheet.paste(f, (i * cell, 0))
    sheet.save(dst, quality=88)
    print(f'{dst}: {len(frames)} 格，{sheet.width}x{sheet.height}')


if __name__ == '__main__':
    mode, src, dst = sys.argv[1:4]
    extra = int(sys.argv[4]) if len(sys.argv) > 4 else None
    if mode == 'single':
        single(src, dst, extra or 768)
    else:
        grid(src, dst, extra or 512)
