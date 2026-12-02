# 法師模型（程式建模，原創）。改編自 warcraft3_arcane_mage_claude_pack/create_mage.py：
# - 拿掉相機、燈光與存檔（交給 render_sprite.py 統一處理）
# - 修正原稿少了 import os 的問題
# - 配色改成可切換：arcane（藍金，原稿）、flame（紅金，火焰法師）
#
# 由 render_sprite.py 呼叫 build(palette)；模型正面朝 -Y，腳底在 z=0 附近。
import bpy
import math
from math import radians

PALETTES = {
    'arcane': {
        'robe': (0.025, 0.055, 0.22), 'hood': (0.045, 0.12, 0.48), 'trim': (0.72, 0.42, 0.09),
        'inner': (0.82, 0.78, 0.66), 'glow': (0.04, 0.35, 1.0),
    },
    'flame': {
        'robe': (0.30, 0.025, 0.02), 'hood': (0.62, 0.07, 0.04), 'trim': (0.78, 0.50, 0.10),
        'inner': (0.86, 0.78, 0.62), 'glow': (1.0, 0.32, 0.03),
    },
}


def build(palette='arcane'):
    pal = PALETTES[palette]

    def mat(name, color, metallic=0.0, rough=0.6, emission=None):
        m = bpy.data.materials.new(name)
        m.diffuse_color = (*color, 1)
        m.use_nodes = True
        bs = m.node_tree.nodes.get('Principled BSDF')
        bs.inputs['Base Color'].default_value = (*color, 1)
        bs.inputs['Metallic'].default_value = metallic
        bs.inputs['Roughness'].default_value = rough
        if emission:
            key = 'Emission Color' if 'Emission Color' in bs.inputs else 'Emission'
            bs.inputs[key].default_value = (*color, 1)
            bs.inputs['Emission Strength'].default_value = emission
        return m

    NAVY = mat('Robe', pal['robe'])
    BLUE = mat('Hood', pal['hood'])
    GOLD = mat('Trim gold', pal['trim'], .65, .32)
    WHITE = mat('Inner robe', pal['inner'])
    SKIN = mat('Skin', (0.55, 0.32, 0.20))
    DARK = mat('Boots and gloves', (0.055, 0.035, 0.025))
    GLOW = mat('Crystal glow', pal['glow'], .2, .2, 3.0)
    STAFF = mat('Staff wood', (0.12, 0.065, 0.03), .2, .4)

    def assign(obj, material):
        if material:
            obj.data.materials.append(material)
        return obj

    def bevel(obj, amount=.04, segments=1):
        if obj.type == 'MESH' and amount:
            mod = obj.modifiers.new('Bevel', 'BEVEL')
            mod.width = amount
            mod.segments = segments
            obj.modifiers.new('Weighted normals', 'WEIGHTED_NORMAL')
        return obj

    def uv(name, loc, scale, material, seg=12, rings=8):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=rings, location=loc)
        o = bpy.context.object
        o.name = name
        o.scale = scale
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        return assign(o, material)

    def cone(name, loc, r1, r2, depth, material, verts=8, rot=0):
        bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=(0, 0, rot))
        o = bpy.context.object
        o.name = name
        return assign(o, material)

    def cube(name, loc, scale, material, bevel_amt=.03):
        bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
        o = bpy.context.object
        o.name = name
        o.dimensions = scale
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        assign(o, material)
        return bevel(o, bevel_amt)

    def cyl(name, loc, radius, depth, material, verts=8, rot=(0, 0, 0)):
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
        o = bpy.context.object
        o.name = name
        return assign(o, material)

    def curve(name, points, material, radius=.025, cyclic=False):
        c = bpy.data.curves.new(name, 'CURVE')
        c.dimensions = '3D'
        c.bevel_depth = radius
        c.bevel_resolution = 1
        s = c.splines.new('POLY')
        s.points.add(len(points) - 1)
        for p, co in zip(s.points, points):
            p.co = (*co, 1)
        s.use_cyclic_u = cyclic
        o = bpy.data.objects.new(name, c)
        bpy.context.collection.objects.link(o)
        assign(o, material)
        return o

    # 長袍
    cone('Robe body', (0, 0, 1.52), .64, .28, 1.75, NAVY, 10)
    cyl('Robe hem gold edge', (0, 0, .66), .64, .055, GOLD, 10)
    cyl('Waist belt', (0, 0, 1.68), .38, .12, GOLD, 10)
    cube('Belt buckle', (0, -.405, 1.68), (.17, .07, .15), GOLD, .02)
    for x in [-.20, .20]:
        cube('Inner robe panel', (x, -.295, 1.37), (.16, .045, .78), WHITE, .015)
    cube('Tabard', (0, -.35, 1.18), (.31, .07, .78), BLUE, .025)
    curve('Tabard gold edging', [(-.17, -.395, 1.55), (-.17, -.395, .80), (.17, -.395, .80), (.17, -.395, 1.55)], GOLD, .018)
    # 肩膀與手臂
    for side in [-1, 1]:
        uv('Shoulder pauldron', (side * .43, 0, 2.18), (.32, .32, .22), GOLD, 10, 6)
        uv('Shoulder inset', (side * .43, -.12, 2.23), (.24, .22, .14), BLUE, 10, 6)
        a = (side * .52, -.02, 1.98)
        b = (side * .72, -.04, 1.55)
        sleeve = cone('Sleeve', ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), .24, .17, .58, NAVY, 8)
        sleeve.rotation_euler[1] = radians(-side * 22)
        cuff = cyl('Sleeve cuff', (side * .73, -.04, 1.50), .20, .09, GOLD, 8)
        cuff.rotation_euler[1] = radians(-side * 22)
        uv('Gloved hand', (side * .76, -.06, 1.38), (.13, .12, .14), DARK, 8, 6)
    # 頭與兜帽
    cyl('Neck', (0, 0, 2.35), .14, .24, SKIN, 8)
    uv('Face', (0, -.19, 2.52), (.24, .17, .32), SKIN, 12, 8)
    uv('Hood outer', (0, .015, 2.62), (.39, .31, .47), BLUE, 12, 8)
    uv('Hood shadow', (0, -.235, 2.56), (.255, .055, .34), DARK, 12, 8)
    uv('Face visible', (0, -.285, 2.55), (.20, .045, .27), SKIN, 12, 8)
    uv('Nose', (0, -.338, 2.53), (.045, .04, .07), SKIN, 8, 6)
    for side in [-1, 1]:
        uv('Eye', (side * .075, -.33, 2.59), (.025, .018, .018), GOLD, 8, 6)
    curve('Hood gold rim', [(-.28, -.24, 2.77), (-.22, -.29, 2.86), (0, -.30, 2.90), (.22, -.29, 2.86), (.28, -.24, 2.77)], GOLD, .035)
    # 靴子
    for side in [-1, 1]:
        cube('Boot', (side * .22, -.12, .35), (.25, .42, .28), DARK, .05)
        cube('Boot buckle', (side * .22, -.34, .37), (.09, .035, .08), GOLD, .01)
    # 法杖
    cyl('Staff shaft', (-.98, -.06, 1.58), .055, 2.18, STAFF, 8)
    cyl('Staff grip band', (-.98, -.06, 1.18), .075, .13, GOLD, 8)
    uv('Staff crown base', (-.98, -.06, 2.77), (.22, .18, .16), GOLD, 10, 6)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=.20, location=(-.98, -.06, 2.98))
    cr = bpy.context.object
    cr.name = 'Staff crystal'
    assign(cr, GLOW)
    cr.scale = (.75, .75, 1.35)
    for angle in [0, 120, 240]:
        a = radians(angle)
        uv('Floating crystal', (-.98 + .27 * math.cos(a), -.06, 2.95 + .20 * math.sin(a)), (.055, .055, .10), GLOW, 6, 4)
    uv('Hand orb', (0.95, -.16, 1.78), (.15, .15, .15), GLOW, 10, 6)
    for z in [1.42, 1.20, 1.00]:
        uv('Gold rune', (0, -.405, z), (.045, .025, .045), GOLD, 6, 4)

    # 頭部的高度範圍（render_sprite.py 拍頭像時用）
    return {'head_center': (0, -.1, 2.6), 'head_size': 1.1}
