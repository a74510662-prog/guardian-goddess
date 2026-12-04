"""依版面表切 GPT 的黑底特效總表（白線分區）→ 遊戲用貼圖（黑轉透明）。

用法：python scripts/fx-layout.py <表名> <原圖.png>
      python scripts/fx-layout.py all            （照 SOURCES 全部重切）
表名見下方 SHEETS（例如 S04、S05…）；輸出到 public/assets/packs/human/skills/，
同時印出每組的格數與寬高比（manifest.ts 的 FX 要用）。

版面表格式：每一列（白色橫線分開的區塊）是一個段落清單；同一列被白色直線分開時有多個段落。
段落：(檔名, 格數, 方式)
  'h'     橫排 n 格（平均切）
  'v'     直排 n 格（平均切，例如一條一條的吐息）
  'one'   只有 1 格
  'icons' 找 n 個實心方塊（圖示，有自己的底色），檔名用 | 分開，輸出 256×256 不去背
每組多格用「所有格子的聯集外框」裁切，播放時位置才不會跳。
"""
import importlib.util
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('fx', HERE / 'fx-sheet.py')
fx = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fx)
GAME = HERE.parent
OUT = GAME / 'public' / 'assets' / 'packs' / 'human' / 'skills'
ITEMS = GAME / 'public' / 'assets' / 'shared' / 'items'
ART = GAME.parent / '定稿圖' / '技能特效'

# 原圖位置（定稿圖/技能特效/…），all 模式用
SOURCES = {
    'S04': ART / '火焰法師' / 'fire_mage_extra_sheet.png',
    'S05': ART / '火鳳凰' / 'phoenix_gold_breath.png',
    'S06': ART / '女神' / 'goddess_fx_sheet.png',
    'S07': ART / '英雄共通' / 'hero_common_fx_sheet.png',
    'S08': ART / '攻箭手' / 'archer_icons_arrows.png',
    'S09': ART / '攻箭手' / 'archer_hit_status_fx.png',
    'S10': ART / '攻箭手' / 'archer_buff_roll_ult_fx.png',
    'S11': GAME.parent.parent / 'AI遊戲工作室' / '美術' / '定稿' / '人類' / '技能特效' / 'HUM-S11.png',
    'S12': GAME.parent.parent / 'AI遊戲工作室' / '美術' / '定稿' / '人類' / '技能特效' / 'HUM-S12.png',
}

# 分隔白線畫得很淡的表
FAINT_LINES: set[str] = set()
# 白線很淡、箭身又是整排亮線，自動找會切錯 → 直接寫列的上下界（看過亮度分佈後定的）
MANUAL_ROWS = {'S08': [(0, 259), (262, 414), (418, 602), (607, 794), (798, 1024)], 'ORC-S03': [(0, 318), (325, 572), (578, 1024)]}

