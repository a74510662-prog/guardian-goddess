# 批次026／027 定稿圖接進遊戲（2026-12-08）：python scripts/batch026-027.py
#   UI-I03  戰鬥指令圖示 2×2（黑底）      → shared/ui/cmd/{auto_hunt,guard,allocate,auto_skill}.webp
#   HUM-I07 祭司聖杖 2×2（黑底）          → shared/items/rod{Prayer,Silver,Dawn,Cathedral}.webp（換掉程式畫的）
#   ORC-S04 投斧手飛斧（洋紅底）          → packs/orc/monsters/throw_axe.webp
#   ORC-M01-A2 三種敵人倒地 3 列×4 格     → orc_grunt_death／orc_axe_death／earth_elemental_death.webp
#   HUM-S47 地獄落石：本體 4 格＋落地 6 格 → packs/human/skills/fx_hazard_rock.webp、fx_hazard_rock_impact.webp
#   HUM-S48 地獄地裂 4 列（俯視）         → packs/human/skills/fx_hazard_fissure.webp（4 格「直向」疊放，程式平貼地面）
# 印出的數字（高度、比例）要抄進 manifest.ts。
import os
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

ROOT = os.path.join(os.path.dirname(__file__), '..')
ART = os.environ.get('ART_DIR', 'C:/Users/KHUser/Desktop/AI遊戲工作室/美術/定稿')
PUB = os.path.join(ROOT, 'public', 'assets')


def out(*parts):
    p = os.path.join(PUB, *parts)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    return p


def load(rel):
    return Image.open(os.path.join(ART, rel)).convert('RGB')


# ---------- 黑底方形圖示：每格找出「非黑」的方塊 ----------
def square_icons(rel, names, size, dst):
    im = load(rel)
    a = np.asarray(im).astype(int)
    H, W, _ = a.shape
    for i, name in enumerate(names):
        r, c = divmod(i, 2)
        x0, y0, x1, y1 = c * W // 2 + 8, r * H // 2 + 8, (c + 1) * W // 2 - 8, (r + 1) * H // 2 - 8
        cell = a[y0:y1, x0:x1]
        # 白線不算內容；圖示底色雖暗但明顯比純黑亮
        m = (cell.max(axis=2) > 12) & (cell.min(axis=2) < 200)
        rows = np.where(m.mean(axis=1) > 0.5)[0]
        cols = np.where(m.mean(axis=0) > 0.5)[0]
        bx0, bx1, by0, by1 = cols.min(), cols.max(), rows.min(), rows.max()
        # 往內收 3 像素，去掉邊緣的黑框過渡
        crop = im.crop((x0 + bx0 + 3, y0 + by0 + 3, x0 + bx1 - 2, y0 + by1 - 2))
        crop.resize((size, size), Image.LANCZOS).save(dst(name), quality=92)
        print(rel, name, 'box', (bx1 - bx0, by1 - by0))


# ---------- 洋紅去背（同 action-sheet.py 的規則） ----------
def key_magenta(img):
    im = np.asarray(img).astype(np.float32)
    r, g, b = im[..., 0], im[..., 1], im[..., 2]
    cand = np.abs(im - np.array([255, 0, 255])).max(axis=2) < 90
    lab, n = ndimage.label(cand)
    bg = np.zeros(cand.shape, bool)
    if n:
        # 碰到邊框的背景＋被圍起來的大塊背景
        edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
        sizes = ndimage.sum(cand, lab, range(1, n + 1))
        for i, sz in enumerate(sizes):
            if (i + 1) in edge or sz > 150:
                bg |= lab == i + 1
    # 洋紅殘邊、混到洋紅的半透明邊（紅藍明顯比綠高）
    bg |= (np.minimum(r, b) - g > 45) & (np.abs(r - b) < 70)
    a = Image.fromarray((~bg).astype(np.uint8) * 255).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.6))
    a = np.asarray(a).astype(np.float32) / 255
    # 混到洋紅的地方（GPT 用「跟洋紅混色」來畫變淡，例如地裂第 3、4 格、石頭底部的紫邊）：
    # 假設原色是泥土／岩石色（藍≈綠×0.7），觀察色＝k×原色＋(1−k)×洋紅 → 反推 k 與原色，k 乘進透明度
    hue = (b > g + 8) & (r > g)
    k = np.clip(1 - (b - 0.7 * g) / 255, 0.15, 1)
    k = np.where(hue, k, 1)
    rgb = im.copy()
    for ch, mv in ((0, 255), (1, 0), (2, 255)):
        rgb[..., ch] = np.clip((im[..., ch] - (1 - k) * mv) / k, 0, 255)
    a = a * k
    return Image.fromarray(np.dstack([rgb.astype(np.uint8), (a * 255).astype(np.uint8)]), 'RGBA')


