# 把程式建模的 3D 角色渲染成遊戲用的 2D 圖（全身圖＋頭像）。
#
# 用法（在 game 資料夾執行）：
#   blender -b -P tools/blender/render_sprite.py -- --model tools/blender/models/mage.py --palette flame \
#       --out public/assets/packs/human/heroes/fire_mage_flame.webp --portrait public/assets/packs/human/portraits/fire_mage_flame.webp
#
# 規格（與遊戲一致）：
# - 正交相機，從斜上方 36° 往下看（跟遊戲鏡頭相同）
# - 角色轉成「朝右、微微面向鏡頭」；遊戲中朝左時自動翻轉
# - 透明背景、腳底貼齊圖片下緣往上 4%（manifest.ts 的 footY 設 0.04）
# - 輸出 WebP（有透明度，檔案比 PNG 小）
import argparse
import importlib.util
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

ELEVATION_DEG = 36       # 與遊戲鏡頭俯角相同
FACING_DEG = 35          # 模型正面朝 -Y，轉 35° 變成朝右前方（大半面向鏡頭）
FOOT_MARGIN = 0.04       # 腳底離圖片下緣的比例
SIDE_MARGIN = 1.06       # 四周留白
PORTRAIT_PAD = 1.25      # 頭像在 head_size 外再留白，連頭盔頂飾和肩膀一起拍進去


def parse_args():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument('--model', required=True)
    p.add_argument('--palette', default=None)
    p.add_argument('--out', required=True)
    p.add_argument('--portrait', default=None)
    p.add_argument('--size', type=int, default=512)
    p.add_argument('--portrait-size', type=int, default=256)
    return p.parse_args(argv)


def load_model(path):
    spec = importlib.util.spec_from_file_location('model', path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def setup_render(size):
    sc = bpy.context.scene
    engines = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items]
    sc.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in engines else 'BLENDER_EEVEE_NEXT'
    sc.render.resolution_x = size
    sc.render.resolution_y = size
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = True
    sc.view_settings.view_transform = 'AgX'        # 柔和色調：亮部不過曝（Standard 會讓發光和金屬變死白）
    try:
        sc.view_settings.look = 'AgX - Punchy'        # 顏色飽和一點，接近遊戲的鮮明配色
    except TypeError:
        pass
    sc.render.image_settings.file_format = 'WEBP'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.image_settings.quality = 90
    if hasattr(sc, 'eevee') and hasattr(sc.eevee, 'taa_render_samples'):
        sc.eevee.taa_render_samples = 32
    # 環境光（補光），避免背光面全黑
    world = bpy.data.worlds.new('World') if not sc.world else sc.world
    sc.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get('Background')
    bg.inputs['Color'].default_value = (0.22, 0.23, 0.27, 1)   # 太亮會讓金屬盔甲反射成一片白
    bg.inputs['Strength'].default_value = 1.0


def add_lights():
    # 主光：與遊戲太陽同方向（左上前方）
    sun = bpy.data.lights.new('Key', 'SUN')
    sun.energy = 4.5
    key = bpy.data.objects.new('Key', sun)
    key.rotation_euler = (math.radians(50), math.radians(-25), math.radians(-40))
    bpy.context.collection.objects.link(key)
    # 輪廓光：從後方打亮邊緣，縮小後輪廓更清楚
    rim_l = bpy.data.lights.new('Rim', 'SUN')
    rim_l.energy = 2.0
    rim = bpy.data.objects.new('Rim', rim_l)
    rim.rotation_euler = (math.radians(-60), 0, math.radians(20))
    bpy.context.collection.objects.link(rim)
    # 補光：從右前方打亮陰影面
    fill_l = bpy.data.lights.new('Fill', 'SUN')
    fill_l.energy = 1.2
    fill = bpy.data.objects.new('Fill', fill_l)
    fill.rotation_euler = (math.radians(60), 0, math.radians(35))
    bpy.context.collection.objects.link(fill)


def model_objects():
    return [o for o in bpy.context.scene.objects if o.type in {'MESH', 'CURVE'}]


def world_points():
    dg = bpy.context.evaluated_depsgraph_get()
    pts = []
    for o in model_objects():
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        mw = ev.matrix_world
        pts.extend(mw @ v.co for v in me.vertices)
        ev.to_mesh_clear()
    return pts


def make_camera(elevation_deg):
    cam_data = bpy.data.cameras.new('Cam')
    cam_data.type = 'ORTHO'
    cam = bpy.data.objects.new('Cam', cam_data)
    bpy.context.collection.objects.link(cam)
    bpy.context.scene.camera = cam
    # 相機預設看 -Z；繞 X 轉 (90° - 俯角) → 從 -Y 方向斜往下看
    cam.rotation_euler = (math.radians(90 - elevation_deg), 0, 0)
    cam.location = (0, -20, 10)
    bpy.context.view_layer.update()
    return cam


def frame(cam, pts, foot_margin=FOOT_MARGIN, square_fit=True, center=None, scale=None):
    """把相機移到剛好框住 pts（相機座標系內計算）"""
    inv = cam.matrix_world.inverted()
    local = [inv @ p for p in pts]
    xs = [p.x for p in local]
    ys = [p.y for p in local]
    w = max(xs) - min(xs)
    h = max(ys) - min(ys)
    ortho = scale if scale else max(w, h) * SIDE_MARGIN
    cx = (max(xs) + min(xs)) / 2
    if center is not None:
        cy = (inv @ Vector(center)).y
        cx = (inv @ Vector(center)).x
    else:
        # 腳底（最低點）放在圖片下緣往上 foot_margin
        cy = min(ys) + ortho / 2 - foot_margin * ortho
        if max(ys) > cy + ortho / 2:   # 太高放不下就整體縮小
            ortho = h / (1 - foot_margin) * 1.02
            cy = min(ys) + ortho / 2 - foot_margin * ortho
    cam.data.ortho_scale = ortho
    right = cam.matrix_world.to_3x3() @ Vector((1, 0, 0))
    up = cam.matrix_world.to_3x3() @ Vector((0, 1, 0))
    cam.location = cam.location + right * cx + up * cy
    bpy.context.view_layer.update()


def render_to(path):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    bpy.context.scene.render.filepath = os.path.abspath(path)
    bpy.ops.render.render(write_still=True)
    print('已輸出', path)


def main():
    args = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    model = load_model(args.model)
    info = model.build(args.palette) if args.palette else model.build()
    info = info or {}

    # 整個模型掛在一個空物件下，轉成朝右
    root = bpy.data.objects.new('Root', None)
    bpy.context.collection.objects.link(root)
    for o in model_objects():
        if o.parent is None:
            o.parent = root
    root.rotation_euler = (0, 0, math.radians(FACING_DEG))
    bpy.context.view_layer.update()

    setup_render(args.size)
    add_lights()

    # 全身圖：與遊戲同角度
    cam = make_camera(ELEVATION_DEG)
    frame(cam, world_points())
    render_to(args.out)

    # 頭像：比較正面、平視，框住頭部
    if args.portrait and 'head_center' in info:
        root.rotation_euler = (0, 0, math.radians(25))
        bpy.context.view_layer.update()
        rot = Matrix.Rotation(math.radians(25), 4, 'Z')
        head = rot @ Vector(info['head_center'])
        bpy.data.objects.remove(cam)
        cam = make_camera(8)
        bpy.context.scene.render.resolution_x = args.portrait_size
        bpy.context.scene.render.resolution_y = args.portrait_size
        frame(cam, world_points(), center=tuple(head), scale=info.get('head_size', 1.0) * PORTRAIT_PAD)
        render_to(args.portrait)


main()
