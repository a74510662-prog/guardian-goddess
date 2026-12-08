# 批次029（祖靈薩滿／咒幻師／夜影狼動作）＋批次031（人類四英雄正面待機 6 格）定稿圖切格（2026-12-08）
# 用法（在 game 資料夾）：python scripts/batch029-031.py
#   每張總表依格線平均切（框往格線內縮 4 像素，避開白線／淺灰線），交給 scripts/action-sheet.py 去背、腳底對齊（腳底在 4%）。
#   洋紅底（A1～A4、批次031）與白底淺灰格線（咒幻師、夜影狼）action-sheet.py 都會自己判斷。
# 最後印出 manifest.ts 要填的 height（每格 512×512 的世界高度，乘 CHARACTER_SCALE 前）：
#   同一個角色以「參考動作」的身體高度（框住整個角色的高度）對到指定的公尺數，同一張總表裡所有動作共用同一個像素比例；
#   格子高度一樣（340）的總表直接共用比例（GPT 都畫「佔格子 85%」）
import os
import re
import subprocess
import sys
from statistics import median
from PIL import Image

ROOT = os.path.join(os.path.dirname(__file__), '..')
ART = os.environ.get('ART_DIR', 'C:/Users/KHUser/Desktop/AI遊戲工作室/美術/定稿')
HUM = os.path.join(ROOT, 'public', 'assets', 'packs', 'human', 'heroes')
ORC = os.path.join(ROOT, 'public', 'assets', 'packs', 'orc', 'heroes')
PAD = 4


def boxes(row, rows, cols, W=1536, H=1024, y0=None, y1=None):
    """第 row 列（0 起）平均切成 cols 格的框"""
    top = round(H * row / rows) if y0 is None else y0
    bot = round(H * (row + 1) / rows) if y1 is None else y1
    out = []
    for c in range(cols):
        x0 = round(W * c / cols)
        x1 = round(W * (c + 1) / cols)
        out.append(f'{x0 + PAD},{top + PAD},{x1 - PAD},{bot - PAD}')
    return out


def cut(src, dst, bx):
    """呼叫 action-sheet.py；回傳 (每格原圖像素高度, S＝輸出每格對應的原圖像素邊長)"""
    r = subprocess.run([sys.executable, os.path.join(ROOT, 'scripts', 'action-sheet.py'), src, dst, *bx],
                       capture_output=True, text=True, encoding='utf-8',
                       env={**os.environ, 'WHITE_HOLE_MIN': '60'})  # 白底：被圍住的無彩色白縫也挖掉（只影響白底總表）
    if r.returncode:
        print(r.stdout, r.stderr)
        raise SystemExit(1)
    sizes = [int(h) for _, h in re.findall(r'\((\d+), (\d+)\)', r.stdout.split('height_frac')[0])]
    S = int(re.search(r'S (\d+)', r.stdout).group(1))
    return sizes, S


