"""祭司技能總表（批次017 HUM-S17～S22，1536×1024，純黑底、白線分格）切成遊戲用貼圖。

用法：python scripts/skill-sheet-priest.py            （原圖在 AI遊戲工作室/美術/定稿/人類/技能特效/）
輸出到 public/assets/packs/human/skills/：
  priest_bolt_icon / holy_beam_icon / smite_icon / heal_wind_icon / sanctuary_icon .webp  技能圖示 256（不去背）
  fx_priest_bolt         聖光彈飛行 4 格循環（朝右）
  fx_priest_bolt_hit     聖光彈命中 4 格
  fx_holy_beam_cast      聖光束施放法陣 4 格（祭司腳下）
  fx_holy_beam_rain      聖光束光雨 4 格（被治療者身上）
  fx_smite_fall          懲戒術光之長釘落下 4 格
  fx_smite_impact        懲戒術落地衝擊 6 格（第 3～6 格外圈＝範圍）
  fx_heal_wind_flow      治癒之風水流帶 4 條（直排疊起來，左右無縫，程式沿曲線重複貼）
  fx_heal_wind_cast      治癒之風施放 4 格（杖頭）
  fx_heal_wind_splash    治癒之風落點水花 4 格
  fx_sanctuary_descend   神聖祝福降臨 6 格
  fx_sanctuary_end       神聖祝福結束 4 格
  fx_sanctuary_wings     頭頂小翅膀循環 4 格
  fx_sanctuary_dome      透明光罩循環 4 格
格子邊界是看過實際圖片的白線位置寫死的（自動找線會把長釘、光柱當成分隔線）。
每組多格用聯集外框裁切（位置不跳）；印出每組的 aspect 與「對齊點」在輸出格子裡的位置（manifest 用）。
"""
import importlib.util
import json
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('fx', HERE / 'fx-sheet.py')
fx = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fx)
OUT = HERE.parent / 'public' / 'assets' / 'packs' / 'human' / 'skills'
ART = HERE.parent.parent.parent / 'AI遊戲工作室' / '美術' / '定稿' / '人類' / '技能特效'
M = 6  # 白線反鋸齒內縮


def grid(xs: list[int], y0: int, y1: int) -> list[tuple[int, int, int, int]]:
    """xs＝直線位置（含左右邊界），回傳每格 (x0, y0, x1, y1)"""
    return [(xs[i] + M, y0 + M, xs[i + 1] - M, y1 - M) for i in range(len(xs) - 1)]


def save_set(raw: np.ndarray, rects, name: str, anchor=(0.5, 0.5), cell_h: int = 384) -> dict:
    """多格聯集外框裁切 → 橫排長圖；anchor＝每格裡的對齊點（比例），回傳它在輸出格子裡的位置"""
    # 每格大小可能差 1～2 像素：統一用最小的寬高
    cw = min(r[2] - r[0] for r in rects)
    ch = min(r[3] - r[1] for r in rects)
    cells = [fx.clean(raw[r[1]:r[1] + ch, r[0]:r[0] + cw]) for r in rects]
    boxes = [fx.bbox(c) for c in cells]
    x0 = min(b[0] for b in boxes); y0 = min(b[1] for b in boxes)
    x1 = max(b[2] for b in boxes); y1 = max(b[3] for b in boxes)
    pad = 6
    x0, y0, x1, y1 = max(0, x0 - pad), max(0, y0 - pad), min(cw, x1 + pad), min(ch, y1 + pad)
    frames = [fx.to_rgba(c[y0:y1, x0:x1]) for c in cells]
    fw, fh = frames[0].size
    s = cell_h / fh
    fw2 = max(1, round(fw * s))
    sheet = Image.new('RGBA', (fw2 * len(frames), cell_h))
    for i, f in enumerate(frames):
        sheet.paste(f.resize((fw2, cell_h), Image.LANCZOS), (i * fw2, 0))
    sheet.save(OUT / f'{name}.webp', quality=88)
    ax = (anchor[0] * cw - x0) / (x1 - x0)
    ay = (anchor[1] * ch - y0) / (y1 - y0)
    info = {'frames': len(frames), 'aspect': round(fw2 / cell_h, 4), 'ax': round(ax, 4), 'ay': round(ay, 4),
            # 原格子寬在輸出格子寬裡佔多少（規格寫「寬約佔格子 N%」時換算用）
            'cellW': round(cw / (x1 - x0), 4)}
    print(f'  {name}: {info}')
    return info


def save_flow(raw: np.ndarray, bands, name: str, strip_h: int = 110) -> dict:
    """水流帶：每條整條保留（左右要無縫，不裁左右），上下裁到聯集外框，直排疊成一張"""
    x0, x1 = 3, raw.shape[1] - 3
    cells = [fx.clean(raw[a + M:b - M, x0:x1]) for a, b in bands]
    h = min(c.shape[0] for c in cells)
    cells = [c[:h] for c in cells]
    boxes = [fx.bbox(c) for c in cells]
    ya = max(0, min(b[1] for b in boxes) - 4); yb = min(h, max(b[3] for b in boxes) + 4)
    frames = [fx.to_rgba(c[ya:yb]) for c in cells]
    w = frames[0].width
    sheet = Image.new('RGBA', (w, strip_h * len(frames)))
    for i, f in enumerate(frames):
        sheet.paste(f.resize((w, strip_h), Image.LANCZOS), (0, i * strip_h))
    sheet.save(OUT / f'{name}.webp', quality=88)
    info = {'frames': len(frames), 'aspect': round(w / strip_h, 4)}
    print(f'  {name}: {info}（直排）')
    return info