def alpha_box(img, th=25):
    A = np.asarray(img.getchannel('A')) > th
    ys, xs = np.where(A)
    return xs.min(), ys.min(), xs.max() + 1, ys.max() + 1


def drop_specks(img, frac=0.004):
    """去掉很小的雜點（洋紅背景裡的孤立殘點），保留碎石等正常小塊"""
    arr = np.asarray(img).copy()
    A = arr[..., 3] > 25
    lab, n = ndimage.label(A, structure=np.ones((3, 3)))
    if n:
        sizes = ndimage.sum(A, lab, range(1, n + 1))
        big = sizes.max()
        for i, sz in enumerate(sizes):
            if sz < max(12, big * frac):
                arr[lab == i + 1] = 0
    return Image.fromarray(arr, 'RGBA')


# ---------- 1. UI-I03、HUM-I07 ----------
square_icons('UI/物品圖示/UI-I03.png', ['auto_hunt', 'guard', 'allocate', 'auto_skill'], 192,
             lambda n: out('shared', 'ui', 'cmd', f'{n}.webp'))
square_icons('人類/物品圖示/HUM-I07.png', ['rodPrayer', 'rodSilver', 'rodDawn', 'rodCathedral'], 256,
             lambda n: out('shared', 'items', f'{n}.webp'))