def thumb(strip, dst, frames):
    im = Image.open(strip)
    im.crop((0, 0, im.width // frames, im.height)).save(dst, quality=92)


results = []


def sheet(src, jobs, ref_job, ref_m, scale=None, ref_idx=None):
    """jobs：[(輸出路徑, 框列表)]；ref_job：用哪一個輸出當參考；ref_m：參考動作的身體高度（公尺）。
    ref_idx：只拿參考動作的第幾格（不填＝全部格的中位數）。
    scale：直接指定「公尺／原圖像素」（共用別張總表的比例）。回傳這張總表的比例"""
    out = {}
    for dst, bx in jobs:
        out[dst] = cut(src, dst, bx)
    if scale is None:
        hs, _ = out[ref_job]
        scale = ref_m / (median(hs) if ref_idx is None else hs[ref_idx])
    for dst, bx in jobs:
        hs, S = out[dst]
        results.append((os.path.basename(dst), len(bx), round(S * scale, 3), [round(h * scale, 2) for h in hs]))
    return scale


def show_results():
    print('\n檔名 | 格數 | manifest height（乘 CHARACTER_SCALE 前） | 各格身體高度（公尺）')
    for name, n, h, hs in results:
        print(f'{name} | {n} | {h} | {hs}')


# ---------- 批次031：四英雄正面待機 6 格（2 列 × 3 欄、每格 512） ----------
# 參考身高＝原本卡片／戰鬥用的那張圖的身體高度（法師、騎士＝立繪單張；弓箭手、祭司＝舊待機 4 格），換圖後一樣高
HEROES = [
    ('人類/英雄/火焰法師/HUM-H01-A6.png', 'fire_mage_idle.webp', 'fire_mage_thumb.webp', 2.4 * 0.92),
    ('人類/英雄/騎士團長/HUM-H02-A9.png', 'knight_leon_idle.webp', 'knight_leon_thumb.webp', 2.6 * 0.914),
    ('人類/英雄/弓箭手/HUM-H03-A3.png', 'archer_idle.webp', 'archer_thumb.webp', 2.46 * 0.906),
    ('人類/英雄/祭司/HUM-H04-A4.png', 'priest_idle.webp', 'priest_thumb.webp', 2.4 * 0.91),
]
only = sys.argv[1:]
if not only or 'heroes' in only:
    for src, name, th, ref in HEROES:
        dst = os.path.join(HUM, name)
        sheet(os.path.join(ART, src), [(dst, boxes(0, 2, 3) + boxes(1, 2, 3))], dst, ref)
        thumb(dst, os.path.join(HUM, th), 6)

# ---------- 批次029：祖靈薩滿（洋紅底） ----------
if not only or 'orc' in only:
    SHA = os.path.join(ART, '獸人/英雄/祖靈薩滿')
    o = lambda n: os.path.join(ORC, n)
    # A1：3 列 × 6 欄（待機、走路、普攻・魂體轉換）；待機身高約 4.1 公尺（和原本立繪暫代圖一樣大）
    k = sheet(f'{SHA}/ORC-H02-A1.png', [
        (o('orc_shaman_idle.webp'), boxes(0, 3, 6)),
        (o('orc_shaman_walk.webp'), boxes(1, 3, 6)),
        (o('orc_shaman_attack.webp'), boxes(2, 3, 6)),
    ], o('orc_shaman_idle.webp'), 4.1)
    # A2：3 列 × 4 欄（治療之潮、靈魂連結、插圖騰）；列高和 A1 一樣 → 共用比例
    sheet(f'{SHA}/ORC-H02-A2.png', [
        (o('orc_shaman_tide.webp'), boxes(0, 3, 4)),
        (o('orc_shaman_link.webp'), boxes(1, 3, 4)),
        (o('orc_shaman_totem.webp'), boxes(2, 3, 4)),
    ], None, 0, scale=k)
    # A3：2 列 × 4 欄（魂靈復甦、倒地），格子高 512 → 用絕招第 1 格（站姿、杖橫拿，羽冠頂到腳底）對 4.0 公尺
    sheet(f'{SHA}/ORC-H02-A3.png', [
        (o('orc_shaman_revive.webp'), boxes(0, 2, 4)),
        (o('orc_shaman_death.webp'), boxes(1, 2, 4)),
    ], o('orc_shaman_revive.webp'), 4.0, ref_idx=0)
    # A4：背面走路、背面待機；以背面待機對 4.1 公尺
    sheet(f'{SHA}/ORC-H02-A4.png', [
        (o('orc_shaman_back_walk.webp'), boxes(0, 2, 4)),
        (o('orc_shaman_back_idle.webp'), boxes(1, 2, 4)),
    ], o('orc_shaman_back_idle.webp'), 4.1)

    # ---------- 咒幻師（白底淺灰格線） ----------
    HEX = os.path.join(ART, '獸人/英雄/咒幻師')
    # A1：待機（駝背）身高約 3.6 公尺
    k = sheet(f'{HEX}/ORC-H03-A1.png', [
        (o('orc_hexer_idle.webp'), boxes(0, 3, 6)),
        (o('orc_hexer_walk.webp'), boxes(1, 3, 6)),
        (o('orc_hexer_attack.webp'), boxes(2, 3, 6)),
    ], o('orc_hexer_idle.webp'), 3.6)
    # A2：熱血狂熱、變身前段、倒地（列高同 A1 → 共用比例）
    sheet(f'{HEX}/ORC-H03-A2.png', [
        (o('orc_hexer_frenzy.webp'), boxes(0, 3, 4)),
        (o('orc_hexer_shift.webp'), boxes(1, 3, 4)),
        (o('orc_hexer_death.webp'), boxes(2, 3, 4)),
    ], None, 0, scale=k)
    sheet(f'{HEX}/ORC-H03-A3.png', [
        (o('orc_hexer_back_walk.webp'), boxes(0, 2, 4)),
        (o('orc_hexer_back_idle.webp'), boxes(1, 2, 4)),
    ], o('orc_hexer_back_idle.webp'), 3.6)

    # ---------- 夜影狼（白底淺灰格線） ----------
    # W1-A1：第 1 列待機 4 格（384 寬）、第 2 列奔跑 6 格、第 3 列爪擊 6 格（256 寬）；待機身高 2.9 公尺（同原本暫代圖）
    k = sheet(f'{HEX}/ORC-H03-W1-A1.png', [
        (o('orc_wolf_idle.webp'), boxes(0, 3, 4)),
    ], o('orc_wolf_idle.webp'), 2.9)
    # 第 2、3 列格子只有 256 寬，GPT 把狼畫小了約 7 成 → 另外算：爪擊第 1 格（預備姿勢，和待機差不多）對 2.95 公尺
    sheet(f'{HEX}/ORC-H03-W1-A1.png', [
        (o('orc_wolf_run.webp'), boxes(1, 3, 6)),
        (o('orc_wolf_claw.webp'), boxes(2, 3, 6)),
    ], o('orc_wolf_claw.webp'), 2.95, ref_idx=0)
    # W1-A2：倒地、背面奔跑、背面待機（列高同 A1 → 共用比例）
    sheet(f'{HEX}/ORC-H03-W1-A2.png', [
        (o('orc_wolf_death.webp'), boxes(0, 3, 4)),
        (o('orc_wolf_back_run.webp'), boxes(1, 3, 4)),
        (o('orc_wolf_back_idle.webp'), boxes(2, 3, 4)),
    ], None, 0, scale=k)

show_results()