SHEETS = {
    # 火焰法師補充：火風暴旋轉 6、地面漩渦 4、烈焰新星 4、烈焰新星圖示（舊版）
    'S04': [
        [('fx_fire_storm_spin', 6, 'h')],
        [('fx_fire_storm_ground', 4, 'h')],
        [('fx_fire_nova', 4, 'h')],
        # 這格其實是烈焰新星圖示（2026-12-04 曾誤蓋掉火風暴的龍捲風圖示；正式的烈焰新星圖示用批次004 HUM-I03）
        [('fire_nova_icon_s04', 1, 'icons')],
    ],
    # 火鳳凰：金色吐息 4 條（直排）、命中爆炸 4、召喚現身 4
    'S05': [
        [('fx_phoenix_gold_breath', 4, 'v')],
        [('fx_phoenix_breath_hit', 4, 'h')],
        [('fx_phoenix_summon', 4, 'h')],
    ],
    # 女神：聖光彈飛行 4、命中 4、休憩回復光 4、光輝祝福降下 4｜持續 4
    'S06': [
        [('fx_holy_bolt', 4, 'h')],
        [('fx_holy_bolt_hit', 4, 'h')],
        [('fx_goddess_rest', 4, 'h')],
        [('fx_bless_cast', 4, 'h'), ('fx_bless_aura', 4, 'h')],
    ],
    # 英雄共通：升級 4、復活 4、回復 4、疾風藥劑 4｜狂怒藥劑 4
    'S07': [
        [('fx_level_up', 4, 'h')],
        [('fx_revive', 4, 'h')],
        [('fx_heal', 4, 'h')],
        [('fx_haste', 4, 'h'), ('fx_rage', 4, 'h')],
    ],
    # 攻箭手圖示與箭矢：圖示 7（5 技能＋2 元素石）、普通箭 1、火箭 4、冰箭 4、索命箭 4
    'S08': [
        [('archer_arrow_icon|eagle_eye_icon|frenzy_icon|tumble_icon|death_arrow_icon|item:stoneFire|item:stoneIce', 7, 'icons')],
        [('fx_arrow', 1, 'one')],
        [('fx_arrow_fire', 4, 'h')],
        [('fx_arrow_ice', 4, 'h')],
        [('fx_arrow_death', 4, 'h')],
    ],
    # 攻箭手命中與狀態：命中 4、燃燒 4、凍結冰塊 1｜碎冰 4、索命箭命中 4
    'S09': [
        [('fx_arrow_hit', 4, 'h')],
        [('fx_burn', 4, 'h')],
        [('fx_frozen', 1, 'one'), ('fx_shatter', 4, 'h')],
        [('fx_death_hit', 4, 'h')],
    ],
    # 攻箭手增益：藥水狂熱光環 4、翻滾揚塵 4、索命箭開啟 4
    'S10': [
        [('fx_frenzy_aura', 4, 'h')],
        [('fx_roll_dust', 4, 'h')],
        [('fx_death_mark', 4, 'h')],
    ],
    # 溫泉（批次007 HUM-S11～S12，2026-12-04）：熱氣 4｜波光 4｜冒泡 4｜泉水流 4
    'S11': [
        [('fx_spring_steam', 4, 'h')],
        [('fx_spring_shimmer', 4, 'h')],
        [('fx_spring_bubbles', 4, 'h')],
        [('fx_spring_flow', 4, 'h')],
    ],
    # 泡溫泉回血 4｜溫泉復活水柱 4｜走進溫泉水花 4
    'S12': [
        [('fx_spring_heal', 4, 'h')],
        [('fx_spring_revive', 4, 'h')],
        [('fx_spring_splash', 4, 'h')],
    ],
    # 騎士旋風迴旋斬重製（批次008 HUM-S13～S14，2026-12-04）
    # 旋轉劍氣環 3｜3（兩列合起來 6 格循環，之後 merge）｜地面聖光旋風圈 4
    'S13': [
        [('fx_ww_ring_a', 3, 'h')],
        [('fx_ww_ring_b', 3, 'h')],
        [('fx_ww_ground', 4, 'h')],
    ],
    # 起手爆發 4｜收招消散 4｜圖示 1＋命中火花 4
    'S14': [
        [('fx_ww_burst', 4, 'h')],
        [('fx_ww_end', 4, 'h')],
        [('whirlwind_icon', 1, 'icons'), ('fx_ww_hit', 4, 'h')],
    ],
    # 獸人戰士（批次006 ORC-S01～S03，2026-12-04）：輸出到 packs/orc/skills
    # 紅斧飛行 4｜插地紅斧 1＋紅色危險區 4｜鎖鏈藍斧弧光 4
    'ORC-S01': [
        [('fx_red_axe_spin', 4, 'h')],
        [('fx_red_axe_stuck', 1, 'one'), ('fx_axe_danger_zone', 4, 'h')],
        [('fx_chain_arc', 4, 'h')],
    ],
    # 跳砍落地衝擊 4｜龍捲風 4
    'ORC-S02': [
        [('fx_jump_impact', 4, 'h')],
        [('fx_tornado', 4, 'h')],
    ],
    # 流血 4｜暈眩星星 4｜技能圖示 5（之後獸人戰士當可玩英雄時用）
    'ORC-S03': [
        [('fx_bleed', 4, 'h')],
        [('fx_stun_stars', 4, 'h')],
        [('orc_bleed_icon|orc_throw_icon|orc_chain_icon|orc_jump_icon|orc_tornado_icon', 5, 'icons')],
    ],
}
ORC_OUT = GAME / 'public' / 'assets' / 'packs' / 'orc' / 'skills'


