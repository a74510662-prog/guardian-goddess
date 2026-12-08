# 火焰法師「3D 模型」外觀的暫代模型（2026-12-08）：程式建模的低多邊形法師（models/mage.py，工作室自製、可商用）
# 加上簡單骨架與 5 個動作，匯出成 GLB 給遊戲的 3D 外觀管線用。正式模型做好後直接換檔（動作名稱對照見 manifest.ts HERO_MODELS）。
#
# 用法（在 game 資料夾）：
#   "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --factory-startup -P tools/blender/export_mage_glb.py -- \
#       --out public/assets/packs/human/models/fire_mage_lowpoly.glb
#
# 骨架（剛性綁定：每個零件整塊跟一根骨頭）：
#   root（腳底）─ pelvis（長袍）─ chest（肩甲、脖子）─ head（臉、兜帽）
#                                              ├ arm_L（左袖、法杖）  ├ arm_R（右袖、手上火球）
#              ├ leg_L、leg_R（靴子）
# 所有骨頭都朝上（+Z）、roll 0 → 繞骨頭自己的 X 軸轉＝前後擺（負值＝往前抬）
# 動作（30 fps）：Idle 2 秒循環、Walk 0.8 秒循環、Attack 0.5 秒、Cast 0.6 秒、Death 1 秒（倒地停住）
import argparse
import importlib.util
import math
import os
import sys

import bpy

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ap = argparse.ArgumentParser()
ap.add_argument('--out', required=True)
ap.add_argument('--palette', default='flame')
args = ap.parse_args(argv)

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('mage', os.path.join(HERE, 'models', 'mage.py'))
mage = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mage)

# 清空預設場景
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete()
mage.build(args.palette)

# ---------- 零件 → 骨頭 ----------
HEAD_PARTS = ('Neck', 'Face', 'Hood', 'Nose', 'Eye')


def bone_of(o):
    n = o.name
    x = o.matrix_world.translation.x
    if n.startswith('Staff') or n.startswith('Floating crystal'):
        return 'arm_L'
    if n.startswith('Hand orb'):
        return 'arm_R'
    if n.startswith(('Sleeve', 'Gloved hand')):
        return 'arm_L' if x < 0 else 'arm_R'
    if n.startswith('Boot'):
        return 'leg_L' if x < 0 else 'leg_R'
    if n.startswith('Neck'):
        return 'chest'
    if n.startswith(HEAD_PARTS):
        return 'head'
    if n.startswith('Shoulder'):
        return 'chest'
    return 'pelvis'


# 曲線轉網格、套用修改器，每個零件加上自己的頂點群組（權重 1）
parts = [o for o in bpy.context.scene.objects if o.type in ('MESH', 'CURVE')]
for o in parts:
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    if o.type == 'CURVE':
        bpy.ops.object.convert(target='MESH')
        o = bpy.context.object
    for m in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
parts = [o for o in bpy.context.scene.objects if o.type == 'MESH']
for o in parts:
    vg = o.vertex_groups.new(name=bone_of(o))
    vg.add(list(range(len(o.data.vertices))), 1.0, 'REPLACE')
bpy.ops.object.select_all(action='DESELECT')
for o in parts:
    o.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
body = bpy.context.object
body.name = 'FireMageBody'

# ---------- 骨架 ----------
bpy.ops.object.armature_add(location=(0, 0, 0))
arm = bpy.context.object
arm.name = 'FireMageRig'
bpy.ops.object.mode_set(mode='EDIT')
eb = arm.data.edit_bones
eb.remove(eb[0])
BONES = {
    'root': ((0, 0, 0), None),
    'pelvis': ((0, 0, 1.0), 'root'),
    'chest': ((0, 0, 1.75), 'pelvis'),
    'head': ((0, 0, 2.35), 'chest'),
    'arm_L': ((-.52, 0, 2.0), 'chest'),
    'arm_R': ((.52, 0, 2.0), 'chest'),
    'leg_L': ((-.22, 0, .95), 'root'),
    'leg_R': ((.22, 0, .95), 'root'),
}
for name, (h, parent) in BONES.items():
    b = eb.new(name)
    b.head = h
    b.tail = (h[0], h[1], h[2] + .4)
    b.roll = 0
    if parent:
        b.parent = eb[parent]
bpy.ops.object.mode_set(mode='OBJECT')
body.parent = arm
mod = body.modifiers.new('Armature', 'ARMATURE')
mod.object = arm

# ---------- 動作 ----------
FPS = 30
sc = bpy.context.scene
sc.render.fps = FPS
pb = arm.pose.bones
for p in pb:
    p.rotation_mode = 'XYZ'
arm.animation_data_create()
R = math.radians


