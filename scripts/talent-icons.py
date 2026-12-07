# 天賦節點圖示（批次019 HUM-S23～S34、批次022 HUM-S35～S46）切格：python scripts/talent-icons.py
# 每張 1536×1024、白線 4 欄×3 列，第 1～10 格＝天賦樹節點（順序同 talents.ts 的節點順序），第 11、12 格留黑。
# 輸出 public/assets/packs/human/talents/<英雄>_<路線>_<節點代號>.webp（128×128）
# 新樹交圖後：在 SHEETS 加一筆，並在 talents.ts 的 TALENT_ICON_TREES 加上樹代號。
import re
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ART = Path(r'C:\Users\KHUser\Desktop\AI遊戲工作室\美術\定稿\人類\技能特效')
OUT = ROOT / 'public' / 'assets' / 'packs' / 'human' / 'talents'
SIZE = 128

# 編號 → 樹代號（hero.slot）
SHEETS = {
    'HUM-S23': 'fireMage.basic', 'HUM-S24': 'fireMage.skill1', 'HUM-S25': 'fireMage.skill2',
    'HUM-S26': 'fireMage.skill3', 'HUM-S27': 'fireMage.ult', 'HUM-S28': 'fireMage.common',
    'HUM-S29': 'knightLeon.basic', 'HUM-S30': 'knightLeon.skill1', 'HUM-S31': 'knightLeon.skill2',
    'HUM-S32': 'knightLeon.skill3', 'HUM-S33': 'knightLeon.ult', 'HUM-S34': 'knightLeon.common',
    # 批次022（2026-12-08）
    'HUM-S35': 'archer.basic', 'HUM-S36': 'archer.skill1', 'HUM-S37': 'archer.skill2',
    'HUM-S38': 'archer.skill3', 'HUM-S39': 'archer.ult', 'HUM-S40': 'archer.common',
    'HUM-S41': 'priest.basic', 'HUM-S42': 'priest.skill1', 'HUM-S43': 'priest.skill2',
    'HUM-S44': 'priest.skill3', 'HUM-S45': 'priest.ult', 'HUM-S46': 'priest.common',
}


def node_ids() -> dict[str, list[str]]:
    """從 talents.ts 讀出每棵樹的節點代號（依順序）"""
    src = (ROOT / 'src' / 'core' / 'data' / 'talents.ts').read_text(encoding='utf-8')
    out: dict[str, list[str]] = {}
    for m in re.finditer(r"tree\('(\w+)', '(\w+)',[^\n]*\n(.*?)\n  \]\),", src, re.S):
        out[f'{m.group(1)}.{m.group(2)}'] = re.findall(r"^    \['(\w+)', '", m.group(3), re.M)
    return out


def cut_icon(cell: np.ndarray) -> Image.Image:
    """格子裡找出實心方形圖示（純黑留白以外的部分），裁成正方形"""
    filled = cell.max(axis=2) > 24
    cols = np.where(filled.mean(axis=0) > 0.3)[0]
    rows = np.where(filled.mean(axis=1) > 0.3)[0]
    x0, x1, y0, y1 = cols[0], cols[-1] + 1, rows[0], rows[-1] + 1
    s = min(x1 - x0, y1 - y0)
    cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
    box = cell[cy - s // 2: cy - s // 2 + s, cx - s // 2: cx - s // 2 + s]
    return Image.fromarray(box).resize((SIZE, SIZE), Image.LANCZOS)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    ids = node_ids()
    for code, tree in SHEETS.items():
        p = ART / f'{code}.png'
        if not p.exists():
            print(f'  {code}（{tree}）：還沒有定稿圖，略過')
            continue
        raw = np.asarray(Image.open(p).convert('RGB'))
        H, W, _ = raw.shape
        cw, ch = W / 4, H / 3
        nodes = ids[tree]
        assert len(nodes) == 10, (tree, nodes)
        hero, slot = tree.split('.')
        for i, nid in enumerate(nodes):
            c, r = i % 4, i // 4
            pad = 6
            cell = raw[int(r * ch) + pad:int((r + 1) * ch) - pad, int(c * cw) + pad:int((c + 1) * cw) - pad]
            cut_icon(cell).save(OUT / f'{hero}_{slot}_{nid}.webp', quality=88)
        # 第 11、12 格應該全黑
        for i in (10, 11):
            c, r = i % 4, i // 4
            cell = raw[int(r * ch) + 6:int((r + 1) * ch) - 6, int(c * cw) + 6:int((c + 1) * cw) - 6]
            if (cell.max(axis=2) > 40).mean() > 0.01:
                print(f'  注意：{code} 第 {i + 1} 格不是全黑')
        print(f'  {code} → {tree}：10 個')


if __name__ == '__main__':
    main()