def icons(raw: np.ndarray, y0: int, y1: int, names: list[str]) -> None:
    band = raw[y0:y1]
    filled = band.max(axis=2) > 30
    col = filled.mean(axis=0) > 0.3
    cols, start = [], None
    for i, v in enumerate(list(col) + [False]):
        if v and start is None:
            start = i
        elif not v and start is not None:
            if i - start >= 60:
                cols.append((start, i))
            start = None
    assert len(cols) == len(names), cols
    for (a, b), nm in zip(cols, names):
        ys = np.where(filled[:, a:b].mean(axis=1) > 0.3)[0]
        im = Image.fromarray(band[ys[0]:ys[-1] + 1, a:b]).resize((256, 256), Image.LANCZOS)
        im.save(OUT / f'{nm}.webp', quality=90)
        print(f'  {nm}: 圖示 {b - a}x{ys[-1] - ys[0] + 1}')


def load(k: str) -> np.ndarray:
    return np.asarray(Image.open(ART / f'HUM-{k}.png').convert('RGB'))


def main() -> None:
    info = {}
    Q = [0, 384, 768, 1152, 1536]  # 四等分直線
    # HUM-S17：圖示 5（y 0～335）｜飛行 4（338～622）｜命中 4（626～1023）
    print('S17')
    a = load('S17')
    icons(a, 0, 335, ['priest_bolt_icon', 'holy_beam_icon', 'smite_icon', 'heal_wind_icon', 'sanctuary_icon'])
    info['priestBolt'] = save_set(a, grid(Q, 337, 624), 'fx_priest_bolt', cell_h=192)
    info['priestBoltHit'] = save_set(a, grid(Q, 624, 1024), 'fx_priest_bolt_hit')
    # HUM-S18：法陣 4（1～499）｜光雨 4（501～1023）；地面橢圓中心在 (0.5, 0.80)
    print('S18')
    a = load('S18')
    info['holyBeamCast'] = save_set(a, grid(Q, 0, 500), 'fx_holy_beam_cast', (0.5, 0.80))
    info['holyBeamRain'] = save_set(a, grid(Q, 500, 1024), 'fx_holy_beam_rain', (0.5, 0.80))
    # HUM-S19：落下 4（0～382；長釘尖端 (0.5, 0.9)）｜衝擊 3（385～685）＋3（686～1024），中心 (0.5, 0.62)
    print('S19')
    a = load('S19')
    info['smiteFall'] = save_set(a, grid(Q, 0, 382), 'fx_smite_fall', (0.5, 0.90))
    T = [0, 513, 1024, 1536]
    info['smiteImpact'] = save_set(a, grid(T, 382, 686) + grid(T, 686, 1024), 'fx_smite_impact', (0.5, 0.62))
    # HUM-S20：水流帶 4 條｜施放 4（459～721；杖頭 (0.5, 0.4)）｜水花 4（721～1023；中心 (0.5, 0.55)）
    print('S20')
    a = load('S20')
    info['healWindFlow'] = save_flow(a, [(0, 116), (116, 230), (230, 343), (343, 458)], 'fx_heal_wind_flow')
    info['healWindCast'] = save_set(a, grid([1, 384, 768, 1152, 1534], 459, 722), 'fx_heal_wind_cast', (0.5, 0.40))
    info['healWindSplash'] = save_set(a, grid([1, 384, 768, 1152, 1534], 722, 1023), 'fx_heal_wind_splash', (0.5, 0.55))
    # HUM-S21：降臨 6（5～468）｜結束 4（468～1015）；光罩底邊中心 (0.5, 0.92)
    print('S21')
    a = load('S21')
    info['sanctuaryDescend'] = save_set(a, grid([5, 259, 513, 768, 1023, 1278, 1530], 5, 468), 'fx_sanctuary_descend', (0.5, 0.92), cell_h=512)
    info['sanctuaryEnd'] = save_set(a, grid([5, 385, 768, 1150, 1530], 468, 1015), 'fx_sanctuary_end', (0.5, 0.92), cell_h=512)
    # HUM-S22：翅膀 4（3～415；中心 (0.5, 0.55)）｜光罩 4（415～1020；底邊 (0.5, 0.92)）
    print('S22')
    a = load('S22')
    info['sanctuaryWings'] = save_set(a, grid([3, 385, 769, 1152, 1533], 3, 415), 'fx_sanctuary_wings', (0.5, 0.55), cell_h=256)
    info['sanctuaryDome'] = save_set(a, grid([3, 385, 769, 1152, 1533], 415, 1020), 'fx_sanctuary_dome', (0.5, 0.92), cell_h=512)
    (HERE / 'priest-fx.json').write_text(json.dumps(info, ensure_ascii=False, indent=1), encoding='utf-8')


if __name__ == '__main__':
    main()