def runs(mask, min_len):
    out, start = [], None
    for i, v in enumerate(list(mask) + [False]):
        if v and start is None:
            start = i
        elif not v and start is not None:
            if i - start >= min_len:
                out.append((start, i))
            start = None
    return out


def save_strip(cells, name, cell_h, out=None):
    out = out or OUT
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
    fw2 = max(1, round(fw * s))
    sheet = Image.new('RGBA', (fw2 * len(frames), cell_h))
    for i, f in enumerate(frames):
        sheet.paste(f.resize((fw2, cell_h), Image.LANCZOS), (i * fw2, 0))
    sheet.save(out / f'{name}.webp', quality=88)
    return {'frames': len(frames), 'aspect': round(fw2 / cell_h, 4)}


def cut(key, src):
    out = ORC_OUT if key.startswith('ORC-') else OUT
    raw = np.asarray(Image.open(src).convert('RGB'))
    H, W = raw.shape[:2]
    white = raw.min(axis=2) > 200
    if key in MANUAL_ROWS:
        rows = MANUAL_ROWS[key]
    elif key in FAINT_LINES:
        # 白線畫得偏灰、斷斷續續：亮度 >100 的像素佔三成以上就算分隔線
        rows = runs((raw.min(axis=2) > 100).mean(axis=1) < 0.33, 40)
    else:
        rows = runs(white.mean(axis=1) < 0.5, 40)
    layout = SHEETS[key]
    assert len(rows) == len(layout), f'{key}：找到 {len(rows)} 列，版面表是 {len(layout)} 列 {rows}'
    m = 5  # 白線反鋸齒內縮
    info = {}
    for (r0, r1), segs in zip(rows, layout):
        band = raw[r0 + m:r1 - m]
        if len(segs) > 1:
            # 分成兩段：在中間一半裡找「整條都是白色」最直的那一欄（避免把白色光柱當分隔線）
            assert len(segs) == 2
            wf = white[r0 + m:r1 - m].mean(axis=0)
            lo, hi = W // 6, W * 5 // 6
            sx = int(np.argmax(wf[lo:hi])) + lo
            parts = [(0, sx - 3), (sx + 4, W)]
        else:
            parts = [(0, W)]
        for (c0, c1), (name, n, mode) in zip(parts, segs):
            seg = band[:, c0 + m:c1 - m] if len(segs) > 1 else band[:, m:W - m]
            sh, sw = seg.shape[:2]
            if mode == 'icons':
                filled = seg.max(axis=2) > 30
                cols = runs(filled.mean(axis=0) > 0.3, 60)
                names = name.split('|')
                assert len(cols) == len(names), f'{key}：圖示找到 {len(cols)} 個 {cols}'
                for (x0, x1), nm in zip(cols, names):
                    ys = np.where(filled[:, x0:x1].mean(axis=1) > 0.3)[0]
                    im = Image.fromarray(seg[ys[0]:ys[-1] + 1, x0:x1]).resize((256, 256), Image.LANCZOS)
                    if nm.startswith('item:'):
                        im.save(ITEMS / f'{nm[5:]}.webp', quality=90)
                    else:
                        im.save(out / f'{nm}.webp', quality=90)
                    info[nm] = 'icon'
                continue
            if mode == 'h':
                cw = sw / n
                cells = [seg[:, round(i * cw) + m:round((i + 1) * cw) - m] for i in range(n)]
            elif mode == 'v':
                ch = sh / n
                cells = [seg[round(i * ch) + 2:round((i + 1) * ch) - 2] for i in range(n)]
            else:
                cells = [seg]
            cell_h = 192 if mode == 'v' or name.startswith('fx_arrow') else 384
            info[name] = save_strip(cells, name, cell_h, out)
    for k, v in info.items():
        print(f'  {k}: {v}')
    return info


if __name__ == '__main__':
    if sys.argv[1] == 'all':
        allinfo = {}
        for k, p in SOURCES.items():
            print(k, p.name)
            allinfo.update(cut(k, p))
        (HERE / 'fx-layout.json').write_text(json.dumps(allinfo, ensure_ascii=False, indent=1), encoding='utf-8')
    else:
        cut(sys.argv[1], sys.argv[2])