def make_action(name, frames, keys):
    """keys：{骨頭: [(秒, (rx, ry, rz) 度, (lx, ly, lz) 或 None), ...]}；沒列到的骨頭第 0、最後一格歸零"""
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    arm.animation_data.action = act
    last = frames
    for p in pb:
        p.rotation_euler = (0, 0, 0)
        p.location = (0, 0, 0)
    for bone in pb:
        ks = keys.get(bone.name)
        if not ks:
            ks = [(0, (0, 0, 0), (0, 0, 0)), (last / FPS, (0, 0, 0), (0, 0, 0))]
        for t, rot, loc in ks:
            f = 1 + round(t * FPS)
            bone.rotation_euler = tuple(R(v) for v in rot)
            bone.keyframe_insert('rotation_euler', frame=f)
            bone.location = loc if loc else (0, 0, 0)
            bone.keyframe_insert('location', frame=f)
    # 收進 NLA（匯出 ACTIONS 模式時每個動作各自成一段動畫）
    tr = arm.animation_data.nla_tracks.new()
    tr.name = name
    tr.strips.new(name, 1, act)
    arm.animation_data.action = None
    return act


Z = (0, 0, 0)
# Idle：呼吸、托火球的手上下、頭微點（2 秒循環）
make_action('Idle', 60, {
    'root': [(0, Z, Z), (1, Z, (0, 0, .025)), (2, Z, Z)],
    'chest': [(0, (0, 0, 0), None), (1, (-2, 0, 0), None), (2, (0, 0, 0), None)],
    'arm_R': [(0, (-28, 0, 0), None), (1, (-34, 0, 0), None), (2, (-28, 0, 0), None)],
    'arm_L': [(0, (-4, 0, 0), None), (1, (-6, 0, 0), None), (2, (-4, 0, 0), None)],
    'head': [(0, Z, None), (1, (3, 0, 0), None), (2, Z, None)],
})
# Walk：腿前後擺、手反向擺、身體上下（0.8 秒循環）
make_action('Walk', 24, {
    'root': [(0, Z, Z), (.2, Z, (0, 0, .06)), (.4, Z, Z), (.6, Z, (0, 0, .06)), (.8, Z, Z)],
    'leg_L': [(0, (-28, 0, 0), None), (.4, (28, 0, 0), None), (.8, (-28, 0, 0), None)],
    'leg_R': [(0, (28, 0, 0), None), (.4, (-28, 0, 0), None), (.8, (28, 0, 0), None)],
    'arm_L': [(0, (14, 0, 0), None), (.4, (-14, 0, 0), None), (.8, (14, 0, 0), None)],
    'arm_R': [(0, (-30, 0, 0), None), (.4, (-10, 0, 0), None), (.8, (-30, 0, 0), None)],
    'pelvis': [(0, (6, 0, 0), None), (.8, (6, 0, 0), None)],
})
# Attack：右手把火球往前推出（0.5 秒，0.2 秒出手）
make_action('Attack', 15, {
    'chest': [(0, Z, None), (.15, (-8, 0, 10), None), (.25, (14, 0, -8), None), (.5, Z, None)],
    'arm_R': [(0, (-28, 0, 0), None), (.15, (-10, 0, 0), None), (.25, (-95, 0, 0), None), (.5, (-28, 0, 0), None)],
    'arm_L': [(0, Z, None), (.25, (10, 0, 0), None), (.5, Z, None)],
})
# Cast：法杖高舉 → 往前揮下（0.6 秒，0.3 秒出手）
make_action('Cast', 18, {
    'chest': [(0, Z, None), (.25, (-12, 0, 0), None), (.35, (16, 0, 0), None), (.6, Z, None)],
    'arm_L': [(0, Z, None), (.25, (-150, 0, 0), None), (.35, (-70, 0, 0), None), (.6, Z, None)],
    'arm_R': [(0, (-28, 0, 0), None), (.3, (-60, 0, 0), None), (.6, (-28, 0, 0), None)],
    'root': [(0, Z, Z), (.25, Z, (0, 0, .08)), (.35, Z, Z), (.6, Z, Z)],
})
# Death：往後倒（1 秒，停在最後一格）
make_action('Death', 30, {
    'root': [(0, Z, Z), (.3, (-15, 0, 0), (0, 0, 0)), (1, (-88, 0, 0), (0, 0, .25))],
    'chest': [(0, Z, None), (.3, (20, 0, 0), None), (1, (-5, 0, 0), None)],
    'arm_L': [(0, Z, None), (1, (-120, 0, 30), None)],
    'arm_R': [(0, Z, None), (1, (-120, 0, -30), None)],
    'leg_L': [(0, Z, None), (1, (-20, 0, 0), None)],
    'leg_R': [(0, Z, None), (1, (-10, 0, 0), None)],
    'head': [(0, Z, None), (1, (-20, 0, 0), None)],
})

# ---------- 匯出 ----------
os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
bpy.ops.object.select_all(action='DESELECT')
arm.select_set(True)
body.select_set(True)
bpy.ops.export_scene.gltf(
    filepath=os.path.abspath(args.out), export_format='GLB', use_selection=True,
    export_animations=True, export_animation_mode='ACTIONS', export_apply=False,
    export_yup=True, export_skins=True, export_def_bones=False,
)
print('匯出', args.out, '頂點數', len(body.data.vertices), '三角面', sum(len(p.vertices) - 2 for p in body.data.polygons))
