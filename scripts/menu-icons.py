# 介面圖示（洋紅底 4 欄×2 列總表）切格＋洋紅去背：python scripts/menu-icons.py
#   批次020 UI-I01 主選單左側選單圖示：集會所、出征、總覽、天賦／裝備、圖鑑、設定、鎖頭
#     → public/assets/shared/ui/menu/<名稱>.webp
#   批次021 WLD-I01 大陸地圖地點徽章：王都、草原圖騰部落、巨樹森林堡壘、死地墓城／四元素聖域、深海珊瑚宮、世界主城、未知地點（備用）
#     → public/assets/shared/ui/map/<關卡代號>.webp
#   UI-I02 倉庫（單張）→ public/assets/shared/ui/menu/storage.webp
# 輸出透明底、128×128、物件置中
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
ART = Path(r'C:\Users\KHUser\Desktop\AI遊戲工作室\美術\定稿')
SHEETS = [
    (ART / 'UI' / '物品圖示' / 'UI-I01.png', 'menu', ['guild', 'sortie', 'overview', 'talent', 'equip', 'codex', 'settings', 'lock']),
    (ART / 'WLD' / '物品圖示' / 'WLD-I01.png', 'map', ['ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'ch6', 'city', 'unknown']),
]
SIZE = 128


def key_magenta(cell: np.ndarray) -> Image.Image:
    im = cell.astype(np.float32)
    r, g, b = im[..., 0], im[..., 1], im[..., 2]
    bg = np.abs(im - np.array([255, 0, 255])).max(axis=2) < 90
    # 混到洋紅的邊緣殘色（紅和藍都明顯比綠高、紅藍接近），只清背景旁邊 3 像素內
    spill = (np.minimum(r, b) - g > 45) & (np.abs(r - b) < 70) & ndimage.binary_dilation(bg, iterations=3)
    bg |= spill
    a = Image.fromarray((~bg).astype(np.uint8) * 255).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.6))
    return Image.fromarray(np.dstack([cell, np.asarray(a)]), 'RGBA')


def cut_sheet(src: Path, sub: str, names: list[str]) -> None:
    out = ROOT / 'public' / 'assets' / 'shared' / 'ui' / sub
    out.mkdir(parents=True, exist_ok=True)
    raw = np.asarray(Image.open(src).convert('RGB'))
    H, W, _ = raw.shape
    cw, ch = W / 4, H / 2
    for i, nm in enumerate(names):
        c, r = i % 4, i // 4
        pad = 8
        cell = raw[int(r * ch) + pad:int((r + 1) * ch) - pad, int(c * cw) + pad:int((c + 1) * cw) - pad]
        im = key_magenta(cell)
        im = im.crop(im.getchannel('A').point(lambda v: 255 if v > 20 else 0).getbbox())
        s = max(im.size)
        sq = Image.new('RGBA', (s, s), (0, 0, 0, 0))
        sq.paste(im, ((s - im.width) // 2, (s - im.height) // 2))
        sq.resize((SIZE, SIZE), Image.LANCZOS).save(out / f'{nm}.webp', quality=90)
        print(f'  {sub}/{nm}: {im.size}')


# 單張圖示（整張只有 1 個圖示）
SINGLES = [
    (ART / 'UI' / '物品圖示' / 'UI-I02.png', 'menu', 'storage'),  # 批次 UI-I02 倉庫（2026-12-08）
]


def cut_single(src: Path, sub: str, name: str) -> None:
    out = ROOT / 'public' / 'assets' / 'shared' / 'ui' / sub
    raw = np.asarray(Image.open(src).convert('RGB'))
    pad = 4
    im = key_magenta(raw[pad:-pad, pad:-pad])
    im = im.crop(im.getchannel('A').point(lambda v: 255 if v > 20 else 0).getbbox())
    s = max(im.size)
    sq = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    sq.paste(im, ((s - im.width) // 2, (s - im.height) // 2))
    sq.resize((SIZE, SIZE), Image.LANCZOS).save(out / f'{name}.webp', quality=90)
    print(f'  {sub}/{name}: {im.size}')


def main() -> None:
    for src, sub, names in SHEETS:
        cut_sheet(src, sub, names)
    for src, sub, name in SINGLES:
        cut_single(src, sub, name)


if __name__ == '__main__':
    main()