# ---------- 2. ORC-S04 飛斧 ----------
axe = drop_specks(key_magenta(load('獸人/技能特效/ORC-S04.png')))
x0, y0, x1, y1 = alpha_box(axe)
side = max(x1 - x0, y1 - y0) + 16
can = Image.new('RGBA', (side, side), (0, 0, 0, 0))
can.paste(axe.crop((x0, y0, x1, y1)), ((side - (x1 - x0)) // 2, (side - (y1 - y0)) // 2))
can.resize((256, 256), Image.LANCZOS).save(out('packs', 'orc', 'monsters', 'throw_axe.webp'), quality=92)
print('throw_axe ok')

# ---------- 3. ORC-M01-A2 三種敵人倒地 ----------
death = key_magenta(load('獸人/怪物/ORC-M01-A2.png'))
DW, DH = death.size
ROWS = [
    ('orc_grunt_death', ('orc', 'monsters'), ('orc', 'monsters', 'orc_grunt_idle.webp'), 2.13),
    ('orc_axe_death', ('orc', 'monsters'), ('orc', 'monsters', 'orc_axe_idle.webp'), 2.0),
    ('earth_elemental_death', ('elemental', 'monsters'), ('elemental', 'monsters', 'earth_elemental_idle.webp'), 3.71),
]
FOOT = 0.04
for r, (name, sub, idle, idle_h) in enumerate(ROWS):
    cells = []
    for c in range(4):
        x0, x1 = c * DW // 4 + 6, (c + 1) * DW // 4 - 6
        y0, y1 = r * DH // 3 + 6, (r + 1) * DH // 3 - 6
        cell = drop_specks(death.crop((x0, y0, x1, y1)), 0.002)
        cells.append((cell, x0))
    # 第 1 格（還站著）的腳底中心＝整列的水平基準；之後幾格保持原圖的相對位置（往左倒就真的往左）
    f0, fx0 = cells[0]
    A = np.asarray(f0.getchannel('A')) > 25
    ys = np.where(A.any(axis=1))[0]
    low = A[ys.max() - int((ys.max() - ys.min()) * 0.12):ys.max() + 1]
    xs = np.where(low.any(axis=0))[0]
    foot_x = (xs.min() + xs.max()) / 2  # 格內座標（每格同寬，直接比）
    boxes = [alpha_box(cl) for cl, _ in cells]
    half = max(max(abs(b[0] - foot_x), abs(b[2] - foot_x)) for b in boxes)
    maxh = max(b[3] - b[1] for b in boxes)
    fw = int(half * 2 + 8)
    fh = int(maxh / (1 - FOOT) + 8)
    strip = Image.new('RGBA', (fw * 4, fh), (0, 0, 0, 0))
    for i, ((cl, ox), b) in enumerate(zip(cells, boxes)):
        part = cl.crop(b)
        # 每格貼地那一側（最下緣）對齊同一條地線
        px = int(fw / 2 + (b[0] - foot_x)) + i * fw
        py = int(fh * (1 - FOOT)) - part.height
        strip.paste(part, (px, py), part)
    scale = 384 / fh
    strip = strip.resize((int(fw * 4 * scale), 384), Image.LANCZOS)
    strip.save(out('packs', *sub, f'{name}.webp'), quality=92)
    # 換算 manifest 高度：第 1 格的身高＝待機圖裡看到的身高
    ii = Image.open(os.path.join(PUB, 'packs', *idle)).convert('RGBA')
    fwi = ii.width // 4
    bi = alpha_box(ii.crop((0, 0, fwi, ii.height)))
    vis_m = (bi[3] - bi[1]) / ii.height * idle_h
    h0 = boxes[0][3] - boxes[0][1]
    print(name, 'frames 4', 'height', round(vis_m * fh / h0, 3), 'frameAspect', round(fw / fh, 3))

# ---------- 4. HUM-S47 落石 ----------
rock = key_magenta(load('人類/技能特效/HUM-S47.png'))
RW, RH = rock.size
# 本體 4 格（第 1 列，每格 384 寬）：同一個正方形畫布、石頭置中
body = [drop_specks(rock.crop((c * 384 + 6, 6, (c + 1) * 384 - 6, 341 - 6)), 0.002) for c in range(4)]
side = max(max(b.size) for b in body)
frames = []
for b in body:
    can = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    can.paste(b, ((side - b.width) // 2, (side - b.height) // 2), b)
    frames.append(can.resize((256, 256), Image.LANCZOS))
st = Image.new('RGBA', (256 * 4, 256), (0, 0, 0, 0))
for i, f in enumerate(frames):
    st.paste(f, (i * 256, 0))
st.save(out('packs', 'human', 'skills', 'fx_hazard_rock.webp'), quality=92)
# 石頭本體在 256 格裡的直徑比例（用來換算顯示大小）
bx = alpha_box(frames[0])
print('rock body frac', round(max(bx[2] - bx[0], bx[3] - bx[1]) / 256, 3))

# 落地 6 格（第 2、3 列，每格 512 寬）：照原格子位置不動（GPT 已把橢圓置中），找出第 3～6 格的地面橢圓寬度
imp = []
for i in range(6):
    r, c = divmod(i, 3)
    y0 = 342 + r * 341
    imp.append(drop_specks(rock.crop((c * 512 + 6, y0 + 6, (c + 1) * 512 - 6, y0 + 341 - 6)), 0.002))
fw, fh = imp[0].size
st = Image.new('RGBA', (fw * 6, fh), (0, 0, 0, 0))
for i, f in enumerate(imp):
    st.paste(f, (i * fw, 0))
st.save(out('packs', 'human', 'skills', 'fx_hazard_rock_impact.webp'), quality=92)
# 地面橢圓：第 6 格（只剩坑）每一列的不透明寬度最大的那一列＝橢圓中心
A = np.asarray(imp[5].getchannel('A')) > 128
wid = A.sum(axis=1)
cy = int(np.argmax(wid))
xs = np.where(A[cy])[0]
print('rock impact frame', (fw, fh), 'aspect', round(fw / fh, 4), 'ellipse w frac', round((xs.max() - xs.min()) / fw, 3),
      'cx', round((xs.min() + xs.max()) / 2 / fw, 3), 'cy', round(cy / fh, 3))

# ---------- 5. HUM-S48 地裂（4 列，直向疊放） ----------
fis = key_magenta(load('人類/技能特效/HUM-S48.png'))
ROWY = [(3, 253), (257, 508), (513, 765), (769, 1021)]
rows = [drop_specks(fis.crop((3, y0 + 3, 1533, y1 - 3)), 0.001) for y0, y1 in ROWY]
# 4 格用同一個框（取聯集），位置才不會跳
bs = [alpha_box(r) for r in rows]
ux0, ux1 = min(b[0] for b in bs), max(b[2] for b in bs)
# 垂直以每列自己的中心線（裂縫中心）為準，取最大半高
hh = max(max(rr.height / 2 - b[1], b[3] - rr.height / 2) for rr, b in zip(rows, bs))
cw, ch = ux1 - ux0 + 4, int(hh * 2 + 4)
OW = 1024
oh = int(round(ch * OW / cw))
st = Image.new('RGBA', (OW, oh * 4), (0, 0, 0, 0))
for i, rr in enumerate(rows):
    cy = rr.height / 2
    part = rr.crop((ux0 - 2, int(cy - ch / 2), ux1 + 2, int(cy - ch / 2) + ch))
    st.paste(part.resize((OW, oh), Image.LANCZOS), (0, i * oh))
st.save(out('packs', 'human', 'skills', 'fx_hazard_fissure.webp'), quality=92)
print('fissure content', (cw, ch), 'aspect', round(cw / ch, 3), 'frame', (OW, oh))
